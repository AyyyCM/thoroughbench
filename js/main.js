import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ---------------------------------- config ---------------------------------- */

const ARENA_RADIUS = 17;          // fence ring radius
const CLAMP_RADIUS = ARENA_RADIUS - 1.2;
const HORSE_TARGET_HEIGHT = 1.9;  // metres
const MAX_SPEED = 12;
const ACCEL = 6;                  // m/s^2
const BRAKE = 10;
const TURN_RATE = 1.9;            // rad/s at full lock

/* ----------------------------------- state ---------------------------------- */

const state = {
  baseSpeed: 4,          // from slider (m/s)
  speed: 0,              // current speed (m/s)
  heading: Math.PI,      // facing -Z at start
  pos: new THREE.Vector2(0, 6),
  playing: true,
  follow: true,
  dust: true,
  waypoint: null,        // THREE.Vector2 | null
  jump: { active: false, y: 0, vy: 0 },
  coat: '#ffffff',
};

const keys = new Set();

/* ---------------------------------- dom refs --------------------------------- */

const $ = (id) => document.getElementById(id);
const ui = {
  container: $('scene-container'),
  loadingOverlay: $('loadingOverlay'),
  loadingText: $('loadingText'),
  errorAlert: $('errorAlert'),
  errorText: $('errorText'),
  playBtn: $('playBtn'),
  resetBtn: $('resetBtn'),
  followToggle: $('followToggle'),
  speedRange: $('speedRange'),
  speedValue: $('speedValue'),
  gaitSelect: $('gaitSelect'),
  gaitBadge: $('gaitBadge'),
  coatSelect: $('coatSelect'),
  dustToggle: $('dustToggle'),
  fpsBadge: $('fpsBadge'),
  posBadge: $('posBadge'),
};

function showError(message) {
  ui.errorText.textContent = message;
  ui.errorAlert.classList.remove('hidden');
  ui.loadingText.textContent = 'Failed to load.';
}

/* ---------------------------------- renderer --------------------------------- */

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (err) {
  showError('WebGL is not available in this browser: ' + err.message);
  throw err;
}
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
ui.container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe0ee, 55, 160);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 600);
camera.position.set(9, 4.5, 12);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 2.5;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 1.2, 6);

/* ----------------------------------- sky ------------------------------------- */

{
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x3f7fd0) },
      bottomColor: { value: new THREE.Color(0xe9f2fa) },
      offset: { value: 33 },
      exponent: { value: 0.75 },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorldPosition;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPosition = wp.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), skyMat));
}

/* ---------------------------------- lights ----------------------------------- */

const sun = new THREE.DirectionalLight(0xfff1d6, 3.2);
sun.position.set(20, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 28;
sun.shadow.camera.bottom = -28;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);
scene.add(sun.target);

scene.add(new THREE.HemisphereLight(0xbdd7f0, 0x5f7a4a, 0.7));

{
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
}

/* ------------------------------ ground textures ------------------------------ */

function makeGrassTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#567d3f';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const l = 30 + Math.random() * 45;
    g.fillStyle = `hsla(${85 + Math.random() * 30}, ${35 + Math.random() * 25}%, ${l}%, ${0.25 + Math.random() * 0.4})`;
    g.fillRect(x, y, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
  }
  // a few dry patches
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 20 + Math.random() * 45;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'hsla(48, 35%, 42%, 0.35)');
    grad.addColorStop(1, 'hsla(48, 35%, 42%, 0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

function makeDirtTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6a48';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const l = 28 + Math.random() * 35;
    g.fillStyle = `hsla(${28 + Math.random() * 14}, ${30 + Math.random() * 20}%, ${l}%, ${0.3 + Math.random() * 0.4})`;
    g.fillRect(x, y, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(120, 72),
  new THREE.MeshStandardMaterial({ map: makeGrassTexture(), roughness: 1, metalness: 0 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const dirtPatch = new THREE.Mesh(
  new THREE.CircleGeometry(9, 48),
  new THREE.MeshStandardMaterial({
    map: makeDirtTexture(),
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
);
dirtPatch.rotation.x = -Math.PI / 2;
dirtPatch.position.y = 0.02;
dirtPatch.receiveShadow = true;
scene.add(dirtPatch);

/* --------------------------------- scenery ----------------------------------- */

const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6642, roughness: 0.9 });
const leafMats = [0x3e6b2f, 0x4a7a36, 0x35602a].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 })
);

// fence: instanced posts + two tube rails
{
  const postCount = 56;
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.09, 1.35, 8), woodMat, postCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < postCount; i++) {
    const a = (i / postCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * ARENA_RADIUS, 0.675, Math.sin(a) * ARENA_RADIUS);
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    posts.setMatrixAt(i, dummy.matrix);
  }
  posts.castShadow = true;
  scene.add(posts);

  const railPoints = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    railPoints.push(new THREE.Vector3(Math.cos(a) * ARENA_RADIUS, 0, Math.sin(a) * ARENA_RADIUS));
  }
  const curve = new THREE.CatmullRomCurve3(railPoints, true);
  for (const y of [0.55, 1.1]) {
    const pts = railPoints.map((p) => new THREE.Vector3(p.x, y, p.z));
    const railCurve = new THREE.CatmullRomCurve3(pts, true);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 128, 0.045, 8), woodMat);
    rail.castShadow = true;
    scene.add(rail);
  }
  void curve;
}

