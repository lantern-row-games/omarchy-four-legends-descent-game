const { clamp, lerp, damp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const DARK = PALETTE.mode === 'dark';
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

// ---- Building ------------------------------------------------------------------------------------
const chance = i => {
  const v = Math.sin(i * 127.1) * 43758.5;
  return v - Math.floor(v);
};

const matte = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });
const glowing = color => new THREE.MeshBasicMaterial({ color });
const dusky = (color, amount) => mix(PALETTE.background, color, DARK ? amount : Math.min(1, amount * 1.5));
const shape = points => new THREE.Shape(points.map(p => new THREE.Vector2(...p)));
function put(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const solid = (parent, geometry, material, x, y, z, sx, sy = sx, sz = sx) => {
  const m = put(parent, geometry, material, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
};

const px = x => x - (W - 1) / 2;
const pz = y => y - (H - 1) / 2;
const spot = (x, y, up = 0) => new THREE.Vector3(px(x), up, pz(y));
const css = color => `#${new THREE.Color(color).getHexString()}`;
function paint(brush) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  brush(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function lavaPaint(ink) {
  // dark crust, cracked over the glow
  ink.fillStyle = css(mix(PALETTE.orange, PALETTE.yellow, 0.35));
  ink.fillRect(0, 0, 128, 128);
  ink.fillStyle = css(mix(PALETTE.red, '#000000', 0.72));
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      ink.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU;
        const r = 11 + chance(x * 9 + y * 31 + k) * 6;
        ink.lineTo(x * 32 + 16 + (y % 2) * 8 - 4 + Math.cos(a) * r, y * 32 + 16 + Math.sin(a) * r);
      }
      ink.fill();
    }
}

function markPaint(ink) {
  // a warning: bright edge, slanted bars
  const loud = css(mix(PALETTE.red, DARK ? '#ffffff' : '#000000', DARK ? 0.3 : 0.05));
  ink.save();
  ink.beginPath();
  ink.rect(8, 8, 112, 112);
  ink.clip();
  ink.globalAlpha = 0.3;
  ink.fillStyle = loud;
  ink.fillRect(0, 0, 128, 128);
  ink.globalAlpha = 0.85;
  ink.strokeStyle = loud;
  ink.lineWidth = 11;
  for (let k = -128; k < 128; k += 32) {
    ink.beginPath();
    ink.moveTo(k, 128);
    ink.lineTo(k + 128, 0);
    ink.stroke();
  }
  ink.restore();
  ink.strokeStyle = loud;
  ink.lineWidth = 9;
  ink.strokeRect(9, 9, 110, 110);
}

let bolt;
let shapes;
let surfaces;
let hall;
let lavas = [];
let flames = [];
let bumps = new Map();
let axes = [];
let dots;
let marks = [];
let embers;
let motes;
let stepRing;
let eyeRing;
function materials() {
  const flat = geometry => geometry.rotateX(-Math.PI / 2);
  shapes = {
    cone: new THREE.ConeGeometry(1, 1, 7),
    ball: new THREE.IcosahedronGeometry(1, 1),
    smooth: new THREE.SphereGeometry(1, 16, 12),
    box: new THREE.BoxGeometry(1, 1, 1),
    rod: new THREE.CylinderGeometry(1, 1, 1, 12),
    stone: new THREE.DodecahedronGeometry(1, 0),
    thorn: new THREE.ConeGeometry(0.22, 0.8, 4),
    robe: new THREE.LatheGeometry(
      [
        [0, 0],
        [0.3, 0],
        [0.27, 0.12],
        [0.19, 0.42],
        [0.22, 0.56],
        [0.12, 0.66],
        [0, 0.68],
      ].map(p => new THREE.Vector2(...p)),
      14,
    ),
    dome: new THREE.SphereGeometry(0.165, 14, 8, 0, TAU, 0, Math.PI / 2),
    cape: new THREE.CylinderGeometry(0.17, 0.33, 0.62, 10, 1, true, Math.PI * 0.6, Math.PI * 0.8),
    bow: new THREE.TorusGeometry(0.3, 0.025, 6, 18, Math.PI * 1.1),
    ring: new THREE.TorusGeometry(0.36, 0.055, 10, 32).rotateX(Math.PI / 2),
    halo: flat(new THREE.RingGeometry(0.4, 0.47, 32)),
    blade: new THREE.ExtrudeGeometry(
      shape([
        [0, 0.1],
        [0.12, 0.13],
        [0.3, 0.28],
        [0.36, 0.02],
        [0.3, -0.24],
        [0.12, -0.08],
        [0, -0.06],
      ]),
      { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 },
    ),
    mark: flat(new THREE.PlaneGeometry(0.92, 0.92)),
    tile: new THREE.BoxGeometry(0.96, 0.3, 0.96),
  };
  surfaces = {
    steel: new THREE.MeshStandardMaterial({ color: mix(PALETTE.foreground, '#ffffff', 0.6), roughness: 0.3, metalness: 0.35 }),
    gold: new THREE.MeshStandardMaterial({
      color: mix(PALETTE.yellow, '#ffffff', 0.1),
      roughness: 0.3,
      metalness: 0.4,
      emissive: PALETTE.yellow,
      emissiveIntensity: 0.3,
    }),
    hero: matte(PALETTE.accent, { emissive: PALETTE.accent, emissiveIntensity: 0.25, side: THREE.DoubleSide }),
    trim: matte(mix(PALETTE.accent, '#000000', 0.45)),
    skin: matte(mix(mix(PALETTE.orange, '#ffffff', 0.55), PALETTE.yellow, 0.15), { flatShading: false }),
    wood: matte(dusky(PALETTE.orange, 0.55)),
    dark: matte(mix(PALETTE.background, '#000000', DARK ? 0.35 : 0.6)),
    bone: matte(mix(PALETTE.foreground, '#ffffff', 0.45)),
    grave: matte(mix(PALETTE.cyan, PALETTE.background, 0.25)),
    fur: matte(mix(PALETTE.muted, PALETTE.foreground, 0.3)),
    moss: matte(mix(PALETTE.green, PALETTE.background, 0.3)),
    shield: matte(PALETTE.magenta, { emissive: PALETTE.magenta, emissiveIntensity: 0.15 }),
    scale: matte(mix(PALETTE.green, PALETTE.background, 0.15)),
    spine: matte(mix(PALETTE.green, '#000000', 0.55)),
    eye: glowing(PALETTE.red),
    glare: glowing(PALETTE.yellow),
    marsh: matte(mix(PALETTE.cyan, PALETTE.background, 0.45)),
    glow: glowing(PALETTE.green),
    giant: matte(mix(PALETTE.orange, PALETTE.background, 0.25)),
    lava: new THREE.MeshBasicMaterial({ map: paint(lavaPaint) }),
    crust: matte(mix(PALETTE.background, '#000000', DARK ? 0.4 : 0.7)),
    flame: glowing(mix(PALETTE.yellow, PALETTE.orange, 0.4)),
    bump: matte(PALETTE.yellow, { emissive: PALETTE.yellow, emissiveIntensity: 0.55 }),
    cap: matte(mix(PALETTE.foreground, '#ffffff', 0.5)),
    arc: glowing(mix(PALETTE.cyan, '#ffffff', 0.6)),
    mark: new THREE.MeshBasicMaterial({ map: paint(markPaint), transparent: true, depthWrite: false }),
  };
}

// Three looks for the nine worlds: green and stone above, cold halls below, fire at the bottom.
const LOOKS = [
  [PALETTE.green, PALETTE.foreground],
  [PALETTE.blue, PALETTE.cyan],
  [PALETTE.red, PALETTE.orange],
];
function drawFloor() {
  if (hall) scrap(hall);
  hall = new THREE.Group();
  scene.add(hall);
  lavas = [];
  flames = [];
  bumps = new Map();
  const [tint, trim] = LOOKS[Math.min(2, Math.floor((g.floor - 1) / 3))];
  const floors = [0.2, 0.25, 0.3].map(k => matte(dusky(tint, g.floor > 6 ? k * 0.5 : k)));
  const stone = matte(dusky(mix(trim, PALETTE.foreground, 0.5), 0.42));
  const high = matte(dusky(mix(trim, PALETTE.foreground, 0.5), 0.58));
  const deep = matte(dusky(tint, 0.12));
  const glow = glowing(mix(tint, DARK ? '#ffffff' : '#000000', 0.2));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const kind = g.tiles[y * W + x];
      const n = k => chance((y * W + x) * 7 + k + g.floor * 31);
      if (kind === 'fire') {
        put(hall, shapes.tile, surfaces.crust, px(x), -0.42, pz(y), false);
        const l = put(hall, shapes.mark, surfaces.lava, px(x), -0.14, pz(y), false);
        lavas.push(l);
        for (let k = 0; k < 3; k++)
          solid(
            hall,
            shapes.stone,
            surfaces.crust,
            px(x) + n(k) * 0.7 - 0.35,
            -0.13,
            pz(y) + n(k + 4) * 0.7 - 0.35,
            0.07 + n(k + 8) * 0.06,
          );
        continue;
      }
      put(hall, shapes.tile, floors[Math.floor(n(1) * 3)], px(x), -0.15 - n(2) * 0.02, pz(y), false);
      if (kind === 'pillar') {
        solid(hall, shapes.box, stone, px(x), 0.08, pz(y), 0.9, 0.16, 0.9);
        solid(hall, shapes.rod, high, px(x), 0.55, pz(y), 0.33, 0.8, 0.33);
        solid(hall, shapes.box, stone, px(x), 1, pz(y), 0.86, 0.18, 0.86);
        solid(hall, shapes.box, glow, px(x), 0.55, pz(y) + 0.33, 0.07, 0.4, 0.03);
      }
      if (kind === 'bumper') {
        const b = new THREE.Group();
        b.position.set(px(x), 0, pz(y));
        hall.add(b);
        solid(b, shapes.rod, surfaces.dark, 0, 0.14, 0, 0.36, 0.28, 0.36);
        put(b, shapes.ring, surfaces.bump, 0, 0.3, 0);
        solid(b, shapes.smooth, surfaces.cap, 0, 0.34, 0, 0.3, 0.16, 0.3);
        solid(b, shapes.smooth, surfaces.bump, 0, 0.48, 0, 0.09);
        b.userData.pop = 0;
        bumps.set(y * W + x, b);
      }
    }
  // The walls, with shields and torches, and rock running off into the dark.
  const side = (x, z, w, d, h) => {
    solid(hall, shapes.box, stone, x, h / 2 - 0.3, z, w, h, d);
    solid(hall, shapes.box, high, x, h - 0.26, z, w + 0.12, 0.12, d + 0.12);
  };
  side(0, -H / 2 - 0.35, W + 1.4, 0.7, 1.7);
  side(0, H / 2 + 0.25, W + 1.4, 0.5, 0.55);
  for (const s of [-1, 1]) side(s * (W / 2 + 0.35), 0, 0.7, H, 1.1);
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.95;
    const z = -H / 2 + 0.06;
    if (g.floor === 9 && Math.abs(i - 3) < 1) continue;
    if (i % 2) {
      const s = solid(hall, shapes.rod, [surfaces.trim, surfaces.shield, surfaces.moss][i % 3], x, 0.78, z, 0.3, 0.07, 0.3);
      s.rotation.x = Math.PI / 2;
      solid(hall, shapes.smooth, surfaces.gold, x, 0.78, z + 0.05, 0.09);
    } else {
      solid(hall, shapes.rod, surfaces.wood, x, 0.7, z + 0.05, 0.045, 0.5, 0.045).rotation.x = 0.25;
      const f = solid(hall, shapes.cone, surfaces.flame, x, 1.13, z + 0.12, 0.1, 0.34, 0.1);
      flames.push(f);
    }
  }
  const rock = new THREE.InstancedMesh(shapes.stone, deep, 150);
  const o = new THREE.Object3D();
  for (let i = 0; i < 150; i++) {
    const a = chance(i + 5) * TAU;
    const r = 1 + chance(i + 90) * 1.1;
    o.position.set(Math.cos(a) * (W / 2 + 2.3) * r, -1.2 - chance(i) * 0.8, Math.sin(a) * (H / 2 + 2.4) * r);
    o.rotation.set(i, i * 2, 0);
    o.scale.setScalar(0.7 + chance(i + 200) * 1.3);
    o.updateMatrix();
    rock.setMatrixAt(i, o.matrix);
  }
  hall.add(rock);
  motes.material.color.copy(mix(tint, DARK ? '#ffffff' : '#000000', 0.3));
  if (g.floor > 6)
    for (const s of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const l = put(hall, shapes.mark, surfaces.lava, s * (W / 2 + 1.6 + chance(i) * 2), -0.75, (i - 2.5) * 1.8, false);
        l.scale.set(1.2 + chance(i + 3), 1, 1.5);
        lavas.push(l);
      }
  fuse(hall, new Set([...lavas, ...flames, ...bumps.values()]));
  for (const b of bumps.values()) fuse(b);
}

