// Game content and balance tables for 末日机甲 (DOOM MECH).
// All gameplay logic lives in game.js; this file only describes content.

export const SLOT_ORDER = ['gun', 'troop', 'ammo', 'side', 'suit', 'pet'];

export const SLOT_META = {
  gun: { name: '主武器', en: 'Primary', icon: 'rifle' },
  troop: { name: '士兵', en: 'Squad', icon: 'gunner' },
  ammo: { name: '弹效', en: 'Ammo', icon: 'fire' },
  side: { name: '副武器', en: 'Sidearm', icon: 'orbit' },
  suit: { name: '装甲', en: 'Armor', icon: 'plate' },
  pet: { name: '召唤物', en: 'Ally', icon: 'wolf' },
};

export const TAGS = {
  heat: { name: '熔火', en: 'Heat', color: '#ff9147' },
  volt: { name: '雷霆', en: 'Volt', color: '#c9a0ff' },
  frost: { name: '极寒', en: 'Frost', color: '#70efff' },
  swarm: { name: '蜂群', en: 'Swarm', color: '#a4fc7c' },
  none: { name: '基础', en: 'Basic', color: '#e9f6ff' },
};

// [id, Chinese name, Chinese note, tag, unlockBosses, English name, English note]
const RAW_GEAR = {
  gun: [
    ['rifle', '蓝隼步枪', '稳定连射', 'none', 0, 'Blue Falcon Rifle', 'Steady rapid fire'],
    ['scatter', '裂光霰枪', '每枪扇形散射', 'heat', 0, 'Prism Scatter', 'Fan-shaped volleys'],
    ['gatling', '蜂巢机炮', '密集高速连射', 'swarm', 0, 'Hive Autocannon', 'Dense high-speed fire'],
    ['rail', '贯星磁轨', '直线贯穿整列', 'frost', 1, 'Star Rail', 'Pierces a whole column'],
    ['arc', '雷暴电枪', '击中后弹射', 'volt', 2, 'Storm Arc', 'Arcs between targets'],
    ['nova', '陨星重炮', '落点范围爆炸', 'heat', 3, 'Meteor Cannon', 'Explosive impact'],
    ['prism', '棱镜双铳', '双束交叉扫射', 'volt', 4, 'Prism Twin', 'Twin crossing beams'],
    ['seeker', '群星脉冲', '追踪移动目标', 'swarm', 5, 'Star Seeker', 'Homing star pulses'],
    ['glacier', '冰河光束', '穿透并冻结', 'frost', 7, 'Glacier Beam', 'Piercing frost beam'],
  ],
  troop: [
    ['gunner', '突击兵', '士兵射速 +25%', 'heat', 0, 'Gunner', 'Squad fire rate +25%'],
    ['ranger', '猎隼兵', '集火精英目标', 'volt', 0, 'Ranger', 'Focuses elite targets'],
    ['medic', '救援兵', '每两门自动补员', 'frost', 1, 'Medic', 'Repairs troops at gates'],
    ['sapper', '机械师', '副武器冷却缩短', 'swarm', 2, 'Sapper', 'Shortens sidearm cooldowns'],
    ['veteran', '重甲卫队', '每次少损失至多 2 人', 'heat', 4, 'Veteran Guard', 'Reduces squad losses'],
  ],
  ammo: [
    ['fire', '熔火弹', '点燃并溅射', 'heat', 0, 'Incendiary', 'Ignites and splashes'],
    ['ice', '霜裂弹', '减速并易伤', 'frost', 0, 'Frost Rounds', 'Slows and marks targets'],
    ['spark', '电链弹', '触发连锁电击', 'volt', 1, 'Arc Rounds', 'Triggers chain lightning'],
    ['split', '分裂弹', '概率迸出碎片', 'swarm', 2, 'Split Rounds', 'Chance to burst into shards'],
    ['through', '相位弹', '额外穿透敌人', 'frost', 3, 'Phase Rounds', 'Extra piercing'],
    ['core', '超载弹', '概率双倍暴击', 'volt', 5, 'Overload Rounds', 'Chance for double criticals'],
  ],
  side: [
    ['orbit', '浮游双炮', '双翼自动射击', 'swarm', 0, 'Orbit Guns', 'Wing-mounted auto-fire'],
    ['plasma', '熔岩肩炮', '抛射熔岩球', 'heat', 0, 'Magma Cannon', 'Lobs magma orbs'],
    ['tesla', '电磁线圈', '定时释放连锁', 'volt', 1, 'Tesla Coil', 'Periodic chain lightning'],
    ['disk', '霜环飞盘', '横向冰刃扫荡', 'frost', 2, 'Frost Disc', 'Sweeping ice blades'],
    ['drill', '脉冲钻头', '贯穿高血目标', 'volt', 4, 'Pulse Drill', 'Pierces high-HP targets'],
  ],
  suit: [
    ['plate', '战术重甲', '获得两层护甲', 'heat', 0, 'Tactical Plate', 'Grants two armor'],
    ['aegis', '再生护盾', '每两门恢复 1 盾', 'frost', 0, 'Aegis', 'Restores armor at gates'],
    ['dash', '迅捷甲', '闪避时产生电击', 'volt', 1, 'Dash Armor', 'Dodging releases lightning'],
    ['hive', '蜂群装甲', '受击召来援军', 'swarm', 2, 'Hive Armor', 'Damage calls reinforcements'],
    ['reactor', '反应装甲', '受击释放冲击波', 'heat', 4, 'Reactor Armor', 'Damage emits a shockwave'],
  ],
  pet: [
    ['wolf', '机械战犬', '扑击前排目标', 'heat', 0, 'Mech Hound', 'Pounces on front targets'],
    ['chopper', '猎鹰武装机', '空中扫射', 'swarm', 0, 'Falcon Chopper', 'Strafes from above'],
    ['titan', '泰坦机甲', '重拳震击', 'volt', 1, 'Titan Mech', 'Quakes with heavy punches'],
    ['warden', '霜盾卫士', '减速并补充护盾', 'frost', 2, 'Frost Warden', 'Slows foes and restores armor'],
    ['dragon', '焰翼飞龙', '持续喷射火焰', 'heat', 4, 'Flame Dragon', 'Breathes persistent flame'],
    ['wisp', '星云机群', '三架空中僚机', 'swarm', 6, 'Star Wisps', 'Three airborne escorts'],
  ],
};