// trees
function makeTree(scale) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.2, 7), woodMat);
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  tree.add(trunk);
  const leafMat = leafMats[Math.floor(Math.random() * leafMats.length)];
  const layers = 3;
  for (let i = 0; i < layers; i++) {
    const r = 1.7 - i * 0.45;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, 2.4, 8), leafMat);
    cone.position.y = 2.4 + i * 1.35;
    cone.castShadow = true;
    tree.add(cone);
  }
  tree.scale.setScalar(scale);
  return tree;
}
for (let i = 0; i < 16; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 24 + Math.random() * 22;
  const tree = makeTree(0.8 + Math.random() * 0.9);
  tree.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  tree.rotation.y = Math.random() * Math.PI * 2;
  scene.add(tree);
}

// rocks
const rockMat = new THREE.MeshStandardMaterial({ color: 0x9a9a94, roughness: 1 });
for (let i = 0; i < 10; i++) {
  const a = Math.random() * Math.PI * 2;
  const r = 21 + Math.random() * 30;
  const s = 0.3 + Math.random() * 0.8;
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), rockMat);
  rock.position.set(Math.cos(a) * r, s * 0.4, Math.sin(a) * r);
  rock.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
  rock.castShadow = true;
  scene.add(rock);
}

/* ----------------------------------- dust ------------------------------------ */

const DUST_CAP = 420;
const dust = {
  points: null,
  pos: new Float32Array(DUST_CAP * 3),
  vel: new Float32Array(DUST_CAP * 3),
  life: new Float32Array(DUST_CAP),
  maxLife: new Float32Array(DUST_CAP),
  size: new Float32Array(DUST_CAP),
  head: 0,
};

function makeSoftCircleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function initDust() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(dust.pos, 3));
  const alpha = new THREE.BufferAttribute(new Float32Array(DUST_CAP), 1);
  const size = new THREE.BufferAttribute(dust.size, 1);
  geo.setAttribute('aAlpha', alpha);
  geo.setAttribute('aSize', size);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: makeSoftCircleTexture() }, uColor: { value: new THREE.Color(0xc9a26b) } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */`
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (240.0 / max(-mv.z, 0.1));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, gl_PointCoord);
        gl_FragColor = vec4(uColor, tex.a * vAlpha);
        if (gl_FragColor.a < 0.01) discard;
      }`,
  });
  dust.points = new THREE.Points(geo, mat);
  dust.points.frustumCulled = false;
  dust.alphaAttr = alpha;
  scene.add(dust.points);
  dust.life.fill(0);
  dust.size.fill(0);
}

function spawnDust(x, y, z, count, spread = 0.35, up = 1.4) {
  for (let i = 0; i < count; i++) {
    const idx = dust.head;
    dust.head = (dust.head + 1) % DUST_CAP;
    dust.pos[idx * 3] = x + (Math.random() - 0.5) * spread * 2;
    dust.pos[idx * 3 + 1] = y + Math.random() * 0.08;
    dust.pos[idx * 3 + 2] = z + (Math.random() - 0.5) * spread * 2;
    dust.vel[idx * 3] = (Math.random() - 0.5) * 1.6;
    dust.vel[idx * 3 + 1] = up * (0.6 + Math.random() * 0.8);
    dust.vel[idx * 3 + 2] = (Math.random() - 0.5) * 1.6;
    dust.maxLife[idx] = dust.life[idx] = 0.55 + Math.random() * 0.6;
    dust.size[idx] = 0.5 + Math.random() * 0.5;
  }
}

