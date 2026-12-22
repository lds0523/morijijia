import {
  SLOT_ORDER, SLOT_META, TAGS, GEAR_LIST, GEAR_BY_ID, GEAR_BY_SLOT,
  GUN_PROFILE, AMMO_COLORS, BIOMES, ZONE_LENGTH, BOSS_SPACING,
  ENEMY_TYPES, BOSSES, STAT_CARDS, CARD_REROLL_COST,
  gearName, gearNote,
} from './data.js';
import { t } from './i18n.js';
import { baseValue, baseCost } from './storage.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const smooth = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);

// World layout. The original game keeps the captain at |x| <= 5.65 inside a
// road roughly twice as wide, with two gates at |x| = 3.14. These are the
// matching values in our normalised road space.
export const STRIKE_LANES = [-0.64, 0, 0.64];
const PLAYER_BOUND = 0.74;
const GATE_CENTERS = [-0.5, 0.5];
const GATE_PERFECT_RADIUS = 0.16;
const GATE_HALF_WIDTH = 0.33;
const ENEMY_LANES = [-0.66, 0, 0.66];
// Target source: engagement = 15 + 2 + reach (17m at start), while bullets
// are removed at fireLine = engagement + 1.08 and targets are acquired up to
// engagement + 1.72.
const FIRE_LINE_BONUS = 1.08;
const TARGET_BONUS = 1.72;
// Original JS target(): the captain can auto-aim only within 3.25 world units
// (about 0.426 in our normalised road space); with aim assist off it is 0.72
// (about 0.094). Squads get a narrower 1.88 cone. Outside the cone the barrel
// simply fires straight ahead instead of magically swinging to every enemy.
const AIM_ASSIST = 0.426;
const AIM_OFFSET = 0.094;
const SQUAD_AIM = 0.246;
const SQUAD_AIM_RANGER = 0.531;

function weightedPick(items, weightOf) {
  let total = 0;
  for (const item of items) total += Math.max(0, weightOf(item));
  if (total <= 0) return items[0] || null;
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= Math.max(0, weightOf(item));
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const SPRITE_NAMES = Array.from(new Set([
  'pilot0', 'rifle', 'boss0', 'boss1', 'boss2', 'boss3', 'boss4', 'cache', 'core', 'ordnance8',
  'npc-grunt', 'npc-skitter', 'npc-guard', 'npc-tank', 'npc-elite', 'npc-drone', 'npc-jet',
  'npc-block', 'npc-node', 'grunt', 'elite',
  ...Array.from({ length: 6 }, (_, a) => [0, 1, 2].map((b) => `unit${a}-${b}`)).flat(),
  ...GEAR_LIST.map((item) => item.id),
]));

export class SpriteBank {
  constructor(base = './assets/sprites/', suffix = '') {
    this.base = base;
    this.suffix = suffix;
    this.images = new Map();
    this.pending = new Map();
  }

  get(name) {
    if (!name) return null;
    if (this.images.has(name)) return this.images.get(name);
    if (this.pending.has(name)) return null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      this.images.set(name, img);
      this.pending.delete(name);
    };
    img.onerror = () => {
      this.pending.delete(name);
      this.images.set(name, null);
    };
    this.pending.set(name, img);
    img.src = `${this.base}${name}.webp${this.suffix}`;
    return null;
  }

  async loadAll(names = SPRITE_NAMES) {
    await Promise.all(names.map((name) => new Promise((resolve) => {
      if (this.images.has(name)) { resolve(); return; }
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => { this.images.set(name, img); this.pending.delete(name); resolve(); };
      img.onerror = () => { this.images.set(name, null); this.pending.delete(name); resolve(); };
      this.pending.set(name, img);
      img.src = `${this.base}${name}.webp${this.suffix}`;
    })));
  }
}

export function makeRun(meta) {
  const bases = meta?.bases || {};
  const maxHP = baseValue('hp', bases.hp || 0);
  const support = baseValue('support', bases.support || 0);
  const run = {
    version: 1,
    time: 0,
    distance: 0,
    speed: 8.2,
    x: 0,
    targetX: 0,
    hp: maxHP,
    maxHP,
    armor: Math.min(6, baseValue('armor', bases.armor || 0)),
    rounds: baseValue('ammo', bases.ammo || 0),
    basePower: baseValue('power', bases.power || 0) / 100,
    bonusPower: 1,
    bonusRate: 1,
    bonusCrit: 0,
    range: 17,
    primary: 'rifle',
    gunPicked: false,
    primaryLevel: 1,
    fusions: [],
    gear: { gun: { rifle: 1 }, troop: {}, ammo: {}, side: {}, suit: {}, pet: {} },
    soldiers: 0,
    troopRank: 0,
    soldiersLost: 0,
    score: 0,
    credits: 0,
    creditProgress: 0,
    kills: 0,
    killBounty: 0,
    bountyGoal: 30,
    bossCount: 0,
    bossIndex: 0,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    extremeDodges: 0,
    perfectGates: 0,
    gatesPassed: 0,
    upgradesCount: 0,
    damageTaken: 0,
    invincible: 0,
    support: Math.min(100, support),
    supportCooldown: 8,
    supportUsed: 0,
    overdrive: 0,
    slowmo: 0,
    pressure: { left: 0, right: 0 },
    breach: null,
    gateGroups: [],
    gateSeq: 0,
    nextGateAt: 0,
    enemies: [],
    enemySeq: 0,
    spawnTimer: 0.25,
    spawnEvery: 0.86,
    nextEliteAt: 22,
    nextStrikeAt: 24,
    strikeCount: 0,
    strike: null,
    boss: null,
    nextBossAt: BOSS_SPACING,
    bossAttackTimer: 4.8,
    zoneIndex: 0,
    particles: [],
    tracers: [],
    projectiles: [],
    enemyShots: [],
    floating: [],
    fireTimer: 0.15,
    sideTimer: 1.2,
    petTimer: 1.6,
    soldierTimer: 0.7,
    muzzle: 0,
    lowHpWarned: false,
    supportReadyNotified: false,
    upgradeLog: [],
    flags: { tutorial: true },
  };
  return run;
}

function hydrateRun(run) {
  if (!run || typeof run !== 'object') return null;
  const fresh = makeRun({ bases: {} });
  for (const key of Object.keys(fresh)) {
    if (run[key] === undefined) run[key] = fresh[key];
  }
  if (!run.gear || typeof run.gear !== 'object') run.gear = fresh.gear;
  for (const slot of SLOT_ORDER) {
    if (!run.gear[slot] || typeof run.gear[slot] !== 'object') run.gear[slot] = {};
  }
  if (!Array.isArray(run.gateGroups)) run.gateGroups = [];
  if (!Array.isArray(run.enemies)) run.enemies = [];
  if (!Array.isArray(run.fusions)) run.fusions = [];
  if (!Array.isArray(run.particles)) run.particles = [];
  if (!Array.isArray(run.tracers)) run.tracers = [];
  if (!Array.isArray(run.projectiles)) run.projectiles = [];
  if (!Array.isArray(run.enemyShots)) run.enemyShots = [];
  if (!Array.isArray(run.floating)) run.floating = [];
  if (!Array.isArray(run.upgradeLog)) run.upgradeLog = [];
  if (!run.pressure || typeof run.pressure !== 'object') run.pressure = { left: 0, right: 0 };
  run.particles = [];
  run.tracers = [];
  run.projectiles = [];
  run.enemyShots = [];
  run.floating = [];
  run.x = clamp(Number(run.x) || 0, -PLAYER_BOUND, PLAYER_BOUND);
  run.targetX = clamp(Number(run.targetX) || run.x, -PLAYER_BOUND, PLAYER_BOUND);
  run.strike = null;
  run.slowmo = 0;
  run.lowHpWarned = false;
  run.supportReadyNotified = false;
  return run;
}

function gunLevel(run, id) {
  if (id === run.primary) return Math.max(1, run.gear.gun[id] || 1);
  const fusion = run.fusions.find((item) => item.id === id);
  if (fusion) return fusion.level;
  return run.gear.gun[id] || 0;
}

function allGunLevels(run) {
  const ids = new Set([run.primary, ...Object.keys(run.gear.gun), ...run.fusions.map((item) => item.id)]);
  const result = [];
  for (const id of ids) {
    const level = gunLevel(run, id);
    if (level > 0) result.push({ id, level });
  }
  return result;
}

function powerOf(run) {
  return run.basePower * run.bonusPower * (1 + Math.max(0, run.primaryLevel - 1) * 0.09);
}

function fireRateOf(run) {
  return 4.1 * run.bonusRate;
}

function comboMult(run) {
  return 1 + Math.min(2, Math.floor(run.combo / 10) * 0.25);
}

function troopRankName(lang, rank) {
  const list = t(lang, 'troopRanks');
  return Array.isArray(list) ? list[Math.min(list.length - 1, rank)] : '';
}