export const GEAR_LIST = [];
export const GEAR_BY_ID = {};
export const GEAR_BY_SLOT = {};

for (const slot of SLOT_ORDER) {
  GEAR_BY_SLOT[slot] = [];
  RAW_GEAR[slot].forEach((row, index) => {
    const [id, name, note, tag, unlock, nameEn, noteEn] = row;
    const item = { id, slot, index, name, note, tag, unlock, nameEn, noteEn };
    GEAR_LIST.push(item);
    GEAR_BY_ID[id] = item;
    GEAR_BY_SLOT[slot].push(item);
  });
}

export function gearName(id, lang = 'zh-CN') {
  const item = GEAR_BY_ID[id];
  if (!item) return id;
  return lang === 'en' ? item.nameEn : item.name;
}

export function gearNote(id, lang = 'zh-CN') {
  const item = GEAR_BY_ID[id];
  if (!item) return '';
  return lang === 'en' ? item.noteEn : item.note;
}

// Firing profiles for primary weapons. Values are multipliers over the base volley.
export const GUN_PROFILE = {
  rifle: { interval: 1, damage: 1, pellets: 1, speed: 61, pierce: 0, splash: 0, chain: 0, color: '#ffe27c', label: '双连射', labelEn: 'Double shot' },
  scatter: { interval: 1.38, damage: 0.62, pellets: 3, speed: 54, pierce: 0, splash: 0, chain: 0, color: '#ffb46d', label: '扇形散射', labelEn: 'Fan' },
  gatling: { interval: 0.56, damage: 0.56, pellets: 1, speed: 73, pierce: 0, splash: 0, chain: 0, color: '#b8ff8a', label: '三连射', labelEn: 'Triple shot' },
  rail: { interval: 1.78, damage: 2.9, pellets: 1, speed: 111, pierce: 4, splash: 0, chain: 0, color: '#8ff4ff', label: '贯穿弹', labelEn: 'Pierce' },
  arc: { interval: 1.1, damage: 1.25, pellets: 1, speed: 64, pierce: 0, splash: 0, chain: 2, color: '#cfadff', label: '连锁电弧', labelEn: 'Chain' },
  nova: { interval: 2.05, damage: 2.3, pellets: 1, speed: 41, pierce: 0, splash: 1.7, chain: 0, color: '#ff9b64', label: '范围爆炸', labelEn: 'Blast' },
  prism: { interval: 1.04, damage: 0.95, pellets: 2, speed: 79, pierce: 0, splash: 0, chain: 0, color: '#ff9cf0', label: '交叉双束', labelEn: 'Crossfire' },
  seeker: { interval: 1.2, damage: 1.18, pellets: 2, speed: 44, pierce: 0, splash: 0, chain: 0, color: '#c0ffbd', label: '追踪弹', labelEn: 'Homing' },
  glacier: { interval: 1.32, damage: 1.65, pellets: 1, speed: 96, pierce: 3, splash: 0, chain: 0, color: '#b7f6ff', label: '冰冻穿透', labelEn: 'Frost pierce' },
};