function buildAxe(parent = scene) {
  const axe = new THREE.Group();
  const spin = new THREE.Group();
  const kind = me().weapon;
  axe.add(spin);
  axe.visible = false;
  axe.userData.spin = spin;
  axe.userData.kind = kind;
  parent.add(axe);
  if (kind === 'sword') {
    solid(spin, shapes.box, surfaces.steel, 0, 0.12, 0, 0.09, 0.72, 0.03);
    solid(spin, shapes.cone, surfaces.steel, 0, 0.53, 0, 0.05, 0.12, 0.02);
    solid(spin, shapes.box, surfaces.gold, 0, -0.26, 0, 0.32, 0.06, 0.07);
    solid(spin, shapes.rod, surfaces.wood, 0, -0.37, 0, 0.03, 0.2, 0.03);
    solid(spin, shapes.smooth, surfaces.gold, 0, -0.48, 0, 0.05);
    return axe;
  }
  if (kind === 'shield') {
    solid(spin, shapes.rod, surfaces.gold, 0, 0, 0, 0.32, 0.05, 0.32).rotation.x = Math.PI / 2;
    solid(spin, shapes.rod, surfaces.steel, 0, 0, 0, 0.26, 0.09, 0.26).rotation.x = Math.PI / 2;
    solid(spin, shapes.smooth, surfaces.gold, 0, 0, 0, 0.09);
    return axe;
  }
  solid(spin, shapes.rod, surfaces.wood, 0, 0, 0, 0.035, 0.75, 0.035);
  for (const s of [1, -1]) {
    const b = put(spin, shapes.blade, surfaces.steel, 0, 0.24, -0.02);
    b.scale.x = s;
  }
  solid(spin, shapes.smooth, surfaces.gold, 0, 0.4, 0, 0.05);
  axe.visible = false;
  axe.userData.spin = spin;
  parent.add(axe);
  return axe;
}