export class GatefrontGame {
  constructor(canvas, hooks, bank) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.hooks = hooks;
    this.bank = bank;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.roadHalf = 400;
    this.horizonY = 180;
    this.nearY = 760;
    this.centerX = 720;
    this.scale = 1;
    this.unitScale = 1;
    this.running = false;
    this.paused = false;
    this.awaitingCards = false;
    this.finished = true;
    this.run = null;
    this.cards = [];
    this.lastTs = 0;
    this.shake = 0;
    this.flash = 0;
    this.flashColor = '255,255,255';
    this.keys = { left: false, right: false };
    this.pointer = null;
    this.lastHitSound = 0;
    this.lastKillSound = 0;
    this._loop = this._loop.bind(this);
    this._bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame(this._loop);
  }

  get lang() {
    return this.hooks.getLang?.() || 'zh-CN';
  }

  get settings() {
    return this.hooks.getSettings?.() || {
      sensitivity: 1, fov: 0.75, cameraFollow: 1, effects: 1, quality: 'normal', aimAssist: true,
    };
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const W = Math.max(320, rect.width || window.innerWidth);
    const H = Math.max(320, rect.height || window.innerHeight);
    this.width = W;
    this.height = H;
    const quality = this.settings?.quality || 'normal';
    const cap = quality === 'smooth' ? 1 : quality === 'high' ? 2.5 : 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, cap);
    this.canvas.width = Math.round(W * this.dpr);
    this.canvas.height = Math.round(H * this.dpr);
    this.roadHalf = W < 700 ? Math.min(W * 0.43, H * 0.3) : Math.min(W * 0.32, H * 0.56);
    this.horizonY = H * 0.2;
    this.nearY = H * 0.85;
    this.scale = H / 900;
    // The captain art must fit inside the road even in portrait where the
    // road is narrower relative to the viewport.
    this.unitScale = Math.min(this.scale, this.roadHalf / 460.8);
    this.centerX = W / 2;
  }

  _bindInput() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running || this.paused || this.awaitingCards) return;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.pointer = { id: e.pointerId, lastX: e.clientX };
      this.run.targetX = clamp((e.clientX - this.width / 2) / this.roadHalf, -PLAYER_BOUND, PLAYER_BOUND);
      e.preventDefault();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.pointer || this.pointer.id !== e.pointerId || !this.running || this.paused) return;
      const dx = e.clientX - this.pointer.lastX;
      this.pointer.lastX = e.clientX;
      const sensitivity = this.settings.sensitivity || 1;
      this.run.targetX = clamp(this.run.targetX + (dx / this.roadHalf) * 1.75 * sensitivity, -PLAYER_BOUND, PLAYER_BOUND);
      e.preventDefault();
    });
    const endPointer = (e) => {
      if (this.pointer && this.pointer.id === e.pointerId) this.pointer = null;
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (!this.running || this.finished) return;
      const code = e.code;
      if (code === 'KeyA' || code === 'ArrowLeft') {
        if (!this.paused && !this.awaitingCards) {
          this.keys.left = true;
          this.run.targetX = this.run.x;
          e.preventDefault();
        }
      } else if (code === 'KeyD' || code === 'ArrowRight') {
        if (!this.paused && !this.awaitingCards) {
          this.keys.right = true;
          this.run.targetX = this.run.x;
          e.preventDefault();
        }
      } else if (code === 'Space') {
        if (!this.paused && !this.awaitingCards) {
          e.preventDefault();
          if (!e.repeat) this.useSupport();
        }
      } else if (code === 'Escape' || code === 'KeyP') {
        if (!this.paused && !this.awaitingCards) {
          e.preventDefault();
          this.hooks.onPauseRequest?.();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.left = false;
      if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.right = false;
    });
    window.addEventListener('blur', () => {
      this.keys.left = false;
      this.keys.right = false;
      this.pointer = null;
    });
  }

  startNewRun(meta) {
    this.run = makeRun(meta);
    this.finished = false;
    this.running = true;
    this.paused = false;
    this.awaitingCards = false;
    this.cards = [];
    this.keys.left = false;
    this.keys.right = false;
    this.pointer = null;
    this.lastTs = 0;
    this.shake = 0;
    this.flash = 0;
    this.lastHitSound = 0;
    this.lastKillSound = 0;
    this.hooks.onRunStart?.(this.run);
  }

  resumeRun(snapshot) {
    const run = hydrateRun(snapshot);
    if (!run) return false;
    this.run = run;
    this.finished = false;
    this.running = true;
    this.paused = false;
    this.awaitingCards = false;
    this.cards = [];
    this.keys.left = false;
    this.keys.right = false;
    this.pointer = null;
    this.lastTs = 0;
    this.shake = 0;
    this.flash = 0;
    this.run.fireTimer = 0.2;
    this.run.sideTimer = 1.0;
    this.run.petTimer = 1.4;
    this.run.soldierTimer = 0.6;
    this.run.spawnTimer = 1.2;
    this.hooks.onRunResume?.(this.run);
    return true;
  }

  setPaused(value) {
    this.paused = Boolean(value);
    if (!this.paused) {
      this.lastTs = 0;
      this.keys.left = false;
      this.keys.right = false;
    }
  }

  stop() {
    this.running = false;
    this.paused = false;
    this.awaitingCards = false;
    this.finished = true;
    this.keys.left = false;
    this.keys.right = false;
    this.pointer = null;
    this.hooks.onRunStop?.();
  }

  exportSnapshot() {
    if (!this.run) return null;
    const snapshot = JSON.parse(JSON.stringify(this.run));
    snapshot.particles = [];
    snapshot.tracers = [];
    snapshot.projectiles = [];
    snapshot.enemyShots = [];
    snapshot.floating = [];
    snapshot.strike = null;
    snapshot.nextStrikeAt = Math.max(snapshot.nextStrikeAt, snapshot.time + 6);
    snapshot.slowmo = 0;
    snapshot.lowHpWarned = false;
    snapshot.supportReadyNotified = false;
    return snapshot;
  }

  debugSetDistance(value) {
    if (!this.run) return;
    this.run.distance = value;
    this.run.nextGateAt = value + 4;
    this.run.nextBossAt = value + 3;
    this.run.spawnTimer = 0.5;
  }

  debugDamageBoss(amount) {
    if (!this.run?.boss) return;
    this._damage(this.run.boss, amount, { noCharge: true });
  }

  _loop(ts) {
    const now = ts / 1000;
    if (!this.lastTs) this.lastTs = ts;
    const dt = clamp((ts - this.lastTs) / 1000, 0, 0.05);
    this.lastTs = ts;
    if (this.run) {
      if (this.running && !this.paused && !this.awaitingCards && !this.finished) {
        this._update(dt);
      }
      this._render(now, dt);
    }
    requestAnimationFrame(this._loop);
  }

  // ---------------------------------------------------------------------------
  // Simulation
  // ---------------------------------------------------------------------------

  _update(dt) {
    const run = this.run;
    if (!run || this.finished) return;
    const realDt = dt;
    if (run.slowmo > 0) run.slowmo = Math.max(0, run.slowmo - realDt);
    const sim = run.slowmo > 0 ? dt * 0.72 : dt;
    const s = this.settings;
    const sens = clamp(Number(s.sensitivity) || 1, 0.4, 2.2);

    run.time += sim;
    run.distance += run.speed * sim * (run.overdrive > 0 ? 1.08 : 1);
    if (run.overdrive > 0) run.overdrive = Math.max(0, run.overdrive - sim);
    if (run.comboTimer > 0) {
      run.comboTimer -= sim;
      if (run.comboTimer <= 0) {
        run.combo = 0;
        run.comboTimer = 0;
      }
    }
    if (run.supportCooldown > 0) run.supportCooldown = Math.max(0, run.supportCooldown - sim);
    if (run.muzzle > 0) run.muzzle = Math.max(0, run.muzzle - sim);
    if (run.invincible > 0) run.invincible = Math.max(0, run.invincible - sim);
    if (run.support < 100) run.support = Math.min(100, run.support + 0.32 * sim);

    // Movement: keys nudge directly, pointer/tap follows targetX.
    const moveSpeed = 6.2 * sens;
    if (this.keys.left) {
      run.x = clamp(run.x - moveSpeed * sim, -PLAYER_BOUND, PLAYER_BOUND);
      run.targetX = run.x;
    } else if (this.keys.right) {
      run.x = clamp(run.x + moveSpeed * sim, -PLAYER_BOUND, PLAYER_BOUND);
      run.targetX = run.x;
    } else {
      run.x = lerp(run.x, clamp(run.targetX, -PLAYER_BOUND, PLAYER_BOUND), 1 - Math.exp(-12 * sim));
      run.x = clamp(run.x, -PLAYER_BOUND, PLAYER_BOUND);
    }

    const zoneIndex = Math.floor(run.distance / ZONE_LENGTH) % BIOMES.length;
    if (zoneIndex !== run.zoneIndex) {
      run.zoneIndex = zoneIndex;
      const zone = BIOMES[zoneIndex];
      run.score += 400 + zoneIndex * 120;
      run.support = Math.min(100, run.support + 10);
      this._float(this.width * 0.5, this.height * 0.29, t(this.lang, 'floatZone', { zone: this._zoneName(zone) }), '#ffe17a', 28 * this.scale, 1.8);
      this.hooks.onToast?.(t(this.lang, 'toastZone', { zone: this._zoneName(zone) }), 'gold');
      this.hooks.onSound?.('zone');
      this.shake = Math.max(this.shake, 4);
    }

    this._updateSpawning(sim);
    this._updateGates(sim);
    this._updateEnemies(sim);
    this._updateBoss(sim);
    this._updateStrike(sim);
    this._updateBreach(sim);
    this._updateFiring(sim);
    this._updateProjectiles(sim);
    this._updateEnemyShots(sim);
    this._updateEffects(sim);

    const readyNow = run.support >= 100 && run.supportCooldown <= 0;
    if (readyNow && !run.supportReadyNotified) {
      run.supportReadyNotified = true;
      this.hooks.onToast?.(t(this.lang, 'toastSupportReady'), 'gold');
      this.hooks.onSound?.('warn');
    } else if (!readyNow && run.supportReadyNotified && run.support < 95) {
      run.supportReadyNotified = false;
    }

    if (run.hp / run.maxHP <= 0.3 && !run.lowHpWarned) {
      run.lowHpWarned = true;
      this.hooks.onToast?.(t(this.lang, 'toastLowHp'), 'danger');
      this.hooks.onSound?.('warn');
    } else if (run.hp / run.maxHP > 0.42) {
      run.lowHpWarned = false;
    }

    if (run.hp <= 0) {
      run.hp = 0;
      this.finishRun('defeat');
    }
  }

  _zoneName(zone) {
    return this.lang === 'en' || this.lang === 'ja' ? zone.en : zone.name;
  }

  _updateSpawning(dt) {
    const run = this.run;
    // Gate groups
    const canGate = run.gateGroups.every((group) => group.z > 22);
    if (!run.boss && run.distance >= run.nextGateAt && canGate) {
      this._spawnGateGroup();
      run.nextGateAt = run.distance + 52;
    }
    // Regular enemies
    const rateFactor = run.boss ? 0.78 : 1;
    run.spawnTimer -= dt * rateFactor;
    if (run.spawnTimer <= 0) {
      this._spawnWave();
      run.spawnEvery = Math.max(0.32, 0.85 - run.distance / 2400);
      run.spawnTimer = run.spawnEvery * rand(0.82, 1.18);
    }
    if (run.time >= run.nextEliteAt) {
      this._spawnEnemy('elite', pick(ENEMY_LANES), run.range + rand(2, 6));
      run.nextEliteAt = run.time + rand(13, 19);
    }
    if (run.time >= run.nextStrikeAt && !run.strike) {
      this._triggerStrike({ heavy: run.bossCount >= 1 && run.strikeCount % 2 === 0 });
    }
    if (!run.boss && run.distance >= run.nextBossAt) {
      this._spawnBoss();
    }
  }

  _spawnWave() {
    const run = this.run;
    const d = run.distance;
    const types = [
      ['grunt', 5.4],
      ['skitter', 1.6 + d / 650],
      ['guard', 0.6 + d / 950],
      ['tank', 0.15 + d / 1700],
      ['drone', d > 60 ? 0.9 + d / 1800 : 0],
      ['jet', d > 210 ? 0.35 + d / 2200 : 0],
    ];
    const count = 1 + (Math.random() < 0.75 ? 1 : 0) + (d > 600 && Math.random() < 0.3 ? 1 : 0);
    for (let i = 0; i < count; i += 1) {
      const kind = weightedPick(types, (entry) => entry[1])[0];
      const lane = pick(ENEMY_LANES) + rand(-0.1, 0.1);
      const initial = run.time < 2.2 && run.kills === 0;
      const z = initial ? rand(10.5, 14.5) : run.range + rand(2.5, 7);
      this._spawnEnemy(kind, lane, Math.min(48, z));
    }
  }

  _spawnEnemy(kind, lane, z) {
    const run = this.run;
    const def = ENEMY_TYPES[kind];
    if (!def) return;
    // Endless scaling: every defeated boss makes the next wave markedly more
    // durable, while the route progress keeps adding on top. With the player's
    // caps (rounds 6 / rate 2.4 / power 4) this crosses over into real pressure
    // instead of letting an idle squad saturate and coast forever.
    const scaleHP = Math.pow(2, run.bossCount) * (1 + run.distance / 560);
    const hp = Math.round(def.hp * scaleHP * rand(0.9, 1.1));
    const side = lane < -0.2 ? 'left' : lane > 0.2 ? 'right' : (Math.random() < 0.5 ? 'left' : 'right');
    run.enemySeq += 1;
    const shooterChance = { grunt: 0.34, skitter: 0.2, guard: 0.85, tank: 1, drone: 0.8, jet: 1, elite: 1 }[kind] || 0;
    run.enemies.push({
      type: 'enemy', id: run.enemySeq, kind, def, x: lane, z, side,
      hp, maxHP: hp, shield: Math.round((def.shield || 0) * scaleHP), maxShield: Math.round((def.shield || 0) * scaleHP),
      speed: def.speed * rand(0.92, 1.1) * (1 + Math.min(0.35, run.distance / 9000)),
      vx: 0, radius: def.elite ? 0.2 : kind === 'tank' ? 0.23 : kind === 'guard' ? 0.16 : 0.14,
      shooter: Math.random() < shooterChance,
      shootTimer: rand(0.7, 1.9),
      dead: false, burn: 0, burnTick: 0, freeze: 0, mark: 0, hitFlash: 0,
      scoreBase: def.score, bob: rand(0, TAU),
    });
  }

  _spawnGateGroup() {
    const run = this.run;
    const seq = run.gateSeq++;
    const redChance = seq < 2 ? 0 : Math.min(0.5, 0.26 + run.distance / 6000);
    const redLane = Math.random() < redChance ? Math.floor(Math.random() * 2) : -1;
    const choices = this._gateChoices(seq, redLane);
    const gates = GATE_CENTERS.map((lane, index) => ({
      type: 'gate', id: `${seq}-${index}`, lane, x: lane, choice: choices[index],
    }));
    run.gateGroups.push({ type: 'gateGroup', id: seq, z: seq === 0 ? 34 : 48, lanes: gates, resolved: false, chosen: -1 });
  }

  _gateChoices(seq, redLane) {
    const run = this.run;
    const basics = [
      { key: 'bullets', buff: '子弹 +1', sub: '弹量提升', symbol: '✦', amount: 1, color: '#37e7ff', rare: false },
      { key: 'power', buff: '威力 +28%', sub: '全队伤害', symbol: '▲', amount: 1.28, color: '#37e7ff', rare: false },
      { key: 'rate', buff: '射速 +25%', sub: '开火更快', symbol: '»', amount: 1.25, color: '#37e7ff', rare: false },
      { key: 'range', buff: '射程 +3m', sub: '更远锁定', symbol: '⌖', amount: 3, color: '#37e7ff', rare: false },
      { key: 'troops', buff: '士兵 +6', sub: '扩充小队', symbol: '♟', amount: 6, color: '#37e7ff', rare: false },
      { key: 'life', buff: '生命 +20', sub: '上限并回复', symbol: '♥', amount: 20, color: '#37e7ff', rare: false },
      { key: 'armor', buff: '护甲 +1', sub: '抵挡一次伤害', symbol: '⬡', amount: 1, color: '#37e7ff', rare: false },
      { key: 'support', buff: '支援 +25%', sub: '空袭储能', symbol: '✈', amount: 25, color: '#37e7ff', rare: false },
    ];
    const rare = [
      { key: 'weapon', buff: '主武器 +1', sub: '主枪晋阶', symbol: '★', amount: 1, color: '#ffd34d', rare: true },
      { key: 'ammo', buff: '随机弹效', sub: '获得或升级', symbol: '◈', amount: 1, color: '#ffd34d', rare: true },
      { key: 'side', buff: '副武器', sub: '获得或升级', symbol: '⚙', amount: 1, color: '#ffd34d', rare: true },
      { key: 'pet', buff: '召唤物', sub: '获得或升级', symbol: '❖', amount: 1, color: '#ffd34d', rare: true },
    ];
    const negative = {
      bullets: { title: '子弹 −1', sub: '弹量下降', symbol: '✦' },
      power: { title: '威力 −25%', sub: '伤害下降', symbol: '▼' },
      rate: { title: '射速 −20%', sub: '开火变慢', symbol: '«' },
      range: { title: '射程 −2m', sub: '锁定变近', symbol: '⌖' },
      troops: { title: '士兵 −4', sub: '小队减员', symbol: '♟' },
      life: { title: '生命 −20', sub: '直接损失', symbol: '♥' },
      armor: { title: '护甲 −1', sub: '失去一层', symbol: '⬡' },
      support: { title: '支援 −20%', sub: '储能下降', symbol: '✈' },
    };
    // Same stat ceilings as the original JS (rounds 6, rate 240%): once a
    // stat is maxed its gate option is removed instead of being offered as a
    // dead pick. This keeps the power curve from running away in long runs.
    const maxed = (key) => (
      (key === 'bullets' && run.rounds >= 6) ||
      (key === 'power' && run.bonusPower >= 3.999) ||
      (key === 'rate' && run.bonusRate >= 2.399) ||
      (key === 'range' && run.range >= 42) ||
      (key === 'troops' && run.soldiers >= 24) ||
      (key === 'armor' && run.armor >= 6)
    );
    const chosen = [];
    const used = new Set();
    const weights = { bullets: 1.55, power: 1.55, rate: 1.35, troops: 1.25, range: 0.9, life: 0.9, armor: 0.8, support: 0.9 };
    // First gates are friendly and teach the core choices.
    while (chosen.length < 2) {
      let pool = basics.filter((item) => !used.has(item.key) && !maxed(item.key));
      if (seq >= 3 && chosen.length === 0 && Math.random() < 0.22) pool = rare.filter((item) => !used.has(item.key));
      if (seq === 0 && chosen.length === 0) pool = basics.filter((item) => ['bullets', 'power', 'rate'].includes(item.key) && !maxed(item.key));
      if (seq === 1 && chosen.length === 0) pool = basics.filter((item) => ['troops', 'life', 'range'].includes(item.key) && !maxed(item.key));
      if (!pool.length) pool = basics.filter((item) => !used.has(item.key));
      if (!pool.length) pool = rare;
      const item = weightedPick(pool, (entry) => weights[entry.key] || 1);
      used.add(item.key);
      chosen.push({ kind: 'buff', ...item, title: item.buff });
    }
    if (redLane >= 0) {
      const index = redLane;
      const base = chosen[index];
      const neg = negative[base.key] || negative.bullets;
      chosen[index] = {
        kind: 'red', key: base.key, title: neg.title, sub: '击破护盾可逆转', symbol: neg.symbol,
        buffTitle: base.buff, buffSub: base.sub, buffAmount: base.amount, buffRare: base.rare,
        color: '#ff4f5e', rare: false,
        shieldMax: Math.round(56 + run.distance / 13 + run.bossCount * 16 + run.zoneIndex * 5),
        shield: 0,
      };
      chosen[index].shield = chosen[index].shieldMax;
    }
    return chosen;
  }

  _spawnBoss() {
    const run = this.run;
    const def = BOSSES[run.bossIndex % BOSSES.length];
    const tier = Math.floor(run.bossIndex / BOSSES.length);
    // 2.6x the previous boss health; keeps the original curve but makes a
    // boss fight a real phase instead of a few seconds of free damage.
    const hp = Math.round((2392 + run.bossIndex * 1612 + tier * 1300) * (1 + run.distance / 3800));
    run.boss = {
      type: 'boss', def, name: this.lang === 'en' || this.lang === 'ja' ? def.en : def.name,
      x: 0, z: 42, targetZ: 8, hp, maxHP: hp, dead: false, hitFlash: 0, bob: 0,
      speed: 4.8, index: run.bossIndex, shotTimer: 2.6, volley: 0,
    };
    run.bossAttackTimer = 4.2;
    this.hooks.onToast?.(t(this.lang, 'toastBossIncoming', { name: run.boss.name }), 'danger');
    this.hooks.onSound?.('boss');
    this.shake = Math.max(this.shake, 7);
  }

  _updateGates(dt) {
    const run = this.run;
    for (const group of run.gateGroups) {
      group.z -= run.speed * dt;
      if (!group.resolved && group.z <= 0) {
        group.resolved = true;
        const lane = run.x < 0 ? 0 : 1;
        group.chosen = lane;
        const gate = group.lanes[lane];
        this._passGate(group, lane, gate);
      }
    }
    // Once a gate is behind the captain it is never visible again. Dropping it
    // immediately also keeps the near-camera gate art out of the next frame.
    run.gateGroups = run.gateGroups.filter((group) => group.z > 0);
  }

  _nearestLane(x) {
    const lanes = STRIKE_LANES;
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < lanes.length; i += 1) {
      const d = Math.abs(x - lanes[i]);
      if (d < dist) { dist = d; best = i; }
    }
    return best;
  }

  _passGate(group, lane, gate) {
    const run = this.run;
    const choice = gate.choice;
    const reversed = choice.kind === 'red' && choice.shield <= 0;
    const positive = choice.kind !== 'red' || reversed;
    const center = this.proj(gate.x, 0.1);
    const color = positive ? (choice.buffRare || choice.rare ? '#ffd65a' : '#63efff') : '#ff6670';
    const title = positive ? (choice.kind === 'red' ? choice.buffTitle : choice.title) : choice.title;
    let detail = title;

    if (positive) {
      detail = this._applyGatePositive(choice);
    } else {
      detail = this._applyGateNegative(choice);
    }
    run.gatesPassed += 1;
    const perfect = positive && Math.abs(run.x - gate.lane) < GATE_PERFECT_RADIUS;
    if (perfect) {
      run.perfectGates += 1;
      run.score += 150;
      run.creditProgress += 0.22;
      if (run.creditProgress >= 1) { run.creditProgress -= 1; run.credits += 1; }
      this._float(center.x, center.y - this.height * 0.2, '+150', '#ffe37a', 20 * this.scale, 0.9);
    }
    const armorLevel = run.gear.suit.aegis || 0;
    if (armorLevel > 0 && run.gatesPassed % 2 === 0) {
      run.armor = Math.min(6, run.armor + 1);
      this._float(center.x, center.y - this.height * 0.24, '+护甲', '#7cecff', 18 * this.scale, 0.9);
    }
    const medicLevel = run.gear.troop.medic || 0;
    if (medicLevel > 0 && run.gatesPassed % 2 === 0) this._addSoldiers(2, false);
    if (run.gear.suit.plate && run.gatesPassed % 3 === 0) run.armor = Math.min(6, run.armor + 1);

    const label = positive ? detail : `${choice.title}${reversed ? ' → 已逆转' : ''}`;
    this._float(center.x, center.y - this.height * 0.27, label, color, 24 * this.scale, 1.15);
    this.hooks.onToast?.(t(this.lang, 'toastGate', { label: `${positive ? '✓' : '✕'} ${label}` }), positive ? 'cyan' : 'danger');
    this.hooks.onSound?.(positive ? (reversed ? 'reverse' : 'gate') : 'bad');
    this.flash = Math.max(this.flash, positive ? 0.12 : 0.22);
    this.flashColor = positive ? '95,238,255' : '255,75,86';
    if (!positive) this.shake = Math.max(this.shake, 5);
  }

  _applyGatePositive(choice) {
    const run = this.run;
    switch (choice.key) {
      case 'bullets':
        run.rounds = Math.min(6, run.rounds + 1);
        return '子弹 +1';
      case 'power':
        run.bonusPower = Math.min(4, run.bonusPower * (choice.buffAmount || 1.28));
        return '威力 +28%';
      case 'rate':
        run.bonusRate = Math.min(2.4, run.bonusRate * (choice.buffAmount || 1.25));
        return '射速 +25%';
      case 'range':
        run.range = Math.min(42, run.range + (choice.buffAmount || 3));
        return `射程 +${choice.buffAmount || 3}m`;
      case 'troops':
        this._addSoldiers(choice.buffAmount || 6, true);
        return `士兵 +${choice.buffAmount || 6}`;
      case 'life':
        run.maxHP += choice.buffAmount || 20;
        run.hp = Math.min(run.maxHP, run.hp + (choice.buffAmount || 20));
        return `生命 +${choice.buffAmount || 20}`;
      case 'armor':
        run.armor = Math.min(6, run.armor + (choice.buffAmount || 1));
        return '护甲 +1';
      case 'support':
        run.support = Math.min(100, run.support + (choice.buffAmount || 25));
        return '支援 +25%';
      case 'weapon':
        run.primaryLevel += 1;
        run.bonusPower = Math.min(4, run.bonusPower * 1.08);
        return `主武器 Lv.${run.primaryLevel}`;
      case 'ammo': {
        const item = this._randomGear('ammo');
        this._acquireGear(item.id, true);
        return gearName(item.id, this.lang) + ' +1';
      }
      case 'side': {
        const item = this._randomGear('side');
        this._acquireGear(item.id, true);
        return gearName(item.id, this.lang) + ' +1';
      }
      case 'pet': {
        const item = this._randomGear('pet');
        this._acquireGear(item.id, true);
        return gearName(item.id, this.lang) + ' +1';
      }
      default:
        return '强化';
    }
  }

  _applyGateNegative(choice) {
    const run = this.run;
    switch (choice.key) {
      case 'bullets':
        run.rounds = Math.max(1, run.rounds - 1);
        return '子弹 −1';
      case 'power':
        run.bonusPower = Math.max(0.4, run.bonusPower * 0.75);
        return '威力 −25%';
      case 'rate':
        run.bonusRate = Math.max(0.5, run.bonusRate * 0.8);
        return '射速 −20%';
      case 'range':
        run.range = Math.max(8, run.range - 2);
        return '射程 −2m';
      case 'troops': {
        const loss = Math.min(run.soldiers, 4);
        run.soldiers = Math.max(0, run.soldiers - loss);
        run.soldiersLost += loss;
        run.troopRank = Math.floor(run.soldiers / 12);
        return `士兵 −${loss}`;
      }
      case 'life': {
        const loss = Math.min(run.hp - 1, 20);
        run.hp = Math.max(1, run.hp - 20);
        run.damageTaken += Math.max(0, loss);
        return '生命 −20';
      }
      case 'armor':
        run.armor = Math.max(0, run.armor - 1);
        return '护甲 −1';
      case 'support':
        run.support = Math.max(0, run.support - 20);
        return '支援 −20%';
      default:
        return '减益';
    }
  }

  _reverseGate(gate, choice) {
    if (choice.kind !== 'red' || choice.shield > 0) return;
    const group = this.run.gateGroups.find((item) => item.lanes.includes(gate));
    const p = this.proj(gate.x, group ? group.z : 10);
    this._float(p.x, p.y - this.height * 0.24, t(this.lang, 'floatReversed'), '#ffe36a', 25 * this.scale, 1.0);
    this._burst(p.x, p.y - 80 * this.scale, '#ffd65a', 16, 230);
    this.flash = Math.max(this.flash, 0.16);
    this.flashColor = '255,225,105';
    this.shake = Math.max(this.shake, 4);
    this.hooks.onSound?.('reverse');
  }

  _randomGear(slot) {
    const run = this.run;
    const owned = GEAR_BY_SLOT[slot].filter((item) => (run.gear[slot]?.[item.id] || 0) > 0 && run.gear[slot][item.id] < 3);
    if (owned.length && Math.random() < 0.62) return pick(owned);
    const available = GEAR_BY_SLOT[slot].filter((item) => item.unlock <= run.bossCount && (run.gear[slot]?.[item.id] || 0) < 3);
    return pick(available.length ? available : GEAR_BY_SLOT[slot]);
  }

  _addSoldiers(n, announce = true) {
    const run = this.run;
    const before = run.soldiers;
    run.soldiers = Math.min(24, run.soldiers + n);
    run.troopRank = Math.floor(run.soldiers / 12);
    const gained = run.soldiers - before;
    if (run.soldiers >= 24 && n > gained) run.score += 50 * (n - gained);
    if (announce && gained > 0) this._float(this.width * 0.5, this.height * 0.68, `士兵 +${gained}`, '#a6ffd0', 22 * this.scale, 1.0);
    if (run.gear.troop.medic && run.soldiers < 24 && n > 0) {
      run.soldiers = Math.min(24, run.soldiers + 1);
      run.troopRank = Math.floor(run.soldiers / 12);
    }
  }

  _updateEnemies(dt) {
    const run = this.run;
    for (const enemy of run.enemies) {
      if (enemy.dead) continue;
      let speed = enemy.speed;
      if (enemy.freeze > 0) { enemy.freeze -= dt; speed *= 0.62; }
      if (enemy.mark > 0) enemy.mark -= dt;
      if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);
      if (enemy.burn > 0) {
        enemy.burn -= dt;
        enemy.burnTick -= dt;
        if (enemy.burnTick <= 0) {
          enemy.burnTick = 0.55;
          this._damage(enemy, Math.max(4, enemy.maxHP * 0.045), { source: 'burn', noCharge: true, quiet: true });
          if (enemy.dead) continue;
        }
      }
      enemy.z -= speed * dt;
      if (enemy.shooter && enemy.z <= 15.5 && enemy.z > 1.8) {
        enemy.shootTimer -= dt;
        if (enemy.shootTimer <= 0 && run.enemyShots.length < 18) {
          this._enemyFire(enemy);
          const cadence = { grunt: 3.0, skitter: 2.7, guard: 2.4, tank: 3.2, drone: 2.0, jet: 2.6, elite: 1.9 }[enemy.kind] || 3.0;
          enemy.shootTimer = cadence * rand(0.85, 1.15);
        }
      }
      if (enemy.z <= 0.45) {
        enemy.dead = true;
        // Enemies that cross the captain's lane hit the squad (original
        // cross(): 2 + tier for regulars, 4 for tanks, 7 for elites). Only
        // enemies that slip past outside the hitbox add lane pressure.
        const hitRadius = 0.06 + (enemy.radius || 0.14) * 0.85;
        if (Math.abs(enemy.x - run.x) <= hitRadius) this._collideEnemy(enemy);
        else this._leakEnemy(enemy);
      }
    }
    if (run.enemies.some((enemy) => enemy.dead && enemy.z < -5) || run.enemies.length > 80) {
      run.enemies = run.enemies.filter((enemy) => !enemy.dead);
    } else {
      run.enemies = run.enemies.filter((enemy) => !enemy.dead);
    }
  }

  _leakEnemy(enemy) {
    const run = this.run;
    const side = enemy.side;
    const add = enemy.def.elite ? 3 : 1;
    run.pressure[side] = Math.min(10, run.pressure[side] + add);
    const p = this.proj(enemy.x, 0.6);
    this._float(p.x, p.y - 60 * this.scale, `${side === 'left' ? '左' : '右'} +${add}`, '#ff9d77', 18 * this.scale, 0.8);
    if (run.pressure[side] >= 10 && !run.breach) this._startBreach(side);
  }

  _collideEnemy(enemy) {
    const run = this.run;
    const kind = enemy.kind;
    let base = 2;
    if (kind === 'elite') base = 7;
    else if (kind === 'tank') base = 4;
    else if (kind === 'guard') base = 3;
    else if (kind === 'jet') base = 4;
    else if (kind === 'drone') base = 3;
    const dmg = base + Math.min(6, run.bossCount + Math.floor(run.zoneIndex / 2));
    this._hurtPlayer(dmg, 'collision');
  }

  _enemyFire(enemy) {
    const run = this.run;
    const kind = enemy.kind;
    let count = 1;
    let spread = 0;
    if (kind === 'elite' || kind === 'tank') { count = 3; spread = 0.34; }
    else if (kind === 'jet') { count = 2; spread = 0.28; }
    count = Math.min(count, 18 - run.enemyShots.length);
    if (count <= 0) return;
    const tier = Math.min(6, run.bossCount + Math.floor(run.zoneIndex / 2));
    const damage = 3 + tier + (kind === 'elite' ? 2 : 0);
    const aim = clamp(run.x, -PLAYER_BOUND, PLAYER_BOUND);
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * spread + (count === 1 ? rand(-0.025, 0.025) : 0);
      const total = 1.05 + rand(0, 0.12);
      run.enemyShots.push({
        x0: enemy.x, z0: Math.max(1.8, enemy.z), x1: clamp(aim + offset, -0.72, 0.72),
        time: total, total, damage, radius: 0.11, kind,
        color: kind === 'elite' ? '#ff86d9' : kind === 'jet' ? '#ffb14d' : '#ff7a58',
        seed: rand(0, TAU),
      });
    }
  }

  _updateEnemyShots(dt) {
    const run = this.run;
    if (!run.enemyShots.length) return;
    const keep = [];
    for (const shot of run.enemyShots) {
      shot.time -= dt;
      if (shot.time > 0) {
        keep.push(shot);
        continue;
      }
      if (Math.abs(run.x - shot.x1) <= shot.radius + 0.055) this._hurtPlayer(shot.damage, 'shot');
      else if ((this.settings.effects ?? 1) > 0.05) {
        const p = this.proj(shot.x1, 0.9);
        this._burst(p.x, p.y, shot.color, 4, 70);
      }
    }
    run.enemyShots = keep;
  }

  _hurtPlayer(dmg, source = 'collision') {
    const run = this.run;
    if (run.invincible > 0 || run.hp <= 0) return false;
    run.invincible = 0.7;
    const p = this.proj(run.x, 0.12);
    const amount = Math.max(1, Math.round(dmg));
    if (run.armor > 0) {
      run.armor -= 1;
      this._float(p.x, p.y - 110 * this.scale, t(this.lang, 'floatArmorBlock'), '#7cecff', 21 * this.scale, 0.9);
      this.hooks.onSound?.('armor');
      this.flash = Math.max(this.flash, 0.14);
      this.flashColor = '95,238,255';
      this.shake = Math.max(this.shake, 5);
      return true;
    }
    run.hp = Math.max(0, run.hp - amount);
    run.damageTaken += amount;
    this._float(p.x, p.y - 110 * this.scale, `−${amount}`, '#ff6d73', 22 * this.scale, 1.0);
    this.flash = Math.max(this.flash, 0.25);
    this.flashColor = '255,70,75';
    this.shake = Math.max(this.shake, 9);
    this.hooks.onSound?.('hurt');
    return true;
  }

  _startBreach(side) {
    const run = this.run;
    run.breach = { side, timer: 4.5, stand: 0, kills: 0 };
    const label = side === 'left' ? t(this.lang, 'sideLeft') : t(this.lang, 'sideRight');
    this.hooks.onToast?.(t(this.lang, 'toastPressure', { side: label }), 'danger');
    this.hooks.onSound?.('warn');
  }

  _updateBreach(dt) {
    const run = this.run;
    const breach = run.breach;
    if (!breach) return;
    const sideSign = breach.side === 'left' ? -1 : 1;
    if (run.x * sideSign > 0.12) breach.stand += dt;
    if (breach.stand >= 1 || breach.kills >= 3) {
      run.pressure[breach.side] = Math.min(run.pressure[breach.side], 6);
      const p = this.proj(run.x, 0.2);
      this._float(p.x, p.y - 170 * this.scale, t(this.lang, 'floatPressureSaved'), '#7dffc4', 23 * this.scale, 1.1);
      run.score += 300;
      this.hooks.onSound?.('gate');
      run.breach = null;
      return;
    }
    breach.timer -= dt;
    if (breach.timer <= 0) this._resolveBreach(false);
  }

  _resolveBreach(saved) {
    const run = this.run;
    const breach = run.breach;
    if (!breach) return;
    const sideSign = breach.side === 'left' ? -1 : 1;
    if (saved || run.x * sideSign > 0.12 || breach.kills >= 3) {
      run.pressure[breach.side] = Math.min(run.pressure[breach.side], 6);
      run.breach = null;
      return;
    }
    const p = this.proj(run.x, 0.2);
    if (run.armor > 0) {
      run.armor -= 1;
      this._float(p.x, p.y - 150 * this.scale, t(this.lang, 'floatArmorBlock'), '#7cecff', 22 * this.scale, 1.0);
      this.hooks.onSound?.('armor');
      this.flash = Math.max(this.flash, 0.16);
      this.flashColor = '105,235,255';
    } else {
      const dmg = Math.ceil(run.maxHP * 0.16);
      run.hp = Math.max(0, run.hp - dmg);
      run.damageTaken += dmg;
      this._float(p.x, p.y - 150 * this.scale, `${t(this.lang, 'floatPressureFail')} −${dmg}`, '#ff6e72', 23 * this.scale, 1.2);
      this.flash = Math.max(this.flash, 0.35);
      this.flashColor = '255,65,74';
      this.shake = Math.max(this.shake, 13);
      this.hooks.onSound?.('hurt');
    }
    run.pressure[breach.side] = 5;
    run.breach = null;
  }

  _updateBoss(dt) {
    const run = this.run;
    const boss = run.boss;
    if (!boss) return;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    boss.bob += dt;
    if (boss.z > boss.targetZ) {
      boss.z = Math.max(boss.targetZ, boss.z - boss.speed * dt);
    } else if (!run.strike) {
      run.bossAttackTimer -= dt;
      if (run.bossAttackTimer <= 0) {
        this._triggerStrike({ heavy: true, bossAttack: true });
        run.bossAttackTimer = rand(5.2, 7.2);
        boss.shotTimer = Math.max(boss.shotTimer || 0, 1.6);
      }
      boss.shotTimer = (boss.shotTimer ?? 2.6) - dt;
      if (boss.shotTimer <= 0) {
        this._bossFire(boss);
        boss.shotTimer = rand(2.5, 3.5) * Math.max(0.65, 1 - (boss.index || 0) * 0.045);
      }
    }
  }

  _bossFire(boss) {
    const run = this.run;
    if (run.enemyShots.length >= 26) return;
    const index = boss.index || 0;
    const aimed = (boss.volley || 0) % 2 === 0;
    boss.volley = (boss.volley || 0) + 1;
    const points = [];
    let radius = 0.15;
    if (aimed) {
      // Fan centred on where the captain is right now. Later bosses add two
      // more rays; one step sideways is not enough, the player must commit.
      const count = index >= 2 ? 5 : 3;
      const step = count === 5 ? 0.205 : 0.27;
      const aim = clamp(run.x, -0.72, 0.72);
      for (let i = 0; i < count; i += 1) {
        points.push(clamp(aim + (i - (count - 1) / 2) * step, -0.72, 0.72));
      }
    } else {
      // Lane-covering salvo: the lane centres are red, the gaps between
      // them are safe. Offset timing slightly by direction for readability.
      radius = 0.105;
      points.push(-0.6, 0, 0.6);
    }
    const total = 0.98 + rand(0, 0.08);
    const damage = 5 + Math.min(7, index);
    for (const x1 of points) {
      run.enemyShots.push({
        x0: boss.x, z0: Math.max(1.8, boss.z), x1, time: total, total,
        damage, radius, boss: true, kind: 'boss', color: '#ffad3d',
        seed: rand(0, TAU),
      });
    }
    this.shake = Math.max(this.shake, 3);
  }

  _updateStrike(dt) {
    const run = this.run;
    const strike = run.strike;
    if (!strike) return;
    const lane = this._nearestLane(run.x);
    if (lane === strike.safeLane) {
      if (strike.safeSince === null || strike.safeSince === undefined) strike.safeSince = strike.time;
    } else {
      strike.safeSince = null;
    }
    strike.time -= dt;
    if (strike.time <= 0) this._resolveStrike();
  }

  _triggerStrike({ heavy = false, bossAttack = false } = {}) {
    const run = this.run;
    if (run.strike) return;
    const safeLane = Math.floor(Math.random() * 3);
    run.strike = {
      safeLane, lanes: [0, 1, 2].map((i) => i !== safeLane), time: 2.35, total: 2.35,
      heavy: heavy || bossAttack, bossAttack, safeSince: null,
    };
    run.strikeCount += 1;
    this.hooks.onSound?.('warn');
  }

  _resolveStrike() {
    const run = this.run;
    const strike = run.strike;
    if (!strike) return;
    const lane = this._nearestLane(run.x);
    const safe = lane === strike.safeLane;
    const p = this.proj(run.x, 0.3);
    if (safe) {
      const extreme = strike.safeSince !== null && strike.safeSince !== undefined && strike.safeSince <= 0.48;
      if (extreme) {
        run.extremeDodges += 1;
        run.score += 240;
        run.slowmo = 0.55;
        this._float(p.x, p.y - 170 * this.scale, t(this.lang, 'floatExtreme'), '#fff28a', 25 * this.scale, 1.2);
        if (run.extremeDodges % 3 === 0) {
          run.overdrive = Math.max(run.overdrive, 3);
          this._float(p.x, p.y - 220 * this.scale, t(this.lang, 'floatOverdrive'), '#ffb14c', 24 * this.scale, 1.2);
          this.hooks.onSound?.('overdrive');
        }
      } else {
        run.score += 100;
        this._float(p.x, p.y - 170 * this.scale, t(this.lang, 'floatDodged'), '#a4ffd2', 22 * this.scale, 1.0);
      }
      if (run.gear.suit.dash) {
        const target = this._nearestEnemy();
        if (target) {
          this._damage(target, 40 * powerOf(run), { color: '#b8a1ff', source: 'dash' });
          this._tracer(p.x, p.y - 90 * this.scale, target, '#b8a1ff', 3);
        }
      }
      this.hooks.onSound?.('pick');
    } else {
      if (strike.heavy) {
        const dmg = Math.ceil(run.maxHP * 0.18);
        run.hp = Math.max(0, run.hp - dmg);
        run.damageTaken += dmg;
        this._float(p.x, p.y - 170 * this.scale, `${t(this.lang, 'floatHeavy')} −${dmg}`, '#ff5b65', 25 * this.scale, 1.3);
        this.flash = Math.max(this.flash, 0.42);
        this.flashColor = '255,70,75';
        this.shake = Math.max(this.shake, 16);
        this.hooks.onSound?.('hurt');
      } else if (run.armor > 0) {
        run.armor -= 1;
        this._float(p.x, p.y - 170 * this.scale, t(this.lang, 'floatArmorBlock'), '#7cecff', 23 * this.scale, 1.1);
        this.flash = Math.max(this.flash, 0.18);
        this.flashColor = '95,238,255';
        this.shake = Math.max(this.shake, 7);
        this.hooks.onSound?.('armor');
      } else {
        const dmg = Math.ceil(run.maxHP * 0.12);
        run.hp = Math.max(0, run.hp - dmg);
        run.damageTaken += dmg;
        this._float(p.x, p.y - 170 * this.scale, `${t(this.lang, 'floatAirHit')} −${dmg}`, '#ff6d73', 23 * this.scale, 1.2);
        this.flash = Math.max(this.flash, 0.36);
        this.flashColor = '255,70,75';
        this.shake = Math.max(this.shake, 13);
        this.hooks.onSound?.('hurt');
      }
    }
    run.strike = null;
    run.nextStrikeAt = run.time + rand(18, 25);
  }

  _updateFiring(dt) {
    const run = this.run;
    run.fireTimer -= dt;
    if (run.fireTimer <= 0) {
      const profile = GUN_PROFILE[run.primary] || GUN_PROFILE.rifle;
      const rate = fireRateOf(run) * (run.overdrive > 0 ? 1.4 : 1);
      run.fireTimer = Math.max(0.05, profile.interval / rate);
      this._fireVolley();
    }
    run.sideTimer -= dt;
    if (run.sideTimer <= 0) {
      const sideLevels = Object.values(run.gear.side).reduce((a, b) => a + b, 0);
      const sapper = run.gear.troop.sapper || 0;
      run.sideTimer = Math.max(0.95, 2.65 - sideLevels * 0.13 - sapper * 0.3);
      if (sideLevels > 0) this._fireSidearms();
    }
    run.petTimer -= dt;
    if (run.petTimer <= 0) {
      const petLevels = Object.values(run.gear.pet).reduce((a, b) => a + b, 0);
      run.petTimer = Math.max(1.2, 3.0 - petLevels * 0.12);
      if (petLevels > 0) this._firePets();
    }
    run.soldierTimer -= dt;
    if (run.soldierTimer <= 0) {
      const gunner = run.gear.troop.gunner || 0;
      const rateBoost = 1 + gunner * 0.25 + run.troopRank * 0.08;
      run.soldierTimer = 0.95 / rateBoost;
      if (run.soldiers > 0) this._fireSoldiers();
    }
  }

  _enemyTargets(count, { includeBoss = true, preferElite = false, assist = null } = {}) {
    const run = this.run;
    const inCone = (item, radius) => assist === null || Math.abs((item.x ?? 0) - run.x) <= assist + radius;
    const enemies = run.enemies.filter((enemy) => (
      !enemy.dead && enemy.z <= run.range + TARGET_BONUS && enemy.z >= -0.2 &&
      inCone(enemy, enemy.radius || 0.14)
    ));
    const boss = run.boss && includeBoss && run.boss.z <= run.range + TARGET_BONUS && inCone(run.boss, 0.42) ? [run.boss] : [];
    const all = [...enemies, ...boss];
    all.sort((a, b) => {
      if (preferElite) {
        const pa = a.type === 'enemy' && a.def.elite ? 1 : 0;
        const pb = b.type === 'enemy' && b.def.elite ? 1 : 0;
        if (pa !== pb) return pb - pa;
      }
      return a.z - b.z;
    });
    if (!all.length) return [];
    const result = [];
    for (let i = 0; i < count; i += 1) {
      if (i < all.length) result.push(all[i]);
      else result.push(all[i % all.length]);
    }
    return result;
  }

  _nearestEnemy() {
    const run = this.run;
    const list = this._enemyTargets(1, { includeBoss: true });
    return list[0] || null;
  }

  _activeRedGate() {
    const run = this.run;
    let best = null;
    const sideSign = run.x < 0 ? -1 : 1;
    for (const group of run.gateGroups) {
      if (group.resolved || group.z < 2 || group.z > run.range + TARGET_BONUS) continue;
      for (const gate of group.lanes) {
        if (
          gate.choice.kind === 'red' && gate.choice.shield > 0 &&
          Math.sign(gate.x) === sideSign && Math.abs(Math.abs(run.x) - Math.abs(gate.x)) <= 0.28
        ) {
          if (!best || group.z < best.z) best = { gate, group, z: group.z };
        }
      }
    }
    return best;
  }

  _fireVolley() {
    const run = this.run;
    const primary = run.primary;
    const profile = GUN_PROFILE[primary] || GUN_PROFILE.rifle;
    const aim = this.settings.aimAssist !== false;
    const red = aim ? this._activeRedGate() : null;
    const power = powerOf(run);
    const baseDamage = 24 * power;
    let fired = false;
    const ranger = Boolean(run.gear.troop.ranger);
    const assist = aim ? AIM_ASSIST : AIM_OFFSET;
    const rounds = Math.max(1, run.rounds);
    for (let shot = 0; shot < rounds; shot += 1) {
      const target = red ? red.gate : this._enemyTargets(1, { includeBoss: true, preferElite: ranger, assist })[0] || null;
      const pellets = Math.max(1, profile.pellets);
      for (let pellet = 0; pellet < pellets; pellet += 1) {
        const crit = Math.random() < this._critChance();
        const damage = baseDamage * profile.damage * (crit ? this._critMult() : 1) * this._shotModifier(profile, shot + pellet);
        const spread = pellet - (pellets - 1) * 0.5 + (shot - (rounds - 1) * 0.5) * 0.35;
        this._launchProjectile({
          gun: primary, owner: 'main', target, targetGroup: red ? red.group : null,
          damage, crit, spread, speed: profile.speed || 61, pass: this._passCount(primary, true),
          color: profile.color, width: this._bulletWidth(primary),
        });
        fired = true;
      }
    }
    // Fused guns fire weaker, straight-flying echoes of their own pattern.
    for (const fusion of run.fusions) {
      const fprofile = GUN_PROFILE[fusion.id] || GUN_PROFILE.rifle;
      const target = this._enemyTargets(1, { includeBoss: true, preferElite: ranger, assist })[0] || null;
      const pellets = Math.max(1, fprofile.pellets);
      const damage = baseDamage * 0.34 * (1 + (fusion.level - 1) * 0.16) * fprofile.damage;
      for (let pellet = 0; pellet < pellets; pellet += 1) {
        this._launchProjectile({
          gun: fusion.id, owner: 'fusion', target, damage, crit: false,
          spread: pellet - (pellets - 1) * 0.5, speed: fprofile.speed || 61,
          pass: this._passCount(fusion.id, false), color: fprofile.color, width: 1.5,
        });
        fired = true;
      }
    }
    if (fired) {
      run.muzzle = 0.065;
      this.hooks.onSound?.(primary === 'rail' || primary === 'glacier' ? 'rail' : 'shoot');
    }
  }

  _shotModifier(profile, shotIndex) {
    // Small damage stagger for extra volley shots.
    return 1 - Math.min(0.18, shotIndex * 0.025);
  }

  _passCount(gun, primary) {
    const run = this.run;
    let pass = gun === 'rail' || gun === 'glacier' ? 6 : 1;
    if (primary && run.gatesPassed < 3) pass += 1;
    pass += run.gear.ammo.through || 0;
    return Math.min(12, pass);
  }

  _bulletWidth(gun) {
    if (gun === 'rail' || gun === 'glacier') return 3.4;
    if (gun === 'nova') return 3.8;
    if (gun === 'scatter') return 1.8;
    if (gun === 'gatling') return 1.5;
    if (gun === 'soldier') return 1.1;
    if (gun === 'arc' || gun === 'seeker') return 2.4;
    return 2.0;
  }

  _launchProjectile({
    gun = 'rifle', owner = 'main', target = null, targetGroup = null, damage = 1, crit = false,
    spread = 0, speed = 61, pass = 1, color = '#ffe27c', width = 2,
  } = {}) {
    const run = this.run;
    if (!run || run.projectiles.length >= 300) return null;
    const profile = GUN_PROFILE[gun] || GUN_PROFILE.rifle;
    const startX = run.x + rand(-0.012, 0.012);
    const startZ = 0.42;
    const startY = 0.9;
    let targetZ = run.range + 1;
    let targetX = startX;
    if (target?.type === 'gate') {
      targetGroup = targetGroup || run.gateGroups.find((group) => group.lanes.includes(target));
      targetZ = targetGroup ? targetGroup.z : 20;
      targetX = target.x;
    } else if (target) {
      targetZ = target.z;
      targetX = target.x;
    }
    // Ballistic shot: aim at where the target is *now*. The velocity vector is
    // frozen here and never adjusted again in flight (except the seeker gun).
    const flight = Math.max(0.07, (targetZ - startZ) / speed);
    const spreadFactor = gun === 'scatter' ? 0.117 : gun === 'prism' ? -0.162 : 0.026;
    let vx = target ? (targetX - startX) / flight : 0;
    vx += spread * spreadFactor * speed;
    vx = clamp(vx, -speed * 0.62, speed * 0.62);
    const bullet = {
      x: startX, z: startZ, y: startY, vx, vz: speed, vy: 0,
      gun, owner, damage, crit, color, width, pass: Math.max(1, pass), hits: [], age: 0,
      maxZ: run.range + FIRE_LINE_BONUS, homing: gun === 'seeker',
    };
    run.projectiles.push(bullet);
    return bullet;
  }

  _updateProjectiles(dt) {
    const run = this.run;
    if (!run.projectiles.length) return;
    const keep = [];
    for (const bullet of run.projectiles) {
      bullet.age += dt;
      if (bullet.homing) {
        const target = this._enemyTargets(1, { includeBoss: true })[0];
        if (target) {
          const flight = Math.max(0.04, (target.z - bullet.z) / bullet.vz);
          const want = clamp((target.x - bullet.x) / flight, -bullet.vz * 0.55, bullet.vz * 0.55);
          bullet.vx += clamp(want - bullet.vx, -40 * dt, 40 * dt);
          bullet.vx = clamp(bullet.vx, -bullet.vz * 0.62, bullet.vz * 0.62);
        }
      }
      const prevZ = bullet.z;
      bullet.z += bullet.vz * dt;
      bullet.x += bullet.vx * dt;
      if (bullet.z > bullet.maxZ || Math.abs(bullet.x) > 1.06 || bullet.age > 2.4) continue;

      // Red gate shields are physical targets in front of the player.
      if (bullet.owner === 'main' || bullet.owner === 'fusion') {
        for (const group of run.gateGroups) {
          if (group.resolved || bullet.z < group.z - 0.12 || prevZ > group.z + 0.12) continue;
          for (const gate of group.lanes) {
            if (gate.choice.kind === 'red' && gate.choice.shield > 0 && Math.abs(bullet.x - gate.x) <= GATE_HALF_WIDTH) {
              this._hitGateProjectile(gate, group, bullet);
              bullet.pass -= 1;
              break;
            }
          }
          if (bullet.pass <= 0) break;
        }
      }
      if (bullet.pass <= 0) continue;

      // Swept collision against enemies and the boss. Nothing changes a
      // bullet's direction after launch (except the seeker gun above).
      const candidates = [];
      for (const enemy of run.enemies) {
        if (enemy.dead) continue;
        const r = enemy.radius || 0.14;
        if (enemy.z < prevZ - r - 0.5 || enemy.z > bullet.z + r + 0.5) continue;
        if (Math.abs(enemy.x - bullet.x) <= r + 0.055) candidates.push(enemy);
      }
      const boss = run.boss;
      if (boss && boss.z >= prevZ - 0.95 && boss.z <= bullet.z + 0.95 && Math.abs(boss.x - bullet.x) <= 0.47) candidates.push(boss);
      candidates.sort((a, b) => a.z - b.z);
      for (const target of candidates) {
        if (bullet.pass <= 0) break;
        if (target.dead) continue;
        const id = target.type === 'boss' ? 'boss' : target.id;
        if (bullet.hits.includes(id)) continue;
        const r = target.type === 'boss' ? 0.42 : target.radius || 0.14;
        if (Math.abs(target.x - bullet.x) > r + 0.06) continue;
        if (target.z < prevZ - r - 0.55 || target.z > bullet.z + r + 0.55) continue;
        this._projectileHit(bullet, target);
        bullet.hits.push(id);
        bullet.pass -= 1;
      }
      if (bullet.pass > 0) keep.push(bullet);
    }
    run.projectiles = keep;
  }

  _hitGateProjectile(gate, group, bullet) {
    const choice = gate.choice;
    if (choice.kind !== 'red' || choice.shield <= 0) return;
    choice.shield -= bullet.damage;
    const p = this.proj(gate.x, group.z);
    const hitY = p.y - 0.58 * this.roadHalf * p.s;
    this._burst(p.x, hitY, choice.color, bullet.crit ? 7 : 3, 90);
    if (Math.random() < 0.35) this._float(p.x + rand(-18, 18), hitY, `-${Math.round(bullet.damage)}`, '#fff0a6', 15 * this.scale, 0.45);
    if (choice.shield <= 0) {
      choice.shield = 0;
      this._reverseGate(gate, choice);
      this._burst(p.x, hitY, '#ffe36a', 22, 240);
    }
  }

  _projectileHit(bullet, target) {
    const run = this.run;
    const profile = GUN_PROFILE[bullet.gun] || GUN_PROFILE.rifle;
    const pos = this._entityPos(target);
    this._damage(target, bullet.damage, {
      color: bullet.color, crit: bullet.crit, source: bullet.owner, noCharge: false,
    });
    if (profile.splash > 0) {
      const others = this._enemyTargets(8, { includeBoss: true }).filter((item) => item !== target && Math.abs((item.x ?? 0) - (target.x ?? 0)) < 1.8);
      for (const other of others.slice(0, 4)) {
        if (other.dead) continue;
        const p2 = this._entityPos(other);
        this._tracer(pos.x, pos.y, p2.x, p2.y, '#ffac68', 2, 'chain');
        this._damage(other, bullet.damage * 0.46 * profile.splash, { color: '#ffac68', noCharge: true });
      }
      this._explosion(pos.x, pos.y, '#ff9b62', 0.8);
    }
    if (profile.chain > 0) {
      const others = this._enemyTargets(7, { includeBoss: true }).filter((item) => item !== target && !item.dead).slice(0, profile.chain);
      for (const other of others) {
        const p2 = this._entityPos(other);
        this._tracer(pos.x, pos.y, p2.x, p2.y, '#d3b5ff', 2, 'chain');
        this._damage(other, bullet.damage * 0.48, { color: '#d3b5ff', noCharge: true });
      }
    }
    if ((bullet.owner === 'main' || bullet.owner === 'fusion') && Object.keys(run.gear.ammo).length) {
      this._applyAmmoEffects(target, bullet.damage, run.gear.ammo, { skipThrough: true });
    }
  }

  _critChance() {
    const run = this.run;
    const core = run.gear.ammo.core || 0;
    return clamp(0.05 + run.bonusCrit + core * 0.07, 0, 0.75);
  }

  _critMult() {
    const core = this.run.gear.ammo.core || 0;
    return 2 + core * 0.18;
  }

  _shootGate(gate, z, damage, profile, muzzle) {
    const group = this.run.gateGroups.find((item) => item.lanes.includes(gate));
    const gz = group ? group.z : z;
    const p = this.proj(gate.x, gz);
    const hitY = p.y - 0.58 * this.roadHalf * p.s;
    this._tracer(muzzle.x, muzzle.y, { type: 'point', x: gate.x, z: gz, py: hitY }, profile.color, 2.4, 'gate');
    const crit = Math.random() < this._critChance();
    gate.choice.shield -= damage * (crit ? this._critMult() : 1);
    this._burst(p.x, hitY, gate.choice.color, crit ? 6 : 3, 90);
    if (Math.random() < 0.35) this._float(p.x + rand(-20, 20), hitY, `-${Math.round(damage)}`, '#fff0a6', 15 * this.scale, 0.45);
    if (gate.choice.shield <= 0) {
      gate.choice.shield = 0;
      this._reverseGate(gate, gate.choice);
      this._burst(p.x, hitY, '#ffe36a', 22, 240);
    }
  }

  _hitTargetWithProfile(target, damage, profile, opts = {}) {
    const run = this.run;
    const ammo = run.gear.ammo;
    const crit = Boolean(opts.crit);
    if (crit) damage *= 1;
    const primaryPos = this._entityPos(target);
    const doHit = (tgt, dmg, extra = {}) => {
      if (!tgt || tgt.dead) return;
      const pos = this._entityPos(tgt);
      this._tracer(primaryPos.x, primaryPos.y, pos, extra.color || profile.color, extra.width || 1.6, 'chain');
      this._damage(tgt, dmg, { color: extra.color || profile.color, crit: extra.crit ?? crit, noCharge: Boolean(opts.noCharge), source: 'gun' });
      if (extra.effects) this._applyAmmoEffects(tgt, dmg, extra.effects, opts);
    };
    this._damage(target, damage, { color: profile.color, crit, noCharge: Boolean(opts.noCharge), source: 'gun' });
    if (target.dead) return;
    if (profile.splash > 0) {
      const others = this._enemyTargets(8, { includeBoss: true }).filter((item) => item !== target && Math.abs((item.x ?? 0) - (target.x ?? 0)) < 1.8);
      for (const other of others.slice(0, 4)) doHit(other, damage * 0.46 * profile.splash, { color: '#ffac68', width: 2 });
      const pos = this._entityPos(target);
      this._explosion(pos.x, pos.y, '#ff9b62', 0.8);
    }
    if (profile.pierce > 0 && target.type === 'enemy') {
      const ahead = run.enemies
        .filter((e) => !e.dead && e !== target && e.z > target.z && e.z < target.z + 24 && Math.abs(e.x - target.x) < 0.5)
        .sort((a, b) => a.z - b.z).slice(0, profile.pierce);
      for (const other of ahead) doHit(other, damage * 0.62, { color: profile.color, width: 2 });
    }
    if (profile.chain > 0) {
      const others = this._enemyTargets(7, { includeBoss: true }).filter((item) => item !== target && !item.dead).slice(0, profile.chain);
      for (const other of others) doHit(other, damage * 0.48, { color: '#d3b5ff', width: 2 });
    }
    if (Object.keys(ammo).length) this._applyAmmoEffects(target, damage, ammo, opts);
  }

  _applyAmmoEffects(target, damage, ammo, opts = {}) {
    const run = this.run;
    const fireLv = ammo.fire || 0;
    if (fireLv > 0 && target.type === 'enemy') {
      target.burn = Math.max(target.burn, 2.4 + fireLv * 0.45);
      if (Math.random() < 0.5) {
        const others = this._enemyTargets(4, { includeBoss: false }).filter((e) => e !== target && Math.abs(e.x - target.x) < 1.1);
        for (const other of others.slice(0, 1 + fireLv)) {
          this._damage(other, damage * 0.22 * fireLv, { color: AMMO_COLORS.fire, noCharge: true, quiet: true });
        }
      }
    }
    const iceLv = ammo.ice || 0;
    if (iceLv > 0 && target.type === 'enemy') {
      target.freeze = Math.max(target.freeze, 1.4 + iceLv * 0.5);
      target.mark = Math.max(target.mark, 2.4 + iceLv * 0.5);
      if (target.mark > 0) {
        const bonus = 1 + 0.1 * iceLv;
        if (bonus > 1 && !opts.freezeApplied) this._damage(target, damage * (bonus - 1), { color: AMMO_COLORS.ice, noCharge: true, quiet: true });
      }
    }
    const sparkLv = ammo.spark || 0;
    if (sparkLv > 0) {
      const others = this._enemyTargets(5, { includeBoss: true }).filter((e) => e !== target && !e.dead).slice(0, 1 + sparkLv);
      for (const other of others) {
        this._tracer(this._entityPos(target).x, this._entityPos(target).y, this._entityPos(other).x, this._entityPos(other).y, AMMO_COLORS.spark, 1.4, 'chain');
        this._damage(other, damage * 0.3 * sparkLv, { color: AMMO_COLORS.spark, noCharge: true, quiet: true });
      }
    }
    const splitLv = ammo.split || 0;
    if (splitLv > 0 && Math.random() < 0.2 + splitLv * 0.06) {
      const others = this._enemyTargets(5, { includeBoss: true }).filter((e) => e !== target && !e.dead).slice(0, 1);
      for (const other of others) this._damage(other, damage * 0.45, { color: AMMO_COLORS.split, noCharge: true, quiet: true });
    }
    const throughLv = ammo.through || 0;
    if (throughLv > 0 && target.type === 'enemy' && opts.source !== 'pierce-extra' && !opts.skipThrough) {
      const extra = run.enemies.filter((e) => !e.dead && e !== target && e.z > target.z && e.z < target.z + 16 && Math.abs(e.x - target.x) < 0.4)
        .sort((a, b) => a.z - b.z).slice(0, 1 + throughLv);
      for (const other of extra) this._damage(other, damage * 0.55, { color: AMMO_COLORS.through, noCharge: true, quiet: true });
    }
  }

  _fireSidearms() {
    const run = this.run;
    const power = powerOf(run);
    const base = 24 * power;
    const muzzle = this._muzzlePos();
    for (const [id, level] of Object.entries(run.gear.side)) {
      const mult = 1 + (level - 1) * 0.22;
      if (id === 'orbit') {
        for (let i = 0; i < 2; i += 1) {
          const target = this._enemyTargets(1, { includeBoss: true })[0];
          if (target) this._tracer(muzzle.x + (i ? 90 : -90) * this.scale, muzzle.y - 42 * this.scale, this._entityPos(target).x, this._entityPos(target).y, '#b7ff83', 1.6, 'side');
          if (target) this._hitTargetWithProfile(target, base * 0.55 * mult, GUN_PROFILE.rifle, { noCharge: false });
        }
      } else if (id === 'plasma') {
        const target = this._enemyTargets(1, { includeBoss: true })[0];
        if (target) {
          const p = this._entityPos(target);
          this._tracer(muzzle.x - 50 * this.scale, muzzle.y - 30 * this.scale, p.x, p.y, '#ff995e', 4, 'side');
          this._damage(target, base * 1.05 * mult, { color: '#ff995e', source: 'side' });
          const others = this._enemyTargets(5, { includeBoss: true }).filter((e) => e !== target && Math.abs((e.x ?? 0) - (target.x ?? 0)) < 1.6);
          for (const other of others.slice(0, 2)) this._damage(other, base * 0.45 * mult, { color: '#ff995e', noCharge: true });
          this._explosion(p.x, p.y, '#ff995e', 0.7);
        }
      } else if (id === 'tesla') {
        const targets = this._enemyTargets(3 + level, { includeBoss: true });
        if (targets.length) {
          let from = this._entityPos(targets[0]);
          this._tracer(muzzle.x, muzzle.y - 20 * this.scale, from.x, from.y, '#cfb1ff', 2, 'side');
          for (const target of targets) {
            const p = this._entityPos(target);
            this._tracer(from.x, from.y, p.x, p.y, '#cfb1ff', 1.8, 'chain');
            this._damage(target, base * 0.7 * mult, { color: '#cfb1ff', source: 'side' });
            from = p;
          }
        }
      } else if (id === 'disk') {
        const targets = this._enemyTargets(3 + level, { includeBoss: true });
        for (const target of targets) {
          const p = this._entityPos(target);
          this._tracer(muzzle.x + (target.x < run.x ? -100 : 100) * this.scale, muzzle.y, p.x, p.y, '#9df5ff', 3.2, 'side');
          this._damage(target, base * 0.5 * mult, { color: '#9df5ff', source: 'side' });
          if (target.type === 'enemy') target.freeze = Math.max(target.freeze, 1.1);
        }
      } else if (id === 'drill') {
        const targets = this._enemyTargets(6, { includeBoss: true });
        const target = targets.sort((a, b) => (b.maxHP || 1) - (a.maxHP || 1))[0];
        if (target) {
          const p = this._entityPos(target);
          this._tracer(muzzle.x, muzzle.y, p.x, p.y, '#ffe27a', 3, 'side');
          this._damage(target, base * 1.8 * mult, { color: '#ffe27a', source: 'side' });
        }
      }
    }
  }

  _firePets() {
    const run = this.run;
    const base = 24 * powerOf(run);
    const muzzle = this._muzzlePos();
    for (const [id, level] of Object.entries(run.gear.pet)) {
      const mult = 1 + (level - 1) * 0.22;
      const targets = this._enemyTargets(5, { includeBoss: true });
      if (!targets.length) continue;
      const attack = (target, dmg, color, extra = {}) => {
        const p = this._entityPos(target);
        this._tracer(muzzle.x + (id === 'wolf' ? 100 : -100) * this.scale, muzzle.y + 20 * this.scale, p.x, p.y, color, extra.width || 2.2, 'pet');
        this._damage(target, dmg, { color, source: 'pet' });
        if (extra.burn && target.type === 'enemy') target.burn = Math.max(target.burn, 2.5);
        if (extra.splash) {
          this._explosion(p.x, p.y, color, 0.8);
          for (const other of targets.filter((e) => e !== target).slice(0, 2)) this._damage(other, dmg * 0.45, { color, noCharge: true });
        }
      };
      if (id === 'wolf') attack(targets[0], base * 1.15 * mult, '#ffb47a');
      else if (id === 'chopper') for (const target of targets.slice(0, 3)) attack(target, base * 0.55 * mult, '#b9ff85', { width: 1.6 });
      else if (id === 'titan') attack(targets[0], base * 1.0 * mult, '#d1b2ff', { splash: true, width: 3 });
      else if (id === 'warden') {
        for (const target of targets.slice(0, 2)) {
          attack(target, base * 0.7 * mult, '#9af5ff');
          if (target.type === 'enemy') target.freeze = Math.max(target.freeze, 1.3);
        }
        if (Math.random() < 0.3 && run.armor < 6) run.armor += 1;
      } else if (id === 'dragon') {
        for (const target of targets.slice(0, 4)) attack(target, base * 0.52 * mult, '#ff9b52', { burn: true, width: 2.8 });
      } else if (id === 'wisp') {
        for (let i = 0; i < 3; i += 1) attack(targets[i % targets.length], base * 0.55 * mult, '#d6ff9f', { width: 1.6 });
      }
    }
  }

  _fireSoldiers() {
    const run = this.run;
    if (!run.soldiers) return;
    const count = Math.min(24, run.soldiers);
    const ranger = Boolean(run.gear.troop.ranger);
    const squadAssist = ranger ? (this.settings.aimAssist !== false ? SQUAD_AIM_RANGER : 0.199) : SQUAD_AIM;
    const targets = this._enemyTargets(Math.min(6, count), { includeBoss: true, preferElite: ranger, assist: squadAssist });
    if (!targets.length) return;
    const power = powerOf(run);
    const rankMult = 1 + run.troopRank * 0.32 + (run.gear.troop.veteran || 0) * 0.18;
    const each = 8 * power * rankMult;
    for (let i = 0; i < count; i += 1) {
      const target = targets[i % targets.length];
      const spread = (i % 2 ? 1 : -1) * (0.03 + (i % 6) * 0.008);
      this._launchProjectile({
        gun: 'soldier', owner: 'soldier', target, damage: each, crit: false, spread,
        speed: 52 + (i % 5) * 2, pass: 1, color: '#ffe791', width: 1.1,
      });
    }
  }

  _muzzlePos() {
    const run = this.run;
    const p = this.proj(run.x, 0);
    return { x: p.x + 34 * this.unitScale, y: p.y - 92 * this.unitScale };
  }

  _entityPos(target) {
    if (!target) return { x: this.width / 2, y: this.height / 2 };
    if (target.type === 'point') {
      const p = this.proj(target.x, target.z);
      return { x: p.x, y: target.py ?? p.y - 80 * this.scale };
    }
    if (target.type === 'gate') {
      const group = this.run.gateGroups.find((g) => g.lanes.includes(target));
      const z = group ? group.z : 10;
      const p = this.proj(target.x, z);
      return { x: p.x, y: p.y - 0.58 * this.roadHalf * p.s };
    }
    const p = this.proj(target.x ?? 0, target.z ?? 0);
    if (target.type === 'boss') return { x: p.x, y: p.y - 110 * this.scale * p.s };
    return { x: p.x, y: p.y - 62 * this.scale * p.s };
  }

  _tracer(x1, y1, targetOrX, targetOrY, color = '#ffe27c', width = 2, kind = 'shot') {
    let x2;
    let y2;
    if (typeof targetOrX === 'number') {
      x2 = targetOrX;
      y2 = targetOrY;
    } else {
      const pos = this._entityPos(targetOrX);
      x2 = pos.x;
      y2 = pos.y;
    }
    const run = this.run;
    run.tracers.push({
      x1, y1, x2, y2, color, width: width * this.scale,
      life: kind === 'shot' ? 0.095 : kind === 'crit' ? 0.15 : 0.13,
      maxLife: kind === 'shot' ? 0.095 : kind === 'crit' ? 0.15 : 0.13,
      kind,
    });
    if (run.tracers.length > 140) run.tracers.splice(0, run.tracers.length - 140);
  }

  _damage(target, amount, opts = {}) {
    if (!target || target.dead) return;
    const run = this.run;
    const dmg = Math.max(0, amount);
    if (target.type === 'boss') {
      if (run.boss !== target) return;
      target.hp -= dmg;
      target.hitFlash = 0.12;
      if (opts.crit) this._float(this._entityPos(target).x + rand(-40, 40), this._entityPos(target).y - 60 * this.scale, `暴击 ${Math.round(dmg)}`, '#ffe36a', 19 * this.scale, 0.65);
      if (!opts.quiet && Math.random() < 0.3) this._float(this._entityPos(target).x + rand(-40, 40), this._entityPos(target).y - 40 * this.scale, `-${Math.round(dmg)}`, opts.crit ? '#ffe36a' : '#ffffff', (opts.crit ? 18 : 15) * this.scale, 0.5);
      this._hitSpark(target, opts.color || '#ffe27c', opts.crit);
      if (target.hp <= 0) this._killBoss();
      return;
    }
    if (target.type === 'enemy') {
      if (target.dead) return;
      let remaining = dmg;
      if (target.shield > 0) {
        const absorbed = Math.min(target.shield, remaining);
        target.shield -= absorbed;
        remaining -= absorbed;
      }
      if (remaining > 0) target.hp -= remaining;
      target.hitFlash = 0.12;
      this._hitSpark(target, opts.color || '#ffe27c', opts.crit);
      if (!opts.quiet && (opts.crit || Math.random() < 0.2)) {
        const p = this._entityPos(target);
        this._float(p.x + rand(-16, 16), p.y - 25 * this.scale, `${opts.crit ? '暴击 ' : ''}${Math.round(dmg)}`, opts.crit ? '#ffe36a' : '#e9fbff', (opts.crit ? 18 : 14) * this.scale, 0.45);
      }
      if (target.hp <= 0) this._killEnemy(target, opts);
    }
  }

  _hitSpark(target, color, crit) {
    if ((this.settings.effects ?? 1) <= 0.05) return;
    const now = performance.now();
    if (now - this.lastHitSound > 55) {
      this.lastHitSound = now;
      this.hooks.onSound?.('hit');
    }
    if (crit) {
      const p = this._entityPos(target);
      this._burst(p.x, p.y, color, 5, 110);
    }
  }

  _killEnemy(enemy, opts = {}) {
    if (enemy.dead) return;
    enemy.dead = true;
    const run = this.run;
    const p = this._entityPos(enemy);
    run.kills += 1;
    run.combo += 1;
    run.comboTimer = 2.35;
    run.maxCombo = Math.max(run.maxCombo, run.combo);
    const elite = enemy.def.elite;
    const gain = Math.round(enemy.scoreBase * comboMult(run) * (1 + Math.min(0.25, run.combo * 0.003)));
    run.score += gain;
    run.killBounty += 1;
    run.creditProgress += 0.25;
    if (run.creditProgress >= 1) {
      run.creditProgress -= 1;
      run.credits += 1;
    }
    if (!opts.noCharge && run.support < 100) run.support = Math.min(100, run.support + (elite ? 5 : 1.8));
    if (enemy.side) {
      run.pressure[enemy.side] = Math.max(0, run.pressure[enemy.side] - (elite ? 3 : 1));
      if (run.breach && run.breach.side === enemy.side) {
        run.breach.kills += elite ? 3 : 1;
        if (run.breach.kills >= 3) this._resolveBreach(true);
      }
    }
    if (run.killBounty >= run.bountyGoal) {
      run.killBounty = 0;
      run.credits += 1;
      run.overdrive = Math.max(run.overdrive, 1.6);
      this._float(p.x, p.y - 55 * this.scale, t(this.lang, 'bountyBoost'), '#ffe16d', 21 * this.scale, 1.2);
      this.hooks.onSound?.('overdrive');
      this.hooks.onToast?.(`${t(this.lang, 'floatOverdrive')} · +1 ${t(this.lang, 'credits')}`, 'gold');
    }
    this._burst(p.x, p.y, elite ? '#ff85d9' : '#ffc06d', elite ? 24 : 11, elite ? 260 : 170);
    if (elite) this._explosion(p.x, p.y, '#ff85d9', 1.0);
    const now = performance.now();
    if (now - this.lastKillSound > 45) {
      this.lastKillSound = now;
      this.hooks.onSound?.(elite ? 'elite' : 'kill');
    }
    this.shake = Math.max(this.shake, elite ? 8 : 1.5);
    if (run.combo > 0 && run.combo % 25 === 0) {
      run.hp = Math.min(run.maxHP, run.hp + 1);
      this._float(p.x, p.y - 80 * this.scale, `连击 ${run.combo}`, '#ffe16d', 23 * this.scale, 1.0);
    }
  }

  _killBoss() {
    const run = this.run;
    const boss = run.boss;
    if (!boss) return;
    const p = this._entityPos(boss);
    boss.dead = true;
    run.boss = null;
    run.bossCount += 1;
    run.bossIndex += 1;
    run.score += 5000 + run.combo * 12;
    run.credits += 6;
    run.creditProgress += 0.5;
    run.support = Math.min(100, run.support + 35);
    run.overdrive = Math.max(run.overdrive, 2.2);
    run.nextBossAt = run.distance + BOSS_SPACING;
    for (const enemy of run.enemies) {
      if (!enemy.dead) {
        enemy.dead = true;
        this._burst(this._entityPos(enemy).x, this._entityPos(enemy).y, '#ffc36a', 5, 140);
      }
    }
    run.enemies = [];
    run.enemyShots = [];
    run.strike = null;
    this._explosion(p.x, p.y, '#ffb34f', 2.2);
    this._burst(p.x, p.y, '#ffe37a', 48, 360);
    this._float(p.x, p.y - 150 * this.scale, t(this.lang, 'floatBossDown'), '#ffe36a', 32 * this.scale, 1.6);
    this.flash = Math.max(this.flash, 0.5);
    this.flashColor = '255,222,130';
    this.shake = Math.max(this.shake, 20);
    this.hooks.onSound?.('bossdown');
    this.hooks.onToast?.(`${t(this.lang, 'floatBossDown')} · +6 ${t(this.lang, 'credits')}`, 'gold');
    // Give the explosion a beat, then open the chest cards.
    run.bossChestTimer = 0.85;
    run.nextEliteAt = Math.max(run.nextEliteAt, run.time + 8);
  }

  _updateEffects(dt) {
    const run = this.run;
    for (const tr of run.tracers) tr.life -= dt;
    run.tracers = run.tracers.filter((tr) => tr.life > 0);
    for (const particle of run.particles) {
      particle.life -= dt;
      if (particle.type === 'ring') {
        particle.r += particle.vr * dt;
      } else {
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.vy += (particle.gravity ?? 260) * dt;
        particle.vx *= 1 - 1.5 * dt;
      }
    }
    run.particles = run.particles.filter((particle) => particle.life > 0);
    for (const item of run.floating) {
      item.life -= dt;
      item.y += item.vy * dt;
      item.vy *= 1 - 1.1 * dt;
    }
    run.floating = run.floating.filter((item) => item.life > 0);
    if (run.bossChestTimer !== undefined && run.bossChestTimer !== null) {
      run.bossChestTimer -= dt;
      if (run.bossChestTimer <= 0) {
        run.bossChestTimer = null;
        this._openChest();
      }
    }
  }

  _burst(x, y, color, count = 12, speed = 170) {
    const effectLevel = this.settings.effects ?? 1;
    if (effectLevel <= 0.05) return;
    const run = this.run;
    const n = Math.max(2, Math.round(count * Math.min(1.3, effectLevel)));
    for (let i = 0; i < n; i += 1) {
      const angle = rand(0, TAU);
      const v = rand(speed * 0.25, speed);
      run.particles.push({
        type: 'dot', x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - rand(0, 40),
        life: rand(0.25, 0.6), maxLife: 0.6, size: rand(1.5, 4.2) * this.scale, color, gravity: 280,
      });
    }
    if (run.particles.length > 420) run.particles.splice(0, run.particles.length - 420);
  }

  _explosion(x, y, color, size = 1) {
    const run = this.run;
    run.particles.push({ type: 'ring', x, y, r: 8 * size, vr: 190 * size, life: 0.32, maxLife: 0.32, size: 3 * size, color });
    this._burst(x, y, color, Math.round(14 * size), 200 * size);
  }

  _float(x, y, text, color = '#ffffff', size = 20, life = 0.9) {
    const run = this.run;
    if (!run) return;
    run.floating.push({ x, y, text: String(text), color, size, life, maxLife: life, vy: -48 * this.scale });
    if (run.floating.length > 36) run.floating.shift();
  }

  _openChest() {
    const run = this.run;
    this.cards = this._generateCards();
    this.awaitingCards = true;
    this.keys.left = false;
    this.keys.right = false;
    this.hooks.onSound?.('chest');
    this.hooks.onCards?.(this.cards, run.credits);
  }

  _generateCards() {
    const run = this.run;
    const gearCandidates = [];
    for (const item of GEAR_LIST) {
      let level = 0;
      if (item.slot === 'gun') level = gunLevel(run, item.id);
      else level = run.gear[item.slot]?.[item.id] || 0;
      if (level >= 3) continue;
      if (level === 0 && item.unlock > run.bossCount) continue;
      let weight = level > 0 ? 2.6 : 1.35 + (item.unlock === 0 ? 0.25 : 0);
      if (item.slot === 'gun') {
        if (item.id === run.primary) weight *= 1.25;
        if (level === 0 && run.gunPicked && item.id !== run.primary) weight *= 0.82;
      }
      if (item.slot === 'troop' && run.soldiers >= 24) weight *= 0.25;
      gearCandidates.push({ item, level, weight });
    }
    const gearPicks = [];
    const usedGear = new Set();
    const gearCount = gearCandidates.length >= 2 ? (Math.random() < 0.68 ? 2 : 1) : gearCandidates.length;
    for (let i = 0; i < gearCount; i += 1) {
      const pool = gearCandidates.filter((entry) => !usedGear.has(entry.item.id));
      const chosen = weightedPick(pool, (entry) => entry.weight);
      if (!chosen) break;
      usedGear.add(chosen.item.id);
      gearPicks.push(this._makeGearCard(chosen.item, chosen.level));
    }
    const statPool = STAT_CARDS.filter((def) => {
      switch (def.effect) {
        case 'rounds': return run.rounds < 6;
        case 'rate': return run.bonusRate < 2.399;
        case 'power': return run.bonusPower < 3.999;
        case 'armor': return run.armor < 6;
        case 'range': return run.range < 42;
        case 'crit': return run.bonusCrit < 0.65;
        default: return true;
      }
    });
    const statPicks = [];
    while (statPicks.length + gearPicks.length < 3 && statPool.length) {
      const idx = Math.floor(Math.random() * statPool.length);
      const def = statPool.splice(idx, 1)[0];
      statPicks.push({
        key: `stat:${def.id}`, kind: 'stat', id: def.id, name: def.name, nameEn: def.en, desc: def.desc, descEn: def.enDesc,
        effect: def.effect, amount: def.amount, icon: def.icon, color: def.tag, tag: '强化', level: 0,
      });
    }
    return shuffle([...gearPicks, ...statPicks]);
  }

  _makeGearCard(item, level) {
    const run = this.run;
    let action = 'new';
    if (item.slot === 'gun') {
      if (level > 0 && item.id === run.primary) action = 'upgrade';
      else if (level > 0) action = 'upgrade';
      else if (!run.gunPicked && item.id !== 'rifle') action = 'new';
      else action = 'fusion';
    } else if (level > 0) action = 'upgrade';
    return {
      key: `gear:${item.id}`, kind: 'gear', gearId: item.id, slot: item.slot, id: item.id,
      name: item.name, nameEn: item.nameEn, note: item.note, noteEn: item.noteEn, tag: TAGS[item.tag]?.name || '基础',
      tagEn: TAGS[item.tag]?.en || 'Basic', color: TAGS[item.tag]?.color || '#6be9ff',
      level, nextLevel: Math.min(3, level + 1), action,
    };
  }

  selectCard(index) {
    if (!this.awaitingCards) return false;
    const card = this.cards[index];
    if (!card) return false;
    this._applyCard(card);
    this.cards = [];
    this.awaitingCards = false;
    this.paused = false;
    this.lastTs = 0;
    this.run.fireTimer = 0.25;
    this.run.spawnTimer = Math.max(this.run.spawnTimer, 0.8);
    this.hooks.onSound?.('card');
    this.hooks.onCardsClosed?.();
    return true;
  }

  rerollCards() {
    if (!this.awaitingCards) return false;
    const run = this.run;
    if (run.credits < CARD_REROLL_COST) {
      this.hooks.onToast?.(t(this.lang, 'noCredits'), 'danger');
      return false;
    }
    run.credits -= CARD_REROLL_COST;
    this.cards = this._generateCards();
    this.hooks.onSound?.('click');
    this.hooks.onCards?.(this.cards, run.credits);
    return true;
  }

  _applyCard(card) {
    const run = this.run;
    run.upgradesCount += 1;
    let name = this.lang === 'en' || this.lang === 'ja' ? card.nameEn : card.name;
    if (card.kind === 'stat') {
      switch (card.effect) {
        case 'rounds': run.rounds = Math.min(6, run.rounds + card.amount); break;
        case 'power': run.bonusPower = Math.min(4, run.bonusPower + card.amount); break;
        case 'rate': run.bonusRate = Math.min(2.4, run.bonusRate + card.amount); break;
        case 'maxhp': run.maxHP += card.amount; run.hp = Math.min(run.maxHP, run.hp + card.amount); break;
        case 'armor': run.armor = Math.min(6, run.armor + card.amount); break;
        case 'crit': run.bonusCrit = Math.min(0.65, run.bonusCrit + card.amount); break;
        case 'support': run.support = Math.min(100, run.support + card.amount); break;
        case 'range': run.range = Math.min(42, run.range + card.amount); break;
        default: break;
      }
    } else if (card.kind === 'gear') {
      this._acquireGear(card.gearId, false);
    }
    run.upgradeLog.push({ key: card.key, name, kind: card.kind });
    const p = this.proj(run.x, 0);
    this._float(p.x, p.y - 190 * this.scale, `${t(this.lang, 'cardPicked', { name })}`, card.color || '#ffe36a', 24 * this.scale, 1.4);
    this.hooks.onToast?.(t(this.lang, 'cardPicked', { name }), 'gold');
    this.hooks.onGear?.(card.gearId || card.id);
  }

  _acquireGear(id, fromGate = false) {
    const run = this.run;
    const item = GEAR_BY_ID[id];
    if (!item) return;
    const slot = item.slot;
    if (slot === 'gun') {
      const owned = gunLevel(run, id);
      if (owned > 0) {
        if (id === run.primary) {
          run.gear.gun[id] = Math.min(3, owned + 1);
        } else {
          const fusion = run.fusions.find((f) => f.id === id);
          if (fusion) {
            fusion.level = Math.min(3, fusion.level + 1);
            run.gear.gun[id] = fusion.level;
          } else {
            run.fusions.push({ id, level: 1 });
            run.gear.gun[id] = 1;
          }
        }
      } else if (!run.gunPicked && id !== 'rifle') {
        const previousPrimary = run.primary;
        run.primary = id;
        run.gunPicked = true;
        run.gear.gun[id] = 1;
        if (previousPrimary !== id && gunLevel(run, previousPrimary) > 0 && !run.fusions.some((f) => f.id === previousPrimary)) {
          run.fusions.push({ id: previousPrimary, level: 1 });
        }
      } else if (id !== run.primary) {
        run.gear.gun[id] = 1;
        run.fusions.push({ id, level: 1 });
      } else {
        run.gear.gun.rifle = Math.min(3, (run.gear.gun.rifle || 1) + 1);
      }
      this.hooks.onGear?.(id);
      return;
    }
    const levels = run.gear[slot];
    const before = levels[id] || 0;
    levels[id] = Math.min(3, before + 1);
    if (slot === 'troop') {
      if (!fromGate) this._addSoldiers(6, false);
      if (id === 'medic' && before === 0) this._addSoldiers(1, false);
    } else if (slot === 'suit') {
      if (id === 'plate' && before === 0) run.armor = Math.min(6, run.armor + 2);
      if (id === 'aegis' && before === 0) run.armor = Math.min(6, run.armor + 1);
    } else if (slot === 'ammo' && id === 'core' && before === 0) {
      run.bonusCrit = Math.min(0.65, run.bonusCrit + 0.03);
    }
    this.hooks.onGear?.(id);
  }

  useSupport() {
    if (!this.running || this.paused || this.awaitingCards || this.finished) return false;
    const run = this.run;
    if (run.support < 100 || run.supportCooldown > 0) {
      if (run.support >= 100 && run.supportCooldown > 0) {
        this.hooks.onToast?.(`${t(this.lang, 'support')} ${run.supportCooldown.toFixed(1)}s`, 'cyan');
      } else {
        this.hooks.onToast?.(`${t(this.lang, 'support')} ${Math.floor(run.support)}%`, 'cyan');
      }
      return false;
    }
    const targets = run.enemies.filter((enemy) => !enemy.dead).sort((a, b) => a.z - b.z).slice(0, 10);
    if (run.boss) targets.push(run.boss);
    if (!targets.length && !run.strike) {
      this.hooks.onToast?.(t(this.lang, 'noTargets'), 'cyan');
      return false;
    }
    const power = powerOf(run);
    const topX = this.width * rand(0.35, 0.65);
    for (const target of targets) {
      const p = this._entityPos(target);
      this._tracer(topX + rand(-80, 80) * this.scale, -30, p.x, p.y, '#ffd55a', 4.5, 'support');
      this._explosion(p.x, p.y, '#ffb64b', 1.0);
      this._damage(target, target.type === 'boss' ? 480 * power : 170 * power, { color: '#ffb64b', noCharge: true, source: 'support', quiet: true });
    }
    if (run.strike) {
      run.strike = null;
      run.nextStrikeAt = run.time + rand(18, 24);
      this._float(this.width * 0.5, this.height * 0.55, t(this.lang, 'floatDodged'), '#fff09a', 23 * this.scale, 0.9);
    }
    const meta = this.hooks.getMeta?.();
    if ((meta?.bases?.support || 0) >= 5) run.armor = Math.min(6, run.armor + 1);
    run.support = 0;
    run.supportCooldown = 16;
    run.supportUsed += 1;
    run.supportReadyNotified = false;
    run.overdrive = Math.max(run.overdrive, 2.2);
    run.score += 300;
    this.flash = Math.max(this.flash, 0.55);
    this.flashColor = '255,220,130';
    this.shake = Math.max(this.shake, 18);
    this.hooks.onSound?.('support');
    this._float(this.width * 0.5, this.height * 0.55, t(this.lang, 'floatSupport'), '#ffe36a', 32 * this.scale, 1.2);
    this.hooks.onToast?.(t(this.lang, 'floatSupport'), 'gold');
    return true;
  }

  finishRun(reason = 'manual') {
    if (this.finished) return;
    this.finished = true;
    this.running = false;
    this.paused = false;
    this.awaitingCards = false;
    this.keys.left = false;
    this.keys.right = false;
    this.pointer = null;
    const summary = this.getSummary(reason);
    this.hooks.onEnd?.(summary);
  }

  getSummary(reason = 'manual') {
    const run = this.run;
    if (!run) return null;
    const invested = {};
    for (const slot of SLOT_ORDER) invested[slot] = 0;
    for (const { id, level } of allGunLevels(run)) invested.gun += level + (id === run.primary ? run.primaryLevel - 1 : 0);
    for (const slot of SLOT_ORDER.slice(1)) {
      invested[slot] = Object.values(run.gear[slot]).reduce((a, b) => a + b, 0);
    }
    invested.troop += Math.floor(run.soldiers / 6);
    const build = Object.entries(invested).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0).slice(0, 2).map(([k]) => k);
    return {
      reason, score: Math.round(run.score), distance: Math.round(run.distance), time: run.time,
      kills: run.kills, bosses: run.bossCount, maxCombo: run.maxCombo, perfectGates: run.perfectGates,
      extremeDodges: run.extremeDodges, damageTaken: Math.round(run.damageTaken), credits: run.credits,
      gatesPassed: run.gatesPassed, build, upgrades: run.upgradesCount, zoneIndex: run.zoneIndex,
      run: JSON.parse(JSON.stringify(run)),
    };
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

  proj(x, z) {
    const s = 1 / (1 + Math.max(0, z) * 0.06);
    return {
      x: this.centerX + x * this.roadHalf * s,
      y: this.horizonY + (this.nearY - this.horizonY) * s,
      s,
    };
  }

  _render(time, dt) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const run = this.run;
    if (!run) return;
    const settings = this.settings;
    this.centerX = W / 2 - run.x * this.roadHalf * 0.065 * (settings.cameraFollow ?? 1);
    const effects = settings.effects ?? 1;
    ctx.save();
    if (effects > 0.05 && this.shake > 0.15) {
      const s = this.shake * Math.min(1.3, effects);
      ctx.translate(rand(-s, s), rand(-s, s));
    }
    this._drawBackdrop(time, run);
    this._drawRoad(time, run);
    if (run.strike) this._drawStrike(run.strike, time);
    if (run.enemyShots.length) this._drawEnemyShots(time);
    const drawables = [];
    for (const group of run.gateGroups) drawables.push({ z: group.z, kind: 'gate', obj: group });
    for (const enemy of run.enemies) if (!enemy.dead) drawables.push({ z: enemy.z, kind: 'enemy', obj: enemy });
    if (run.boss) drawables.push({ z: run.boss.z, kind: 'boss', obj: run.boss });
    drawables.sort((a, b) => b.z - a.z);
    for (const item of drawables) {
      if (item.kind === 'gate') this._drawGateGroup(item.obj, time);
      else if (item.kind === 'enemy') this._drawEnemy(item.obj, time);
      else this._drawBoss(item.obj, time);
    }
    this._drawProjectiles();
    this._drawTracers();
    this._drawPlayer(time, run);
    this._drawParticles();
    this._drawFloating();
    if (run.overdrive > 0 && effects > 0.05) this._drawSpeedLines(time);
    ctx.restore();
    const gradeTheme = BIOMES[run.zoneIndex % BIOMES.length].theme;
    ctx.fillStyle = `rgba(255,160,92,${['ice', 'city', 'orbit'].includes(gradeTheme) ? 0.035 : 0.075})`;
    ctx.fillRect(0, 0, W, H);
    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(${this.flashColor},${Math.min(0.55, this.flash * 0.6)})`;
      ctx.fillRect(0, 0, W, H);
    }
    this.flash *= Math.exp(-dt * 7.5);
    this.shake *= Math.exp(-dt * 8.5);
    if (run.hp / run.maxHP < 0.32 && run.hp > 0) {
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, 'rgba(255,30,45,0)');
      g.addColorStop(0.72, `rgba(255,30,45,${0.08 + 0.05 * Math.sin(time * 6)})`);
      g.addColorStop(1, 'rgba(255,30,45,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  _drawBackdrop(time, run) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const hz = this.horizonY;
    const biome = BIOMES[run.zoneIndex % BIOMES.length];
    const sky = ctx.createLinearGradient(0, 0, 0, hz + 8);
    sky.addColorStop(0, biome.skyTop);
    sky.addColorStop(0.62, biome.skyMid);
    sky.addColorStop(1, biome.horizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, hz + 8);

    // Stars for dark biomes.
    if (['city', 'tundra', 'orbit', 'storm'].includes(biome.id)) {
      ctx.save();
      for (let i = 0; i < 44; i += 1) {
        const x = hash(i * 2.13) * W;
        const y = hash(i * 7.31) * hz * 0.72;
        const a = 0.25 + 0.5 * Math.abs(Math.sin(time * 1.2 + i));
        ctx.fillStyle = `rgba(210,238,255,${a})`;
        ctx.fillRect(x, y, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
      }
      ctx.restore();
    }

    // Sun / moon with a soft radial halo.
    const sunX = W * (biome.theme === 'city' ? 0.7 : 0.67);
    const sunY = hz * 0.52;
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, H * 0.27);
    glow.addColorStop(0, this._hexA(biome.sun, 0.7));
    glow.addColorStop(0.24, this._hexA(biome.sun, 0.32));
    glow.addColorStop(1, this._hexA(biome.sun, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - H * 0.3, sunY - H * 0.3, H * 0.6, H * 0.6);
    ctx.fillStyle = this._hexA(biome.sun, 0.92);
    ctx.beginPath();
    ctx.arc(sunX, sunY, Math.max(22, H * 0.052), 0, TAU);
    ctx.fill();

    // Thin high clouds drifting slowly.
    ctx.save();
    for (let i = 0; i < 6; i += 1) {
      const cx = ((hash(i * 3.7) + time * 0.003 + run.distance * 0.00003) % 1.25 - 0.1) * W;
      const cy = hz * (0.16 + hash(i * 5.1) * 0.5);
      const cw = W * (0.11 + hash(i * 1.3) * 0.11);
      const ch = cw * 0.11;
      ctx.fillStyle = this._hexA(biome.haze, 0.08 + (i % 3) * 0.025);
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, TAU);
      ctx.ellipse(cx + cw * 0.42, cy + ch * 0.3, cw * 0.62, ch * 0.7, 0, 0, TAU);
      ctx.ellipse(cx - cw * 0.35, cy + ch * 0.4, cw * 0.55, ch * 0.6, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    this._drawHorizonSilhouette(biome, time, run);

    // Sea / ground plane below the horizon.
    const sea = ctx.createLinearGradient(0, hz, 0, H);
    sea.addColorStop(0, biome.seaTop);
    sea.addColorStop(0.45, this._mixHex(biome.seaTop, biome.seaBottom, 0.45));
    sea.addColorStop(1, biome.seaBottom);
    ctx.fillStyle = sea;
    ctx.fillRect(0, hz, W, H - hz);

    // Sun reflection streak.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const refl = ctx.createLinearGradient(0, hz, 0, H * 0.62);
    refl.addColorStop(0, this._hexA(biome.sun, 0.3));
    refl.addColorStop(1, this._hexA(biome.sun, 0));
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.moveTo(sunX - W * 0.045, hz);
    ctx.lineTo(sunX + W * 0.045, hz);
    ctx.lineTo(sunX + W * 0.16, H * 0.7);
    ctx.lineTo(sunX - W * 0.16, H * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Scrolling wave shimmer.
    ctx.save();
    for (let i = 0; i < 18; i += 1) {
      const p = (i + 1) / 18;
      const y = hz + Math.pow(p, 1.8) * (H - hz) * 0.7;
      const amp = 8 + p * 36;
      const speed = 0.35 + p * 1.25;
      const offset = ((run.distance * 1.5 + i * 97) % (W + 260)) - 130;
      const x = (offset + Math.sin(time * speed + i * 1.8) * amp) % (W + 260) - 80;
      ctx.strokeStyle = this._hexA(biome.haze, 0.07 + p * 0.07);
      ctx.lineWidth = 1 + p * 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 40 + p * 110, y);
      ctx.stroke();
    }
    ctx.restore();

    // Warm haze at the horizon.
    const haze = ctx.createLinearGradient(0, hz - 22, 0, hz + 52);
    haze.addColorStop(0, this._hexA(biome.haze, 0));
    haze.addColorStop(0.45, this._hexA(biome.haze, 0.22));
    haze.addColorStop(1, this._hexA(biome.haze, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, hz - 22, W, 74);
    this._drawSideBanks(biome, time, run);
  }

  _drawSideBanks(biome, time, run) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const hz = this.horizonY;
    const palettes = {
      bay: ['#c1a186', '#8d7669', '#5c565c'],
      desert: ['#d59a61', '#9b6045', '#5a3c42'],
      ice: ['#cce8f3', '#82a5bd', '#456380'],
      city: ['#473b70', '#2b2649', '#15162e'],
      forest: ['#83a77c', '#4d786d', '#294844'],
      lava: ['#916052', '#5d3b3f', '#2c1e2a'],
      orbit: ['#555b8e', '#323966', '#181c3c'],
    };
    const pal = palettes[biome.theme] || palettes.bay;
    const top = hz + 30;
    const bankGradient = ctx.createLinearGradient(0, top, 0, H);
    bankGradient.addColorStop(0, this._hexA(pal[0], 0));
    bankGradient.addColorStop(0.07, this._hexA(pal[0], 0.9));
    bankGradient.addColorStop(0.42, this._hexA(pal[1], 0.95));
    bankGradient.addColorStop(1, this._hexA(pal[2], 0.98));
    ctx.fillStyle = bankGradient;
    ctx.fillRect(0, top, W, H - top);

    // Thin shoreline glow where the land meets the water.
    const shore = ctx.createLinearGradient(0, top - 4, 0, top + 20);
    shore.addColorStop(0, this._hexA(biome.haze, 0));
    shore.addColorStop(0.45, this._hexA(biome.haze, 0.28));
    shore.addColorStop(1, this._hexA(pal[0], 0));
    ctx.fillStyle = shore;
    ctx.fillRect(0, top - 4, W, 24);

    ctx.save();
    if (biome.theme === 'bay') {
      // Harbour container stacks, cranes and concrete docks.
      const colors = ['#b75f46', '#4c8093', '#c79c5a', '#6f7c90', '#9a6351'];
      for (let side = 0; side < 2; side += 1) {
        for (let i = 0; i < 9; i += 1) {
          const seed = i + side * 11;
          const x = side === 0 ? W * (0.015 + i * 0.055) : W * (0.99 - i * 0.055);
          const y = H * (0.36 + hash(seed * 3.1) * 0.34);
          const w = W * (0.045 + hash(seed * 1.7) * 0.018);
          const h = H * (0.018 + hash(seed * 2.4) * 0.018);
          const c = colors[Math.floor(hash(seed * 4.2) * colors.length)];
          ctx.globalAlpha = 0.72;
          ctx.fillStyle = c;
          ctx.fillRect(x - w / 2, y, w, h);
          ctx.fillStyle = this._hexA('#fff0d6', 0.16);
          ctx.fillRect(x - w / 2, y, w, Math.max(1, h * 0.16));
          ctx.fillStyle = 'rgba(8,18,32,0.18)';
          ctx.fillRect(x - w / 2, y + h * 0.82, w, Math.max(1, h * 0.18));
        }
        ctx.strokeStyle = 'rgba(244,222,193,0.22)';
        ctx.lineWidth = Math.max(1, H * 0.002);
        for (let i = 0; i < 4; i += 1) {
          const y = top + (H - top) * (0.12 + i * 0.19);
          ctx.beginPath();
          ctx.moveTo(side === 0 ? 0 : W * 0.5, y);
          ctx.lineTo(side === 0 ? W * 0.5 : W, y - 12);
          ctx.stroke();
        }
      }
    } else if (biome.theme === 'desert') {
      for (let i = 0; i < 7; i += 1) {
        const x = W * (0.04 + i * 0.15) + (i % 2) * 12;
        const y = top + (H - top) * (0.25 + hash(i * 2.2) * 0.55);
        ctx.strokeStyle = this._hexA('#ffe1b6', 0.18);
        ctx.lineWidth = Math.max(2, H * 0.006);
        ctx.beginPath();
        ctx.ellipse(x, y, W * 0.13, H * 0.03, -0.08, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
    } else if (biome.theme === 'ice') {
      for (let i = 0; i < 10; i += 1) {
        const x = W * hash(i * 3.3);
        const y = top + (H - top) * (0.15 + hash(i * 7.1) * 0.7);
        const s = W * (0.04 + hash(i * 2.6) * 0.055);
        ctx.fillStyle = this._hexA('#f4ffff', 0.14 + hash(i) * 0.08);
        ctx.beginPath();
        ctx.moveTo(x, y - s * 0.4);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x, y + s * 0.3);
        ctx.lineTo(x - s, y);
        ctx.closePath();
        ctx.fill();
      }
    } else if (biome.theme === 'city') {
      for (let i = 0; i < 20; i += 1) {
        const side = i % 2;
        const x = side === 0 ? W * hash(i * 4.3) * 0.48 : W * (0.52 + hash(i * 4.3) * 0.48);
        const y = top + (H - top) * hash(i * 6.1);
        ctx.fillStyle = this._hexA(i % 3 === 0 ? biome.edge : biome.accent, 0.18 + 0.08 * Math.sin(time * 2 + i));
        ctx.fillRect(x, y, Math.max(3, W * 0.006), Math.max(2, H * 0.004));
        if (i % 4 === 0) ctx.fillRect(x + W * 0.012, y - H * 0.02, Math.max(2, W * 0.003), H * 0.05);
      }
    } else if (biome.theme === 'forest') {
      for (let i = 0; i < 12; i += 1) {
        const x = W * hash(i * 3.7);
        const y = top + (H - top) * (0.15 + hash(i * 5.9) * 0.7);
        const s = W * (0.025 + hash(i * 2.3) * 0.04);
        ctx.fillStyle = this._hexA('#c2edb0', 0.12);
        ctx.beginPath();
        ctx.arc(x, y, s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = this._hexA('#173b3c', 0.25);
        ctx.fillRect(x - s * 0.1, y + s * 0.5, s * 0.2, s * 0.7);
      }
    } else if (biome.theme === 'lava') {
      for (let i = 0; i < 9; i += 1) {
        const x = W * hash(i * 5.1);
        const y = top + (H - top) * (0.2 + hash(i * 3.3) * 0.6);
        ctx.strokeStyle = this._hexA('#ffb04d', 0.2 + 0.1 * Math.sin(time * 2.5 + i));
        ctx.lineWidth = Math.max(1.4, H * 0.0028);
        ctx.beginPath();
        ctx.moveTo(x - W * 0.03, y);
        ctx.lineTo(x, y + H * 0.015);
        ctx.lineTo(x + W * 0.02, y + H * 0.035);
        ctx.lineTo(x + W * 0.045, y + H * 0.04);
        ctx.stroke();
      }
    } else if (biome.theme === 'orbit') {
      ctx.strokeStyle = 'rgba(186,182,255,0.15)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 7; i += 1) {
        const y = top + (H - top) * (i / 7);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      for (let i = 0; i < 10; i += 1) {
        const x = (W / 10) * i;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(W * 0.5 + (x - W * 0.5) * 1.4, H);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawHorizonSilhouette(biome, time, run) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const hz = this.horizonY;
    const dark = this._hexA(this._mixHex(biome.skyTop, '#020815', 0.55), 0.86);
    const mid = this._hexA(this._mixHex(biome.skyMid, biome.skyTop, 0.5), 0.8);
    ctx.save();
    if (biome.theme === 'bay') {
      ctx.fillStyle = mid;
      for (let i = 0; i < 26; i += 1) {
        const x = (i / 26) * W + (hash(i * 2.2) - 0.5) * 34;
        const w = W * (0.018 + hash(i * 4.1) * 0.028);
        const h = H * (0.025 + hash(i * 8.9) * 0.075);
        ctx.fillRect(x, hz - h, w, h + 2);
        if (i % 4 === 0) ctx.fillRect(x + w * 0.42, hz - h - H * 0.02, Math.max(2, w * 0.12), H * 0.02);
      }
      ctx.strokeStyle = dark;
      ctx.lineWidth = Math.max(2, H * 0.004);
      for (let i = 0; i < 4; i += 1) {
        const x = W * (0.1 + i * 0.25);
        const h = H * (0.07 + (i % 2) * 0.025);
        ctx.beginPath();
        ctx.moveTo(x, hz);
        ctx.lineTo(x, hz - h);
        ctx.lineTo(x + W * 0.075, hz - h * 0.72);
        ctx.moveTo(x, hz - h);
        ctx.lineTo(x - W * 0.045, hz - h * 0.7);
        ctx.moveTo(x - W * 0.045, hz - h * 0.7);
        ctx.lineTo(x - W * 0.045, hz);
        ctx.stroke();
      }
    } else if (biome.theme === 'desert') {
      for (let layer = 0; layer < 2; layer += 1) {
        ctx.fillStyle = layer === 0 ? mid : dark;
        ctx.beginPath();
        ctx.moveTo(0, hz + 1);
        const step = W / 12;
        for (let i = 0; i <= 12; i += 1) {
          const peak = H * (layer === 0 ? 0.035 : 0.02) + hash(i * 2.1 + layer * 7) * H * (layer === 0 ? 0.085 : 0.055);
          ctx.lineTo(i * step, hz - peak);
          if (i < 12) ctx.lineTo((i + 0.52) * step, hz - peak * 0.5);
        }
        ctx.lineTo(W, hz + 2);
        ctx.closePath();
        ctx.fill();
      }
    } else if (biome.theme === 'ice') {
      for (let layer = 0; layer < 2; layer += 1) {
        ctx.fillStyle = layer === 0 ? mid : dark;
        ctx.beginPath();
        ctx.moveTo(0, hz + 2);
        for (let i = 0; i <= 8; i += 1) {
          const x = i * (W / 8) + (hash(i * 5 + layer) - 0.5) * 50;
          const h = H * (layer === 0 ? 0.08 : 0.045) * (0.5 + hash(i * 3.1 + layer * 4));
          ctx.lineTo(x - W * 0.06, hz);
          ctx.lineTo(x, hz - h);
          ctx.lineTo(x + W * 0.055, hz);
        }
        ctx.lineTo(W, hz + 2);
        ctx.closePath();
        ctx.fill();
        if (layer === 0) {
          ctx.fillStyle = this._hexA('#dffaff', 0.22);
          for (let i = 0; i <= 8; i += 1) {
            const x = i * (W / 8) + (hash(i * 5) - 0.5) * 50;
            const h = H * 0.08 * (0.5 + hash(i * 3.1));
            ctx.beginPath();
            ctx.moveTo(x, hz - h);
            ctx.lineTo(x - W * 0.02, hz - h * 0.7);
            ctx.lineTo(x + W * 0.006, hz - h * 0.78);
            ctx.lineTo(x + W * 0.02, hz - h * 0.68);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    } else if (biome.theme === 'city') {
      ctx.fillStyle = dark;
      for (let i = 0; i < 32; i += 1) {
        const x = (i / 32) * W;
        const w = W * (0.022 + hash(i * 3.7) * 0.035);
        const h = H * (0.035 + hash(i * 6.3) * 0.12);
        ctx.fillRect(x, hz - h, w, h + 2);
        if (i % 3 === 0) ctx.fillRect(x + w * 0.35, hz - h - H * 0.018, Math.max(1, w * 0.14), H * 0.018);
      }
      for (let i = 0; i < 26; i += 1) {
        const x = hash(i * 2.8) * W;
        const y = hz - H * (0.03 + hash(i * 8.2) * 0.08);
        ctx.fillStyle = this._hexA(i % 2 ? biome.edge : biome.accent, 0.25 + 0.15 * Math.sin(time * 2 + i));
        ctx.fillRect(x, y, Math.max(2, W * 0.003), Math.max(2, H * 0.005));
      }
    } else if (biome.theme === 'forest') {
      ctx.fillStyle = mid;
      for (let i = 0; i < 7; i += 1) {
        const x = W * (0.06 + i * 0.14) + Math.sin(time * 0.18 + i) * 8;
        const y = hz - H * (0.02 + hash(i * 4.2) * 0.06);
        const w = W * (0.035 + hash(i * 1.2) * 0.04);
        ctx.beginPath();
        ctx.ellipse(x, y, w, w * 0.22, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = dark;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.4, y + w * 0.12);
        ctx.lineTo(x + w * 0.1, y + w * 0.85);
        ctx.lineTo(x + w * 0.36, y + w * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = mid;
      }
    } else if (biome.theme === 'lava') {
      ctx.fillStyle = dark;
      for (let i = 0; i < 5; i += 1) {
        const x = W * (0.08 + i * 0.22);
        const h = H * (0.07 + hash(i * 3.3) * 0.08);
        ctx.beginPath();
        ctx.moveTo(x - W * 0.13, hz + 2);
        ctx.lineTo(x - W * 0.025, hz - h);
        ctx.lineTo(x + W * 0.035, hz - h * 0.72);
        ctx.lineTo(x + W * 0.14, hz + 2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = this._hexA('#ff6d2e', 0.35 + 0.2 * Math.sin(time * 2 + i));
        ctx.lineWidth = Math.max(1, H * 0.003);
        ctx.beginPath();
        ctx.moveTo(x - W * 0.025, hz - h);
        ctx.lineTo(x + W * 0.01, hz - h * 0.55);
        ctx.lineTo(x - W * 0.025, hz - h * 0.25);
        ctx.stroke();
      }
    } else if (biome.theme === 'orbit') {
      ctx.strokeStyle = this._hexA('#8bccff', 0.4);
      ctx.lineWidth = Math.max(2, H * 0.004);
      ctx.beginPath();
      ctx.ellipse(W * 0.24, hz * 0.5, W * 0.19, H * 0.075, -0.22, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = dark;
      for (let i = 0; i < 8; i += 1) {
        const x = W * (0.04 + i * 0.13);
        ctx.fillRect(x, hz - H * 0.025, W * 0.06, H * 0.028);
      }
    } else {
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(0, hz + 1);
      for (let i = 0; i <= 10; i += 1) {
        ctx.lineTo(i * W / 10, hz - H * (0.02 + hash(i * 4.2) * 0.055));
      }
      ctx.lineTo(W, hz + 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawRoad(time, run) {
    const ctx = this.ctx;
    const biome = BIOMES[run.zoneIndex % BIOMES.length];
    const farZ = 130;
    const near = this.proj(0, 0);
    const far = this.proj(0, farZ);
    const halfNear = this.roadHalf;
    const halfFar = this.roadHalf * far.s;
    const bottomY = this.height + 26;
    const halfBottom = this.roadHalf * 1.14;

    // Shoulders and structural deck.
    const shoulder = ctx.createLinearGradient(0, far.y, 0, bottomY);
    shoulder.addColorStop(0, this._hexA(this._mixHex(biome.road, biome.haze, 0.22), 0.95));
    shoulder.addColorStop(1, this._hexA(this._mixHex(biome.roadNear, '#020712', 0.45), 0.98));
    ctx.fillStyle = shoulder;
    ctx.beginPath();
    ctx.moveTo(this.centerX - halfFar * 1.16, far.y);
    ctx.lineTo(this.centerX + halfFar * 1.16, far.y);
    ctx.lineTo(this.centerX + halfBottom * 1.16, bottomY);
    ctx.lineTo(this.centerX - halfBottom * 1.16, bottomY);
    ctx.closePath();
    ctx.fill();

    // Support pillars under the outer edge.
    ctx.save();
    for (let i = 0; i < 6; i += 1) {
      const z = 12 + i * 19 - (run.distance % 19);
      if (z < 0) continue;
      const p = this.proj(0, z);
      const x = this.centerX + this.roadHalf * 1.09 * p.s;
      const w = this.roadHalf * 0.045 * p.s;
      const h = this.height * 0.085 * p.s;
      ctx.fillStyle = this._hexA(this._mixHex(biome.roadNear, '#020814', 0.55), 0.9);
      ctx.fillRect(x - w / 2, p.y + 3, w, h);
      ctx.fillStyle = this._hexA(biome.edge, 0.12);
      ctx.fillRect(x - w * 0.15, p.y + 4, w * 0.3, h);
    }
    ctx.restore();

    // Main road surface.
    const road = ctx.createLinearGradient(0, far.y, 0, bottomY);
    road.addColorStop(0, this._hexA(this._mixHex(biome.road, biome.haze, 0.26), 0.97));
    road.addColorStop(0.36, biome.road);
    road.addColorStop(1, biome.roadNear);
    ctx.fillStyle = road;
    ctx.beginPath();
    ctx.moveTo(this.centerX - halfFar, far.y);
    ctx.lineTo(this.centerX + halfFar, far.y);
    ctx.lineTo(this.centerX + halfBottom, bottomY);
    ctx.lineTo(this.centerX - halfBottom, bottomY);
    ctx.closePath();
    ctx.fill();

    // Subtle longitudinal sheen.
    const sheen = ctx.createLinearGradient(this.centerX - halfBottom, 0, this.centerX + halfBottom, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, this._hexA(biome.roadHi, 0.16));
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.moveTo(this.centerX - halfFar, far.y);
    ctx.lineTo(this.centerX + halfFar, far.y);
    ctx.lineTo(this.centerX + halfBottom, bottomY);
    ctx.lineTo(this.centerX - halfBottom, bottomY);
    ctx.closePath();
    ctx.fill();

    // Warm sunlight washing down the far end of the deck.
    const wash = ctx.createLinearGradient(0, far.y, 0, bottomY);
    wash.addColorStop(0, this._hexA(biome.haze, 0.62));
    wash.addColorStop(0.22, this._hexA(biome.haze, 0.28));
    wash.addColorStop(0.52, this._hexA(biome.accent, 0.08));
    wash.addColorStop(1, this._hexA(biome.haze, 0));
    ctx.fillStyle = wash;
    ctx.beginPath();
    ctx.moveTo(this.centerX - halfFar, far.y);
    ctx.lineTo(this.centerX + halfFar, far.y);
    ctx.lineTo(this.centerX + halfBottom, bottomY);
    ctx.lineTo(this.centerX - halfBottom, bottomY);
    ctx.closePath();
    ctx.fill();

    // Edge rails and neon strips.
    for (const sign of [-1, 1]) {
      ctx.strokeStyle = this._hexA(biome.edge, 0.82);
      ctx.lineWidth = Math.max(2, this.height * 0.004);
      ctx.shadowColor = biome.edge;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(this.centerX + sign * halfFar * 1.02, far.y);
      ctx.lineTo(this.centerX + sign * halfBottom * 1.02, bottomY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = this._hexA(this._mixHex(biome.roadHi, '#ffffff', 0.3), 0.45);
      ctx.lineWidth = Math.max(1, this.height * 0.0016);
      ctx.beginPath();
      ctx.moveTo(this.centerX + sign * halfFar * 1.06, far.y);
      ctx.lineTo(this.centerX + sign * halfBottom * 1.06, bottomY);
      ctx.stroke();
    }

    // Lane divider dashes, animated by the distance counter.
    for (const laneX of [-0.46, 0.46]) {
      const offset = run.distance % 7.2;
      for (let z = -offset; z < 112; z += 7.2) {
        if (z + 2.9 < 0) continue;
        const z1 = Math.max(0, z);
        const z2 = z + 2.9;
        const a = this.proj(laneX - 0.018, z1);
        const b = this.proj(laneX + 0.018, z1);
        const c = this.proj(laneX + 0.018, z2);
        const d = this.proj(laneX - 0.018, z2);
        const fade = clamp(1 - z / 112, 0.15, 1);
        ctx.fillStyle = this._hexA('#ffe5a0', 0.48 * fade);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
      }
      // Continue the lane divider past the player to the bottom edge.
      const a = { x: this.centerX + laneX * this.roadHalf - 0.018 * this.roadHalf, y: near.y };
      const b = { x: this.centerX + laneX * this.roadHalf + 0.018 * this.roadHalf, y: near.y };
      const c = { x: this.centerX + laneX * halfBottom + 0.028 * halfBottom, y: bottomY };
      const d = { x: this.centerX + laneX * halfBottom - 0.028 * halfBottom, y: bottomY };
      ctx.fillStyle = this._hexA('#ffe5a0', 0.4);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }

    // Light poles with glowing lamps on both sides.
    const poleOffset = run.distance % 18;
    for (let z = 18 - poleOffset; z < 96; z += 18) {
      if (z < 3) continue;
      const p = this.proj(0, z);
      const s = p.s;
      for (const sign of [-1, 1]) {
        const bx = this.centerX + sign * this.roadHalf * 1.13 * s;
        const by = p.y;
        const topX = bx - sign * this.roadHalf * 0.1 * s;
        const topY = by - this.roadHalf * 0.5 * s;
        ctx.strokeStyle = this._hexA('#18314b', 0.95);
        ctx.lineWidth = Math.max(1.2, 3 * s);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, topY + this.roadHalf * 0.07 * s);
        ctx.lineTo(topX, topY);
        ctx.stroke();
        const lamp = ctx.createRadialGradient(topX, topY, 0, topX, topY, this.roadHalf * 0.14 * s);
        lamp.addColorStop(0, this._hexA('#fff1b8', 0.85));
        lamp.addColorStop(0.2, this._hexA(biome.edge, 0.36));
        lamp.addColorStop(1, this._hexA(biome.edge, 0));
        ctx.fillStyle = lamp;
        ctx.beginPath();
        ctx.arc(topX, topY, this.roadHalf * 0.14 * s, 0, TAU);
        ctx.fill();
        ctx.fillStyle = this._hexA('#fff4ca', 0.95);
        ctx.beginPath();
        ctx.ellipse(topX, topY, Math.max(2, 10 * s), Math.max(1.2, 4 * s), 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  _drawEnemyShots(time) {
    const ctx = this.ctx;
    const shots = this.run.enemyShots;
    if (!shots.length) return;
    for (const shot of shots) {
      const left = clamp(shot.time / shot.total, 0, 1);
      const urgency = 1 - left;
      const pulse = 0.5 + 0.5 * Math.sin(time * 19 + shot.seed);
      const ground = this.proj(shot.x1, 0.95);
      const hw = (shot.radius + 0.055) * this.roadHalf * ground.s;
      const hh = hw * 0.34;
      // Thin pulsing landing marker: the only place this shot will hurt.
      ctx.save();
      ctx.translate(ground.x, ground.y);
      ctx.globalAlpha = 0.34 + 0.28 * pulse;
      ctx.fillStyle = shot.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, hw, hh, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.62 + 0.3 * pulse;
      ctx.strokeStyle = shot.color;
      ctx.lineWidth = Math.max(1.4, (2.2 + urgency * 1.8 + (shot.boss ? 1.4 : 0)) * ground.s);
      ctx.beginPath();
      ctx.ellipse(0, 0, hw * (0.86 + 0.14 * left), hh * (0.86 + 0.14 * left), 0, 0, TAU);
      ctx.stroke();
      if (shot.boss) {
        ctx.globalAlpha = 0.45 + 0.3 * pulse;
        ctx.beginPath();
        ctx.ellipse(0, 0, hw * 0.5, hh * 0.5, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, -hh * 1.5);
      ctx.lineTo(hw * 0.14, -hh * 2.5);
      ctx.lineTo(-hw * 0.14, -hh * 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // The orb flies in a straight line from the shooter to that marker.
      const p = urgency;
      const ox = lerp(shot.x0, shot.x1, p);
      const oz = lerp(shot.z0, 0.95, p);
      const q = this.proj(ox, oz);
      const r = Math.max(3.4, 10 * this.scale * q.s);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = shot.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y - 52 * this.scale * q.s, r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(q.x, q.y - 52 * this.scale * q.s, r * 1.9, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawStrike(strike, time) {
    const ctx = this.ctx;
    const pulse = 0.5 + 0.5 * Math.sin(time * 16);
    const farZ = 28;
    const nearZ = 1.4;
    for (let i = 0; i < 3; i += 1) {
      const laneX = STRIKE_LANES[i];
      const hw = 0.31;
      const p1 = this.proj(laneX - hw, nearZ);
      const p2 = this.proj(laneX + hw, nearZ);
      const p3 = this.proj(laneX + hw, farZ);
      const p4 = this.proj(laneX - hw, farZ);
      const danger = strike.lanes[i];
      const color = danger ? (strike.heavy ? '#ff6b43' : '#ff4058') : '#66ffc0';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fillStyle = this._hexA(color, danger ? 0.16 + pulse * 0.07 : 0.07 + pulse * 0.03);
      ctx.fill();
      ctx.strokeStyle = this._hexA(color, danger ? 0.8 : 0.55);
      ctx.lineWidth = Math.max(1.4, 3 * this.scale * p1.s);
      if (!danger) ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.clip();
      if (danger) {
        ctx.strokeStyle = this._hexA('#ffd4d4', 0.22);
        ctx.lineWidth = Math.max(1, 2 * this.scale);
        const span = 80;
        const shift = (time * 90) % span;
        for (let x = -this.width; x < this.width * 2; x += span) {
          ctx.beginPath();
          ctx.moveTo(x + shift, p1.y);
          ctx.lineTo(x + shift + 70, p1.y - 240);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    // Safe-lane arrow and countdown ring.
    const sx = STRIKE_LANES[strike.safeLane];
    const pos = this.proj(sx, 8.5);
    const r = Math.max(18, this.roadHalf * 0.09 * pos.s);
    ctx.save();
    ctx.translate(pos.x, pos.y - r * 0.4);
    ctx.fillStyle = this._hexA('#051b2b', 0.8);
    ctx.strokeStyle = this._hexA('#6cffc1', 0.95);
    ctx.lineWidth = Math.max(2, 3.5 * pos.s);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(strike.time / strike.total, 0, 1));
    ctx.strokeStyle = '#ffe36a';
    ctx.lineWidth = Math.max(2, 4 * pos.s);
    ctx.stroke();
    ctx.fillStyle = '#f0fff8';
    ctx.font = `900 ${Math.max(14, r * 0.8)}px "Bahnschrift","Arial Black",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.max(0, strike.time).toFixed(1), 0, 2);
    ctx.restore();
  }

  _drawGateGroup(group, time) {
    const ctx = this.ctx;
    if (group.resolved || group.z <= 0.02) return;
    const alpha = group.z < 0 ? clamp(1 + group.z / 8, 0, 1) : 1;
    if (alpha <= 0.02) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < group.lanes.length; i += 1) {
      const gate = group.lanes[i];
      const choice = gate.choice;
      const p = this.proj(gate.x, group.z);
      const w = 0.68 * this.roadHalf * p.s;
      const h = 1.13 * this.roadHalf * p.s;
      if (w < 7) continue;
      const top = p.y - h;
      const left = p.x - w / 2;
      const right = p.x + w / 2;
      const bottom = p.y;
      const c = Math.min(w * 0.12, h * 0.085);
      const isRed = choice.kind === 'red' && choice.shield > 0;
      const rare = choice.kind === 'red' ? choice.buffRare : choice.rare;
      const color = isRed ? '#ff4b59' : rare ? '#ffd34d' : '#35e8ff';
      const passedDim = group.resolved && group.chosen !== i;
      if (passedDim) ctx.globalAlpha = alpha * 0.42;
      else ctx.globalAlpha = alpha;

      // Drop shadow under the panel.
      ctx.fillStyle = 'rgba(0,6,18,0.45)';
      this._chamferRect(left + 4, top + 6, w, h, c);
      ctx.fill();

      const fill = ctx.createLinearGradient(left, top, right, bottom);
      fill.addColorStop(0, isRed ? 'rgba(60,8,22,0.94)' : rare ? 'rgba(52,37,8,0.95)' : 'rgba(5,34,62,0.94)');
      fill.addColorStop(0.52, 'rgba(6,23,45,0.91)');
      fill.addColorStop(1, isRed ? 'rgba(40,8,20,0.95)' : 'rgba(5,25,49,0.95)');
      this._chamferRect(left, top, w, h, c);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = this._hexA(color, isRed ? 0.96 : 0.86);
      ctx.lineWidth = Math.max(1.2, 2.6 * p.s);
      ctx.shadowColor = color;
      ctx.shadowBlur = 13 * p.s;
      this._chamferRect(left, top, w, h, c);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Top and bottom accent bars.
      const bandH = Math.max(3, h * 0.055);
      ctx.fillStyle = this._hexA(color, 0.9);
      ctx.beginPath();
      ctx.moveTo(left + c, top);
      ctx.lineTo(right, top);
      ctx.lineTo(right, top + bandH);
      ctx.lineTo(left + c, top + bandH);
      ctx.lineTo(left, top + c + bandH);
      ctx.lineTo(left, top + c);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = this._hexA(color, 0.5);
      ctx.fillRect(left + c, bottom - bandH, w - c, bandH);

      // Holographic scanlines.
      ctx.strokeStyle = this._hexA(color, 0.07);
      ctx.lineWidth = 1;
      for (let y = top + h * 0.15; y < bottom - bandH; y += Math.max(5, h * 0.04)) {
        ctx.beginPath();
        ctx.moveTo(left + 3, y);
        ctx.lineTo(right - 3, y);
        ctx.stroke();
      }

      const cx = p.x;
      // Icon disc.
      const iconR = Math.max(8, w * 0.145);
      const iconY = top + h * 0.26;
      ctx.fillStyle = 'rgba(1,12,27,0.66)';
      ctx.beginPath();
      ctx.arc(cx, iconY, iconR, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = this._hexA(color, 0.82);
      ctx.lineWidth = Math.max(1, 1.8 * p.s);
      ctx.stroke();
      if (w > 38) {
        ctx.fillStyle = '#f6fdff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.max(12, iconR * 1.1)}px "Microsoft YaHei UI","Segoe UI Symbol",sans-serif`;
        ctx.fillText(choice.symbol || '✦', cx, iconY + 1);
      }

      if (w > 30) {
        const title = choice.kind === 'red' ? (isRed ? choice.title : choice.buffTitle) : choice.title;
        const maxW = w * 0.86;
        let fontSize = Math.max(9, w * 0.205);
        ctx.font = `900 ${fontSize}px "Microsoft YaHei UI","PingFang SC",sans-serif`;
        const measure = ctx.measureText(title).width;
        if (measure > maxW) {
          fontSize = Math.max(8, fontSize * maxW / measure);
          ctx.font = `900 ${fontSize}px "Microsoft YaHei UI","PingFang SC",sans-serif`;
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2, fontSize * 0.18);
        ctx.strokeStyle = 'rgba(0,10,22,0.9)';
        ctx.strokeText(title, cx, top + h * 0.49);
        ctx.fillStyle = isRed ? '#ffd5d8' : rare ? '#fff4b0' : '#f2fdff';
        ctx.fillText(title, cx, top + h * 0.49);

        const sub = choice.kind === 'red' ? (isRed ? choice.sub : choice.buffSub) : choice.sub;
        ctx.font = `700 ${Math.max(7, w * 0.085)}px "Microsoft YaHei UI",sans-serif`;
        ctx.fillStyle = this._hexA(color, 0.88);
        ctx.fillText(sub, cx, top + h * 0.63);
      }

      if (isRed) {
        const barW = w * 0.7;
        const barH = Math.max(3, h * 0.022);
        const bx = cx - barW / 2;
        const by = top + h * 0.74;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(bx, by, barW, barH);
        const pct = clamp(choice.shield / Math.max(1, choice.shieldMax), 0, 1);
        const barGrad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
        barGrad.addColorStop(0, '#ff4b59');
        barGrad.addColorStop(0.6, '#ffb84c');
        barGrad.addColorStop(1, '#ffe36a');
        ctx.fillStyle = barGrad;
        ctx.fillRect(bx, by, barW * pct, barH);
        if (w > 56) {
          ctx.font = `800 ${Math.max(7, w * 0.082)}px "Bahnschrift",Arial,sans-serif`;
          ctx.fillStyle = '#ffdadd';
          ctx.fillText(`${Math.ceil(choice.shield)} / ${choice.shieldMax}`, cx, by + barH + Math.max(8, w * 0.095));
        }
      } else if (rare && w > 50) {
        ctx.font = `800 ${Math.max(7, w * 0.075)}px "Microsoft YaHei UI",sans-serif`;
        ctx.fillStyle = this._hexA('#ffe47a', 0.88);
        ctx.fillText('稀有强化', cx, top + h * 0.78);
      }
      if (group.resolved && group.chosen === i) {
        ctx.font = `900 ${Math.max(14, w * 0.22)}px Arial,sans-serif`;
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillText('✓', cx, top + h * 0.86);
      }
    }
    ctx.restore();
  }

  _chamferRect(x, y, w, h, c) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - c);
    ctx.lineTo(x + w - c, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }

  _drawEnemy(enemy, time) {
    const ctx = this.ctx;
    const p = this.proj(enemy.x, enemy.z);
    if (p.s < 0.075) return;
    const def = enemy.def;
    const size = def.size * this.scale * p.s * 1.5;
    if (size < 4) return;
    const fly = def.flying ? -18 * this.scale * p.s : 0;
    const bob = Math.sin(time * (def.flying ? 4 : 7) + enemy.bob) * (def.flying ? 4 : 2) * this.scale * p.s;
    const baseY = p.y + fly + bob;
    const shadowY = p.y + 2 * this.scale * p.s;
    ctx.save();
    ctx.fillStyle = 'rgba(0,5,14,0.4)';
    ctx.beginPath();
    ctx.ellipse(p.x, shadowY, size * 0.42, size * 0.105, 0, 0, TAU);
    ctx.fill();
    if (def.elite) {
      const glow = ctx.createRadialGradient(p.x, baseY - size * 0.45, 0, p.x, baseY - size * 0.45, size * 0.85);
      glow.addColorStop(0, 'rgba(255,90,210,0.28)');
      glow.addColorStop(1, 'rgba(255,90,210,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(p.x - size, baseY - size * 1.4, size * 2, size * 2);
    }
    if (enemy.freeze > 0) {
      ctx.fillStyle = 'rgba(110,238,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(p.x, baseY - size * 0.42, size * 0.58, size * 0.64, 0, 0, TAU);
      ctx.fill();
    }
    const img = this.bank.get(def.sprite);
    if (img) {
      const dw = size * (264 / 196) * 0.95;
      const dh = size;
      ctx.globalAlpha = enemy.freeze > 0 ? 0.9 : 1;
      ctx.drawImage(img, p.x - dw / 2, baseY - dh * 0.92, dw, dh);
      if (enemy.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(enemy.hitFlash * 2.4, 0, 0.35);
        ctx.drawImage(img, p.x - dw / 2, baseY - dh * 0.92, dw, dh);
        ctx.globalCompositeOperation = 'source-over';
      }
    } else {
      ctx.fillStyle = def.color;
      ctx.beginPath();
      ctx.roundRect(p.x - size * 0.36, baseY - size * 0.86, size * 0.72, size * 0.72, size * 0.18);
      ctx.fill();
      ctx.fillStyle = '#0b1e33';
      ctx.fillRect(p.x - size * 0.18, baseY - size * 0.62, size * 0.36, size * 0.14);
    }
    ctx.globalAlpha = 1;
    // Small health / shield bar above damaged enemies.
    if (enemy.hp < enemy.maxHP || enemy.shield > 0 || def.elite) {
      const bw = size * 0.86;
      const bh = Math.max(3, 5 * this.scale * p.s);
      const bx = p.x - bw / 2;
      const by = baseY - size * 1.02 - 5 * this.scale * p.s;
      ctx.fillStyle = 'rgba(1,9,20,0.75)';
      ctx.fillRect(bx, by, bw, bh);
      const hpPct = clamp(enemy.hp / enemy.maxHP, 0, 1);
      ctx.fillStyle = def.elite ? '#ff77d3' : '#ff6e66';
      ctx.fillRect(bx, by, bw * hpPct, bh);
      if (enemy.shield > 0) {
        ctx.fillStyle = '#72edff';
        ctx.fillRect(bx, by - bh * 0.5, bw * clamp(enemy.shield / Math.max(1, enemy.maxShield), 0, 1), bh * 0.45);
      }
    }
    if (enemy.mark > 0) {
      ctx.strokeStyle = 'rgba(255,140,230,0.7)';
      ctx.lineWidth = 1.3;
      const rr = size * 0.47;
      const cy = baseY - size * 0.44;
      ctx.beginPath();
      ctx.arc(p.x, cy, rr, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBoss(boss, time) {
    const ctx = this.ctx;
    const p = this.proj(boss.x, boss.z);
    const size = 280 * this.scale * p.s;
    const bob = Math.sin(time * 2.4 + boss.bob) * 4 * this.scale * p.s;
    const baseY = p.y + bob;
    ctx.save();
    ctx.fillStyle = 'rgba(0,5,14,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 6 * this.scale * p.s, size * 0.42, size * 0.1, 0, 0, TAU);
    ctx.fill();
    const aura = ctx.createRadialGradient(p.x, baseY - size * 0.38, size * 0.12, p.x, baseY - size * 0.38, size * 0.75);
    aura.addColorStop(0, 'rgba(255,170,70,0.12)');
    aura.addColorStop(0.65, 'rgba(255,80,80,0.12)');
    aura.addColorStop(1, 'rgba(255,80,80,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(p.x - size, baseY - size * 1.3, size * 2, size * 1.8);
    const img = this.bank.get(boss.def.sprite);
    if (img) {
      const dw = size * (432 / 320) * 0.93;
      const dh = size;
      ctx.drawImage(img, p.x - dw / 2, baseY - dh * 0.93, dw, dh);
      if (boss.hitFlash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = clamp(boss.hitFlash * 2, 0, 0.3);
        ctx.drawImage(img, p.x - dw / 2, baseY - dh * 0.93, dw, dh);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // Weak-point reticle when in range.
    if (boss.z <= this.run.range + 8) {
      const rr = Math.max(9, 18 * this.scale * p.s);
      const pulse = 0.72 + 0.28 * Math.sin(time * 5);
      ctx.strokeStyle = `rgba(255,224,110,${pulse})`;
      ctx.lineWidth = Math.max(1.5, 2.5 * p.s);
      ctx.beginPath();
      ctx.arc(p.x, baseY - size * 0.48, rr, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - rr * 1.6, baseY - size * 0.48);
      ctx.lineTo(p.x - rr * 0.7, baseY - size * 0.48);
      ctx.moveTo(p.x + rr * 0.7, baseY - size * 0.48);
      ctx.lineTo(p.x + rr * 1.6, baseY - size * 0.48);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPlayer(time, run) {
    const ctx = this.ctx;
    const p = this.proj(run.x, 0);
    const scale = this.unitScale;
    const baseY = p.y + 9 * scale;
    const bob = Math.sin(time * 8.2) * 2.2 * scale;

    // Ground shadow.
    ctx.save();
    ctx.fillStyle = 'rgba(0,5,14,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x, baseY, 56 * scale, 16 * scale, 0, 0, TAU);
    ctx.fill();
    if (run.armor > 0) {
      ctx.strokeStyle = `rgba(100,235,255,${0.22 + 0.08 * Math.sin(time * 4)})`;
      ctx.lineWidth = 2 * scale;
      ctx.beginPath();
      ctx.ellipse(p.x, baseY - 4 * scale, 80 * scale, 27 * scale, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    // Soldiers in two wings, up to 24.
    if (run.soldiers > 0) {
      const shown = Math.min(24, run.soldiers);
      for (let i = 0; i < shown; i += 1) {
        const row = Math.floor(i / 8);
        const col = i % 8;
        const side = col < 4 ? -1 : 1;
        const index = col % 4;
        const sx = p.x + side * (40 + index * 16) * scale + Math.sin(time * 5 + i) * 1.2 * scale;
        const sy = baseY + (row * 12 + (col % 2) * 2) * scale + bob * 0.5;
        const img = this.bank.get(`unit${i % 6}-${row % 3}`);
        const sh = (58 - row * 4) * scale;
        ctx.save();
        ctx.fillStyle = 'rgba(0,5,14,0.3)';
        ctx.beginPath();
        ctx.ellipse(sx, sy, sh * 0.32, sh * 0.075, 0, 0, TAU);
        ctx.fill();
        if (img) ctx.drawImage(img, sx - sh * 0.66, sy - sh * 0.94, sh * 1.32, sh);
        ctx.restore();
      }
    }

    // Sidearm and pet icons orbiting the hero.
    const gearPets = Object.keys(run.gear.pet);
    gearPets.forEach((id, i) => {
      const img = this.bank.get(id);
      if (!img) return;
      const px = p.x + (i % 2 ? 84 : -86) * scale + Math.sin(time * 2.5 + i) * 4 * scale;
      const py = baseY - (112 + (i > 1 ? 22 : 0)) * scale + Math.cos(time * 3 + i) * 4 * scale;
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.drawImage(img, px - 28 * scale, py - 24 * scale, 56 * scale, 41 * scale);
      ctx.restore();
    });
    const gearSides = Object.keys(run.gear.side);
    gearSides.forEach((id, i) => {
      const img = this.bank.get(id);
      if (!img) return;
      const px = p.x + (i % 2 ? 78 : -80) * scale + Math.sin(time * 3.1 + i * 1.7) * 3 * scale;
      const py = baseY - (82 + (i > 1 ? 18 : 0)) * scale + Math.sin(time * 2.2 + i) * 3 * scale;
      ctx.save();
      ctx.shadowColor = 'rgba(110,230,255,0.6)';
      ctx.shadowBlur = 10 * scale;
      ctx.drawImage(img, px - 24 * scale, py - 19 * scale, 48 * scale, 35 * scale);
      ctx.restore();
    });

    // Hero sprite.
    const hero = this.bank.get('pilot0');
    const hh = 174 * scale;
    if (hero) {
      const hw = hh * (432 / 320);
      ctx.drawImage(hero, p.x - hw / 2, baseY - hh * 0.88 + bob, hw, hh);
    } else {
      ctx.fillStyle = '#4bdfff';
      ctx.beginPath();
      ctx.roundRect(p.x - 24 * scale, baseY - 120 * scale + bob, 48 * scale, 105 * scale, 16 * scale);
      ctx.fill();
    }

    // Muzzle flash.
    if (run.muzzle > 0) {
      const profile = GUN_PROFILE[run.primary] || GUN_PROFILE.rifle;
      const fx = p.x + 38 * scale;
      const fy = baseY - 94 * scale + bob;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(fx, fy, 0, fx, fy, 28 * scale);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.22, profile.color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(fx, fy, 28 * scale, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = profile.color;
      ctx.lineWidth = 2 * scale;
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * TAU + time * 12;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(a) * 26 * scale, fy + Math.sin(a) * 26 * scale);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawProjectiles() {
    const ctx = this.ctx;
    const bullets = this.run.projectiles;
    if (!bullets.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const bullet of bullets) {
      const head = this.proj(bullet.x, bullet.z);
      if (head.s < 0.045) continue;
      const trailTime = bullet.gun === 'rail' || bullet.gun === 'glacier' ? 0.045 : bullet.gun === 'nova' ? 0.03 : 0.022;
      const tailZ = Math.max(0, bullet.z - bullet.vz * trailTime);
      const tail = this.proj(bullet.x - bullet.vx * trailTime, tailZ);
      const alpha = clamp(1.25 - bullet.age / 2.2, 0.25, 1);
      const lw = Math.max(1.1, bullet.width * this.scale * head.s * (0.82 + alpha * 0.25));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = bullet.color;
      ctx.lineWidth = lw;
      ctx.shadowColor = bullet.color;
      ctx.shadowBlur = 10 * this.scale * head.s + lw;
      ctx.beginPath();
      ctx.moveTo(tail.x, tail.y - 72 * this.scale * tail.s);
      ctx.lineTo(head.x, head.y - 72 * this.scale * head.s);
      ctx.stroke();
      ctx.fillStyle = '#fffbe4';
      ctx.beginPath();
      ctx.arc(head.x, head.y - 72 * this.scale * head.s, Math.max(1.3, lw * 0.78), 0, TAU);
      ctx.fill();
      if (bullet.homing) {
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = bullet.color;
        ctx.lineWidth = Math.max(1, lw * 0.45);
        ctx.beginPath();
        ctx.arc(head.x, head.y - 72 * this.scale * head.s, Math.max(4, 8 * this.scale * head.s), 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawTracers() {
    const ctx = this.ctx;
    const tracers = this.run.tracers;
    if (!tracers.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const tr of tracers) {
      const alpha = clamp(tr.life / tr.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = Math.max(0.8, tr.width * (0.55 + alpha * 0.55));
      ctx.shadowColor = tr.color;
      ctx.shadowBlur = 8 + tr.width * 2;
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(tr.x2, tr.y2, Math.max(1.4, tr.width * 0.85), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawParticles() {
    const ctx = this.ctx;
    const particles = this.run.particles;
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of particles) {
      const a = clamp(particle.life / particle.maxLife, 0, 1);
      if (particle.type === 'ring') {
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = Math.max(1, particle.size * a);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.r, 0, TAU);
        ctx.stroke();
      } else {
        ctx.globalAlpha = a;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, Math.max(0.8, particle.size * (0.5 + a * 0.5)), 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawFloating() {
    const ctx = this.ctx;
    const list = this.run.floating;
    if (!list.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const item of list) {
      const a = clamp(item.life / Math.min(0.35, item.maxLife), 0, 1);
      ctx.globalAlpha = a;
      ctx.font = `900 ${item.size}px "Microsoft YaHei UI","PingFang SC",sans-serif`;
      ctx.lineWidth = Math.max(2, item.size * 0.16);
      ctx.strokeStyle = 'rgba(0,8,20,0.86)';
      ctx.strokeText(item.text, item.x, item.y);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    }
    ctx.restore();
  }

  _drawSpeedLines(time) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,235,160,0.16)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 18; i += 1) {
      const side = i % 2 ? 1 : -1;
      const x = W / 2 + side * W * (0.31 + hash(i * 2.7) * 0.22);
      const y = ((time * (0.45 + hash(i * 4.1) * 0.6) + hash(i * 7.3)) % 1.2 - 0.1) * H;
      const len = H * (0.05 + hash(i * 1.2) * 0.12);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + side * 12, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  _hexA(hex, alpha) {
    const h = String(hex || '#ffffff').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
  }

  _mixHex(a, b, t) {
    const pa = this._hexRgb(a);
    const pb = this._hexRgb(b);
    const mix = pa.map((v, i) => Math.round(lerp(v, pb[i], t)));
    return `#${mix.map((v) => clamp(v, 0, 255).toString(16).padStart(2, '0')).join('')}`;
  }

  _hexRgb(hex) {
    const h = String(hex || '#ffffff').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0').slice(0, 6);
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  }
}
