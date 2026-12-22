import {
  SLOT_ORDER, SLOT_META, GEAR_LIST, GEAR_BY_ID, GEAR_BY_SLOT, BASE_UPGRADES,
  BIOMES, CARD_REROLL_COST, LANGUAGE_OPTIONS, gearName, gearNote,
} from './data.js';
import { t } from './i18n.js';
import {
  loadState, saveState, loadActiveRun, saveActiveRun, clearActiveRun,
  baseValue, baseCost, buyBaseUpgrade, nicknameValid, formatNumber, formatTime,
  addHistory,
} from './storage.js';
import { AudioEngine } from './audio.js';
import { GatefrontGame, SpriteBank, SPRITE_NAMES, STRIKE_LANES } from './game.js';

const $ = (id) => document.getElementById(id);

const FALLBACK_BOARD = {
  rows: [
    { nickname: '在座各位都是', best: 63654584, meters: 275696, bosses: 113, build: 'gun+troop' },
    { nickname: 'ggbet', best: 50139960, meters: 232421, bosses: 90, build: 'gun+troop' },
    { nickname: '你好呀', best: 49190847, meters: 216464, bosses: 90, build: 'gun+troop' },
    { nickname: '片翼', best: 48366319, meters: 209758, bosses: 86, build: 'gun+side' },
    { nickname: '饶阳', best: 46000173, meters: 205794, bosses: 84, build: 'gun+side' },
    { nickname: '熊子道', best: 44060199, meters: 193794, bosses: 79, build: 'gun+life' },
    { nickname: '奔雷手文泰来', best: 43741200, meters: 188669, bosses: 77, build: 'gun+life' },
    { nickname: '死亡骑士', best: 43103605, meters: 189497, bosses: 77, build: 'gun' },
    { nickname: 'iorirain', best: 41846042, meters: 192316, bosses: 76, build: 'gun' },
    { nickname: '33神', best: 41715154, meters: 180590, bosses: 75, build: 'troop+gun' },
  ],
  other: {
    rows: [
      { nickname: '瑞', best: 30048061, meters: 131285, bosses: 54, build: 'gun' },
      { nickname: '灬贝莉尔灬', best: 25602048, meters: 120605, bosses: 49, build: 'gun+troop' },
      { nickname: 'TOTORO', best: 25383094, meters: 117532, bosses: 48, build: 'gun' },
      { nickname: 'zyy', best: 25034772, meters: 111318, bosses: 47, build: 'troop' },
      { nickname: 'xibaii', best: 20295509, meters: 91719, bosses: 40, build: 'troop+pet' },
      { nickname: '伐木工哈基米已黑化', best: 19567304, meters: 85309, bosses: 38, build: 'troop+gun' },
      { nickname: '夜鳥葉月', best: 19379150, meters: 99296, bosses: 41, build: 'troop+life' },
      { nickname: '爱杨乐', best: 18756801, meters: 98223, bosses: 39, build: 'gun+troop' },
      { nickname: '珠泪哀歌族', best: 18123836, meters: 88678, bosses: 37, build: 'gun+troop' },
      { nickname: '哈到九天十地无人敢应激', best: 17660290, meters: 87459, bosses: 36, build: 'gun+troop' },
    ],
  },
};

let state = loadState();
let activeRun = loadActiveRun();
let boardSeed = FALLBACK_BOARD;
let boardTab = 'all';
let currentModal = null;
let modalStack = [];
let refs = {};
let audio = null;
let game = null;
let bank = null;
let lastSummary = null;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const lang = () => state.settings.lang || 'zh-CN';
const tr = (key, vars) => t(lang(), key, vars);
const isEn = () => lang() === 'en';
const useEnGear = () => lang() === 'en';

function localized(zh, en) {
  return lang() === 'en' ? en : zh;
}

function slotLabel(slot) {
  const meta = SLOT_META[slot];
  if (!meta) return slot;
  return lang() === 'en' ? meta.en : meta.name;
}

function gearLabel(id) {
  return gearName(id, useEnGear() ? 'en' : 'zh-CN');
}

function gearDesc(id) {
  return gearNote(id, useEnGear() ? 'en' : 'zh-CN');
}

function zoneOf(index) {
  const zone = BIOMES[((index % BIOMES.length) + BIOMES.length) % BIOMES.length];
  return lang() === 'en' ? zone.en : zone.name;
}

function buildLabel(build) {
  if (!build) return localized('无尽战线', 'Endless Run');
  return String(build).split('+').filter(Boolean).map((key) => slotLabel(key)).join(' × ');
}

function powerOf(run) {
  return run.basePower * run.bonusPower * (1 + Math.max(0, run.primaryLevel - 1) * 0.09);
}

function comboMultiplier(run) {
  return 1 + Math.min(2, Math.floor(run.combo / 10) * 0.25);
}

function getRunGuns(run) {
  const ids = new Set([run.primary, ...Object.keys(run.gear.gun || {}), ...run.fusions.map((f) => f.id)]);
  const result = [];
  for (const id of ids) {
    let level = 0;
    if (id === run.primary) level = Math.max(1, run.gear.gun?.[id] || 1);
    else level = run.fusions.find((f) => f.id === id)?.level || run.gear.gun?.[id] || 0;
    if (level > 0) result.push({ id, level });
  }
  return result;
}

function makeElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

// ---------------------------------------------------------------------------
// Boot and static chrome
// ---------------------------------------------------------------------------

function cacheRefs() {
  const ids = [
    'boot', 'hangar', 'scene', 'vignette', 'cinders', 'entry', 'commander', 'callsign', 'stars', 'pilot',
    'logo', 'authorLink', 'archives', 'homegun', 'resumeLabel', 'play', 'startText', 'homeLocation', 'homeStars',
    'growth', 'homerival', 'help', 'tutorial', 'leaderboard', 'leaders', 'tools', 'map', 'sound', 'soundIcon',
    'settings', 'pause', 'language', 'languagePick', 'match', 'status', 'crewArt', 'lifeChange', 'hearts', 'hpTrail', 'lifeBar', 'lifeNumber',
    'men', 'troopRank', 'shieldBar', 'objective', 'where', 'zoneName', 'doors', 'front', 'flankLeft', 'bounty',
    'flankRight', 'boss', 'bossArt', 'bossName', 'bossHP', 'remaining', 'points', 'score', 'combo', 'chain',
    'multi', 'comboBar', 'rig', 'insight', 'weaponStats', 'weapon', 'gunLv', 'gunArt', 'gun', 'rounds', 'bullets',
    'belt', 'gear-troop', 'gear-art-troop', 'gear-title-troop', 'gear-rank-troop',
    'gear-ammo', 'gear-art-ammo', 'gear-title-ammo', 'gear-rank-ammo',
    'gear-side', 'gear-art-side', 'gear-title-side', 'gear-rank-side',
    'gear-suit', 'gear-art-suit', 'gear-title-suit', 'gear-rank-suit',
    'gear-pet', 'gear-art-pet', 'gear-title-pet', 'gear-rank-pet',
    'skill', 'streak', 'fireText', 'hint', 'hintIcon', 'hintCopy', 'hintClock', 'curtain', 'popup', 'popupTitle',
    'sub', 'close', 'body', 'toasts', 'fatal',
  ];
  for (const id of ids) refs[id] = $(id);
  refs.belt = {};
  for (const slot of SLOT_ORDER.slice(1)) {
    refs.belt[slot] = {
      bar: refs[`gear-${slot}`], img: refs[`gear-art-${slot}`], title: refs[`gear-title-${slot}`], rank: refs[`gear-rank-${slot}`],
    };
  }
}

