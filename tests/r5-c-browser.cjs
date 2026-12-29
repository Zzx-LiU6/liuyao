'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const url = process.env.R5_C_URL || 'http://127.0.0.1:3013/';
const repo = path.resolve(__dirname, '..');
const lineTypes = ['老阴', '少阳', '少阴', '老阳'];
const texture = '**/textures/coin-*.png';
const cssImages = '**/images/coin-*.png';
const history = {
    id: 101, time: '2021/02/03 04:05:06', question: '历史样本',
    types: Array(6).fill('少阴'),
};

async function pageFor(browser, options = {}, fault) {
    const page = await browser.newPage(options);
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.checkedClose = async () => {
        await page.close();
        assert.deepEqual(errors, []);
    };
    await page.addInitScript(({ history, fault }) => {
        window.audit = { sequence: [], randomCalls: 0, frames: [], finals: [], starts: [], phases: [], textures: 0, buffers: 0 };
        localStorage.setItem('liuyaoHistory', JSON.stringify([history]));
        Object.defineProperty(crypto, 'getRandomValues', {
            value(buffer) {
                if (!audit.sequence.length) throw new Error('Unexpected divination draw');
                audit.randomCalls++;
                buffer[0] = audit.sequence.shift() ? 0xffffffff : 0;
                return buffer;
            },
        });
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type, ...args) {
            if (type === 'webgl2' && fault === 'webgl') return null;
            const value = context.call(this, type, ...args);
            if (type === 'webgl2' && this.id === 'coinCanvas') window.auditContext = value;
            return value;
        };
        for (const [name, counter] of [['createTexture', 'textures'], ['createBuffer', 'buffers']]) {
            const original = WebGL2RenderingContext.prototype[name];
            WebGL2RenderingContext.prototype[name] = function(...args) {
                audit[counter]++;
                return original.apply(this, args);
            };
        }
        document.addEventListener('DOMContentLoaded', () => {
            const setPhase = window.setCastingPhase;
            window.setCastingPhase = function(phase) {
                audit.phases.push({ phase, at: performance.now(), lines: state.step });
                return setPhase(phase);
            };
        });
    }, { history, fault });

    if (fault === 'textures') await page.route(texture, route => route.abort());
    if (fault === 'both') {
        await page.route(texture, route => route.abort());
        await page.route(cssImages, route => route.abort());
    }

    // Only the test server instruments the real renderer, including observed mesh normals.
    let renderer = await fs.readFile(path.join(repo, 'coin-renderer.js'), 'utf8');
    assert.ok(renderer.includes('renderer.render(scene, camera);'));
    renderer = renderer.replace('renderer.render(scene, camera);', `
        if (window.auditFault === 'render' && moving) throw new Error('Injected draw error');
        renderer.render(scene, camera);
        const size = [canvas.clientWidth, canvas.clientHeight];
        const positions = coins.map(({ mesh }) => ({
            xyz: mesh.position.toArray(), q: mesh.quaternion.toArray(),
            projected: mesh.position.clone().project(camera).toArray(),
        }));
        audit.lastDraw = { size, positions };
        if (stop) {
            const at = performance.now();
            audit.frames.push(at);
            if (audit.captureStart) {
                audit.starts.push(audit.lastDraw);
                audit.motion = { peaks: [0,0,0], rises: [0,0,0], fits: true, height, diameter: width * 2 / (camera.right - camera.left) };
                audit.captureStart = false;
            }
            const motion = audit.motion;
            const start = audit.starts.at(-1);
            if (motion && start) positions.forEach(({ xyz, projected }, i) => {
                const radius = Math.hypot(1, .038);
                motion.fits &&= motion.height === height
                    && Math.abs(projected[0]) + 2 * radius / (camera.right - camera.left) <= 1
                    && Math.abs(projected[1]) + 2 * radius / (camera.top - camera.bottom) <= 1;
                motion.peaks[i] = Math.max(motion.peaks[i], xyz[2]);
                motion.rises[i] = Math.max(motion.rises[i], (projected[1] - start.positions[i].projected[1]) * height / 2);
            });
            if (!moving) audit.finals.push({
                at, ...audit.lastDraw,
                faces: coins.map(({ mesh }) =>
                    new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion).z < 0),
            });
        }
    `);
    renderer = renderer.replace('const experiment = createThrow(targets, starts);', `
        const planStart = performance.now();
        audit.renderFailure = null;
        const experiment = window.auditFault === 'planning' ? null : createThrow(targets, starts);
        window.audit.planningMs = performance.now() - planStart;
        audit.planFound = Boolean(experiment);
    `);
    renderer = renderer.replace('function finish(error, shown) {', `
        function finish(error, shown) {
            if (error) audit.renderFailure = String(error);
    `);
    renderer = renderer.replace('function advance(now) {', `function advance(now) {
        if (window.auditFault === 'slow') {
            window.auditSlowTicks = (window.auditSlowTicks || 0) + 1;
            now = startedAt + 260 * window.auditSlowTicks;
        }
    `);
    if (fault === 'init') renderer = renderer.replace('const context = canvas.getContext', "throw new Error('Injected init error');\n    const context = canvas.getContext");
    await page.route('**/coin-renderer.js', route => route.fulfill({ contentType: 'text/javascript', body: renderer }));
    return page;
}

