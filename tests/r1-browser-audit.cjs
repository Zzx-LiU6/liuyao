'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const mime = new Map([
    ['/index.html', 'text/html; charset=utf-8'], ['/style.css', 'text/css'],
    ['/app.js', 'text/javascript'], ['/images/coin-front.png', 'image/png'],
    ['/images/coin-back.png', 'image/png'],
]);
const server = http.createServer(async (req, res) => {
    const file = req.url === '/' ? '/index.html' : req.url;
    if (!mime.has(file)) {
        res.writeHead(404).end();
        return;
    }
    try {
        res.writeHead(200, { 'Content-Type': mime.get(file), 'Cache-Control': 'no-store' });
        res.end(await fs.readFile(path.join(root, file)));
    } catch (error) {
        res.destroy(error);
    }
});
const legacy = {
    id: 101, time: '2021/02/03 04:05:06', question: '历史样本',
    benGua: '旧本卦', bianGua: '旧变卦', dongYao: '第2爻', guaXiang: '旧卦象',
    types: ['少阴', '少阴', '少阴', '少阳', '少阴', '老阳'],
};
const inertQuestion = '<b data-r1-marker>示例 & "双引号" \'单引号\'</b>';
const keys = ['stepQuestion', 'stepCasting', 'stepResult'];
const buttons = ['三正', '二正一反', '一正二反', '三反'];
const coinRoute = /\/images\/coin-(front|back)\.png$/;

const question = (page, q = 'R1 测试') => page.locator('#questionInput').fill(q);
const start = async (page, q) => {
    await question(page, q);
    await page.getByRole('button', { name: /开始起卦/ }).click();
};
const manual = page => page.locator('[data-mode=manual]').click();
const electronic = page => page.locator('[data-mode=electronic]').click();
const enterLine = (page, label) => page.getByRole('button', { name: label, exact: true }).click();
const throwCoin = page => page.locator('#throwBtn').click();
const history = page => page.getByRole('button', { name: /📜 历史/ }).click();
const openRecord = async (page, record = legacy) => {
    await history(page);
    await page.getByText(record.question, { exact: true }).and(page.locator('.h-question')).click();
};
const copy = page => page.getByRole('button', { name: /复制卦象/ }).click();
const text = (page, selector) => page.locator(selector).textContent();
const stateSnapshot = page => page.evaluate(() => ({
    ...JSON.parse(JSON.stringify(state)), progress: document.getElementById('progressText').textContent,
}));
const journal = page => page.evaluate(() => JSON.parse(localStorage.getItem('liuyaoHistory') || '[]'));
async function visibleSteps(page) {
    const visible = [];
    for (const key of keys) {
        if (await page.locator('#' + key).isVisible()) visible.push(key);
    }
    return visible;
}

async function fixedCoins(page, sides = [false, false, false]) {
    await page.addInitScript(values => {
        let i = 0;
        Object.defineProperty(crypto, 'getRandomValues', {
            value(buffer) {
                buffer[0] = values[i++ % values.length] ? 0xffffffff : 0;
                return buffer;
            },
        });
    }, sides);
}

const waitForPhase = (page, phase) => page.waitForFunction(expected => state.phase === expected, phase);
const reset = page => page.getByRole('button', { name: /↺ 重来/ }).click();

async function finishCoinAnimations(page) {
    await page.locator('.coin-3d').evaluateAll(coins => {
        for (const coin of coins) {
            for (const animation of coin.getAnimations()) animation.finish();
        }
    });
    await waitForPhase(page, 'settling');
}

async function reachFinalManualReveal(page) {
    await manual(page);
    for (const label of Array(6).fill('三正')) await enterLine(page, label);
    assert.equal((await stateSnapshot(page)).step, 6);
    await waitForPhase(page, 'revealing');
}

async function finishManual(page, choices = Array(6).fill('三正'), q) {
    await start(page, q);
    await manual(page);
    for (const label of choices) await enterLine(page, label);
    await page.locator('#stepResult').waitFor();
}

async function mockClipboard(page, scenario) {
    await page.evaluate(mode => {
        window.r1Copied = null;
        window.readNativeClipboard ??= navigator.clipboard?.readText?.bind(navigator.clipboard);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: mode === 'missing' ? undefined : {
                writeText(value) {
                    if (mode === 'primary') {
                        window.r1Copied = value;
                        return Promise.resolve();
                    }
                    if (mode === 'sync') throw new TypeError('R3 synchronous failure');
                    return Promise.reject(new DOMException('R1 denied', 'NotAllowedError'));
                },
            },
        });
        document.execCommand = command => {
            if (mode === 'fallbackThrows') throw new Error('R3 fallback failure');
            if (command !== 'copy' || !['fallback', 'missing', 'sync'].includes(mode)) return false;
            window.r1Copied = document.activeElement.value;
            return true;
        };
    }, scenario);
}

async function checkCoinFaceAngles(page, angles, animated = false) {
    const imageUrls = await page.evaluate(() => coinImageUrls.slice());
    assert.ok(imageUrls.every(url => url?.startsWith('blob:')));
    assert.notEqual(imageUrls[0], imageUrls[1]);
    const coin = await page.locator('.coin-3d').evaluateAll(nodes => nodes.map(node => {
        const front = node.querySelector('.front');
        const back = node.querySelector('.back');
        return {
            angle: parseFloat(node.style.getPropertyValue('--final-y')),
            matrixM11: new DOMMatrixReadOnly(getComputedStyle(node).transform).m11,
            front: getComputedStyle(front).backgroundImage,
            back: getComputedStyle(back).backgroundImage,
            frontMatrix: new DOMMatrixReadOnly(getComputedStyle(front).transform).m11,
            backMatrix: new DOMMatrixReadOnly(getComputedStyle(back).transform).m11,
        };
    }));
    assert.equal(coin.length, 3);
    for (const [i, sides] of coin.entries()) {
        assert.ok(Math.abs(sides.angle - angles[i]) <= 5, JSON.stringify(coin));
        assert.equal(Math.sign(sides.matrixM11), angles[i] ? -1 : 1, JSON.stringify(coin));
        assert.equal(sides.front, `url("${imageUrls[0]}")`);
        assert.equal(sides.back, `url("${imageUrls[1]}")`);
        assert.equal(sides.frontMatrix, 1);
        assert.equal(sides.backMatrix, -1);
    }
    if (animated) console.log('  落定后的 Y 轴目标角（度）', coin.map(side => side.angle));
}