function man(parent, cloth, trim, head, k = 1) {
  const person = new THREE.Group();
  person.scale.setScalar(k);
  parent.add(person);
  put(person, shapes.robe, cloth);
  solid(person, shapes.rod, trim, 0, 0.3, 0, 0.235, 0.07, 0.235);
  solid(person, shapes.smooth, head, 0, 0.8, 0, 0.145);
  return person;
}

const horns = (person, material, size = 1) => {
  for (const e of [-1, 1])
    solid(person, shapes.cone, material, e * 0.19, 0.95, 0, 0.04 * size, 0.2 * size, 0.04 * size).rotation.z = -e * 0.5;
};

function figure(kind) {
  const body = new THREE.Group();
  if (kind === 'hero') {
    const person = man(body, surfaces.hero, surfaces.trim, surfaces.skin, 1.12);
    put(person, shapes.dome, surfaces.steel, 0, 0.82, 0);
    if (!g.who) horns(person, surfaces.gold);
    if (g.who === 1) solid(person, shapes.rod, surfaces.gold, 0, 0.9, 0, 0.175, 0.07, 0.175);
    if (g.who === 2) {
      solid(person, shapes.box, surfaces.eye, 0, 1.03, -0.03, 0.06, 0.2, 0.36);
      for (const e of [-1, 1]) solid(person, shapes.cone, surfaces.bone, e * 0.2, 0.92, -0.05, 0.05, 0.22, 0.03).rotation.z = -e * 0.9;
    }
    if (g.who === 3) {
      solid(person, shapes.rod, surfaces.fur, 0, 0.84, 0, 0.19, 0.08, 0.19);
      solid(person, shapes.cone, surfaces.gold, 0, 1.03, 0.05, 0.05, 0.16, 0.09);
    }
    put(person, shapes.cape, surfaces.gold, 0, 0.34, -0.03);
    solid(person, shapes.rod, surfaces.trim, -0.24, 0.42, 0.15, 0.2, 0.05, 0.2).rotation.x = Math.PI / 2;
    solid(person, shapes.smooth, surfaces.gold, -0.24, 0.42, 0.19, 0.06);
  }
  if (kind === 'draugr') {
    const person = man(body, surfaces.grave, surfaces.dark, surfaces.bone);
    put(person, shapes.dome, surfaces.dark, 0, 0.84, -0.02);
    for (const e of [-1, 1]) solid(person, shapes.smooth, surfaces.eye, e * 0.055, 0.81, 0.13, 0.03);
    solid(person, shapes.box, surfaces.steel, 0.3, 0.6, 0.12, 0.06, 0.55, 0.03).rotation.z = -0.3;
  }
  if (kind === 'archer') {
    const person = man(body, surfaces.bone, surfaces.dark, surfaces.bone, 0.95);
    for (const e of [-1, 1]) solid(person, shapes.smooth, surfaces.eye, e * 0.055, 0.82, 0.13, 0.03);
    solid(person, shapes.cone, surfaces.dark, 0, 1, -0.02, 0.19, 0.3, 0.19);
    put(person, shapes.bow, surfaces.wood, 0.16, 0.48, 0.24).rotation.z = -Math.PI * 0.55;
    solid(person, shapes.rod, surfaces.steel, 0, 0.5, 0.3, 0.015, 0.5, 0.015).rotation.x = Math.PI / 2;
  }
  if (kind === 'shield') {
    const person = man(body, surfaces.shield, surfaces.dark, surfaces.bone, 1.05);
    put(person, shapes.dome, surfaces.steel, 0, 0.82, 0);
    solid(person, shapes.rod, surfaces.steel, 0, 0.42, 0.28, 0.33, 0.06, 0.33).rotation.x = Math.PI / 2;
    solid(person, shapes.rod, surfaces.shield, 0, 0.42, 0.31, 0.25, 0.06, 0.25).rotation.x = Math.PI / 2;
    solid(person, shapes.smooth, surfaces.steel, 0, 0.42, 0.35, 0.09);
  }
  if (kind === 'wolf') {
    solid(body, shapes.ball, surfaces.fur, 0, 0.34, -0.05, 0.19, 0.2, 0.38);
    solid(body, shapes.ball, surfaces.fur, 0, 0.5, 0.3, 0.16, 0.16, 0.18);
    solid(body, shapes.cone, surfaces.fur, 0, 0.46, 0.5, 0.08, 0.24, 0.08).rotation.x = Math.PI / 2;
    for (const e of [-1, 1]) {
      solid(body, shapes.cone, surfaces.dark, e * 0.09, 0.68, 0.26, 0.05, 0.16, 0.04);
      solid(body, shapes.smooth, surfaces.eye, e * 0.08, 0.54, 0.43, 0.028);
      for (const z of [-0.28, 0.16]) solid(body, shapes.rod, surfaces.fur, e * 0.11, 0.13, z, 0.045, 0.28, 0.045);
    }
    solid(body, shapes.cone, surfaces.fur, 0, 0.46, -0.48, 0.08, 0.42, 0.08).rotation.x = -1.1;
  }
  if (kind === 'troll') {
    solid(body, shapes.ball, surfaces.moss, 0, 0.55, 0, 0.42, 0.5, 0.36);
    solid(body, shapes.ball, surfaces.moss, 0, 1.05, 0.12, 0.25, 0.23, 0.24);
    for (const e of [-1, 1]) {
      solid(body, shapes.ball, surfaces.moss, e * 0.42, 0.5, 0.12, 0.14, 0.36, 0.15);
      solid(body, shapes.cone, surfaces.bone, e * 0.1, 1, 0.34, 0.035, 0.16, 0.035);
      solid(body, shapes.smooth, surfaces.eye, e * 0.1, 1.12, 0.33, 0.035);
    }
    solid(body, shapes.rod, surfaces.wood, 0.52, 0.6, 0.3, 0.1, 0.9, 0.1).rotation.x = 0.5;
    solid(body, shapes.stone, surfaces.fur, 0.52, 1, 0.52, 0.2);
  }
  if (kind === 'grendel') {
    solid(body, shapes.ball, surfaces.marsh, 0, 0.62, -0.02, 0.4, 0.5, 0.36);
    solid(body, shapes.ball, surfaces.marsh, 0, 1.08, 0.2, 0.25, 0.22, 0.25);
    for (const e of [-1, 1]) {
      solid(body, shapes.smooth, surfaces.glow, e * 0.1, 1.13, 0.4, 0.055);
      solid(body, shapes.ball, surfaces.marsh, e * 0.46, 0.62, 0.18, 0.12, 0.42, 0.13).rotation.x = -0.5;
      for (const k of [-1, 0, 1]) solid(body, shapes.cone, surfaces.bone, e * 0.46 + k * 0.07, 0.3, 0.48, 0.028, 0.2, 0.028).rotation.x = 2;
      solid(body, shapes.rod, surfaces.marsh, e * 0.18, 0.12, 0, 0.1, 0.28, 0.1);
    }
    for (let i = 0; i < 6; i++)
      solid(body, shapes.cone, surfaces.spine, 0, 0.85 + 0.09 * i - (i > 3 ? 0.05 * i : 0), -0.36 + i * 0.05, 0.06, 0.24, 0.06).rotation.x =
        -0.8;
    for (const k of [-1, 1]) solid(body, shapes.cone, surfaces.bone, k * 0.07, 0.93, 0.4, 0.025, 0.12, 0.025).rotation.x = Math.PI;
  }
  if (kind === 'cyclops') {
    solid(body, shapes.ball, surfaces.giant, 0, 0.72, 0, 0.42, 0.5, 0.34);
    solid(body, shapes.rod, surfaces.wood, 0, 0.38, 0, 0.4, 0.24, 0.34);
    solid(body, shapes.ball, surfaces.giant, 0, 1.3, 0.05, 0.29, 0.27, 0.27);
    solid(body, shapes.smooth, surfaces.bone, 0, 1.33, 0.25, 0.14);
    solid(body, shapes.smooth, surfaces.eye, 0, 1.33, 0.35, 0.07);
    solid(body, shapes.cone, surfaces.bone, 0, 1.6, 0.05, 0.06, 0.2, 0.06);
    for (const e of [-1, 1]) {
      solid(body, shapes.ball, surfaces.giant, e * 0.48, 0.68, 0.08, 0.14, 0.38, 0.15);
      solid(body, shapes.rod, surfaces.giant, e * 0.18, 0.14, 0, 0.12, 0.3, 0.12);
    }
    solid(body, shapes.rod, surfaces.wood, 0.56, 0.7, 0.32, 0.09, 0.95, 0.09).rotation.x = 0.7;
  }
  if (kind === 'fafnir') {
    const point = new THREE.Vector3();
    const path = new THREE.CatmullRomCurve3(
      [
        [1.7, 0.2, 0.3],
        [0.9, 0.25, -0.35],
        [-0.6, 0.35, -0.3],
        [-1.35, 0.4, 0.1],
        [-0.7, 0.45, 0.6],
        [0.3, 0.6, 0.45],
        [0.6, 1, 0.1],
        [0.1, 1.35, 0],
        [0, 1.4, 0.45],
      ].map(p => new THREE.Vector3(...p)),
    );
    for (let i = 0; i < 54; i++) {
      const t = i / 53;
      const w = t < 0.6 ? lerp(0.08, 0.4, t / 0.6) : lerp(0.4, 0.24, (t - 0.6) / 0.4);
      path.getPointAt(t, point);
      solid(body, shapes.ball, surfaces.scale, point.x, point.y, point.z, w);
      if (i % 3 === 0 && i > 8) solid(body, shapes.thorn, surfaces.spine, point.x, point.y + w, point.z - 0.05, 0.3 + w * 0.5);
    }
    const head = new THREE.Group();
    head.position.copy(point);
    head.scale.setScalar(0.62);
    body.add(head);
    solid(head, shapes.ball, surfaces.scale, 0, 0, 0, 0.72, 0.55, 0.85);
    solid(head, shapes.rod, surfaces.scale, 0, -0.1, 0.85, 0.42, 1.1, 0.34).rotation.x = Math.PI / 2;
    for (const e of [-1, 1]) {
      solid(head, shapes.smooth, surfaces.glare, e * 0.42, 0.32, 0.5, 0.17);
      solid(head, shapes.smooth, surfaces.eye, e * 0.17, 0.14, 1.38, 0.09);
      solid(head, shapes.cone, surfaces.spine, e * 0.42, 0.55, -0.7, 0.15, 1.2, 0.15).rotation.x = -1;
    }
    for (let i = 0; i < 46; i++) {
      const a = chance(i) * TAU;
      const d = 0.9 + chance(i + 9) * 0.9;
      solid(
        body,
        shapes.rod,
        surfaces.gold,
        Math.cos(a) * d * 1.1,
        0.03 + chance(i + 4) * 0.08,
        Math.sin(a) * d * 0.55 + 0.1,
        0.1,
        0.03,
        0.1,
      );
    }
  }
  return body;
}

