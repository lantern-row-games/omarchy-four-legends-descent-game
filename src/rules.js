// The rules of Four Legends: Descent. No drawing in here, so all of it can be tested.
// Everything works on g, the run. build.mjs puts this file into index.html without the word `export`.

// ---- Rules: the floors ---------------------------------------------------------------------------
export const W = 13;
export const H = 9;
export const DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
// Who waits on each floor: one of these packs.
export const PACKS = [
  [
    ['draugr', 'draugr'],
    ['draugr', 'wolf'],
  ],
  [
    ['draugr', 'draugr', 'wolf'],
    ['wolf', 'wolf', 'draugr'],
    ['archer', 'draugr'],
  ],
  [
    ['grendel', 'draugr', 'wolf'],
    ['grendel', 'archer'],
  ],
  [
    ['shield', 'archer', 'draugr', 'draugr'],
    ['archer', 'archer', 'wolf'],
    ['shield', 'wolf', 'wolf', 'draugr'],
  ],
  [
    ['wolf', 'wolf', 'wolf', 'archer', 'shield'],
    ['shield', 'shield', 'archer', 'draugr'],
    ['troll', 'wolf', 'draugr'],
  ],
  [
    ['cyclops', 'archer', 'draugr', 'wolf'],
    ['cyclops', 'shield', 'wolf'],
  ],
  [
    ['shield', 'shield', 'archer', 'archer', 'wolf', 'draugr'],
    ['troll', 'archer', 'archer', 'wolf', 'wolf'],
  ],
  [
    ['troll', 'troll', 'archer', 'shield', 'wolf', 'wolf'],
    ['troll', 'shield', 'shield', 'archer', 'archer', 'draugr'],
  ],
  [
    ['fafnir', 'draugr'],
    ['fafnir', 'wolf'],
  ],
];
export const KIND = {
  draugr: { hp: 2, steps: 1, hit: 1, worth: 50 },
  wolf: { hp: 1, steps: 2, hit: 1, worth: 60 },
  archer: { hp: 2, steps: 1, hit: 1, worth: 80 },
  shield: { hp: 3, steps: 1, hit: 1, worth: 100 },
  troll: { hp: 5, steps: 1, hit: 2, worth: 160 },
  grendel: { hp: 7, steps: 2, hit: 2, worth: 500, boss: true },
  cyclops: { hp: 9, steps: 1, hit: 2, worth: 900, boss: true },
  fafnir: { hp: 14, steps: 0, hit: 2, worth: 1500, boss: true },
};

export const RELICS = [
  'draupnir',
  'gungnir',
  'mjolnir',
  'belt',
  'ravens',
  'apple',
  'awe',
  'horn',
  'grail',
  'thunder',
  'aegis',
  'sleipnir',
  'hermes',
  'medusa',
  'storm',
  'ember',
];
export const HEROES = [
  { weapon: 'axe', hp: 6, bounce: 4, bite: 1, shove: 0 },
  { weapon: 'sword', hp: 5, bounce: 2, bite: 2, shove: 0 },
  { weapon: 'shield', hp: 5, bounce: 7, bite: 1, shove: 0 },
  { weapon: 'sword', hp: 8, bounce: 3, bite: 1, shove: 1 },
];
// On Fierce everybody but a boss has one health more.
const healthOf = (kind, level) => KIND[kind].hp + (level === 2 && !KIND[kind].boss ? 1 : 0);
// A boss wakes at half its health: no blow takes it lower until it has had a turn of its own, a strike or a step.
export const halfOf = foe => Math.ceil(KIND[foe.kind].hp / 2);
export const spared = foe => (KIND[foe.kind].boss && !foe.acted && foe.hp >= halfOf(foe) ? halfOf(foe) : 0);
export let g; // the run: { floor, score, hp, max, relics, hero, axe, foes, tiles, ... }
let nextId = 1;
const between = (v, low, high) => Math.max(low, Math.min(high, v));
export const me = () => HEROES[g.who];
export const has = relic => g.relics.includes(relic);
const SPOTS = Array.from({ length: W * H }, (_, i) => [i % W, Math.floor(i / W)]);
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const tileAt = (x, y) => (inside(x, y) ? g.tiles[y * W + x] : 'wall');
export const covers = (foe, x, y) => (foe.kind === 'fafnir' ? Math.abs(x - foe.x) <= 1 && y <= 1 : foe.x === x && foe.y === y);
export const foeAt = (x, y) => g.foes.find(f => covers(f, x, y));
export const isHero = (x, y) => g.hero.x === x && g.hero.y === y;
export const open = (x, y) => tileAt(x, y) === 'floor';
// Chance comes from the run's own seed, dealt anew for every floor and every choice of relics. So one seed is
// always the same descent, whatever happens on the way down, and a saved run goes on as it would have.
const deal = part => {
  g.dice = ((Math.imul(g.seed + part * 7919, 48271) >>> 0) % 2147483646) + 1;
};

