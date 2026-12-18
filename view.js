// The 3D board and the stones. The rules and the state of the game are in game.js: this only draws
// them, and says which crossing the pointer is over. three.js is in vendor/, as a plain script, so
// the game runs offline and by double-clicking index.html.
//
// The board lies flat in the x-z plane, y up, with its middle at the origin. Crossing i (counted
// along the rows from the top left, as everywhere else) is at x = column - 4, z = row - 4, so +z is
// toward the player, the same way as down the screen. Units are the gap between two lines.
//
// Every stone is a thick lens with a different color on each side, like an Othello disc, so a
// color change is a stone turning over. It lifts, turns on an axis across the way the flip is
// traveling, and lands. A new stone drops in first.
const View = (() => {
  const THREE = window.THREE, { RoomEnvironment } = THREE;
  const canvas = document.getElementById('board');

  const LOOK = {
    margin: 0.85,         // wood beyond the outer lines
    thickness: 0.8,       // of the board
    stoneRadius: 0.465,   // a go stone is a little narrower than the gap between lines
    stoneHalf: 0.2,       // half a stone's thickness
    tilt: 0.62,           // how far the camera leans back from straight down, in radians
    fov: 28,
  };
  const TIME = {
    drop: 170,            // a new stone falling onto the board
    bounce: 90,           // and settling
    flip: 420,            // one stone turning over
    ripple: 110,          // between one ring of stones and the next
    rings: 12,            // most rings that wait their turn, so a long chain doesn't take forever
    pop: 0.26,            // how much higher than it needs a turning stone lifts
    dropHeight: 1.1,
  };
  const R = LOOK.stoneRadius, T = LOOK.stoneHalf;
  // These follow the board's size, which changes with the level (see setSize)
  let HALF = (SIZE - 1) / 2;
  let BOARD_W = SIZE - 1 + 2 * LOOK.margin;
  const BOARD_9 = 8 + 2 * LOOK.margin; // the 9 x 9 board that the lights and lines were made for
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- The scene ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  // Neutral tone mapping keeps colors true and only softens the brightest highlights
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(LOOK.fov, 1, 0.1, 100);

  // The room's light fills in a little, and the sun, from the side, gives the stones their shading and shadows
  scene.environmentIntensity = 0.6;
  scene.add(new THREE.HemisphereLight('#f4f7ff', '#5a5470', 0.2));
  const sun = new THREE.DirectionalLight('#fffaf2', 2.1);
  sun.position.set(-4.5, 6.5, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  sun.shadow.radius = 4;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // The surface under the board. All you see of it is the shadow
  const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.25 }));
  table.rotation.x = -Math.PI / 2;
  table.position.y = -LOOK.thickness - 0.01;
  table.receiveShadow = true;
  scene.add(table);

  // ---- The board ----
  // Two woods to choose from. The grain is made on the spot: growth rings that wander, a fine
  // fiber along them, and a few pores. The lines and star points are drawn over it afterwards
  const WOODS = {
    // Pale golden kaya, with black lines
    // (rings: how many growth rings across the board. warp: how much they wander. contrast: how dark each ring's end is)
    kaya: { light: [241, 214, 152], dark: [208, 164, 96], contrast: 0.55, fiber: 0.14, rings: 34, warp: 0.7, line: 'rgba(28,20,10,0.9)', side: [0.9, 0.82, 0.72] },
    // Dark walnut, with white lines
    walnut: { light: [128, 72, 52], dark: [50, 26, 19], contrast: 0.8, fiber: 0.2, rings: 24, warp: 1.1, line: 'rgba(240,234,222,0.92)', side: [0.8, 0.72, 0.68] },
  };
  let look = saved.look in WOODS ? saved.look : 'kaya'; // `saved` is in store.js

  // Smooth random noise, the same every time
  function noiseMaker(seed) {
    const hash = (x, y) => {
      let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const smooth = t => t * t * (3 - 2 * t);
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
    };
    noise.fbm = (x, y) => (noise(x, y) * 0.5 + noise(x * 2, y * 2) * 0.25 + noise(x * 4, y * 4) * 0.125) / 0.875;
    return noise;
  }

  // The bare wood, as a color picture and a grayscale one for the tiny bumps of the grain
  function grainCanvases(wood) {
    const n = noiseMaker(7), G = 768;
    const color = document.createElement('canvas'), bump = document.createElement('canvas');
    color.width = color.height = bump.width = bump.height = G;
    const cImage = color.getContext('2d').createImageData(G, G), bImage = bump.getContext('2d').createImageData(G, G);
    const clamp = v => Math.max(0, Math.min(1, v));
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const u = x / G, v = y / G;
        // Rings: lines of equal growth that wander and bulge, so the grain forms long soft arches
        const pos = v * wood.rings + (n.fbm(u * 1.6 + 3, v * 2.2) * 2.4 + n.fbm(u * 0.8, v * 0.6 + 9) * 1.4) * wood.warp;
        const ring = pos - Math.floor(pos);
        const late = Math.pow(ring, 3) ;                         // each ring darkens toward its end
        const fiber = n(u * 7, v * 240);                         // fine streaks along the grain
        const pore = n(u * 95, v * 420) > 0.8 ? 0.1 : 0;         // a few tiny dark pits
        const cloud = n.fbm(u * 2, v * 0.8 + 5) - 0.5;           // slow patches of lighter and darker
        const t = clamp(late * 0.7 * wood.contrast + (fiber - 0.5) * wood.fiber + cloud * 0.22 + 0.12 + pore);
        const i = (y * G + x) * 4;
        for (let k = 0; k < 3; k++) cImage.data[i + k] = wood.light[k] + (wood.dark[k] - wood.light[k]) * t;
        cImage.data[i + 3] = 255;
        bImage.data[i] = bImage.data[i + 1] = bImage.data[i + 2] = 255 * (1 - t * 0.75 - pore);
        bImage.data[i + 3] = 255;
      }
    }
    color.getContext('2d').putImageData(cImage, 0, 0);
    bump.getContext('2d').putImageData(bImage, 0, 0);
    return { color, bump };
  }

  // The top of the board: the grain, with the lines and the five star points over it
  function topCanvas(grain, wood) {
    const px = 2048, c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d'), ppu = px / BOARD_W;
    g.imageSmoothingQuality = 'high';
    g.drawImage(grain, 0, 0, px, px);
    // A little more light in the middle and less at the edges, as on a board lit from above
    const glow = g.createRadialGradient(px / 2, px / 2, px * 0.1, px / 2, px / 2, px * 0.75);
    glow.addColorStop(0, 'rgba(255,240,200,0.10)'); glow.addColorStop(1, 'rgba(40,20,0,0.16)');
    g.fillStyle = glow; g.fillRect(0, 0, px, px);

    const at = k => (LOOK.margin + k) * ppu;
    const scale = ppu / (px / BOARD_9); // lines keep their look on a bigger board: thinner in the picture
    g.strokeStyle = wood.line;
    g.lineCap = 'square';
    for (let k = 0; k < SIZE; k++) {
      g.lineWidth = (k === 0 || k === SIZE - 1 ? 5 : 3.2) * scale;
      g.beginPath(); g.moveTo(at(0), at(k)); g.lineTo(at(SIZE - 1), at(k)); g.stroke();
      g.beginPath(); g.moveTo(at(k), at(0)); g.lineTo(at(k), at(SIZE - 1)); g.stroke();
    }
    g.fillStyle = wood.line;
    const near = SIZE < 13 ? 2 : 3, mid = (SIZE - 1) / 2, far = SIZE - 1 - near;
    for (const [col, row] of [[near, near], [far, near], [mid, mid], [near, far], [far, far]]) {
      g.beginPath(); g.arc(at(col), at(row), 9 * scale, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  // The slab has a rounded outline and softly bevelled edges, so it catches the light at the rim
  const BEVEL = 0.07, CORNER = 0.18;
  const makeOutline = () => {
    const s = (BOARD_W - 2 * BEVEL) / 2, r = CORNER, shape = new THREE.Shape(); // s: half the flat top, inside the bevel
    shape.moveTo(-s + r, -s); shape.lineTo(s - r, -s);
    shape.absarc(s - r, -s + r, r, -Math.PI / 2, 0, false); shape.lineTo(s, s - r);
    shape.absarc(s - r, s - r, r, 0, Math.PI / 2, false); shape.lineTo(-s + r, s);
    shape.absarc(-s + r, s - r, r, Math.PI / 2, Math.PI, false); shape.lineTo(-s, -s + r);
    shape.absarc(-s + r, -s + r, r, Math.PI, Math.PI * 1.5, false);
    return shape;
  };

  const sideMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const topMaterial = new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.28, clearcoatRoughness: 0.35, bumpScale: 1.2 });
  const slab = new THREE.Mesh(undefined, [sideMaterial, sideMaterial]);
  slab.position.y = -(LOOK.thickness - BEVEL) - 0.002;
  slab.castShadow = slab.receiveShadow = true;
  scene.add(slab);
  const top = new THREE.Mesh(undefined, topMaterial);
  top.receiveShadow = true;
  scene.add(top);

  // The slab and its top are made for the board's size. The top is the same outline, so its
  // corners are round too, with the picture laid across it
  function buildSlab() {
    const outline = makeOutline();
    slab.geometry?.dispose(); top.geometry?.dispose();
    slab.geometry = new THREE.ExtrudeGeometry(outline, {
      depth: LOOK.thickness - 2 * BEVEL, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 4, curveSegments: 12,
    }).rotateX(-Math.PI / 2);
    const topGeometry = new THREE.ShapeGeometry(outline, 12).rotateX(-Math.PI / 2);
    const p = topGeometry.attributes.position, uv = topGeometry.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + BOARD_W / 2) / BOARD_W, (-p.getZ(i) + BOARD_W / 2) / BOARD_W);
    top.geometry = topGeometry;
  }
  buildSlab();

  let made = {};
  function setLook(name) {
    if (!(name in WOODS)) return;
    look = name;
    const wood = WOODS[name];
    if (!made[name]) {
      const grain = grainCanvases(wood);
      const map = new THREE.CanvasTexture(topCanvas(grain.color, wood));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const bump = new THREE.CanvasTexture(grain.bump);
      bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
      bump.anisotropy = map.anisotropy;
      const side = new THREE.CanvasTexture(grain.color);
      side.colorSpace = THREE.SRGBColorSpace;
      side.wrapS = side.wrapT = THREE.RepeatWrapping;
      side.repeat.set(1 / BOARD_W, 1 / BOARD_W);
      made[name] = { map, bump, side };
    }
    const m = made[name];
    topMaterial.map = m.map;
    topMaterial.bumpMap = m.bump;
    sideMaterial.map = m.side;
    sideMaterial.color.setRGB(...wood.side);
    topMaterial.needsUpdate = sideMaterial.needsUpdate = true;
    wake();
  }

  // ---- Stones ----
  // A flattened ball cut across the middle. The top half is black and the bottom half white, so
  // turning the stone over shows the other color
  // A real stone is not an ellipse. It has a rounded edge, and a face that swells up from it in one
  // smooth curve. Here each half is that profile turned around the stone's axis: a quarter-ish
  // circle for the rim, then a larger sphere that meets it exactly, so there is no crease
  const FACE_ANGLE = 68 * Math.PI / 180; // where the rim hands over to the face
  const K = (1 - Math.sin(FACE_ANGLE)) / Math.cos(FACE_ANGLE);
  const RIM = (T - K * R) / (1 - K); // radius of the rounded edge, from the thickness wanted
  const PROFILE = (() => {
    const points = [];
    for (let i = 0; i <= 14; i++) { // the rim, from the edge up to where the face starts
      const t = FACE_ANGLE * i / 14;
      points.push(new THREE.Vector2(R - RIM + RIM * Math.cos(t), RIM * Math.sin(t)));
    }
    const edgeX = R - RIM + RIM * Math.cos(FACE_ANGLE), edgeY = RIM * Math.sin(FACE_ANGLE);
    const face = edgeX / Math.cos(FACE_ANGLE), centerY = edgeY - face * Math.sin(FACE_ANGLE);
    for (let i = 1; i <= 18; i++) { // the face, up to the middle
      const s = FACE_ANGLE + (Math.PI / 2 - FACE_ANGLE) * i / 18;
      points.push(new THREE.Vector2(face * Math.cos(s), centerY + face * Math.sin(s)));
    }
    return points;
  })();
  // LatheGeometry wants the points running upward, so the lower half is the same curve mirrored
  const halves = [
    new THREE.LatheGeometry(PROFILE, 72),
    new THREE.LatheGeometry(PROFILE.map(p => new THREE.Vector2(p.x, -p.y)).reverse(), 72),
  ];
  // Slate and shell: dark slate with a soft sheen, and shell that is cream, not white
  const PAINT = {
    b: { color: '#1b1c1e', roughness: 0.38, clearcoat: 0.55, clearcoatRoughness: 0.24 },
    w: { color: '#d0c8b4', roughness: 0.48, clearcoat: 0.18, clearcoatRoughness: 0.35 },
  };
  const MATERIALS = { b: new THREE.MeshPhysicalMaterial(PAINT.b), w: new THREE.MeshPhysicalMaterial(PAINT.w) };
  const GHOST_MATERIALS = {
    b: new THREE.MeshPhysicalMaterial({ ...PAINT.b, transparent: true, opacity: 0.5, depthWrite: false }),
    w: new THREE.MeshPhysicalMaterial({ ...PAINT.w, transparent: true, opacity: 0.55, depthWrite: false }),
  };

  function stoneMesh(materials, shadows) {
    const group = new THREE.Group();
    [['b', halves[0]], ['w', halves[1]]].forEach(([color, geometry]) => {
      const mesh = new THREE.Mesh(geometry, materials[color]);
      mesh.castShadow = shadows;
      group.add(mesh);
    });
    return group;
  }

  const UP = { b: new THREE.Quaternion(), w: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI) };
  const place = i => new THREE.Vector3(((i % SIZE) - HALF), 0, (Math.floor(i / SIZE) - HALF));
  // How high the middle of a stone has to be, tilted by `a`, so its lowest edge just clears the board
  const clearance = a => {
    const s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a));
    let lowest = 0;
    for (const p of PROFILE) lowest = Math.max(lowest, p.x * s + p.y * c);
    return lowest + 0.01;
  };

  // A stone lying still is one color all the way round. Its underside only shows its other color
  // while it is turning over. Otherwise the rim shows a thin line of the color underneath
  function paint(group, materials, colors) {
    group.children[0].material = materials[colors[0]];
    group.children[1].material = materials[colors[1]];
  }
  const solid = (group, color, materials = MATERIALS) => paint(group, materials, [color, color]);

  const stones = new Map(); // crossing -> { group, color }
  function setSide(stone, color) {
    stone.color = color;
    solid(stone.group, color);
    stone.group.quaternion.copy(UP[color]);
    stone.group.position.y = T;
    stone.group.scale.setScalar(1);
  }
  function makeStone(color, i) {
    const stone = { group: stoneMesh(MATERIALS, true), color };
    const p = place(i);
    stone.group.position.set(p.x, T, p.z);
    setSide(stone, color);
    scene.add(stone.group);
    return stone;
  }

  const ghost = stoneMesh(GHOST_MATERIALS, false);
  ghost.visible = false;
  scene.add(ghost);
  // The ring that shows where the keyboard is
  const cursor = new THREE.Mesh(
    new THREE.RingGeometry(R * 0.95, R * 1.1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#e2a06c', transparent: true, opacity: 0.95, depthTest: false }));
  cursor.position.y = 0.02; cursor.renderOrder = 5; cursor.visible = false;
  scene.add(cursor);

  // ---- Animation ----
  // Each is { t0, dur, step(s), land() }: step is called with how far along it is, 0 to 1, and
  // once more with exactly 1 when it ends. land() is what happens when it ends
  const anims = new Set();
  let frameId = 0;
  const wake = () => { if (!frameId) frameId = requestAnimationFrame(frame); };
  function start(delay, dur, step, land) {
    anims.add({ t0: performance.now() + delay, dur, step, land });
    wake();
  }
  function frame(now) {
    frameId = 0;
    for (const a of [...anims]) {
      const s = (now - a.t0) / a.dur;
      if (s < 0) continue;
      if (s >= 1) { a.step(1); anims.delete(a); if (a.land) a.land(); }
      else a.step(s);
    }
    renderer.render(scene, camera);
    if (anims.size) wake();
  }
  // Ends everything that's moving where it was going, without the sounds
  function finishAll() {
    for (const a of anims) a.step(1);
    anims.clear();
  }
  const easeInOut = s => (s < 0.5 ? 4 * s * s * s : 1 - Math.pow(-2 * s + 2, 3) / 2);

  const turn = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0);
  // `source` is the crossing the flip is traveling from, so the stone turns across that line, like
  // dominoes falling away from it
  function flip(stone, i, to, delay, source, ring) {
    const from = stone.color, group = stone.group, base = UP[from];
    let axis = axisX;
    if (source !== undefined && source !== i) {
      const dx = (i % SIZE) - (source % SIZE), dz = Math.floor(i / SIZE) - Math.floor(source / SIZE);
      axis = new THREE.Vector3(-dz, 0, dx).normalize();
    }
    stone.color = to;
    start(delay, TIME.flip, s => {
      if (s >= 1) { setSide(stone, to); return; }
      paint(group, MATERIALS, ['b', 'w']); // both faces show while it turns
      const angle = Math.PI * easeInOut(s);
      group.quaternion.copy(turn.setFromAxisAngle(axis, angle).multiply(base));
      group.position.y = clearance(angle) + TIME.pop * Math.sin(Math.PI * s);
    }, () => Sound.flip(ring));
  }

  function drop(stone) {
    const group = stone.group;
    group.position.y = T + TIME.dropHeight;
    start(0, TIME.drop, s => {
      group.position.y = T + TIME.dropHeight * (1 - s * s);
    }, () => {
      Sound.place();
      start(0, TIME.bounce, s => { group.position.y = T + 0.035 * Math.sin(Math.PI * s); });
    });
  }

  function leave(stone) {
    const group = stone.group;
    start(0, 150, s => {
      group.scale.setScalar(Math.max(0.001, 1 - s));
      group.position.y = T + 0.4 * s;
      if (s >= 1) scene.remove(group);
    });
  }

  // Shows the board `board` (and its stones, which stay where they are if they can). `motion` says
  // what just happened, so it can be shown: placed (the new stone), flipped (the stones that turned),
  // ripple (a Map from a flipped crossing to how many steps from the new stone it is, for the rules
  // where the flip travels). It returns how long it'll take, in ms
  function apply(board, motion = {}) {
    finishAll();
    const animate = !still.matches;
    const flipped = new Set(motion.flipped || []);
    const source = motion.placed ?? motion.source;
    let end = 0;

    for (const [i, stone] of [...stones]) {
      if (board[i]) continue;
      stones.delete(i);
      if (animate) { leave(stone); end = Math.max(end, 150); } else scene.remove(stone.group);
    }
    board.forEach((color, i) => {
      if (!color) return;
      const stone = stones.get(i);
      if (i === motion.placed) {
        if (stone) scene.remove(stone.group);
        const fresh = makeStone(color, i);
        stones.set(i, fresh);
        if (animate) { drop(fresh); end = Math.max(end, TIME.drop + TIME.bounce); } else Sound.place();
      } else if (!stone) {
        stones.set(i, makeStone(color, i));
      } else if (stone.color !== color) {
        if (flipped.has(i) && animate) {
          const ring = motion.ripple ? Math.min(motion.ripple.get(i) - 1, TIME.rings) : 0;
          const delay = (motion.placed !== undefined ? TIME.drop : 0) + ring * TIME.ripple;
          flip(stone, i, color, delay, source, ring + 1);
          end = Math.max(end, delay + TIME.flip);
        } else {
          setSide(stone, color);
        }
      }
    });
    wake();
    return end;
  }

  // A new board with nothing moving: a level starting, or restarting
  function setBoard(board) {
    finishAll();
    for (const stone of stones.values()) scene.remove(stone.group);
    stones.clear();
    board.forEach((color, i) => { if (color) stones.set(i, makeStone(color, i)); });
    wake();
  }

  // Every stone hops, starting from `from` and spreading out
  function celebrate(from) {
    if (still.matches) return;
    const c = place(from);
    for (const [i, stone] of stones) {
      const p = place(i), group = stone.group;
      start(Math.hypot(p.x - c.x, p.z - c.z) * 70, 380, s => {
        group.position.y = T + 0.24 * Math.sin(Math.PI * s);
      });
    }
  }

  // ---- The camera ----
  // Fits the whole board in whatever shape the window is, looking down at it from the front
  function fit() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = Math.tan(THREE.MathUtils.degToRad(LOOK.fov) / 2);
    const across = (BOARD_W / 2 * 1.05) / (half * camera.aspect);
    const down = (BOARD_W / 2 * Math.cos(LOOK.tilt) * 1.05 + 0.6) / half;
    const d = Math.max(across, down) + BOARD_W * 0.18;
    camera.position.set(0, d * Math.cos(LOOK.tilt), d * Math.sin(LOOK.tilt));
    camera.lookAt(0, -0.1, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    wake();
  }
  // A level can be a bigger board. This makes the board for `SIZE` (set it first, in rules.js), and
  // moves the light back so the shadows still reach across it
  let shownSize = SIZE;
  function setSize() {
    if (shownSize === SIZE) return;
    shownSize = SIZE;
    HALF = (SIZE - 1) / 2;
    BOARD_W = SIZE - 1 + 2 * LOOK.margin;
    const f = BOARD_W / BOARD_9;
    sun.position.set(-4.5 * f, 6.5 * f, 3.4 * f);
    Object.assign(sun.shadow.camera, { left: -8 * f, right: 8 * f, top: 8 * f, bottom: -8 * f, far: 30 * f });
    sun.shadow.camera.updateProjectionMatrix();
    buildSlab();
    for (const m of Object.values(made)) { m.map.dispose(); m.bump.dispose(); m.side.dispose(); }
    made = {};
    setLook(look);
    fit();
  }
  setLook(look);
  new ResizeObserver(fit).observe(canvas);
  fit();

  // ---- The pointer ----
  const ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3(), point = new THREE.Vector2();
  // Which crossing is under this spot on the screen, or -1
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    point.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(point, camera);
    if (!ray.ray.intersectPlane(floor, hit)) return -1;
    const col = Math.round(hit.x + HALF), row = Math.round(hit.z + HALF);
    return col < 0 || col >= SIZE || row < 0 || row >= SIZE ? -1 : row * SIZE + col;
  }

  // A faint stone, showing where the next one would go
  function hover(i, color) {
    ghost.visible = i >= 0 && !!color;
    if (ghost.visible) {
      const p = place(i);
      ghost.position.set(p.x, T, p.z);
      ghost.quaternion.copy(UP[color]);
      solid(ghost, color, GHOST_MATERIALS);
    }
    wake();
  }
  function showCursor(i) {
    cursor.visible = i >= 0;
    if (i >= 0) {
      const p = place(i);
      cursor.position.set(p.x, 0.02, p.z);
    }
    wake();
  }

  return { apply, setBoard, setSize, setLook, get look() { return look; }, celebrate, pick, hover, showCursor, get busyStones() { return anims.size; }, TIME,
           debug: { stones, camera, scene, renderer } };
})();
