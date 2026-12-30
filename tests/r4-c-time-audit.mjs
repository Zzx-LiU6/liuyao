import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { checkTimeMatrix } from './r4-c-time-matrix.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const data = {
    jieReference: await read('tests/fixtures/r4-c/jie-reference.csv'),
    dayReference: JSON.parse(await read('tests/fixtures/r4-c/day-reference.json')),
};
const vendor = 'vendor/tyme4ts/index.mjs';
const lock = JSON.parse(await read('vendor/tyme4ts/package-lock-info.json'));
assert.equal(createHash('sha256').update(await read(vendor)).digest('hex'), lock.sha256);
const nodeResult = await checkTimeMatrix(data);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const { replay, ...summary } = nodeResult;
console.log('Node', process.version, process.env.TZ, JSON.stringify(summary), 'replay sha256', digest(replay));

if (process.argv.includes('--chromium')) {
    const { chromium } = createRequire(import.meta.url)('playwright');
    const paths = ['najia-time.mjs', 'najia-time-terms.mjs', vendor, 'tests/r4-c-time-matrix.mjs'];
    const scripts = new Map(await Promise.all(paths.map(async path => ['/' + path, await read(path)])));
    const home = '/index.html';
    const server = createServer((request, response) => {
        if (request.url === home) {
            response.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>R4-C offline tests</title>');
        } else if (scripts.has(request.url)) {
            response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(scripts.get(request.url));
        } else response.writeHead(404).end();
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        const origin = 'http://127.0.0.1:' + server.address().port;
        browser = await chromium.launch({ executablePath: process.env.R4_CHROMIUM_PATH });
        const base = Object.freeze({ iso: '2024-02-10T15:00:00Z', utcOffsetMinutes: 480, timeZone: 'Asia/Shanghai' });
        async function open(timezoneId) {
            const context = await browser.newContext({ timezoneId });
            const outbound = [];
            await context.route('**/*', route => {
                if (new URL(route.request().url()).origin === origin) return route.continue();
                outbound.push(route.request().url());
                return route.abort();
            });
            const page = await context.newPage();
            await page.goto(origin + home);
            return { context, page, outbound };
        }
        for (const zone of ['Asia/Tokyo', 'America/Los_Angeles']) {
            const { context, page, outbound } = await open(zone);
            const baseline = await page.evaluate(async input =>
                (await import('/najia-time.mjs')).computeNajiaTime(input), base);
            assert.equal(baseline.ok, true);
            await page.evaluate(async () => { await import('/tests/r4-c-time-matrix.mjs'); });
            await context.setOffline(true);
            const matrix = await page.evaluate(async input =>
                (await import('/tests/r4-c-time-matrix.mjs')).checkTimeMatrix(input), data);
            assert.deepEqual(matrix, nodeResult);
            assert.deepEqual(outbound, []);
            console.log('Chromium', browser.version(), zone, 'offline', JSON.stringify(summary), 'replay sha256', digest(matrix.replay));
            await context.close();
        }
        for (const [code, intercept] of [
            ['CALENDAR_RESOURCE_UNAVAILABLE', route => route.fulfill({ status: 404 })],
            ['CALENDAR_COMPUTATION_FAILED', route => route.fulfill({
                contentType: 'text/javascript', body: 'export const SolarTerm = { fromIndex() { throw new Error("test"); } };',
            })],
        ]) {
            const { context, page } = await open('UTC');
            await page.route('**/' + vendor, intercept);
            const result = await page.evaluate(async input => {
                const { computeNajiaTime } = await import('/najia-time.mjs');
                return [await computeNajiaTime(null), await computeNajiaTime(input)];
            }, base);
            assert.deepEqual(result, [
                { ok: false, status: 'missing', error: { code: 'MISSING_CAST_TIME', field: null } },
                { ok: false, status: 'unavailable', error: { code, field: null } },
            ]);
            console.log('Chromium verified', code);
            await context.close();
        }
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
}