// Which of two measured lengths is shorter. In one place, so that the edge can be tested: in play two are never quite equal.
export const under = (a, b) => a < b;
const luck = () => {
  g.dice = (g.dice * 48271) % 2147483647;
  return g.dice / 2147483647;
};

const roll = k => Math.floor(luck() * k);

export function newRun(who, level, seed) {
  const hearts = HEROES[who].hp + (level ? 0 : 3);
  g = {
    who,
    level,
    seed,
    daily: null,
    felled: null,
    floor: 0,
    score: 0,
    hp: hearts,
    max: hearts,
    relics: [],
    throws: 0,
    over: null,
    kills: 0,
    bestHit: 0,
  };
  nextFloor();
}

// The run of the day: the same for everyone, with a hero and a relic that change from day to day.
export function newDaily(day) {
  const seed = day * 9973;
  newRun(day % HEROES.length, 1, seed);
  g.daily = day;
  g.floor = 0;
  nextId = 1;
  gain(RELICS[seed % RELICS.length]);
  nextFloor();
}

export const dayOf = date => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
export function nextFloor() {
  g.floor++;
  g.hero = { x: 6, y: 7 };
  g.axe = null;
  g.picks = null;
  g.guard = has('awe');
  g.charged = false;
  g.sped = false;
  const boss = g.floor === 9;
  deal(g.floor);
  for (;;) {
    g.tiles = Array(W * H).fill('floor');
    const both = (x, y, kind) => {
      for (const c of [x, W - 1 - x])
        if (under(1.5, Math.hypot(c - 6, y - 7)) && !(boss && y < 3 && Math.abs(c - 6) < 3)) g.tiles[y * W + c] = kind;
    };
    for (let i = 0; i < 3; i++) both(1 + roll(5), 1 + roll(6), 'pillar');
    for (let i = 0; i < 1 + roll(2); i++) both(1 + roll(5), 1 + roll(6), 'bumper');
    if (!boss) both(6, 2 + roll(3), under(luck(), 0.6) ? 'bumper' : 'pillar');
    for (let i = 0; i < 1 + Math.floor(g.floor / 3); i++) both(roll(6), 1 + roll(7), 'fire');
    const seen = new Set();
    const queue = [[6, 7]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of DIRS) {
        const key = `${x + dx},${y + dy}`;
        if (open(x + dx, y + dy) && !seen.has(key)) {
          seen.add(key);
          queue.push([x + dx, y + dy]);
        }
      }
    }
    if (seen.size === g.tiles.filter(t => t === 'floor').length) break;
  }
  g.foes = [];
  for (const kind of [
    ...PACKS[g.floor - 1][roll(PACKS[g.floor - 1].length)],
    ...(g.level === 2 ? [g.floor % 2 ? 'draugr' : 'archer'] : []),
  ]) {
    let x = 6;
    let y = 0;
    if (kind !== 'fafnir')
      do {
        x = roll(W);
        y = roll(6);
      } while (!open(x, y) || foeAt(x, y) || Math.abs(x - 6) + Math.abs(y - 7) < 5);
    g.foes.push({
      id: nextId++,
      kind,
      x,
      y,
      hp: healthOf(kind, g.level),
      plan: null,
      stun: has('horn') ? 2 : 0,
    });
  }
}