async function start(page, question = '三维铜钱集成验证') {
    await page.locator('#questionInput').fill(question);
    await page.locator('#questionInput').press('Control+Enter');
    await page.locator('#stepCasting').waitFor();
}
const waitPhase = (page, phase) => page.waitForFunction(value => state.phase === value, phase);
const waitReady = page => page.waitForSelector('#throwBtn:enabled');
const reset = page => page.getByRole('button', { name: /重来/ }).click();

async function throwTargets(page, faces, seed, fault) {
    await page.evaluate(({ faces, seed, fault }) => {
        audit.captureStart = true;
        audit.sequence.push(...faces);
        window.auditFault = fault;
        Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
        document.querySelector('#throwBtn').click();
    }, { faces, seed, fault });
}

async function final3D(page, targets) {
    await page.waitForFunction(() => audit.finals.length && state.phase === 'settling');
    const data = await page.evaluate(() => {
        const observation = audit.phases.findLast(p => p.phase === 'settling');
        const started = audit.phases.findLast(p => p.phase === 'throwing');
        return { final: audit.finals.at(-1), observation, started, count: state.step };
    });
    assert.deepEqual(data.final.faces, targets);
    assert.ok(data.observation.at >= data.final.at);
    assert.ok(data.final.at - data.started.at >= 3300);
    return data;
}

async function verifyLine(page, targets, previous) {
    await waitPhase(page, 'revealing');
    const line = await page.evaluate(() => {
        const revealed = audit.phases.findLast(p => p.phase === 'revealing');
        const observed = audit.phases.findLast(p => p.phase === 'settling');
        return { revealed, observed, count: state.step, result: state.results.at(-1) };
    });
    assert.equal(line.count, previous + 1);
    assert.equal(line.result, lineTypes[targets.filter(Boolean).length]);
    assert.ok(line.revealed.at - line.observed.at >= 495);
    assert.ok(await page.locator('#throwBtn').isDisabled());
}

async function waitNext(page) {
    const snapshot = await page.evaluate(() => state.step);
    await waitPhase(page, snapshot === 6 ? 'complete' : 'idle');
    assert.ok(await page.evaluate(() => audit.phases.at(-1).at - audit.phases.findLast(p => p.phase === 'revealing').at >= 695));
}

