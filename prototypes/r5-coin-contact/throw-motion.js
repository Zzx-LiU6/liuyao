import { Quaternion, Vector3 } from '../r5-coin/vendor/three.module.min.js';
import { CONTACT_HEIGHT } from '../r5-coin/geometry.js';
import { GRAVITY, STEP, simulateContact, supportHeight } from './contact.js';

const UP = new Vector3(0, 0, 1);
const TAU = 2 * Math.PI;
const START = [[-2.37, -.27], [0, -.77], [2.29, -.36]];
const START_YAW = [.21, -.34, .57];
const FORMATION_LIMIT = 4;
const CANDIDATE_LIMIT = 18;
const MAX_RADIUS = Math.hypot(1, CONTACT_HEIGHT);
const SCREEN_Y = new Vector3(0, 7.9, 6.4).normalize();
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

export function createPose() {
  return { rotation: new Quaternion(), roll: new Quaternion(), normal: new Vector3() };
}

export function initialPose(i, pose) {
  [pose.x, pose.y] = START[i];
  pose.z = CONTACT_HEIGHT;
  pose.clearance = 0;
  pose.yaw = START_YAW[i];
  pose.phase = 'prepare';
  pose.rotation.setFromAxisAngle(UP, pose.yaw);
}

function airPose(plan, time, pose) {
  const t = clamp(time - plan.launch, 0, plan.flight);
  const u = t / plan.flight;
  const angle = u * ((1 - u) ** 2 * plan.startSpin * plan.flight
    + u * (3 - 2 * u) * plan.angle + u * (u - 1) * plan.endSpin * plan.flight);
  pose.x = plan.x + plan.vx * t;
  pose.y = plan.y + plan.vy * t;
  pose.yaw = plan.yaw + plan.yawRate * t;
  pose.rotation.setFromAxisAngle(UP, pose.yaw).multiply(pose.roll.setFromAxisAngle(plan.axis, angle));
  pose.normal.copy(UP).applyQuaternion(pose.rotation);
  pose.z = CONTACT_HEIGHT + plan.vz * t - .5 * GRAVITY * t * t;
  pose.clearance = Math.max(0, pose.z - supportHeight(pose.normal));
  pose.phase = time < plan.launch ? 'prepare' : u < .20 ? 'launch' : 'airborne';
  return pose;
}

function candidate(face, index, range, drift, fan) {
  const [x, y] = START[index];
  const yaw = START_YAW[index];
  const sign = range(-1, 1) < 0 ? -1 : 1;
  const angle = sign * (TAU + (face === 'back' ? Math.PI : 0) - range(.22, .58));
  const spinAxis = range(-Math.PI, Math.PI);
  const axis = new Vector3(Math.cos(spinAxis), Math.sin(spinAxis), 0);
  const flight = range(.79, .99);
  const launch = range(.15, .31);
  const yawRate = range(-1.5, 1.5);
  const endNormal = UP.clone().applyAxisAngle(axis, angle);
  const endSpin = sign * range(.3, 1.65);
  const vz = (supportHeight(endNormal) - CONTACT_HEIGHT) / flight + .5 * GRAVITY * flight;
  const plan = {
    x, y, yaw, axis, angle, flight, launch, yawRate, endSpin, vz,
    startSpin: sign * range(2.6, 4.1),
    vx: drift + fan[index] + range(-.13, .13),
    vy: [1.32, 2.32, .92][index] + range(index === 1 ? -.19 : -.29, index === 1 ? .19 : .29),
  };
  const pose = createPose();
  for (let t = STEP; t < flight; t += STEP) {
    airPose(plan, launch + t, pose);
    if (pose.z < supportHeight(pose.normal) - 1e-5) return null;
  }
  airPose(plan, launch + flight, pose);
  const angular = axis.clone().applyAxisAngle(UP, pose.yaw).multiplyScalar(endSpin);
  angular.z += yawRate;
  const hit = simulateContact(new Vector3(pose.x, pose.y, pose.z), pose.rotation.clone(),
    new Vector3(plan.vx, plan.vy, vz - GRAVITY * flight), angular);
  if (hit?.face !== face) return null;
  plan.hit = hit;
  plan.end = launch + flight + (hit.frames.length - 1) * STEP;
  return plan;
}

export function sampleCoin(plan, elapsed, pose) {
  const contactTime = plan.launch + plan.flight;
  if (elapsed < contactTime) return airPose(plan, elapsed, pose);
  const t = elapsed - contactTime;
  const frames = plan.hit.frames;
  const timeIndex = clamp(t / STEP, 0, frames.length - 1);
  const index = Math.floor(timeIndex);
  const a = frames[index];
  const b = frames[Math.min(index + 1, frames.length - 1)];
  const u = timeIndex - index;
  pose.x = a.x + (b.x - a.x) * u;
  pose.y = a.y + (b.y - a.y) * u;
  pose.rotation.copy(a.rotation).slerp(b.rotation, u);
  pose.normal.copy(UP).applyQuaternion(pose.rotation);
  const support = supportHeight(pose.normal);
  pose.z = Math.max(support, a.z + (b.z - a.z) * u);
  pose.clearance = pose.z - support;
  // Project the local X axis for shadow orientation.
  const { x, y, z, w } = pose.rotation;
  pose.yaw = Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z));
  pose.phase = elapsed >= plan.end ? 'settled' : t < .055 ? 'contact'
    : pose.clearance > .018 ? 'bounce' : 'rock';
  return pose;
}

function fits(plan, chosen) {
  const pose = createPose();
  const otherPose = createPose();
  const finalTime = Math.max(plan.end, ...chosen.map(other => other.end));
  for (let t = 0; t <= finalTime + .025; t += .025) {
    sampleCoin(plan, t, pose);
    const screenY = pose.y * SCREEN_Y.y + (pose.z - .8) * SCREEN_Y.z;
    if (Math.abs(pose.x) + MAX_RADIUS > 4.05 || Math.abs(screenY) + MAX_RADIUS > 2.65) return false;
    for (const other of chosen) {
      sampleCoin(other, t, otherPose);
      if (Math.hypot(pose.x - otherPose.x, pose.y - otherPose.y, pose.z - otherPose.z) < 2.06) return false;
    }
  }
  return true;
}

export function createThrow(targets, random = Math.random) {
  if (targets.length !== 3 || targets.some(face => face !== 'front' && face !== 'back')) throw new TypeError('Expected three ordered coin faces.');
  const range = (a, b) => a + (b - a) * random();
  let attempts = 0;
  for (let formation = 1; formation <= FORMATION_LIMIT; formation++) {
    const drift = range(-.19, .19);
    const bias = range(-.19, .19);
    const fan = [-.52 + bias, range(-.62, .62), .51 + bias];
    const plans = [];
    for (const [index, face] of targets.entries()) {
      let found;
      for (let count = 0; count < CANDIDATE_LIMIT; count++) {
        attempts++;
        const plan = candidate(face, index, range, drift, fan);
        if (plan && fits(plan, plans)) {
          found = plan;
          break;
        }
      }
      if (!found) break;
      plans.push(found);
    }
    if (plans.length === targets.length) {
      return { plans, attempts, formation };
    }
  }
  return null;
}