export const AMMO_COLORS = {
  fire: '#ff8a50',
  ice: '#8ff7ff',
  spark: '#c8a8ff',
  split: '#c9ff8f',
  through: '#7cefff',
  core: '#ffe25a',
};

export const BIOMES = [
  {
    id: 'bay', name: '苍港高架', en: 'Harbor Run', theme: 'bay',
    skyTop: '#0b3a86', skyMid: '#2684ea', horizon: '#ffedd2', haze: '#ffedd2',
    seaTop: '#1686ba', seaBottom: '#0b527a', road: '#6989a4', roadNear: '#4a637b',
    roadHi: '#a7c8dc', edge: '#9bf5ff', accent: '#ffb728', sun: '#ffebbc',
  },
  {
    id: 'desert', name: '赤岩矿区', en: 'Crimson Quarry', theme: 'desert',
    skyTop: '#1c5fa8', skyMid: '#499fe6', horizon: '#ffd399', haze: '#ffd399',
    seaTop: '#e9863c', seaBottom: '#8f482d', road: '#9f4027', roadNear: '#632b22',
    roadHi: '#d88862', edge: '#ffd28b', accent: '#ffba39', sun: '#ffdd9e',
  },
  {
    id: 'ice', name: '极地前哨', en: 'Polar Outpost', theme: 'ice',
    skyTop: '#2b4e9f', skyMid: '#507ad5', horizon: '#dafcff', haze: '#dafcff',
    seaTop: '#386ead', seaBottom: '#193b65', road: '#b9d9f2', roadNear: '#6e93b3',
    roadHi: '#e8fbff', edge: '#9efcff', accent: '#01e1ff', sun: '#c2faff',
  },
  {
    id: 'city', name: '霓虹街区', en: 'Neon District', theme: 'city',
    skyTop: '#0b0a30', skyMid: '#191650', horizon: '#875ab0', haze: '#875ab0',
    seaTop: '#2d2051', seaBottom: '#120c28', road: '#3b4362', roadNear: '#1e233a',
    roadHi: '#7e6ab0', edge: '#ff8ad8', accent: '#ff427f', sun: '#ff93d5',
  },
  {
    id: 'forest', name: '浮空群岛', en: 'Sky Archipelago', theme: 'forest',
    skyTop: '#0c4a8a', skyMid: '#278dce', horizon: '#befbe1', haze: '#befbe1',
    seaTop: '#077b86', seaBottom: '#04454f', road: '#4c8888', roadNear: '#2b5358',
    roadHi: '#90c9b8', edge: '#a6ffca', accent: '#8fff62', sun: '#fff4bf',
  },
  {
    id: 'lava', name: '余烬熔炉', en: 'Ember Forge', theme: 'lava',
    skyTop: '#2a162e', skyMid: '#503056', horizon: '#f68351', haze: '#f68351',
    seaTop: '#ef5729', seaBottom: '#7a2a1d', road: '#513d4c', roadNear: '#2c212c',
    roadHi: '#a36f70', edge: '#ffc077', accent: '#ff7231', sun: '#ff983d',
  },
  {
    id: 'dune', name: '沙海日落', en: 'Dune Sunset', theme: 'desert',
    skyTop: '#3c2665', skyMid: '#7d4aa5', horizon: '#ffac71', haze: '#ffac71',
    seaTop: '#b64a42', seaBottom: '#5d242f', road: '#914b4a', roadNear: '#582b35',
    roadHi: '#d18a7e', edge: '#ffd09a', accent: '#ff5775', sun: '#ffb058',
  },
  {
    id: 'tundra', name: '永夜冻原', en: 'Evernight Tundra', theme: 'ice',
    skyTop: '#050b32', skyMid: '#101c57', horizon: '#37a6af', haze: '#37a6af',
    seaTop: '#0c477a', seaBottom: '#061e3d', road: '#5087ba', roadNear: '#294562',
    roadHi: '#9ad5ef', edge: '#7ffcf3', accent: '#30feec', sun: '#77dafa',
  },
  {
    id: 'storm', name: '风暴海堤', en: 'Storm Breakwater', theme: 'bay',
    skyTop: '#111d47', skyMid: '#304995', horizon: '#72abd5', haze: '#72abd5',
    seaTop: '#153776', seaBottom: '#0a1d40', road: '#3b627c', roadNear: '#21394d',
    roadHi: '#85afc8', edge: '#b7e8ff', accent: '#ffcf3b', sun: '#618afc',
  },
  {
    id: 'orbit', name: '天穹轨道', en: 'Orbital Rail', theme: 'orbit',
    skyTop: '#05071e', skyMid: '#0b1034', horizon: '#4847ac', haze: '#4847ac',
    seaTop: '#120f36', seaBottom: '#07061e', road: '#555486', roadNear: '#2c2d50',
    roadHi: '#9893ce', edge: '#b9b1ff', accent: '#b98bff', sun: '#b091ff',
  },
];