async function run() {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/`;
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
    let pass = 0;
    let fail = 0;
    console.log(`Chromium ${browser.version()}, Playwright ${require('playwright/package.json').version}`);
    async function test(name, fn, options = {}) {
        const ctx = await browser.newContext(options.context);
        if (options.entries) {
            await ctx.addInitScript(entries => {
                if (!sessionStorage.getItem('r1Seeded')) {
                    localStorage.setItem('liuyaoHistory', JSON.stringify(entries));
                    sessionStorage.setItem('r1Seeded', '1');
                }
            }, options.entries);
        }
        const page = await ctx.newPage();
        page.setDefaultTimeout(6500);
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        try {
            await fn(page, ctx, errors);
            console.log('PASS', name);
            pass++;
        } catch (error) {
            console.log('FAIL', name, error.message);
            if (errors.length) console.log('  pageerror', JSON.stringify(errors));
            fail++;
        } finally {
            await ctx.close();
        }
    }
    const goCold = page => page.goto(url, { waitUntil: 'domcontentloaded' });
    const ready = page => page.waitForFunction(() => coinImageStatus === 'ready');
    const go = async page => {
        await goCold(page);
        await ready(page);
    };

    const sideOf = request => request.url().includes('coin-front.png') ? 'front' : 'back';
    const retryImages = page => page.locator('#retryCoinImages').click();
    const statusText = page => text(page, '#coinImageHint');

    async function holdImages(page) {
        const releases = {};
        const gates = Object.fromEntries(['front', 'back'].map(side =>
            [side, new Promise(resolve => { releases[side] = resolve; })]));
        await page.route(coinRoute, async route => {
            await gates[sideOf(route.request())];
            await route.continue().catch(() => {}); // Request may already have timed out or closed.
        });
        return releases;
    }

    async function assertThrowBlocked(page) {
        assert.equal(await page.locator('#throwBtn').isDisabled(), true);
        await page.evaluate(() => { document.getElementById('throwBtn').click(); throwOnce(); });
        assert.deepEqual((await stateSnapshot(page)).results, []);
        assert.equal(await page.locator('.coin-3d').count(), 0);
    }

    try {
        for (const [i, expected] of ['老阴', '少阳', '少阴', '老阳'].entries()) {
            await test(`手动按钮 ${buttons[i]} 对应 ${expected}`, async page => {
                await go(page);
                await start(page);
                await manual(page);
                await enterLine(page, buttons[i]);
                const angles = await page.locator('.coin-3d').evaluateAll(coins => coins.map(coin =>
                    parseFloat(coin.style.getPropertyValue('--final-y')) < 90 ? 0 : 180));
                assert.equal(angles.filter(angle => angle === 180).length, i);
                await checkCoinFaceAngles(page, angles);
                assert.deepEqual((await stateSnapshot(page)).results, [expected]);
            });
        }

        await test('BUG-10 电子初始、真实模式和切回时的提示显隐', async page => {
            await go(page);
            await start(page);
            assert.equal(await page.locator('#manualHint').isVisible(), false);
            await manual(page);
            assert.equal(await page.locator('#manualHint').isVisible(), true);
            await electronic(page);
            assert.equal(await page.locator('#manualHint').isVisible(), false);
        });

        await test('新记录保存、刷新和静卦显示', async page => {
            await go(page);
            await finishManual(page, Array(6).fill('一正二反'));
            const snapshot = await stateSnapshot(page);
            const [entry] = await journal(page);
            assert.equal(snapshot.step, 6);
            assert.equal(await text(page, '#resultBianGua'), '无（静卦）');
            assert.equal(await text(page, '#resultDongYao'), '无动爻');
            assert.deepEqual(entry.types, snapshot.results);
            await page.reload();
            await history(page);
            assert.match(await text(page, '.h-gua'), /静卦.*无/);
            assert.deepEqual(await journal(page), [entry]);
        });

        await test('爻位排列、阴阳、动爻及结果与复制文本一致', async page => {
            await go(page);
            await finishManual(page, ['三正', '一正二反', '二正一反', '三反', '一正二反', '三正']);
            await mockClipboard(page, 'primary');
            await copy(page);
            const exported = await page.evaluate(() => window.r1Copied);
            assert.deepEqual((await stateSnapshot(page)).results,
                ['老阴', '少阴', '少阳', '老阳', '少阴', '老阴']);
            const labels = ['上爻', '五爻', '四爻', '三爻', '二爻', '初爻'];
            assert.deepEqual(await page.locator('#yaoRecord .label').allTextContents(), labels);
            assert.deepEqual(await page.locator('#resultYaoDetail .label').allTextContents(), labels);
            assert.deepEqual(await page.locator('#yaoRecord .yao-row').evaluateAll(rows => rows.map(row =>
                [Boolean(row.querySelector('.yang-line')), Boolean(row.querySelector('.dong-mark'))])),
            [[false, true], [false, false], [true, true], [true, false], [false, false], [false, true]]);
            assert.deepEqual(await page.locator('#resultYaoDetail .row').evaluateAll(rows => rows.map(row =>
                [row.querySelector('span[style]').style.width === '72px', Boolean(row.querySelector('.dong-mark'))])),
            [[false, true], [false, false], [true, true], [true, false], [false, false], [false, true]]);
            assert.deepEqual(exported.split('\n').slice(10, 16), [
                '上爻：━ ━  ✦ 动爻', '五爻：━ ━', '四爻：━━━━━  ✦ 动爻', '三爻：━━━━━', '二爻：━ ━', '初爻：━ ━  ✦ 动爻',
            ]);
            for (const [label, selector] of [['本卦', '#resultBenGua'], ['变卦', '#resultBianGua']]) {
                const expected = (await text(page, selector)).replace('↑', '上').replace('↓', '下');
                assert.ok(exported.includes(`${label}：${expected}`));
            }
            assert.ok(exported.includes('动爻：第1爻、第4爻、第6爻'));
        });

        await test('BUG-02 历史列表以原始爻数据计算并与恢复、导出一致', async page => {
            await go(page);
            await history(page);
            const listed = await text(page, '.h-gua');
            await page.locator('.h-question').click();
            const restored = await text(page, '#resultBenGua');
            const changed = await text(page, '#resultBianGua');
            const moving = await text(page, '#resultDongYao');
            await mockClipboard(page, 'primary');
            await copy(page);
            const exported = await page.evaluate(() => window.r1Copied);
            assert.deepEqual((await stateSnapshot(page)).results, legacy.types);
            assert.ok(exported.includes(restored.replace('↑', '上').replace('↓', '下')));
            assert.ok(exported.includes(changed.replace('↑', '上').replace('↓', '下')));
            assert.equal(moving, '第6爻');
            assert.ok(exported.includes('动爻：第6爻'));
            assert.deepEqual(await journal(page), [legacy]);
            console.log('  历史列表 / 恢复结果', listed.trim(), '/', restored, changed, moving);
            assert.ok(listed.includes(restored.split('（')[0]) && listed.includes(changed.split('（')[0]) &&
                listed.includes(moving), listed);
        }, { entries: [legacy] });

        for (const origin of keys) {
            await test(`BUG-11 从 ${origin} 恢复时只显示结果页`, async page => {
                await go(page);
                if (origin === 'stepCasting') await start(page);
                if (origin === 'stepResult') await finishManual(page);
                assert.deepEqual(await visibleSteps(page), [origin]);
                await openRecord(page);
                assert.equal(await page.locator('#historyModal').isVisible(), false);
                assert.equal(await text(page, '#resultQuestion'), legacy.question);
                assert.deepEqual(await visibleSteps(page), ['stepResult']);
            }, { entries: [legacy] });
        }

        await test('BUG-06 结果页按字面呈现用户输入', async page => {
            await go(page);
            await finishManual(page, undefined, inertQuestion);
            assert.equal(await text(page, '#resultQuestion'), inertQuestion);
            assert.equal(await page.locator('#resultQuestion [data-r1-marker]').count(), 0);
        });
        await test('BUG-06 历史列表按字面呈现用户输入', async page => {
            await go(page);
            await finishManual(page, undefined, inertQuestion);
            await page.reload();
            await history(page);
            assert.equal(await page.locator('.h-question [data-r1-marker]').count(), 0,
                await page.locator('.h-question').innerHTML());
            assert.equal(await text(page, '.h-question'), inertQuestion);
        });

        await test('BUG-07 电子第六次投掷后按钮保持完成且无法添加第七爻', async page => {
            await fixedCoins(page);
            await page.clock.install();
            await go(page);
            await start(page);
            // Advance reveal timers explicitly, independent of how long assertions take.
            await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
            for (let i = 0; i < 6; i++) {
                assert.equal(await page.locator('#throwBtn').isEnabled(), true);
                await page.locator('#throwBtn').evaluate(button => button.click());
                await finishCoinAnimations(page);
                await page.clock.runFor(500);
                await waitForPhase(page, 'revealing');
                assert.equal((await stateSnapshot(page)).step, i + 1);
                if (i < 5) await page.clock.runFor(700);
            }
            assert.deepEqual(await visibleSteps(page), ['stepCasting']);
            assert.equal((await journal(page)).length, 0);
            const buttonWasDisabled = await page.locator('#throwBtn').isDisabled();
            const labelAfterSix = await text(page, '#throwBtn');
            await page.locator('#throwBtn').evaluate(button => button.click());
            assert.equal((await stateSnapshot(page)).step, 6);
            await page.clock.runFor(350);
            assert.deepEqual(await visibleSteps(page), ['stepCasting']);
            assert.equal((await journal(page)).length, 0);
            await page.clock.runFor(750);
            assert.deepEqual(await visibleSteps(page), ['stepResult']);
            assert.equal((await stateSnapshot(page)).step, 6);
            assert.equal((await journal(page)).length, 1);
            assert.ok(buttonWasDisabled && labelAfterSix.includes('已完成'), JSON.stringify({ buttonWasDisabled, labelAfterSix }));
        });

        await test('BUG-09 真实 Clipboard API 成功后显示提示并能读回结果', async (page, ctx) => {
            await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
            await go(page);
            await start(page);
            await manual(page);
            for (const label of Array(6).fill('三正')) await enterLine(page, label);
            await page.locator('#stepResult').waitFor();
            await copy(page);
            await page.locator('#aiModal.open').waitFor();
            assert.match(await text(page, '#toast'), /已复制/);
            assert.match(await page.evaluate(() => navigator.clipboard.readText()), /六爻起卦记录/);
        });

        await test('BUG-09 主复制失败、后备成功时显示提示', async page => {
            await go(page);
            await finishManual(page);
            await mockClipboard(page, 'fallback');
            await copy(page);
            await page.locator('#aiModal.open').waitFor();
            assert.match(await page.evaluate(() => window.r1Copied), /六爻起卦记录/);
            assert.match(await text(page, '#toast'), /已复制/);
        });
        await test('BUG-09 两种复制均失败后提供可实际手动复制的完整结果', async (page, ctx) => {
            await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
            await go(page);
            await openRecord(page);
            await mockClipboard(page, 'primary');
            await copy(page);
            const expected = await page.evaluate(() => window.r1Copied);
            await page.getByRole('button', { name: '关闭', exact: true }).click();

            await mockClipboard(page, 'false');
            await copy(page);
            const field = page.locator('#manualCopyText');
            await field.waitFor();
            assert.equal(await page.evaluate(() => window.r1Copied), null);
            const actual = { toast: await text(page, '#toast'), modal: await page.locator('#aiModal').isVisible() };
            assert.ok(!actual.toast.includes('已复制') && !actual.modal, JSON.stringify(actual));
            assert.equal(await field.inputValue(), expected);
            assert.equal(await field.evaluate(e => e.selectionEnd - e.selectionStart), expected.length);
            await field.press('Control+c');
            assert.equal(await page.evaluate(() => window.readNativeClipboard()), expected);
            assert.equal(await page.locator('textarea').count(), 2);
            assert.equal(await page.locator('#stepResult').isVisible(), true);
        }, { entries: [legacy] });

        for (const [mode, succeeds] of [['sync', true], ['fallbackThrows', false]]) {
            await test(`BUG-09 异常路径 ${mode} 正确反馈并清理临时输入框`, async (page, _ctx, errors) => {
                await go(page);
                await openRecord(page);
                await mockClipboard(page, mode);
                await copy(page);
                if (succeeds) {
                    await page.locator('#aiModal.open').waitFor();
                    assert.match(await page.evaluate(() => window.r1Copied), /原始起卦时间未记录/);
                } else {
                    await page.locator('#manualCopyText').waitFor();
                    assert.match(await page.locator('#manualCopyText').inputValue(), /本卦：/);
                    assert.doesNotMatch(await text(page, '#toast'), /已复制/);
                    assert.equal(await page.locator('#aiModal').isVisible(), false);
                }
                assert.equal(await page.locator('textarea').count(), 2);
                assert.deepEqual(errors, []);
            }, { entries: [legacy] });
        }

        await test('BUG-09 重置后旧复制的拒绝不会触发回退或覆盖提示', async page => {
            await go(page);
            await openRecord(page);
            await page.evaluate(() => {
                Object.defineProperty(navigator, 'clipboard', {
                    configurable: true,
                    value: { writeText: () => new Promise((_, reject) => { window.rejectCopy = reject; }) },
                });
                window.fallbackCount = 0;
                document.execCommand = () => { window.fallbackCount++; return true; };
            });
            await copy(page);
            await reset(page);
            await page.evaluate(() => window.rejectCopy(new Error('R3 denied')));
            assert.equal(await page.evaluate(() => window.fallbackCount), 0);
            assert.equal(await page.locator('#aiModal').isVisible(), false);
            assert.match(await text(page, '#toast'), /已重置/);
        }, { entries: [legacy] });

        await test('BUG-09 Clipboard API 缺失时有后备路径', async (page, _ctx, errors) => {
            await go(page);
            await finishManual(page);
            await mockClipboard(page, 'missing');
            const error = page.waitForEvent('pageerror', { timeout: 500 }).catch(() => null);
            await copy(page);
            await error;
            assert.deepEqual(errors, []);
            assert.match(await page.evaluate(() => window.r1Copied), /六爻起卦记录/);
        });

        await test('电子落定后币面与三次独立输入一致', async page => {
            await fixedCoins(page, [false, false, true]);
            const images = [];
            page.on('response', r => { if (coinRoute.test(r.url()) && r.ok()) images.push(r.url().split('/').pop()); });
            await go(page);
            await start(page);
            await throwCoin(page);
            await page.waitForFunction(() => {
                const nodes = [...document.querySelectorAll('.coin-3d')];
                return nodes.length === 3 && nodes.every(n => n.getAnimations().some(a => a.playState === 'finished'));
            });
            await checkCoinFaceAngles(page, [0, 0, 180], true);
            assert.deepEqual([...new Set(images)].sort(), ['coin-back.png', 'coin-front.png']);
            await waitForPhase(page, 'revealing');
            assert.equal((await stateSnapshot(page)).results.length, 1);
        });

        await test('BUG-03 判爻时全部铜钱已经落定', async page => {
            await fixedCoins(page);
            await go(page);
            await start(page);
            await page.evaluate(() => {
                window.r1Timing = { start: 0, ends: [] };
                const timing = window.r1Timing;
                document.getElementById('throwBtn').addEventListener('click', () => { timing.start = performance.now(); },
                    { capture: true, once: true });
                document.addEventListener('animationend', event => {
                    if (event.target.matches('.coin-3d')) timing.ends.push(Math.round(performance.now() - timing.start));
                });
                const progress = document.getElementById('progressText');
                new MutationObserver(() => {
                    if (progress.textContent === '1 / 6' && timing.recorded === undefined) {
                        timing.recorded = Math.round(performance.now() - timing.start);
                        timing.activeAtRecord = document.querySelectorAll('.coin-3d').length &&
                            [...document.querySelectorAll('.coin-3d')].filter(n => n.getAnimations()
                                .some(a => a.playState === 'running')).length;
                        timing.enabledAtRecord = !document.getElementById('throwBtn').disabled;
                    }
                }).observe(progress, { childList: true });
            });
            await throwCoin(page);
            await page.waitForFunction(() => window.r1Timing.ends.length === 3 && window.r1Timing.recorded !== undefined);
            const timing = await page.evaluate(() => window.r1Timing);
            console.log('  判爻与 animationend（ms）', JSON.stringify(timing));
            assert.equal(timing.activeAtRecord, 0);
            assert.ok(timing.recorded >= Math.max(...timing.ends) + 480, JSON.stringify(timing));
            assert.equal(timing.enabledAtRecord, false);
        });

        await test('BUG-04 可在新一轮前看到完整落定结果', async page => {
            await fixedCoins(page);
            await go(page);
            await start(page);
            await throwCoin(page);
            await page.waitForFunction(() => !document.getElementById('throwBtn').disabled);
            const stillRunning = await page.locator('.coin-3d').evaluateAll(coins => coins.filter(n =>
                n.getAnimations().some(a => a.playState === 'running')).length);
            assert.match(await text(page, '#resultHint'), /老阴/);
            assert.equal(stillRunning, 0);
        });

        await test('BUG-05 投掷中重来并开启新问题时旧回调不写入', async page => {
            await fixedCoins(page);
            await page.clock.install();
            await go(page);
            await start(page, '旧问题');
            await throwCoin(page);
            await page.getByRole('button', { name: /↺ 重来/ }).click();
            await start(page, '新问题');
            await page.clock.runFor(6000);
            const snapshot = await stateSnapshot(page);
            assert.equal(snapshot.question, '新问题');
            assert.deepEqual(snapshot.results, []);
        });

        await test('BUG-05 投掷和展示期间禁止切手动，解锁后可正常录入', async page => {
            await fixedCoins(page);
            await page.clock.install();
            await go(page);
            await start(page);
            await throwCoin(page);
            for (const phase of ['throwing', 'settling', 'revealing']) {
                await waitForPhase(page, phase);
                assert.equal(await page.locator('[data-mode=manual]').isDisabled(), true);
                await page.evaluate(() => switchMode('manual'));
                assert.equal((await stateSnapshot(page)).mode, 'electronic');
                if (phase === 'throwing') await finishCoinAnimations(page);
                if (phase === 'settling') await page.clock.runFor(500);
            }
            await page.clock.runFor(700);
            await manual(page);
            await enterLine(page, '三反');
            await page.clock.runFor(6000);
            assert.deepEqual((await stateSnapshot(page)).results, ['老阴', '老阳']);
        });

        await test('BUG-05 投掷中恢复历史时原始爻序不被追加', async page => {
            await fixedCoins(page);
            await page.clock.install();
            await go(page);
            await start(page);
            await throwCoin(page);
            await openRecord(page);
            await page.clock.runFor(6000);
            assert.deepEqual(await visibleSteps(page), ['stepResult']);
            assert.deepEqual((await stateSnapshot(page)).results, legacy.types);
            assert.deepEqual(await journal(page), [legacy]);
        }, { entries: [legacy] });

        await test('BUG-05 六爻完成延迟内恢复历史时不会重复写入历史', async page => {
            await page.clock.install();
            await go(page);
            await start(page);
            await reachFinalManualReveal(page);
            await openRecord(page);
            await page.clock.runFor(800);
            assert.deepEqual((await journal(page)).map(entry => entry.question), [legacy.question]);
        }, { entries: [legacy] });

        await test('单枚先结束、重复或冒泡事件不会判爻，全部落定后才观察和展示', async page => {
            await fixedCoins(page);
            await page.clock.install();
            await go(page);
            await start(page);
            const firstRound = await text(page, '#stepDisplay');
            await throwCoin(page);
            assert.equal(await page.locator('#throwBtn').isDisabled(), true);
            await page.evaluate(() => {
                const first = document.querySelector('.coin-3d');
                first.getAnimations()[0].finish();
                first.dispatchEvent(new AnimationEvent('animationend', { animationName: 'throwCoin1' }));
                first.querySelector('.front').dispatchEvent(new AnimationEvent('animationend',
                    { animationName: 'throwCoin1', bubbles: true }));
                throwOnce();
            });
            assert.equal(await page.locator('.coin-3d').count(), 3);
            assert.equal((await stateSnapshot(page)).phase, 'throwing');
            assert.equal((await stateSnapshot(page)).step, 0);
            await finishCoinAnimations(page);
            assert.equal(await text(page, '#resultHint'), '');
            assert.equal((await stateSnapshot(page)).step, 0);

            await page.clock.runFor(250);
            assert.equal((await stateSnapshot(page)).phase, 'settling');
            assert.equal((await stateSnapshot(page)).step, 0);
            await page.clock.runFor(250);
            await waitForPhase(page, 'revealing');
            assert.equal((await stateSnapshot(page)).step, 1);
            assert.equal(await text(page, '#stepDisplay'), firstRound);
            await page.clock.runFor(350);
            assert.equal((await stateSnapshot(page)).phase, 'revealing');
            assert.equal(await page.locator('#throwBtn').isDisabled(), true);
            assert.equal(await text(page, '#stepDisplay'), firstRound);
            await page.clock.runFor(350);
            await waitForPhase(page, 'idle');
            assert.match(await text(page, '#stepDisplay'), /第 2 次/);
            assert.equal((await stateSnapshot(page)).step, 1);
            assert.equal(await page.locator('#throwBtn').isEnabled(), true);
        });

        for (const phase of ['settling', 'revealing']) {
            await test(`BUG-05 ${phase} 阶段重来后旧流程不污染新局`, async page => {
                await fixedCoins(page);
                await page.clock.install();
                await go(page);
                await start(page, '旧问题');
                await throwCoin(page);
                await finishCoinAnimations(page);
                if (phase === 'revealing') await page.clock.runFor(500);
                await waitForPhase(page, phase);
                await reset(page);
                await start(page, '新问题');
                await page.clock.runFor(6000);
                assert.equal((await stateSnapshot(page)).question, '新问题');
                assert.deepEqual((await stateSnapshot(page)).results, []);
                assert.equal(await text(page, '#progressText'), '0 / 6');
                assert.equal(await text(page, '#resultHint'), '');
                assert.deepEqual(await visibleSteps(page), ['stepCasting']);
                assert.deepEqual(await journal(page), []);
            });
        }

        await test('BUG-05 第六爻展示中重来不会进入旧结果页或保存', async page => {
            await page.clock.install();
            await go(page);
            await start(page);
            await reachFinalManualReveal(page);
            await reset(page);
            await start(page, '新问题');
            await page.clock.runFor(800);
            assert.deepEqual(await visibleSteps(page), ['stepCasting']);
            assert.equal((await stateSnapshot(page)).step, 0);
            assert.deepEqual(await journal(page), []);
        });

        await test('手动模式立即展示但快速重复提交只记一爻', async page => {
            await page.clock.install();
            await go(page);
            await start(page);
            await manual(page);
            await enterLine(page, '二正一反');
            await page.evaluate(() => {
                document.querySelector('#manualOptions button').click();
                manualSelect(0);
            });
            assert.deepEqual((await stateSnapshot(page)).results, ['少阳']);
            assert.equal((await stateSnapshot(page)).phase, 'revealing');
            assert.equal(await page.getByRole('button', { name: '三反', exact: true }).isDisabled(), true);
            assert.equal(await page.locator('.coin-3d.throw-1').count(), 0);
            await page.clock.runFor(700);
            await enterLine(page, '三反');
            assert.deepEqual((await stateSnapshot(page)).results, ['少阳', '老阳']);
        });

        await test('屏蔽 animationend 事件时仍通过动画完成状态进入展示', async page => {
            await fixedCoins(page);
            await go(page);
            await page.addStyleTag({ content: '.coin-3d { animation-duration: 100ms !important; }' });
            await page.evaluate(() => document.addEventListener('animationend', event => {
                if (event.target.matches('.coin-3d')) event.stopImmediatePropagation();
            }, true));
            await start(page);
            await throwCoin(page);
            await waitForPhase(page, 'revealing');
            assert.deepEqual((await stateSnapshot(page)).results, ['老阴']);
        });

        for (const method of ['cancel', 'pause']) {
            await test(`动画 ${method} 后安全中止并恢复操作`, async page => {
                await fixedCoins(page);
                await go(page);
                await page.addStyleTag({ content: '.coin-3d { animation-duration: 250ms !important; }' });
                await start(page);
                await throwCoin(page);
                await page.locator('.coin-3d').first().evaluate((coin, action) => coin.getAnimations()[0][action](), method);
                await waitForPhase(page, 'idle');
                assert.deepEqual((await stateSnapshot(page)).results, []);
                assert.equal(await page.locator('#throwBtn').isEnabled(), true);
                assert.equal(await page.locator('.coin-3d').count(), 0);
                assert.match(await text(page, '#toast'), /未完成/);
                await throwCoin(page);
                await waitForPhase(page, 'revealing');
                assert.deepEqual((await stateSnapshot(page)).results, ['老阴']);
            });
        }

        await test('零时长动画仍先呈现最终币面，之后正常记录和解锁', async page => {
            await fixedCoins(page, [true, false, true]);
            await go(page);
            await page.addStyleTag({ content: '.coin-3d { animation-duration: 0s !important; }' });
            await start(page);
            await throwCoin(page);
            await waitForPhase(page, 'settling');
            await checkCoinFaceAngles(page, [180, 0, 180]);
            assert.deepEqual((await stateSnapshot(page)).results, []);
            await waitForPhase(page, 'idle');
            assert.deepEqual((await stateSnapshot(page)).results, ['少阴']);
        });

        for (let bits = 0; bits < 8; bits++) {
            const sides = [4, 2, 1].map(mask => Boolean(bits & mask));
            const expected = ['老阴', '少阳', '少阴', '老阳'][sides.filter(Boolean).length];
            await test(`BUG-15 电子币面 ${sides.map(Number).join('')} 对应 ${expected}`, async page => {
                await fixedCoins(page, sides);
                await page.clock.install();
                await go(page);
                await start(page);
                await throwCoin(page);
                await finishCoinAnimations(page);
                await page.clock.runFor(500);
                await waitForPhase(page, 'revealing');
                assert.deepEqual((await stateSnapshot(page)).results, [expected]);
                assert.ok((await text(page, '#resultHint')).includes(expected));
            });
        }

        await test('BUG-08 旧记录导出区分历史保存时间与未记录的起卦时间', async page => {
            await go(page);
            await openRecord(page);
            await mockClipboard(page, 'primary');
            await copy(page);
            const exported = await page.evaluate(() => window.r1Copied);
            const expected = `原始起卦时间未记录。历史记录时间：${legacy.time}（时区未记录）`;
            assert.equal(await text(page, '#resultTime'), expected);
            assert.ok(exported.includes(expected), `导出缺少记录时间 ${legacy.time}`);
            assert.deepEqual(await journal(page), [legacy]);
        }, { entries: [legacy] });

        await test('BUG-08 手动起卦跨日后保留开始时刻与 UTC+05:45 时区', async page => {
            await page.clock.setFixedTime(new Date('2025-01-01T18:20:00.000Z'));
            await go(page);
            await start(page);
            const initial = (await stateSnapshot(page)).startedAt;
            assert.equal(initial.iso, '2025-01-01T18:20:00.000Z');
            assert.equal(initial.utcOffsetMinutes, 345);
            assert.match(initial.timeZone, /^Asia\/Kath?mandu$/);
            await manual(page);
            await electronic(page);
            await manual(page);
            await enterLine(page, '三正');
            await page.clock.setFixedTime(new Date('2025-01-03T18:20:00.000Z'));
            for (let i = 1; i < 6; i++) await enterLine(page, '三正');
            await page.locator('#stepResult').waitFor();
            const records = await journal(page);
            assert.equal(records.length, 1);
            assert.deepEqual(records[0].startedAt, initial);
            const displayed = await text(page, '#resultTime');
            assert.match(displayed, /2025-01-02 00:05:00.*UTC\+05:45/);
            await mockClipboard(page, 'primary');
            await copy(page);
            assert.ok((await page.evaluate(() => window.r1Copied)).includes(displayed));
        }, { context: { timezoneId: 'Asia/Kathmandu' } });

        await test('BUG-08 电子连续投掷保留时间，重置后新局取得新时间', async page => {
            await fixedCoins(page);
            await page.clock.install({ time: new Date('2025-01-02T00:01:00Z') });
            await go(page);
            await start(page);
            const initial = (await stateSnapshot(page)).startedAt;
            assert.equal(initial.utcOffsetMinutes, -480);
            assert.equal(initial.timeZone, 'America/Los_Angeles');
            for (let i = 0; i < 2; i++) {
                await throwCoin(page);
                await finishCoinAnimations(page);
                await page.clock.runFor(1200);
                await waitForPhase(page, 'idle');
                assert.deepEqual((await stateSnapshot(page)).startedAt, initial);
            }
            await reset(page);
            assert.equal((await stateSnapshot(page)).startedAt, null);
            await page.clock.setSystemTime(new Date('2025-07-01T00:00:00Z'));
            await start(page);
            const renewed = (await stateSnapshot(page)).startedAt;
            assert.notEqual(renewed.iso, initial.iso);
            assert.equal(renewed.utcOffsetMinutes, -420);
            assert.equal(renewed.timeZone, initial.timeZone);
        }, { context: { timezoneId: 'America/Los_Angeles' } });

        const savedTime = {
            ...legacy, startedAt: { iso: '2025-01-02T01:00:00.000Z', utcOffsetMinutes: -480, timeZone: 'America/Los_Angeles' },
        };
        await test('BUG-08 新格式在异地恢复后仍显示起卦时区与跨日日期', async page => {
            await go(page);
            await openRecord(page);
            const displayed = '起卦时间：2025-01-01 17:00:00（America/Los_Angeles，UTC-08:00）';
            assert.equal(await text(page, '#resultTime'), displayed);
            await mockClipboard(page, 'primary');
            await copy(page);
            assert.ok((await page.evaluate(() => window.r1Copied)).includes(displayed));
            assert.deepEqual(await journal(page), [savedTime]);
        }, { entries: [savedTime], context: { timezoneId: 'Asia/Tokyo' } });

        for (const startedAt of [undefined, { iso: '2025-02-31T01:00:00.000Z', utcOffsetMinutes: 0 }]) {
            const entry = { ...legacy, startedAt };
            delete entry.time;
            if (startedAt === undefined) delete entry.startedAt;
            await test(`BUG-08 ${startedAt ? '无效' : '缺失'}时间不会被当前时间替代`, async page => {
                await go(page);
                await openRecord(page);
                assert.equal(await text(page, '#resultTime'), '原始起卦时间未记录');
                await mockClipboard(page, 'primary');
                await copy(page);
                assert.match(await page.evaluate(() => window.r1Copied), /\n原始起卦时间未记录\n/);
                assert.deepEqual(await journal(page), [entry]);
            }, { entries: [entry] });
        }

        await test('BUG-12 键盘可将焦点移入历史记录并激活', async page => {
            await go(page);
            const opener = page.getByRole('button', { name: /📜 历史/ });
            await opener.focus();
            await page.keyboard.press('Enter');
            assert.equal(await page.locator('#historyModal').isVisible(), true);
            const focus = await page.evaluate(() => document.activeElement.textContent.trim());
            const itemRole = await page.locator('.history-item').evaluate(
                el => [el.tagName, el.getAttribute('role'), el.tabIndex]);
            assert.ok(itemRole[2] >= 0, JSON.stringify({ focus, itemRole }));
            assert.match(focus, /历史样本/);
            await page.keyboard.press('Space');
            assert.deepEqual(await visibleSteps(page), ['stepResult']);
            assert.equal(await page.locator('#resultHeading').evaluate(node => node === document.activeElement), true);
            assert.deepEqual(await journal(page), [legacy]);
        }, { entries: [legacy] });

        await test('BUG-12 减少动态效果偏好受尊重', async page => {
            await go(page);
            await start(page);
            await throwCoin(page);
            const result = await page.locator('.coin-3d').evaluateAll(nodes => ({
                prefersReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
                durations: nodes.map(node => getComputedStyle(node).animationDuration),
            }));
            assert.equal(result.prefersReducedMotion, true);
            assert.equal(result.durations.length, 3);
            assert.ok(result.durations.every(duration => duration === '0s'), JSON.stringify(result));
            await waitForPhase(page, 'idle');
            assert.equal((await stateSnapshot(page)).step, 1);
        }, { context: { reducedMotion: 'reduce' } });

        await test('BUG-12 新增：键盘可进入起卦、选择模式、录入并返回问题页', async page => {
            await go(page);
            const input = page.getByRole('textbox', { name: /你想问什么/ });
            await page.keyboard.press('Tab');
            await page.keyboard.press('Tab');
            await page.keyboard.press('Tab');
            assert.equal(await input.evaluate(node => node === document.activeElement), true);
            assert.equal(await input.evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
            await page.keyboard.type('Keyboard R3-B');
            await page.keyboard.press('Tab');
            await page.keyboard.press('Enter');
            assert.equal(await page.locator('#castingHeading').evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Tab');
            const electronicMode = page.getByRole('button', { name: /电子铜钱/, pressed: true });
            assert.equal(await electronicMode.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Tab');
            await page.keyboard.press('Space');
            assert.equal(await page.getByRole('button', { name: /真实抛币/, pressed: true }).count(), 1);
            assert.equal(await page.getByRole('button', { name: /电子铜钱/, pressed: false }).count(), 1);
            await page.keyboard.press('Tab');
            assert.equal(await page.getByRole('button', { name: '三正', exact: true })
                .evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Space');
            assert.deepEqual((await stateSnapshot(page)).results, ['老阴']);
            assert.equal(await page.getByRole('textbox', { name: /你想问什么/ }).count(), 0);
            await reset(page);
            assert.equal(await input.evaluate(node => node === document.activeElement), true);
            assert.equal(await page.getByRole('group', { name: '起卦模式' }).count(), 0);
        });

        await test('BUG-12 新增：历史对话框有名称，Tab 循环，Escape 后恢复焦点', async page => {
            await go(page);
            const opener = page.getByRole('button', { name: /📜 历史/ });
            await opener.focus();
            await page.keyboard.press('Enter');
            const dialog = page.getByRole('dialog', { name: /起卦历史/ });
            assert.equal(await dialog.isVisible(), true);
            assert.equal(await dialog.getByRole('button', { name: '删除记录：历史样本' }).count(), 1);
            const close = dialog.getByRole('button', { name: '关闭历史记录', exact: true });
            await page.keyboard.press('Shift+Tab');
            assert.equal(await close.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Shift+Tab');
            const footer = dialog.getByRole('button', { name: '关闭', exact: true });
            assert.equal(await footer.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Tab');
            assert.equal(await close.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Escape');
            assert.equal(await dialog.count(), 0);
            assert.equal(await opener.evaluate(node => node === document.activeElement), true);
            assert.equal(await page.getByRole('button', { name: '删除记录：历史样本' }).count(), 0);
        }, { entries: [legacy] });

        await test('BUG-12 新增：AI 对话框反馈复制成功，焦点不进入背景并可关闭', async page => {
            await go(page);
            await openRecord(page);
            await mockClipboard(page, 'primary');
            const copyButton = page.getByRole('button', { name: /复制卦象/ });
            await copyButton.focus();
            await page.keyboard.press('Enter');
            const dialog = page.getByRole('dialog', { name: /选择 AI 平台/ });
            await dialog.waitFor();
            assert.match(await dialog.ariaSnapshot(), /卦象已复制/);
            assert.equal(await dialog.getByRole('button', { name: 'ChatGPT' })
                .evaluate(node => node === document.activeElement), true);
            const close = dialog.getByRole('button', { name: '关闭 AI 平台选择', exact: true });
            await page.keyboard.press('Shift+Tab');
            assert.equal(await close.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Shift+Tab');
            assert.equal(await dialog.getByRole('button', { name: '关闭', exact: true })
                .evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Tab');
            assert.equal(await close.evaluate(node => node === document.activeElement), true);
            await page.keyboard.press('Escape');
            assert.equal(await dialog.count(), 0);
            assert.equal(await copyButton.evaluate(node => node === document.activeElement), true);
        }, { entries: [legacy] });

        await test('BUG-12 新增：键盘连按不会重复投掷，单轮结束后恢复焦点', async page => {
            await go(page);
            await start(page);
            const throwButton = page.locator('#throwBtn');
            await throwButton.focus();
            await page.keyboard.press('Enter');
            const phase = await stateSnapshot(page);
            assert.equal(phase.phase, 'throwing');
            assert.equal(await throwButton.isDisabled(), true);
            assert.equal(await page.locator('[data-mode=manual]').isDisabled(), true);
            await page.keyboard.press('Space');
            await page.keyboard.press('Enter');
            assert.equal((await stateSnapshot(page)).step, 0);
            await finishCoinAnimations(page);
            await waitForPhase(page, 'idle');
            assert.equal((await stateSnapshot(page)).step, 1);
            assert.equal(await throwButton.evaluate(node => node === document.activeElement), true);
        });

        await test('BUG-12 新增：加载失败、爻结果与保存失败具有可读反馈', async page => {
            const release = await holdImages(page);
            try {
                await page.clock.install();
                await goCold(page);
                await start(page);
                const imageHint = page.getByRole('status').filter({ hasText: /正在准备铜钱图片/ });
                assert.equal(await imageHint.count(), 1);
                await page.keyboard.press('Tab');
                await page.keyboard.press('Tab');
                assert.equal(await page.locator('[data-mode=manual]').evaluate(node => node === document.activeElement), true);
                await page.keyboard.press('Tab');
                assert.notEqual(await page.evaluate(() => document.activeElement.id), 'throwBtn');
                assert.equal((await stateSnapshot(page)).step, 0);
                await page.clock.runFor(25000);
                assert.equal(await page.getByRole('status').filter({ hasText: /加载超时/ }).count(), 1);
                assert.equal(await page.locator('#throwBtn').isDisabled(), true);
                await page.locator('#retryCoinImages').focus();
                await page.keyboard.press('Enter');
                assert.equal(await page.locator('#castingHeading').evaluate(node => node === document.activeElement), true);
                assert.equal(await imageHint.count(), 1);
                assert.equal(await page.locator('#coinContainer').getAttribute('aria-hidden'), 'true');
                await page.evaluate(() => {
                    Storage.prototype.setItem = () => { throw new DOMException('R3-B quota', 'QuotaExceededError'); };
                });
                await manual(page);
                for (let i = 0; i < 6; i++) {
                    await enterLine(page, '三反');
                    assert.equal(await page.getByRole('status').filter({ hasText: /老阳.*动爻/ }).count(), 1);
                    await page.clock.runFor(700);
                }
                assert.equal(await page.locator('#resultHeading').evaluate(node => node === document.activeElement), true);
                const resultTree = await page.locator('#resultYaoDetail').ariaSnapshot();
                assert.match(resultTree, /上爻/);
                assert.equal([...resultTree.matchAll(/老阳，动爻/g)].length, 6);
                assert.equal(await page.getByRole('status').filter({ hasText: /未保存至历史记录/ }).count(), 1);
                await mockClipboard(page, 'false');
                await copy(page);
                assert.equal(await page.getByRole('status').filter({ hasText: /自动复制失败/ }).count(), 1);
                const field = page.getByRole('textbox', { name: /请选中文本并手动复制/ });
                assert.equal(await field.evaluate(node => node === document.activeElement), true);
            } finally { release.front(); release.back(); }
        });

        await test('BUG-13 冷缓存首投前已解码两面，首投使用准备好的纹理', async page => {
            await fixedCoins(page, [false, true, true]);
            const decoded = [];
            page.on('console', message => {
                if (message.text().startsWith('R2-B decoded')) decoded.push(message.text());
            });
            await page.addInitScript(() => {
                const decode = Image.prototype.decode;
                Image.prototype.decode = async function () {
                    await decode.call(this);
                    console.log('R2-B decoded', this.src);
                };
            });
            await goCold(page);
            await start(page);
            await ready(page);
            assert.equal(decoded.length, 2);
            assert.equal((await stateSnapshot(page)).step, 0);
            await throwCoin(page);
            await page.waitForFunction(() => state.phase === 'settling');
            await checkCoinFaceAngles(page, [0, 180, 180]);
        });

        await test('BUG-13 两面请求均挂起时禁止电子抛币，仍可以查看历史', async page => {
            const release = await holdImages(page);
            try {
                await goCold(page);
                await start(page);
                assert.match(await statusText(page), /准备/);
                await assertThrowBlocked(page);
                await history(page);
                assert.equal(await page.locator('#historyModal').isVisible(), true);
            } finally { release.front(); release.back(); }
        });

        for (const [first, second, i] of [['front', 'back', 0], ['back', 'front', 1]]) {
            await test(`BUG-13 ${first} 先完成时仍等待另一面`, async page => {
                const release = await holdImages(page);
                try {
                    await goCold(page);
                    await start(page);
                    release[first]();
                    await page.waitForFunction(index => Boolean(coinImageUrls[index]), i);
                    await assertThrowBlocked(page);
                    release[second]();
                    await ready(page);
                    assert.equal(await page.locator('#throwBtn').isEnabled(), true);
                    assert.equal((await stateSnapshot(page)).step, 0);
                } finally { release.front(); release.back(); }
            });
        }

        await test('BUG-13 两面已加载但解码挂起时仍禁止投掷', async page => {
            await page.addInitScript(() => {
                const decode = Image.prototype.decode;
                const gate = new Promise(resolve => { window.releaseDecode = resolve; });
                window.decodesStarted = 0;
                Image.prototype.decode = async function () {
                    window.decodesStarted++;
                    await gate;
                    await decode.call(this);
                };
            });
            await goCold(page);
            await start(page);
            await page.waitForFunction(() => window.decodesStarted === 2);
            await assertThrowBlocked(page);
            await page.evaluate(() => window.releaseDecode());
            await ready(page);
            assert.equal(await page.locator('#throwBtn').isEnabled(), true);
        });

        for (const [name, failedSides] of [['正面', ['front']], ['反面', ['back']], ['两面', ['front', 'back']]]) {
            await test(`BUG-14 ${name}加载失败时禁止电子投掷，并可手动起卦`, async page => {
                await page.route(coinRoute, route => failedSides.includes(sideOf(route.request())) ?
                    route.abort() : route.continue());
                await goCold(page);
                await start(page);
                await page.locator('#retryCoinImages').waitFor();
                assert.match(await statusText(page), /加载失败/);
                await assertThrowBlocked(page);
                await manual(page);
                assert.equal(await page.locator('#coinImageHint').isVisible(), false);
                await enterLine(page, '二正一反');
                assert.deepEqual((await stateSnapshot(page)).results, ['少阳']);
                assert.deepEqual((await page.locator('#coinContainer .coin-placeholder').allTextContents()).sort(),
                    ['字', '字', '花']);
            });
        }

        await test('BUG-14 超时后显示重试入口，不记录爻也不自动重试', async page => {
            const release = await holdImages(page);
            try {
                await page.clock.install();
                await goCold(page);
                await start(page);
                await page.clock.runFor(25000);
                await page.locator('#retryCoinImages').waitFor();
                assert.match(await statusText(page), /加载超时/);
                await assertThrowBlocked(page);
                await page.clock.runFor(25000);
                assert.match(await statusText(page), /加载超时/);
            } finally { release.front(); release.back(); }
        });

        for (const succeeds of [true, false]) {
            await test(`BUG-14 重试${succeeds ? '成功且复用已就绪的正面' : '再次失败并保留重试入口'}`, async page => {
                let retry = false;
                let releaseBack;
                let failBack;
                let firstBackDone;
                const firstBack = new Promise(resolve => { failBack = resolve; });
                const firstBackSeen = new Promise(resolve => { firstBackDone = resolve; });
                const retryBack = new Promise(resolve => { releaseBack = resolve; });
                await page.addInitScript(() => {
                    const fetchImage = window.fetch;
                    window.imageAttempts = [];
                    window.fetch = (url, opts) => {
                        if (String(url).startsWith('images/coin-')) window.imageAttempts.push(String(url));
                        return fetchImage(url, opts);
                    };
                });
                await page.route(coinRoute, async route => {
                    if (sideOf(route.request()) === 'front') return route.continue();
                    if (!retry) {
                        firstBackDone();
                        await firstBack;
                        return route.abort().catch(() => {});
                    }
                    await retryBack;
                    return succeeds ? route.continue() : route.abort();
                });
                try {
                    await goCold(page);
                    await start(page);
                    await firstBackSeen;
                    await page.waitForFunction(() => coinImageUrls[0] !== null);
                    const originalFront = await page.evaluate(() => coinImageUrls[0]);
                    failBack();
                    await page.locator('#retryCoinImages').waitFor();
                    retry = true;
                    await retryImages(page);
                    await page.evaluate(() => { prepareCoinImages(); prepareCoinImages(); });
                    await assertThrowBlocked(page);
                    assert.deepEqual(await page.evaluate(() => window.imageAttempts),
                        ['images/coin-front.png', 'images/coin-back.png', 'images/coin-back.png']);
                    releaseBack();
                    if (succeeds) {
                        await ready(page);
                        assert.equal(await page.evaluate(() => coinImageUrls[0]), originalFront);
                        assert.equal(await page.locator('#throwBtn').isEnabled(), true);
                        assert.equal((await stateSnapshot(page)).step, 0);
                    } else {
                        await page.locator('#retryCoinImages').waitFor();
                        assert.match(await statusText(page), /加载失败/);
                        await assertThrowBlocked(page);
                    }
                } finally { failBack(); releaseBack(); }
            });
        }

        await test('加载完成时手动判爻仍锁定，币面提示和进度不被覆盖', async page => {
            await page.addInitScript(() => {
                const decode = Image.prototype.decode;
                const gate = new Promise(resolve => { window.releaseDecode = resolve; });
                window.decodedImages = 0;
                Image.prototype.decode = async function () {
                    await decode.call(this);
                    window.decodedImages++;
                    await gate;
                };
            });
            await goCold(page);
            await start(page);
            await manual(page);
            await page.waitForFunction(() => window.decodedImages === 2);
            // Release already decoded images in the same task as the manual click.
            const actual = await page.evaluate(async () => {
                document.querySelector('#manualOptions button:last-child').click();
                const hint = document.getElementById('resultHint');
                const before = hint.textContent;
                window.releaseDecode();
                for (let i = 0; i < 20 && coinImageStatus === 'loading'; i++) await Promise.resolve();
                return {
                    images: coinImageStatus,
                    phase: state.phase,
                    results: state.results,
                    hintUnchanged: hint.textContent === before,
                    allLocked: ['#throwBtn', '[data-mode=electronic]', '#manualOptions button']
                        .every(selector => document.querySelector(selector).disabled),
                };
            });
            assert.deepEqual(actual, {
                images: 'ready', phase: 'revealing', results: ['老阳'], hintUnchanged: true, allLocked: true,
            });
        });

        await test('加载期间重置，完成后仍留在问题页，下一局可正常投掷', async page => {
            const release = await holdImages(page);
            try {
                await goCold(page);
                await start(page);
                await reset(page);
                release.front(); release.back();
                await ready(page);
                assert.deepEqual(await visibleSteps(page), ['stepQuestion']);
                assert.equal(await page.locator('#throwBtn').isDisabled(), true);
                assert.deepEqual(await journal(page), []);
                assert.deepEqual((await stateSnapshot(page)).results, []);
                await start(page);
                assert.equal(await page.locator('#throwBtn').isEnabled(), true);
            } finally { release.front(); release.back(); }
        });

        await test('加载期间恢复历史，完成时不改变结果、历史或完成状态', async page => {
            const release = await holdImages(page);
            try {
                await goCold(page);
                await start(page);
                await openRecord(page);
                release.front(); release.back();
                await ready(page);
                assert.deepEqual(await visibleSteps(page), ['stepResult']);
                assert.deepEqual((await stateSnapshot(page)).results, legacy.types);
                assert.equal((await stateSnapshot(page)).phase, 'complete');
                assert.equal(await page.locator('#throwBtn').isDisabled(), true);
                assert.deepEqual(await journal(page), [legacy]);
            } finally { release.front(); release.back(); }
        }, { entries: [legacy] });

        await test('连续电子投掷复用同一对已解码资源，不再请求图片', async page => {
            await fixedCoins(page);
            let requests = 0;
            page.on('request', request => { if (coinRoute.test(request.url())) requests++; });
            await page.clock.install();
            await go(page);
            await start(page);
            const originalUrls = await page.evaluate(() => coinImageUrls.slice());
            const requestsAtReady = requests;
            for (let i = 0; i < 2; i++) {
                await throwCoin(page);
                await finishCoinAnimations(page);
                await checkCoinFaceAngles(page, [0, 0, 0]);
                await page.clock.runFor(1200);
                await waitForPhase(page, 'idle');
                assert.equal((await stateSnapshot(page)).step, i + 1);
            }
            assert.deepEqual(await page.evaluate(() => coinImageUrls.slice()), originalUrls);
            assert.equal(requests, requestsAtReady);
        });

        await test('重开后上一次手动选择的高亮被清除', async page => {
            await go(page);
            await start(page);
            await manual(page);
            await enterLine(page, '三反');
            await page.getByRole('button', { name: /↺ 重来/ }).click();
            await start(page);
            await manual(page);
            assert.equal(await page.locator('#manualOptions .selected').count(), 0);
        });

        for (const errorName of ['QuotaExceededError', 'SecurityError']) {
            await test(`BUG-16 ${errorName} 时反馈未保存，仍可查看和复制`, async (page, _ctx, errors) => {
                await go(page);
                await page.evaluate(errorName => {
                    Storage.prototype.setItem = () => { throw new DOMException('R3 storage error', errorName); };
                }, errorName);
                await finishManual(page);
                assert.deepEqual(await journal(page), [legacy]);
                assert.deepEqual((await stateSnapshot(page)).history, [legacy]);
                const actual = { errors, toast: await text(page, '#toast') };
                assert.ok(!errors.length && /未保存|保存失败/.test(actual.toast), JSON.stringify(actual));
                const warning = page.locator('#historySaveWarning');
                assert.equal(await warning.isVisible(), true);
                await mockClipboard(page, 'primary');
                await copy(page);
                await page.locator('#aiModal.open').waitFor();
                const exported = await page.evaluate(() => window.r1Copied);
                assert.ok(exported.includes(await text(page, '#resultTime')));
                assert.match(exported, /本卦：坤为地/);
                assert.equal(await warning.isVisible(), true);
            }, { entries: [legacy] });
        }

        const priorRecords = Array.from({ length: 30 }, (_, i) => ({ ...legacy, id: i + 1, question: `旧卦 ${i + 1}` }));
        await test('BUG-16 正常保存仅加入一条，保持 30 条上限和旧记录内容', async page => {
            await go(page);
            await finishManual(page);
            const after = await journal(page);
            assert.equal(after.length, 30);
            assert.ok(after[0].startedAt.iso);
            assert.deepEqual(after.slice(1), priorRecords.slice(0, 29));
            assert.equal(await page.locator('#historySaveWarning').isVisible(), false);
            await openRecord(page, priorRecords[0]);
            assert.deepEqual(await journal(page), after);
        }, { entries: priorRecords });

        for (const [platform, viewport] of [
            ['桌面', { width: 1280, height: 800 }],
            ['移动端', { width: 320, height: 640 }],
        ]) {
            await test(`收尾署名：${platform}的三个页面均显示签名且无溢出或遮挡`, async page => {
                await go(page);
                const credit = page.getByText('Made by LiU', { exact: true });
                const footer = page.locator('.container > div').filter({ has: credit });
                assert.equal(await footer.count(), 1);
                for (const [step, open] of [
                    ['stepQuestion', async () => {}],
                    ['stepCasting', () => start(page)],
                    ['stepResult', () => openRecord(page)],
                ]) {
                    await open();
                    assert.deepEqual(await visibleSteps(page), [step]);
                    assert.equal(await credit.isVisible(), true);
                    await credit.scrollIntoViewIfNeeded();
                    const layout = await credit.evaluate((signature, stepId) => {
                        const footer = signature.parentElement;
                        const step = document.getElementById(stepId);
                        const brand = signature.querySelector('.text-gold');
                        const textRange = document.createRange();
                        textRange.selectNodeContents(signature);
                        const bounds = textRange.getBoundingClientRect();
                        const footerBounds = footer.getBoundingClientRect();
                        const hit = document.elementFromPoint((bounds.left + bounds.right) / 2,
                            (bounds.top + bounds.bottom) / 2);
                        return {
                            original: footer.firstChild.textContent.trim(),
                            signature: signature.textContent.trim(),
                            prefixColor: getComputedStyle(signature).color,
                            footerColor: getComputedStyle(footer).color,
                            brandColor: getComputedStyle(brand).color,
                            brandWeight: getComputedStyle(brand).fontWeight,
                            smaller: parseFloat(getComputedStyle(signature).fontSize) <
                                parseFloat(getComputedStyle(footer).fontSize),
                            gap: getComputedStyle(signature).marginTop,
                            centered: Math.abs(bounds.left + bounds.right - footerBounds.left - footerBounds.right) < 2,
                            below: footerBounds.top >= step.getBoundingClientRect().bottom,
                            fits: bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth &&
                                document.documentElement.scrollWidth <= document.documentElement.clientWidth,
                            uncovered: signature.contains(hit),
                        };
                    }, step);
                    assert.deepEqual(layout, {
                        original: '🪙 铜钱起卦 · 记录真实卦象 · 复制后交给AI解读',
                        signature: 'Made by LiU',
                        prefixColor: layout.footerColor,
                        footerColor: 'rgb(160, 144, 127)',
                        brandColor: 'rgb(200, 138, 60)',
                        brandWeight: '600',
                        smaller: true,
                        gap: '8px',
                        centered: true,
                        below: true,
                        fits: true,
                        uncovered: true,
                    }, JSON.stringify({ step, layout }));
                }
            }, { entries: [legacy], context: { viewport, isMobile: platform === '移动端', hasTouch: platform === '移动端' } });
        }

        console.log(JSON.stringify({ total: pass + fail, pass, fail }));
        process.exitCode = Number(fail > 0);
    } finally {
        await browser.close();
        server.close();
    }
}

run().catch(error => {
    console.error(error);
    server.close();
    process.exitCode = 1;
});