function updateDust(dt) {
  for (let i = 0; i < DUST_CAP; i++) {
    if (dust.life[i] <= 0) continue;
    dust.life[i] -= dt;
    if (dust.life[i] <= 0) {
      dust.size[i] = 0;
      dust.alphaAttr.array[i] = 0;
      continue;
    }
    dust.pos[i * 3] += dust.vel[i * 3] * dt;
    dust.pos[i * 3 + 1] += dust.vel[i * 3 + 1] * dt;
    dust.pos[i * 3 + 2] += dust.vel[i * 3 + 2] * dt;
    dust.vel[i * 3] *= 0.92;
    dust.vel[i * 3 + 1] = Math.max(0.15, dust.vel[i * 3 + 1] * 0.94);
    dust.vel[i * 3 + 2] *= 0.92;
    if (dust.pos[i * 3 + 1] > 1.1) dust.pos[i * 3 + 1] = 1.1;
    dust.alphaAttr.array[i] = dust.life[i] / dust.maxLife[i];
    dust.size[i] += dt * 0.7;
  }
  dust.points.geometry.attributes.position.needsUpdate = true;
  dust.alphaAttr.needsUpdate = true;
  dust.points.geometry.attributes.aSize.needsUpdate = true;
}

/* ------------------------------- waypoint marker ------------------------------ */

const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.35, 0.55, 32),
  new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
);
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.04;
scene.add(marker);
let markerTimer = 0;

function showMarker(p) {
  marker.position.x = p.x;
  marker.position.z = p.y;
  marker.material.opacity = 0.9;
  markerTimer = 1.6;
}

/* ----------------------------------- horse ----------------------------------- */

let horseRig, horseInner, horseModel, mixer, action, horseMaterial;
const MODEL_YAW = 0; // verified by orientation test: model forward aligns with rig +Z

async function loadHorse() {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => {
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 0;
    ui.loadingText.textContent = `Loading horse… ${pct}%`;
  };
  manager.onError = (url) => showError(`Failed to load asset: ${url}`);

  const loader = new GLTFLoader(manager);
  const gltf = await loader.loadAsync('./models/Horse.glb');
  horseModel = gltf.scene;

  // normalize scale + ground offset
  const box1 = new THREE.Box3().setFromObject(horseModel);
  const size1 = box1.getSize(new THREE.Vector3());
  const scale = HORSE_TARGET_HEIGHT / Math.max(size1.y, 0.0001);
  horseModel.scale.setScalar(scale);
  const box2 = new THREE.Box3().setFromObject(horseModel);
  const center2 = box2.getCenter(new THREE.Vector3());
  horseModel.position.x -= center2.x;
  horseModel.position.z -= center2.z;
  horseModel.position.y -= box2.min.y;

  horseModel.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.frustumCulled = false;
      if (obj.material) {
        obj.material.roughness = 0.85;
        obj.material.envMapIntensity = 0.55;
        horseMaterial = obj.material;
      }
    }
  });

  horseInner = new THREE.Group();
  horseInner.add(horseModel);
  horseModel.rotation.y = MODEL_YAW;

  horseRig = new THREE.Group();
  horseRig.add(horseInner);
  horseRig.position.set(state.pos.x, 0, state.pos.y);
  horseRig.rotation.y = state.heading;
  scene.add(horseRig);

  mixer = new THREE.AnimationMixer(horseModel);
  action = mixer.clipAction(gltf.animations[0]);
  action.setLoop(THREE.LoopRepeat, Infinity);
  action.play();

  ui.loadingOverlay.classList.add('hidden');
}

/* --------------------------------- input ------------------------------------- */

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Space') tryJump();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function tryJump() {
  if (!horseRig) return;
  if (state.jump.active) return;
  state.jump.active = true;
  state.jump.vy = 5.6;
  state.jump.y = 0;
}

