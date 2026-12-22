import { BASE_UPGRADES, SAVE_KEY, ACTIVE_KEY } from './data.js';

export function defaultSettings() {
  return {
    lang: 'zh-CN',
    sensitivity: 1,
    fov: 0.75,
    cameraFollow: 1,
    effects: 1,
    quality: 'normal',
    aimAssist: true,
    sfx: true,
    music: true,
    gunVolume: 0.75,
    hitVolume: 0.85,
    musicVolume: 0.3,
    muted: false,
  };
}

export function defaultState() {
  return {
    version: 1,
    nickname: '',
    credits: 0,
    best: 0,
    bestDistance: 0,
    bestBosses: 0,
    totalRuns: 0,
    totalKills: 0,
    totalTime: 0,
    totalCredits: 0,
    bases: { ammo: 0, hp: 0, power: 0, armor: 0, support: 0 },
    settings: defaultSettings(),
    history: [],
    codex: {},
  };
}

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

export function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!isObject(parsed)) return base;
    const state = {
      ...base,
      ...parsed,
      bases: { ...base.bases, ...(isObject(parsed.bases) ? parsed.bases : {}) },
      settings: { ...base.settings, ...(isObject(parsed.settings) ? parsed.settings : {}) },
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 20) : [],
      codex: isObject(parsed.codex) ? parsed.codex : {},
    };
    for (const key of Object.keys(base.bases)) {
      state.bases[key] = Math.max(0, Math.min(99, Number(state.bases[key]) || 0));
    }
    state.credits = Math.max(0, Number(state.credits) || 0);
    state.best = Math.max(0, Number(state.best) || 0);
    state.bestDistance = Math.max(0, Number(state.bestDistance) || 0);
    state.bestBosses = Math.max(0, Number(state.bestBosses) || 0);
    state.totalRuns = Math.max(0, Number(state.totalRuns) || 0);
    state.totalKills = Math.max(0, Number(state.totalKills) || 0);
    state.totalTime = Math.max(0, Number(state.totalTime) || 0);
    state.totalCredits = Math.max(0, Number(state.totalCredits) || 0);
    state.nickname = typeof state.nickname === 'string' ? state.nickname.slice(0, 12) : '';
    return state;
  } catch {
    return base;
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveRun() {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isObject(parsed) && parsed.version === 1 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveActiveRun(snapshot) {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify({ version: 1, savedAt: Date.now(), ...snapshot }));
    return true;
  } catch {
    return false;
  }
}

export function clearActiveRun() {
  try {
    localStorage.removeItem(ACTIVE_KEY);
  } catch {
    // Storage may be disabled in private windows; the run still works in memory.
  }
}

export function baseValue(key, level) {
  const def = BASE_UPGRADES.find((item) => item.key === key);
  if (!def) return 0;
  const start = { ammo: 1, hp: 100, power: 100, armor: 0, support: 15 }[key] ?? 0;
  return start + def.step * level;
}

export function baseCost(key, level) {
  const def = BASE_UPGRADES.find((item) => item.key === key);
  if (!def) return 0;
  return Math.round(def.baseCost * Math.pow(level + 1, 1.42));
}

export function buyBaseUpgrade(state, key) {
  const level = state.bases[key] || 0;
  if (level >= 99) return { ok: false, reason: 'maxed', cost: 0 };
  const cost = baseCost(key, level);
  if (state.credits < cost) return { ok: false, reason: 'credits', cost };
  state.credits -= cost;
  state.bases[key] = level + 1;
  return { ok: true, cost, level: level + 1 };
}

export function nicknameValid(name) {
  const value = String(name ?? '').trim();
  if (value.length < 1 || value.length > 12) return false;
  return /^[\u3400-\u9fffA-Za-z0-9 _.\-]+$/.test(value);
}

export function formatNumber(value) {
  return Math.floor(Number(value) || 0).toLocaleString('en-US');
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m} 分 ${String(s).padStart(2, '0')} 秒`;
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function addHistory(state, entry) {
  state.history.unshift(entry);
  if (state.history.length > 20) state.history.length = 20;
}