function buildCinders() {
  const host = refs.cinders;
  if (!host) return;
  host.innerHTML = '';
  for (let i = 0; i < 20; i += 1) {
    const c = document.createElement('i');
    c.style.left = `${Math.random() * 100}%`;
    c.style.animationDelay = `${-Math.random() * 5}s`;
    c.style.animationDuration = `${3.8 + Math.random() * 4.2}s`;
    c.style.transform = `scale(${0.55 + Math.random() * 1.2})`;
    host.appendChild(c);
  }
}

function applyLanguage() {
  const language = lang();
  const titles = { 'zh-CN': '末日机甲', 'zh-TW': '末日機甲', en: 'DOOM MECH', ja: '終末メカ' };
  document.documentElement.lang = language;
  document.title = titles[language] || titles['zh-CN'];
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    el.textContent = tr(key);
  }
  const logoMap = {
    'zh-CN': ['末日', '机甲'], 'zh-TW': ['末日', '機甲'], en: ['DOOM', 'MECH'], ja: ['終末', 'メカ'],
  }[language] || ['末日', '机甲'];
  const logoSpans = refs.logo?.querySelectorAll('span') || [];
  logoSpans.forEach((span, index) => {
    span.textContent = logoMap[index];
    span.dataset.t = logoMap[index];
  });
  if (refs.logo) refs.logo.setAttribute('aria-label', titles[language] || titles['zh-CN']);
  if (refs.tutorial) refs.tutorial.textContent = tr('helpHome');
  if (refs.homeLocation) refs.homeLocation.textContent = tr('endlessSolo');
  if (refs.fireText) refs.fireText.textContent = tr('support');
  if (refs.resumeLabel) refs.resumeLabel.textContent = activeRun ? tr('continueLast') : tr('history');
  if (refs.languagePick) refs.languagePick.value = language;
  updateSoundButton();
  renderHome();
  if (currentModal) renderModal();
}

function updateSoundButton() {
  if (!refs.soundIcon) return;
  const silent = state.settings.muted || (!state.settings.sfx && !state.settings.music);
  refs.soundIcon.setAttribute('href', silent ? '#i-mute' : '#i-audio');
  if (refs.sound) refs.sound.setAttribute('aria-label', tr('sound'));
}

function renderHome() {
  if (!refs.callsign) return;
  refs.callsign.textContent = state.nickname || tr('enterName');
  refs.stars.textContent = formatNumber(state.credits);
  if (refs.resumeLabel) refs.resumeLabel.textContent = activeRun ? tr('continueLast') : tr('history');
  const lit = Math.min(3, state.bestBosses || 0);
  refs.homeStars.innerHTML = [0, 1, 2].map((i) => `<i class="${i < lit ? 'lit' : i === 0 && lit === 0 ? 'now' : ''}"></i>`).join('');
  renderHomeLeaders();
}

function getBoardRows(tab = 'all') {
  const source = tab === 'week' ? boardSeed?.other?.rows : boardSeed?.rows;
  const rows = Array.isArray(source) ? source.map((row) => ({ ...row, mine: false })) : [];
  if (state.best > 0) {
    rows.push({
      nickname: state.nickname || tr('guestName'), best: state.best, meters: state.bestDistance,
      bosses: state.bestBosses, build: state.bestBuild || '', mine: true, local: true,
    });
  }
  rows.sort((a, b) => (Number(b.best) || 0) - (Number(a.best) || 0));
  let lastBest = null;
  let lastRank = 0;
  rows.forEach((row, index) => {
    if (row.best !== lastBest) {
      lastRank = index + 1;
      lastBest = row.best;
    }
    row.rank = lastRank;
  });
  return rows;
}

function renderHomeLeaders() {
  if (!refs.leaders) return;
  const rows = getBoardRows('all').slice(0, 10);
  refs.leaders.innerHTML = '';
  if (!rows.length) {
    const empty = makeElement('div', 'topRow');
    empty.innerHTML = `<i>—</i><b>${esc(tr('noScores'))}</b><strong>0</strong>`;
    refs.leaders.appendChild(empty);
    return;
  }
  rows.forEach((row, index) => {
    const el = document.createElement('div');
    el.className = `topRow${row.rank <= 3 ? ` place${row.rank}` : ''}${row.mine ? ' mine' : ''}`;
    const rank = makeElement('i', '', row.rank);
    const name = makeElement('b', '', row.nickname || tr('guestName'));
    const score = makeElement('strong', '', formatNumber(row.best));
    el.append(rank, name, score);
    refs.leaders.appendChild(el);
  });
}

// ---------------------------------------------------------------------------
// Toasts, modal stack, modal rendering
// ---------------------------------------------------------------------------

function showToast(text, tone = 'cyan') {
  if (!refs.toasts || !text) return;
  const toast = makeElement('div', `toast ${tone}`, text);
  refs.toasts.appendChild(toast);
  while (refs.toasts.children.length > 4) refs.toasts.firstElementChild.remove();
  window.setTimeout(() => {
    toast.classList.add('out');
    window.setTimeout(() => toast.remove(), 280);
  }, 2500);
}

function setModalHeader(title, sub, showClose = true) {
  refs.popupTitle.textContent = title;
  refs.sub.textContent = sub || '';
  refs.sub.hidden = !sub;
  refs.close.hidden = !showClose;
}

function hideCurtain() {
  refs.curtain.hidden = true;
  currentModal = null;
}

function openModal(type, options = {}, push = true) {
  if (type === 'cards') {
    // The card draft is controlled by the game loop and cannot be stacked.
    modalStack = [];
    currentModal = { type, ...options };
    refs.curtain.hidden = false;
    renderModal();
    return;
  }
  if (push && currentModal && currentModal.type !== type) modalStack.push(currentModal);
  currentModal = { type, ...options };
  if (game?.running && !game.finished && !game.awaitingCards) game.setPaused(true);
  refs.curtain.hidden = false;
  renderModal();
}

function closeCurrentModal() {
  if (!currentModal) {
    hideCurtain();
    return;
  }
  if (currentModal.type === 'cards') return;
  if (modalStack.length) {
    currentModal = modalStack.pop();
    refs.curtain.hidden = false;
    renderModal();
    return;
  }
  const type = currentModal.type;
  if (type === 'result') {
    exitToHome();
    return;
  }
  hideCurtain();
  if (type === 'pause' || (game?.running && game.paused && !game.finished && !game.awaitingCards)) {
    game?.setPaused(false);
  }
}

function openPauseModal() {
  if (!game?.running || game.finished || game.awaitingCards) return;
  modalStack = [];
  game.setPaused(true);
  currentModal = { type: 'pause' };
  refs.curtain.hidden = false;
  renderModal();
}