// ---- Rules: the axe ------------------------------------------------------------------------------
// Fly the axe without changing anything: where it goes, whom it hits, how hard, where it lands. The
// aiming line and the throw both use this, so the line never lies. Every bounce makes it hit harder.
export const REACH = 15;
export const R = 0.13;
export function flight(angle, bonus = 0) {
  let x = g.hero.x;
  let y = g.hero.y;
  let dx = Math.cos(angle);
  let dy = Math.sin(angle);
  let power = me().bite + bonus;
  let bounces = 0;
  let left = false;
  let caught = false;
  const reach = REACH + (g.who === 2 ? 5 : 0) + (has('gungnir') ? 6 : 0);
  const most = me().bounce + (has('gungnir') ? 2 : 0);
  const stride = 0.05;
  const points = [{ x, y, d: 0, power }];
  const hits = [];
  const hp = new Map(g.foes.map(f => [f.id, f.hp]));
  const rest = new Map();
  let flown = 0;
  const bounce = (nx, ny) => {
    const k = Math.min(0, dx * nx + dy * ny);
    dx -= 2 * k * nx;
    dy -= 2 * k * ny;
  };
  const turn = (kind, extra) => {
    bounces++;
    power += extra;
    points.push({ x, y, d: flown, power, kind });
  };
  while (under(flown, reach) && bounces <= most) {
    flown += stride;
    x += dx * stride;
    y += dy * stride;
    const home = Math.hypot(x - g.hero.x, y - g.hero.y);
    if (under(0.6, home)) left = true;
    else if (left && bounces && under(home, 0.42)) {
      caught = true;
      break;
    }
    if (under(x, R - 0.5) || under(W - 0.5 - R, x)) {
      bounce(Math.sign(W / 2 - x), 0);
      x = between(x, R - 0.5, W - 0.5 - R);
      turn('wall', 1);
    }
    if (under(y, R - 0.5) || under(H - 0.5 - R, y)) {
      bounce(0, Math.sign(H / 2 - y));
      y = between(y, R - 0.5, H - 0.5 - R);
      turn('wall', 1);
    }
    const cx = Math.round(x);
    const cy = Math.round(y);
    for (let ty = cy - 1; ty <= cy + 1; ty++)
      for (let tx = cx - 1; tx <= cx + 1; tx++) {
        const kind = tileAt(tx, ty);
        const ox = x - tx;
        const oy = y - ty;
        if (kind === 'bumper') {
          const far = Math.hypot(ox, oy);
          const edge = 0.4 + R;
          if (under(far, edge)) {
            bounce(ox / far, oy / far);
            x = tx + (ox / far) * edge;
            y = ty + (oy / far) * edge;
            turn('bumper', has('thunder') ? 3 : 2);
          }
        }
        if (kind === 'pillar') {
          const e = 0.45 + R;
          if (under(Math.abs(ox), e) && under(Math.abs(oy), e)) {
            if (under(Math.abs(oy), Math.abs(ox))) {
              bounce(Math.sign(ox), 0);
              x = tx + Math.sign(ox) * e;
            } else {
              bounce(0, Math.sign(oy));
              y = ty + Math.sign(oy) * e;
            }
            turn('wall', 1);
          }
        }
      }
    for (const foe of g.foes) {
      if (hp.get(foe.id) <= 0 || under(flown - 0.4, rest.get(foe.id) ?? -9)) continue;
      const big = foe.kind === 'fafnir';
      const fy = big ? 0.1 : foe.y;
      const edge = (big ? 1.25 : foe.kind === 'troll' || KIND[foe.kind].boss ? 0.46 : 0.38) + R;
      const ox = x - foe.x;
      const oy = y - fy;
      const far = Math.hypot(ox, oy);
      if (!under(far, edge)) continue;
      const blocked = foe.kind === 'shield' && power < 2 && !has('aegis');
      const dealt = blocked ? 0 : Math.min(power, hp.get(foe.id) - spared(foe));
      hp.set(foe.id, hp.get(foe.id) - dealt);
      rest.set(foe.id, flown);
      hits.push({ id: foe.id, dealt, left: hp.get(foe.id), power, d: flown, x: foe.x, y: big ? 1 : foe.y });
      if (hp.get(foe.id) > 0) {
        bounce(ox / far, oy / far);
        turn('foe', 1);
      } else power++;
    }
  }
  points.push({ x, y, d: flown, power });
  if (has('ravens') && new Set(hits.filter(h => h.dealt).map(h => h.id)).size > 1) caught = true;
  const far = i => Math.hypot((i % W) - x, Math.floor(i / W) - y);
  const free = [...g.tiles.keys()].filter(
    i => open(i % W, Math.floor(i / W)) && !g.foes.some(f => f.kind === 'fafnir' && covers(f, i % W, Math.floor(i / W))),
  );
  const land = free.sort((a, b) => far(a) - far(b))[0];
  return { points, hits, caught, land: caught ? null : { x: land % W, y: Math.floor(land / W) }, length: flown };
}