async function matrix(browser) {
    const cases = Array.from({ length: 80 }, (_, i) => ({
        i,
        targets: [0,1,2].map(n => Boolean((i % 8) & (1 << n))),
    }));
    const casesToRun = process.env.R5_C_CASES?.split(',').map(Number) ?? cases.map(row => row.i);
    const workers = Number(process.env.R5_C_WORKERS || 2);
    await Promise.all(Array.from({ length: workers }, async (_, worker) => {
        const page = await pageFor(browser, { viewport: { width: worker % 2 ? 320 : 1280, height: 900 } });
        await page.goto(url);
        let retainedGpu;
        let reference;
        for (const { i, targets } of cases.filter(row => casesToRun.includes(row.i) && Math.floor(row.i / 6) % workers === worker)) {
            if (await page.locator('#stepQuestion').isVisible()) await start(page);
            await waitReady(page);
            const before = await page.evaluate(() => ({ step: state.step, draws: audit.randomCalls,
                frames: audit.frames.length, finals: audit.finals.length, draw: audit.lastDraw }));
            assert.ok(before.draw, 'The ready display must be three-dimensional');
            if (before.step === 0) reference = before.draw;
            else assert.deepEqual(before.draw.positions,
                await page.evaluate(() => audit.finals.at(-1).positions));
            await throwTargets(page, targets, 20261229 + i * 9973);
            // Accept only the real 3D final draw. A CSS fallback must fail this case.
            await page.waitForFunction(count => audit.finals.length > count || state.phase === 'revealing', before.finals);
            const { finalCount, planFound, renderFailure } = await page.evaluate(() => ({
                finalCount: audit.finals.length, planFound: audit.planFound, renderFailure: audit.renderFailure,
            }));
            assert.equal(finalCount, before.finals + 1,
                `case ${i} must complete in 3D (plan: ${planFound}, rendering: ${renderFailure})`);
            const final = await final3D(page, targets);
            assert.equal(final.count, before.step);
            const first = await page.evaluate(() => audit.starts.at(-1));
            const offsets = final.final.positions.map((position, index) => {
                const expected = before.draw.positions[index];
                assert.deepEqual(first.positions[index].xyz, expected.xyz);
                const dot = first.positions[index].q.reduce((sum, value, n) => sum + value * expected.q[n], 0);
                assert.ok(Math.abs(Math.abs(dot) - 1) < 1e-10);
                const [w,h] = final.final.size;
                const origin = reference.positions[index].projected;
                const x = (position.projected[0] - origin[0]) * w / 2;
                const y = (origin[1] - position.projected[1]) * h / 2;
                assert.ok(Math.abs(x) <= (worker % 2 ? 15 : 19) + .05);
                assert.ok(Math.abs(y) <= (worker % 2 ? 9 : 11.4) + .05);
                return { x, y };
            });
            const settledFrames = await page.evaluate(() => audit.frames.length);
            await verifyLine(page, targets, before.step);
            await waitNext(page);
            const data = await page.evaluate(() => ({ draws: audit.randomCalls, frames: audit.frames.length,
                planning: audit.planningMs, artifacts: [audit.textures, audit.buffers], motion: audit.motion }));
            assert.equal(data.draws, before.draws + 3);
            assert.equal(data.motion.fits, true);
            assert.equal(data.motion.height, worker % 2 ? 210 : 264);
            assert.ok(Math.abs(data.motion.diameter - (worker % 2 ? 60 : 76)) < .01);
            // Browser draws may undersample the actual apex on software-rendered frames.
            assert.ok(data.motion.rises.every(rise => rise > 1.25 * data.motion.diameter));
            assert.equal(data.frames, settledFrames);
            retainedGpu ??= data.artifacts;
            assert.deepEqual(data.artifacts, retainedGpu);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
            console.log(JSON.stringify({ case: i, targets, frames: data.frames - before.frames,
                planningMs: data.planning, wallMs: final.final.at - final.started.at, gpu: data.artifacts,
                start: first.positions, landing: final.final.positions, offsets, motion: data.motion }));
            if (before.step === 5) await reset(page);
        }
        await page.checkedClose();
    }));
}

async function cssFallback(browser, fault) {
    const page = await pageFor(browser, { viewport: { width: 1280, height: 900 } }, fault);
    await page.goto(url);
    await start(page);
    await waitReady(page);
    const targets = [true, false, true];
    const injected = ['planning','render','lost','slow'].includes(fault);
    await throwTargets(page, targets, 20261229, injected && fault !== 'lost' ? fault : undefined);
    if (fault === 'lost') {
        await page.waitForFunction(() => audit.frames.length >= 2);
        await page.evaluate(() => {
            const ext = auditContext.getExtension('WEBGL_lose_context');
            if (!ext) throw new Error('Context loss extension unavailable');
            ext.loseContext();
        });
    }
    await page.waitForSelector('.coin-3d.throw-1, .coin-3d.throw-2, .coin-3d.throw-3');
    assert.equal(await page.locator('#coinCanvas').isVisible(), false);
    await waitPhase(page, 'settling');
    const shown = await page.locator('.coin-3d').evaluateAll(nodes => nodes.map(node =>
        new DOMMatrix(getComputedStyle(node).transform).m11 < 0));
    assert.deepEqual(shown, targets);
    await verifyLine(page, targets, 0);
    await waitNext(page);
    assert.deepEqual(await page.evaluate(() => [audit.randomCalls, state.step, audit.finals.length]), [3, 1, 0]);
    if (fault === 'planning') {
        const next = [false, true, false];
        await throwTargets(page, next, 89191);
        await final3D(page, next);
        const first = await page.evaluate(() => audit.starts.at(-1).positions.map(({ q: [x,y] }) =>
            1 - 2 * (x * x + y * y) < 0));
        assert.deepEqual(first, targets);
        await verifyLine(page, next, 1);
        await waitNext(page);
    }
    console.log(`PASS fallback ${fault}`);
    await page.checkedClose();
}

