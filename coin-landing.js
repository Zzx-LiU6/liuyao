import { Quaternion, Vector3 } from './prototypes/r5-coin/vendor/three.module.min.js';
import { COIN_DIAMETER, CONTACT_HEIGHT } from './prototypes/r5-coin/geometry.js';
import { createPose, sampleCoin as sampleContact } from './prototypes/r5-coin-contact/throw-motion.js';
import { GRAVITY, STEP, simulateContact, supportHeight } from './prototypes/r5-coin-contact/contact.js';

export const LANDING_X = .25 * COIN_DIAMETER;
export const LANDING_Y = .15 * COIN_DIAMETER;
export const HOME_SPACING = 2.4;
const HOME_Y = -.45;
export const PEAK_HEIGHT = 5.38;
export const PEAK_VARIATION = .0375;
// Keep a small margin inside the expanded frustum at both reference sizes.
export const PROJECTED_TOP = 4.22;
const START_YAW = [.21, -.34, .57];
const SCREEN_UP = new Vector3(0, 7.9, 6.4).normalize();
const UP = new Vector3(0, 0, 1);
const X_AXIS = new Vector3(1, 0, 0);
const MAX_RADIUS = Math.hypot(COIN_DIAMETER / 2, CONTACT_HEIGHT);

export function homePoses(faces = ['front', 'front', 'front']) {
    return faces.map((face, i) => {
        const yaw = START_YAW[i];
        const rotation = new Quaternion().setFromAxisAngle(UP, yaw);
        if (face === 'back') rotation.multiply(new Quaternion().setFromAxisAngle(X_AXIS, Math.PI));
        return { x: (i - 1) * HOME_SPACING, y: HOME_Y, z: CONTACT_HEIGHT, yaw, rotation };
    });
}

const projectedY = pose => pose.y * SCREEN_UP.y + (pose.z - .8) * SCREEN_UP.z;

export function landingOffset(pose, index) {
    return {
        x: pose.x - (index - 1) * HOME_SPACING,
        y: projectedY(pose) - projectedY({ y: HOME_Y, z: CONTACT_HEIGHT }),
    };
}

export function sampleCoin(plan, elapsed, pose) {
    if (elapsed >= plan.launch + plan.flight) return sampleContact(plan, elapsed, pose);

    const t = Math.max(0, elapsed - plan.launch);
    const u = t / plan.flight;
    const angle = u * ((1 - u) ** 2 * plan.startSpin * plan.flight
        + u * (3 - 2 * u) * plan.angle + u * (u - 1) * plan.endSpin * plan.flight);
    const { start } = plan;
    pose.x = start.x + plan.vx * t;
    pose.y = start.y + plan.vy * t;
    pose.z = start.z + plan.vz * t - .5 * GRAVITY * t * t;
    pose.rotation.setFromAxisAngle(UP, plan.yawRate * t)
        .multiply(start.rotation).multiply(pose.roll.setFromAxisAngle(plan.axis, angle));
    pose.normal.copy(UP).applyQuaternion(pose.rotation);
    pose.clearance = Math.max(0, pose.z - supportHeight(pose.normal));
    pose.yaw = start.yaw + plan.yawRate * t;
    pose.phase = t === 0 ? 'prepare' : u < .20 ? 'launch' : 'airborne';
    return pose;
}

function candidate(face, index, start, range) {
    const sign = range(-1, 1) < 0 ? -1 : 1;
    const initialFace = UP.clone().applyQuaternion(start.rotation).z < 0 ? 'back' : 'front';
    const angle = sign * (2 * Math.PI + (face === initialFace ? 0 : Math.PI) - range(.22, .58));
    const spinAxis = range(-Math.PI, Math.PI);
    const axis = new Vector3(Math.cos(spinAxis), Math.sin(spinAxis), 0);
    const peak = PEAK_HEIGHT * range(1 - PEAK_VARIATION, 1 + PEAK_VARIATION);
    const launch = range(.15, .31);
    const yaw = range(-1.35, 1.35);
    const endSpin = sign * range(.3, 1.65);
    const turn = new Quaternion().setFromAxisAngle(UP, yaw);
    const impact = turn.clone().multiply(start.rotation)
        .multiply(new Quaternion().setFromAxisAngle(axis, angle));
    const height = supportHeight(UP.clone().applyQuaternion(impact));
    // Use the apex to solve for launch speed and the descending rim-contact time.
    const vz = Math.sqrt(2 * GRAVITY * (peak - start.z));
    const flight = (vz + Math.sqrt(2 * GRAVITY * (peak - height))) / GRAVITY;
    const yawRate = yaw / flight;
    const plan = {
        start, axis, angle, flight, launch, yawRate, endSpin, vz,
        startSpin: sign * range(2.6, 4.1),
        vx: ((index - 1) * HOME_SPACING + range(-.31, .31) - start.x) / flight,
        vy: (HOME_Y + range(-.28, .28) - start.y) / flight,
    };
    const pose = createPose();
    for (let t = STEP; t < flight; t += STEP) {
        sampleCoin(plan, launch + t, pose);
        if (pose.z < supportHeight(pose.normal) - 1e-5) return null;
    }
    const angular = axis.clone().applyQuaternion(start.rotation).applyQuaternion(turn).multiplyScalar(endSpin);
    angular.z += yawRate;
    const hit = simulateContact(new Vector3(start.x + plan.vx * flight, start.y + plan.vy * flight, height),
        impact, new Vector3(plan.vx, plan.vy, vz - GRAVITY * flight), angular);
    if (hit?.face !== face) return null;
    plan.hit = hit;
    plan.end = launch + flight + (hit.frames.length - 1) * STEP;
    const offset = landingOffset(sampleCoin(plan, plan.end, pose), index);
    return Math.abs(offset.x) <= LANDING_X && Math.abs(offset.y) <= LANDING_Y ? plan : null;
}

function fits(plan, chosen) {
    const pose = createPose();
    const otherPose = createPose();
    const end = Math.max(plan.end, ...chosen.map(other => other.end));
    for (let t = 0; t <= end + .025; t += .025) {
        sampleCoin(plan, t, pose);
        const y = projectedY(pose);
        if (Math.abs(pose.x) + MAX_RADIUS > 4.05 ||
            y - MAX_RADIUS < -2.65 || y + MAX_RADIUS > PROJECTED_TOP) return false;
        for (const other of chosen) {
            sampleCoin(other, t, otherPose);
            if (Math.hypot(pose.x - otherPose.x, pose.y - otherPose.y, pose.z - otherPose.z) < 2.06) return false;
        }
    }
    return true;
}

export function createThrow(targets, starts, random = Math.random) {
    const range = (a, b) => a + (b - a) * random();
    let attempts = 0;
    for (let formation = 1; formation <= 4; formation++) {
        const plans = [];
        for (const [index, face] of targets.entries()) {
            for (let count = 0; count < 18; count++) {
                attempts++;
                const plan = candidate(face, index, starts[index], range);
                if (plan && fits(plan, plans)) {
                    plans.push(plan);
                    break;
                }
            }
            if (plans.length !== index + 1) break;
        }
        if (plans.length === targets.length) return { plans, attempts, formation };
    }
    return null;
}
