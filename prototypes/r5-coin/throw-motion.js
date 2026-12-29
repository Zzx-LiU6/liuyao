import { Quaternion, Vector3 } from './vendor/three.module.min.js';
import { COIN_DIAMETER, CONTACT_HEIGHT } from './geometry.js';

const TAU = 2 * Math.PI;
const GRAVITY = 15;
const Z = new Vector3(0, 0, 1);
const START_SPACING = 2.20;
const START_DEPTH = [-.44, -.62, -.47];
export const INITIAL_YAW = Object.freeze([.21, -.34, .57]);
const NAMES = new Set(['front', 'back']);

const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const lerp = (a, b, t) => a + (b - a) * t;
const randomBetween = (random, a, b) => lerp(a, b, random());

function hermite(t, end, startSpeed, endSpeed, duration) {
  return t * ((1 - t) ** 2 * startSpeed * duration
    + t * (3 - 2 * t) * end + t * (t - 1) * endSpeed * duration);
}

export function createThrow(targets, random = Math.random) {
  if (targets.length !== 3 || targets.some(face => !NAMES.has(face))) {
    throw new TypeError('Expected three ordered coin faces.');
  }

  const range = (a, b) => randomBetween(random, a, b);
  const drift = range(-.19, .19);
  const spread = range(.19, .33);
  return targets.map((face, i) => {
    const axisAngle = range(-Math.PI, Math.PI);
    const direction = random() < .5 ? -1 : 1;
    const targetAngle = direction * (TAU * (random() < .48 ? 1 : 2) + (face === 'back' ? Math.PI : 0));
    const tilt = range(.28, .53);
    const impactAngle = targetAngle - direction * tilt;
    const flight = range(.98, 1.16);
    const landing = range(1.35, 1.62);
    const launch = range(.17, .30);
    const impactHeight = groundSupport(impactAngle);
    const impactSpeed = .5 * GRAVITY * flight - (impactHeight - CONTACT_HEIGHT) / flight;
    const reboundSpeed = impactSpeed * range(.20, .30);
    return {
      startX: (i - 1) * START_SPACING,
      startY: START_DEPTH[i],
      startYaw: INITIAL_YAW[i],
      axis: new Vector3(Math.cos(axisAngle), Math.sin(axisAngle), 0),
      direction, targetAngle, impactAngle, tilt, flight, landing, launch,
      impactHeight,
      launchSpin: range(2.6, 3.9),
      impactSpin: range(1.7, 2.5),
      yawTravel: range(-2.2, 2.2),
      dx: drift + (i - 1) * spread + range(-.105, .105),
      dy: range(.38, 1.04),
      reboundSpeed,
      secondSpeed: reboundSpeed * range(.20, .33),
      slideTime: range(.40, .72),
      slideRetention: range(.65, .86),
      rockDamping: range(3.2, 4.0),
      rockSpeed: range(13, 17),
      end: launch + flight + landing,
    };
  });
}

// Upper bound of the real beveled rim support along the ground normal. Each
// (radius, axial height) pair corresponds to an outer profile ring in R5-A.
export function groundSupport(angle) {
  const radial = Math.abs(Math.sin(angle));
  const axial = Math.abs(Math.cos(angle));
  return Math.max(.982 * radial + CONTACT_HEIGHT * axial,
    .995 * radial + .032 * axial, COIN_DIAMETER / 2 * radial + .020 * axial);
}

export function initialPose(index, pose) {
  pose.x = (index - 1) * START_SPACING;
  pose.y = START_DEPTH[index];
  pose.z = CONTACT_HEIGHT;
  pose.clearance = 0;
  pose.tilt = 0;
  pose.yaw = INITIAL_YAW[index];
  pose.phase = 'prepare';
  pose.rotation.setFromAxisAngle(Z, pose.yaw);
}

export function createPose() {
  return { rotation: new Quaternion(), roll: new Quaternion() };
}

export function sampleCoin(plan, elapsed, pose) {
  const time = Math.max(0, elapsed - plan.launch);
  const remaining = time - plan.flight;
  let travel;
  let angle;
  let yawDelta;
  let clearance = 0;
  let height;
  let phase;

  if (remaining < 0) {
    const u = time / plan.flight;
    travel = u;
    angle = hermite(u, plan.impactAngle, plan.launchSpin * plan.direction, plan.impactSpin * plan.direction, plan.flight);
    yawDelta = plan.yawTravel * u;
    height = lerp(CONTACT_HEIGHT, plan.impactHeight, u) + .5 * GRAVITY * time * (plan.flight - time);
    phase = elapsed < plan.launch ? 'prepare' : u < .24 ? 'launch' : 'airborne';
  } else {
    const u = elapsed >= plan.end ? 1 : clamp(remaining / plan.landing);
    const t = u * plan.landing;
    const damp = plan.rockDamping;
    const envelope = Math.exp(-damp * t) * (1 - u) ** 2;
    const sineWeight = (plan.impactSpin - (damp + 2 / plan.landing) * plan.tilt) / plan.rockSpeed;
    const rock = envelope * (-plan.tilt * Math.cos(plan.rockSpeed * t) + sineWeight * Math.sin(plan.rockSpeed * t));
    angle = plan.targetAngle + plan.direction * rock;
    const slide = clamp(t / plan.slideTime);
    const glide = plan.slideRetention * plan.slideTime / (3 * plan.flight) * (1 - (1 - slide) ** 3);
    travel = 1 + glide;
    yawDelta = plan.yawTravel * (1 + (1 - (1 - u) ** 3) * plan.landing / (3 * plan.flight));

    const bounceTime = 2 * plan.reboundSpeed / GRAVITY;
    const secondTime = 2 * plan.secondSpeed / GRAVITY;
    const second = remaining - bounceTime;
    if (second < 0) clearance = .5 * GRAVITY * remaining * (bounceTime - remaining);
    else if (second < secondTime) clearance = .5 * GRAVITY * second * (secondTime - second);
    height = groundSupport(angle) + clearance;
    phase = u >= 1 ? 'settled' : remaining < .07 ? 'contact'
      : second < secondTime ? 'bounce' : 'rock';
  }

  const support = groundSupport(angle);
  pose.x = plan.startX + plan.dx * travel;
  pose.y = plan.startY + plan.dy * travel;
  pose.z = Math.max(height, support);
  pose.clearance = Math.max(0, pose.z - support);
  pose.yaw = plan.startYaw + yawDelta;
  pose.tilt = angle;
  pose.phase = phase;
  pose.rotation.setFromAxisAngle(Z, pose.yaw)
    .multiply(pose.roll.setFromAxisAngle(plan.axis, angle));
  return pose;
}
