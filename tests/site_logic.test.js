const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const scriptPath = path.join(__dirname, '..', 'website', 'script.js');
const translationsPath = path.join(__dirname, '..', 'website', 'translations.js');
const scriptText = fs.readFileSync(scriptPath, 'utf8');
const translationsText = fs.readFileSync(translationsPath, 'utf8');

const elements = {
  inverseBattle: { checked: false },
  flipStatChallenge: { checked: false },
  typeMode: { value: 'mono' },
  typeB: { disabled: false, style: {} },
  typeHelp: { textContent: '' }
};

const documentStub = {
  addEventListener() {},
  getElementById(id) {
    return elements[id] || null;
  }
};

const context = vm.createContext({
  console,
  document: documentStub
});

vm.runInContext(
  translationsText + '\n' + scriptText +
    `\nglobalThis.__testExports = {\n` +
    `  avgRound, computeFusedTyping, calculateTypeEffectiveness, pokemonPassesFilters,\n` +
    `  idToGen, updateTypeFilterUI, getAbilityEffectInfo, extractDominantPalette,\n` +
    `  recolorFusionPixels, FILTER_STATE, invertValue, UI_TRANSLATIONS\n` +
    `};\n`,
  context
);

const api = context.__testExports;
let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

function resetFilters() {
  Object.assign(api.FILTER_STATE, {
    enabled: true,
    scope: 'both',
    sortKey: 'ID',
    sortAsc: true,
    genFilter: 0,
    typeFilter: { mode: 'a_or_b', typeA: '', typeB: '' },
    damageFilters: []
  });
  for (const key of Object.keys(api.FILTER_STATE.rules)) {
    api.FILTER_STATE.rules[key] = { on: false, op: '>=', value: 0 };
  }
  elements.flipStatChallenge.checked = false;
  elements.inverseBattle.checked = false;
}

check('all translation dictionaries share the same keys', () => {
  const baseKeys = Object.keys(api.UI_TRANSLATIONS.en).sort();
  for (const language of ['fr', 'de', 'es']) {
    assert.deepStrictEqual(Object.keys(api.UI_TRANSLATIONS[language]).sort(), baseKeys);
  }
  for (const language of ['en', 'fr', 'de', 'es']) {
    for (const [key, value] of Object.entries(api.UI_TRANSLATIONS[language])) {
      assert.strictEqual(typeof value, 'string', `${language}.${key} must be a string`);
      assert.ok(value.length > 0, `${language}.${key} must not be empty`);
    }
  }
});

check('stat averaging rounds up', () => {
  assert.strictEqual(api.avgRound(45, 60), 53);
  assert.strictEqual(api.avgRound(1, 1), 1);
  assert.strictEqual(api.avgRound(100, 101), 101);
});

check('fusion typing matches game inheritance rules', () => {
  assert.strictEqual(JSON.stringify(api.computeFusedTyping('Water', 'Flying', 'Water', '')), JSON.stringify({ fusedType1: 'Water', fusedType2: 'Flying' }));
  assert.strictEqual(JSON.stringify(api.computeFusedTyping('Fire', 'Flying', 'Dark', 'Fire')), JSON.stringify({ fusedType1: 'Fire', fusedType2: 'Dark' }));
  assert.strictEqual(JSON.stringify(api.computeFusedTyping('Normal', '', 'Ghost', 'Dark')), JSON.stringify({ fusedType1: 'Normal', fusedType2: 'Dark' }));
});

check('initial filter state matches visible filter controls', () => {
  assert.strictEqual(api.FILTER_STATE.typeFilter.mode, 'mono');
  assert.strictEqual(api.FILTER_STATE.typeFilter.typeA, '');
  assert.strictEqual(api.FILTER_STATE.scope, 'both');
  assert.strictEqual(api.FILTER_STATE.sortKey, 'ID');
});

check('generation lookup uses boundaries and overrides', () => {
  assert.strictEqual(api.idToGen(1), 1);
  assert.strictEqual(api.idToGen(151), 1);
  assert.strictEqual(api.idToGen(152), 2);
  assert.strictEqual(api.idToGen(2670), 6);
  assert.strictEqual(api.idToGen(9999), 9);
});

check('type chart handles dual types and Tera', () => {
  elements.inverseBattle.checked = false;
  const dual = api.calculateTypeEffectiveness('Grass', 'Steel');
  assert.strictEqual(dual.Fire, 4);
  const teraWater = api.calculateTypeEffectiveness('Grass', 'Steel', null, null, 'Water');
  assert.strictEqual(teraWater.Fire, 0.5);
  const teraStellar = api.calculateTypeEffectiveness('Grass', 'Steel', null, null, 'Stellar');
  assert.strictEqual(teraStellar.Fire, 4);
});

check('inverse battle reverses single type matchups including immunities', () => {
  elements.inverseBattle.checked = true;
  const normal = api.calculateTypeEffectiveness('Normal', '');
  assert.strictEqual(normal.Ghost, 2);
  assert.strictEqual(normal.Fighting, 0.5);
  elements.inverseBattle.checked = false;
});