// click: distinguish from orbit drag
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
let downPos = null;
let downTime = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
  downTime = performance.now();
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downPos) return;
  const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  const dtMs = performance.now() - downTime;
  downPos = null;
  if (moved > 6 || dtMs > 400 || !horseRig) return;

  pointerNdc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);

  // horse?
  const hits = raycaster.intersectObject(horseModel, true);
  if (hits.length > 0) {
    tryJump();
    if (state.follow) controls.target.set(horseRig.position.x, 1.4, horseRig.position.z);
    return;
  }
  // ground plane y = 0
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(plane, hit)) {
    const r = Math.hypot(hit.x, hit.z);
    if (r <= CLAMP_RADIUS) {
      state.waypoint = new THREE.Vector2(hit.x, hit.z);
      showMarker(state.waypoint);
    }
  }
});

/* ------------------------------- ui wiring ----------------------------------- */

ui.playBtn.addEventListener('click', () => {
  state.playing = !state.playing;
  ui.playBtn.textContent = state.playing ? 'Pause' : 'Play';
  ui.playBtn.classList.toggle('btn-primary', state.playing);
  ui.playBtn.classList.toggle('btn-secondary', !state.playing);
});

ui.resetBtn.addEventListener('click', () => {
  state.pos.set(0, 6);
  state.heading = Math.PI;
  state.speed = 0;
  state.waypoint = null;
  state.jump = { active: false, y: 0, vy: 0 };
  state.baseSpeed = 4;
  prevPos.set(0, 6);
  ui.speedRange.value = '4';
  ui.speedValue.textContent = '4.0 m/s';
  ui.gaitSelect.value = '4';
  camera.position.set(9, 4.5, 12);
  controls.target.set(0, 1.2, 6);
});

ui.followToggle.addEventListener('change', () => {
  state.follow = ui.followToggle.checked;
  if (state.follow && horseRig) {
    controls.target.set(horseRig.position.x, 1.2, horseRig.position.z);
  }
});

ui.speedRange.addEventListener('input', () => {
  state.baseSpeed = parseFloat(ui.speedRange.value);
  ui.speedValue.textContent = `${state.baseSpeed.toFixed(1)} m/s`;
  ui.gaitSelect.value = String(gaitPresetForSpeed(state.baseSpeed));
});

ui.gaitSelect.addEventListener('change', () => {
  state.baseSpeed = parseFloat(ui.gaitSelect.value);
  ui.speedRange.value = ui.gaitSelect.value;
  ui.speedValue.textContent = `${state.baseSpeed.toFixed(1)} m/s`;
});

ui.coatSelect.addEventListener('change', () => {
  state.coat = ui.coatSelect.value;
  if (horseMaterial) horseMaterial.color.set(state.coat);
});

ui.dustToggle.addEventListener('change', () => {
  state.dust = ui.dustToggle.checked;
});

function gaitPresetForSpeed(s) {
  if (s <= 2.5) return '2';
  if (s <= 5) return '4';
  if (s <= 8) return '6.5';
  return '10';
}

function gaitName(s) {
  if (s < 0.6) return 'Idle';
  if (s < 3) return 'Walk';
  if (s < 5.5) return 'Trot';
  if (s < 8) return 'Canter';
  return 'Gallop';
}

/* ---------------------------------- resize ----------------------------------- */

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ------------------------------- main loop ----------------------------------- */

const clock = new THREE.Clock();
let fpsFrames = 0;
let fpsTime = 0;
let dustAccumulator = 0;
const prevPos = new THREE.Vector2(0, 6);

function forwardVec() {
  return new THREE.Vector2(Math.sin(state.heading), Math.cos(state.heading));
}