const ICON = {
  draugr: 'M4 1h8l2 4-2 5v4H4v-4L2 5zM5 5v2h2V5zM9 5v2h2V5z',
  archer: 'M4 1c8 2 8 12 0 14l1-2c4-2 4-8 0-10zM1 7h10V5l4 3-4 3V9H1z',
  wolf: 'M1 1l4 3h6l4-3-1 8-6 6-6-6z',
  shield: 'M8 0l7 3v5c0 4-4 7-7 8-3-1-7-4-7-8V3z',
  troll: 'M2 1h12v5h-4v9H6V6H2z',
  grendel: 'M1 1l2 6 2-5 2 5h2l2-5 2 5 2-6-1 11-6 4-6-4z',
  cyclops: 'M8 2c4 0 7 4 8 6-1 2-4 6-8 6s-7-4-8-6c1-2 4-6 8-6zM8 5a3 3 0 1 0 .01 0z',
  fafnir: 'M1 9l3-7 2 3 2-5 2 5 2-3 3 7-4 6H5z',
};

const views = new Map(); // what is on screen for each foe, and 'hero': it lags g while things are acted out
function addView(being) {
  const hero = being === g.hero;
  const id = hero ? 'hero' : being.id;
  const group = new THREE.Group();
  const body = fuse(figure(hero ? 'hero' : being.kind));
  group.position.copy(spot(being.x, hero || being.kind !== 'fafnir' ? being.y : 0.4));
  group.add(body);
  scene.add(group);
  const held = hero ? buildAxe(body) : null;
  if (held) {
    held.position.set(0.36, 0.62, 0.12);
    held.rotation.z = -0.3;
    held.scale.setScalar(1.15);
  }
  const view = { group, body, hero, held, kind: being.kind, hp: being.hp, jolt: 0, face: hero ? Math.PI : 0, squash: 0 };
  body.rotation.y = view.face;
  if (!hero) {
    view.tag = document.createElement('div');
    view.tag.className = 'tag';
    view.tag.innerHTML = `<svg viewBox="0 0 16 16"><path fill-rule="evenodd" d="${ICON[being.kind]}"/></svg><b></b>`;
    view.tag.querySelector('b').textContent = being.hp;
    $('tags').append(view.tag);
  }
  views.set(id, view);
}