// ---- Rules: turns --------------------------------------------------------------------------------
// Everything that happens is pushed onto the list `told`, for the drawing to act out.
let told;
let felled;
export function hurtFoe(foe, dealt, power = 1) {
  const least = spared(foe);
  dealt = Math.min(dealt, foe.hp - least);
  if (!dealt) {
    told.push({ type: 'clang', id: foe.id });
    return;
  }
  foe.hp -= dealt;
  g.bestHit = Math.max(g.bestHit, power);
  told.push({ type: 'hurt', id: foe.id, dealt, left: foe.hp, power });
  if (foe.hp > 0 && power > 3 && has('medusa')) {
    foe.stun = 2;
    foe.plan = null;
  }
  if (least && foe.hp === least) {
    foe.stun = 0;
    told.push({ type: 'wake', id: foe.id });
  }
  if (foe.hp <= 0) {
    g.foes = g.foes.filter(o => o !== foe);
    felled++;
    g.kills++;
    const points = KIND[foe.kind].worth * power;
    g.score += points;
    told.push({ type: 'die', id: foe.id, points, x: foe.x, y: foe.y, power, last: !g.foes.length });
  }
}

export function hurtHero(dealt, by) {
  if (g.guard) {
    g.guard = false;
    told.push({ type: 'ward' });
    return;
  }
  g.hp = Math.max(0, g.hp - dealt);
  told.push({ type: 'ouch', dealt, left: g.hp });
  if (!g.hp) {
    g.over = 'lost';
    g.felled = by;
  }
}

// Knock an enemy along: walls hurt it, bumpers fling it back, others are sent on, fire swallows it.
export function slide(foe, dx, dy, distance, chain = 0) {
  if (foe.kind === 'fafnir') return;
  if (foe.kind === 'troll' || KIND[foe.kind].boss) distance = Math.min(distance, 1);
  const path = [[foe.x, foe.y]];
  const tell = () => {
    if (path.length > 1) told.push({ type: 'slide', id: foe.id, path: path.splice(0, path.length, [foe.x, foe.y]) });
  };
  while (distance > 0) {
    const x = foe.x + dx;
    const y = foe.y + dy;
    const kind = tileAt(x, y);
    const other = foeAt(x, y);
    if (kind === 'wall' || kind === 'pillar') {
      tell();
      hurtFoe(foe, 1 + chain, 1 + chain);
      return;
    }
    if (kind === 'bumper') {
      tell();
      told.push({ type: 'ping', x, y });
      hurtFoe(foe, 1 + chain, 1 + chain);
      if (foe.hp <= 0 || ++chain > 4) return;
      dx = -dx;
      dy = -dy;
      distance = Math.max(distance, 2);
      continue;
    }
    if (other) {
      tell();
      hurtFoe(foe, 1 + chain, 1 + chain);
      hurtFoe(other, 1 + chain, 1 + chain);
      if (other.hp > 0) slide(other, dx, dy, distance, chain + 1);
      return;
    }
    if (isHero(x, y)) break;
    foe.x = x;
    foe.y = y;
    path.push([x, y]);
    distance--;
    if (kind === 'fire') {
      tell();
      told.push({ type: 'burn', x, y });
      if (KIND[foe.kind].boss) {
        hurtFoe(foe, 3, 2 + chain);
        if (foe.hp > 0) {
          foe.x -= dx;
          foe.y -= dy;
          told.push({
            type: 'slide',
            id: foe.id,
            path: [
              [x, y],
              [foe.x, foe.y],
            ],
          });
        }
        return;
      } // too big to swallow
      hurtFoe(foe, foe.hp, 2 + chain);
      if (has('ember')) for (const o of [...g.foes]) if (Math.max(Math.abs(o.x - x), Math.abs(o.y - y)) <= 1) hurtFoe(o, 2, 2);
      return;
    }
  }
  tell();
}

