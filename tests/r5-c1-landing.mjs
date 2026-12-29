import assert from 'node:assert/strict';
import { Vector3 } from '../prototypes/r5-coin/vendor/three.module.min.js';
import * as baseline from '../prototypes/r5-coin-contact/throw-motion.js';
import { STEP, supportHeight } from '../prototypes/r5-coin-contact/contact.js';
import { createThrow, homePoses, landingOffset, sampleCoin, LANDING_X, LANDING_Y,
    PEAK_HEIGHT, PEAK_VARIATION, PROJECTED_TOP } from '../coin-landing.js';
import { createPlayback } from '../prototypes/r5-coin-contact-timing/playback.js';

const up = new Vector3(0, 0, 1);
const seeded = initial => {
    let seed = initial;
    return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
};
const screenUp = new Vector3(0, 7.9, 6.4).normalize();
const radius = Math.hypot(1, .038);
const snapshot = ({ x, y, z, rotation }) => ({ x, y, z, q: rotation.toArray() });
const normal = new Vector3();
for (let session = 0; session < 10; session++) {
    let previous = homePoses();
    for (let round = 0; round < 6; round++) {
        const seed = 20261229 + 9973 * (session * 6 + round);
        const mask = (session * 6 + round) % 8;
        const targets = [0,1,2].map(n => mask & (1 << n) ? 'back' : 'front');
        const beforeTime = performance.now();
        const original = baseline.createThrow(targets, seeded(seed));
        const originalMs = performance.now() - beforeTime;
        const afterTime = performance.now();
        const constrained = createThrow(targets, previous, seeded(seed));
        const constrainedMs = performance.now() - afterTime;

        assert.ok(original);
        assert.ok(constrained);
        const { plans } = constrained;
        const end = Math.max(...plans.map(plan => plan.end));
        const first = plans.map(plan => sampleCoin(plan, 0, baseline.createPose()));
        const starts = first.map(snapshot);
        const finals = plans.map(plan => sampleCoin(plan, end, baseline.createPose()));
        const offsets = finals.map(landingOffset);
        let separation = Infinity;
        let clearance = Infinity;
        let maxPositionError = 0;
        let maxRotationError = 0;
        const poses = plans.map(() => baseline.createPose());
        const tail = Math.ceil(end / STEP);
        const peaks = plans.map(() => 0);
        const rises = plans.map(() => 0);
        const projectY = position => position.y * screenUp.y + (position.z - .8) * screenUp.z;
        for (let tick = 0; tick <= tail; tick++) {
            for (const [i, plan] of plans.entries()) {
                const pose = sampleCoin(plan, tick * STEP, poses[i]);
                normal.copy(up).applyQuaternion(pose.rotation);
                clearance = Math.min(clearance, pose.z - supportHeight(normal));
                assert.ok(Math.abs(pose.x) + radius <= 4.06);
                const screenY = projectY(pose);
                assert.ok(screenY - radius >= -2.66);
                assert.ok(screenY + radius <= PROJECTED_TOP + .01);
                peaks[i] = Math.max(peaks[i], pose.z);
                rises[i] = Math.max(rises[i], screenY - projectY(starts[i]));
            }
            for (const [i, a] of poses.entries()) {
                for (const b of poses.slice(i + 1)) separation = Math.min(separation, Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z));
            }
        }
        assert.ok(separation > radius * 2);
        // The small tolerance accounts for sampling either side of the analytic apex.
        assert.ok(peaks.every(peak => peak >= PEAK_HEIGHT * (1 - PEAK_VARIATION) - .001));
        const spread = (Math.max(...peaks) - Math.min(...peaks)) / (peaks.reduce((sum, peak) => sum + peak, 0) / 3);
        assert.ok(spread < .08);
        assert.ok(rises.every(rise => rise > 3));
        const playback = createPlayback(plans);
        let previousTime = 0;
        for (let tick = 1; tick <= tail; tick++) {
            const time = playback.playbackTime(Math.min(end, tick * STEP));
            assert.ok(time > previousTime);
            previousTime = time;
        }
        assert.ok(Math.abs(playback.playbackTime(end) - 3.3) < 1e-8);
        const settling = plans.map(({ launch, flight, end: coinEnd }) => {
            const simulated = coinEnd - launch - flight;
            const played = playback.playbackTime(coinEnd) - playback.playbackTime(launch + flight);
            assert.ok(played >= simulated);
            return played;
        });
        assert.ok(clearance >= -1e-5);
        for (const [i, plan] of plans.entries()) {
            const start = first[i];
            const stored = previous[i];
            maxPositionError = Math.max(maxPositionError, Math.hypot(start.x-stored.x,start.y-stored.y,start.z-stored.z));
            maxRotationError = Math.max(maxRotationError, Math.abs(1 - Math.abs(start.rotation.dot(stored.rotation))));
            assert.ok(Math.abs(offsets[i].x) <= LANDING_X && Math.abs(offsets[i].y) <= LANDING_Y);
            assert.equal(normal.copy(up).applyQuaternion(finals[i].rotation).z > 0 ? 'front' : 'back', targets[i]);
            const earlier = sampleCoin(plan, plan.end - STEP, baseline.createPose());
            assert.ok(finals[i].rotation.angleTo(earlier.rotation) < .001);
            assert.ok(Math.hypot(finals[i].x-earlier.x,finals[i].y-earlier.y,finals[i].z-earlier.z) < .001);
        }
        assert.equal(maxPositionError, 0);
        assert.ok(maxRotationError < 1e-10);
        previous = finals;
        const originalEnd = Math.max(...original.plans.map(plan => plan.end));
        const beforeOffsets = original.plans.map((plan, i) =>
            landingOffset(baseline.sampleCoin(plan, originalEnd, baseline.createPose()), i));
        console.log(JSON.stringify({ session, round, seed, targets, starts, finals: finals.map(snapshot),
            offsets, beforeOffsets, maxPositionError, maxRotationError, separation, clearance, peaks, rises, spread, settling,
            original: { attempts: original.attempts, ms: originalMs, seconds: originalEnd },
            constrained: { attempts: constrained.attempts, ms: constrainedMs, seconds: end } }));
    }
}
