const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..', '..');
const upstreamDir = path.resolve(process.env.POKEROGUE_DIR || path.join(root, 'pokerogue-main'));
const warnFile = process.env.AUDIT_WARN_FILE;
const warnings = [];

const TYPE_NAMES = [
  'Normal', 'Fire', 'Water', 'Grass', 'Electric', 'Ice', 'Fighting', 'Poison',
  'Ground', 'Flying', 'Psychic', 'Bug', 'Rock', 'Ghost', 'Dragon', 'Dark',
  'Steel', 'Fairy'
];
const TYPE_BY_UPPER = Object.fromEntries(TYPE_NAMES.map(type => [type.toUpperCase(), type]));

function loadFusionModel() {
  const scriptPath = path.join(root, 'website', 'script.js');
  const context = vm.createContext({
    console,
    document: {
      addEventListener() {},
      getElementById() { return null; },
      querySelector() { return null; },
      querySelectorAll() { return []; }
    }
  });
  const source = fs.readFileSync(scriptPath, 'utf8') +
    '\nglobalThis.__fusionModel = { TYPE_EFFECTIVENESS, ABILITY_EFFECTS };\n';
  vm.runInContext(source, context);
  return context.__fusionModel;
}

function extractFunction(text, name) {
  const start = text.indexOf(`function ${name}(`);
  if (start < 0) return '';
  const braceStart = text.indexOf('{', start);
  if (braceStart < 0) return '';
  let depth = 0;
  for (let i = braceStart; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return '';
}

function parseUpstreamTypeChart(typeText) {
  const fnText = extractFunction(typeText, 'getTypeChartMultiplier');
  const chart = {};
  for (const defender of TYPE_NAMES) chart[defender] = {};
  for (const defender of TYPE_NAMES) {
    for (const attacker of TYPE_NAMES) chart[defender][attacker] = 1;
  }
  if (!fnText) return { chart, found: false };

  const blockRe = /case PokemonType\.([A-Z]+):\s*\n\s*switch \(attackType\) \{([\s\S]*?)\n\s*\}/g;
  let match;
  while ((match = blockRe.exec(fnText)) !== null) {
    const defender = TYPE_BY_UPPER[match[1]];
    if (!defender) continue;
    let pending = [];
    for (const rawLine of match[2].split('\n')) {
      const line = rawLine.trim();
      const caseMatch = line.match(/^case PokemonType\.([A-Z]+):$/);
      if (caseMatch) {
        const attacker = TYPE_BY_UPPER[caseMatch[1]];
        if (attacker) pending.push(attacker);
        continue;
      }
      const returnMatch = line.match(/^return (0|0\.5|1|2);$/);
      if (returnMatch) {
        for (const attacker of pending) chart[defender][attacker] = Number(returnMatch[1]);
        pending = [];
      } else if (line === 'default:' || line === 'break;') {
        pending = [];
      }
    }
  }
  return { chart, found: true };
}

function checkTypeChart(model) {
  const typeText = fs.readFileSync(path.join(upstreamDir, 'src/data/type.ts'), 'utf8');
  const { chart, found } = parseUpstreamTypeChart(typeText);
  if (!found) {
    warnings.push('Upstream getTypeChartMultiplier function was not found in src/data/type.ts');
    return;
  }
  const fusionChart = model.TYPE_EFFECTIVENESS || {};
  let mismatchCount = 0;
  for (const defender of TYPE_NAMES) {
    const def = fusionChart[defender];
    if (!def) {
      warnings.push(`Fusion type chart is missing defender type ${defender}`);
      continue;
    }
    for (const attacker of TYPE_NAMES) {
      let expected = 1;
      if (def.immunities.includes(attacker)) expected = 0;
      else if (def.weaknesses.includes(attacker)) expected = 2;
      else if (def.resistances.includes(attacker)) expected = 0.5;
      const upstream = chart[defender][attacker];
      if (expected !== upstream) {
        mismatchCount += 1;
        if (mismatchCount <= 20) {
          warnings.push(`Type chart drift: ${attacker} vs ${defender} is ${expected} in the site and ${upstream} upstream`);
        }
      }
    }
  }
  if (mismatchCount > 20) {
    warnings.push(`Type chart drift: ${mismatchCount - 20} additional mismatches were not listed`);
  }
}

const ABILITY_CHECKS = [
  ['LEVITATE', [/\.attr\(UngroundedAbAttr\)/]],
  ['EELEVATE', [/\.attr\(UngroundedAbAttr\)/]],
  ['EARTH_EATER', [/TypeImmunityHealAbAttr,\s*PokemonType\.GROUND/]],
  ['WATER_ABSORB', [/TypeImmunityHealAbAttr,\s*PokemonType\.WATER/]],
  ['DRY_SKIN', [
    /TypeImmunityHealAbAttr,\s*PokemonType\.WATER/,
    /ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.FIRE,\s*1\.25/
  ]],
  ['STORM_DRAIN', [
    /RedirectTypeMoveAbAttr,\s*PokemonType\.WATER/,
    /TypeImmunityStatStageChangeAbAttr,\s*PokemonType\.WATER/
  ]],
  ['FLASH_FIRE', [/TypeImmunityAddBattlerTagAbAttr,\s*PokemonType\.FIRE/]],
  ['WELL_BAKED_BODY', [/TypeImmunityStatStageChangeAbAttr,\s*PokemonType\.FIRE/]],
  ['VOLT_ABSORB', [/TypeImmunityHealAbAttr,\s*PokemonType\.ELECTRIC/]],
  ['LIGHTNING_ROD', [
    /RedirectTypeMoveAbAttr,\s*PokemonType\.ELECTRIC/,
    /TypeImmunityStatStageChangeAbAttr,\s*PokemonType\.ELECTRIC/
  ]],
  ['MOTOR_DRIVE', [/TypeImmunityStatStageChangeAbAttr,\s*PokemonType\.ELECTRIC/]],
  ['SAP_SIPPER', [/TypeImmunityStatStageChangeAbAttr,\s*PokemonType\.GRASS/]],
  ['PURIFYING_SALT', [/ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.GHOST,\s*0\.5/]],
  ['THICK_FAT', [
    /ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.FIRE,\s*0\.5/,
    /ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.ICE,\s*0\.5/
  ]],
  ['HEATPROOF', [/ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.FIRE,\s*0\.5/]],
  ['WATER_BUBBLE', [/ReceivedTypeDamageMultiplierAbAttr,\s*PokemonType\.FIRE,\s*0\.5/]],
  ['FILTER', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*getMoveEffectiveness[\s\S]*>=\s*2[\s\S]*0\.75/]],
  ['SOLID_ROCK', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*getMoveEffectiveness[\s\S]*>=\s*2[\s\S]*0\.75/]],
  ['PRISM_ARMOR', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*getMoveEffectiveness[\s\S]*>=\s*2[\s\S]*0\.75/]],
  ['ICE_SCALES', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*MoveCategory\.SPECIAL[\s\S]*0\.5/]],
  ['FUR_COAT', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*MoveCategory\.PHYSICAL[\s\S]*0\.5/]],
  ['FLUFFY', [
    /MAKES_CONTACT[\s\S]*0\.5/,
    /PokemonType\.FIRE[\s\S]*?,\s*2\)/
  ]],
  ['MULTISCALE', [/isFullHp\(\)[\s\S]*0\.5/]],
  ['SHADOW_SHIELD', [/isFullHp\(\)[\s\S]*0\.5/]],
  ['TERA_SHELL', [/FullHpResistTypeAbAttr/]],
  ['MAGIC_GUARD', [/BlockNonDirectDamageAbAttr/]],
  ['PUNK_ROCK', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*SOUND_BASED[\s\S]*0\.5/]],
  ['AURA_GUARD', [/ReceivedMoveDamageMultiplierAbAttr[\s\S]*MAKES_CONTACT[\s\S]*0\.5/]],
  ['DELTA_STREAM', [/PostSummonWeatherChangeAbAttr,\s*WeatherType\.STRONG_WINDS/]],
  ['DESOLATE_LAND', [
    /PostSummonWeatherChangeAbAttr,\s*WeatherType\.HARSH_SUN/,
    /PokemonType\.WATER[\s\S]*powerMult\.value \*= 0/
  ]],
  ['PRIMORDIAL_SEA', [
    /PostSummonWeatherChangeAbAttr,\s*WeatherType\.HEAVY_RAIN/,
    /PokemonType\.FIRE[\s\S]*powerMult\.value \*= 0/
  ]],
  ['WONDER_GUARD', [/NonSuperEffectiveImmunityAbAttr/]]
];