export const ZONE_LENGTH = 650;
export const BOSS_SPACING = 380;

export const ENEMY_TYPES = {
  grunt: {
    name: '突击兵', en: 'Grunt', sprite: 'npc-grunt', hp: 28, speed: 2.7, score: 100,
    size: 58, elite: false, flying: false, color: '#ff7868',
  },
  skitter: {
    name: '疾行者', en: 'Skitter', sprite: 'npc-skitter', hp: 20, speed: 4.4, score: 120,
    size: 50, elite: false, flying: false, color: '#ffb35c',
  },
  guard: {
    name: '盾卫', en: 'Guard', sprite: 'npc-guard', hp: 66, speed: 2.15, score: 180,
    size: 66, elite: false, flying: false, shield: 30, color: '#8bd6ff',
  },
  tank: {
    name: '重装战车', en: 'Tank', sprite: 'npc-tank', hp: 168, speed: 1.55, score: 320,
    size: 90, elite: false, flying: false, color: '#ffd166',
  },
  elite: {
    name: '精英猎手', en: 'Elite', sprite: 'npc-elite', hp: 290, speed: 2.1, score: 600,
    size: 84, elite: true, flying: false, color: '#ff6ecc',
  },
  drone: {
    name: '无人机', en: 'Drone', sprite: 'npc-drone', hp: 26, speed: 3.3, score: 140,
    size: 48, elite: false, flying: true, color: '#7cecff',
  },
  jet: {
    name: '轰炸机', en: 'Bomber', sprite: 'npc-jet', hp: 128, speed: 2.9, score: 360,
    size: 88, elite: false, flying: true, color: '#ffae59',
  },
};

export const BOSSES = [
  { name: '巨钳堡垒', en: 'Ironclad Bastion', sprite: 'boss0' },
  { name: '重装铁卫', en: 'Heavy Sentinel', sprite: 'boss1' },
  { name: '风暴母舰', en: 'Storm Carrier', sprite: 'boss2' },
  { name: '裂地巨兽', en: 'Rift Behemoth', sprite: 'boss3' },
  { name: '天眼主脑', en: 'All-Seeing Core', sprite: 'boss4' },
];