function dropView(id) {
  const view = views.get(id);
  if (!view) return;
  scrap(view.group);
  view.tag?.remove();
  views.delete(id);
}

function syncViews() {
  for (const id of [...views.keys()]) dropView(id);
  addView(g.hero);
  g.foes.forEach(addView);
  hpShown = g.hp;
}

const SPARKS = 240;
const sparkAt = new Float32Array(SPARKS * 3).fill(-50);
const sparkTint = new Float32Array(SPARKS * 3);
const sparks = Array.from({ length: SPARKS }, () => ({ life: 0, v: new THREE.Vector3() }));
let sparkNext = 0;
let hpShown = 6;
function burst(p, color, count = 14, speed = 3) {
  const tint = new THREE.Color(color);
  for (let n = 0; n < count; n++) {
    const i = sparkNext++ % SPARKS;
    const a = Math.random() * TAU;
    const up = Math.random();
    sparks[i].life = 0.4 + Math.random() * 0.4;
    sparks[i].v.set(Math.cos(a) * speed * (1 - up * 0.5), up * speed * 1.3, Math.sin(a) * speed * (1 - up * 0.5));
    sparkAt.set([p.x, p.y + 0.4, p.z], i * 3);
    tint.toArray(sparkTint, i * 3);
  }
  embers.geometry.attributes.color.needsUpdate = true;
}

