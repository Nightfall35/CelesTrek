import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { eciAtMs, gmstAt } from './propagate.js';
import { sunEci } from './sun.js';
import { classify, CLASSES } from './classify.js';

const SCALE = 1 / 1000;
const EARTH_RADIUS = 6.371;
const EARTH_OFFSET = 0;
const BASE_STEP_MS = 60000;
const PATH_SAMPLES = 360;
const PICK_RADIUS_PX = 10;
const CLICK_SLOP_PX = 4;
const TEXTURE_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg';

export function createGlobe(container, initialRecords, { onPick } = {}) {
  let records = [];
  let count = 0;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1000);
  camera.position.set(0, 8, 22);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.minDistance = 8;
  controls.maxDistance = 80;

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS, 64, 32),
    new THREE.MeshBasicMaterial({ color: 0x14274a })
  );
  earth.add(new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.001, 24, 12),
    new THREE.MeshBasicMaterial({ color: 0x4a6fa5, wireframe: true, transparent: true, opacity: 0.15 })
  ));
  scene.add(earth);

  const sunDirection = new THREE.Vector3(1, 0, 0);
  const nightShade = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.002, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: sunDirection } },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 sunDir;
        varying vec3 vDir;
        void main() {
          float s = dot(normalize(vDir), normalize(sunDir));
          float night = 1.0 - smoothstep(-0.19, 0.02, s);
          gl_FragColor = vec4(0.02, 0.05, 0.16, night * 0.55);
        }
      `,
      transparent: true,
      depthWrite: false
    })
  );
  nightShade.renderOrder = -1;
  scene.add(nightShade);

  new THREE.TextureLoader().load(TEXTURE_URL, texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    earth.material.map = texture;
    earth.material.color.set(0xffffff);
    earth.material.needsUpdate = true;
  });

  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0x5fd1ff })
  );
  marker.visible = false;
  earth.add(marker);

  let stateA = new Float64Array(0);
  let stateB = new Float64Array(0);
  let positions = new Float32Array(0);
  let positionAttribute = new THREE.BufferAttribute(positions, 3);
  let classOf = [];
  const layers = new Map();
  const hiddenClasses = new Set();

  function makeMarkerPoints(color, size, n) {
    const array = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(array, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, sizeAttenuation: false }));
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);
    return { array, geo, pts };
  }

  const hl = makeMarkerPoints(0xff4d4d, 9, 2);
  const tracked = makeMarkerPoints(0x5fd1ff, 7, 1);

  const orbitLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x5fd1ff, transparent: true, opacity: 0.7 })
  );
  orbitLine.frustumCulled = false;
  orbitLine.visible = false;
  scene.add(orbitLine);

  const trackLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x9be564, transparent: true, opacity: 0.8 })
  );
  trackLine.frustumCulled = false;
  trackLine.visible = false;
  earth.add(trackLine);

  const highlighted = [-1, -1];
  let trackedIndex = -1;
  let pathCenterMs = 0;
  let pathHalfMs = 0;

  let t0 = 0;
  let t1 = 0;
  let stepMs = BASE_STEP_MS;
  let forceRefresh = true;

  let anchorReal = Date.now();
  let anchorSim = anchorReal;
  let speed = 1;

  const simTime = () => anchorSim + (Date.now() - anchorReal) * speed;

  function loadState(buf, ms) {
    for (let i = 0; i < count; i++) {
      const pv = eciAtMs(records[i].satrec, ms);
      const b = i * 6;
      if (!pv) {
        buf.fill(NaN, b, b + 6);
        continue;
      }
      buf[b] = pv.position.x;
      buf[b + 1] = pv.position.y;
      buf[b + 2] = pv.position.z;
      buf[b + 3] = pv.velocity.x;
      buf[b + 4] = pv.velocity.y;
      buf[b + 5] = pv.velocity.z;
    }
  }

  function ensureWindow(simMs) {
    if (forceRefresh || simMs < t0 || simMs >= t1 + stepMs) {
      t0 = simMs;
      t1 = simMs + stepMs;
      loadState(stateA, t0);
      loadState(stateB, t1);
      forceRefresh = false;
      return;
    }
    if (simMs >= t1) {
      stateA.set(stateB);
      t0 = t1;
      t1 = t0 + stepMs;
      loadState(stateB, t1);
    }
  }

  function writePositions(simMs) {
    const span = t1 - t0;
    const h = span / 1000;
    const s = (simMs - t0) / span;
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = (s3 - 2 * s2 + s) * h;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = (s3 - s2) * h;

    for (let i = 0; i < count; i++) {
      const b = i * 6;
      const x = h00 * stateA[b] + h10 * stateA[b + 3] + h01 * stateB[b] + h11 * stateB[b + 3];
      const y = h00 * stateA[b + 1] + h10 * stateA[b + 4] + h01 * stateB[b + 1] + h11 * stateB[b + 4];
      const z = h00 * stateA[b + 2] + h10 * stateA[b + 5] + h01 * stateB[b + 2] + h11 * stateB[b + 5];
      if (!Number.isFinite(x + y + z)) {
        positions.fill(0, i * 3, i * 3 + 3);
        continue;
      }
      positions[i * 3] = x * SCALE;
      positions[i * 3 + 1] = z * SCALE;
      positions[i * 3 + 2] = -y * SCALE;
    }
    positionAttribute.needsUpdate = true;

    for (let k = 0; k < 2; k++) {
      if (highlighted[k] < 0) continue;
      hl.array.set(positions.subarray(highlighted[k] * 3, highlighted[k] * 3 + 3), k * 3);
    }
    hl.geo.attributes.position.needsUpdate = true;

    if (trackedIndex >= 0) {
      tracked.array.set(positions.subarray(trackedIndex * 3, trackedIndex * 3 + 3), 0);
      tracked.geo.attributes.position.needsUpdate = true;
    }
  }

  function buildPath(simMs) {
    const rec = records[trackedIndex];
    const no = rec.satrec.no;
    const periodMs = no > 0 ? ((2 * Math.PI) / no) * 60000 : 100 * 60000;
    pathCenterMs = simMs;
    pathHalfMs = periodMs / 2;

    const orbit = new Float32Array((PATH_SAMPLES + 1) * 3);
    const track = new Float32Array((PATH_SAMPLES + 1) * 3);
    let n = 0;

    for (let k = 0; k <= PATH_SAMPLES; k++) {
      const ms = simMs - pathHalfMs + (periodMs * k) / PATH_SAMPLES;
      const pv = eciAtMs(rec.satrec, ms);
      if (!pv) continue;

      const { x, y, z } = pv.position;
      orbit[n * 3] = x * SCALE;
      orbit[n * 3 + 1] = z * SCALE;
      orbit[n * 3 + 2] = -y * SCALE;

      const theta = gmstAt(new Date(ms));
      const ex = x * Math.cos(theta) + y * Math.sin(theta);
      const ey = -x * Math.sin(theta) + y * Math.cos(theta);
      const r = Math.hypot(ex, ey, z);
      const f = (EARTH_RADIUS * 1.004) / r;
      track[n * 3] = ex * f;
      track[n * 3 + 1] = z * f;
      track[n * 3 + 2] = -ey * f;
      n++;
    }

    orbitLine.geometry.setAttribute('position', new THREE.BufferAttribute(orbit.slice(0, n * 3), 3));
    trackLine.geometry.setAttribute('position', new THREE.BufferAttribute(track.slice(0, n * 3), 3));
  }

  function setTracked(index) {
    trackedIndex = index;
    const on = index >= 0;
    orbitLine.visible = on;
    trackLine.visible = on;
    tracked.pts.visible = on;
    if (on) buildPath(simTime());
  }

  function setObserver(latDeg, lonDeg) {
    const lat = THREE.MathUtils.degToRad(latDeg);
    const lon = THREE.MathUtils.degToRad(lonDeg);
    const r = EARTH_RADIUS * 1.005;
    marker.position.set(
      r * Math.cos(lat) * Math.cos(lon),
      r * Math.sin(lat),
      -r * Math.cos(lat) * Math.sin(lon)
    );
    marker.visible = true;
  }

  function highlight(a, b) {
    highlighted[0] = a;
    highlighted[1] = b;
    hl.pts.visible = true;
  }

  function clearHighlight() {
    highlighted[0] = -1;
    highlighted[1] = -1;
    hl.pts.visible = false;
  }

  function setSpeed(next) {
    const now = Date.now();
    anchorSim += (now - anchorReal) * speed;
    anchorReal = now;
    speed = next;
    stepMs = Math.max(BASE_STEP_MS, Math.abs(next) * 500);
    forceRefresh = true;
  }

  function jumpTo(ms) {
    anchorSim = ms;
    anchorReal = Date.now();
    forceRefresh = true;
  }

  function goLive() {
    anchorReal = Date.now();
    anchorSim = anchorReal;
    speed = 1;
    stepMs = BASE_STEP_MS;
    forceRefresh = true;
  }

  function setRecords(next) {
    for (const layer of layers.values()) {
      scene.remove(layer.points);
      layer.points.geometry.dispose();
      layer.points.material.dispose();
    }
    layers.clear();

    records = next;
    count = next.length;
    stateA = new Float64Array(count * 6);
    stateB = new Float64Array(count * 6);
    positions = new Float32Array(count * 3);
    positionAttribute = new THREE.BufferAttribute(positions, 3);
    classOf = next.map(classify);

    const members = new Map(CLASSES.map(c => [c.id, []]));
    classOf.forEach((id, i) => members.get(id).push(i));

    for (const cls of CLASSES) {
      const indices = members.get(cls.id);
      if (!indices.length) continue;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', positionAttribute);
      geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(indices), 1));

      const layer = new THREE.Points(
        geo,
        new THREE.PointsMaterial({ color: cls.color, size: cls.size, sizeAttenuation: false })
      );
      layer.frustumCulled = false;
      layer.visible = !hiddenClasses.has(cls.id);
      scene.add(layer);
      layers.set(cls.id, { points: layer, count: indices.length });
    }

    highlighted[0] = -1;
    highlighted[1] = -1;
    hl.pts.visible = false;
    trackedIndex = -1;
    tracked.pts.visible = false;
    orbitLine.visible = false;
    trackLine.visible = false;
    forceRefresh = true;
  }

  const isClassVisible = id => !hiddenClasses.has(id);

  function setClassVisible(id, on) {
    const layer = layers.get(id);
    if (!layer) return;
    layer.points.visible = on;
    if (on) hiddenClasses.delete(id);
    else hiddenClasses.add(id);
  }

  function getClassCounts() {
    const counts = {};
    for (const [id, layer] of layers) counts[id] = layer.count;
    return counts;
  }

  function setDayNight(on) {
    nightShade.visible = on;
  }

  const getSpeed = () => speed;
  const isLive = () => speed === 1 && Math.abs(simTime() - Date.now()) < 1500;

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function frame() {
    const simMs = simTime();
    ensureWindow(simMs);
    writePositions(simMs);
    earth.rotation.y = gmstAt(new Date(simMs)) + EARTH_OFFSET;
    const sun = sunEci(simMs);
    const sunLength = Math.hypot(sun.x, sun.y, sun.z);
    sunDirection.set(sun.x / sunLength, sun.z / sunLength, -sun.y / sunLength);
    if (trackedIndex >= 0 && Math.abs(simMs - pathCenterMs) > pathHalfMs / 2) buildPath(simMs);
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  const projected = new THREE.Vector3();

  function isHidden(x, y, z) {
    const o = camera.position;
    const dx = x - o.x;
    const dy = y - o.y;
    const dz = z - o.z;
    const a = dx * dx + dy * dy + dz * dz;
    const b = o.x * dx + o.y * dy + o.z * dz;
    const c = o.x * o.x + o.y * o.y + o.z * o.z - EARTH_RADIUS * EARTH_RADIUS;
    const disc = b * b - a * c;
    if (disc <= 0) return false;
    const t = (-b - Math.sqrt(disc)) / a;
    return t > 0 && t < 1;
  }

  function pickAt(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    camera.updateMatrixWorld();

    let best = -1;
    let bestD2 = PICK_RADIUS_PX * PICK_RADIUS_PX;

    for (let i = 0; i < count; i++) {
      if (hiddenClasses.has(classOf[i])) continue;
      const x = positions[i * 3];
      const y = positions[i * 3 + 1];
      const z = positions[i * 3 + 2];
      if (x === 0 && y === 0 && z === 0) continue;

      projected.set(x, y, z).project(camera);
      if (projected.z < -1 || projected.z > 1) continue;

      const dx = (projected.x * 0.5 + 0.5) * rect.width - px;
      const dy = (-projected.y * 0.5 + 0.5) * rect.height - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= bestD2 || isHidden(x, y, z)) continue;

      best = i;
      bestD2 = d2;
    }

    return best;
  }

  let downX = 0;
  let downY = 0;
  renderer.domElement.addEventListener('pointerdown', e => {
    downX = e.clientX;
    downY = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!onPick) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > CLICK_SLOP_PX) return;
    onPick(pickAt(e.clientX, e.clientY));
  });

  setRecords(initialRecords);

  window.addEventListener('resize', resize);
  resize();
  frame();

  return { setObserver, highlight, clearHighlight, jumpTo, goLive, isLive, simTime, setSpeed, getSpeed, setTracked, setDayNight, setClassVisible, isClassVisible, getClassCounts, setRecords };
}