function getAbilityBlock(abilityText, id) {
  const marker = `new AbBuilder(AbilityId.${id},`;
  const start = abilityText.indexOf(marker);
  if (start < 0) return '';
  const next = abilityText.indexOf('new AbBuilder(', start + marker.length);
  return abilityText.slice(start, next < 0 ? abilityText.length : next);
}

function checkAbilities() {
  const abilityText = fs.readFileSync(
    path.join(upstreamDir, 'src/data/abilities/init-abilities.ts'),
    'utf8'
  );
  for (const [id, patterns] of ABILITY_CHECKS) {
    const block = getAbilityBlock(abilityText, id);
    if (!block) {
      warnings.push(`Upstream ability builder was not found: ${id}`);
      continue;
    }
    for (const pattern of patterns) {
      if (!pattern.test(block)) {
        warnings.push(`Ability behavior may have changed upstream: ${id} (pattern ${pattern})`);
      }
    }
  }
}

try {
  const model = loadFusionModel();
  checkTypeChart(model);
  checkAbilities();
  if (warnings.length) {
    console.log(`[audit] ${warnings.length} warning(s)`);
    for (const warning of warnings) console.log(`- ${warning}`);
  } else {
    console.log('[audit] 0 warnings');
  }
  if (warnFile) {
    fs.writeFileSync(warnFile, warnings.map(warning => `- [ ] ${warning}`).join('\n') + (warnings.length ? '\n' : ''), 'utf8');
  }
} catch (error) {
  if (warnFile) {
    fs.writeFileSync(warnFile, `- [ ] Audit failed to run: ${error.message}\n`, 'utf8');
  }
  console.error(error);
  process.exit(1);
}