function updateHorse(dt) {
  // target speed
  let target = state.baseSpeed;
  if (keys.has('KeyW') || keys.has('ArrowUp')) target = state.baseSpeed + 3;
  if (keys.has('KeyS') || keys.has('ArrowDown')) target = Math.max(0, state.baseSpeed - 4);
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) target *= 1.5;
  target = Math.min(target, MAX_SPEED);

  // waypoint steering overrides manual steering
  let turnInput = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) turnInput += 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) turnInput -= 1;

  if (state.waypoint) {
    const dx = state.waypoint.x - state.pos.x;
    const dz = state.waypoint.y - state.pos.y;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.7) {
      state.waypoint = null;
    } else {
      const desired = Math.atan2(dx, dz);
      let diff = desired - state.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxTurn = TURN_RATE * 1.1 * dt;
      state.heading += Math.abs(diff) < maxTurn ? diff : Math.sign(diff) * maxTurn;
      target = Math.min(target, 6);
      turnInput = 0;
    }
  }

  state.heading += turnInput * TURN_RATE * dt * (0.45 + Math.min(state.speed / 6, 1));

  // accelerate / brake
  if (state.speed < target) state.speed = Math.min(target, state.speed + ACCEL * dt);
  else state.speed = Math.max(target, state.speed - BRAKE * dt);

  // integrate position
  const f = forwardVec();
  state.pos.x += f.x * state.speed * dt;
  state.pos.y += f.y * state.speed * dt;

  // fence constraint
  const r = Math.hypot(state.pos.x, state.pos.y);
  if (r > CLAMP_RADIUS) {
    state.pos.x *= CLAMP_RADIUS / r;
    state.pos.y *= CLAMP_RADIUS / r;
    const inward = Math.atan2(-state.pos.x, -state.pos.y);
    let diff = inward - state.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.heading += diff * Math.min(1, 4 * dt);
    if (state.speed > 5) spawnDust(state.pos.x, 0.05, state.pos.y, 3, 0.5, 1.0);
  }

  // jump physics
  if (state.jump.active) {
    state.jump.vy -= 14 * dt;
    state.jump.y += state.jump.vy * dt;
    if (state.jump.y <= 0) {
      state.jump.y = 0;
      state.jump.vy = 0;
      state.jump.active = false;
      if (state.dust) spawnDust(state.pos.x, 0.05, state.pos.y, 14, 0.9, 1.8);
    }
  }

  // apply to rig
  horseRig.position.set(state.pos.x, state.jump.y, state.pos.y);
  horseRig.rotation.y = state.heading;
  // lean into turns
  horseInner.rotation.z = -turnInput * 0.05 * Math.min(state.speed / 6, 1);
  horseInner.rotation.y = 0;
  horseInner.position.y = state.jump.y * 0.0; // jump applied on rig
  // pitch during jump
  horseInner.rotation.x = state.jump.active ? -state.jump.vy * 0.03 : 0;

  // animation speed follows movement speed
  if (state.playing) {
    const ts = state.speed < 0.05 && !state.jump.active ? 0 : THREE.MathUtils.clamp(0.35 + state.speed * 0.19, 0, 2.4);
    action.timeScale = ts;
    mixer.update(dt);
  }

  // dust while running
  if (state.dust && state.speed > 3 && !state.jump.active) {
    dustAccumulator += state.speed * 7 * dt;
    while (dustAccumulator >= 1) {
      dustAccumulator -= 1;
      const back = 0.55;
      const side = (Math.random() - 0.5) * 0.5;
      spawnDust(
        state.pos.x - f.x * back + f.y * side,
        0.05,
        state.pos.y - f.y * back - f.x * side,
        1,
        0.15,
        1.1
      );
    }
  }

  // camera follow: translate camera + target by the horse delta so the
  // chase view stays stable relative to the horse
  if (state.follow) {
    const dx = state.pos.x - prevPos.x;
    const dz = state.pos.y - prevPos.y;
    camera.position.x += dx;
    camera.position.z += dz;
    controls.target.set(state.pos.x, 1.2 + state.jump.y * 0.5, state.pos.y);
  }
  prevPos.copy(state.pos);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (horseRig) updateHorse(dt);
  updateDust(dt);

  if (markerTimer > 0) {
    markerTimer -= dt;
    marker.material.opacity = Math.max(0, Math.min(0.9, markerTimer / 1.6 * 0.9));
    marker.scale.setScalar(1 + (1.6 - markerTimer) * 0.6);
  }

  controls.update();
  renderer.render(scene, camera);

  // fps meter
  fpsFrames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    const fps = Math.round(fpsFrames / fpsTime);
    ui.fpsBadge.textContent = `${fps} FPS`;
    ui.gaitBadge.textContent = gaitName(state.speed);
    ui.posBadge.textContent = `x: ${state.pos.x.toFixed(1)} z: ${state.pos.y.toFixed(1)}`;
    fpsFrames = 0;
    fpsTime = 0;
  }
}

/* ----------------------------------- boot ------------------------------------ */

async function boot() {
  initDust();
  try {
    await loadHorse();
  } catch (err) {
    console.error(err);
    showError('Could not load the horse model: ' + err.message);
    ui.loadingOverlay.classList.add('hidden');
    return;
  }
  // snap camera target to horse on first frame
  controls.target.set(state.pos.x, 1.2, state.pos.y);
  animate();
}

// expose for debugging / automated checks
window.__app = { state, scene, camera, renderer, get horseRig() { return horseRig; } };

boot();