// The squares a foe's prepared blow will land on, worked out from where it stands now.
export function threat(foe) {
  const plan = foe.plan;
  if (!plan) return [];
  if (plan.cells) return plan.cells;
  if (foe.kind === 'troll' || foe.kind === 'grendel')
    return [-1, 0, 1]
      .flatMap(dy => [-1, 0, 1].map(dx => [foe.x + dx, foe.y + dy]))
      .filter(([x, y]) => (x !== foe.x || y !== foe.y) && inside(x, y) && tileAt(x, y) !== 'pillar');
  const cells = [];
  const far = foe.kind === 'archer' || foe.kind === 'cyclops' ? 20 : foe.kind === 'wolf' ? 2 : 1;
  for (let k = 1; k <= far; k++) {
    const x = foe.x + plan.dx * k;
    const y = foe.y + plan.dy * k;
    const kind = tileAt(x, y);
    if (kind === 'wall' || kind === 'pillar' || kind === 'bumper') break;
    cells.push([x, y]);
    if (foe.kind === 'archer' && (foeAt(x, y) || isHero(x, y))) break;
  }
  return cells;
}

export function steps(to = [[g.hero.x, g.hero.y]]) {
  // walking distance to the hero, or to the nearest of some squares, round everything but other foes
  const far = new Map(to.map(([x, y]) => [y * W + x, 0]));
  const queue = [...to];
  while (queue.length) {
    const [x, y] = queue.shift();
    const d = far.get(y * W + x);
    for (const [dx, dy] of DIRS) {
      const key = (y + dy) * W + x + dx;
      if (open(x + dx, y + dy) && !far.has(key)) {
        far.set(key, d + 1);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  return far;
}

export function prepare(foe) {
  const dx = g.hero.x - foe.x;
  const dy = g.hero.y - foe.y;
  const flat = dx === 0 || dy === 0;
  if (foe.kind === 'troll' || foe.kind === 'grendel') return Math.max(Math.abs(dx), Math.abs(dy)) === 1 ? { slam: true } : null;
  if (!flat) return null;
  const plan = { dx: Math.sign(dx), dy: Math.sign(dy) };
  const seen = threat({ ...foe, plan }).some(([x, y]) => isHero(x, y));
  return seen ? plan : null;
}

export function foePhase() {
  for (const foe of [...g.foes]) {
    if (!g.foes.includes(foe) || g.over) continue;
    if (foe.stun) {
      foe.stun--;
      continue;
    }
    if (foe.plan) {
      const cells = threat(foe);
      const hitHero = cells.some(([x, y]) => isHero(x, y));
      foe.plan = null;
      foe.acted = true;
      told.push({ type: 'strike', id: foe.id, cells, kind: foe.kind });
      if (hitHero) hurtHero(KIND[foe.kind].hit, foe.kind);
      for (const o of [...g.foes]) if (cells.some(([x, y]) => covers(o, x, y))) hurtFoe(o, KIND[foe.kind].hit, 2);
      if (foe.kind !== 'fafnir') continue;
    }
    if (foe.kind === 'fafnir') {
      foe.turn = (foe.turn ?? 0) + 1;
      foe.plan = foe.turn % (g.level ? 5 : 2) === 0 ? null : dragonPlan(foe);
      continue;
    } // he draws breath now and then
    foe.plan = prepare(foe);
    for (let k = 0; k < KIND[foe.kind].steps && !foe.plan; k++) {
      // An archer makes for the nearest square to shoot from, and the others for the hero.
      const far =
        foe.kind === 'archer' ? steps(SPOTS.filter(([x, y]) => open(x, y) && !foeAt(x, y) && prepare({ ...foe, x, y }))) : steps();
      const rank = (x, y) => far.get(y * W + x) ?? 50;
      const ways = DIRS.map(([dx, dy]) => [foe.x + dx, foe.y + dy])
        .filter(([x, y]) => open(x, y) && !foeAt(x, y) && !isHero(x, y))
        .sort((a, b) => rank(...a) - rank(...b));
      if (!ways.length || rank(...ways[0]) > rank(foe.x, foe.y)) break;
      const from = [foe.x, foe.y];
      [foe.x, foe.y] = ways[0];
      foe.acted = true;
      told.push({ type: 'slide', id: foe.id, path: [from, ways[0]], walk: true });
      foe.plan = prepare(foe);
    }
  }
}

export function dragonPlan(dragon) {
  const cells = [];
  const turn = dragon.turn % 4;
  if (turn === 3 && g.foes.length < 2 + g.level) {
    for (const x of [1, W - 2]) {
      const y = [2, 3, 1, 4].find(r => open(x, r) && !foeAt(x, r) && !isHero(x, r));
      if (y !== undefined) {
        const kind = dragon.hp < 8 ? 'archer' : 'draugr';
        const foe = { id: nextId++, kind, x, y, hp: KIND[kind].hp, plan: null, stun: 1 };
        g.foes.push(foe);
        told.push({ type: 'rise', id: foe.id });
      }
    }
    return null;
  }
  if (turn === 2) {
    for (const y of [g.hero.y, g.hero.y + (g.hero.y > 5 ? -1 : 1)])
      for (let x = 0; x < W; x++) if (y > 1 && tileAt(x, y) !== 'pillar') cells.push([x, y]);
    return { cells };
  }
  const lean = g.hero.x > 6 ? -1 : 1; // two wide: there is always a side to step to
  for (const x of [g.hero.x, g.hero.x + lean])
    for (let y = 0; y < H; y++) if (!covers(dragon, x, y) && tileAt(x, y) !== 'pillar') cells.push([x, y]);
  return { cells };
}

// What the hero can do. Each returns what happened, or null if it can't be done.
export function act(order) {
  told = [];
  felled = 0;
  let free = false;
  if (g.over || g.picks) return null;
  if (order.throw !== undefined) {
    if (g.axe) return null;
    g.throws++;
    const bonus = g.charged ? 1 : 0;
    const twin = has('draupnir') && g.throws % 3 === 0;
    const runs = [flight(order.throw, bonus)];
    g.charged = false;
    if (twin) runs.push(flight(order.throw + 0.35, bonus));
    runs.forEach((thrown, n) => {
      told.push({ type: 'throw', flight: thrown, twin: n > 0 });
      const sparks = new Set();
      for (const hit of thrown.hits) {
        const foe = g.foes.find(o => o.id === hit.id);
        if (foe) {
          hurtFoe(foe, hit.dealt, hit.power);
          told.at(-1).d ??= hit.d;
          if (hit.dealt && has('storm')) sparks.add(hit);
        }
      }
      for (const hit of sparks) {
        const near = g.foes.filter(o => o.id !== hit.id && Math.max(Math.abs(o.x - hit.x), Math.abs(o.y - hit.y)) <= 2)[0];
        if (near) {
          told.push({ type: 'arc', from: [hit.x, hit.y], to: [near.x, near.y] });
          hurtFoe(near, 1, 2);
        }
      }
    });
    const main = runs[0];
    g.axe = main.caught ? null : main.land;
    if (main.caught) {
      const gain = main.hits.some(h => h.dealt) ? 25 : 0;
      g.score += gain;
      if (has('mjolnir')) g.charged = true;
      told.push({ type: 'catch', gain });
    } else told.push({ type: 'land', ...main.land });
    pickUp();
    // The sandals give one free turn, then the foes must have had theirs. Without that, one good throw could go on for ever.
    if (main.caught && has('hermes') && !g.sped && main.hits.some(h => h.dealt)) free = g.sped = true;
  } else if (order.go) {
    const [dx, dy] = order.go;
    const x = g.hero.x + dx;
    const y = g.hero.y + dy;
    const foe = foeAt(x, y);
    if (foe) {
      told.push({ type: 'shove', dx, dy });
      if (foe.kind !== 'fafnir') foe.plan = null; // a shove spoils its blow
      hurtFoe(foe, 1 + me().shove + (has('belt') ? 1 : 0));
      if (foe.hp > 0) slide(foe, dx, dy, 3 + 2 * me().shove + (has('belt') ? 2 : 0));
    } else {
      if (!open(x, y)) return null;
      told.push({ type: 'walk', from: [g.hero.x, g.hero.y], to: [x, y] });
      g.hero = { x, y };
      pickUp();
    }
  }
  if (g.foes.length && !free && !(has('sleipnir') && felled > 1)) {
    foePhase();
    g.sped = false;
  }
  if (!g.foes.length && !g.over) {
    g.score += 100 * g.floor * (g.level + 1);
    g.hp = Math.min(g.max, g.hp + 1 + (has('grail') ? 1 : 0));
    if (g.floor === 9) {
      g.score += g.hp * 200;
      g.over = 'won';
    } else {
      const bag = RELICS.filter(r => !has(r));
      deal(g.floor + 50);
      g.picks = [];
      while (g.picks.length < 3 && bag.length) g.picks.push(bag.splice(roll(bag.length), 1)[0]);
    }
    told.push({ type: 'clear' });
  }
  return told;
}

export function pickUp() {
  if (g.axe && isHero(g.axe.x, g.axe.y)) {
    g.axe = null;
    told.push({ type: 'take' });
  }
}

export function gain(relic) {
  g.relics.push(relic);
  if (relic === 'apple') {
    g.max += 2;
    g.hp = g.max;
  }
}

export function takeRelic(n) {
  const relic = g.picks?.[n];
  if (!relic) return false;
  gain(relic);
  nextFloor();
  return true;
}

// Whether an order would surely be the hero's last. Nothing in a turn is left to chance, so it is simply tried on a copy.
export function fatal(order) {
  const was = g;
  const id = nextId;
  g = structuredClone(g);
  act(order);
  const dead = g.over === 'lost';
  g = was;
  nextId = id;
  return dead;
}

// A saved run, or null if it is over or damaged: every number has to be a whole one that the game itself could have written.
const whole = (v, low, high = Infinity) => Number.isInteger(v) && v >= low && v <= high;
const onBoard = at => whole(at?.x, 0, W - 1) && whole(at.y, 0, H - 1);
const soundPlan = plan => plan === null || !plan.cells || (Array.isArray(plan.cells) && plan.cells.every(([x, y]) => onBoard({ x, y })));
const soundFoe = (foe, level) =>
  Object.hasOwn(KIND, foe.kind) &&
  onBoard(foe) &&
  whole(foe.id, 1) &&
  whole(foe.hp, 1, healthOf(foe.kind, level)) &&
  whole(foe.stun, 0) &&
  soundPlan(foe.plan);
const knownRelics = list => Array.isArray(list) && list.every(r => RELICS.includes(r));
export const restore = s =>
  s &&
  whole(s.who, 0, HEROES.length - 1) &&
  whole(s.level, 0, 2) &&
  whole(s.floor, 1, PACKS.length) &&
  whole(s.max, 1, HEROES[s.who].hp + 5) && // three more on the gentlest level, and two for the apple
  whole(s.hp, 1, s.max) &&
  [s.seed, s.score, s.throws, s.kills, s.bestHit, s.dice, s.daily ?? 0].every(v => whole(v, 0)) &&
  onBoard(s.hero) &&
  (s.axe === null || onBoard(s.axe)) &&
  !s.over &&
  s.tiles?.length === W * H &&
  s.tiles.every(t => ['floor', 'pillar', 'bumper', 'fire'].includes(t)) &&
  Array.isArray(s.foes) &&
  s.foes.every(f => soundFoe(f, s.level)) &&
  knownRelics(s.relics) &&
  (s.picks === null || knownRelics(s.picks))
    ? s
    : null;
export function resume(run) {
  g = run;
  nextId = Math.max(0, ...g.foes.map(f => f.id)) + 1;
}
