import { Quaternion, Vector3 } from '../r5-coin/vendor/three.module.min.js';

export const GRAVITY = 15;
export const STEP = 1 / 240;
const UP = new Vector3(0, 0, 1);
const HALF_THICKNESS = .038;
const MAX_STEPS = 420;
const REBOUND = .26;
const FRICTION = .37;
// Unit mass and a thin disk, with local principal moments 1/4, 1/4, 1/2.
const INVERSE_TRANSVERSE = 4;
const INVERSE_AXIAL = 2;

function lowestPoint(normal, point) {
  const horizontal = Math.hypot(normal.x, normal.y);
  const axial = Math.abs(normal.z);
  let radius = .982;
  let height = HALF_THICKNESS;
  if (.995 * horizontal + .032 * axial > radius * horizontal + height * axial) {
    radius = .995;
    height = .032;
  }
  if (horizontal + .020 * axial > radius * horizontal + height * axial) {
    radius = 1;
    height = .020;
  }
  point.copy(normal).multiplyScalar(-Math.sign(normal.z) * height);
  if (horizontal > 1e-8) point.addScaledVector(normal, radius * normal.z / horizontal);
  point.z = -(radius * horizontal + height * axial);
  return point;
}

export function supportHeight(normal) {
  const radial = Math.hypot(normal.x, normal.y);
  const axial = Math.abs(normal.z);
  return Math.max(.982 * radial + HALF_THICKNESS * axial, .995 * radial + .032 * axial, radial + .020 * axial);
}

export function simulateContact(position, rotation, velocity, angular) {
  const normal = new Vector3();
  const point = new Vector3();
  const arm = new Vector3();
  const tangent = new Vector3();
  const cross = new Vector3();
  const torque = new Vector3();
  const impulse = new Vector3();
  const stepRotation = new Quaternion();
  const axis = new Vector3();
  const frames = [];
  const incoming = { velocity: velocity.toArray(), spin: angular.toArray() };
  let outgoing;
  let quiet = 0;
  let flight = false;
  let rebounds = 0;
  let maxRebound = 0;
  let contacts = 0;
  let maxCorrection = 0;
  let slide = 0;

  function inverseInertia(vector) {
    const axialComponent = vector.dot(normal) * (INVERSE_AXIAL - INVERSE_TRANSVERSE);
    return vector.multiplyScalar(INVERSE_TRANSVERSE).addScaledVector(normal, axialComponent);
  }

  function effectiveMass(direction) {
    cross.crossVectors(arm, direction);
    return 1 + inverseInertia(torque.copy(cross)).dot(cross);
  }

  function applyImpulse(direction, magnitude) {
    impulse.copy(direction).multiplyScalar(magnitude);
    velocity.add(impulse);
    angular.add(inverseInertia(torque.crossVectors(arm, impulse)));
  }

  function resolve(restitution) {
    const speed = tangent.crossVectors(angular, arm).add(velocity).z;
    if (speed >= 0) return false;
    const normalImpulse = -(1 + restitution) * speed / effectiveMass(UP);
    applyImpulse(UP, normalImpulse);
    tangent.crossVectors(angular, arm).add(velocity).setZ(0);
    const slip = tangent.length();
    if (slip > 1e-7) {
      tangent.multiplyScalar(1 / slip);
      applyImpulse(tangent, -Math.min(FRICTION * normalImpulse, slip / effectiveMass(tangent)));
    }
    return true;
  }

  function store(gap) {
    frames.push({ x: position.x, y: position.y, z: position.z, rotation: rotation.clone(), gap });
  }

  for (let i = 0; i <= MAX_STEPS; i++) {
    if (i > 0) {
      velocity.z -= GRAVITY * STEP;
      slide += Math.hypot(velocity.x, velocity.y) * STEP;
      position.addScaledVector(velocity, STEP);
      const speed = angular.length();
      if (speed > 1e-8) {
        stepRotation.setFromAxisAngle(axis.copy(angular).divideScalar(speed), speed * STEP);
        rotation.premultiply(stepRotation).normalize();
      }
    }
    normal.copy(UP).applyQuaternion(rotation);
    lowestPoint(normal, point);
    const gap = position.z + point.z;
    if (gap > .018 && !flight) {
      flight = true;
      rebounds++;
    }
    maxRebound = Math.max(maxRebound, gap);
    if (gap <= .001) {
      maxCorrection = Math.max(maxCorrection, -gap);
      if (gap < 0) position.z -= gap;
      arm.copy(point);
      const closingSpeed = tangent.crossVectors(angular, arm).add(velocity).z;
      const restitution = closingSpeed < -1.05 ? REBOUND : 0;
      if (resolve(restitution)) contacts++;
      flight = false;

      // A nearly flat disk can bear on several real rim points in the same step.
      if (Math.abs(normal.z) > .9999) {
        const localSide = -Math.sign(normal.z) * HALF_THICKNESS;
        for (let pass = 0; pass < 3; pass++) {
          for (let quadrant = 0; quadrant < 4; quadrant++) {
            const angle = (quadrant + pass) * Math.PI / 2;
            arm.set(.982 * Math.cos(angle), .982 * Math.sin(angle), localSide).applyQuaternion(rotation);
            if (position.z + arm.z < .006) resolve(0);
          }
        }
      }
      // Rolling resistance removes residual spin while the rim bears load.
      angular.multiplyScalar(Math.exp(-STEP * 3.8));
      if (Math.abs(normal.z) > .9999) velocity.multiplyScalar(Math.exp(-STEP * 3.3));
    }
    const clearance = Math.max(0, position.z + point.z);
    const resting = clearance < .002 && Math.abs(normal.z) > .99994
      && velocity.lengthSq() < .0016 && angular.lengthSq() < .0036;
    quiet = resting ? quiet + 1 : 0;
    store(clearance);
    if (i === 0) outgoing = { velocity: velocity.toArray(), spin: angular.toArray() };
    if (quiet >= 12) {
      return {
        frames, face: normal.z > 0 ? 'front' : 'back',
        contact: { incoming, outgoing, rebounds, maxRebound, contacts, maxCorrection, slide,
          residualSpeed: velocity.length(), residualSpin: angular.length(), flatness: Math.abs(normal.z) },
      };
    }
  }
  return null;
}
