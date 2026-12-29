import assert from 'node:assert/strict';
import { Vector3 } from '../../r5-coin/vendor/three.module.min.js';
import { STEP } from '../contact.js';
import { createPose, createThrow, sampleCoin } from '../throw-motion.js';

const UP = new Vector3(0, 0, 1);
const normal = new Vector3();
const solutions = [];
let minGap = Infinity;
let largestCorrection = 0;
const times = [];

for (let mask = 0; mask < 8; mask++) {
  const targets = [0, 1, 2].map(n => mask & (1 << n) ? 'back' : 'front');
  const placements = new Set();
  for (let trial = 0; trial < 10; trial++) {
    let seed = 20261229 + 9973 * (10 * mask + trial);
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const start = performance.now();
    const solution = createThrow(targets, random);
    times.push(performance.now() - start);
    assert.ok(solution, `No valid trajectory for mask ${mask} trial ${trial}`);
    const { plans, attempts } = solution;
    solutions.push(attempts);
    const poses = plans.map(createPose);
    const end = Math.max(...plans.map(plan => plan.end));
    const radius = Math.hypot(1, .038);
    for (let t = 0; t <= end + STEP; t += STEP) {
      for (const [index, plan] of plans.entries()) {
        const pose = sampleCoin(plan, t, poses[index]);
        assert.ok(Math.abs(pose.x) + radius < 4.06);
        const projectedY = (7.9 * pose.y + 6.4 * (pose.z - .8)) / Math.hypot(7.9, 6.4);
        assert.ok(Math.abs(projectedY) + radius < 2.66);
      }
      for (const [index, pose] of poses.entries()) {
        for (const other of poses.slice(index + 1)) {
          minGap = Math.min(minGap, Math.hypot(pose.x - other.x, pose.y - other.y, pose.z - other.z));
        }
      }
    }
    for (const [index, plan] of plans.entries()) {
      const pose = sampleCoin(plan, end, poses[index]);
      const shown = normal.copy(UP).applyQuaternion(pose.rotation).z;
      assert.equal(shown > 0 ? 'front' : 'back', targets[index]);
      assert.ok(Math.abs(shown) > .99994);
      assert.ok(pose.clearance < .002);
      assert.equal(pose.phase, 'settled');
      const earlier = sampleCoin(plan, plan.end - STEP, createPose());
      assert.ok(pose.rotation.angleTo(earlier.rotation) < .001);
      assert.ok(Math.hypot(pose.x-earlier.x, pose.y-earlier.y, pose.z-earlier.z) < .001);
      const event = plan.hit.contact;
      assert.ok(event.contacts > 0);
      assert.notDeepEqual(event.incoming.velocity, event.outgoing.velocity);
      assert.notDeepEqual(event.incoming.spin, event.outgoing.spin);
      largestCorrection = Math.max(largestCorrection, event.maxCorrection);
    }
    placements.add(poses.map(pose => pose.x.toFixed(5)).join());
  }
  assert.equal(placements.size, 10);
}

assert.ok(minGap > 2 * Math.hypot(1, .038));
times.sort((a, b) => a - b);
console.log(JSON.stringify({
  passed: solutions.length,
  minimumCenterSeparation: minGap,
  maximumStepCorrection: largestCorrection,
  maxAttempts: Math.max(...solutions),
  planningMsMedian: times[Math.floor(times.length / 2)],
  planningMsP95: times[Math.ceil(times.length * .95) - 1],
  planningMsMax: times.at(-1),
}));