export const BASE_UPGRADES = [
  {
    key: 'ammo', name: '起始弹量', en: 'Starting shots', baseCost: 175, step: 1, suffix: ' 发',
    desc: '每局开局的主武器齐射弹量。', enDesc: 'Primary shots at the start of each run.',
  },
  {
    key: 'hp', name: '队长生命', en: 'Captain HP', baseCost: 55, step: 12, suffix: ' 点',
    desc: '提高队长的生命上限。', enDesc: 'Raises the captain’s maximum health.',
  },
  {
    key: 'power', name: '基础火力', en: 'Base power', baseCost: 55, step: 8, suffix: '%',
    desc: '提高全队的基础伤害。', enDesc: 'Increases all squad damage.',
  },
  {
    key: 'armor', name: '初始装甲', en: 'Starting armor', baseCost: 80, step: 1, suffix: ' 层',
    desc: '每局开局额外携带的护甲层数。', enDesc: 'Extra armor layers at the start of each run.',
  },
  {
    key: 'support', name: '支援储能', en: 'Support energy', baseCost: 55, step: 12, suffix: '%',
    desc: '每局开局自带的火力支援能量。', enDesc: 'Support energy at the start of each run.',
  },
];

export const STAT_CARDS = [
  {
    id: 'stat-rounds', kind: 'stat', effect: 'rounds', amount: 1, icon: 'i-stock', tag: '#49e8ff',
    name: '追加弹量', en: 'Extra Volley', desc: '每次齐射多打出一发子弹。', enDesc: 'Adds one more shot to every volley.',
  },
  {
    id: 'stat-power', kind: 'stat', effect: 'power', amount: 0.2, icon: 'i-bolt', tag: '#ffbd45',
    name: '高爆弹头', en: 'High-Yield Rounds', desc: '全队伤害提高 20%。', enDesc: 'All squad damage +20%.',
  },
  {
    id: 'stat-rate', kind: 'stat', effect: 'rate', amount: 0.15, icon: 'i-angle', tag: '#6be9ff',
    name: '快速扳机', en: 'Quick Trigger', desc: '主武器射速提高 15%。', enDesc: 'Primary fire rate +15%.',
  },
  {
    id: 'stat-maxhp', kind: 'stat', effect: 'maxhp', amount: 25, icon: 'em-life', tag: '#ff7a91',
    name: '强心剂', en: 'Vital Serum', desc: '生命上限 +25，并回复 25 点生命。', enDesc: 'Max HP +25 and heal 25.',
  },
  {
    id: 'stat-armor', kind: 'stat', effect: 'armor', amount: 1, icon: 'i-shield', tag: '#77e8ff',
    name: '应急装甲', en: 'Emergency Plate', desc: '获得 1 层护甲。', enDesc: 'Gain 1 armor layer.',
  },
  {
    id: 'stat-crit', kind: 'stat', effect: 'crit', amount: 0.1, icon: 'i-star', tag: '#ffd754',
    name: '精密瞄具', en: 'Precision Optic', desc: '暴击率提高 10%。', enDesc: 'Critical chance +10%.',
  },
  {
    id: 'stat-support', kind: 'stat', effect: 'support', amount: 30, icon: 'jet-action', tag: '#ffca57',
    name: '支援电池', en: 'Support Cell', desc: '立即补充 30% 支援能量。', enDesc: 'Instantly gain 30% support energy.',
  },
  {
    id: 'stat-range', kind: 'stat', effect: 'range', amount: 3, icon: 'i-expand', tag: '#92e4ff',
    name: '加长枪管', en: 'Long Barrel', desc: '有效射程 +3m。', enDesc: 'Effective range +3m.',
  },
];

export const CARD_REROLL_COST = 40;

export const SAVE_KEY = 'gatefront.local.v1';
export const ACTIVE_KEY = 'gatefront.active.v1';

export const LANGUAGE_OPTIONS = [
  { id: 'zh-CN', label: '简体中文' },
  { id: 'zh-TW', label: '繁體中文' },
  { id: 'en', label: 'English' },
  { id: 'ja', label: '日本語' },
];