function renderModal() {
  if (!currentModal) return;
  const type = currentModal.type;
  let html = '';
  switch (type) {
    case 'base':
      setModalHeader(tr('baseTitle'), tr('baseSub', { runs: state.totalRuns }));
      html = renderBase();
      break;
    case 'history':
      setModalHeader(tr('historyTitle'), tr('historySub'));
      html = renderHistory();
      break;
    case 'guide':
      setModalHeader(tr('helpTitle'), tr('helpSub'));
      html = renderGuide();
      break;
    case 'settings':
      setModalHeader(tr('settingsTitle'), tr('settingsSub'));
      html = renderSettings();
      break;
    case 'profile':
      setModalHeader(tr('profileTitle'), tr('profileSub'));
      html = renderProfile();
      break;
    case 'board':
      setModalHeader(tr('boardTitle'), tr('boardSub'));
      html = renderBoard();
      break;
    case 'codex':
      setModalHeader(tr('codexTitle'), tr('codexSub'));
      html = renderCodex();
      break;
    case 'pause': {
      const run = game?.run;
      const zone = run ? zoneOf(Math.floor(run.distance / 650)) : '';
      setModalHeader(tr('pauseTitle'), tr('pauseSub', { m: Math.floor(run?.distance || 0), zone }));
      html = renderPause();
      break;
    }
    case 'growth':
      setModalHeader(tr('growthTitle'), tr('growthSub'));
      html = renderGrowth();
      break;
    case 'cards':
      setModalHeader(tr('cardsTitle'), tr('cardsSub'), false);
      html = renderCards();
      break;
    case 'confirmEnd':
      setModalHeader(tr('settleConfirmTitle'), zoneOf(Math.floor((game?.run?.distance || 0) / 650)));
      html = renderConfirmEnd();
      break;
    case 'result':
      setModalHeader(tr('resultTitle'), tr('resultSub', { m: Math.round(currentModal.summary?.distance || 0) }));
      html = renderResult(currentModal.summary);
      break;
    default:
      html = '';
  }
  refs.body.innerHTML = html;
  refs.popup.scrollTop = 0;
  if (type === 'settings') {
    // Keep the current language option in sync after dynamic re-renders.
    const select = refs.body.querySelector('select[data-setting="lang"]');
    if (select) select.value = state.settings.lang;
  }
}

// ---------------------------------------------------------------------------
// Modal bodies
// ---------------------------------------------------------------------------

function renderBase() {
  const icons = { ammo: '✦', hp: '♥', power: '▲', armor: '⬡', support: '✈' };
  const rows = BASE_UPGRADES.map((def) => {
    const level = state.bases[def.key] || 0;
    const current = baseValue(def.key, level);
    const next = current + def.step;
    const cost = baseCost(def.key, level);
    const canBuy = state.credits >= cost && level < 99;
    const name = localized(def.name, def.en);
    const desc = localized(def.desc, def.enDesc);
    return `<div class="upgrade-row">
      <div class="upgrade-icon">${icons[def.key] || '◆'}</div>
      <div class="upgrade-info">
        <strong>${esc(name)} <span class="muted">Lv.${level}</span></strong>
        <small>${esc(desc)}</small>
        <div class="upgrade-effect"><s>${current}${def.suffix}</s><span>→</span><b>${next}${def.suffix}</b></div>
      </div>
      <button class="upgrade" data-action="buy-base" data-key="${def.key}" ${canBuy ? '' : 'disabled'}>${formatNumber(cost)} ${esc(tr('upgrade'))}</button>
    </div>`;
  }).join('');
  return `<div class="base-top">
      <div class="base-desc">${esc(tr('baseDesc'))}<br><span class="gold">${esc(tr('creditsTotal', { n: formatNumber(state.totalCredits) }))}</span></div>
      <span class="credits-big">${formatNumber(state.credits)}<small>${esc(tr('credits'))}</small></span>
    </div>
    <div class="upgrade-list">${rows}</div>
    <div class="btn-row"><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('backHome'))}</button></div>`;
}

