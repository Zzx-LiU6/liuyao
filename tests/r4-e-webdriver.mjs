import assert from 'node:assert/strict';

const driver = process.env.R4_E_WEBDRIVER_URL;
const product = process.env.R4_E_URL || 'http://127.0.0.1:3018/';
const build = process.env.R4_E_BROWSER;
const binary = process.env.R4_E_BROWSER_BINARY;
assert.ok(driver && binary && ['firefox', 'MiniBrowser'].includes(build));

async function request(path, method = 'GET', value) {
    let response;
    try {
        response = await fetch(driver + path, {
            method, ...(value === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }),
            signal: AbortSignal.timeout(45000),
        });
    } catch (error) {
        throw new Error(method + ' ' + path + ': ' + error.message, { cause: error });
    }
    const body = await response.json();
    assert.ok(response.ok, JSON.stringify(body));
    return body.value;
}

const options = build === 'firefox'
    ? { 'moz:firefoxOptions': { binary, args: ['-headless'] } }
    : { 'webkitgtk:browserOptions': { binary } };
const { sessionId, capabilities } = await request('/session', 'POST', {
    capabilities: { alwaysMatch: build === 'firefox' ? { browserName: build, ...options } : options },
});
const session = '/session/' + sessionId;
const execute = (script, ...args) => request(session + '/execute/sync', 'POST', { script, args });
const find = async selector => Object.values(await request(session + '/element', 'POST', {
    using: 'css selector', value: selector,
}))[0];
const click = async selector => request(session + '/element/' + await find(selector) + '/click', 'POST', {});
const key = async (selector, value) =>
    request(session + '/element/' + await find(selector) + '/value', 'POST', { text: value });

async function check(signal) {
    for (let i = 0; i < 50; i++) {
        if (await execute('return Boolean(' + signal + ')')) return;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Missing browser state: ' + signal);
}
const record = {
    id: 1, question: '最终布局验收',
    types: ['少阴', '少阴', '少阳', '老阳', '少阳', '少阳'],
    startedAt: { iso: '2024-02-10T12:15:00.000Z', utcOffsetMinutes: 480 },
};
const geometry = () => execute(`return ['.container','#stepResult'].map(s => {
    const {x,width} = document.querySelector(s).getBoundingClientRect(); return {x,width};
});`);

try {
    await request(session + '/window/rect', 'POST', { x: 0, y: 0, width: 1480, height: 970 });
    for (const width of [320, 375, 390, 768, 1280]) {
        await request(session + '/frame', 'POST', { id: null });
        await request(session + '/url', 'POST', { url: product });
        // Standard native browsers can enforce window chrome minimums.
        // A same-origin iframe lets the actual page receive each exact CSS viewport.
        await execute(`
            document.body.replaceChildren();
            const fixture = document.createElement('iframe');
            fixture.style.cssText = 'position:fixed; left:0; top:0; border:0; height:900px; width:' + arguments[0] + 'px';
            fixture.src = arguments[1];
            document.body.append(fixture);
        `, width, product);
        const frame = await find('iframe');
        await request(session + '/frame', 'POST', { id: { 'element-6066-11e4-a52e-4f735466cecf': frame } });
        await check('document.readyState === "complete" && document.querySelector("#historyModal")');
        await execute('localStorage.setItem("liuyaoHistory",JSON.stringify([arguments[0]])); window.loadHistory();', record);
        await click('button[onclick^="openHistoryModal"]');
        await check('document.querySelector(".history-item")');
        await click('.history-item');
        const before = await geometry();
        await click('#najiaResultTab');
        await check('!document.querySelector("#copyNajiaButton")?.disabled && document.querySelector(".najia-table")');
        const after = await geometry();
        assert.deepEqual(after, before, width + ' result container');
        assert.deepEqual(await execute(`return [innerWidth, document.documentElement.scrollWidth <= innerWidth,
            document.querySelectorAll(".najia-table thead th[scope=col]").length,
            document.querySelectorAll(".najia-table tbody th[scope=row]").length,
            document.querySelectorAll(".najia-hidden-spirit").length,
            document.querySelectorAll(".najia-spirit").length,
            [...new Set([...document.querySelectorAll(".najia-glyph")].map(x => x.getBoundingClientRect().width))],
            [...document.querySelectorAll(".najia-line-details > span")].every(x => {
                const range = document.createRange(); range.selectNodeContents(x);
                return range.getClientRects().length === 1;
            })];`), [width, true, 3, 6, 2, 6, [width < 421 ? 40 : 46], true]);
        await execute(`
            window.testCopy = "";
            Object.defineProperty(navigator, "clipboard", {configurable:true,value:{
                async writeText(text) { window.testCopy = text; }
            }});
            // Test the application callback with a fake clipboard. Native
            // clipboard permissions are covered by the Chromium regression.
            document.querySelector("#copyNajiaButton").click();
        `);
        await check('window.testCopy.includes("伏神 妻财 甲寅木")');
        await key('#najiaResultTab','\uE012');
        await check('document.querySelector("#simpleResultTab").getAttribute("aria-selected") === "true"');
        await key('#simpleResultTab','\uE014');
        assert.deepEqual(await execute(`
            const t = document.querySelector('#najiaResultTab');
            return [t.getAttribute('aria-selected'), document.activeElement === t, getComputedStyle(t).outlineWidth];
        `), ['true', true, '2px']);
        console.log(JSON.stringify({ browser: capabilities.browserName, version: capabilities.browserVersion, width, before, after }));
    }
} finally {
    await request(session, 'DELETE');
}
