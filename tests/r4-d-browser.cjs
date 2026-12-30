'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, firefox, webkit } = require('playwright');

const url = process.env.R4_D_URL || 'http://127.0.0.1:3017/';
const origin = new URL(url).origin;
const screenshots = process.env.R4_D_SCREENSHOTS;
const fixture = {
    id: 101, question: '这一项计划接下来如何推进？',
    time: '2021/02/03 04:05:06',
    startedAt: { iso: '2024-02-10T12:15:00.999Z', utcOffsetMinutes: 480, timeZone: 'Asia/Shanghai' },
    types: ['少阴', '少阴', '少阳', '老阳', '少阳', '少阳'],
};
const staticFixture = { ...fixture, id: 102, question: '静卦样本', types: Array(6).fill('少阳') };
const missingFixture = { ...fixture, id: 103, question: '旧记录：起卦时间不详', startedAt: null };
const criticalFixture = {
    ...fixture, id: 104, question: '交节临界样本',
    startedAt: { ...fixture.startedAt, iso: '2024-02-04T08:27:07.999Z' },
};
const current = {
    schemaVersion: 1, najiaProfileId: 'jingfang-najia-v1',
};
const journal = page => page.evaluate(() => JSON.parse(localStorage.getItem('liuyaoHistory') || '[]'));
const read = (page, selector) => page.locator(selector).textContent();
const mode = async (page, id) => {
    await page.locator('#' + id + 'ResultTab').click();
    await page.waitForSelector('#' + id + 'Result:visible');
};
const rendered = page => page.waitForSelector('.najia-table:visible');
const finished = page => page.waitForFunction(() => !document.querySelector('#copyNajiaButton').disabled);
const copy = page => page.locator('#copyNajiaButton').click();

async function restore(page, question) {
    await page.locator('#stepResult, #stepQuestion, #stepCasting').first().waitFor({ state: 'attached' });
    await page.getByRole('button', { name: /📜 历史/ }).click();
    await page.getByText(question, { exact: true }).and(page.locator('.h-question')).click();
    await page.waitForSelector('#simpleResult:visible');
}

