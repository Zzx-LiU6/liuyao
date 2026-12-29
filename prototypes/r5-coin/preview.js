const status = document.querySelector('#status');
const buttons = [...document.querySelectorAll('[data-view]')];
const startTime = performance.now();

function setStatus(state, message) {
  status.dataset.state = state;
  status.textContent = message;
}

async function start() {
  const [THREE, { COIN_DIAMETER, CONTACT_HEIGHT, createCoinGeometry }, { brassMaterial, contactMaterial }, { createThrowStage }] =
    await Promise.all([
      import('./vendor/three.module.min.js'),
      import('./geometry.js'),
      import('./materials.js'),
      import('./throw-stage.js'),
    ]);

  const buffer = document.createElement('canvas');
  const context = buffer.getContext('webgl2', {
    alpha: true, antialias: true, powerPreference: 'low-power',
  });
  if (!context) {
    setStatus('error', '当前浏览器无法启动 WebGL 2，三维预览不可用。');
    document.querySelector('#throw-status').textContent = '此浏览器无法启动三维投掷';
    return;
  }

  const renderer = new THREE.WebGLRenderer({ canvas: buffer, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  const geometry = createCoinGeometry();
  const materials = [brassMaterial(), brassMaterial(), brassMaterial(true)];
  const shadowGeometry = new THREE.PlaneGeometry(2.64, 2.64);
  const shadowMaterial = contactMaterial();

  function coin(scene) {
    const mesh = new THREE.Mesh(geometry, materials);
    scene.add(mesh);
    return mesh;
  }

  function viewport(id) {
    const canvas = document.querySelector(`#${id} canvas`);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 30);
    camera.position.z = 8;
    return { canvas, camera, output: canvas.getContext('2d'), scene: new THREE.Scene() };
  }

  const throwing = viewport('throw-scene');
  throwing.scene.background = new THREE.Color('#39271e');
  throwing.camera.position.set(0, -6.4, 8.7);
  throwing.camera.lookAt(0, 0, .8);
  const inspection = viewport('inspection');
  const arrangement = viewport('arrangement');
  const actual = viewport('actual');
  const inspected = coin(inspection.scene);
  arrangement.camera.position.set(0, -4.1, 7.3);
  arrangement.camera.lookAt(0, 0, 0);

  const layout = [
    { x: -2.22, y: -.22, angle: .24, back: false },
    { x: 0, y: .44, angle: -.41, back: true },
    { x: 2.22, y: -.14, angle: .57, back: false },
  ];

  for (const { x, y, angle, back } of layout) {
    const mesh = coin(arrangement.scene);
    mesh.position.set(x, y, CONTACT_HEIGHT);
    mesh.rotation.set(0, back ? Math.PI : 0, angle, 'ZYX');
    const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
    shadow.position.set(x, y, -.001);
    shadow.rotation.z = angle;
    arrangement.scene.add(shadow);
  }

  const samples = layout.map(({ back }, index) => {
    const mesh = coin(actual.scene);
    mesh.rotation.set(index === 2 ? .46 : 0, back ? Math.PI : 0, index === 2 ? -.14 : 0, 'YXZ');
    return mesh;
  });
  const narrow = matchMedia('(max-width: 600px)');
  const sizeLabel = document.querySelector('#size-label');

  function render(view) {
    const width = view.canvas.clientWidth;
    const height = view.canvas.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    let worldHeight = Math.max(2.64, 2.42 / aspect);
    if (view === throwing) {
      worldHeight = throwStage.actualSize
        ? height * COIN_DIAMETER / (narrow.matches ? 60 : 76)
        : Math.max(5.3, 8.1 / aspect);
    }
    if (view === arrangement) worldHeight = Math.max(3.2, 7.15 / aspect);
    if (view === actual) {
      const px = narrow.matches ? 60 : 76;
      const gap = narrow.matches ? 13 : 20;
      const spacing = COIN_DIAMETER * (px + gap) / px;
      worldHeight = height * COIN_DIAMETER / px;
      samples.forEach((mesh, index) => { mesh.position.x = (index - 1) * spacing; });
      sizeLabel.textContent = `${px} px · CSS 像素`;
    }
    const halfHeight = worldHeight / 2;
    const halfWidth = halfHeight * aspect;
    Object.assign(view.camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
    view.camera.updateProjectionMatrix();

    const densityLimit = view === throwing && throwStage.active ? Math.min(1, 600 / width) : 1.5;
    const density = Math.min(devicePixelRatio || 1, densityLimit);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    // On motion-only frames the same view keeps the backing-store size.
    if (buffer.width !== pixelWidth || buffer.height !== pixelHeight) renderer.setSize(pixelWidth, pixelHeight, false);
    renderer.render(view.scene, view.camera);
    if (view.canvas.width !== pixelWidth) view.canvas.width = pixelWidth;
    if (view.canvas.height !== pixelHeight) view.canvas.height = pixelHeight;
    view.output.clearRect(0, 0, pixelWidth, pixelHeight);
    view.output.drawImage(buffer, 0, 0);
  }

  let pending = 0;
  let contextLost = false;
  let readyState;
  const dirty = new Set();
  const allViews = [arrangement, actual, inspection, throwing];
  let throwStage;

  function invalidate(...views) {
    for (const view of views) dirty.add(view);
    if (!pending && !contextLost) {
      pending = requestAnimationFrame(now => {
        pending = 0;
        if (throwStage.advance(now)) dirty.add(throwing);
        for (const view of allViews) {
          if (dirty.has(view)) render(view);
        }
        dirty.clear();
        throwStage.afterDraw();
        if (throwStage.active) invalidate(throwing);
        if (!performance.getEntriesByName('r5:first-render').length) {
          performance.measure('r5:first-render', { start: startTime });
        }
        if (readyState?.[0] === 'ready' && !performance.getEntriesByName('r5:first-textured-render').length) {
          performance.measure('r5:first-textured-render', { start: startTime });
        }
      });
    }
  }

  throwStage = createThrowStage({
    scene: throwing.scene, geometry, materials, shadowGeometry, invalidate: () => invalidate(throwing),
  });

  const angles = { default: [-.31, .49], front: [0, 0], back: [0, Math.PI], edge: [-.14, 1.31] };
  inspected.rotation.order = 'YXZ';
  function selectView(name) {
    const [pitch, yaw] = angles[name];
    inspected.rotation.set(pitch, yaw, 0, 'YXZ');
    updateButtons(name);
    invalidate(inspection);
  }

  function updateButtons(name) {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }

  const xRotation = new THREE.Quaternion();
  const yRotation = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const yAxis = new THREE.Vector3(0, 1, 0);
  function rotate(dx, dy) {
    xRotation.setFromAxisAngle(xAxis, dy);
    yRotation.setFromAxisAngle(yAxis, dx);
    inspected.quaternion.premultiply(xRotation).premultiply(yRotation).normalize();
    updateButtons();
    invalidate(inspection);
  }

  const surface = inspection.canvas;
  let drag;
  surface.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0 || contextLost) return;
    surface.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  surface.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const scale = 2 * Math.PI / Math.max(220, surface.clientHeight);
    rotate((event.clientX - drag.x) * scale, (event.clientY - drag.y) * scale);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    surface.addEventListener(name, event => {
      if (drag?.id === event.pointerId) drag = undefined;
    });
  }
  surface.addEventListener('keydown', event => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction || contextLost) return;
    event.preventDefault();
    rotate(direction[0] * .12, direction[1] * .12);
  });
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', () => selectView(button.dataset.view));
  }

  buffer.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    contextLost = true;
    cancelAnimationFrame(pending);
    pending = 0;
    for (const button of buttons) button.disabled = true;
    throwStage.setAvailable(false);
    setStatus('error', 'WebGL 绘图环境已中断，正在等待浏览器恢复。');
  });
  buffer.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    for (const button of buttons) button.disabled = false;
    if (readyState) {
      setStatus(...readyState);
      throwStage.setAvailable(true);
    }
    invalidate(...allViews);
  });
  const resize = new ResizeObserver(() => invalidate(...allViews));
  for (const view of allViews) resize.observe(view.canvas);
  narrow.addEventListener('change', () => invalidate(actual, throwing));
  invalidate(...allViews);
  selectView('default');

  // Files in textures/ are aligned derivatives. Originals are never served as replacements.
  setStatus('loading', '正在载入正反面纹理…');
  async function loadFace(side) {
    const url = new URL(`./textures/coin-${side}.png`, import.meta.url);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Texture request failed: ${response.status} ${side}`);
    const bitmap = await createImageBitmap(await response.blob(), {
      imageOrientation: 'flipY',
      colorSpaceConversion: 'none',
    });
    const texture = new THREE.Texture(bitmap);
    texture.flipY = false;
    texture.needsUpdate = true;
    return texture;
  }
  const textures = await Promise.allSettled(['front', 'back'].map(loadFace));
  if (textures.every(item => item.status === 'fulfilled')) {
    textures.forEach(({ value }, index) => {
      value.colorSpace = THREE.SRGBColorSpace;
      value.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      materials[index].uniforms.faceMap.value = value;
      materials[index].uniforms.hasMap.value = 1;
    });
    materials[2].uniforms.faceMap.value = textures[0].value;
    materials[2].uniforms.reverseMap.value = textures[1].value;
    materials[2].uniforms.hasMap.value = 1;
    readyState = ['ready', '正反面纹理已载入'];
    invalidate(...allViews);
  } else {
    for (const item of textures) {
      if (item.status === 'fulfilled') {
        item.value.dispose();
        item.value.image.close();
      }
    }
    readyState = ['geometry', '正反面纹理未能完整载入，当前为几何预览。'];
  }
  if (!contextLost) {
    setStatus(...readyState);
    throwStage.setAvailable(true);
  }
}

start().catch(error => {
  console.error(error);
  for (const button of buttons) button.disabled = true;
  document.querySelector('#throw-status').textContent = '三维投掷加载失败';
  document.querySelector('.throw-controls').disabled = true;
  setStatus('error', '三维预览加载失败，请刷新页面。');
});