function build() {
  scene.fog.near = 17;
  scene.fog.far = 32;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8 });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.02;
  sun.position.set(-5, 14, 7);
  materials();
  const cloud = (count, size, colors) => {
    const e = new THREE.BufferGeometry();
    e.setAttribute('position', new THREE.BufferAttribute(count, 3));
    if (colors) e.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const p = new THREE.Points(e, new THREE.PointsMaterial({ size, vertexColors: !!colors, transparent: true }));
    p.frustumCulled = false;
    scene.add(p);
    return p;
  };
  embers = cloud(sparkAt, 0.11, sparkTint);
  const up = new Float32Array(120 * 3);
  for (let i = 0; i < 120; i++) up.set([(chance(i) - 0.5) * 18, chance(i + 200) * 4, (chance(i + 400) - 0.5) * 12], i * 3);
  motes = cloud(up, 0.05);
  motes.material.opacity = 0.6;
  buildGlow(0.5, 0.68);
  const row = (id, names, act) =>
    $(id).replaceChildren(
      ...names.map((name, n) => {
        const b = document.createElement('button');
        b.textContent = name;
        b.onclick = () => act(n);
        return b;
      }),
    );
  row(
    'legends',
    HEROES.map((h, n) => `${n + 1} ${say(`h${n}`)}`),
    chooseHero,
  );
  row(
    'levels',
    ['gentle', 'even', 'fierce'].map(l => say(l)),
    chooseLevel,
  );
  ['gentle', 'even', 'fierce'].forEach((l, n) => {
    $('levels').children[n].title = say(`${l}Says`);
  });
  bolt = put(scene, shapes.box, surfaces.arc, 0, -5, 0, false);
  dots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.06, 8, 6),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
    160,
  );
  dots.frustumCulled = false;
  scene.add(dots);
  for (let i = 0; i < W * H; i++) {
    const m = put(scene, shapes.mark, surfaces.mark, px(i % W), 0.02, pz(Math.floor(i / W)), false);
    m.visible = false;
    marks.push(m);
  }
  stepRing = put(scene, shapes.halo, glowing(mix(PALETTE.accent, DARK ? '#ffffff' : '#000000', 0.35)), 0, 0.03, 0, false);
  eyeRing = put(
    scene,
    new THREE.RingGeometry(0.58, 0.68, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2),
    glowing(mix(PALETTE.foreground, DARK ? '#ffffff' : '#000000', 0.6)),
    0,
    0.05,
    0,
    false,
  );
  eyeRing.visible = false;
  $('spots').replaceChildren(
    ...marks.map((_, i) => {
      const e = document.createElement('span');
      e.textContent = placeOf(i % W, Math.floor(i / W));
      return e;
    }),
  );
}

const homeEye = new THREE.Vector3(); // where the camera stands while a run goes on
function resized() {
  camera.clearViewOffset();
  fitCamera(W + 1.5, H + 1.5, { tilt: 1.02, target: [0, 0, 0], margin: Math.min(0.94, 1 - 58 / innerHeight) });
  homeEye.copy(camera.position);
  const pad = Math.min(24, innerHeight * 0.03);
  camera.setViewOffset(innerWidth, innerHeight, 0, pad, innerWidth, innerHeight);
  fitPixels();
  shadows(true);
  [...$('spots').children].forEach((e, i) => {
    const p = spot(i % W, Math.floor(i / W), 0.05)
      .add({ x: -0.45, y: 0, z: -0.45 })
      .project(camera);
    e.style.left = `${(((p.x + 1) / 2) * innerWidth).toFixed(1)}px`;
    e.style.top = `${(((1 - p.y) / 2) * innerHeight).toFixed(1)}px`;
  });
}
