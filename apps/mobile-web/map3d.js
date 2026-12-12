// Hartă 3D (Three.js) — aceeași sursă de date ca harta 2D (GET /api/map + rezultatele API).
// Se încarcă DOAR când utilizatorul apasă „3D”; dacă WebGL lipsește, rămânem pe 2D.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { badgeCanvas, pinCanvas, hasFigure, IMG, nameCanvas } from './avatar.js';

const CROWD = { low: 0x4cc38a, medium: 0xd9a441, high: 0xe5484d };
const S = 1.8; // festivalul mare: 0-100 pe hartă -> ±90 în lume
const P = (n) => new THREE.Vector3((n.x - 50) * S, 0, (n.y - 50) * S); // coordonate hartă -> lume
const WALK_SECONDS = 4.5; // cât durează animația „gașca se reunește”
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const additive = (color, opacity) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

export function createMap3D(container, { zoneColors, onNodeTap, onFriendTap = () => {} }) {
  // ---------- renderer, scenă, cameră ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x0e0d10);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'labels3d';
  container.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0e0d10, 170, 560); // pământul se pierde lin în noapte, fără margine vizibilă
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 1400);
  camera.position.set(0, 1, 1); // poziția reală se calculează în fitCamera()

  // glow (bloom) la rezoluție redusă; se oprește singur dacă telefonul nu face față
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.35, 0.72); // discret: doar luminile puternice
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // glow-ul (bloom) e oprit: făcea o ceață gri și artefacte pe ecrane înalte; luminile emisive rămân
  let useBloom = location.search.includes('bloom');
  let touched = false; // utilizatorul a mișcat camera -> nu o mai reîncadrăm automat

  const clock = new THREE.Clock();
  const now = () => clock.getElapsedTime();

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 22); // centrul vizual deasupra panoului de jos
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.42; // nu intrăm sub sol
  controls.minDistance = 30;
  controls.maxDistance = 380;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  scene.add(new THREE.HemisphereLight(0xd9d2cc, 0x141214, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-30, 60, 20);
  scene.add(sun);

  // sol + grilă discretă
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(900, 96),
    new THREE.MeshStandardMaterial({ color: 0x15201a, roughness: 1 }), // iarbă noaptea
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new THREE.GridHelper(720, 120, 0x1c2a22, 0x18241d);
  grid.position.y = 0.02;
  scene.add(grid);

  // ---------- atmosferă (construită o singură dată) ----------
  const ambient = []; // animații permanente
  {
    // cer înstelat
    const n = 500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
      pos.set([Math.cos(th) * Math.sin(ph) * 180, Math.cos(ph) * 120 + 10, Math.sin(th) * Math.sin(ph) * 180], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9, transparent: true, opacity: 0.8, fog: false }));
    scene.add(stars);
    ambient.push((t) => (stars.rotation.y = t * 0.01));

    // gard cu beculețe colorate pe tot perimetrul
    const bulbs = 180, R = 112;
    const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial(), bulbs);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    const palette = [0xffd9a0, 0xffc477, 0xfff1d6]; // beculețe calde, nu curcubeu
    for (let i = 0; i < bulbs; i++) {
      const a = (i / bulbs) * Math.PI * 2;
      m4.makeTranslation(Math.cos(a) * R, 2.6 + Math.sin(i * 1.7) * 0.25, Math.sin(a) * R);
      bulbMesh.setMatrixAt(i, m4);
      bulbMesh.setColorAt(i, col.setHex(palette[i % palette.length]));
    }
    scene.add(bulbMesh);
    const fence = new THREE.Mesh(new THREE.TorusGeometry(R, 0.12, 4, 120), new THREE.MeshBasicMaterial({ color: 0x3a3646 }));
    fence.rotation.x = Math.PI / 2;
    fence.position.y = 2.6;
    scene.add(fence);
    ambient.push((t) => {
      // val de lumină care aleargă pe gard
      for (let i = 0; i < bulbs; i++) {
        const k = 0.55 + 0.45 * Math.max(0, Math.sin(i * 0.2 - t * 2));
        bulbMesh.setColorAt(i, col.setHex(palette[i % palette.length]).multiplyScalar(k));
      }
      bulbMesh.instanceColor.needsUpdate = true;
    });

    // copaci low-poly în afara festivalului
    const trees = 140;
    const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 6, 6), new THREE.MeshStandardMaterial({ color: 0x1f4d3a, roughness: 1 }), trees);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 2, 5), new THREE.MeshStandardMaterial({ color: 0x3b2a20 }), trees);
    for (let i = 0; i < trees; i++) {
      const a = Math.random() * Math.PI * 2, r = 118 + Math.random() * 14, sc = 0.7 + Math.random() * 0.7;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      crown.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 4.5 * sc, z), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc)));
      trunk.setMatrixAt(i, m4.compose(new THREE.Vector3(x, 1 * sc, z), new THREE.Quaternion(), new THREE.Vector3(sc, sc, sc)));
    }
    scene.add(crown, trunk);
  }

  // ---------- SHOW: artificii, drone, ring de dans ----------
  const fireworkQueue = []; // 🔊 Vibe Radar: artificii la cerere, deasupra unui „🔥 Moment”
  const stageZ = -43; // scena principală (y=26 pe hartă)
  {
    // artificii: 4 explozii refolosite, una nouă la ~1.6 s
    const BURSTS = 4, PER = 150;
    const bursts = [];
    for (let b = 0; b < BURSTS; b++) {
      const pos = new Float32Array(PER * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({
        size: 1.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      pts.visible = false;
      scene.add(pts);
      const dirs = Array.from({ length: PER }, () => new THREE.Vector3().randomDirection().multiplyScalar(0.7 + Math.random() * 0.3));
      bursts.push({ pts, pos, geo, dirs, t0: -99, speed: 10 });
    }
    const fwColors = [0xffd9a0, 0xffffff, 0xff9ec9, 0xffc477];
    let next = 0, nextT = 1.5;
    ambient.push((t) => {
      if (fireworkQueue.length) {
        const q = fireworkQueue.shift();
        const b = bursts[next++ % BURSTS];
        b.t0 = t;
        b.speed = 8 + Math.random() * 5;
        b.pts.position.set(q.x + (Math.random() - 0.5) * 8, 18 + Math.random() * 10, q.z + (Math.random() - 0.5) * 8);
        b.pts.material.color.setHex([0xee5a9f, 0xffd34d, 0x36e0ff, 0xffffff][Math.floor(Math.random() * 4)]);
      } else if (t > nextT) {
        const b = bursts[next++ % BURSTS];
        b.t0 = t;
        b.speed = 9 + Math.random() * 6;
        b.pts.position.set((Math.random() - 0.5) * 120, 30 + Math.random() * 16, stageZ - 20 - Math.random() * 30);
        b.pts.material.color.setHex(fwColors[Math.floor(Math.random() * fwColors.length)]);
        nextT = t + 2.6 + Math.random() * 2.4;
      }
      for (const b of bursts) {
        const dt = t - b.t0;
        b.pts.visible = dt >= 0 && dt < 2.2;
        if (!b.pts.visible) continue;
        const r = b.speed * (1 - Math.exp(-dt * 2.2));
        for (let i = 0; i < PER; i++) {
          const d = b.dirs[i];
          b.pos[i * 3] = d.x * r;
          b.pos[i * 3 + 1] = d.y * r - 2.5 * dt * dt;
          b.pos[i * 3 + 2] = d.z * r;
        }
        b.geo.attributes.position.needsUpdate = true;
        b.pts.material.opacity = Math.max(0, 1 - dt / 2.2);
      }
    });

    // show de drone: 420 de lumini care se transformă în inimă -> stea -> „PINK PANIC” -> cerc
    const N = 420;
    const sample = (fn) => Array.from({ length: N }, (_, i) => fn(i / N));
    const heart = sample((u) => {
      const a = u * Math.PI * 2;
      return [16 * Math.sin(a) ** 3 * 0.75, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 0.75];
    });
    const star = sample((u) => {
      const k = u * 10, i = Math.floor(k), f = k - i;
      const pt = (j) => { const a = (j / 10) * Math.PI * 2 + Math.PI / 2, r = j % 2 ? 6 : 14; return [Math.cos(a) * r, Math.sin(a) * r]; };
      const [x1, y1] = pt(i), [x2, y2] = pt(i + 1);
      return [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f];
    });
    const ring = sample((u) => [Math.cos(u * Math.PI * 2) * 13, Math.sin(u * Math.PI * 2) * 13]);
    const text = (() => {
      // „desenăm” textul pe un canvas mic și luăm pixelii
      const c = document.createElement('canvas');
      const W = 120, H = 56;
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.font = '900 25px system-ui, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('PINK', W / 2, 14);
      g.fillText('PANIC', W / 2, 41);
      const d = g.getImageData(0, 0, W, H).data, px = [];
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 128) px.push([(x - W / 2) * 0.5, (H / 2 - y) * 0.5]);
      return Array.from({ length: N }, (_, i) => px[Math.floor((i / N) * px.length)] ?? [0, 0]);
    })();
    const shapes = [
      { pts: text, color: 0xff8fc8 },
      { pts: heart, color: 0xff8fc8 },
      { pts: star, color: 0xffe0a8 },
      { pts: ring, color: 0xffffff },
    ];
    const drones = new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 6, 4), new THREE.MeshBasicMaterial({ fog: false }), N);
    drones.position.set(0, 20, stageZ - 26);
    drones.scale.setScalar(1.0);
    drones.rotation.x = -0.35; // ușor înclinat spre public
    scene.add(drones);
    const dm = new THREE.Matrix4(), dc = new THREE.Color(), dc2 = new THREE.Color();
    for (let i = 0; i < N; i++) drones.setColorAt(i, dc.setHex(0xffffff));
    const HOLD = 4.5, MORPH = 1.8;
    ambient.push((t) => {
      const cycle = HOLD + MORPH, k = Math.floor(t / cycle), f = t - k * cycle;
      const A = shapes[k % shapes.length], B = shapes[(k + 1) % shapes.length];
      const p = f < HOLD ? 0 : ease((f - HOLD) / MORPH);
      dc.setHex(A.color).lerp(dc2.setHex(B.color), p);
      for (let i = 0; i < N; i++) {
        const [ax, ay] = A.pts[i], [bx, by] = B.pts[i];
        const tw = Math.sin(t * 3 + i) * 0.15; // plutire
        dm.makeTranslation(ax + (bx - ax) * p, ay + (by - ay) * p + tw, Math.sin(p * Math.PI) * Math.sin(i) * 4);
        drones.setMatrixAt(i, dm);
        drones.setColorAt(i, dc);
      }
      drones.instanceMatrix.needsUpdate = true;
      drones.instanceColor.needsUpdate = true;
    });

    // ring de dans luminat în fața scenei principale
    const cols = 8, rows = 4, tiles = cols * rows;
    const floor = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.1, 2.1), new THREE.MeshBasicMaterial(), tiles);
    const tc = new THREE.Color();
    const tilePal = [0xee5a9f, 0x8a7f78, 0xee5a9f, 0x8a7f78];
    for (let i = 0; i < tiles; i++) {
      const cx = (i % cols) - (cols - 1) / 2, cz = Math.floor(i / cols);
      dm.makeTranslation(cx * 2.3, 0.06, stageZ + 7 + cz * 2.3);
      floor.setMatrixAt(i, dm);
      floor.setColorAt(i, tc.setHex(tilePal[i % 4]));
    }
    scene.add(floor);
    ambient.push((t) => {
      const beat = Math.floor(t * 2.2);
      for (let i = 0; i < tiles; i++) {
        const on = (i + beat) % 3 === 0 || ((i * 7 + beat) % 5 === 0);
        floor.setColorAt(i, tc.setHex(tilePal[(i + beat) % 4]).multiplyScalar(on ? 0.7 : 0.07));
      }
      floor.instanceColor.needsUpdate = true;
    });
  }

  // grupuri care se reconstruiesc
  const staticGroup = new THREE.Group(); // clădiri + alei
  const dynGroup = new THREE.Group(); // rute, membri, far
  scene.add(staticGroup, dynGroup);

  const pickables = [];
  const friendPicks = []; // pin-urile cu prieteni (au prioritate la atingere)
  const animated = []; // funcții (t) => void

  // ---------- clădiri (low-poly, generate din cod, fără modele externe) ----------
  const mat = (color, emissive = 0x000000, ei = 0) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.6, metalness: 0.1 });

  const GREY = new THREE.Color(0x8f8a88);
  function building(node, type, rawColor) {
    const g = new THREE.Group();
    const c = new THREE.Color(rawColor).lerp(GREY, 0.45); // culori mai sobre
    const color = c.getHex();
    switch (type) {
      case 'stage': {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 1.4, 8), mat(0x2a2729));
        deck.position.y = 0.7;
        const back = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 0.8), mat(0x15102a));
        back.position.set(0, 4.8, -3.6);
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), mat(0xee5a9f, 0xee5a9f, 0.5));
        screen.position.set(0, 5, -3.15);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(15, 0.6, 9), mat(0x34302f));
        roof.position.y = 9.2;
        g.add(deck, back, screen, roof);
        for (const x of [-7, 7]) for (const z of [-4, 4]) {
          const truss = new THREE.Mesh(new THREE.BoxGeometry(0.5, 9, 0.5), mat(0x8c84b0));
          truss.position.set(x, 4.6, z);
          g.add(truss);
        }
        // lumini de scenă care se mișcă
        const beams = [];
        for (const x of [-4, 0, 4]) {
          const beam = new THREE.Mesh(
            new THREE.ConeGeometry(1.6, 12, 12, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }),
          );
          beam.position.set(x, 8.8, 0);
          beam.geometry.translate(0, -6, 0);
          g.add(beam);
          beams.push(beam);
        }
        animated.push((t) => beams.forEach((b, i) => (b.rotation.z = Math.sin(t * 1.3 + i * 2) * 0.5)));
        // lasere care mătură cerul
        const lasers = [];
        const nLasers = node.id === 'stage-main' ? 2 : 0; // lasere doar pe scena principală
        for (let i = 0; i < nLasers; i++) {
          const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 80, 4, 1, true), additive(0xff8fc8, 0.28));
          laser.geometry.translate(0, 35, 0);
          laser.position.set(-3 + i * 6, 9.6, -3);
          g.add(laser);
          lasers.push(laser);
        }
        animated.push((t) =>
          lasers.forEach((l, i) => {
            l.rotation.z = Math.sin(t * 0.9 + i * 1.4) * 0.9;
            l.rotation.x = 0.35 + Math.cos(t * 0.7 + i) * 0.3;
          }),
        );
        screen.material.emissiveIntensity = 1;
        animated.push((t) => (screen.material.emissiveIntensity = 0.45 + Math.sin(t * 4) * 0.15));
        g.userData.faceCenter = true; // scena se uită spre public (centrul hărții)
        if (node.id === 'lake-stage') {
          const pontoon = new THREE.Mesh(new THREE.BoxGeometry(17, 0.6, 11), mat(0x6b5a48));
          pontoon.position.y = -0.1;
          g.add(pontoon);
        }
        break;
      }
      case 'food':
      case 'bar':
      case 'merch': {
        const n = type === 'food' ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const tent = new THREE.Mesh(new THREE.ConeGeometry(2.4, 3.2, 4), mat(color));
          tent.position.set((i - (n - 1) / 2) * 4.6, 3.4, 0);
          tent.rotation.y = Math.PI / 4;
          const base = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.8, 3.3), mat(0xf4f0ff));
          base.position.set(tent.position.x, 0.9, 0);
          g.add(base, tent);
        }
        break;
      }
      case 'entrance': {
        for (const x of [-5, 5]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8, 1.4), mat(0x34302f));
          pillar.position.set(x, 4, 0);
          g.add(pillar);
        }
        const sign = new THREE.Mesh(new THREE.BoxGeometry(12, 1.8, 1), mat(color, color, 0.3));
        sign.position.y = 8.6;
        g.add(sign);
        break;
      }
      case 'medical': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), mat(0xf4f0ff));
        box.position.y = 1.5;
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 0.2), mat(0xe04848, 0xe04848, 0.4));
        const cross2 = cross1.clone();
        cross2.rotation.z = Math.PI / 2;
        for (const c of [cross1, cross2]) c.position.set(0, 1.8, 2.05);
        g.add(box, cross1, cross2);
        break;
      }
      case 'info': {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 7, 8), mat(0x34302f));
        tower.position.y = 3.5;
        const top = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), mat(color, color, 0.35));
        top.position.y = 7.8;
        g.add(tower, top);
        break;
      }
      case 'chill': {
        for (const [x, z] of [[-2.5, 0], [2.5, 1], [0, -2.5]]) {
          const dome = new THREE.Mesh(new THREE.SphereGeometry(2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(color));
          dome.position.set(x, 0, z);
          g.add(dome);
        }
        break;
      }
      case 'beach': {
        // plajă: nisip, umbrele, șezlonguri
        const sand = new THREE.Mesh(new THREE.CircleGeometry(6, 24), mat(0xb9a57a));
        sand.rotation.x = -Math.PI / 2;
        sand.position.y = 0.05;
        g.add(sand);
        const ucols = [0xff9ec9, 0xfff1d6, 0x9fc6e8];
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3, r = 2 + (i % 2) * 2;
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 4), mat(0xd8d2c4));
          pole.position.set(Math.cos(a) * r, 1.2, Math.sin(a) * r);
          const top = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.6, 8), mat(ucols[i % 3]));
          top.position.set(pole.position.x, 2.5, pole.position.z);
          g.add(pole, top);
        }
        break;
      }
      case 'tent': {
        // cort mare de techno, cu lumină care pulsează înăuntru
        const tent = new THREE.Mesh(new THREE.ConeGeometry(10, 9, 6), mat(0x2b2838));
        tent.position.y = 4.5;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(9.4, 8.4, 6, 1, true), additive(0xffd9a0, 0.12));
        inner.position.y = 4.5;
        const door = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.6), mat(0xffd9a0, 0xffd9a0, 0.6));
        door.position.set(0, 1.8, 8.3);
        g.add(tent, inner, door);
        animated.push((t) => {
          const k = Math.max(0, Math.sin(t * 8.4)); // 128 bpm
          inner.material.opacity = 0.05 + k * 0.12;
          door.material.emissiveIntensity = 0.3 + k * 0.5;
        });
        g.userData.faceCenter = true;
        break;
      }
      case 'camping': {
        const cols = [0x6f7f6a, 0x7a6f60, 0x5f6f80, 0x80705a, 0x6a6a78];
        for (let i = 0; i < 16; i++) {
          const t = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.8, 4), mat(cols[i % cols.length]));
          t.position.set(((i % 4) - 1.5) * 3.6 + (Math.floor(i / 4) % 2) * 1.2, 0.9, (Math.floor(i / 4) - 1.5) * 3.6);
          t.rotation.y = Math.PI / 4 + (i % 3) * 0.2;
          g.add(t);
        }
        const fire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 6), mat(0xffa040, 0xff8a30, 1));
        fire.position.y = 0.7;
        g.add(fire);
        animated.push((t) => fire.scale.setScalar(0.85 + Math.abs(Math.sin(t * 7)) * 0.3));
        break;
      }
      case 'parking': {
        const cols = [0x8a8d96, 0x5a5f6b, 0x9b9488, 0x3e4250, 0x7c6f6a];
        for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
          const car = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1, 3), mat(cols[(r * 6 + i) % cols.length]));
          car.position.set((i - 2.5) * 2.4, 0.5, (r - 1) * 4.6);
          g.add(car);
        }
        break;
      }
      case 'transport': {
        const bus = new THREE.Mesh(new THREE.BoxGeometry(8, 2.6, 2.6), mat(0xc9a64a));
        bus.position.set(0, 1.6, 2);
        const shelter = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 2), mat(0x6c6878));
        shelter.position.set(0, 3, -2);
        g.add(bus, shelter);
        break;
      }
      case 'ticket': {
        for (const x of [-3, 0, 3]) {
          const booth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 2), mat(0xd8d2c4));
          booth.position.set(x, 1.4, 0);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.3, 2.6), mat(color));
          roof.position.set(x, 2.95, 0);
          g.add(booth, roof);
        }
        break;
      }
      case 'art': {
        const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(2, 0.55, 80, 10), new THREE.MeshStandardMaterial({ color: 0xd0c8e8, metalness: 0.9, roughness: 0.25, emissive: 0x8a7f78, emissiveIntensity: 0.15 }));
        knot.position.y = 4;
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 1, 16), mat(0x4a4656));
        plinth.position.y = 0.5;
        g.add(knot, plinth);
        animated.push((t) => (knot.rotation.y = t * 0.5));
        break;
      }
      case 'ride': {
        // roata panoramică care se învârte
        const wheel = new THREE.Group();
        wheel.add(new THREE.Mesh(new THREE.TorusGeometry(7, 0.25, 6, 48), mat(0xd8d2c4)));
        const cabins = [];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.15, 7, 0.15), mat(0xa09aae));
          spoke.position.set(Math.cos(a) * 3.5, Math.sin(a) * 3.5, 0);
          spoke.rotation.z = a - Math.PI / 2;
          const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), mat(i % 2 ? 0xffd9a0 : 0xff9ec9, i % 2 ? 0xffd9a0 : 0xff9ec9, 0.35));
          cab.position.set(Math.cos(a) * 7, Math.sin(a) * 7, 0);
          wheel.add(spoke, cab);
          cabins.push(cab);
        }
        wheel.position.y = 9;
        for (const x of [-2.5, 2.5]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 9.5, 0.4), mat(0xa09aae));
          leg.position.set(x * 0.6, 4.6, 0);
          leg.rotation.z = x > 0 ? 0.25 : -0.25;
          g.add(leg);
        }
        g.add(wheel);
        animated.push((t) => {
          wheel.rotation.z = t * 0.18;
          cabins.forEach((cb) => (cb.rotation.z = -wheel.rotation.z)); // cabinele stau drepte
        });
        g.userData.faceCenter = true;
        break;
      }
      case 'vip': {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(9, 1, 6), mat(0x3a3646));
        deck.position.y = 0.5;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.4, 6.6), mat(0xc9a64a, 0xc9a64a, 0.15));
        roof.position.y = 4.4;
        g.add(deck, roof);
        for (const x of [-4.4, 4.4]) for (const z of [-2.9, 2.9]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3.6, 6), mat(0xd8d2c4));
          post.position.set(x, 2.6, z);
          g.add(post);
        }
        break;
      }
      case 'water': {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 3, 16), mat(0x4f86b8));
        tank.position.y = 1.5;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x4f86b8));
        cap.position.y = 3;
        g.add(tank, cap);
        break;
      }
      case 'charging': {
        const pole = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.4, 0.8), mat(0x3a3646));
        pole.position.y = 1.7;
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.1), mat(0x4cc38a, 0x4cc38a, 0.8));
        led.position.set(0, 2.6, 0.45);
        g.add(pole, led);
        animated.push((t) => (led.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 2)) * 0.6));
        break;
      }
      case 'lockers': {
        for (let i = 0; i < 5; i++) {
          const lk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 1), mat(i % 2 ? 0x6c6878 : 0x5a5666));
          lk.position.set((i - 2) * 1.2, 1.3, 0);
          g.add(lk);
        }
        break;
      }
      default: {
        // wc + altele
        const box = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 2.4), mat(c.getHex()));
        box.position.y = 1.3;
        g.add(box);
      }
    }
    g.scale.setScalar(1.25);
    g.position.copy(P(node));
    if (g.userData.faceCenter) g.rotation.y = Math.atan2(-g.position.x, -g.position.z);
    return g;
  }

  // ---------- omuleți low-poly din avatar (hairId / outfitId / culori) ----------
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
  function buildPerson(av, faded) {
    const g = new THREE.Group();
    const m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, transparent: faded, opacity: faded ? 0.45 : 1 });
    const fig = hasFigure(av); // are avatar din Avatar Mode -> omuleț cu CAPUL avatarului și culorile lui
    const outfit = m(fig && av.bodyColor ? av.bodyColor : av.accentColor), hairM = m(av.secondaryColor);
    const skin = m(fig && av.skinHex ? av.skinHex : SKIN[(av.nickname?.charCodeAt(0) ?? 0) % SKIN.length]);
    const pants = m(0x2a2729);
    const limbs = [];
    // picioare (pivot la șold)
    for (const x of [-0.45, 0.45]) {
      const leg = new THREE.Group();
      const geo = new THREE.BoxGeometry(0.5, 1.8, 0.5);
      geo.translate(0, -0.9, 0);
      leg.add(new THREE.Mesh(geo, av.outfitId === 'dress' ? skin : pants));
      leg.position.set(x, 1.9, 0);
      g.add(leg);
      limbs.push(leg);
    }
    // corp
    const body = av.outfitId === 'dress'
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.4, 2.4, 8), outfit)
      : new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.9), outfit);
    body.position.y = av.outfitId === 'dress' ? 2.7 : 2.95;
    g.add(body);
    if (av.outfitId === 'hoodie') {
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.22, 6, 12), outfit);
      hood.rotation.x = Math.PI / 2;
      hood.position.y = 4.05;
      g.add(hood);
    }
    // brațe
    for (const x of [-0.98, 0.98]) {
      const arm = new THREE.Group();
      const geo = new THREE.BoxGeometry(0.4, 1.7, 0.4);
      geo.translate(0, -0.85, 0);
      arm.add(new THREE.Mesh(geo, av.outfitId === 'tee' || av.outfitId === 'dress' ? skin : outfit));
      arm.position.set(x, 3.9, 0);
      g.add(arm);
      limbs.push(arm);
    }
    if (fig) {
      // capul = fața avatarului (PNG transparent), mereu întoarsă spre cameră
      const tex = new THREE.Texture(IMG.get(av.portraitUrl));
      tex.needsUpdate = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      const face = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: faded ? 0.5 : 1, depthWrite: false }));
      face.scale.setScalar(2.6);
      face.center.set(0.5, 0.12);
      face.position.y = 3.75;
      face.renderOrder = 6;
      g.add(face);
      g.scale.setScalar(1.25);
      g.userData.limbs = limbs;
      return g;
    }
    // cap
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), skin);
    head.position.y = 4.75;
    g.add(head);
    // păr după hairId
    const hairParts = {
      short: () => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); h.position.y = 4.85; return [h]; },
      long: () => {
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); top.position.y = 4.85;
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, 0.4), hairM); back.position.set(0, 4.1, -0.5);
        return [top, back];
      },
      mohawk: () => { const h = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.8, 1.4), hairM); h.position.y = 5.55; return [h]; },
      bun: () => {
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); top.position.y = 4.85;
        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), hairM); bun.position.set(0, 5.6, -0.3);
        return [top, bun];
      },
      cap: () => {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); cap.position.y = 4.9;
        const visor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.8), hairM); visor.position.set(0, 4.95, 0.75);
        return [cap, visor];
      },
    };
    (hairParts[av.hairId] ?? hairParts.short)().forEach((h) => g.add(h));
    g.scale.setScalar(0.85);
    g.userData.limbs = limbs;
    return g;
  }

  let heatTex = null;
  function heatTexture() {
    if (heatTex) return heatTex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.4, 'rgba(255,255,255,.45)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    heatTex = new THREE.CanvasTexture(c);
    return heatTex;
  }

  const badgeCache = new Map();
  function badgeTexture(av, highlight) {
    const key = [av.emoji, av.accentColor, av.portraitUrl, highlight].join('|');
    if (!badgeCache.has(key)) {
      const tex = new THREE.CanvasTexture(badgeCanvas(av, 128, highlight));
      tex.colorSpace = THREE.SRGBColorSpace;
      badgeCache.set(key, tex);
    }
    return badgeCache.get(key);
  }

  function label(text, cls = 'label3d') {
    const div = document.createElement('div');
    div.className = cls;
    div.textContent = text;
    return new CSS2DObject(div);
  }

  function clear(group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) [].concat(o.material).forEach((m) => m.dispose());
        if (o.isCSS2DObject) o.element.remove();
        if (o.isSprite && o.userData.memberIds) o.material.map?.dispose(); // pin-urile își au textura lor
      });
    }
  }

  // ---------- partea statică: alei + clădiri + aglomerație ----------
  function buildStatic(map, showCrowd) {
    clear(staticGroup);
    pickables.length = 0;
    animated.length = 0;
    const byId = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
    const zoneOf = (id) => map.zones.find((z) => z.nodeId === id);

    // lacul (decor): apă închisă la culoare care reflectă luminile + sclipiri
    for (const ar of map.areas ?? []) {
      const c = P({ x: ar.cx, y: ar.cy });
      const water = new THREE.Mesh(
        new THREE.CircleGeometry(1, 48),
        new THREE.MeshStandardMaterial({ color: 0x0f2a44, metalness: 0.7, roughness: 0.18, emissive: 0x0a1a2e, emissiveIntensity: 0.6 }),
      );
      water.rotation.x = -Math.PI / 2;
      water.scale.set(ar.rx * S, ar.ry * S, 1);
      water.position.copy(c).setY(0.06);
      const shore = new THREE.Mesh(new THREE.RingGeometry(1, 1.06, 48), mat(0x8a7a5a));
      shore.rotation.x = -Math.PI / 2;
      shore.scale.copy(water.scale);
      shore.position.copy(c).setY(0.07);
      staticGroup.add(water, shore);
      // sclipiri pe apă (reflexia luminilor de festival)
      const n = 80, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.92;
        pos.set([Math.cos(a) * r * ar.rx * S, 0.15, Math.sin(a) * r * ar.ry * S], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const sparkle = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe0b8, size: 0.5, transparent: true, opacity: 0.5 }));
      sparkle.position.copy(c);
      staticGroup.add(sparkle);
      animated.push((t) => (sparkle.material.opacity = 0.3 + Math.sin(t * 2.3) * 0.2));
      const l = label(ar.label, 'label3d minor');
      l.position.copy(c).setY(2);
      staticGroup.add(l);
    }

    for (const e of map.edges) {
      const a = P(byId[e.from]), b = P(byId[e.to]);
      const len = a.distanceTo(b);
      const color = e.closed ? 0xff3b3b : showCrowd ? CROWD[e.crowdLevel] : 0x5a5552;
      const w = showCrowd && !e.closed ? { low: 1.6, medium: 2.2, high: 2.8 }[e.crowdLevel] : 1.6;
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.25, len),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: e.closed ? 0.5 : showCrowd ? 0.12 : 0, roughness: 0.95 }),
      );
      path.position.copy(a.clone().add(b).multiplyScalar(0.5)).setY(0.14);
      path.lookAt(b.clone().setY(0.14));
      staticGroup.add(path);
      if (e.closed) {
        // bariere pe aleile închise
        const barrier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 0.4), mat(0xff3b3b, 0xff3b3b, 0.7));
        barrier.position.copy(path.position).setY(0.9);
        barrier.lookAt(b.clone().setY(0.9));
        barrier.rotateY(Math.PI / 2);
        staticGroup.add(barrier);
        animated.push((t) => (barrier.material.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 5)) * 0.8));
      }
    }

    // pete discrete de căldură (aglomerație) pe sol, mereu vizibile
    // (cu date live de la telefoane, căldura e desenată dinamic de setLive)
    for (const n of map.crowdSource === 'live' ? [] : map.nodes) {
      if (n.kind !== 'location' || !n.crowdLevel || n.crowdLevel === 'low') continue;
      const big = n.crowdLevel === 'high';
      const heat = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: heatTexture(), color: big ? 0xff6a3d : 0xffa040, transparent: true, opacity: big ? 0.55 : 0.3, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      heat.rotation.x = -Math.PI / 2;
      heat.scale.setScalar(big ? 30 : 20);
      heat.position.copy(P(n)).setY(0.09);
      staticGroup.add(heat);
      animated.push((t) => (heat.material.opacity = (big ? 0.45 : 0.25) + Math.sin(t * 1.5 + n.x) * 0.08));
    }

    for (const n of map.nodes) {
      if (n.kind === 'junction') {
        const j = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 12), mat(0x5a5552));
        j.position.copy(P(n)).setY(0.2);
        staticGroup.add(j);
      } else {
        const z = zoneOf(n.id);
        const color = zoneColors[z?.type] ?? '#cccccc';
        const b = building(n, z?.type, color);
        staticGroup.add(b);
        const major = ['stage', 'tent', 'entrance', 'info', 'medical', 'food', 'ride', 'camping', 'parking', 'beach'].includes(z?.type);
        const l = label(n.label, major ? 'label3d' : 'label3d minor'); // zonele mici: etichete discrete
        l.userData.nodeId = n.id;
        l.position.copy(P(n)).setY(z?.type === 'stage' || z?.type === 'ride' ? 15 : major ? 11 : 6);
        staticGroup.add(l);

        if (showCrowd && n.crowdLevel !== 'low') {
          const high = n.crowdLevel === 'high';
          const halo = new THREE.Mesh(
            new THREE.CylinderGeometry(high ? 10 : 7, high ? 10 : 7, high ? 5 : 3, 32, 1, true),
            new THREE.MeshBasicMaterial({ color: CROWD[n.crowdLevel], transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
          );
          halo.position.copy(P(n)).setY(high ? 2.5 : 1.5);
          staticGroup.add(halo);
          animated.push((t) => (halo.material.opacity = 0.15 + (Math.sin(t * 3) + 1) * 0.08));
          // „mulțimea”: puncte mici în jurul locului (doar fără date live; altfel sunt bulinele reale)
          const count = map.crowdSource === 'live' ? 0 : high ? 60 : 25;
          const pos = new Float32Array(count * 3);
          for (let i = 0; i < count; i++) {
            const r = Math.sqrt(Math.random()) * (high ? 9 : 6), a = Math.random() * Math.PI * 2;
            pos.set([Math.cos(a) * r, 0.6, Math.sin(a) * r], i * 3);
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          const dots = new THREE.Points(geo, new THREE.PointsMaterial({ color: CROWD[n.crowdLevel], size: 0.9 }));
          dots.position.copy(P(n));
          staticGroup.add(dots);
          animated.push((t) => (dots.position.y = Math.abs(Math.sin(t * 6 + n.x)) * 0.3)); // „sar” la concert
        }
      }
      // zonă invizibilă de atingere
      const hit = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 6, 8), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.copy(P(n)).setY(3);
      hit.userData.nodeId = n.id;
      staticGroup.add(hit);
      pickables.push(hit);
    }
  }

  // ---------- partea dinamică: rute, prieteni, punct de întâlnire ----------
  function buildDynamic(state) {
    clear(dynGroup);
    const byId = Object.fromEntries(state.map.nodes.map((n) => [n.id, n]));
    const routes = state.result?.routes ?? [];

    routes.forEach((r, ri) => {
      if (!r.found || r.nodes.length < 2) return;
      const color = new THREE.Color(state.members.find((m) => m.id === r.memberId)?.color ?? '#ffffff');
      const off = (ri - (routes.length - 1) / 2) * Math.min(0.35, 3 / routes.length); // rute paralele
      const pts = r.nodes.map((id) => P(byId[id]).add(new THREE.Vector3(off, 1.1 + (ri % 5) * 0.1, off)));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, pts.length * 10, r.memberId === 'me' ? 0.55 : 0.28, 5),
        r.memberId === 'me'
          ? new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5 })
          : new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.1, transparent: true, opacity: 0.6 }),
      );
      dynGroup.add(tube);
      // „puls” care curge pe traseu spre punctul de întâlnire
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(r.memberId === 'me' ? 0.75 : 0.4, 8, 6), new THREE.MeshBasicMaterial({ color: r.memberId === 'me' ? 0xffffff : color }));
      dynGroup.add(pulse);
      animated.push((t) => pulse.position.copy(curve.getPointAt(((t * 0.25 + ri * 0.17) % 1))));
    });

    const mp = state.result?.meetingPoint;
    if (mp) {
      const p = P(byId[mp.nodeId]);
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 2.4, 40, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xee5a9f, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
      );
      beacon.position.copy(p).setY(20);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.35, 8, 32), new THREE.MeshBasicMaterial({ color: 0xee5a9f }));
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(p).setY(0.6);
      const star = label('★ ' + mp.label, 'label3d meet3d');
      star.position.copy(p).setY(16);
      dynGroup.add(beacon, ring, star);
      animated.push((t) => {
        const s = 1 + ((t * 0.8) % 1) * 0.8;
        ring.scale.set(s, s, s);
        ring.material.opacity = 1;
        beacon.material.opacity = 0.14 + Math.sin(t * 3) * 0.05;
      });
    }

    // ---------- membri ----------
    // T4: sharing_off / offline nu apar. Cei cu rută „merg” animat spre punctul de întâlnire.
    const curves = {};
    if (mp) routes.forEach((r) => {
      if (!r.found) return;
      const pts = r.nodes.map((id) => P(byId[id]));
      if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(0.01, 0, 0)));
      curves[r.memberId] = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
    });
    const walkStart = meetKey.start;
    const perNode = {};
    const arrived = Object.keys(curves);
    for (const m of state.members.filter((x) => x.status === 'sharing_on' || x.status === 'stale')) {
      const k = (perNode[m.nodeId] = (perNode[m.nodeId] ?? -1) + 1);
      const ang = 0.6 + k * 0.9, rad = 4.5 + Math.floor(k / 7) * 2.6; // inel în jurul locului
      // 📍 cu GPS: stă exact unde e (și se mișcă pe hartă); fără GPS: în cerc lângă loc
      const home = m.live ? P(m.live) : P(byId[m.nodeId]).add(new THREE.Vector3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad));
      const curve = curves[m.id];
      const slot = arrived.indexOf(m.id);
      const person = buildPerson(m.avatar, m.status === 'stale');
      const big = m.id === 'me' || m.id === state.selected;
      // cu avatar din Avatar Mode: avatarul stă în picioare ÎN LOCUL omulețului (nu deasupra capului)
      const fig = hasFigure(m.avatar);
      let badgeTex;
      if (fig) { badgeTex = new THREE.CanvasTexture(nameCanvas(m.id === 'me' ? 'Eu' : m.name, 0, m.id === state.selected)); badgeTex.colorSpace = THREE.SRGBColorSpace; }
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({
        map: fig ? badgeTex : badgeTexture(m.avatar, big), depthTest: false, transparent: true,
        opacity: m.status === 'stale' ? 0.45 : 1,
      }));
      badge.renderOrder = 10;
      if (fig) badge.scale.set(4, 1, 1); // doar numele, deasupra omulețului-avatar
      else badge.scale.setScalar(big ? 4.2 : 3.2);
      const tag = label(m.name, 'label3d member3d');
      tag.element.style.borderColor = m.color;
      dynGroup.add(person, badge, tag);
      const phase = Math.random() * 6;
      const tmp = new THREE.Vector3(), prev = new THREE.Vector3();
      animated.push((t) => {
        prev.copy(tmp);
        let walking = false;
        if (curve) {
          // merge pe traseu, apoi se așază în cerc în jurul punctului de întâlnire
          const p = ease(Math.min(1, Math.max(0, (t - walkStart) / WALK_SECONDS)));
          walking = p > 0 && p < 1;
          curve.getPointAt(p, tmp);
          const a = (slot / arrived.length) * Math.PI * 2 + t * 0.4;
          const spread = p * p * (2.5 + arrived.length * 0.18);
          tmp.x += Math.cos(a) * spread;
          tmp.z += Math.sin(a) * spread;
        } else tmp.copy(home);
        const hop = walking ? Math.abs(Math.sin(t * 9 + phase)) * 0.5 : Math.max(0, Math.sin(t * 4.4 + phase)) * 0.25; // dansează pe loc
        person.position.copy(tmp).setY(hop);
        if (walking && tmp.distanceToSquared(prev) > 1e-4) person.rotation.y = Math.atan2(tmp.x - prev.x, tmp.z - prev.z);
        else if (!walking) person.rotation.y += 0.01;
        // mers: brațele și picioarele se balansează
        const swing = walking ? Math.sin(t * 12 + phase) * 0.7 : Math.sin(t * 4.4 + phase) * 0.25;
        person.userData.limbs.forEach((l, i) => (l.rotation.x = i % 2 ? swing : -swing));
        badge.position.copy(tmp).setY(fig ? 9 + hop : 7.2 + hop + Math.sin(t * 2 + phase) * 0.25);
        badge.visible = walking; // static: îi arată pin-urile grupate
        tag.position.copy(tmp).setY(9.6 + hop);
        // cu 20 de oameni arătăm numele doar pentru „Eu” și pentru cel selectat (avatarul are deja numele)
        tag.visible = big && walking && !fig;
      });
    }

    // ---------- pin-uri stil Snap Map: bule grupate pe loc ----------
    friendPicks.length = 0;
    const vis = state.members.filter((x) => x.status === 'sharing_on' || x.status === 'stale');
    const addPin = (nodeId, ms, visibleFn) => {
      const liveAt = nodeId.startsWith('L:') ? ms[0].live : null; // prieten cu GPS: pin-ul îl urmează
      if (!ms.length) return;
      ms.sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : 0));
      const lead = ms.find((x) => x.id === state.selected) ?? ms[0];
      const hl = ms.some((x) => x.id === state.selected || x.id === 'me');
      const name = (lead.id === 'me' ? 'Eu' : lead.name) + (ms.length > 1 ? ` +${ms.length - 1}` : '');
      const standee = hasFigure(lead.avatar); // avatarul e deja omulețul de pe hartă -> aici doar numele
      const tex = new THREE.CanvasTexture(standee ? nameCanvas(name, 0, ms.some((x) => x.id === state.selected)) : pinCanvas(lead.avatar, name, ms.length, ms.some((x) => x.id === state.selected)));
      tex.colorSpace = THREE.SRGBColorSpace;
      const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, opacity: lead.status === 'stale' ? 0.55 : 1 }));
      pin.center.set(0.5, 0.08);
      const sc = standee ? (hl ? 6 : 5) : hl ? 11 : 9;
      pin.scale.set(sc, sc * (tex.image.height / tex.image.width), 1);
      pin.renderOrder = 12;
      // avatarul stă în fața locului (spre cameră), pe pământ; ceilalți au pin-ul plutind
      pin.position.copy(liveAt ? P(liveAt) : P(byId[nodeId])).setY(standee ? 9.5 : 3);
      pin.userData.memberIds = ms.map((x) => x.id);
      dynGroup.add(pin);
      friendPicks.push(pin);
      const ph = Math.random() * 6;
      animated.push((t) => {
        pin.visible = visibleFn(t);
        pin.position.y = (standee ? 9.5 : 3) + Math.sin(t * 1.8 + ph) * 0.3;
        tex.needsUpdate = false;
      });
    };
    const groupBy = (list, key) => list.reduce((acc, x) => ((acc[key(x)] ??= []).push(x), acc), {});
    if (!mp) {
      for (const [nid, ms] of Object.entries(groupBy(vis, (x) => (x.live ? 'L:' + x.id : x.nodeId)))) addPin(nid, ms, () => true);
    } else {
      const moving = vis.filter((x) => curves[x.id]);
      const staying = vis.filter((x) => !curves[x.id]);
      for (const [nid, ms] of Object.entries(groupBy(vis, (x) => x.nodeId))) addPin(nid, ms, (t) => t < walkStart);
      for (const [nid, ms] of Object.entries(groupBy(staying, (x) => x.nodeId))) addPin(nid, ms, (t) => t >= walkStart);
      addPin(mp.nodeId, moving, (t) => t >= walkStart + WALK_SECONDS);
    }

    // ---------- confetti când ajung toți ----------
    if (mp) {
      const n = 360, pos = new Float32Array(n * 3), cols = new Float32Array(n * 3), vel = [];
      const c = new THREE.Color();
      const palette = [0xee5a9f, 0x6ec6ff, 0xffd166, 0x4cc38a, 0xc77dff, 0xffffff];
      for (let i = 0; i < n; i++) {
        c.setHex(palette[i % palette.length]);
        cols.set([c.r, c.g, c.b], i * 3);
        const a = Math.random() * Math.PI * 2, sp = 6 + Math.random() * 10;
        vel.push(new THREE.Vector3(Math.cos(a) * sp * 0.6, 14 + Math.random() * 14, Math.sin(a) * sp * 0.6));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const confetti = new THREE.Points(geo, new THREE.PointsMaterial({ size: 2, vertexColors: true, transparent: true }));
      confetti.position.copy(P(byId[mp.nodeId])).setY(2);
      confetti.visible = false;
      dynGroup.add(confetti);
      const t0 = walkStart + WALK_SECONDS - 0.3;
      animated.push((t) => {
        const dt = t - t0;
        confetti.visible = dt > 0 && dt < 3.2;
        if (!confetti.visible) return;
        for (let i = 0; i < n; i++) {
          const v = vel[i];
          pos[i * 3] = v.x * dt;
          pos[i * 3 + 1] = Math.max(0, v.y * dt - 9.8 * dt * dt);
          pos[i * 3 + 2] = v.z * dt;
        }
        geo.attributes.position.needsUpdate = true;
        confetti.material.opacity = Math.min(1, 3.2 - dt);
      });
    }
  }

  // scena e mică: o reconstruim complet la fiecare schimbare (simplu și sigur)
  const layers3d = [];
  function addLayer(layer) {
    layers3d.push(layer);
    try { layer.init3d?.({ THREE, scene, P, animate: (fn) => ambient.push(fn), label }); } catch (err) { console.warn('layer', layer.id, err); }
  }
  let meetKey = { key: '', start: -99 };
  let prevClosed = null;
  let lastMap = null;
  function update(state) {
    lastMap = state.map;
    const meetNode = state.result?.meetingPoint?.nodeId;
    // o întâlnire nouă -> pornim animația de mers + zbor cu camera
    const mp = state.result?.meetingPoint;
    const key = mp
      ? [mp.nodeId, state.map.routeVersion, ...state.result.routes.map((r) => r.memberId + r.nodes[0])].join('|')
      : '';
    const byId = Object.fromEntries(state.map.nodes.map((n) => [n.id, n]));
    if (key && key !== meetKey.key) {
      meetKey = { key, start: now() + 0.4 };
      flyTo(P(byId[mp.nodeId]), 125);
    } else if (!key) meetKey = { key: '', start: -99 };

    // o alee nou închisă -> camera arată blocajul
    const closed = state.map.edges.filter((e) => e.closed);
    if (prevClosed) {
      const fresh = closed.find((e) => !prevClosed.has(e.id));
      if (fresh && !key) flyTo(P(byId[fresh.from]).add(P(byId[fresh.to])).multiplyScalar(0.5), 80);
    }
    prevClosed = new Set(closed.map((e) => e.id));

    buildStatic(state.map, state.showCrowd);
    buildDynamic(state);
    for (const l of layers3d) {
      try { l.update3d?.(state); } catch (err) { console.warn('layer', l.id, err); }
    }
    // eticheta „★ loc” o înlocuiește pe cea normală
    staticGroup.children.forEach((o) => o.isCSS2DObject && (o.visible = o.userData.nodeId !== meetNode));
  }

  // ---------- zbor lin al camerei ----------
  let fly = null;
  let introDone = false;
  function flyTo(target, dist, dur = 1.6) {
    touched = true;
    controls.autoRotate = false;
    const dir = camera.position.clone().sub(controls.target).normalize();
    fly = {
      t0: now(), dur,
      fromPos: camera.position.clone(), fromTarget: controls.target.clone(),
      toTarget: target.clone(), toPos: target.clone().addScaledVector(dir, dist),
    };
  }
  function stepFly(t) {
    if (!fly) return;
    const p = ease(Math.min(1, (t - fly.t0) / fly.dur));
    if (fly.arc) {
      // arc în jurul centrului, nu linie dreaptă
      const a0 = Math.atan2(fly.fromPos.x, fly.fromPos.z), a1 = Math.atan2(fly.toPos.x, fly.toPos.z);
      const r0 = Math.hypot(fly.fromPos.x, fly.fromPos.z), r1 = Math.hypot(fly.toPos.x, fly.toPos.z);
      const a = a0 + (a1 - a0) * p, r = r0 + (r1 - r0) * p;
      camera.position.set(Math.sin(a) * r, fly.fromPos.y + (fly.toPos.y - fly.fromPos.y) * p, Math.cos(a) * r);
    } else camera.position.lerpVectors(fly.fromPos, fly.toPos, p);
    controls.target.lerpVectors(fly.fromTarget, fly.toTarget, p);
    if (p >= 1) {
      fly = null;
      setTimeout(() => (controls.autoRotate = true), 4000); // reia rotirea lentă
    }
  }

  // ---------- atingere pe hartă ----------
  const ray = new THREE.Raycaster();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; // a fost rotire, nu tap
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const pinHit = ray.intersectObjects(friendPicks.filter((p) => p.visible))[0];
    if (pinHit) return onFriendTap(pinHit.object.userData.memberIds);
    const hit = ray.intersectObjects(pickables)[0];
    if (hit) onNodeTap(hit.object.userData.nodeId);
  });

  // ---------- buclă ----------
  let running = false;
  let slowFrames = 0, lastT = 0;
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(Math.min(renderer.getPixelRatio(), 1.5));
    composer.setSize(w, h);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!touched) fitCamera();
  }
  // încadrăm tot festivalul (~110 unități lățime) indiferent de forma ecranului
  controls.addEventListener('start', () => (touched = true));
  function fitCamera() {
    const halfW = 95, vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const dist = Math.max(halfW / Math.tan(hFov / 2), 95 / Math.tan(vFov / 2)) * 0.95;
    const dir = new THREE.Vector3(0, 0.78, 0.62).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, dist);
  }
  new ResizeObserver(resize).observe(container);
  // 📱 etichetele nu se mai suprapun: păstrăm întâi scenele/locurile mari, ascundem ce se calcă sau iese din ecran
  let lastDeclutter = 0;
  const LBL_PRIO = (el) => (el.classList.contains('member3d') || el.classList.contains('meet3d') ? 0 : el.classList.contains('minor') ? 2 : 1);
  function declutter() {
    const box = container.getBoundingClientRect();
    const els = [...labels.domElement.querySelectorAll('.label3d')].filter((el) => el.style.display !== 'none');
    const items = els.map((el) => ({ el, r: el.getBoundingClientRect(), p: LBL_PRIO(el) })).sort((a, b) => a.p - b.p || a.r.top - b.r.top);
    // butoanele de peste hartă contează ca „ocupat” (eticheta de sub ele se ascunde)
    const placed = [...document.querySelectorAll('.fab-col, .mode-toggle, .hot-chips, .sos-fab, .lu-fab, .moment-chip, .pact-chip, .gps-chip, .float-top, .bottom-sheet')]
      .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    const pad = 3;
    for (const it of items) {
      const r = it.r;
      if (r.width === 0) continue;
      const out = r.left < box.left + 2 || r.right > box.right - 2 || r.top < box.top || r.bottom > box.bottom;
      const hit = placed.some((q) => r.left < q.right + pad && r.right > q.left - pad && r.top < q.bottom + pad && r.bottom > q.top - pad);
      const hide = it.p > 0 && (out || hit);
      it.el.classList.toggle('lbl-off', hide);
      if (!hide) placed.push(r);
    }
  }

  function loop() {
    if (!running) return;
    const t = now();
    // dacă telefonul merge greu (>45 ms/cadru constant), oprim glow-ul
    if (useBloom && t > 3 && t - lastT > 0.06 && ++slowFrames > 150) useBloom = false;
    lastT = t;
    for (const f of ambient) f(t);
    for (const f of animated) f(t);
    stepFly(t);
    controls.update();
    if (useBloom) composer.render();
    else renderer.render(scene, camera);
    labels.render(scene, camera);
    if (t - lastDeclutter > 0.25) { lastDeclutter = t; declutter(); }
    requestAnimationFrame(loop);
  }

  // ---------- mulțimea LIVE: buline gri anonime (telefoanele participanților) + căldură ----------
  const MAXP = 4000;
  const bodyGeo = new THREE.CylinderGeometry(0.34, 0.42, 1.1, 6);
  bodyGeo.translate(0, 0.55, 0);
  const headGeo = new THREE.SphereGeometry(0.3, 8, 6);
  headGeo.translate(0, 1.42, 0);
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x3a3836, roughness: 0.8 });
  const GRAY = new THREE.Color(0xd6d1cc);
  const crowdBodies = new THREE.InstancedMesh(bodyGeo, crowdMat, MAXP);
  const crowdHeads = new THREE.InstancedMesh(headGeo, crowdMat, MAXP);
  for (const m of [crowdBodies, crowdHeads]) {
    m.count = 0;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(m);
  }
  const liveFrom = new Float32Array(MAXP * 2), liveTo = new Float32Array(MAXP * 2), liveCur = new Float32Array(MAXP * 2);
  const liveBounce = new Float32Array(MAXP); // 0..1: cât de tare sare (energia locului)
  let liveN = 0, liveT0 = 0, liveDur = 3;
  const dummy = new THREE.Object3D();
  const heatPool = new Map(); // nodeId -> { mesh, pill, target }
  const LIVE_HEAT = { low: 0x4cc38a, medium: 0xffa040, high: 0xff5a3d };

  function heatFor(n) {
    let h = heatPool.get(n.id);
    if (!h) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: heatTexture(), color: 0xffa040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.copy(P(n)).setY(0.1);
      const pill = label('', 'heat-pill');
      pill.position.copy(P(n)).setY(3.2);
      pill.visible = false;
      mesh.visible = crowdVisible;
      scene.add(mesh, pill);
      h = { mesh, pill, op: 0, sc: 10, opT: 0, scT: 10 };
      heatPool.set(n.id, h);
    }
    return h;
  }

  ambient.push((t) => {
    if (!liveN) return;
    const k = Math.min(1, (t - liveT0) / liveDur);
    const far = camera.position.distanceTo(controls.target);
    const sc = THREE.MathUtils.clamp(far / 120, 1, 2.2); // de departe bulinele cresc, ca să se vadă mulțimea
    for (let i = 0; i < liveN; i++) {
      const x = liveFrom[i * 2] + (liveTo[i * 2] - liveFrom[i * 2]) * k;
      const z = liveFrom[i * 2 + 1] + (liveTo[i * 2 + 1] - liveFrom[i * 2 + 1]) * k;
      liveCur[i * 2] = x;
      liveCur[i * 2 + 1] = z;
      // la scene, lumea „sare” pe ritm
      const y = liveBounce[i] ? Math.abs(Math.sin(t * (5 + liveBounce[i] * 6) + i * 0.37)) * liveBounce[i] * 0.9 : 0;
      dummy.position.set(x, y, z);
      dummy.rotation.y = i;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      crowdBodies.setMatrixAt(i, dummy.matrix);
      crowdHeads.setMatrixAt(i, dummy.matrix);
    }
    crowdBodies.instanceMatrix.needsUpdate = true;
    crowdHeads.instanceMatrix.needsUpdate = true;
    for (const h of heatPool.values()) {
      h.op += (h.opT - h.op) * 0.05;
      h.sc += (h.scT - h.sc) * 0.05;
      h.mesh.material.opacity = h.op * (0.85 + Math.sin(t * 1.6 + h.sc) * 0.15);
      h.mesh.scale.setScalar(h.sc);
    }
  });

  /** heat = răspunsul GET /api/presence/heat; map = harta (pentru coordonatele locurilor). */
  function setLive(heat, map, { dur = 3 } = {}) {
    if (!heat || !map) return;
    const nById = Object.fromEntries(map.nodes.map((k) => [k.id, k]));
    vibeNodes = (heat.nodes ?? []).filter((c) => c.energy > 0 && nById[c.id]).map((c) => ({ x: nById[c.id].x, y: nById[c.id].y, e: c.energy / 100 }));
    const stages = map.nodes.filter((n) => ['stage', 'tent'].includes(map.zones.find((z) => z.nodeId === n.id)?.type));
    const n = Math.min(MAXP, heat.dots.length / 2);
    const sameCrowd = n === liveN;
    for (let i = 0; i < n; i++) {
      const mx = heat.dots[i * 2], my = heat.dots[i * 2 + 1];
      const x = (mx - 50) * S, z = (my - 50) * S;
      // pornim de unde e acum (mișcare lină); la primul set sau când s-a schimbat numărul, apar direct
      liveFrom[i * 2] = sameCrowd ? liveCur[i * 2] : x;
      liveFrom[i * 2 + 1] = sameCrowd ? liveCur[i * 2 + 1] : z;
      liveTo[i * 2] = x;
      liveTo[i * 2 + 1] = z;
      // energia locului cel mai apropiat (Vibe Radar) -> cât de tare sare + culoarea în modul Vibe
      let en = 0;
      for (const v of vibeNodes) if (Math.abs(v.x - mx) < 3.4 && Math.abs(v.y - my) < 3.4 && Math.hypot(v.x - mx, v.y - my) < 3.4) { en = v.e; break; }
      if (!en && stages.some((st) => Math.hypot(st.x - mx, st.y - my) < 3.4)) en = 0.5;
      liveBounce[i] = en;
      const col = vibeMode ? vibeColor(en) : GRAY;
      crowdBodies.setColorAt(i, col);
      crowdHeads.setColorAt(i, col);
    }
    liveN = n;
    crowdBodies.count = crowdHeads.count = n;
    if (crowdBodies.instanceColor) crowdBodies.instanceColor.needsUpdate = crowdHeads.instanceColor.needsUpdate = true;
    updateVibe(heat, map);
    liveT0 = now();
    liveDur = dur;
    const byId = Object.fromEntries(map.nodes.map((k) => [k.id, k]));
    for (const c of heat.nodes) {
      const node = byId[c.id];
      if (!node || node.kind !== 'location') continue;
      const h = heatFor(node);
      const f = Math.min(1, c.count / 140);
      h.opT = c.count < 8 ? 0 : 0.15 + f * 0.5;
      h.scT = 12 + f * 26;
      h.mesh.material.color.setHex(LIVE_HEAT[c.level]);
      h.pill.visible = crowdVisible && c.level === 'high';
      if (h.pill.visible) h.pill.element.textContent = `🔥 ${c.count}${c.trend >= 15 ? ' ↑' : ''}`;
    }
  }

  // ---------- modul „doar prieteni”: ascunde mulțimea ----------
  let crowdVisible = true;
  function setCrowdVisible(v) {
    crowdVisible = v;
    crowdBodies.visible = crowdHeads.visible = v;
    for (const h of heatPool.values()) {
      h.mesh.visible = v;
      if (!v) h.pill.visible = false;
    }
  }

  // ---------- 🔦 „Găsește-mă în mulțime”: stâlp de lumină deasupra prietenului ----------
  let beamTex = null;
  function beamTexture() {
    if (beamTex) return beamTex;
    const c = document.createElement('canvas');
    c.width = 4; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 128, 0, 0);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,.55)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 128);
    beamTex = new THREE.CanvasTexture(c);
    return beamTex;
  }
  const beaconGroup = new THREE.Group();
  scene.add(beaconGroup);
  let beaconAnim = null;
  function makeBeam(pos, color, height, radius) {
    const g = new THREE.Group();
    const m = (op) => new THREE.MeshBasicMaterial({ map: beamTexture(), color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.8, radius * 2.4, height, 24, 1, true), m(0.35));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.7, height, 16, 1, true), m(0.9));
    outer.position.y = core.position.y = height / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.35, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.3;
    g.add(outer, core, ring);
    g.position.copy(pos);
    g.userData = { outer, core, ring };
    return g;
  }
  function setBeacon(b) {
    clear(beaconGroup);
    beaconAnim = null;
    if (!b || !lastMap) return;
    const byId = Object.fromEntries(lastMap.nodes.map((n) => [n.id, n]));
    const friend = byId[b.nodeId], mine = byId[b.meNodeId];
    if (!friend) return;
    const fb = makeBeam(P(friend), new THREE.Color(b.color), 140, 1.6);
    beaconGroup.add(fb);
    const mb = mine && b.meNodeId !== b.nodeId ? makeBeam(P(mine), new THREE.Color(b.meColor ?? '#ff4fa3'), 70, 0.9) : null;
    if (mb) beaconGroup.add(mb);
    beaconAnim = (t) => {
      for (const g of [fb, mb]) {
        if (!g) continue;
        const { outer, core, ring } = g.userData;
        const pulse = (Math.sin(t * 6) + 1) / 2; // clipește ca lanterna de pe telefon
        core.material.opacity = 0.55 + pulse * 0.45;
        outer.material.opacity = 0.18 + pulse * 0.25;
        const k = (t * 0.8) % 1; // unde care pornesc din bază
        ring.scale.setScalar(2 + k * 14);
        ring.material.opacity = 0.9 * (1 - k);
      }
    };
    // camera încadrează amândoi stâlpii
    const mid = mine ? P(friend).add(P(mine)).multiplyScalar(0.5) : P(friend);
    const span = mine ? P(friend).distanceTo(P(mine)) : 0;
    flyTo(mid, Math.max(90, span * 1.6));
  }
  ambient.push((t) => beaconAnim?.(t));

  // ---------- 🚨 exercițiu de evacuare: zona în roșu, ieșirile ca stâlpi verzi cu numărători ----------
  const evacGroup = new THREE.Group();
  scene.add(evacGroup);
  let evacId = null, evacAnim = null;
  const exitLabels = new Map();
  function setEvacuation(ev) {
    if (!ev?.active) {
      if (evacId) { clear(evacGroup); exitLabels.clear(); evacId = null; evacAnim = null; }
      return;
    }
    if (!lastMap) return;
    const byId = Object.fromEntries(lastMap.nodes.map((n) => [n.id, n]));
    if (ev.id !== evacId) {
      clear(evacGroup);
      exitLabels.clear();
      evacId = ev.id;
      const domes = [];
      for (const id of ev.affected) {
        const n = byId[id];
        if (!n) continue;
        const dome = new THREE.Mesh(
          new THREE.CylinderGeometry(9, 9, 6, 32, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xff2d2d, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
        );
        dome.position.copy(P(n)).setY(3);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: 0xff2d2d, transparent: true, opacity: 0.18, depthWrite: false }));
        disc.rotation.x = -Math.PI / 2;
        disc.position.copy(P(n)).setY(0.12);
        evacGroup.add(dome, disc);
        domes.push(dome, disc);
      }
      const beams = [];
      for (const ex of ev.exitsNow ?? ev.exits.map((id) => ({ id }))) {
        const n = byId[ex.id];
        if (!n) continue;
        const b = makeBeam(P(n), new THREE.Color(0x2bff88), 90, 1.4);
        const l = label('', 'exit-pill');
        l.position.copy(P(n)).setY(12);
        b.add(l);
        l.position.set(0, 12, 0);
        exitLabels.set(ex.id, l);
        evacGroup.add(b);
        beams.push(b);
      }
      evacAnim = (t) => {
        const k = (Math.sin(t * 5) + 1) / 2;
        domes.forEach((d) => (d.material.opacity = 0.12 + k * 0.22));
        beams.forEach((g) => {
          const { outer, core, ring } = g.userData;
          core.material.opacity = 0.6 + k * 0.4;
          outer.material.opacity = 0.2 + k * 0.2;
          const w = (t * 0.9) % 1;
          ring.scale.setScalar(2 + w * 12);
          ring.material.opacity = 0.9 * (1 - w);
        });
      };
      const zone = byId[ev.zoneNodeId];
      if (zone) flyTo(P(zone), 150);
    }
    for (const ex of ev.exitsNow ?? []) {
      const l = exitLabels.get(ex.id);
      if (l) l.element.textContent = `🚪 ${ex.label.replace('Ieșire de urgență ', 'Ieșire ')} · ${ex.people}`;
    }
  }
  ambient.push((t) => evacAnim?.(t));

  // ---------- 🔊 VIBE RADAR: energia fiecărei zone (din mișcarea telefoanelor) ----------
  let vibeNodes = [];
  let vibeMode = false;
  const VC = [new THREE.Color(0x5b3cff), new THREE.Color(0xee5a9f), new THREE.Color(0xffd34d)];
  const tmpC = new THREE.Color();
  function vibeColor(e) {
    if (e <= 0) return tmpC.set(0x4a465c);
    return e < 0.5 ? tmpC.copy(VC[0]).lerp(VC[1], e / 0.5) : tmpC.copy(VC[1]).lerp(VC[2], (e - 0.5) / 0.5);
  }
  const vibeGroup = new THREE.Group();
  scene.add(vibeGroup);
  const vibePool = new Map(); // nodeId -> { bars, ring, label, e, eT }
  const BARS = 7;
  function vibeFor(n) {
    let v = vibePool.get(n.id);
    if (v) return v;
    const g = new THREE.Group();
    g.position.copy(P(n));
    const bars = [];
    for (let i = 0; i < BARS; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1, 1.5), new THREE.MeshBasicMaterial({ color: 0xee5a9f, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.geometry.translate(0, 0.5, 0);
      const a = (i / BARS) * Math.PI * 2;
      m.position.set(Math.cos(a) * 10, 0, Math.sin(a) * 10);
      g.add(m);
      bars.push(m);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 48), new THREE.MeshBasicMaterial({ color: 0xee5a9f, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.25;
    g.add(ring);
    const lbl = label('', 'moment-pill');
    lbl.position.set(0, 20, 0);
    lbl.visible = false;
    g.add(lbl);
    vibeGroup.add(g);
    v = { g, bars, ring, lbl, e: 0, eT: 0, moment: false, lastFw: 0 };
    vibePool.set(n.id, v);
    return v;
  }
  function updateVibe(heat, map) {
    const byId = Object.fromEntries(map.nodes.map((k) => [k.id, k]));
    const moments = new Set((heat.moments ?? []).map((m) => m.id));
    for (const c of heat.nodes ?? []) {
      const n = byId[c.id];
      if (!n || n.kind !== 'location') continue;
      if (c.energy < 35 && !vibePool.has(c.id)) continue;
      const v = vibeFor(n);
      v.eT = c.count >= 5 ? c.energy / 100 : 0;
      v.moment = moments.has(c.id);
      v.lbl.visible = v.moment && crowdVisible;
      if (v.moment) v.lbl.element.textContent = `🔥 MOMENT · ${c.energy}`;
    }
  }
  ambient.push((t) => {
    for (const v of vibePool.values()) {
      v.e += (v.eT - v.e) * 0.04;
      const show = crowdVisible && v.e > 0.3;
      v.g.visible = show;
      if (!show) continue;
      const col = vibeColor(v.e);
      v.bars.forEach((b, i) => {
        // egalizator: barele „cântă” mai sus și mai repede când energia e mare
        const boost = vibeMode ? 1.8 : 1;
        const h = 1 + v.e * 14 * boost * (0.45 + 0.55 * Math.abs(Math.sin(t * (4 + v.e * 8) + i * 1.7)));
        b.scale.y = h;
        b.material.color.copy(col);
      });
      const w = (t * (0.5 + v.e * 1.5)) % 1;
      v.ring.scale.setScalar(4 + w * (10 + v.e * 18));
      v.ring.material.opacity = v.e * (1 - w);
      v.ring.material.color.copy(col);
      if (v.moment && t - v.lastFw > 1.2) {
        v.lastFw = t;
        fireworkQueue.push({ x: v.g.position.x, z: v.g.position.z });
      }
    }
  });
  function setVibeMode(on) {
    vibeMode = on;
    // în modul Vibe oamenii „ard” în culorile energiei (fără lumina gri peste)
    crowdMat.emissive.setHex(on ? 0x000000 : 0x3a3836);
    crowdMat.color.setHex(on ? 0xffffff : 0xffffff);
    crowdMat.toneMapped = !on;
    crowdMat.needsUpdate = true;
  }

  return {
    update,
    addLayer,
    setLive,
    setVibeMode,
    setEvacuation,
    setCrowdVisible,
    setBeacon,
    focusNode(nodeId) {
      const n = lastMap?.nodes.find((x) => x.id === nodeId);
      if (n) flyTo(P(n), 75);
    },
    recenter() {
      const saved = camera.position.clone(), savedT = controls.target.clone();
      controls.target.set(0, 0, 22);
      fitCamera();
      const goal = camera.position.clone();
      camera.position.copy(saved);
      controls.target.copy(savedT);
      fly = { t0: now(), dur: 1.4, fromPos: saved, toPos: goal, fromTarget: savedT, toTarget: new THREE.Vector3(0, 0, 22) };
      touched = false;
    },
    start() {
      if (running) return;
      running = true;
      resize();
      if (!introDone) {
        // intro cinematic: pornim de sus, din lateral, și coborâm rotindu-ne
        introDone = true;
        const goal = camera.position.clone();
        const from = goal.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -2.2).multiplyScalar(1.6).setY(goal.y * 2.2);
        camera.position.copy(from);
        controls.autoRotate = false;
        fly = { t0: now(), dur: 3.2, fromPos: from, toPos: goal, fromTarget: controls.target.clone(), toTarget: controls.target.clone(), arc: true };
      }
      loop();
    },
    get bloom() { return useBloom; },
    stop() { running = false; },
  };
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}