async function cancellation(browser) {
    const page = await pageFor(browser);
    for (const phase of ['throwing', 'settling', 'revealing', 'restore']) {
        await page.goto(url);
        await start(page);
        await waitReady(page);
        const ready = await page.evaluate(() => audit.lastDraw);
        await throwTargets(page, [false,true,false], 20261229);
        if (phase === 'throwing' || phase === 'restore') {
            await page.waitForFunction(() => audit.frames.length >= 2);
        } else {
            await waitPhase(page, phase);
        }
        await page.evaluate(() => {
            throwOnce();
            switchMode('manual');
        });
        assert.equal(await page.evaluate(() => state.mode), 'electronic');
        if (phase === 'restore') {
            await page.getByRole('button', { name: /📜 历史/ }).click();
            await page.locator('.history-item').first().click();
            await page.locator('#stepResult').waitFor();
            assert.equal(await page.locator('#coinCanvas').isVisible(), false);
        } else {
            await reset(page);
            await start(page, '复位后的会话');
            assert.deepEqual(await page.evaluate(() => audit.lastDraw.positions), ready.positions);
        }
        const snapshot = await page.evaluate(() => ({ draw: audit.randomCalls, frames: audit.frames.length,
            lines: state.results, step: state.step, phase: state.phase, records: state.history.length }));
        await page.waitForTimeout(1250);
        assert.deepEqual(await page.evaluate(() => ({ draw: audit.randomCalls, frames: audit.frames.length,
            lines: state.results, step: state.step, phase: state.phase, records: state.history.length })), snapshot);
        if (phase === 'restore') {
            assert.deepEqual(snapshot.lines, history.types);
            assert.equal(snapshot.records, 1);
        } else assert.deepEqual(snapshot.lines, []);
        assert.equal(snapshot.draw, 3);
        console.log(`PASS cancel ${phase}`);
    }
    await page.checkedClose();
}

async function retrySameDraw(browser) {
    const page = await pageFor(browser);
    const block = route => route.abort();
    await page.route(cssImages, block);
    await page.goto(url);
    await start(page);
    await waitReady(page);
    const targets = [true, false, false];
    await throwTargets(page, targets, 20261229, 'render');
    await waitPhase(page, 'idle');
    assert.deepEqual(await page.evaluate(() => [state.results, audit.randomCalls, ...pendingElectronicResults]),
        [[], 3, ...targets]);
    await page.unroute(cssImages, block);
    await page.locator('#retryCoinImages').click();
    await waitReady(page);
    await throwTargets(page, [], 20261229);
    await final3D(page, targets);
    await verifyLine(page, targets, 0);
    await waitNext(page);
    assert.equal(await page.evaluate(() => audit.randomCalls), 3);
    await page.checkedClose();
    console.log('PASS retry same draw after both renderers unavailable');
}

async function reducedAndManual(browser) {
    const page = await pageFor(browser, { reducedMotion: 'reduce', viewport: { width: 320, height: 800 }, hasTouch: true });
    await page.goto(url);
    await start(page);
    await waitReady(page);
    await throwTargets(page, [false,false,true], 20261229);
    await waitPhase(page, 'settling');
    assert.ok(await page.evaluate(() => audit.phases.at(-1).at - audit.phases.findLast(p => p.phase === 'throwing').at < 300));
    await verifyLine(page, [false,false,true], 0);
    await waitNext(page);
    await page.checkedClose();

    const unavailable = await pageFor(browser, {}, 'both');
    await unavailable.goto(url);
    await start(unavailable);
    await unavailable.waitForSelector('#retryCoinImages:visible');
    assert.ok(await unavailable.locator('#throwBtn').isDisabled());
    await unavailable.locator('[data-mode=manual]').click();
    await unavailable.getByRole('button', { name: '三正', exact: true }).click();
    assert.deepEqual(await unavailable.evaluate(() => state.results), ['老阴']);
    assert.equal(await unavailable.evaluate(() => audit.randomCalls), 0);
    await unavailable.checkedClose();
    console.log('PASS reduced motion and manual without resources');
}

(async () => {
    const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
        args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'],
    });
    try {
        if (process.argv.includes('--matrix')) await matrix(browser);
        else {
            for (const fault of ['webgl','init','textures','planning','render','lost','slow']) await cssFallback(browser, fault);
            await cancellation(browser);
            await reducedAndManual(browser);
            await retrySameDraw(browser);
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
