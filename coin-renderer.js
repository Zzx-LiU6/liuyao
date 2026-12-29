import * as THREE from './prototypes/r5-coin/vendor/three.module.min.js';
import { COIN_DIAMETER, createCoinGeometry } from './prototypes/r5-coin/geometry.js';
import { brassMaterial, contactMaterial } from './prototypes/r5-coin/materials.js';
import { createPose } from './prototypes/r5-coin-contact/throw-motion.js';
import { createThrow, homePoses, sampleCoin } from './coin-landing.js';
import { createPlayback } from './prototypes/r5-coin-contact-timing/playback.js';

class CoinTrajectoryError extends Error {
    name = 'CoinTrajectoryError';
}

async function loadFace(side, signal) {
    const url = new URL(`./prototypes/r5-coin/textures/coin-${side}.png`, import.meta.url);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Coin texture could not load');
    return createImageBitmap(await response.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none' });
}

export async function createCoinRenderer(canvas, signal, onContextLost) {
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!context) throw new Error('WebGL 2 unavailable');
    const loaded = await Promise.allSettled(['front', 'back'].map(side => loadFace(side, signal)));
    const bitmaps = loaded.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
    if (bitmaps.length !== 2 || signal.aborted || context.isContextLost()) {
        for (const bitmap of bitmaps) bitmap.close();
        throw new Error('Coin textures or rendering context unavailable');
    }

    let renderer;
    const resources = [];
    function release() {
        for (const resource of resources) resource.dispose();
        renderer?.dispose();
        for (const bitmap of bitmaps) bitmap.close();
    }

    try {
        renderer = new THREE.WebGLRenderer({ canvas, context });
        renderer.setClearColor(0, 0);
        renderer.debug.onShaderError = () => { throw new Error('Coin shader initialization failed'); };
        const geometry = createCoinGeometry();
        const shadowGeometry = new THREE.PlaneGeometry(2.64, 2.64);
        const materials = [brassMaterial(), brassMaterial(), brassMaterial(true)];
        resources.push(geometry, shadowGeometry, ...materials);
        const textures = bitmaps.map(bitmap => {
            const texture = new THREE.Texture(bitmap);
            texture.flipY = false;
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
            texture.needsUpdate = true;
            resources.push(texture);
            return texture;
        });
        textures.forEach((texture, i) => {
            materials[i].uniforms.faceMap.value = texture;
            materials[i].uniforms.hasMap.value = 1;
        });
        materials[2].uniforms.faceMap.value = textures[0];
        materials[2].uniforms.reverseMap.value = textures[1];
        materials[2].uniforms.hasMap.value = 1;

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 30);
        camera.position.set(0, -6.4, 8.7);
        camera.lookAt(0, 0, .8);
        const narrow = matchMedia('(max-width: 600px)');
        const up = new THREE.Vector3(0, 0, 1);
        const normal = new THREE.Vector3();
        const coins = Array.from({ length: 3 }, () => {
            const mesh = new THREE.Mesh(geometry, materials);
            const shadow = new THREE.Mesh(shadowGeometry, contactMaterial());
            resources.push(shadow.material);
            scene.add(mesh, shadow);
            return { mesh, shadow, pose: createPose() };
        });
        renderer.compile(scene, camera);
        for (const texture of textures) renderer.initTexture(texture);

        let stop;
        let showingFinal = false;
        let disposed = false;
        let starts = homePoses();

        function updateCoin({ mesh, shadow, pose }) {
            mesh.position.set(pose.x, pose.y, pose.z);
            mesh.quaternion.copy(pose.rotation);
            normal.copy(up).applyQuaternion(pose.rotation);
            const altitude = pose.clearance;
            const near = 1 / (1 + 3.1 * altitude);
            const spread = 1 + .42 * (1 - near);
            const width = .40 + .60 * Math.abs(normal.z);
            const contactOffset = .34 * near * normal.z;
            shadow.position.set(
                pose.x + altitude * .12 + normal.x * contactOffset,
                pose.y - altitude * .10 + normal.y * contactOffset, -.001,
            );
            shadow.scale.set(spread, spread * width, 1);
            shadow.rotation.z = pose.yaw;
            shadow.material.uniforms.strength.value = near * (1 - .35 * (1 - width));
        }

        function draw(moving) {
            if (context.isContextLost()) throw new Error('Coin rendering context lost');
            const width = canvas.clientWidth;
            const height = canvas.clientHeight;
            if (!width || !height) throw new Error('Coin display unavailable');
            const unitsPerPixel = Math.max(COIN_DIAMETER / (narrow.matches ? 60 : 76), 8.1 / width);
            const halfWidth = width * unitsPerPixel / 2;
            // Preserve the C1 scale and bottom edge. The taller stage extends above the ready row.
            const bottom = -(narrow.matches ? 162 : 204) * unitsPerPixel / 2;
            Object.assign(camera, { left: -halfWidth, right: halfWidth, top: bottom + height * unitsPerPixel, bottom });
            camera.updateProjectionMatrix();
            const density = Math.min(devicePixelRatio || 1, moving ? Math.min(1, 600 / width) : 1.5);
            const pixelsX = Math.round(width * density);
            const pixelsY = Math.round(height * density);
            if (canvas.width !== pixelsX || canvas.height !== pixelsY) renderer.setSize(pixelsX, pixelsY, false);
            renderer.render(scene, camera);
            if (context.isContextLost()) throw new Error('Coin rendering context lost');
        }

        function fail() {
            stop?.(new Error('Coin renderer unavailable'));
            showingFinal = false;
            onContextLost();
        }
        const observer = new ResizeObserver(() => {
            if (!showingFinal || !canvas.clientWidth) return;
            try { draw(false); } catch { fail(); }
        });
        observer.observe(canvas);
        canvas.addEventListener('webglcontextlost', fail);

        function play(targets, reduced, roundSignal) {
            if (disposed || stop || roundSignal.aborted) return Promise.reject(new Error('Coin rendering cancelled'));
            showingFinal = false;
            const experiment = createThrow(targets, starts);
            if (!experiment) return Promise.reject(new CoinTrajectoryError('No valid trajectory'));
            const { plans } = experiment;
            const playback = createPlayback(plans);
            let startedAt = performance.now();

            return new Promise((resolve, reject) => {
                let frame;
                let previous;
                let slowFrames = 0;
                const abort = () => finish(roundSignal.reason);
                function finish(error, shown) {
                    cancelAnimationFrame(frame);
                    roundSignal.removeEventListener('abort', abort);
                    stop = null;
                    if (error) reject(error);
                    else resolve(shown);
                }
                function advance(now) {
                    try {
                        // Require sustained stalls. One long frame or a hidden tab is not a capability signal.
                        slowFrames = !document.hidden && previous !== undefined && now - previous > 240 ? slowFrames + 1 : 0;
                        if (slowFrames >= 4) throw new Error('Coin rendering consistently too slow');
                        if (previous === undefined) startedAt = now;
                        previous = now;
                        const elapsed = reduced ? playback.end : playback.simulationTime((now - startedAt) / 1000);
                        coins.forEach((coin, i) => {
                            sampleCoin(plans[i], elapsed, coin.pose);
                            updateCoin(coin);
                        });
                        const settled = elapsed === playback.end;
                        draw(!settled);
                        if (!settled) {
                            frame = requestAnimationFrame(advance);
                            return;
                        }
                        starts = coins.map(({ pose }) => ({
                            x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, rotation: pose.rotation.clone(),
                        }));
                        showingFinal = true;
                        finish(null, coins.map(({ mesh }) =>
                            normal.copy(up).applyQuaternion(mesh.quaternion).z > 0 ? 'front' : 'back'));
                    } catch (error) {
                        finish(error);
                    }
                }
                stop = finish;
                roundSignal.addEventListener('abort', abort, { once: true });
                frame = requestAnimationFrame(advance);
            });
        }

        function showReady() {
            coins.forEach((coin, i) => {
                const { pose } = coin;
                const start = starts[i];
                Object.assign(pose, { x: start.x, y: start.y, z: start.z, yaw: start.yaw, clearance: 0 });
                pose.rotation.copy(start.rotation);
                updateCoin(coin);
            });
            draw(false);
            showingFinal = true;
        }

        function hide() {
            showingFinal = false;
            starts = homePoses();
        }

        return {
            play, hide, showReady,
            rememberCss(faces) { starts = homePoses(faces); },
            dispose() {
                if (disposed) return;
                disposed = true;
                stop?.(new Error('Coin renderer disposed'));
                hide();
                observer.disconnect();
                canvas.removeEventListener('webglcontextlost', fail);
                release();
            },
        };
    } catch (error) {
        release();
        throw error;
    }
}