function formatHistoryDate(ts) {
  try {
    return new Date(ts).toLocaleString(lang() === 'en' ? 'en-US' : lang() === 'ja' ? 'ja-JP' : 'zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function renderHistory() {
  let html = '';
  if (activeRun) {
    html += `<div class="save-card">
      <div><b>${esc(tr('savedRun'))}</b><small>${esc(tr('savedRunMeta', { m: Math.round(activeRun.distance || 0), bosses: activeRun.bossCount || 0, score: formatNumber(activeRun.score) }))}</small></div>
      <div class="btn-row" style="margin:0"><button class="go" data-action="continue-run">${esc(tr('continueRun'))}</button><button class="second" data-action="discard-run">${esc(tr('discardRun'))}</button></div>
    </div>`;
  }
  html += `<div class="history-hero">
    <div><small>${esc(tr('bestScore', { bosses: state.bestBosses }))}</small><div class="best-score">${formatNumber(state.best)}</div>
    <small>${esc(tr('settledRuns', { runs: state.totalRuns, n: formatNumber(state.totalCredits), credits: formatNumber(state.totalCredits), time: formatTime(state.totalTime) }))}</small></div>
    <div><span class="pill">${esc(state.nickname || tr('guestName'))}</span><br><small>${esc(tr('credits'))} ${formatNumber(state.credits)}</small></div>
  </div>`;
  if (state.history.length) {
    html += `<div class="section-head">${esc(tr('recentRuns'))}</div><div class="history-list">${state.history.slice(0, 8).map((entry) => `<div class="history-item">
      <div><b>${formatNumber(entry.score)}</b> <small>${Math.round(entry.distance || 0)} m · ${esc(tr('bossesShort', { n: entry.bosses || 0 }))} · ${esc(buildLabel(entry.build))}</small></div>
      <small>${formatHistoryDate(entry.date)}</small><em>+${entry.credits || 0}</em>
    </div>`).join('')}</div>`;
  } else {
    html += `<div class="empty-state" style="margin-top:12px">${esc(tr('historyEmpty'))}</div>`;
  }
  html += `<div class="note-box">${esc(tr('historyHint'))}</div>
    <div class="btn-row"><button class="second" data-action="open-codex">${esc(tr('gearCodex'))}</button><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('back'))}</button></div>`;
  return html;
}

function renderGuide() {
  const sections = tr('helpSections');
  const list = Array.isArray(sections) ? sections : [];
  return `<div class="guide-grid">${list.map(([title, text]) => `<div class="guide-item"><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`).join('')}</div>
    <div class="btn-row"><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('back'))}</button></div>`;
}

function rangeSetting(key, min, max, step, value, label) {
  const pct = Math.round(value * 100);
  return `<div class="setting">
    <div class="setting-head"><span>${esc(label)}</span><em id="out-${key}">${pct}%</em></div>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${pct}" data-setting="${key}" aria-label="${esc(label)}">
  </div>`;
}

function renderSettings() {
  const s = state.settings;
  const options = LANGUAGE_OPTIONS.map((item) => `<option value="${item.id}" ${item.id === s.lang ? 'selected' : ''}>${esc(item.label)}</option>`).join('');
  const qualities = ['smooth', 'normal', 'high'].map((q) => `<button class="${s.quality === q ? 'active' : ''}" data-action="set-quality" data-value="${q}">${esc(tr(q))}</button>`).join('');
  const toggle = (key, label) => `<button class="optrow ${s[key] ? 'on' : ''}" data-action="toggle-setting" data-key="${key}"><span>${esc(label)}</span><em>${esc(s[key] ? tr('on') : tr('off'))}</em></button>`;
  return `<div class="settings-grid">
    <div class="setting setting-full">
      <div class="setting-head"><span>${esc(tr('language'))}</span></div>
      <div class="select-wrap"><select data-setting="lang" aria-label="${esc(tr('language'))}">${options}</select></div>
    </div>
    ${rangeSetting('sensitivity', 40, 220, 5, s.sensitivity, tr('sensitivity'))}
    ${rangeSetting('fov', 50, 100, 1, s.fov, tr('fov'))}
    ${rangeSetting('cameraFollow', 0, 150, 5, s.cameraFollow, tr('cameraFollow'))}
    ${rangeSetting('effects', 0, 150, 5, s.effects, tr('effectsShake'))}
    <div class="setting"><div class="setting-head"><span>${esc(tr('quality'))}</span></div><div class="seg">${qualities}</div></div>
    ${toggle('aimAssist', tr('aimAssist'))}
    ${toggle('sfx', tr('sfx'))}
    ${toggle('music', tr('music'))}
    ${rangeSetting('gunVolume', 0, 100, 1, s.gunVolume, tr('gunVolume'))}
    ${rangeSetting('hitVolume', 0, 100, 1, s.hitVolume, tr('hitVolume'))}
    ${rangeSetting('musicVolume', 0, 100, 1, s.musicVolume, tr('musicVolume'))}
    <div class="setting setting-full">
      <div class="setting-head"><span>${esc(tr('listenHint'))}</span></div>
      <div class="settings-actions">
        <button class="second" data-action="test-combat">${esc(tr('listenCombat'))}</button>
        <button class="second" data-action="test-music">${esc(tr('listenMusic'))}</button>
        <button class="second" data-action="open-guide">${esc(tr('guide'))}</button>
      </div>
    </div>
  </div>
  <div class="note-box">${esc(tr('settingsQualityHint'))}</div>
  <div class="btn-row"><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('saveBack'))}</button></div>`;
}

function renderProfile() {
  return `<div class="profile-form">
    <div class="profile-avatar"><img src="./assets/sprites/pilot0.webp?v=6" alt=""><div><b>${esc(state.nickname || tr('enterName'))}</b><small>${esc(tr('credits'))} ${formatNumber(state.credits)}</small></div></div>
    <label for="nicknameInput">${esc(tr('publicNickname'))}</label>
    <input id="nicknameInput" maxlength="12" autocomplete="off" spellcheck="false" value="${esc(state.nickname)}" placeholder="${esc(tr('nicknamePlaceholder'))}">
    <div class="form-error" id="profileError"></div>
    <p class="muted">${esc(tr('profileHint'))}</p>
    <div class="note-box">${esc(tr('profilePrivacy'))}</div>
    <div class="btn-row"><button class="second" data-action="close-modal">${esc(tr('skip'))}</button><span class="spacer"></span><button class="go" data-action="save-profile">${esc(tr('joinBoard'))}</button></div>
  </div>`;
}

function boardRowHtml(row) {
  const topClass = row.rank <= 3 ? ` top${row.rank}` : '';
  return `<div class="board-row${topClass}${row.mine ? ' mine' : ''}">
    <span class="rank">${row.rank}</span>
    <span class="name">${esc(row.nickname || tr('guestName'))}</span>
    <div class="meta">${formatNumber(row.meters)} m · ${esc(tr('bossesShort', { n: row.bosses || 0 }))} · ${esc(buildLabel(row.build))}</div>
    <span class="score">${formatNumber(row.best)}</span>
  </div>`;
}

function renderBoard() {
  const allRows = getBoardRows(boardTab);
  const top = allRows.slice(0, 50);
  const mine = allRows.find((row) => row.mine);
  let rows = top;
  if (mine && !top.includes(mine)) rows = [...top, mine];
  return `<div class="board-tabs">
      <button class="${boardTab === 'all' ? 'active' : ''}" data-action="board-tab" data-tab="all">${esc(tr('overall'))}</button>
      <button class="${boardTab === 'week' ? 'active' : ''}" data-action="board-tab" data-tab="week">${esc(tr('weekly'))}</button>
      <span class="board-note">${esc(tr('boardLocalNote'))}</span>
    </div>
    ${mine ? `<div class="save-card" style="border-color:#55fff0aa;background:#0b3446bb"><div><b>${esc(tr('myRank'))} #${mine.rank}</b><small>${esc(mine.nickname)} · ${formatNumber(mine.best)} ${esc(tr('scoreUnit'))} · ${formatNumber(mine.meters)} m · ${esc(tr('bossesShort', { n: mine.bosses || 0 }))}</small></div><span class="pill">${esc(buildLabel(mine.build))}</span></div>` : ''}
    <div class="board-list">${rows.map(boardRowHtml).join('') || `<div class="empty-state">${esc(tr('noScores'))}</div>`}</div>
    <div class="board-foot"><span>${esc(tr('boardFoot'))}</span><span>${esc(tr('boardSub'))}</span></div>
    <div class="btn-row">
      <button class="second" data-action="open-profile">${esc(tr('enterName'))}</button>
      <button class="second" data-action="refresh-board">${esc(tr('refresh'))}</button>
      <span class="spacer"></span>
      <button class="go" data-action="close-modal">${esc(tr('back'))}</button>
    </div>`;
}

function renderPause() {
  const run = game?.run;
  if (!run) return '';
  return `<div class="pause-top">
      <div><small>${esc(tr('currentScore'))}</small><strong>${formatNumber(run.score)}</strong></div>
      <div class="pause-meta">${formatTime(run.time)}<br>${Math.floor(run.distance)} m · ${esc(zoneOf(Math.floor(run.distance / 650)))}</div>
    </div>
    <div class="pause-stats">
      <div class="pause-stat"><b>${Math.ceil(run.hp)} / ${Math.round(run.maxHP)}</b><small>${esc(tr('life'))}</small></div>
      <div class="pause-stat"><b>${run.armor}</b><small>${esc(tr('armor'))}</small></div>
      <div class="pause-stat"><b>${formatNumber(run.kills)}</b><small>${esc(tr('kills'))}</small></div>
      <div class="pause-stat"><b>${run.bossCount}</b><small>${esc(tr('bossKilled'))}</small></div>
    </div>
    <div class="note-box">${esc(tr('pauseNote'))} <span class="gold">${esc(tr('pendingCredits', { n: run.credits }))}</span></div>
    <div class="pause-actions">
      <button class="go" data-action="pause-resume">${esc(tr('resume'))}</button>
      <button class="second" data-action="pause-save-home">${esc(tr('saveHome'))}</button>
      <button class="second" data-action="pause-growth">${esc(tr('runGrowth'))}</button>
      <button class="second" data-action="pause-settings">${esc(tr('settings'))}</button>
      <button class="tohome wide" data-action="pause-end">${esc(tr('endRun'))}</button>
    </div>`;
}

function renderGrowth() {
  const run = game?.run;
  if (!run) return '';
  const crit = Math.min(0.75, 0.05 + run.bonusCrit + (run.gear.ammo.core || 0) * 0.07);
  const statItems = [
    [tr('statPower'), `${Math.round(powerOf(run) * 100)}%`],
    [tr('statRate'), `${(4.1 * run.bonusRate).toFixed(1)}/s`],
    [tr('statRange'), `${Math.round(run.range)}m`],
    [tr('statRounds'), `${run.rounds}`],
    [tr('statCrit'), `${Math.round(crit * 100)}%`],
    [tr('statSupport'), `${Math.floor(run.support)}%`],
    [tr('statSquad'), `${run.soldiers}/24`],
    [tr('perfectGate'), `${run.perfectGates}`],
  ];
  const items = [];
  for (const gun of getRunGuns(run)) {
    items.push({ id: gun.id, level: gun.level, tag: slotLabel('gun') });
  }
  for (const slot of SLOT_ORDER.slice(1)) {
    for (const [id, level] of Object.entries(run.gear[slot] || {})) {
      if (level > 0) items.push({ id, level, tag: slotLabel(slot) });
    }
  }
  const statNames = [...new Set((run.upgradeLog || []).filter((entry) => entry.kind === 'stat').map((entry) => entry.name))];
  const gearHtml = items.length ? items.map((item) => `<div class="growth-item"><img src="./assets/sprites/${esc(item.id)}.webp" alt=""><div><b>${esc(gearLabel(item.id))}</b><small>${esc(item.tag)} · ${esc(gearDesc(item.id))}</small></div><em>Lv.${item.level}</em></div>`).join('') : `<div class="empty-state" style="grid-column:1/-1">${esc(tr('noGrowth'))}</div>`;
  return `<div class="growth-summary">${esc(tr('growthSummary', { n: run.upgradesCount, kills: formatNumber(run.kills), gates: run.gatesPassed }))}</div>
    <div class="section-head">${esc(tr('statsTitle'))}</div>
    <div class="growth-stats">${statItems.map(([label, value]) => `<div class="growth-stat"><b>${esc(value)}</b><small>${esc(label)}</small></div>`).join('')}</div>
    <div class="section-head">${esc(tr('currentGear'))}</div>
    <div class="growth-list">${gearHtml}</div>
    ${statNames.length ? `<div class="note-box">${esc(statNames.join(' · '))}</div>` : ''}
    <div class="btn-row"><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('back'))}</button></div>`;
}

function renderCodex() {
  const groups = SLOT_ORDER.map((slot) => {
    const cards = GEAR_BY_SLOT[slot].map((item) => {
      const known = Boolean(state.codex[item.id]);
      const unlocked = item.unlock <= state.bestBosses || known;
      return `<div class="codex-card ${unlocked ? '' : 'locked'}">
        <img src="./assets/sprites/${esc(item.id)}.webp" alt=""><b>${esc(gearLabel(item.id))}</b><small>${esc(gearDesc(item.id))}</small><em>${esc(known ? tr('owned') : unlocked ? tr('unlocked') : tr('locked'))}</em>
      </div>`;
    }).join('');
    return `<div class="codex-group"><div class="section-head">${esc(slotLabel(slot))}</div><div class="codex-grid">${cards}</div></div>`;
  }).join('');
  return `${groups}<div class="btn-row"><span class="spacer"></span><button class="go" data-action="close-modal">${esc(tr('back'))}</button></div>`;
}

function renderCards() {
  const cards = currentModal?.cards || [];
  const credits = currentModal?.credits ?? game?.run?.credits ?? 0;
  const canReroll = credits >= CARD_REROLL_COST;
  const cardHtml = cards.map((card, index) => {
    const color = card.color || '#59e7ff';
    const gear = card.kind === 'gear';
    const name = gear ? (useEnGear() ? card.nameEn : card.name) : localized(card.name, card.nameEn);
    const desc = gear ? (useEnGear() ? `${card.noteEn}` : card.note) : localized(card.desc, card.descEn);
    const tag = gear ? `${slotLabel(card.slot)} · ${useEnGear() ? card.tagEn : card.tag}` : localized('战斗强化', 'Combat upgrade');
    let actionLabel = '';
    if (gear) {
      if (card.action === 'fusion') actionLabel = localized('融合', 'Fusion');
      else if (card.action === 'new') actionLabel = tr('newGear');
      else actionLabel = `Lv.${card.level} → ${card.nextLevel}`;
    } else {
      actionLabel = tr('upgrade');
    }
    const icon = gear
      ? `<img src="./assets/sprites/${esc(card.gearId)}.webp" alt="">`
      : `<span class="stat-glyph"><svg><use href="#${esc(card.icon)}"/></svg></span>`;
    const pips = gear
      ? `<span class="pips">${[1, 2, 3].map((n) => `<i class="${n <= card.nextLevel ? 'on' : ''}"></i>`).join('')}</span>`
      : '';
    return `<button class="draft-card" data-action="pick-card" data-index="${index}" style="--card-color:${esc(color)}">
      <span class="draft-key">${index + 1}</span>
      <span class="draft-icon">${icon}</span>
      <span class="draft-tag">${esc(tag)}</span>
      <strong class="draft-name">${esc(name)}</strong>
      <span class="draft-desc">${esc(desc)}</span>
      <span class="draft-level">${esc(actionLabel)} ${pips}</span>
    </button>`;
  }).join('');
  return `<div class="draft-head">
      <span>${esc(tr('pickHint'))}</span>
      <button class="draft-reroll" data-action="reroll-cards" ${canReroll ? '' : 'disabled'}>${esc(tr('rerollCost', { n: CARD_REROLL_COST }))}<kbd>R</kbd></button>
    </div>
    <div class="draft-grid">${cardHtml}</div>`;
}

function renderConfirmEnd() {
  return `<p>${esc(tr('settleConfirmText'))}</p>
    <div class="btn-row"><button class="second" data-action="close-modal">${esc(tr('cancel'))}</button><span class="spacer"></span><button class="go" data-action="confirm-end">${esc(tr('confirmSettle'))}</button></div>`;
}

function renderResult(summary) {
  if (!summary) return '';
  const run = summary.run || {};
  const primary = run.primary || 'rifle';
  const recordLine = `${summary.newRecord ? tr('newRecord') : tr('oldRecord', { n: formatNumber(summary.previousBest || 0) })}　·　${formatTime(summary.time)}　·　${Math.round(summary.distance)} m`;
  const stats = [
    [formatNumber(summary.bosses), tr('bossesLabel')],
    [formatNumber(summary.kills), tr('kills')],
    [formatNumber(summary.maxCombo), tr('maxCombo')],
    [formatNumber(summary.extremeDodges), tr('extremeDodge')],
    [formatNumber(summary.perfectGates), tr('perfectGate')],
  ];
  return `<div class="result-hero">
      <div class="run-name"><b>${esc(tr('savedLocal'))}</b><span>${esc(buildLabel((summary.build || []).join('+')))}</span></div>
      <div><div class="result-score">${formatNumber(summary.score)}</div><div class="result-caption">${esc(recordLine)}</div></div>
      <img class="result-art" src="./assets/sprites/${esc(primary)}.webp" alt="">
    </div>
    <div class="result-stats">${stats.map(([value, label]) => `<div class="result-stat"><b>${esc(value)}</b><small>${esc(label)}</small></div>`).join('')}</div>
    <div class="result-credits"><span>${esc(tr('runCredits'))} <b>+${summary.credits}</b></span><small>${esc(tr('runCreditsLine', { n: summary.credits }))} · ${esc(tr('damageTaken'))} ${formatNumber(summary.damageTaken)}</small></div>
    <div class="note-box">${esc(tr('resultNote', { best: formatNumber(state.best), bosses: state.bestBosses }))}</div>
    <div class="btn-row">
      <button class="second" data-action="result-home">${esc(tr('home'))}</button>
      <button class="second" data-action="result-board">${esc(tr('toBoard'))}</button>
      <button class="second" data-action="share-result">${esc(tr('share'))}</button>
      <span class="spacer"></span>
      <button class="go" data-action="result-retry">${esc(tr('retry'))}</button>
    </div>`;
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

const hudCache = new Map();
function setText(id, value) {
  const el = typeof id === 'string' ? refs[id] : id;
  if (!el) return;
  const text = String(value);
  if (el._gfText !== text) {
    el.textContent = text;
    el._gfText = text;
  }
}
function setWidth(id, pct) {
  const el = typeof id === 'string' ? refs[id] : id;
  if (!el) return;
  const value = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
  if (el._gfWidth !== value) {
    el.style.width = value;
    el._gfWidth = value;
  }
}

function resetHudCache() {
  hudCache.clear();
  for (const key of Object.keys(refs)) {
    const el = refs[key];
    if (el && el._gfText !== undefined) el._gfText = undefined;
  }
}

function syncHud() {
  const run = game?.run;
  if (!run) return;
  const language = lang();
  const maxHP = Math.max(1, run.maxHP);
  const hpPct = Math.max(0, run.hp) / maxHP * 100;
  setText('lifeNumber', `${Math.max(0, Math.ceil(run.hp))} / ${Math.round(run.maxHP)}`);
  setWidth('lifeBar', hpPct);
  setWidth('hpTrail', hpPct);
  setText('men', run.soldiers > 0 ? tr('squadLabel', { n: run.soldiers, r: 1 }) : tr('solo'));
  if (run.soldiers > 0) {
    refs.troopRank.hidden = false;
    const rank = Math.floor(run.soldiers / 12);
    const ranks = tr('troopRanks');
    const rankName = Array.isArray(ranks) ? ranks[Math.min(ranks.length - 1, rank)] : '';
    const progress = run.soldiers >= 24 ? 12 : run.soldiers % 12;
    setText('troopRank', tr('troopRank', { rank: rankName, tier: rank, n: progress }));
  } else {
    refs.troopRank.hidden = true;
  }
  [...refs.shieldBar.children].forEach((pip, index) => pip.classList.toggle('on', index < run.armor));
  setText('where', `${Math.floor(run.distance)} m`);
  setText('zoneName', zoneOf(Math.floor(run.distance / 650)));
  setText('doors', tr('bossCounter', { n: run.bossCount }));
  setText('flankLeft', tr('leftLane', { n: run.pressure.left }));
  setText('flankRight', tr('rightLane', { n: run.pressure.right }));
  setText('bounty', tr('bountyKills', { n: run.killBounty, goal: run.bountyGoal }));
  refs.flankLeft.style.setProperty('--v', `${Math.min(100, run.pressure.left / 10 * 100)}%`);
  refs.flankRight.style.setProperty('--v', `${Math.min(100, run.pressure.right / 10 * 100)}%`);
  refs.bounty.style.setProperty('--v', `${Math.min(100, run.killBounty / run.bountyGoal * 100)}%`);
  refs.flankLeft.dataset.hot = String(run.pressure.left >= 7 || run.breach?.side === 'left');
  refs.flankRight.dataset.hot = String(run.pressure.right >= 7 || run.breach?.side === 'right');
  setText('score', formatNumber(run.score));
  setText('chain', run.combo);
  setText('multi', `×${comboMultiplier(run)}`);
  refs.combo.classList.toggle('active', run.combo > 0);
  setWidth('comboBar', run.combo > 0 ? run.comboTimer / 2.35 * 100 : 0);

  if (run.boss) {
    refs.boss.hidden = false;
    setText('bossName', run.boss.name);
    setWidth('bossHP', run.boss.hp / Math.max(1, run.boss.maxHP) * 100);
    const art = `./assets/sprites/${run.boss.def.sprite}.webp`;
    if (refs.bossArt._gfSrc !== art) { refs.bossArt.src = art; refs.bossArt._gfSrc = art; }
    setText('remaining', `${tr('bossHp')} ${run.bossCount + 1}`);
  } else {
    refs.boss.hidden = true;
  }

  const powerPct = Math.round(powerOf(run) * 100);
  const ratePct = Math.round(run.bonusRate * 100);
  const rate = (4.1 * run.bonusRate).toFixed(1);
  setText('weaponStats', tr('statPowerFull', { n: powerPct, r: ratePct, f: rate, range: Math.round(run.range) }));
  setText('gun', gearLabel(run.primary));
  setText('rounds', `×${run.rounds}`);
  const gunArt = `./assets/sprites/${run.primary}.webp`;
  if (refs.gunArt._gfSrc !== gunArt) { refs.gunArt.src = gunArt; refs.gunArt._gfSrc = gunArt; }
  if (run.primaryLevel > 1) { refs.gunLv.hidden = false; setText('gunLv', `Lv.${run.primaryLevel}`); } else refs.gunLv.hidden = true;
  const ammoEntries = Object.entries(run.gear.ammo || {}).filter(([, lvl]) => lvl > 0);
  if (ammoEntries.length) {
    ammoEntries.sort((a, b) => b[1] - a[1]);
    const [id, lvl] = ammoEntries[0];
    setText('bullets', tr('ammoWith', { name: gearLabel(id), n: lvl }));
  } else {
    setText('bullets', tr('ammoStandard'));
  }
  for (const slot of SLOT_ORDER.slice(1)) {
    const target = refs.belt[slot];
    const entries = Object.entries(run.gear[slot] || {}).filter(([, lvl]) => lvl > 0);
    if (!entries.length) {
      target.bar.hidden = true;
      continue;
    }
    entries.sort((a, b) => b[1] - a[1]);
    const [id, lvl] = entries[0];
    target.bar.hidden = false;
    const src = `./assets/sprites/${id}.webp`;
    if (target.img._gfSrc !== src) { target.img.src = src; target.img._gfSrc = src; }
    setText(target.title, gearLabel(id));
    if (lvl > 1) { target.rank.hidden = false; setText(target.rank, `Lv.${lvl}`); } else target.rank.hidden = true;
  }

  const support = Math.floor(run.support);
  const ready = run.support >= 100 && run.supportCooldown <= 0;
  setText('streak', `${support}%`);
  refs.skill.classList.toggle('ready', ready);
  if (ready) setText('fireText', tr('supportTap'));
  else if (run.support >= 100) setText('fireText', `${Math.ceil(run.supportCooldown)}s`);
  else setText('fireText', tr('support'));

  // Hint line.
  let hintText = '';
  let hintClock = '';
  let hintPick = 'aim';
  if (run.strike) {
    const lane = nearestLane(run.x);
    const dir = lane === run.strike.safeLane ? tr('dirHold') : run.strike.safeLane < lane ? tr('dirLeft') : tr('dirRight');
    hintText = tr(run.strike.heavy ? 'hintHeavy' : 'hintAir', { direction: dir });
    hintClock = `${Math.max(0, run.strike.time).toFixed(1)}s`;
    hintPick = 'warn';
  } else if (run.breach) {
    const side = run.breach.side === 'left' ? tr('sideLeft') : tr('sideRight');
    hintText = tr('hintBreach', { side });
    hintClock = `${Math.max(0, run.breach.timer).toFixed(1)}s`;
    hintPick = 'warn';
  } else if (run.enemyShots?.some((shot) => shot.time < 0.95)) {
    const urgent = run.enemyShots.reduce((best, shot) => (!best || shot.time < best.time ? shot : best), null);
    hintText = tr('hintShots');
    hintClock = `${Math.max(0, urgent.time).toFixed(1)}s`;
    hintPick = 'warn';
  } else if (run.overdrive > 0) {
    hintText = tr('hintOverdrive');
    hintPick = 'perfect';
  } else if (ready) {
    hintText = tr('hintSupportReady');
    hintPick = 'perfect';
  } else if (run.distance < 38) {
    hintText = tr('hintMove');
    hintPick = 'aim';
  }
  if (hintText) {
    refs.hint.hidden = false;
    refs.hint.dataset.pick = hintPick;
    setText('hintCopy', hintText);
    setText('hintClock', hintClock);
    refs.hintClock.hidden = !hintClock;
    refs.hintIcon.textContent = hintPick === 'warn' ? '!' : hintPick === 'perfect' ? '★' : '↔';
  } else {
    refs.hint.hidden = true;
  }
}

function nearestLane(x) {
  const lanes = STRIKE_LANES;
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < 3; i += 1) {
    const d = Math.abs(x - lanes[i]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------------------

function enterGameUI() {
  document.body.classList.add('in-game');
  refs.entry.hidden = true;
  refs.match.hidden = false;
  refs.pause.hidden = false;
  refs.map.hidden = true;
  refs.language.hidden = true;
  refs.settings.hidden = true;
  resetHudCache();
  syncHud();
  audio.setIntensity(true);
}

function exitGameUI() {
  document.body.classList.remove('in-game');
  refs.entry.hidden = false;
  refs.match.hidden = true;
  refs.pause.hidden = true;
  refs.map.hidden = false;
  refs.language.hidden = false;
  refs.settings.hidden = false;
  audio.setIntensity(false);
  if (game && !game.running) game.run = null;
  renderHome();
}

function startNewRun() {
  audio.unlock();
  audio.play('click');
  activeRun = null;
  clearActiveRun();
  modalStack = [];
  hideCurtain();
  game.startNewRun(state);
}

function saveAndHome() {
  if (!game?.run) return;
  const snapshot = game.exportSnapshot();
  activeRun = snapshot;
  saveActiveRun(snapshot);
  modalStack = [];
  hideCurtain();
  game.stop();
  showToast(tr('runSaved'), 'gold');
  renderHome();
}

function exitToHome() {
  modalStack = [];
  hideCurtain();
  if (game?.running) game.stop();
  else exitGameUI();
  renderHome();
}

function resumeSavedRun() {
  if (!activeRun) {
    showToast(tr('toastNoSave'), 'danger');
    return;
  }
  const snapshot = activeRun;
  activeRun = null;
  clearActiveRun();
  modalStack = [];
  hideCurtain();
  audio.unlock();
  game.resumeRun(snapshot);
  showToast(tr('toastResumed'), 'gold');
}

function handleRunEnd(summary) {
  if (!summary) return;
  const previousBest = state.best;
  const newRecord = summary.score > previousBest;
  state.best = Math.max(state.best, summary.score);
  state.bestDistance = Math.max(state.bestDistance, summary.distance);
  state.bestBosses = Math.max(state.bestBosses, summary.bosses);
  if (newRecord) state.bestBuild = (summary.build || []).join('+');
  state.credits += summary.credits;
  state.totalCredits += summary.credits;
  state.totalRuns += 1;
  state.totalKills += summary.kills;
  state.totalTime += summary.time;
  addHistory(state, {
    score: summary.score, distance: summary.distance, bosses: summary.bosses, kills: summary.kills,
    time: summary.time, credits: summary.credits, build: (summary.build || []).join('+'), date: Date.now(),
  });
  clearActiveRun();
  activeRun = null;
  saveState(state);
  summary.newRecord = newRecord;
  summary.previousBest = previousBest;
  lastSummary = summary;
  modalStack = [];
  currentModal = { type: 'result', summary };
  refs.curtain.hidden = false;
  renderModal();
  renderHome();
  audio.play(newRecord ? 'bossdown' : 'gate');
  if (summary.reason === 'defeat') audio.setIntensity(false);
}

function confirmEndRun() {
  if (!game?.running) return;
  modalStack = [];
  hideCurtain();
  game.finishRun('manual');
}

// ---------------------------------------------------------------------------
// Actions and events
// ---------------------------------------------------------------------------

function handleAction(action, btn) {
  switch (action) {
    case 'close-modal':
      closeCurrentModal();
      break;
    case 'buy-base': {
      const key = btn.dataset.key;
      const result = buyBaseUpgrade(state, key);
      if (result.ok) {
        saveState(state);
        audio.play('card');
        showToast(tr('bought', { name: localized(BASE_UPGRADES.find((item) => item.key === key)?.name || '', BASE_UPGRADES.find((item) => item.key === key)?.en || '') }), 'gold');
        renderHome();
        renderModal();
      } else {
        audio.play('bad');
        showToast(tr('notEnough'), 'danger');
      }
      break;
    }
    case 'open-codex':
      openModal('codex');
      break;
    case 'continue-run':
      resumeSavedRun();
      break;
    case 'discard-run':
      activeRun = null;
      clearActiveRun();
      saveState(state);
      showToast(tr('discardRun'), 'danger');
      renderHome();
      renderModal();
      break;
    case 'save-profile': {
      const input = refs.body.querySelector('#nicknameInput');
      const err = refs.body.querySelector('#profileError');
      const value = (input?.value || '').trim();
      if (!nicknameValid(value)) {
        if (err) err.textContent = tr('nicknameInvalid');
        audio.play('bad');
        break;
      }
      state.nickname = value;
      saveState(state);
      audio.play('card');
      showToast(tr('nicknameSaved'), 'gold');
      renderHome();
      closeCurrentModal();
      break;
    }
    case 'board-tab':
      boardTab = btn.dataset.tab === 'week' ? 'week' : 'all';
      audio.play('click');
      renderModal();
      break;
    case 'refresh-board':
      boardTab = 'all';
      audio.play('click');
      renderModal();
      break;
    case 'open-profile':
      openModal('profile');
      break;
    case 'set-quality':
      state.settings.quality = btn.dataset.value;
      saveState(state);
      game.resize();
      audio.play('click');
      showToast(tr('toastQuality', { q: tr(state.settings.quality) }), 'cyan');
      renderModal();
      break;
    case 'toggle-setting': {
      const key = btn.dataset.key;
      state.settings[key] = !state.settings[key];
      saveState(state);
      audio.unlock();
      audio.applySettings();
      updateSoundButton();
      audio.play('click');
      if (key === 'sfx') showToast(tr(state.settings.sfx ? 'toastSfxOn' : 'toastSfxOff'), state.settings.sfx ? 'cyan' : 'danger');
      if (key === 'music') showToast(tr(state.settings.music ? 'toastMusicOn' : 'toastMusicOff'), state.settings.music ? 'cyan' : 'danger');
      renderModal();
      break;
    }
    case 'test-combat':
      audio.unlock();
      audio.play('shoot');
      audio.play('kill');
      audio.play('support');
      break;
    case 'test-music':
      audio.unlock();
      audio.testMusic();
      break;
    case 'open-guide':
      openModal('guide');
      break;
    case 'pause-resume':
      closeCurrentModal();
      break;
    case 'pause-save-home':
      saveAndHome();
      break;
    case 'pause-growth':
      openModal('growth');
      break;
    case 'pause-settings':
      openModal('settings');
      break;
    case 'pause-end':
      openModal('confirmEnd');
      break;
    case 'confirm-end':
      confirmEndRun();
      break;
    case 'pick-card': {
      const index = Number(btn.dataset.index);
      if (Number.isFinite(index)) game.selectCard(index);
      break;
    }
    case 'reroll-cards':
      if (game.rerollCards()) {
        // Hook onCards re-renders the draft, this is just a fallback.
        if (currentModal?.type === 'cards') {
          currentModal.cards = game.cards;
          currentModal.credits = game.run?.credits ?? currentModal.credits;
          renderModal();
        }
      }
      break;
    case 'result-home':
      exitToHome();
      break;
    case 'result-retry':
      modalStack = [];
      hideCurtain();
      startNewRun();
      break;
    case 'result-board':
      boardTab = 'all';
      openModal('board');
      break;
    case 'share-result':
      shareResult();
      break;
    default:
      break;
  }
}

async function shareResult() {
  if (!lastSummary) return;
  const text = `我在《末日机甲》打出 ${formatNumber(lastSummary.score)} 分，行进 ${Math.round(lastSummary.distance)} m，击破 ${lastSummary.bosses} 名首领！ ${location.href}`;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      copied = document.execCommand('copy');
      ta.remove();
    } catch {
      copied = false;
    }
  }
  showToast(tr(copied ? 'toastShareCopied' : 'toastShareFailed'), copied ? 'gold' : 'danger');
}

function bindStaticEvents() {
  refs.play.addEventListener('click', startNewRun);
  refs.growth.addEventListener('click', () => { audio.unlock(); audio.play('click'); openModal('base'); });
  refs.archives.addEventListener('click', () => { audio.unlock(); audio.play('click'); openModal('history'); });
  refs.commander.addEventListener('click', () => { audio.unlock(); audio.play('click'); openModal('profile'); });
  refs.leaderboard.addEventListener('click', () => { audio.unlock(); audio.play('click'); boardTab = 'all'; openModal('board'); });
  refs.map.addEventListener('click', () => { audio.unlock(); audio.play('click'); openModal('guide'); });
  refs.settings.addEventListener('click', () => { audio.unlock(); audio.play('click'); openModal('settings'); });
  refs.sound.addEventListener('click', () => {
    audio.unlock();
    state.settings.muted = !state.settings.muted;
    saveState(state);
    audio.applySettings();
    updateSoundButton();
    showToast(tr(state.settings.muted ? 'toastSoundOff' : 'toastSoundOn'), state.settings.muted ? 'danger' : 'cyan');
  });
  refs.pause.addEventListener('click', openPauseModal);
  refs.languagePick.addEventListener('change', () => {
    state.settings.lang = refs.languagePick.value;
    saveState(state);
    audio.unlock();
    audio.play('click');
    applyLanguage();
  });
  refs.close.addEventListener('click', closeCurrentModal);
  refs.curtain.addEventListener('pointerdown', (event) => {
    if (event.target === refs.curtain) {
      if (currentModal?.type === 'cards' || currentModal?.type === 'result') return;
      closeCurrentModal();
    }
  });
  refs.popup.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    handleAction(btn.dataset.action, btn);
  });
  refs.popup.addEventListener('input', (event) => {
    const target = event.target;
    if (target.matches('input[type="range"][data-setting]')) {
      const key = target.dataset.setting;
      const value = Number(target.value);
      state.settings[key] = value / 100;
      const out = refs.body.querySelector(`#out-${key}`);
      if (out) out.textContent = `${value}%`;
      audio.applySettings();
    }
  });
  refs.popup.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('select[data-setting="lang"]')) {
      state.settings.lang = target.value;
      saveState(state);
      applyLanguage();
      renderModal();
      return;
    }
    if (target.matches('input[data-setting]')) {
      saveState(state);
    }
  });
  refs.body.addEventListener('keydown', (event) => {
    if (event.target?.id === 'nicknameInput' && event.key === 'Enter') {
      event.preventDefault();
      handleAction('save-profile', refs.body.querySelector('[data-action="save-profile"]'));
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const code = event.code;
    if (currentModal?.type === 'cards') {
      if (code === 'Digit1' || code === 'Numpad1') { event.preventDefault(); game.selectCard(0); }
      else if (code === 'Digit2' || code === 'Numpad2') { event.preventDefault(); game.selectCard(1); }
      else if (code === 'Digit3' || code === 'Numpad3') { event.preventDefault(); game.selectCard(2); }
      else if (code === 'KeyR') { event.preventDefault(); game.rerollCards(); }
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (currentModal) {
        event.preventDefault();
        closeCurrentModal();
      } else if (game?.running && !game.finished && !game.awaitingCards) {
        event.preventDefault();
        openPauseModal();
      }
    }
  });

  window.addEventListener('pointerdown', () => {
    if (!audio.ctx) {
      audio.unlock();
      audio.applySettings();
    }
  }, { passive: true });
  window.addEventListener('keydown', () => {
    if (!audio.ctx) {
      audio.unlock();
      audio.applySettings();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game?.running && !game.paused && !game.awaitingCards && !game.finished && !currentModal) {
      openPauseModal();
    }
  });
}

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

