// Zero-dependency integrity check for 末日机甲 (DOOM MECH).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GEAR_LIST, GEAR_BY_SLOT, BIOMES, ENEMY_TYPES, BOSSES, BASE_UPGRADES, STAT_CARDS,
  SLOT_ORDER, LANGUAGE_OPTIONS, gearName, gearNote,
} from '../js/data.js';
import { t } from '../js/i18n.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const errors = [];
const ok = (condition, message) => {
  if (!condition) errors.push(message);
};

const required = [
  'index.html', 'server.mjs', 'package.json', 'css/style.css',
  'js/app.js', 'js/game.js', 'js/data.js', 'js/i18n.js', 'js/storage.js', 'js/audio.js',
  'assets/cover.webp', 'assets/author.png', 'assets/favicon.svg', 'assets/board-seed.json',
];
for (const rel of required) {
  ok(existsSync(join(ROOT, rel)), `missing required file: ${rel}`);
  if (existsSync(join(ROOT, rel))) ok(statSync(join(ROOT, rel)).size > 0, `empty file: ${rel}`);
}

// Syntax-check every local module with the current Node runtime.
for (const rel of ['server.mjs', 'js/app.js', 'js/game.js', 'js/data.js', 'js/i18n.js', 'js/storage.js', 'js/audio.js', 'scripts/check.mjs']) {
  try {
    execFileSync(process.execPath, ['--check', join(ROOT, rel)], { stdio: 'pipe' });
  } catch (error) {
    errors.push(`syntax error in ${rel}: ${String(error.stderr || error.message).split('\n')[0]}`);
  }
}

// Content counts and invariants.
const counts = {
  slots: SLOT_ORDER.length,
  gear: GEAR_LIST.length,
  biomes: BIOMES.length,
  enemies: Object.keys(ENEMY_TYPES).length,
  bosses: BOSSES.length,
  baseUpgrades: BASE_UPGRADES.length,
  statCards: STAT_CARDS.length,
  languages: LANGUAGE_OPTIONS.length,
};
ok(counts.slots === 6, `expected 6 gear slots, got ${counts.slots}`);
ok(counts.gear === 36, `expected 36 gear items, got ${counts.gear}`);
ok(counts.biomes === 10, `expected 10 zones, got ${counts.biomes}`);
ok(counts.enemies === 7, `expected 7 enemy types, got ${counts.enemies}`);
ok(counts.bosses === 5, `expected 5 boss models, got ${counts.bosses}`);
ok(counts.baseUpgrades === 5, `expected 5 base upgrades, got ${counts.baseUpgrades}`);
ok(counts.statCards === 8, `expected 8 stat cards, got ${counts.statCards}`);
ok(counts.languages === 4, `expected 4 languages, got ${counts.languages}`);

for (const slot of SLOT_ORDER) {
  ok(Array.isArray(GEAR_BY_SLOT[slot]) && GEAR_BY_SLOT[slot].length > 0, `gear slot ${slot} is empty`);
}
for (const item of GEAR_LIST) {
  ok(gearName(item.id, 'zh-CN') !== item.id, `gear ${item.id} has no Chinese name`);
  ok(gearName(item.id, 'en') !== item.id, `gear ${item.id} has no English name`);
  ok(Boolean(gearNote(item.id, 'zh-CN')), `gear ${item.id} has no note`);
  const sprite = join(ROOT, 'assets', 'sprites', `${item.id}.webp`);
  ok(existsSync(sprite) && statSync(sprite).size > 200, `missing sprite for gear: ${item.id}`);
  ok(item.unlock >= 0 && item.unlock <= 12, `gear ${item.id} has suspicious unlock value`);
}

const spriteDir = join(ROOT, 'assets', 'sprites');
const spriteFiles = existsSync(spriteDir) ? readdirSync(spriteDir).filter((name) => name.endsWith('.webp')) : [];
ok(spriteFiles.length >= 90, `expected at least 90 sprite assets, got ${spriteFiles.length}`);
for (const name of ['pilot0', 'boss0', 'boss1', 'boss2', 'boss3', 'boss4', 'npc-grunt', 'npc-skitter', 'npc-guard', 'npc-tank', 'npc-elite', 'npc-drone', 'npc-jet']) {
  ok(spriteFiles.includes(`${name}.webp`), `missing core sprite: ${name}.webp`);
}
for (let a = 0; a < 6; a += 1) {
  for (let b = 0; b < 3; b += 1) ok(spriteFiles.includes(`unit${a}-${b}.webp`), `missing squad sprite unit${a}-${b}.webp`);
}

// Board seed and localisation checks.
try {
  const board = JSON.parse(readFileSync(join(ROOT, 'assets', 'board-seed.json'), 'utf8'));
  ok(Array.isArray(board.rows) && board.rows.length >= 50, 'board seed needs at least 50 all-time rows');
  ok(Array.isArray(board.other?.rows) && board.other.rows.length >= 50, 'board seed needs at least 50 weekly rows');
  ok(board.rows.every((row) => typeof row.nickname === 'string' && Number.isFinite(row.best)), 'board rows must contain nickname and best score');
} catch (error) {
  errors.push(`board-seed.json is invalid: ${error.message}`);
}

const appSource = readFileSync(join(ROOT, 'js/app.js'), 'utf8');
const gameSource = readFileSync(join(ROOT, 'js/game.js'), 'utf8');
const htmlSource = readFileSync(join(ROOT, 'index.html'), 'utf8');
const cssSource = readFileSync(join(ROOT, 'css/style.css'), 'utf8');
const keys = new Set();
for (const source of [appSource, gameSource]) {
  for (const match of source.matchAll(/\btr\('([^']+)'/g)) keys.add(match[1]);
  for (const match of source.matchAll(/\bt\([^,]+,\s*'([^']+)'/g)) keys.add(match[1]);
}
for (const match of htmlSource.matchAll(/data-i18n="([^"]+)"/g)) keys.add(match[1]);
for (const language of ['zh-CN', 'en']) {
  for (const key of keys) ok(t(language, key) !== key, `missing ${language} translation for key: ${key}`);
}
ok(appSource.includes('loadState') && appSource.includes('saveState'), 'app should use local persistence');
ok(cssSource.includes('@media'), 'stylesheet should include responsive rules');
ok(!/<script[^>]+src=["']https?:/i.test(htmlSource), 'index.html must not load remote scripts');
ok(!/<link[^>]+href=["']https?:/i.test(htmlSource), 'index.html must not load remote styles or fonts');
ok(!/url\(["']?https?:/i.test(cssSource), 'stylesheet must not load remote assets');
ok(!/https?:\/\/(?!x\.com\/xiangning0)/.test(htmlSource), 'index.html should not reference external pages other than the author credit');
ok(htmlSource.includes('id="play"') && htmlSource.includes('id="growth"') && htmlSource.includes('id="leaderboard"'), 'home controls missing');
ok(htmlSource.includes('id="match"') && htmlSource.includes('id="curtain"') && htmlSource.includes('id="skill"'), 'HUD/modal roots missing');
ok(gameSource.includes('_spawnGateGroup') && gameSource.includes('_killBoss') && gameSource.includes('_openChest'), 'core game loop symbols missing');
ok(gameSource.includes('CARD_REROLL_COST') && gameSource.includes('supportCooldown'), 'growth/support logic missing');

if (errors.length) {
  console.error(`末日机甲 check failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

  console.log('末日机甲 check passed');
console.log(JSON.stringify(counts));
console.log(`sprites: ${spriteFiles.length} webp files, ${keys.size} localised keys checked`);
