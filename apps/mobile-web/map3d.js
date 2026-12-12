// Hartă 3D (Three.js) — aceeași sursă de date ca harta 2D (GET /api/map + rezultatele API).
// Se încarcă DOAR când utilizatorul apasă „3D”; dacă WebGL lipsește, rămânem pe 2D.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const CROWD = { low: 0x3ddc97, medium: 0xffb547, high: 0xff6b3b };
const P = (n) => new THREE.Vector3(n.x - 50, 0, n.y - 50); // coordonate hartă -> lume

export function createMap3D(container, { zoneColors, onNodeTap }) {
  // ---------- renderer, scenă, cameră ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x0f0b1a);
  container.append(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.className = 'labels3d';
  container.append(labels.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0f0b1a, 200, 320);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 400);
  camera.position.set(0, 1, 1); // poziția reală se calculează în fitCamera()

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 2);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.42; // nu intrăm sub sol
  controls.minDistance = 40;
  controls.maxDistance = 230;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.addEventListener('start', () => (controls.autoRotate = false));

  scene.add(new THREE.HemisphereLight(0xb9a8ff, 0x1a1030, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-30, 60, 20);
  scene.add(sun);

  // sol + grilă discretă
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(80, 48),
    new THREE.MeshStandardMaterial({ color: 0x1b1530, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const grid = new THREE.GridHelper(140, 28, 0x2c2450, 0x241d40);
  grid.position.y = 0.02;
  scene.add(grid);

  // grupuri care se reconstruiesc
  const staticGroup = new THREE.Group(); // clădiri + alei
  const dynGroup = new THREE.Group(); // rute, membri, far
  scene.add(staticGroup, dynGroup);

  const pickables = [];
  const animated = []; // funcții (t) => void

  // ---------- clădiri (low-poly, generate din cod, fără modele externe) ----------
  const mat = (color, emissive = 0x000000, ei = 0) =>
    new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: 0.6, metalness: 0.1 });

  function building(node, type, color) {
    const g = new THREE.Group();
    const c = new THREE.Color(color);
    switch (type) {
      case 'stage': {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 1.4, 8), mat(0x2a2244));
        deck.position.y = 0.7;
        const back = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 0.8), mat(0x15102a));
        back.position.set(0, 4.8, -3.6);
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), mat(color, color, 1.2));
        screen.position.set(0, 5, -3.15);
        const roof = new THREE.Mesh(new THREE.BoxGeometry(15, 0.6, 9), mat(0x3a3160));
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
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
          );
          beam.position.set(x, 8.8, 0);
          beam.geometry.translate(0, -6, 0);
          g.add(beam);
          beams.push(beam);
        }
        animated.push((t) => beams.forEach((b, i) => (b.rotation.z = Math.sin(t * 1.3 + i * 2) * 0.5)));
        screen.material.emissiveIntensity = 1;
        animated.push((t) => (screen.material.emissiveIntensity = 0.8 + Math.sin(t * 4) * 0.4));
        g.userData.faceCenter = true; // scena se uită spre public (centrul hărții)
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
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 8, 1.4), mat(0x3a3160));
          pillar.position.set(x, 4, 0);
          g.add(pillar);
        }
        const sign = new THREE.Mesh(new THREE.BoxGeometry(12, 1.8, 1), mat(color, color, 0.8));
        sign.position.y = 8.6;
        g.add(sign);
        break;
      }
      case 'medical': {
        const box = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), mat(0xf4f0ff));
        box.position.y = 1.5;
        const cross1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, 0.2), mat(color, color, 0.8));
        const cross2 = cross1.clone();
        cross2.rotation.z = Math.PI / 2;
        for (const c of [cross1, cross2]) c.position.set(0, 1.8, 2.05);
        g.add(box, cross1, cross2);
        break;
      }
      case 'info': {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.6, 7, 8), mat(0x3a3160));
        tower.position.y = 3.5;
        const top = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), mat(color, color, 1));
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
      default: {
        // wc + altele
        const box = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 2.4), mat(c.getHex()));
        box.position.y = 1.3;
        g.add(box);
      }
    }
    g.position.copy(P(node));
    if (g.userData.faceCenter) g.rotation.y = Math.atan2(-g.position.x, -g.position.z);
    return g;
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

    for (const e of map.edges) {
      const a = P(byId[e.from]), b = P(byId[e.to]);
      const len = a.distanceTo(b);
      const color = e.closed ? 0xff3b3b : showCrowd ? CROWD[e.crowdLevel] : 0x4a3f6b;
      const w = showCrowd && !e.closed ? { low: 1.6, medium: 2.2, high: 2.8 }[e.crowdLevel] : 1.6;
      const path = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.25, len),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: e.closed ? 0.6 : 0.15 }),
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

    for (const n of map.nodes) {
      if (n.kind === 'junction') {
        const j = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 12), mat(0x4a3f6b));
        j.position.copy(P(n)).setY(0.2);
        staticGroup.add(j);
      } else {
        const z = zoneOf(n.id);
        const color = zoneColors[z?.type] ?? '#cccccc';
        const b = building(n, z?.type, color);
        staticGroup.add(b);
        const l = label(n.label);
        l.position.copy(P(n)).setY(z?.type === 'stage' ? 12 : 9);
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
          // „mulțimea”: puncte mici în jurul locului
          const count = high ? 60 : 25;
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
      const off = (ri - (routes.length - 1) / 2) * 0.35; // rutele paralele nu se suprapun perfect
      const pts = r.nodes.map((id) => P(byId[id]).add(new THREE.Vector3(off, 1.1 + ri * 0.12, off)));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.05);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, pts.length * 16, 0.35, 6),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9 }),
      );
      dynGroup.add(tube);
      // „puls” care curge pe traseu spre punctul de întâlnire
      const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      dynGroup.add(pulse);
      animated.push((t) => pulse.position.copy(curve.getPointAt(((t * 0.25 + ri * 0.17) % 1))));
    });

    const mp = state.result?.meetingPoint;
    if (mp) {
      const p = P(byId[mp.nodeId]);
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(1.4, 2.4, 40, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff4fa3, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
      );
      beacon.position.copy(p).setY(20);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4, 0.35, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff4fa3 }));
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(p).setY(0.6);
      const star = label('★ ' + mp.label, 'label3d meet3d');
      star.position.copy(p).setY(16);
      dynGroup.add(beacon, ring, star);
      animated.push((t) => {
        const s = 1 + ((t * 0.8) % 1) * 0.8;
        ring.scale.set(s, s, s);
        ring.material.opacity = 1;
        beacon.material.opacity = 0.25 + Math.sin(t * 3) * 0.1;
      });
    }

    // membri: doar sharing_on + stale (T4: sharing_off / offline nu apar)
    const perNode = {};
    for (const m of state.members.filter((x) => x.status === 'sharing_on' || x.status === 'stale')) {
      const k = (perNode[m.nodeId] = (perNode[m.nodeId] ?? -1) + 1);
      const base = P(byId[m.nodeId]).add(new THREE.Vector3(4 + k * 2.6, 0, 4));
      const avatar = new THREE.Mesh(
        new THREE.SphereGeometry(1.2, 16, 12),
        new THREE.MeshStandardMaterial({
          color: m.color, emissive: m.color, emissiveIntensity: 0.5,
          transparent: m.status === 'stale', opacity: m.status === 'stale' ? 0.4 : 1,
        }),
      );
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.6, 8), avatar.material);
      pin.rotation.x = Math.PI;
      const tag = label(m.name, 'label3d member3d');
      tag.element.style.borderColor = m.color;
      dynGroup.add(avatar, pin, tag);
      const phase = Math.random() * 6;
      animated.push((t) => {
        const y = 3.4 + Math.sin(t * 2 + phase) * 0.4;
        avatar.position.copy(base).setY(y);
        pin.position.copy(base).setY(y - 1.4);
        tag.position.copy(base).setY(y + 2.2);
      });
    }
  }

  // scena e mică: o reconstruim complet la fiecare schimbare (simplu și sigur)
  function update(state) {
    buildStatic(state.map, state.showCrowd);
    buildDynamic(state);
  }

  // ---------- atingere pe hartă ----------
  const ray = new THREE.Raycaster();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; // a fost rotire, nu tap
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(pickables)[0];
    if (hit) onNodeTap(hit.object.userData.nodeId);
  });

  // ---------- buclă ----------
  let running = false;
  const clock = new THREE.Clock();
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!touched) fitCamera();
  }
  // încadrăm tot festivalul (~110 unități lățime) indiferent de forma ecranului
  let touched = false;
  controls.addEventListener('start', () => (touched = true));
  function fitCamera() {
    const halfW = 58, vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const dist = Math.max(halfW / Math.tan(hFov / 2), 60 / Math.tan(vFov / 2)) * 0.82;
    const dir = new THREE.Vector3(0, 0.78, 0.62).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, dist);
  }
  new ResizeObserver(resize).observe(container);
  function loop() {
    if (!running) return;
    const t = clock.getElapsedTime();
    for (const f of animated) f(t);
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    requestAnimationFrame(loop);
  }

  return {
    update,
    start() { if (!running) { running = true; resize(); loop(); } },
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
