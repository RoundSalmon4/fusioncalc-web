const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dataPath = path.join(root, 'website', 'pokemon_data.js');
const scriptPath = path.join(root, 'website', 'script.js');
const imagesDir = path.join(root, 'website', 'images');

const VALID_TYPES = new Set([
  'Normal', 'Fire', 'Water', 'Grass', 'Electric', 'Ice', 'Fighting', 'Poison',
  'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark',
  'Steel', 'Fairy'
]);

const dataText = fs.readFileSync(dataPath, 'utf8');
const data = JSON.parse(dataText.slice(dataText.indexOf('{'), dataText.lastIndexOf('}') + 1));
const scriptText = fs.readFileSync(scriptPath, 'utf8');
const overrideBlock = scriptText.match(/const GEN_OVERRIDES = \{([\s\S]*?)\};/);
assert.ok(overrideBlock, 'GEN_OVERRIDES not found in script.js');
const overrides = new Map();
for (const match of overrideBlock[1].matchAll(/(\d+)\s*:\s*(\d+)/g)) {
  overrides.set(Number(match[1]), Number(match[2]));
}

const names = Object.keys(data);
const errors = [];
const ids = new Set();

assert.ok(names.length > 0, 'pokemon_data.js has no entries');

for (const [name, entry] of Object.entries(data)) {
  const label = `${name}`;
  for (const field of ['id', 'hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed', 'bst', 'type1', 'type2', 'abilities', 'passive', 'hidden', 'evolution', 'img', 'canEvolve']) {
    if (!(field in entry)) errors.push(`${label}: missing field ${field}`);
  }
  if (!Number.isInteger(entry.id) || entry.id <= 0) errors.push(`${label}: invalid id ${entry.id}`);
  ids.add(entry.id);
  if (!VALID_TYPES.has(entry.type1)) errors.push(`${label}: invalid type1 ${entry.type1}`);
  if (entry.type2 && !VALID_TYPES.has(entry.type2)) errors.push(`${label}: invalid type2 ${entry.type2}`);
  if (entry.type2 && entry.type2 === entry.type1) errors.push(`${label}: duplicate type2 ${entry.type2}`);

  let statSum = 0;
  for (const stat of ['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed']) {
    if (!Number.isFinite(entry[stat]) || entry[stat] <= 0) {
      errors.push(`${label}: invalid ${stat} ${entry[stat]}`);
    } else {
      statSum += entry[stat];
    }
  }
  if (!Number.isFinite(entry.bst) || entry.bst <= 0) errors.push(`${label}: invalid bst ${entry.bst}`);
  if (statSum !== entry.bst) errors.push(`${label}: bst ${entry.bst} does not equal stat sum ${statSum}`);
  if (typeof entry.abilities !== 'string' || !entry.abilities.trim()) errors.push(`${label}: missing abilities`);
  if (typeof entry.passive !== 'string' || !entry.passive.trim()) errors.push(`${label}: missing passive`);
  if (typeof entry.hidden !== 'string') errors.push(`${label}: invalid hidden ability field`);
  if (typeof entry.evolution !== 'string') errors.push(`${label}: invalid evolution field`);
  if (typeof entry.canEvolve !== 'boolean') errors.push(`${label}: canEvolve must be boolean`);

  if (typeof entry.img !== 'string' || !/^[A-Za-z0-9_-]+$/.test(entry.img)) {
    errors.push(`${label}: invalid img ${entry.img}`);
  } else if (!fs.existsSync(path.join(imagesDir, `${entry.img}_0.png`))) {
    errors.push(`${label}: missing sprite website/images/${entry.img}_0.png`);
  }

  if (entry.id > 1025 && !overrides.has(entry.id)) {
    errors.push(`${label}: id ${entry.id} has no GEN_OVERRIDES entry`);
  }
}

for (const [id, generation] of overrides) {
  if (!ids.has(id)) errors.push(`GEN_OVERRIDES id ${id} not present in pokemon_data.js`);
  if (!Number.isInteger(generation) || generation < 1 || generation > 9) {
    errors.push(`GEN_OVERRIDES id ${id} has invalid generation ${generation}`);
  }
}

if (data.Bulbasaur && data.Bulbasaur.canEvolve !== true) errors.push('Bulbasaur should have canEvolve true');
if (data.Venusaur && data.Venusaur.canEvolve !== false) errors.push('Venusaur should have canEvolve false');

if (errors.length) {
  console.error('Data integrity failures:');
  for (const error of errors.slice(0, 30)) console.error(`- ${error}`);
  if (errors.length > 30) console.error(`... and ${errors.length - 30} more`);
  process.exit(1);
}

console.log(`PASS: data integrity (${names.length} entries, ${ids.size} ids, ${overrides.size} generation overrides)`);
