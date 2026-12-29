import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three.module.min.js';
import { createThrow, createPose, sampleCoin, groundSupport } from '../throw-motion.js';

let seed = 0x7a11;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2**32);
let duration = [Infinity, 0];
let peakStep = 0;
let minimumSpacing = Infinity;
let minimumInAirClearance = Infinity;
const combinations = [];
// These world-space limits match the tightest large preview. The actual-size
// views have a wider field. Allow a full bounding sphere around each coin.
const screenUp = new Vector3(0, 7.9, 6.4).normalize();
const stageRadius = Math.hypot(1, .038);
for (let mask = 0; mask < 8; mask++) {
  const targets = [0,1,2].map(n => mask & (1 << n) ? 'back' : 'front');
  const signatures = new Set();
  for (let trial = 0; trial < 10; trial++) {
    const plans = createThrow(targets, rand);
    const end = Math.max(...plans.map(p => p.end));
    signatures.add(JSON.stringify(plans.map(p => [p.flight, p.axis.x, p.impactAngle, p.dx, p.dy])));
    duration = [Math.min(duration[0], end), Math.max(duration[1], end)];
    assert.ok(end >= 2.5 && end <= 3.5);
    const poses = plans.map(createPose);
    const old = plans.map(createPose);
    for (let t = 0; t <= end; t += 1 / 240) {
      plans.forEach((plan, i) => {
        const pose = sampleCoin(plan, t, poses[i]);
        assert.ok(pose.z + 1e-10 >= groundSupport(pose.tilt));
        assert.ok(Math.abs(pose.x) + stageRadius < 4.05);
        assert.ok(Math.abs(pose.y * screenUp.y + (pose.z - .8) * screenUp.z) + stageRadius < 2.65);
        if (pose.phase === 'airborne' && t < plan.launch + plan.flight - .025) {
          minimumInAirClearance = Math.min(minimumInAirClearance, pose.clearance);
          assert.ok(pose.clearance > .005, 'Unexpected early tabletop collision');
        }
        if (t > 0) peakStep = Math.max(peakStep, pose.rotation.angleTo(old[i].rotation));
        old[i].rotation.copy(pose.rotation);
      });
      for (let i = 1; i < 3; i++) minimumSpacing = Math.min(minimumSpacing, poses[i].x - poses[i-1].x);
      assert.ok(poses.some(p => p.phase !== 'settled'));
    }
    plans.forEach((plan, i) => {
      const then = sampleCoin(plan, plan.end - 1/60, old[i]);
      const pose = sampleCoin(plan, end + .001, poses[i]);
      const n = new Vector3(0,0,1).applyQuaternion(pose.rotation).z;
      assert.equal(n > 0 ? 'front' : 'back', targets[i]);
      assert.ok(Math.abs(n) > .9999);
      assert.ok(Math.abs(pose.z - .038) < 1e-6);
      assert.ok(pose.rotation.angleTo(then.rotation) < .02);
      assert.ok(Math.hypot(pose.x - then.x, pose.y - then.y, pose.z - then.z) < .002);
    });
  }
  assert.equal(signatures.size, 10);
  combinations.push(`${targets.map(t => t[0]).join('')}:10/10`);
}
assert.ok(minimumSpacing > 2.001);
console.log({ combinations, duration, peakStep, minimumSpacing, minimumInAirClearance });
