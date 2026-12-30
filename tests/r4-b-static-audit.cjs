'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const appPath = path.join(root, 'app.js');
const read = file => fs.readFileSync(path.join(root, file));
const chartData = require('./fixtures/r4-b1/static-charts.json');
const changeData = require('./fixtures/r4-b1/change-cases.json');
const sourceTables = require('./fixtures/r4-b1/source-tables.json');

function loadOracle() {
    // Execute only the immutable oracle definition already reviewed in R1.
    const source = read('tests/r1-core-audit.cjs').toString();
    const start = source.indexOf('const trigram = ');
    const end = source.indexOf('const denominations = ');
    assert.ok(start >= 0 && end > start, 'The R1 oracle moved');
    const oracle = vm.runInNewContext(source.slice(start, end) + '\nJSON.stringify(Object.fromEntries(oracle))', { assert });
    return JSON.parse(oracle);
}

function adapterFor({ getBenGua, getBianGua, getDongYao }) {
    function asHexagram({ name, shangGua, xiaGua }) {
        return { name, upper: shangGua, lower: xiaGua };
    }
    return types => {
        const base = asHexagram(getBenGua(types));
        const movingPositions = getDongYao(types);
        const changed = movingPositions.length ? asHexagram(getBianGua(types)) : null;
        return { base, changed, movingPositions };
    };
}

async function nodeAudit(data) {
    const inertElement = {};
    let appRandomCalls = 0;
    const context = vm.createContext({
        document: {
            getElementById: () => inertElement,
            querySelector: () => inertElement,
            addEventListener() {},
        },
        localStorage: { getItem: () => null },
        forbidRandom() {
            appRandomCalls++;
            throw new Error('Unexpected random call in app VM');
        },
    });
    vm.runInContext('Math.random = forbidRandom; const crypto = { getRandomValues: forbidRandom };', context);
    vm.runInContext(fs.readFileSync(appPath, 'utf8'), context, { filename: appPath });

    const { checkMatrix } = await import('./r4-b-matrix.mjs');
    const deriveBase = adapterFor(context);
    const result = checkMatrix(data, deriveBase);
    assert.equal(appRandomCalls, 0);
    // Exercise the guard without mutating production files or the fixture.
    const source = read('najia-static.mjs').toString();
    const corrupted = source.replace('mask: 0b010111', 'mask: 0b011111');
    assert.notEqual(source, corrupted);
    const { computeStaticNajia } = await import('data:text/javascript;base64,' + Buffer.from(corrupted).toString('base64'));
    assert.deepEqual(computeStaticNajia(Array(6).fill('少阳'), deriveBase), {
        ok: false, error: { code: 'RULE_DATA_INCONSISTENT', position: null },
    });
    console.log('Node ' + process.version, JSON.stringify({ ...result, ruleDataGuard: 1 }));
}

async function chromiumAudit(data) {
    const { chromium } = require('playwright');
    const mime = {
        '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png',
    };
    // Load the original classic script with the same relative URLs as the app.
    const server = http.createServer((request, response) => {
        const url = new URL(request.url, 'http://localhost');
        const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
        const type = mime[path.extname(file)];
        if (!file.startsWith(root + path.sep) || !type) return response.writeHead(404).end();
        fs.readFile(file, (error, bytes) => {
            if (error) return response.writeHead(404).end();
            response.writeHead(200, { 'Content-Type': type }).end(bytes);
        });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    let browser;
    try {
        const executablePath = process.env.R4_CHROMIUM_PATH;
        browser = await chromium.launch({ executablePath });
        const origin = 'http://127.0.0.1:' + server.address().port;
        const page = await browser.newPage();
        const outbound = [];
        await page.route('**/*', route => {
            if (new URL(route.request().url()).origin === origin) return route.continue();
            outbound.push(route.request().url());
            return route.abort();
        });
        await page.goto(origin);
        // Keep the adapter identical across runtimes and bind the actual browser globals.
        const defineAdapter = '(' + adapterFor.toString() + ')';
        await page.addScriptTag({ content: 'const deriveR4Base = ' + defineAdapter + '({getBenGua, getBianGua, getDongYao});' });
        const result = await page.evaluate(async input => {
            const { checkMatrix } = await import('/tests/r4-b-matrix.mjs');
            return checkMatrix(input, deriveR4Base);
        }, data);
        assert.deepEqual(outbound, []);
        console.log('Chromium ' + browser.version(), JSON.stringify({ ...result, outbound: outbound.length }));
    } finally {
        await browser?.close();
        await new Promise(resolve => server.close(resolve));
    }
}

async function main() {
    const data = {
        charts: chartData.charts,
        cases: changeData.cases,
        oracle: loadOracle(),
        reference: { relationMatrix: sourceTables.relationMatrix, elementOrder: sourceTables.elementOrder },
    };
    await nodeAudit(data);
    if (process.argv.includes('--chromium')) await chromiumAudit(data);
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