async function init() {
  cacheRefs();
  buildCinders();
  refs.languagePick.innerHTML = LANGUAGE_OPTIONS.map((item) => `<option value="${item.id}">${esc(item.label)}</option>`).join('');
  bank = new SpriteBank('./assets/sprites/', '?v=6');
  audio = new AudioEngine(() => state.settings);
  const hooks = {
    getSettings: () => state.settings,
    getLang: () => lang(),
    getMeta: () => state,
    onToast: showToast,
    onSound: (name) => audio.play(name),
    onPauseRequest: openPauseModal,
    onCards: (cards, credits) => openModal('cards', { cards, credits }, false),
    onCardsClosed: () => {
      hideCurtain();
      if (game && !game.finished) game.setPaused(false);
    },
    onGear: (id) => {
      if (GEAR_BY_ID[id] && !state.codex[id]) {
        state.codex[id] = true;
        saveState(state);
      }
    },
    onEnd: handleRunEnd,
    onRunStart: () => enterGameUI(),
    onRunResume: () => enterGameUI(),
    onRunStop: () => exitGameUI(),
  };
  game = new GatefrontGame(refs.scene, hooks, bank);
  bindStaticEvents();

  try {
    const response = await fetch('./assets/board-seed.json', { cache: 'no-store' });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.rows) && data.rows.length) boardSeed = data;
    }
  } catch {
    boardSeed = FALLBACK_BOARD;
  }

  applyLanguage();
  updateSoundButton();
  renderHome();

  // Load art with a short timeout so a missing optional sprite never blocks the game.
  await Promise.race([
    bank.loadAll(SPRITE_NAMES),
    new Promise((resolve) => window.setTimeout(resolve, 2800)),
  ]);

  window.setInterval(() => {
    if (document.body.classList.contains('in-game') && game?.run) syncHud();
  }, 70);

  const api = {
    build: '2026-12-22.6',
    game, hooks, get state() { return state; }, get activeRun() { return activeRun; }, get boardSeed() { return boardSeed; },
    startNewRun, openModal, closeModal: closeCurrentModal, renderHome, syncHud,
    debug: {
      grantCredits(n = 500) { state.credits += n; state.totalCredits += n; saveState(state); renderHome(); if (currentModal) renderModal(); },
      setBest(n = 100000) { state.best = n; state.bestDistance = Math.round(n / 100); state.bestBosses = Math.max(1, Math.round(n / 1000000)); saveState(state); renderHome(); },
    },
  };
  window.__gatefront = api;

  window.setTimeout(() => {
    refs.boot.classList.add('done');
    window.setTimeout(() => { refs.boot.hidden = true; }, 420);
  }, 280);
}

init().catch((error) => {
  console.error(error);
  const box = $('fatal');
  if (box) {
    box.hidden = false;
    box.textContent = '启动失败：' + (error?.message || error);
  }
});