(async () => {
    const engine = process.env.R4_BROWSER || 'chromium';
    const browser = await { chromium, firefox, webkit }[engine].launch(
        engine === 'chromium' ? { executablePath: process.env.CHROMIUM || '/usr/bin/chromium' } : {});
    const blockedOrigins = [];
    let passed = 0;
    async function prepare(entries, options = {}) {
        const { width = 1280, denyStore = false, ...rest } = options;
        const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'America/New_York', ...rest });
        const page = await context.newPage();
        const errors = [];
        const requests = [];
        page.on('pageerror', error => errors.push(String(error)));
        page.on('request', request => requests.push(new URL(request.url()).pathname));
        await context.route('**/*', route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            blockedOrigins.push(route.request().url());
            return route.abort();
        });
        await page.addInitScript(({ entries, denyStore }) => {
            localStorage.setItem('liuyaoHistory', JSON.stringify(entries));
            const set = Storage.prototype.setItem;
            window.audit = { writes: 0, random: 0, mode: 'primary', text: '' };
            Storage.prototype.setItem = function(key, value) {
                if (key === 'liuyaoHistory') {
                    audit.writes++;
                    if (denyStore) throw new DOMException('test storage quota', 'QuotaExceededError');
                }
                return set.call(this, key, value);
            };
            const originalRandom = Math.random;
            Math.random = function() { audit.random++; return originalRandom(); };
            const getRandom = crypto.getRandomValues.bind(crypto);
            crypto.getRandomValues = function(value) { audit.random++; return getRandom(value); };
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
                async writeText(text) {
                    if (audit.mode !== 'primary') throw new Error('test clipboard denial');
                    audit.text = text;
                },
            } });
            document.execCommand = function(command) {
                if (command !== 'copy' || audit.mode !== 'fallback') return false;
                audit.text = document.activeElement?.value || '';
                return true;
            };
        }, { entries, denyStore });
        page.audit = { requests, errors };
        return page;
    }
    async function test(name, entries, run, options) {
        const page = await prepare(entries, options);
        try {
            await run(page);
            assert.deepEqual(page.audit.errors, []);
            passed++;
            console.log('PASS', name);
        } finally {
            await page.context().close();
        }
    }
    async function capture(page, name) {
        if (screenshots) await page.waitForSelector('#toast.show', {state:'hidden'});
        if (screenshots) await page.screenshot({ path: path.join(screenshots, name + '.png'), fullPage: true, animations: 'disabled' });
    }
    async function openFixture(page, entry) {
        await page.goto(url);
        await restore(page, entry.question);
    }

    try {
        if (screenshots) await fs.mkdir(screenshots, { recursive: true });
        await test('same result, lazy loading, keyboard, chart and copy, all target widths', [fixture], async page => {
            await openFixture(page, fixture);
            const expectedTime = '起卦时间：2024-02-10 20:15:00（UTC+08:00）';
            assert.equal(await read(page, '#resultTime'), expectedTime);
            const before = await page.evaluate(() => ({ types: state.results, time: state.startedAt, random: audit.random }));
            assert.deepEqual(before.time, fixture.startedAt);
            assert.match(await read(page, '#resultBenGua'), /天山遁/);
            assert.match(await read(page, '#resultBianGua'), /风山渐/);
            assert.ok(!page.audit.requests.some(p => /najia|tyme4ts/.test(p)), page.audit.requests.join(', '));
            await capture(page, '01-simple-1280');
            await page.locator('#simpleResultTab').focus();
            await page.keyboard.press('ArrowRight');
            await rendered(page);
            await finished(page);
            assert.equal(await read(page, '#resultTime'), expectedTime);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'najiaResultTab');
            assert.equal(await read(page, '#resultDongYao'), '第4爻');
            assert.equal(await page.locator('.najia-table tr').count(), 7);
            assert.equal(await page.locator('.najia-table td').count(), 12);
            assert.equal(await page.locator('.najia-spirit').count(), 6);
            assert.equal(await page.locator('.najia-hidden-spirit').count(), 2);
            assert.equal(await page.locator('.najia-mark').count(), 2);
            assert.equal(await page.locator('.najia-motion').count(), 2);
            assert.match(await read(page, '.najia-table tbody tr:last-child'), /初爻.*伏神 子孙 甲子水/);
            assert.match(await read(page, '.najia-table tbody tr:nth-last-child(2)'), /二爻.*伏神 妻财 甲寅木/);
            assert.ok(page.audit.requests.includes('/vendor/tyme4ts/index.mjs'));
            const lazyFiles = page.audit.requests.filter(p => /najia|tyme4ts/.test(p)).length;
            for (const width of [1280, 768, 390, 375, 320]) {
                await page.setViewportSize({ width, height: 900 });
                assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, width);
                assert.ok(await page.locator('.najia-table').evaluate(table => [...table.querySelectorAll('tr')].every(row => {
                    const cells = [...row.cells];
                    return cells.every((cell, i) => cell.scrollWidth <= cell.clientWidth + 1 &&
                        (!i || cells[i-1].getBoundingClientRect().right <= cell.getBoundingClientRect().left + 1));
                })), width + ' table bound');
                if ([1280, 390, 320].includes(width)) await capture(page, ({1280:'02-moving-1280',390:'04-moving-390',320:'03-moving-320'})[width]);
            }
            await copy(page);
            await page.waitForFunction(() => audit.text.includes('【纳甲六爻排盘】'));
            const text = await page.evaluate(() => audit.text);
            assert.match(text, /四爻 腾蛇：.*动爻.*变.*动爻/);
            assert.match(text, /伏神 妻财 甲寅木/);
            assert.equal(text.split('\n')[2], expectedTime);
            assert.doesNotMatch(text, /jingfang-najia-(?:static|time)-v1/);
            assert.equal(text, text.trimEnd());
            await page.locator('.najia-rules summary').click();
            assert.match(await read(page, '.najia-rules[open]'), /23:00 子初换日/);
            assert.match(await read(page, '.najia-rules[open]'), /jingfang-najia-static-v1.*jingfang-najia-time-v1/s);
            assert.ok(!text.includes('【请解读】'));
            if (screenshots) await fs.writeFile(path.join(screenshots, 'najia-example.txt'), text);
            assert.ok(!(await page.locator('#aiModal').isVisible()));
            await page.evaluate(() => { audit.mode = 'fallback'; audit.text = ''; });
            await copy(page);
            await page.waitForFunction(() => audit.text.includes('【纳甲六爻排盘】'));
            await page.evaluate(() => { audit.mode = 'deny'; audit.text = ''; });
            await copy(page);
            await page.waitForSelector('#manualCopy:visible');
            assert.equal(await page.locator('#manualCopyText').inputValue(), text);
            assert.equal(await page.evaluate(() => document.activeElement.id), 'manualCopyText');
            await mode(page, 'simple');
            await page.evaluate(() => { audit.mode = 'primary'; });
            await page.getByRole('button', { name: /复制卦象/ }).click();
            await page.waitForSelector('#aiModal[open]');
            assert.match(await page.evaluate(() => audit.text), /【请解读】/);
            assert.ok((await page.evaluate(() => audit.text)).split('\n').includes(expectedTime));
            await page.keyboard.press('Escape');
            await mode(page, 'najia');
            await finished(page);
            assert.equal(page.audit.requests.filter(p => /najia|tyme4ts/.test(p)).length, lazyFiles);
            assert.deepEqual(await page.evaluate(() => ({ types: state.results, time: state.startedAt, random: audit.random })), before);
            assert.equal(await page.evaluate(() => audit.writes), 0);
            assert.deepEqual(await journal(page), [fixture]);
        });

        await test('static chart without changed column', [staticFixture], async page => {
            await openFixture(page, staticFixture);
            await mode(page, 'najia');
            await finished(page);
            assert.equal(await page.locator('.najia-table td').count(), 6);
            assert.equal(await page.locator('.najia-motion').count(), 0);
            assert.equal(await page.locator('.najia-hidden-spirit').count(), 0);
            await copy(page);
            await page.waitForFunction(() => audit.text.includes('无（静卦）'));
            assert.ok(!(await page.evaluate(() => audit.text)).includes('变卦：'));
            await capture(page, '05-static');
        });

        await test('old records, corrupt time, offset conflict and unknown rules', [missingFixture,
            { ...fixture, id: 2, question: '无偏移', startedAt: { iso: fixture.startedAt.iso } },
            { ...fixture, id: 3, question: '时间非法', startedAt: { ...fixture.startedAt, iso: 'invalid' } },
            { ...fixture, id: 4, question: '超出范围', startedAt: { ...fixture.startedAt, iso: '2101-02-01T00:00:00.000Z' } },
            { ...fixture, id: 5, question: '规则未知', schemaVersion: 1, najiaProfileId: 'future' },
            { ...fixture, id: 6, question: '时区冲突', startedAt: { ...fixture.startedAt, timeZone: 'Europe/Paris' } },
        ], async page => {
            await openFixture(page, missingFixture);
            const raw = await journal(page);
            for (const [question, note] of [[missingFixture.question, /原始起卦时间未记录/], ['无偏移', /缺少 UTC 偏移/],
                ['时间非法', /无效/], ['超出范围', /超出支持范围/], ['时区冲突', /本盘沿用原记录偏移/]]) {
                await restore(page, question);
                await mode(page, 'najia');
                await finished(page);
                assert.match(await read(page, '.najia-time'), note);
                if (question === '时区冲突') {
                    assert.match(await read(page, '.najia-time'), /时区规则不一致/);
                    assert.doesNotMatch(await read(page, '.najia-time'), /Europe\/Paris/);
                }
                assert.equal(await page.locator('.najia-spirit').count(), question === '时区冲突' ? 6 : 0);
                if (question === missingFixture.question) {
                    await capture(page, '07-legacy-no-time');
                    await copy(page);
                    await page.waitForFunction(() => audit.text.includes('四柱、月建、日辰、旬空及六神不可用'));
                    assert.ok(!(await page.evaluate(() => audit.text)).includes('2021/02/03'));
                }
            }
            await restore(page, '规则未知');
            await page.locator('#najiaResultTab').click();
            await page.waitForSelector('#simpleResult:visible');
            assert.match(await read(page, '#najiaStatus'), /版本未知/);
            assert.deepEqual(await journal(page), raw);
        });

        await test('critical time and two hidden spirits', [criticalFixture], async page => {
            await openFixture(page, criticalFixture);
            await mode(page, 'najia');
            await finished(page);
            assert.match(await read(page, '.najia-time'), /接近立春交节/);
            await copy(page);
            await page.waitForFunction(() => audit.text.includes('接近立春交节'));
            const text = await page.evaluate(() => audit.text);
            assert.equal(text.split('\n')[2], '起卦时间：2024-02-04 16:27:07（UTC+08:00）');
            assert.match(text, /日柱 戊戌.*时柱 庚申/);
            await capture(page, '08-critical');
            await page.locator('.najia-table').screenshot(screenshots
                ? { path: path.join(screenshots, '06-hidden-spirits.png'), animations: 'disabled' }
                : { animations: 'disabled' });
        });

        const offsetFixtures = [
            [{ ...fixture, id: 105, question: '子初前一毫秒', startedAt: {
                iso: '2024-02-10T17:14:59.999Z', utcOffsetMinutes: 345, timeZone: 'Asia/Kathmandu',
            } }, '起卦时间：2024-02-10 22:59:59（UTC+05:45）', /日柱 甲辰.*时柱 乙亥/],
            [{ ...fixture, id: 106, question: '负半小时偏移', startedAt: {
                iso: '2024-02-10T02:00:00.161Z', utcOffsetMinutes: -210, timeZone: 'America/St_Johns',
            } }, '起卦时间：2024-02-09 22:30:00（UTC-03:30）', /时柱/],
        ];
        await test('history, display and copy agree across saved offsets', offsetFixtures.map(([entry]) => entry), async page => {
            await page.goto(url);
            for (const [entry, expected, pillars] of offsetFixtures) {
                await page.getByRole('button', { name: /📜 历史/ }).click();
                const row = page.locator('.history-item').filter({ hasText: entry.question });
                assert.equal(await row.locator('.h-time').textContent(), expected);
                await row.locator('.h-question').click();
                assert.equal(await read(page, '#resultTime'), expected);
                await mode(page, 'najia');
                await finished(page);
                assert.equal(await read(page, '#resultTime'), expected);
                await copy(page);
                await page.waitForFunction(value => audit.text.split('\n')[2] === value, expected);
                assert.match(await page.evaluate(() => audit.text), pillars);
                assert.deepEqual(await page.evaluate(() => state.startedAt), entry.startedAt);
            }
            assert.deepEqual(await journal(page), offsetFixtures.map(([entry]) => entry));
        });

        for (const denyStore of [false, true]) {
            await test('manual new record, single write attempt, storage denied=' + denyStore, [fixture], async page => {
                await page.goto(url);
                await page.locator('#questionInput').fill('新记录验收');
                await page.getByRole('button', { name: /开始起卦/ }).click();
                await page.locator('[data-mode=manual]').click();
                for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '三正', exact: true }).click();
                await page.waitForSelector('#simpleResult:visible');
                const saved = await journal(page);
                if (denyStore) {
                    assert.deepEqual(saved, [fixture]);
                    assert.ok(await page.locator('#historySaveWarning').isVisible());
                } else {
                    assert.deepEqual([saved[0].schemaVersion, saved[0].najiaProfileId], [current.schemaVersion, current.najiaProfileId]);
                    assert.equal(saved[0].question, '新记录验收');
                    assert.deepEqual(saved[0].startedAt, await page.evaluate(() => state.startedAt));
                }
                await mode(page, 'najia');
                await finished(page);
                assert.ok(!(await read(page, '#najiaChart')).includes('旧记录'));
                assert.equal(await page.evaluate(() => audit.writes), 1);
            }, { denyStore });
        }

        await test('static module 404, manual retry succeeds', [fixture], async page => {
            let count = 0;
            await page.route(/najia-static\.mjs/, route => ++count === 1 ? route.fulfill({ status: 404 }) : route.continue());
            await openFixture(page, fixture);
            await page.locator('#najiaResultTab').click();
            await page.getByRole('button', { name: '重试纳甲加载' }).waitFor();
            assert.ok(await page.locator('#simpleResult').isVisible());
            await page.locator('#najiaRetry').click();
            await rendered(page);
            await finished(page);
            assert.equal(count, 2);
        });

        await test('static calculation exception falls back to simple', [fixture], async page => {
            await page.route(/najia-static\.mjs/, route => route.fulfill({
                contentType:'text/javascript', body:'export function computeStaticNajia(){throw new Error("test");}',
            }));
            await openFixture(page, fixture);
            await page.locator('#najiaResultTab').click();
            await page.waitForFunction(() => document.querySelector('#najiaStatus').textContent.includes('静态纳甲计算失败'));
            assert.ok(await page.locator('#simpleResult').isVisible());
        });

        await test('time module 404 leaves static chart and retries', [fixture], async page => {
            let count = 0;
            await page.route(/najia-time\.mjs/, route => ++count === 1 ? route.fulfill({ status: 404 }) : route.continue());
            await openFixture(page, fixture);
            await mode(page, 'najia');
            await finished(page);
            assert.match(await read(page, '.najia-time'), /时间模块加载失败/);
            assert.equal(await page.locator('.najia-table td').count(), 12);
            await capture(page, '09-time-failure');
            await page.getByRole('button', { name: '重试时间加载' }).click();
            await finished(page);
            assert.equal(await page.locator('.najia-spirit').count(), 6);
        });

        await test('vendor missing keeps static chart usable', [fixture], async page => {
            await page.route('**/vendor/tyme4ts/index.mjs', route => route.fulfill({ status: 404 }));
            await openFixture(page, fixture);
            await mode(page, 'najia');
            await finished(page);
            assert.match(await read(page, '.najia-time'), /历法资源加载失败/);
            await copy(page);
            await page.waitForFunction(() => audit.text.includes('历法资源加载失败'));
        });

        await test('delayed time, rapid toggle, restore other history, reset', [fixture, missingFixture], async page => {
            let release;
            const hold = new Promise(resolve => { release = resolve; });
            await page.route('**/najia-time.mjs', async route => { await hold; await route.continue(); });
            try {
                await openFixture(page, fixture);
                await mode(page, 'najia');
                await rendered(page);
                assert.ok(await page.locator('#copyNajiaButton').isDisabled());
                await mode(page, 'simple');
                await mode(page, 'najia');
                await restore(page, missingFixture.question);
                await mode(page, 'najia');
                await rendered(page);
                release();
                await finished(page);
                assert.match(await read(page, '.najia-time'), /原始起卦时间未记录/);
                assert.equal(page.audit.requests.filter(p => p === '/najia-time.mjs').length, 1);
                await page.locator('#najiaResult').getByRole('button', { name: /重新起卦/ }).click();
                await page.waitForSelector('#stepQuestion:visible');
                assert.equal(await read(page, '#najiaChart'), '');
            } finally { release(); }
        });

        await test('reset during delayed static import drops stale chart', [fixture], async page => {
            let release;
            const hold = new Promise(resolve => { release = resolve; });
            await page.route('**/najia-static.mjs', async route => { await hold; await route.continue(); });
            try {
                await openFixture(page, fixture);
                const staticRequest = page.waitForRequest('**/najia-static.mjs');
                await mode(page, 'najia');
                await staticRequest;
                await page.locator('#najiaResult').getByRole('button', { name: /重新起卦/ }).click();
                release();
                await page.waitForSelector('#stepQuestion:visible');
                await restore(page, fixture.question);
                assert.equal(await read(page, '#najiaChart'), '');
                await mode(page, 'najia');
                await rendered(page);
                await finished(page);
            } finally { release(); }
        });
        assert.deepEqual(blockedOrigins, []);
        console.log('R4-D', engine, browser.version(), passed, 'passed');
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
