'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium, firefox, webkit } = require('playwright');

const engine = process.env.R4_BROWSER || 'chromium';
const url = process.env.R4_E_URL || 'http://127.0.0.1:3018/';
const baselineUrl = process.env.R4_E_BASELINE;
const screenshots = process.env.R4_E_SCREENSHOTS;
const widths = [320, 375, 390, 768, 1280];
const chart = {
    id: 101, question: '这一项计划接下来如何推进？',
    startedAt: { iso: '2024-02-10T12:15:00.000Z', utcOffsetMinutes: 480, timeZone: 'Asia/Shanghai' },
    types: ['少阴', '少阴', '少阳', '老阳', '少阳', '少阳'],
};

const geometry = page => page.evaluate(() => Object.fromEntries(['.container', '#stepResult'].map(selector => {
    const { x, width } = document.querySelector(selector).getBoundingClientRect();
    return [selector, { x, width }];
})));

const press = (page, text) => page.getByRole('tab', { name: text, exact: true }).click();
const table = page => page.getByRole('table', { name: '六爻排盘' });

async function prepare(browser, origin, record, width) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, timezoneId: 'America/New_York' });
    await page.addInitScript(record => localStorage.setItem('liuyaoHistory', JSON.stringify([record])), record);
    await page.goto(origin);
    await page.getByRole('button', { name: /历史/ }).click();
    await page.locator('.history-item').click();
    await page.waitForSelector('#simpleResult:visible');
    return page;
}

async function capture(locator, name) {
    if (!screenshots) return;
    await locator.screenshot({ animations: 'disabled', path: path.join(screenshots, name + '.png') });
}

async function palette(page) {
    return page.locator('#najiaResultTab').evaluate(tab => {
        const { backgroundColor, borderTopWidth, outlineStyle, outlineWidth } = getComputedStyle(tab);
        return { backgroundColor, borderTopWidth, outlineStyle, outlineWidth };
    });
}

(async () => {
    if (screenshots) await fs.mkdir(screenshots, { recursive: true });
    const browser = await { chromium, firefox, webkit }[engine].launch(
        engine === 'chromium' ? { executablePath: process.env.CHROMIUM || '/usr/bin/chromium' } : {});
    try {
        if (baselineUrl && screenshots) {
            const before = await prepare(browser, baselineUrl, chart, 320);
            await press(before, '纳甲');
            await table(before).waitFor();
            await before.waitForSelector('#toast.show', { state: 'hidden' });
            await capture(table(before), 'compare-before-lines-320');
            await capture(before.locator('.result-tabs'), 'compare-before-tabs-320');
            await before.context().close();
        }
        for (const width of widths) {
            const page = await prepare(browser, url, chart, width);
            const simple = await geometry(page);
            await press(page, '纳甲');
            await table(page).waitFor();
            await page.waitForFunction(() => !document.querySelector('#copyNajiaButton').disabled);
            const najia = await geometry(page);
            assert.deepEqual(najia, simple, width + ' outer geometry');
            assert.equal(await page.getByRole('tab', { name: '纳甲', selected: true }).count(), 1);
            assert.equal(await table(page).getByRole('columnheader').count(), 3);
            assert.equal(await table(page).getByRole('rowheader').count(), 6);
            const layout = await page.evaluate(() => {
                const grid = document.querySelector('.najia-table');
                const tokens = [...grid.querySelectorAll('.najia-line-details > span')];
                const hidden = [...grid.querySelectorAll('.najia-hidden-spirit')];
                const glyphs = [...grid.querySelectorAll('.najia-glyph')];
                const cells = [...grid.querySelectorAll('td,th')];
                return {
                    overflow: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
                    tokens: tokens.length,
                    intact: tokens.every(token => {
                        const range = document.createRange();
                        range.selectNodeContents(token);
                        return range.getClientRects().length === 1;
                    }),
                    hidden: hidden.length,
                    wrapping: hidden.map(details => {
                        const [label, pair] = details.children;
                        return label.getBoundingClientRect().top < pair.getBoundingClientRect().top;
                    }),
                    glyphWidths: [...new Set(glyphs.map(glyph => glyph.getBoundingClientRect().width))],
                    yin: glyphs.some(glyph => glyph.classList.contains('is-yin')),
                    yang: glyphs.some(glyph => !glyph.classList.contains('is-yin')),
                    columnsFit: cells.every(cell => cell.scrollWidth <= cell.clientWidth + 1),
                };
            });
            assert.equal(layout.overflow, 0);
            assert.ok(layout.intact);
            assert.equal(layout.tokens, 28);
            assert.equal(layout.hidden, 2);
            assert.ok(layout.yin && layout.yang && layout.columnsFit);
            assert.deepEqual(layout.glyphWidths, [width <= 420 ? 40 : 46]);
            if (width === 1280) assert.deepEqual(layout.wrapping, [false, false]);

            if ([320, 1280].includes(width)) {
                await page.waitForSelector('#toast.show', { state: 'hidden' });
                await page.mouse.move(1, 1);
                const mouse = await palette(page);
                assert.equal(mouse.outlineStyle, 'none');
                assert.equal(mouse.borderTopWidth, '1px');
                if (width === 320) {
                    await capture(table(page), 'compare-after-lines-320');
                    await capture(page.locator('.result-tabs'), 'compare-after-tabs-mouse-320');
                }
                await page.locator('#najiaResultTab').hover();
                await page.waitForFunction(previous =>
                    getComputedStyle(document.querySelector('#najiaResultTab')).backgroundColor !== previous, mouse.backgroundColor);
                await page.mouse.move(1, 1);
                await page.keyboard.press('ArrowLeft');
                await page.waitForSelector('#simpleResult:visible');
                await page.keyboard.press('ArrowRight');
                await page.waitForSelector('#najiaResult:visible');
                const keyboard = await palette(page);
                assert.equal(await page.evaluate(() => document.activeElement.id), 'najiaResultTab');
                assert.equal(keyboard.outlineStyle, 'solid');
                assert.equal(keyboard.outlineWidth, '2px');
                if (width === 320) await capture(page.locator('.result-tabs'), 'compare-after-tabs-keyboard-320');
            }
            await press(page, '简易');
            assert.deepEqual(await geometry(page), simple, 'repeated switch');
            console.log(JSON.stringify({ engine, width, simple, najia, ...layout }));
            await page.context().close();
        }
        const still = await prepare(browser, url, { ...chart, types: Array(6).fill('少阳') }, 320);
        await press(still, '纳甲');
        await table(still).waitFor();
        assert.equal(await table(still).getByRole('columnheader').count(), 2);
        assert.equal(await table(still).getByRole('rowheader').count(), 6);
        console.log(engine, browser.version(), '5 widths + static layout passed');
        await still.context().close();
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
