import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { positionAt, gmstAt } from './propagate.js';

const SCALE = 1 / 1000;
const EARTH_RADIUS = 6.371;
const EARTH_OFFSET = 0;
const TEXTURE_URL = 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r160/examples/textures/planets/earth_atmos_2048.jpg';

export function createGlobe(container, records) {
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

  const positions = new Float32Array(records.length * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ color: 0xffd36b, size: 0.18 })
  );
  points.frustumCulled = false;
  scene.add(points);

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

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function update(date) {
    earth.rotation.y = gmstAt(date) + EARTH_OFFSET;

    records.forEach((rec, i) => {
      const p = positionAt(rec.satrec, date);
      if (!p) {
        positions.fill(0, i * 3, i * 3 + 3);
        return;
      }
      positions[i * 3] = p.eci.x * SCALE;
      positions[i * 3 + 1] = p.eci.z * SCALE;
      positions[i * 3 + 2] = -p.eci.y * SCALE;
    });

    geometry.attributes.position.needsUpdate = true;
  }

  function frame() {
    update(new Date());
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize);
  resize();
  frame();

  return { setObserver };
}