check('modeled abilities match upstream values', () => {
  elements.inverseBattle.checked = false;
  const wg = api.calculateTypeEffectiveness('Grass', '', 'Wonder Guard');
  assert.strictEqual(wg.Fire, 2);
  assert.strictEqual(wg.Water, 0);
  const filter = api.calculateTypeEffectiveness('Water', '', 'Filter');
  assert.strictEqual(filter.Electric, 1.5);
  const fluffy = api.calculateTypeEffectiveness('Grass', '', 'Fluffy');
  assert.strictEqual(fluffy.Fire, 4);
  const purifyingSalt = api.calculateTypeEffectiveness('Psychic', '', 'Purifying Salt');
  assert.strictEqual(purifyingSalt.Ghost, 1);
});

check('conditional and unmodeled ability notes are reported without changing type chart', () => {
  elements.inverseBattle.checked = false;
  for (const ability of ['Multiscale', 'Shadow Shield', 'Tera Shell', 'Magic Guard', 'Punk Rock']) {
    const eff = api.calculateTypeEffectiveness('Grass', '', ability);
    assert.strictEqual(eff.Fire, 2);
    const info = api.getAbilityEffectInfo(ability);
    assert.ok(info.parts.some(part => part.includes('not shown in type table')));
  }
  const unknown = api.getAbilityEffectInfo('Overgrow');
  assert.ok(unknown.parts.includes('not modeled in damage table'));
});

check('in-scope note-only abilities are reported without changing type chart', () => {
  elements.inverseBattle.checked = false;
  for (const [ability, expected] of [
    ['Aura Guard', 'contact moves'],
    ['Delta Stream', 'Strong Winds'],
    ['Desolate Land', 'harsh sunlight'],
    ['Primordial Sea', 'heavy rain']
  ]) {
    const eff = api.calculateTypeEffectiveness('Grass', '', ability);
    assert.strictEqual(eff.Fire, 2);
    const info = api.getAbilityEffectInfo(ability);
    assert.ok(info.parts.some(part => part.includes(expected)), `${ability} note missing`);
  }
});

check('fusion palette extraction and recoloring work', () => {
  const pixels = new Uint8ClampedArray([
    255, 0, 0, 255,
    250, 0, 0, 255,
    0, 0, 255, 255,
    0, 255, 0, 255,
    10, 10, 10, 0
  ]);
  const palette = api.extractDominantPalette(pixels);
  assert.ok(palette.length > 0 && palette.length <= 4);
  assert.ok(palette.some(color => color[0] > 200 && color[2] < 30));

  const recolored = api.recolorFusionPixels(
    new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 0, 0]),
    [[255, 0, 0]],
    [[0, 0, 255]]
  );
  assert.deepStrictEqual(Array.from(recolored), [0, 0, 255, 255, 0, 0, 0, 0]);
});

check('dual type filter matches dual types and exact pairs', () => {
  resetFilters();
  api.FILTER_STATE.typeFilter = { mode: 'dual', typeA: 'Fire', typeB: '' };
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Fire', type2: 'Flying', id: 6 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Fire', type2: '', id: 4 }), false);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Water', type2: 'Flying', id: 130 }), false);

  api.FILTER_STATE.typeFilter = { mode: 'dual', typeA: 'Fire', typeB: 'Flying' };
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Fire', type2: 'Flying', id: 6 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Flying', type2: 'Fire', id: 6 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Fire', type2: 'Water', id: 6 }), false);
});

check('a_or_b filter matches either type and supports Type B alone', () => {
  resetFilters();
  api.FILTER_STATE.typeFilter = { mode: 'a_or_b', typeA: 'Fire', typeB: 'Water' };
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Fire', type2: 'Fighting', id: 6 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Water', type2: 'Ghost', id: 6 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Grass', type2: 'Psychic', id: 6 }), false);

  api.FILTER_STATE.typeFilter = { mode: 'a_or_b', typeA: '', typeB: 'Water' };
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Water', type2: '', id: 7 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Grass', type2: 'Psychic', id: 7 }), false);
});

check('mono type filter only matches monotype', () => {
  resetFilters();
  api.FILTER_STATE.typeFilter = { mode: 'mono', typeA: 'Normal', typeB: '' };
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Normal', type2: '', id: 16 }), true);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Normal', type2: 'Flying', id: 16 }), false);
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Ghost', type2: '', id: 92 }), false);
});

check('damage filter applies inverse battle once', () => {
  resetFilters();
  api.FILTER_STATE.damageFilters = [{ on: true, typeName: 'Fire', op: '=', value: 2 }];
  elements.inverseBattle.checked = true;
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Water', type2: '', id: 7 }), true);
  elements.inverseBattle.checked = false;
  api.FILTER_STATE.damageFilters = [{ on: true, typeName: 'Fire', op: '=', value: 0.5 }];
  assert.strictEqual(api.pokemonPassesFilters({ type1: 'Water', type2: '', id: 7 }), true);
});

check('type filter help text matches filter behavior', () => {
  elements.typeMode.value = 'dual';
  api.updateTypeFilterUI();
  assert.ok(elements.typeHelp.textContent.includes('dual-type'));
  elements.typeMode.value = 'a_or_b';
  api.updateTypeFilterUI();
  assert.ok(elements.typeHelp.textContent.toLowerCase().includes('either'));
  elements.typeMode.value = 'mono';
  api.updateTypeFilterUI();
  assert.strictEqual(elements.typeB.disabled, true);
});

console.log(`All ${passed} tests passed.`);
