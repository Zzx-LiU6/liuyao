import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import * as motion from '../../r5-coin-contact/throw-motion.js';
import { STEP } from '../../r5-coin-contact/contact.js';
import { createPlayback, PLAYBACK_SECONDS } from '../playback.js';

const baseline = await import(pathToFileURL(process.argv[2]).href);
const random = initial => {
  let seed = initial;
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
};
const cases = Array.from({ length: 80 }, (_, i) => [
  20261229 + 9973 * i,
  [0, 1, 2].map(n => (Math.floor(i / 10) & (1 << n)) ? 'back' : 'front'),
]);
cases.push([20261229, ['front','back','front']], [89191, ['back','front','back']], [56123, ['back','back','back']]);
let samples = 0;
const stages = [];
for (const [seed, targets] of cases) {
  const b2 = baseline.createThrow(targets, random(seed));
  const b3 = motion.createThrow(targets, random(seed));
  assert.ok(b3);
  assert.deepEqual(b3, b2); // Includes candidates, contact impulses, every stored frame and the physical end.
  const playback = createPlayback(b3.plans);
  const firstLaunch = Math.min(...b3.plans.map(plan => plan.launch));
  assert.equal(playback.playbackTime(firstLaunch), firstLaunch);
  assert.ok(Math.abs(playback.playbackTime(playback.end) - PLAYBACK_SECONDS) < 1e-10);
  assert.equal(playback.simulationTime(0), 0);
  assert.equal(playback.simulationTime(PLAYBACK_SECONDS), playback.end);
  let previous = -1;
  for (let t = 0; t <= playback.end; t += STEP) {
    const wall = playback.playbackTime(t);
    const mapped = playback.simulationTime(wall);
    assert.ok(wall > previous && Math.abs(mapped - t) < 1e-8);
    previous = wall;
    for (const [i, plan] of b3.plans.entries()) {
      const expected = baseline.sampleCoin(b2.plans[i], t, baseline.createPose());
      const actual = motion.sampleCoin(plan, t, motion.createPose());
      assert.deepEqual(actual, expected);
      const played = motion.sampleCoin(plan, mapped, motion.createPose());
      for (const axis of ['x','y','z']) assert.ok(Math.abs(played[axis] - expected[axis]) < 1e-7);
      assert.ok(Math.abs(Math.abs(played.rotation.dot(expected.rotation)) - 1) < 1e-8);
      samples++;
    }
  }
  stages.push({
    seed,
    rawEnd: playback.end,
    launch: Math.min(...b3.plans.map(p => p.launch)),
    launchEnd: Math.min(...b3.plans.map(p => p.launch + .20 * p.flight)),
    contact: Math.min(...b3.plans.map(p => p.launch + p.flight)),
    lastContact: Math.max(...b3.plans.map(p => p.launch + p.flight)),
    playback: b3.plans.map(p => ({
      launch: playback.playbackTime(p.launch),
      contact: playback.playbackTime(p.launch + p.flight),
      end: playback.playbackTime(p.end),
    })),
    phaseBoundaries: [Math.min(...b3.plans.map(p => p.launch)), Math.min(...b3.plans.map(p => p.launch + .20 * p.flight)),
      Math.min(...b3.plans.map(p => p.launch + p.flight)), Math.max(...b3.plans.map(p => p.launch + p.flight)), playback.end]
      .map(playback.playbackTime),
  });
}
console.log(JSON.stringify({ cases: cases.length, samples, comparison: stages.slice(-3) }, null, 2));
