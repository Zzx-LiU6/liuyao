import { Mesh, Vector3 } from '../r5-coin/vendor/three.module.min.js';
import { FACE } from '../r5-coin/geometry.js';
import { contactMaterial } from '../r5-coin/materials.js';
import { createPose, createThrow, initialPose, sampleCoin } from '../r5-coin-contact/throw-motion.js';
import { createPlayback, PLAYBACK_SECONDS } from './playback.js';

const FACE_LABEL = { front: '字', back: '花' };
const LINE_TYPE = { 6: '老阴', 7: '少阳', 8: '少阴', 9: '老阳' };
const LABEL = {
  prepare: '准备', launch: '抛起', airborne: '空中翻滚', contact: '接触桌面',
  bounce: '弹跳', rock: '摇摆衰减', settled: '落定',
};
const Z = new Vector3(0, 0, 1);

export function createThrowStage({ scene, geometry, materials, shadowGeometry, invalidate }) {
  const panel = document.querySelector('#throw-preview');
  const controls = panel.querySelector('fieldset');
  const selection = [...panel.querySelectorAll('select')];
  const randomButton = panel.querySelector('#throw-random');
  const specifiedButton = panel.querySelector('#throw-specified');
  const resetButton = panel.querySelector('#throw-reset');
  const scaleButton = panel.querySelector('#throw-scale');
  const status = panel.querySelector('#throw-status');
  const comparison = panel.querySelector('#throw-comparison');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const normal = new Vector3();
  const coins = selection.map(() => {
    const mesh = new Mesh(geometry, materials);
    const shadow = new Mesh(shadowGeometry, contactMaterial());
    scene.add(mesh, shadow);
    return { mesh, shadow, pose: createPose() };
  });

  let active;
  let completion;
  let available = false;
  let actualSize = false;

  function writeState(state, caption) {
    panel.dataset.motion = state;
    if (status.textContent !== caption) status.textContent = caption;
  }

  function updateControls() {
    controls.disabled = !available;
    randomButton.disabled = specifiedButton.disabled = Boolean(active);
    for (const select of selection) select.disabled = Boolean(active);
  }

  function apply({ mesh, shadow, pose }) {
    mesh.position.set(pose.x, pose.y, pose.z);
    mesh.quaternion.copy(pose.rotation);
    normal.copy(Z).applyQuaternion(pose.rotation);
    const altitude = pose.clearance;
    const near = 1 / (1 + 3.1 * altitude);
    const spread = 1 + .42 * (1 - near);
    const narrow = .40 + .60 * Math.abs(normal.z);
    const contactOffset = .34 * near * normal.z;
    shadow.position.set(
      pose.x + altitude * .12 + normal.x * contactOffset,
      pose.y - altitude * .10 + normal.y * contactOffset, -.001,
    );
    shadow.scale.set(spread, spread * narrow, 1);
    shadow.rotation.z = pose.yaw;
    shadow.material.uniforms.strength.value = near * (1 - .35 * (1 - narrow));
  }

  function reset() {
    active = completion = undefined;
    delete panel.dataset.phases;
    coins.forEach((coin, i) => {
      initialPose(i, coin.pose);
      apply(coin);
    });
    writeState('idle', '准备就绪');
    comparison.textContent = '目标 —　呈现 —';
    updateControls();
    invalidate();
  }

  function begin(targets) {
    // Look up media preference at invocation, including changes while the page is open.
    if (!available || active) return;
    const planningStart = performance.now();
    const experiment = createThrow(targets);
    const planningMs = performance.now() - planningStart;
    if (!experiment) {
      reset();
      selection.forEach((select, index) => { select.value = targets[index]; });
      writeState('unresolved', '本次未找到可安全落定的轨迹，可用同一目标再试');
      comparison.textContent = `目标 ${targets.map(face => FACE_LABEL[face]).join(' · ')}　呈现 —`;
      return;
    }
    const { plans, attempts } = experiment;
    const playback = createPlayback(plans);
    const skipMotion = reduced.matches;
    active = { targets, plans, planningMs, attempts, playback, skipMotion, started: performance.now() };
    writeState('prepare', skipMotion ? '低动态模式' : '准备');
    comparison.textContent = `目标 ${targets.map(face => FACE_LABEL[face]).join(' · ')}　呈现 —`;
    updateControls();
    invalidate();
  }

  function advance(now) {
    if (!active) return false;
    const elapsed = active.skipMotion
      ? active.playback.end
      : active.playback.simulationTime((now - active.started) / 1000);
    const phases = coins.map((coin, index) => {
      sampleCoin(active.plans[index], elapsed, coin.pose);
      apply(coin);
      return coin.pose.phase;
    });

    panel.dataset.phases = phases.join(',');
    if (phases.every(phase => phase === 'settled')) {
      const shown = coins.map(({ mesh }) => normal.copy(Z).applyQuaternion(mesh.quaternion).z > 0 ? 'front' : 'back');
      const value = shown.reduce((sum, face) => sum + FACE[face].value, 0);
      completion = {
        target: active.targets, shown, value, lineType: LINE_TYPE[value],
        seconds: active.playback.end, playbackSeconds: active.skipMotion ? 0 : PLAYBACK_SECONDS,
        planningMs: active.planningMs, attempts: active.attempts,
      };
      active = undefined;
    } else {
      const phase = phases.find(p => p === 'contact' || p === 'bounce')
        ?? phases.find(p => p === 'airborne' || p === 'launch')
        ?? phases.find(p => p === 'rock') ?? 'prepare';
      writeState(phase, LABEL[phase]);
    }
    return true;
  }

  function afterDraw() {
    if (!completion) return;
    const result = completion;
    completion = undefined;
    comparison.textContent = `目标 ${result.target.map(face => FACE_LABEL[face]).join(' · ')}　呈现 ${result.shown.map(face => FACE_LABEL[face]).join(' · ')} · ${result.value} ${result.lineType}`;
    writeState('settled', '三枚已落定');
    updateControls();
    panel.dispatchEvent(new CustomEvent('cointhrow:complete', { bubbles: true, detail: result }));
  }

  randomButton.addEventListener('click', () => begin(coins.map(() => Math.random() < .5 ? 'front' : 'back')));
  specifiedButton.addEventListener('click', () => begin(selection.map(select => select.value)));
  resetButton.addEventListener('click', reset);
  scaleButton.addEventListener('click', () => {
    actualSize = !actualSize;
    scaleButton.setAttribute('aria-pressed', String(actualSize));
    invalidate();
  });

  reset();
  return {
    advance, afterDraw,
    get active() { return Boolean(active); },
    get actualSize() { return actualSize; },
    setAvailable(value) {
      available = value;
      if (!value) {
        reset();
        writeState('unavailable', '三维投掷暂不可用');
      } else {
        writeState('idle', '准备就绪');
        updateControls();
      }
    },
  };
}
