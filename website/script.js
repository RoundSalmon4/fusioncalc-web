/**
 * PokéRogue Fusion Calculator - BSD 3-Clause License
 * Copyright (c) 2024 Scarecrow-g59
 * Copyright (c) 2026 RoundSalmon4
 */

// ===== DATA & STATE =====
let pokemonData = {};
let selectedP1 = null;
let selectedP2 = null;
let hasFusion = false;
const baseEffectivenessCache = new Map();
const MAX_VISIBLE_RESULTS = 250;
const SETTINGS_STORAGE_KEY = 'fusioncalc.settings.v1';
const SUPPORTED_LANGUAGES = ['en', 'fr', 'de', 'es'];
const STATS_CALCULATOR_URL = 'https://www.roundsalmon4.com/pokestatscalc-web/';
const STAT_LABEL_KEYS = {
    'HP': 'stat.HP',
    'Attack': 'stat.Attack',
    'Defense': 'stat.Defense',
    'Sp. Atk': 'stat.SpAtk',
    'Sp. Def': 'stat.SpDef',
    'Speed': 'stat.Speed',
    'BST': 'stat.BST',
    'ID': 'stat.ID'
};
const spriteDataCache = new Map();
let selectedLanguage = 'en';
let fusionRenderId = 0;
let modalReturnFocus = null;

function t(key, vars = {}) {
    const translations = typeof UI_TRANSLATIONS !== 'undefined' ? UI_TRANSLATIONS : {};
    const language = translations[selectedLanguage] || {};
    const fallback = translations.en || {};
    let text = language[key] ?? fallback[key] ?? key;
    for (const [name, value] of Object.entries(vars)) {
        text = text.split(`{${name}}`).join(String(value));
    }
    return text;
}

function statLabel(stat) {
    return t(STAT_LABEL_KEYS[stat] || stat);
}

// Generation boundaries and overrides
const GEN_BOUNDARIES = [[1,151],[152,251],[252,386],[387,493],[494,649],[650,721],[722,809],[810,905],[906,1025]];
const GEN_OVERRIDES = {
    2670: 6, 2019: 7, 2020: 7, 2026: 7, 2027: 7, 2028: 7, 2037: 7, 2038: 7, 2050: 7, 2051: 7, 2052: 7, 2053: 7, 2074: 7, 2075: 7, 2076: 7, 2088: 7, 2089: 7, 2103: 7, 2105: 7, 2658: 7,
    4052: 8, 863: 8, 4077: 8, 4078: 8, 4079: 8, 4080: 8, 4199: 8, 4083: 8, 4110: 8, 4122: 8, 865: 8, 4144: 8, 4145: 8, 4146: 8, 4222: 8, 864: 8, 4263: 8, 4264: 8, 862: 8, 4554: 8, 4555: 8, 4562: 8, 867: 8, 4618: 8, 6058: 8, 6059: 8, 6100: 8, 6101: 8, 6157: 8, 6211: 8, 904: 8, 6215: 8, 903: 8, 6503: 8, 6549: 8, 6550: 8, 6570: 8, 6571: 8, 6628: 8, 6705: 8, 6706: 8, 6713: 8, 6724: 8,
    8128: 9, 8194: 9, 980: 9, 8901: 9
};

function idToGen(pokeId) {
    if (GEN_OVERRIDES[pokeId]) return GEN_OVERRIDES[pokeId];
    for (let i = 0; i < GEN_BOUNDARIES.length; i++) {
        if (GEN_BOUNDARIES[i][0] <= pokeId && pokeId <= GEN_BOUNDARIES[i][1]) return i + 1;
    }
    return 9;
}

const ALL_TYPES = ['Normal','Fire','Water','Grass','Electric','Ice','Fighting','Poison','Ground','Flying','Psychic','Bug','Rock','Ghost','Dragon','Dark','Steel','Fairy'];

const FILTER_STATE = {
    enabled: false,
    scope: 'both',
    sortKey: 'ID',
    sortAsc: true,
    genFilter: 0,
    typeFilter: { mode: 'mono', typeA: '', typeB: '' },
    damageFilters: [],
    rules: {
        'HP': { on: false, op: '>=', value: 0 },
        'Attack': { on: false, op: '>=', value: 0 },
        'Defense': { on: false, op: '>=', value: 0 },
        'Sp. Atk': { on: false, op: '>=', value: 0 },
        'Sp. Def': { on: false, op: '>=', value: 0 },
        'Speed': { on: false, op: '>=', value: 0 },
        'BST': { on: false, op: '>=', value: 0 },
        'ID': { on: false, op: '>=', value: 0 }
    }
};

const STAT_KEYMAP = {
    'HP': 'HP', 'Attack': 'Attack', 'Defense': 'Defense',
    'Sp. Atk': 'Sp. Atk', 'Sp. Def': 'Sp. Def',
    'Speed': 'Speed', 'BST': 'bst', 'ID': 'id'
};

const OPS = {
    '>': (a, b) => a > b,
    '>=': (a, b) => a >= b,
    '<': (a, b) => a < b,
    '<=': (a, b) => a <= b,
    '=': (a, b) => a === b
};

function pokemonPassesFilters(stats) {
    if (!FILTER_STATE.enabled) return true;
    
    const flipOn = document.getElementById('flipStatChallenge').checked;
    
    // Generation filter
    if (FILTER_STATE.genFilter !== 0) {
        const pokeGen = idToGen(parseInt(stats.id) || 0);
        if (pokeGen !== FILTER_STATE.genFilter) return false;
    }
    
    // Stat filters
    for (const [stat, rule] of Object.entries(FILTER_STATE.rules)) {
        if (!rule.on) continue;
        const op = OPS[rule.op];
        if (!op) return false;
        
        let lookupKey = STAT_KEYMAP[stat];
        if (flipOn && FLIP_MAP[stat]) {
            lookupKey = STAT_KEYMAP[FLIP_MAP[stat]];
        }
        
        const left = parseFloat(stats[lookupKey] || 0);
        const right = parseFloat(rule.value);
        if (!op(left, right)) return false;
    }
    
    // Type filter
    const tf = FILTER_STATE.typeFilter;
    const t1 = (stats.type1 || '').toLowerCase();
    const t2 = (stats.type2 || '').toLowerCase();
    const ta = (tf.typeA || '').toLowerCase();
    const tb = (tf.typeB || '').toLowerCase();
    const t2Empty = !t2 || t2 === t1;

    if (tf.mode === 'mono') {
        if (ta && (t1 !== ta || !t2Empty)) return false;
    } else if (tf.mode === 'dual') {
        if (ta && tb) {
            if (!((t1 === ta && t2 === tb) || (t1 === tb && t2 === ta))) return false;
        } else if (ta) {
            if (t2Empty || (t1 !== ta && t2 !== ta)) return false;
        } else if (tb) {
            if (t2Empty || (t1 !== tb && t2 !== tb)) return false;
        }
    } else if (tf.mode === 'a_or_b') {
        const selectedTypes = [ta, tb].filter(Boolean);
        if (selectedTypes.length && !selectedTypes.some(t => t1 === t || t2 === t)) return false;
    }

    // Damage filters (all must pass)
    for (const df of FILTER_STATE.damageFilters) {
        if (!df.on || !df.typeName) continue;
        const invOn = document.getElementById('inverseBattle')?.checked || false;
        const cacheKey = `${stats.type1 || ''}|${stats.type2 || ''}|${invOn ? 'inv' : 'std'}`;
        let eff = baseEffectivenessCache.get(cacheKey);
        if (!eff) {
            eff = calculateTypeEffectiveness(stats.type1, stats.type2);
            baseEffectivenessCache.set(cacheKey, eff);
        }
        const dmg = parseFloat(eff[df.typeName] || 1.0);
        const op = OPS[df.op];
        if (op && !op(dmg, parseFloat(df.value))) return false;
    }

    return true;
}

const displayOptions = {
    p1: { type: true, abilities: true, hidden_ability: true, passive: true, bst: true, total_bst: true, evolution: true, damage: true },
    p2: { type: true, abilities: true, hidden_ability: true, passive: true, bst: true, total_bst: true, evolution: true, damage: true },
    fusion: { fused_sprite: true, fused_type: true, abilities: true, bst: true, total_bst: true, ability_effects: true, damage: true }
};

const FLIP_MAP = { HP: 'Speed', Speed: 'HP', Attack: 'Sp. Def', 'Sp. Def': 'Attack', Defense: 'Sp. Atk', 'Sp. Atk': 'Defense' };

const NATURES = {
    'Adamant': { increases: 'Attack', decreases: 'Sp. Atk' },
    'Bashful': { increases: 'Sp. Atk', decreases: 'Sp. Atk' },
    'Bold': { increases: 'Defense', decreases: 'Attack' },
    'Brave': { increases: 'Attack', decreases: 'Speed' },
    'Calm': { increases: 'Sp. Def', decreases: 'Attack' },
    'Careful': { increases: 'Sp. Def', decreases: 'Sp. Atk' },
    'Docile': { increases: 'Defense', decreases: 'Defense' },
    'Gentle': { increases: 'Sp. Def', decreases: 'Defense' },
    'Hardy': { increases: 'Attack', decreases: 'Attack' },
    'Hasty': { increases: 'Speed', decreases: 'Defense' },
    'Impish': { increases: 'Defense', decreases: 'Sp. Atk' },
    'Jolly': { increases: 'Speed', decreases: 'Sp. Atk' },
    'Lax': { increases: 'Defense', decreases: 'Sp. Def' },
    'Lonely': { increases: 'Attack', decreases: 'Defense' },
    'Mild': { increases: 'Sp. Atk', decreases: 'Defense' },
    'Modest': { increases: 'Sp. Atk', decreases: 'Attack' },
    'Naive': { increases: 'Speed', decreases: 'Sp. Def' },
    'Naughty': { increases: 'Attack', decreases: 'Sp. Def' },
    'Quiet': { increases: 'Sp. Atk', decreases: 'Speed' },
    'Quirky': { increases: 'Sp. Def', decreases: 'Sp. Def' },
    'Rash': { increases: 'Sp. Atk', decreases: 'Sp. Def' },
    'Relaxed': { increases: 'Defense', decreases: 'Speed' },
    'Sassy': { increases: 'Sp. Def', decreases: 'Speed' },
    'Serious': { increases: 'Speed', decreases: 'Speed' },
    'Timid': { increases: 'Speed', decreases: 'Attack' }
};

const TERA_TYPES = [
    'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice',
    'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug',
    'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy', 'Stellar'
];

const TYPE_EFFECTIVENESS = {
    Normal: { weaknesses: ['Fighting'], resistances: [], immunities: ['Ghost'] },
    Fire: { weaknesses: ['Water', 'Ground', 'Rock'], resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'], immunities: [] },
    Water: { weaknesses: ['Electric', 'Grass'], resistances: ['Fire', 'Water', 'Ice', 'Steel'], immunities: [] },
    Grass: { weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'], resistances: ['Water', 'Electric', 'Grass', 'Ground'], immunities: [] },
    Electric: { weaknesses: ['Ground'], resistances: ['Electric', 'Flying', 'Steel'], immunities: [] },
    Ice: { weaknesses: ['Fire', 'Fighting', 'Rock', 'Steel'], resistances: ['Ice'], immunities: [] },
    Fighting: { weaknesses: ['Flying', 'Psychic', 'Fairy'], resistances: ['Bug', 'Rock', 'Dark'], immunities: [] },
    Poison: { weaknesses: ['Ground', 'Psychic'], resistances: ['Grass', 'Fighting', 'Poison', 'Bug', 'Fairy'], immunities: [] },
    Ground: { weaknesses: ['Water', 'Grass', 'Ice'], resistances: ['Poison', 'Rock'], immunities: ['Electric'] },
    Flying: { weaknesses: ['Electric', 'Ice', 'Rock'], resistances: ['Grass', 'Fighting', 'Bug'], immunities: ['Ground'] },
    Psychic: { weaknesses: ['Bug', 'Ghost', 'Dark'], resistances: ['Fighting', 'Psychic'], immunities: [] },
    Bug: { weaknesses: ['Fire', 'Flying', 'Rock'], resistances: ['Grass', 'Fighting', 'Ground'], immunities: [] },
    Rock: { weaknesses: ['Water', 'Grass', 'Fighting', 'Ground', 'Steel'], resistances: ['Normal', 'Fire', 'Poison', 'Flying'], immunities: [] },
    Ghost: { weaknesses: ['Ghost', 'Dark'], resistances: ['Poison', 'Bug'], immunities: ['Normal', 'Fighting'] },
    Dragon: { weaknesses: ['Ice', 'Dragon', 'Fairy'], resistances: ['Fire', 'Water', 'Grass', 'Electric'], immunities: [] },
    Dark: { weaknesses: ['Fighting', 'Bug', 'Fairy'], resistances: ['Ghost', 'Dark'], immunities: ['Psychic'] },
    Steel: { weaknesses: ['Fire', 'Fighting', 'Ground'], resistances: ['Normal', 'Grass', 'Ice', 'Flying', 'Psychic', 'Bug', 'Rock', 'Dragon', 'Steel', 'Fairy'], immunities: ['Poison'] },
    Fairy: { weaknesses: ['Poison', 'Steel'], resistances: ['Fighting', 'Bug', 'Dark'], immunities: ['Dragon'] }
};

const ABILITY_EFFECTS = {
    'LEVITATE': { immunities: ['Ground'] },
    'EARTH EATER': { immunities: ['Ground'] },
    'WATER ABSORB': { immunities: ['Water'] },
    'DRY SKIN': { immunities: ['Water'], multiply: { Fire: 1.25 } },
    'STORM DRAIN': { immunities: ['Water'] },
    'FLASH FIRE': { immunities: ['Fire'] },
    'WELL-BAKED BODY': { immunities: ['Fire'] },
    'VOLT ABSORB': { immunities: ['Electric'] },
    'LIGHTNING ROD': { immunities: ['Electric'] },
    'MOTOR DRIVE': { immunities: ['Electric'] },
    'SAP SIPPER': { immunities: ['Grass'] },
    'PURIFYING SALT': { halve: ['Ghost'] },
    'THICK FAT': { halve: ['Fire', 'Ice'] },
    'HEATPROOF': { halve: ['Fire'] },
    'WATER BUBBLE': { halve: ['Fire'] },
    'FILTER': { halveSuperEffective: 0.75 },
    'SOLID ROCK': { halveSuperEffective: 0.75 },
    'PRISM ARMOR': { halveSuperEffective: 0.75 },
    'ICE SCALES': { halveSpecial: 0.5 },
    'FUR COAT': { halvePhysical: 0.5 },
    'FLUFFY': { multiply: { Fire: 2 }, noteKey: 'ability.fluffyNote' },
    'MULTISCALE': { noteKey: 'ability.multiscaleNote' },
    'SHADOW SHIELD': { noteKey: 'ability.shadowShieldNote' },
    'TERA SHELL': { noteKey: 'ability.teraShellNote' },
    'MAGIC GUARD': { noteKey: 'ability.magicGuardNote' },
    'PUNK ROCK': { noteKey: 'ability.punkRockNote' },
    'AURA GUARD': { noteKey: 'ability.auraGuardNote' },
    'DELTA STREAM': { noteKey: 'ability.deltaStreamNote' },
    'DESOLATE LAND': { noteKey: 'ability.desolateLandNote' },
    'PRIMORDIAL SEA': { noteKey: 'ability.primordialSeaNote' },
    'EELEVATE': { immunities: ['Ground'] }
};

// ===== UTILITY FUNCTIONS =====
function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function avgRound(a, b) { return Math.ceil((parseFloat(a) + parseFloat(b)) / 2); }

function formatNumber(x) {
    const n = parseFloat(x);
    return Number.isInteger(n) ? n : n.toFixed(1).replace(/\.0$/, '');
}

function titleCase(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1).toLowerCase() : '';
}

function setStatus(msg) {
    document.getElementById('status-bar').textContent = msg;
}

function debounce(fn, wait) {
    let timeoutId;
    return (...args) => {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => fn(...args), wait);
    };
}

function readSavedSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (error) {
        return null;
    }
}

function saveSettings() {
    try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({
            version: 1,
            displayOptions,
            language: selectedLanguage,
            flipStatChallenge: document.getElementById('flipStatChallenge')?.checked ?? false,
            inverseBattle: document.getElementById('inverseBattle')?.checked ?? false,
            passiveActive: document.getElementById('passiveActive')?.checked ?? true
        }));
    } catch (error) {
        // Ignore storage failures such as private mode or file:// restrictions.
    }
}

function loadSavedSettings() {
    const saved = readSavedSettings();
    if (!saved || typeof saved !== 'object') return;
    if (typeof saved.language === 'string' && SUPPORTED_LANGUAGES.includes(saved.language)) {
        selectedLanguage = saved.language;
    }
    for (const panel of ['p1', 'p2', 'fusion']) {
        const savedPanel = saved.displayOptions && saved.displayOptions[panel];
        if (!savedPanel || typeof savedPanel !== 'object') continue;
        for (const key of Object.keys(displayOptions[panel])) {
            if (typeof savedPanel[key] !== 'boolean') continue;
            displayOptions[panel][key] = savedPanel[key];
            const checkbox = document.querySelector(`#displayOptionsModal input[data-panel="${panel}"][data-key="${key}"]`);
            if (checkbox) checkbox.checked = savedPanel[key];
        }
    }
    for (const id of ['flipStatChallenge', 'inverseBattle', 'passiveActive']) {
        if (typeof saved[id] === 'boolean') {
            const input = document.getElementById(id);
            if (input) input.checked = saved[id];
        }
    }
}

function loadStateFromUrl() {
    let params;
    try {
        params = new URLSearchParams(window.location.search);
    } catch (error) {
        return;
    }
    if (![...params.keys()].length) return;

    for (const [panel, key] of [['p1', 'p1'], ['p2', 'p2']]) {
        const name = params.get(key);
        if (!name || !Object.prototype.hasOwnProperty.call(pokemonData, name)) continue;
        const pokemon = { ...pokemonData[name], name };
        if (panel === 'p1') selectedP1 = pokemon;
        else selectedP2 = pokemon;
        document.getElementById(`title-${panel}`).textContent = name;
        populateActiveAbilityDropdown(pokemon, panel);
    }

    if (selectedP1) {
        const ability1 = params.get('a1');
        const nature1 = params.get('n1');
        const tera1 = params.get('t1');
        if (ability1) setSelectValue('activeAbility1', ability1);
        if (nature1) setSelectValue('activeNature', nature1);
        if (tera1) setSelectValue('teraType1', tera1);
    }
    if (selectedP2) {
        const ability2 = params.get('a2');
        const nature2 = params.get('n2');
        const tera2 = params.get('t2');
        if (ability2) setSelectValue('activeAbility', ability2);
        if (nature2) setSelectValue('activeNature2', nature2);
        if (tera2) setSelectValue('teraType2', tera2);
    }
    const teraFusion = params.get('tf');
    if (teraFusion) setSelectValue('teraTypeFusion', teraFusion);

    for (const [id, key] of [
        ['flipStatChallenge', 'flip'],
        ['inverseBattle', 'inv'],
        ['passiveActive', 'passive']
    ]) {
        const value = params.get(key);
        if (value === '0' || value === '1') {
            document.getElementById(id).checked = value === '1';
        }
    }

    if (selectedP1) renderPanel('p1');
    if (selectedP2) renderPanel('p2');
    if (selectedP1 && selectedP2) {
        fuse();
    } else if (selectedP1 || selectedP2) {
        clearFusion();
    }
}

function updateUrlState() {
    try {
        if (!window.history || !window.history.replaceState) return;
        const params = new URLSearchParams();
        if (selectedP1) {
            params.set('p1', selectedP1.name || '');
            const ability1 = document.getElementById('activeAbility1')?.value;
            const nature1 = document.getElementById('activeNature')?.value;
            const tera1 = document.getElementById('teraType1')?.value;
            if (ability1) params.set('a1', ability1);
            if (nature1) params.set('n1', nature1);
            if (tera1) params.set('t1', tera1);
        }
        if (selectedP2) {
            params.set('p2', selectedP2.name || '');
            const ability2 = document.getElementById('activeAbility')?.value;
            const nature2 = document.getElementById('activeNature2')?.value;
            const tera2 = document.getElementById('teraType2')?.value;
            if (ability2) params.set('a2', ability2);
            if (nature2) params.set('n2', nature2);
            if (tera2) params.set('t2', tera2);
        }
        const teraFusion = document.getElementById('teraTypeFusion')?.value;
        if (teraFusion) params.set('tf', teraFusion);
        if (selectedP1 || selectedP2) {
            params.set('flip', document.getElementById('flipStatChallenge')?.checked ? '1' : '0');
            params.set('inv', document.getElementById('inverseBattle')?.checked ? '1' : '0');
            params.set('passive', document.getElementById('passiveActive')?.checked ? '1' : '0');
        }
        const query = params.toString();
        const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', url);
    } catch (error) {
        // Ignore history failures in restricted contexts such as file://.
    }
}

async function copyShareLink() {
    updateUrlState();
    try {
        await navigator.clipboard.writeText(window.location.href);
        setStatus(t('status.linkCopied'));
    } catch (error) {
        setStatus(t('status.linkCopyFallback'));
    }
}

function updateFilterButtonState() {
    const button = document.getElementById('filtersBtn');
    if (!button) return;
    const active = FILTER_STATE.enabled;
    button.textContent = active ? t('controls.filtersActive') : t('controls.filters');
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
}

function applyTranslations() {
    document.documentElement.lang = selectedLanguage;
    document.title = t('app.title');
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const vars = {};
        if (el.dataset.i18nN) vars.n = el.dataset.i18nN;
        el.textContent = t(el.dataset.i18n, vars);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
        el.innerHTML = t(el.dataset.i18nHtml);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        el.title = t(el.dataset.i18nTitle);
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
        el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
    });
    const languageSelect = document.getElementById('languageSelect');
    if (languageSelect) languageSelect.value = selectedLanguage;
    updateFilterButtonState();
    updateTypeFilterUI();
    const statFiltersEl = document.getElementById('statFilters');
    if (statFiltersEl && statFiltersEl.children.length) {
        statFiltersEl.querySelectorAll('.stat-filter-row').forEach(row => {
            const checkbox = row.querySelector('input[type="checkbox"]');
            if (!checkbox) return;
            const stat = checkbox.dataset.stat;
            const label = statLabel(stat);
            const labelEl = row.querySelector('label');
            if (labelEl) labelEl.textContent = label;
            checkbox.setAttribute('aria-label', t('filters.statEnabled', { stat: label }));
            const operator = row.querySelector('.stat-op');
            if (operator) operator.setAttribute('aria-label', t('filters.statOperator', { stat: label }));
            const value = row.querySelector('input[type="number"]');
            if (value) value.setAttribute('aria-label', t('filters.statValue', { stat: label }));
        });
        syncFilterUIFromState();
    }
    if (selectedP1) renderPanel('p1');
    if (selectedP2) renderPanel('p2');
    updateStatsLink('p1');
    updateStatsLink('p2');
    if (hasFusion && selectedP1 && selectedP2) fuse();
}

// ===== TYPE EFFECTIVENESS =====
function invertValue(v) {
    if (v <= 0) return 2;
    if (v <= 0.25) return 4;
    if (v <= 0.5) return 2;
    if (v >= 4) return 0.25;
    if (v >= 2) return 0.5;
    return 1;
}

function calculateTypeEffectiveness(t1, t2, activeAbility = null, passiveAbility = null, teraType = null) {
    const result = {};
    const types = Object.keys(TYPE_EFFECTIVENESS);
    const inverseOn = document.getElementById('inverseBattle')?.checked || false;
    
    // Tera replaces the Pokemon's types, except Tera Stellar which keeps original defensive types
    const teraApplies = teraType && teraType !== 'Stellar';
    const effectiveT1 = teraApplies ? teraType : t1;
    const effectiveT2 = teraApplies ? null : t2;
    
    for (const atkType of types) {
        let v1 = 1.0, v2 = 1.0;
        
        if (effectiveT1) {
            const def = TYPE_EFFECTIVENESS[titleCase(effectiveT1)];
            if (def) {
                if (def.weaknesses.includes(titleCase(atkType))) v1 *= 2;
                if (def.resistances.includes(titleCase(atkType))) v1 *= 0.5;
                if (def.immunities.includes(titleCase(atkType))) v1 = 0;
            }
        }
        
        if (effectiveT2 && effectiveT2 !== effectiveT1) {
            const def = TYPE_EFFECTIVENESS[titleCase(effectiveT2)];
            if (def) {
                if (def.weaknesses.includes(titleCase(atkType))) v2 *= 2;
                if (def.resistances.includes(titleCase(atkType))) v2 *= 0.5;
                if (def.immunities.includes(titleCase(atkType))) v2 = 0;
            }
        }
        
        if (inverseOn) {
            v1 = invertValue(v1);
            v2 = invertValue(v2);
        }
        
        result[atkType] = v1 * v2;
    }
    
    // Apply abilities
    for (const ability of [activeAbility, passiveAbility]) {
        if (!ability) continue;
        const eff = ABILITY_EFFECTS[ability.toUpperCase()];
        if (eff) {
            for (const imm of (eff.immunities || [])) {
                result[titleCase(imm)] = 0;
            }
            for (const h of (eff.halve || [])) {
                if (result[titleCase(h)] !== undefined) result[titleCase(h)] *= 0.5;
            }
            for (const [t, m] of Object.entries(eff.multiply || {})) {
                if (result[titleCase(t)] !== undefined) result[titleCase(t)] *= m;
            }
            // Filter, Solid Rock, Prism Armor - reduce super-effective damage
            if (eff.halveSuperEffective) {
                for (const k in result) {
                    if (result[k] >= 2) result[k] *= eff.halveSuperEffective;
                }
            }
            // Ice Scales - reduce special damage
            if (eff.halveSpecial) {
                for (const k in result) {
                    result[k] *= eff.halveSpecial;
                }
            }
            // Fur Coat - reduce physical damage, same general reduction treatment as Ice Scales
            if (eff.halvePhysical) {
                for (const k in result) {
                    result[k] *= eff.halvePhysical;
                }
            }
        }
    }
    
    // Wonder Guard
    if ((activeAbility?.toUpperCase() === 'WONDER GUARD' || passiveAbility?.toUpperCase() === 'WONDER GUARD')) {
        for (const k in result) {
            if (result[k] < 2) result[k] = 0;
        }
    }
    
    return result;
}

// ===== FUSION LOGIC =====
function computeFusedTyping(p1t1, p1t2, p2t1, p2t2) {
    let fusedType1 = p1t1;
    let fusedType2 = '';
    
    if (p2t2) {
        if (p2t2 === p1t1) {
            fusedType2 = p2t1 !== p1t1 ? p2t1 : '';
        } else {
            fusedType2 = p2t2 !== p1t1 ? p2t2 : (p2t1 !== p1t1 ? p2t1 : '');
        }
    } else {
        if (p2t1 === p1t1) {
            fusedType2 = p1t2 && p1t2 !== p1t1 ? p1t2 : '';
        } else {
            fusedType2 = p2t1;
        }
    }
    
    return { fusedType1, fusedType2 };
}

function flipStats(stats) {
    const flipped = {};
    for (const k of ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed']) {
        flipped[FLIP_MAP[k] || k] = stats[k] || 0;
    }
    return flipped;
}

// ===== RENDER FUNCTIONS =====
function renderTypeBadge(type) {
    return `<span class="type-badge ${escapeHtml(type).toLowerCase()}">${escapeHtml(type)}</span>`;
}

function renderStatLine(label, value) {
    return `<div class="stat-line"><span class="stat-label">${escapeHtml(label)}:</span><span class="stat-value">${escapeHtml(formatNumber(value))}</span></div>`;
}

function renderDamageTable(effectiveness) {
    const grouped = { 0: [], 0.25: [], 0.5: [], 1: [], 2: [], 4: [] };
    const otherGroups = {};
    
    for (const [type, val] of Object.entries(effectiveness)) {
        const v = parseFloat(val);
        if (v === 0) grouped[0].push(type);
        else if (v === 0.25) grouped[0.25].push(type);
        else if (v === 0.5) grouped[0.5].push(type);
        else if (v === 4) grouped[4].push(type);
        else if (v === 2) grouped[2].push(type);
        else if (v === 1) grouped[1].push(type);
        else {
            if (!otherGroups[v]) otherGroups[v] = [];
            otherGroups[v].push(type);
        }
    }
    
    let html = '<div class="damage-table">';
    const order = [0, 0.25, 0.5, 1, 2, 4];
    for (const val of order) {
        const types = grouped[val];
        if (!types || types.length === 0) continue;
        types.sort();
        
        let label, cls;
        if (val == 0) { label = t('panel.immune'); cls = 'immune'; }
        else if (val == 0.25) { label = '1/4x'; cls = 'half'; }
        else if (val == 0.5) { label = '1/2x'; cls = 'half'; }
        else if (val == 1) { label = '1x'; cls = 'normal-dmg'; }
        else if (val == 2) { label = '2x'; cls = 'double'; }
        else if (val == 4) { label = '4x'; cls = 'double'; }
        
        html += `<div class="damage-row"><span class="damage-label ${cls}">${label}:</span><div class="damage-types">`;
        html += types.map(t => renderTypeBadge(t)).join('');
        html += '</div></div>';
    }
    
    const otherKeys = Object.keys(otherGroups).map(Number).sort((a, b) => b - a);
    for (const val of otherKeys) {
        const types = otherGroups[val];
        if (!types || types.length === 0) continue;
        types.sort();
        const label = `${val}x`;
        const cls = parseFloat(val) > 1 ? 'double' : 'half';
        html += `<div class="damage-row"><span class="damage-label ${cls}">${label}:</span><div class="damage-types">`;
        html += types.map(t => renderTypeBadge(t)).join('');
        html += '</div></div>';
    }
    
    html += '</div>';
    return html;
}

function getPokemonSprite(pokemon, name) {
    if (!pokemon || !pokemon.id) return '';
    const imgId = pokemon.img || pokemon.id;
    return `<div class="pokemon-sprite"><img src="website/images/${escapeHtml(imgId)}_0.png" alt="${escapeHtml(name)}"></div>`;
}

function getFusionSprite(p1, p2) {
    if (!p1 || !p1.id || !p2 || !p2.id) return '';

    const imgId1 = p1.img || p1.id;
    const imgId2 = p2.img || p2.id;
    const src1 = `website/images/${escapeHtml(imgId1)}_0.png`;
    const type1 = p2.type1 || '';

    // Keep the CSS hue tint as an immediate fallback while the palette preview loads
    const hue = TYPE_HUE_ROTATIONS[type1] || 0;

    return `<div class="pokemon-sprite fusion-sprite" data-fusion-p1="${escapeHtml(imgId1)}" data-fusion-p2="${escapeHtml(imgId2)}" title="${escapeHtml(t('fusion.spriteTitle'))}">
        <img src="${src1}" alt="fusion" class="fusion-fallback" style="filter: sepia(0.3) saturate(2) hue-rotate(${hue}deg);">
    </div>`;
}

function colorDistance(c1, c2) {
    const dr = c1[0] - c2[0];
    const dg = c1[1] - c2[1];
    const db = c1[2] - c2[2];
    return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

function extractDominantPalette(pixels) {
    const buckets = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        let bucket = buckets.get(key);
        if (!bucket) {
            bucket = { count: 0, r: 0, g: 0, b: 0 };
            buckets.set(key, bucket);
        }
        bucket.count += 1;
        bucket.r += r;
        bucket.g += g;
        bucket.b += b;
    }
    return Array.from(buckets.values())
        .map(bucket => ({
            count: bucket.count,
            r: Math.round(bucket.r / bucket.count),
            g: Math.round(bucket.g / bucket.count),
            b: Math.round(bucket.b / bucket.count)
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)
        .map(color => [color.r, color.g, color.b]);
}

function recolorFusionPixels(sourcePixels, sourcePalette, fusionPalette) {
    if (!sourcePalette.length || !fusionPalette.length) {
        return new Uint8ClampedArray(sourcePixels);
    }
    const output = new Uint8ClampedArray(sourcePixels.length);
    const colorCache = new Map();
    for (let i = 0; i < sourcePixels.length; i += 4) {
        const alpha = sourcePixels[i + 3];
        if (!alpha) continue;
        const r = sourcePixels[i];
        const g = sourcePixels[i + 1];
        const b = sourcePixels[i + 2];
        const key = (r << 16) | (g << 8) | b;
        let mapped = colorCache.get(key);
        if (!mapped) {
            const sourceColor = [r, g, b];
            let nearestIndex = 0;
            let nearestDistance = 256;
            for (let p = 0; p < sourcePalette.length; p++) {
                const distance = colorDistance(sourceColor, sourcePalette[p]);
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestIndex = p;
                }
            }
            const ratio = Math.pow(Math.min(1, Math.max(0, nearestDistance / 255)), 3);
            const target = fusionPalette[Math.min(nearestIndex, fusionPalette.length - 1)];
            mapped = [
                Math.round(r * ratio + target[0] * (1 - ratio)),
                Math.round(g * ratio + target[1] * (1 - ratio)),
                Math.round(b * ratio + target[2] * (1 - ratio))
            ];
            colorCache.set(key, mapped);
        }
        output[i] = mapped[0];
        output[i + 1] = mapped[1];
        output[i + 2] = mapped[2];
        output[i + 3] = alpha;
    }
    return output;
}

function loadSpriteData(src) {
    if (spriteDataCache.has(src)) return spriteDataCache.get(src);
    const promise = new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            try {
                const width = image.naturalWidth || image.width;
                const height = image.naturalHeight || image.height;
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext('2d');
                if (!context) {
                    reject(new Error('Canvas unavailable'));
                    return;
                }
                context.drawImage(image, 0, 0);
                const pixels = context.getImageData(0, 0, width, height).data;
                resolve({
                    width,
                    height,
                    pixels,
                    palette: extractDominantPalette(pixels)
                });
            } catch (error) {
                reject(error);
            }
        };
        image.onerror = () => reject(new Error(`Failed to load ${src}`));
        image.src = src;
    });
    spriteDataCache.set(src, promise);
    promise.catch(() => spriteDataCache.delete(src));
    return promise;
}

async function enhanceFusionSprite(container, p1, p2, renderId) {
    if (!container || typeof window === 'undefined' || typeof Image === 'undefined' || typeof window.CanvasRenderingContext2D === 'undefined') {
        return;
    }
    const imgId1 = p1.img || p1.id;
    const imgId2 = p2.img || p2.id;
    if (!imgId1 || !imgId2) return;
    try {
        const [sourceData, fusionData] = await Promise.all([
            loadSpriteData(`website/images/${imgId1}_0.png`),
            loadSpriteData(`website/images/${imgId2}_0.png`)
        ]);
        if (renderId !== fusionRenderId || !container.isConnected) return;
        if (!sourceData.palette.length || !fusionData.palette.length) return;
        const recolored = recolorFusionPixels(sourceData.pixels, sourceData.palette, fusionData.palette);
        const canvas = document.createElement('canvas');
        canvas.width = sourceData.width;
        canvas.height = sourceData.height;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', t('fusion.spriteAria', { p1: p1.name || '', p2: p2.name || '' }));
        const context = canvas.getContext('2d');
        if (!context || typeof ImageData === 'undefined') return;
        context.putImageData(new ImageData(recolored, sourceData.width, sourceData.height), 0, 0);
        container.appendChild(canvas);
        container.classList.add('fusion-enhanced');
    } catch (error) {
        // Keep the CSS tinted fallback image when canvas pixel access is unavailable.
    }
}

const TYPE_HUE_ROTATIONS = {
    'Normal': 0,
    'Fire': -30,
    'Water': 180,
    'Electric': 45,
    'Grass': 90,
    'Ice': 150,
    'Fighting': -60,
    'Poison': 270,
    'Ground': 30,
    'Flying': 60,
    'Psychic': 300,
    'Bug': 100,
    'Rock': 20,
    'Ghost': 250,
    'Dragon': 200,
    'Dark': 280,
    'Steel': 170,
    'Fairy': 320
};

function renderPokemonDetails(pokemon, panelKey, isFusion = false) {
    if (!pokemon) return '<p>Select a Pokémon...</p>';
    
    const opts = displayOptions[panelKey];
    const flipOn = document.getElementById('flipStatChallenge').checked;
    const passiveOn = document.getElementById('passiveActive').checked;
    
    const abilities = (pokemon.abilities || '').split(', ').filter(a => a);
    const hiddenAbility = pokemon.hidden !== undefined ? pokemon.hidden : (abilities.length > 1 ? abilities[abilities.length - 1] : '');
    const passiveAbility = pokemon.passive || '';
    
    const natureSelectId = panelKey === 'p1' ? 'activeNature' : 'activeNature2';
    const abilitySelectId = panelKey === 'p1' ? 'activeAbility1' : 'activeAbility';
    const activeNature = document.getElementById(natureSelectId)?.value || '';
    const activeAbility = document.getElementById(abilitySelectId)?.value || abilities[0] || '';
    const natureEffect = activeNature && NATURES[activeNature] ? NATURES[activeNature] : null;
    
    let stats = { HP: pokemon.hp, Attack: pokemon.attack, Defense: pokemon.defense, 'Sp. Atk': pokemon.spAttack, 'Sp. Def': pokemon.spDefense, Speed: pokemon.speed };
    const hasWonderGuard = activeAbility.toUpperCase() === 'WONDER GUARD' || (passiveOn && passiveAbility.toUpperCase() === 'WONDER GUARD');
    
    if (flipOn) {
        stats = flipStats(stats);
    }
    
    const bst = parseInt(pokemon.bst);
    
    let html = '';
    
    // Sprite (only for Pokemon 1 and 2 - excluded for forms like Mega, Gigantamax, etc)
    if (!isFusion && (panelKey === 'p1' || panelKey === 'p2')) {
        const name = pokemon.name || '';
        html += getPokemonSprite(pokemon, name);
    }
    
    // Type
    if (opts.type) {
        const type1 = pokemon.type1 || '';
        const type2 = pokemon.type2 || '';
        html += `<div class="type-line">${type1 ? renderTypeBadge(type1) : ''}${type2 ? renderTypeBadge(type2) : ''}</div>`;
    }
    
    // Abilities
    if (opts.abilities && activeAbility) {
        html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.activeLabel'))}</span> ${escapeHtml(activeAbility)}</div>`;
        const effect = getAbilityEffectInfo(activeAbility);
        if (effect.parts.length > 0) {
            html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.activeEffect'))}</span> <span${effect.noteTitle}>${escapeHtml(effect.parts.join('; '))}</span></div>`;
        }
    }
    if (activeNature && natureEffect) {
        const inc = natureEffect.increases;
        const dec = natureEffect.decreases;
        const incChange = inc !== dec ? ` (+10% ${escapeHtml(inc)})` : '';
        const decChange = inc !== dec ? ` (-10% ${escapeHtml(dec)})` : '';
        html += `<div class="ability-line"><span class="ability-label" title="${escapeHtml(t('panel.activeNatureTitle'))}">${escapeHtml(t('panel.activeNatureLabel'))}</span> ${escapeHtml(activeNature)}${incChange}${decChange}</div>`;
    }
    if (opts.hidden_ability && hiddenAbility) {
        html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.hiddenLabel'))}</span> ${escapeHtml(hiddenAbility)}</div>`;
    }
    if (opts.passive && pokemon.passive) {
        html += `<div class="passive-line"><span class="ability-label">${escapeHtml(t('panel.passiveLabel'))}</span> ${escapeHtml(pokemon.passive)} (${t(passiveOn ? 'panel.passiveActive' : 'panel.passiveInactive')})</div>`;
        if (passiveOn) {
            const effect = getAbilityEffectInfo(pokemon.passive);
            if (effect.parts.length > 0) {
                html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.passiveEffect'))}</span> <span${effect.noteTitle}>${escapeHtml(effect.parts.join('; '))}</span></div>`;
            }
        }
    }
    
    // BST
    if (opts.bst) {
        html += '<div class="bst-section">';
        for (const stat of ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed']) {
            let wonderGuardNote = '';
            if (stat === 'HP' && hasWonderGuard) {
                wonderGuardNote = ` <span class="wonder-guard-note">${escapeHtml(t('panel.maxHpNote'))}</span>`;
            }
            html += renderStatLine(statLabel(stat), stats[stat]) + wonderGuardNote;
        }
        html += '</div>';
    }
    
    // Total BST
    if (opts.total_bst) {
        html += `<div class="total-bst">${escapeHtml(t('panel.totalBstLabel'))} ${escapeHtml(formatNumber(bst))}</div>`;
    }
    
    // Evolution
    if (opts.evolution && pokemon.evolution) {
        const evoList = pokemon.evolution.split(', ');
        html += `<div class="evo-line"><span class="ability-label">${escapeHtml(t('panel.evolutionLabel'))}</span> `;
        html += evoList.map(e => `<button type="button" class="evo-species" data-name="${escapeHtml(e)}">${escapeHtml(e)}</button>`).join(', ');
        html += '</div>';
    }
    
    // Damage Taken
    if (opts.damage) {
        const teraSelectId = panelKey === 'p1' ? 'teraType1' : 'teraType2';
        const teraType = document.getElementById(teraSelectId)?.value || null;
        const eff = calculateTypeEffectiveness(pokemon.type1, pokemon.type2, activeAbility, passiveOn ? pokemon.passive : null, teraType);
        html += renderDamageTable(eff);
    }
    
    // Update Pokedex ID display
    const idEl = document.getElementById('id-' + panelKey);
    if (idEl) {
        idEl.textContent = t('panel.pokedexId', { id: pokemon.id || '?' });
    }
    
    return html;
}

function getAbilityEffectInfo(ability) {
    const abilityUpper = (ability || '').toUpperCase();
    const eff = ABILITY_EFFECTS[abilityUpper];
    const parts = [];
    let noteTitle = '';
    if (eff) {
        if (eff.immunities) parts.push(t('ability.immunities', { types: eff.immunities.join(', ') }));
        if (eff.halve) parts.push(t('ability.halves', { types: eff.halve.join(', ') }));
        if (eff.multiply) {
            const items = [];
            for (const [typeName, multiplier] of Object.entries(eff.multiply)) items.push(typeName + ' ' + multiplier + 'x');
            parts.push(t('ability.increasedDamage', { types: items.join(', ') }));
        }
        if (eff.halveSpecial) {
            parts.push(t('ability.halvesSpecial'));
            noteTitle = ` title="${t('ability.iceScalesTooltip')}"`;
        }
        if (eff.halvePhysical) {
            parts.push(t('ability.halvesPhysical'));
            noteTitle = ` title="${t('ability.furCoatTooltip')}"`;
        }
        if (eff.halveSuperEffective) parts.push(t('ability.reducesSuperEffective'));
        if (eff.noteKey) parts.push(t(eff.noteKey));
    }
    if (abilityUpper === 'WONDER GUARD') {
        parts.push(t('ability.wonderGuardImmune'));
    }
    if (!eff && abilityUpper !== 'WONDER GUARD') {
        parts.push(t('ability.notModeled'));
    }
    return { parts, noteTitle };
}

function renderFusionDetails(p1, p2) {
    if (!p1 || !p2) return '<p>Select two Pokémon and click Fuse...</p>';
    
    const { fusedType1, fusedType2 } = computeFusedTyping(p1.type1, p1.type2, p2.type1, p2.type2);

    const flipOn = document.getElementById('flipStatChallenge').checked;
    const passiveOn = document.getElementById('passiveActive').checked;
    
    const p1BaseStats = { HP: p1.hp, Attack: p1.attack, Defense: p1.defense, 'Sp. Atk': p1.spAttack, 'Sp. Def': p1.spDefense, Speed: p1.speed };
    const p2BaseStats = { HP: p2.hp, Attack: p2.attack, Defense: p2.defense, 'Sp. Atk': p2.spAttack, 'Sp. Def': p2.spDefense, Speed: p2.speed };
    
    const abilities = (p2.abilities || '').split(', ').filter(a => a);
    const selectedAbilityEl = document.getElementById('activeAbility');
    const activeAbility = selectedAbilityEl && selectedAbilityEl.value ? selectedAbilityEl.value : (abilities[0] || '');
    const hiddenAbility = p2.hidden !== undefined ? p2.hidden : (abilities.length > 1 ? abilities[abilities.length - 1] : '');
    const passiveAbility = p1.passive || '';
    
    const activeAbilityUpper = activeAbility.toUpperCase();
    const passiveAbilityUpper = passiveAbility.toUpperCase();
    const hasWonderGuard = activeAbilityUpper === 'WONDER GUARD' || (passiveOn && passiveAbilityUpper === 'WONDER GUARD');
    
    const fusedStats = {};
    for (const k of ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed']) {
        fusedStats[k] = avgRound(p1BaseStats[k], p2BaseStats[k]);
    }
    
    let displayStats = fusedStats;
    
    if (flipOn) {
        displayStats = flipStats(fusedStats);
    }
    
    // Wonder Guard note - don't modify base stat, will show "Max HP: 1" when rendering
    
    const fusedBST = Object.values(fusedStats).reduce((a, b) => a + b, 0);
    
    const selectedNatureEl = document.getElementById('activeNature');
    const activeNature = selectedNatureEl && selectedNatureEl.value ? selectedNatureEl.value : '';
    const natureEffect = activeNature && NATURES[activeNature] ? NATURES[activeNature] : null;
    
    const opts = displayOptions.fusion;
    let html = '';
    
    // Fused Sprite
    if (opts.fused_sprite) {
        html += getFusionSprite(p1, p2);
    }
    
    // Fused Type
    if (opts.fused_type) {
        html += `<div class="type-line"><span class="ability-label">${escapeHtml(t('panel.fusedTypeLabel'))}</span> ${renderTypeBadge(fusedType1)}${fusedType2 ? renderTypeBadge(fusedType2) : ''}</div>`;
        
        const teraType = document.getElementById('teraTypeFusion')?.value;
        if (teraType) {
            html += `<div class="type-line"><span class="ability-label">${escapeHtml(t('panel.teraTypeLabel'))}</span> ${renderTypeBadge(teraType)} ${escapeHtml(t('panel.terastallized'))}</div>`;
        }
    }
    
    // Abilities
    if (opts.abilities) {
        if (abilities.length > 0) {
            html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.abilitiesLabel'))}</span> ${escapeHtml(abilities.join(', '))}</div>`;
        }
        if (activeAbility) {
            html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.activeLabel'))}</span> ${escapeHtml(activeAbility)}</div>`;
        }
        if (activeNature && natureEffect) {
            const inc = natureEffect.increases;
            const dec = natureEffect.decreases;
            const incChange = inc !== dec ? ` (+10% ${escapeHtml(inc)})` : '';
            const decChange = inc !== dec ? ` (-10% ${escapeHtml(dec)})` : '';
            html += `<div class="ability-line"><span class="ability-label" title="${escapeHtml(t('panel.activeNatureTitle'))}">${escapeHtml(t('panel.activeNatureLabel'))}</span> ${escapeHtml(activeNature)}${incChange}${decChange}</div>`;
        }
        if (hiddenAbility && activeAbility === hiddenAbility) {
            html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.hiddenLabel'))}</span> ${escapeHtml(hiddenAbility)}</div>`;
        }
        if (opts.ability_effects && activeAbility) {
            const effect = getAbilityEffectInfo(activeAbility);
            if (effect.parts.length > 0) {
                html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.activeEffect'))}</span> <span${effect.noteTitle}>${escapeHtml(effect.parts.join('; '))}</span></div>`;
            }
        }
        if (passiveAbility) {
            html += `<div class="passive-line"><span class="ability-label">${escapeHtml(t('panel.passiveLabel'))}</span> ${escapeHtml(passiveAbility)} (${t(passiveOn ? 'panel.passiveActive' : 'panel.passiveInactive')})</div>`;
            if (opts.ability_effects && passiveOn) {
                const effect = getAbilityEffectInfo(passiveAbility);
                if (effect.parts.length > 0) {
                    html += `<div class="ability-line"><span class="ability-label">${escapeHtml(t('panel.passiveEffect'))}</span> <span${effect.noteTitle}>${escapeHtml(effect.parts.join('; '))}</span></div>`;
                }
            }
        }
    }
    
    // BST
    if (opts.bst) {
        for (const stat of ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed']) {
            let statValue = displayStats[stat];
            let wonderGuardNote = '';
            if (stat === 'HP' && hasWonderGuard) {
                wonderGuardNote = ` <span class="wonder-guard-note">${escapeHtml(t('panel.maxHpNote'))}</span>`;
            }
            html += renderStatLine(statLabel(stat), statValue) + wonderGuardNote;
        }
    }
    
    // Total BST
    if (opts.total_bst) {
        html += `<div class="total-bst">${escapeHtml(t('panel.totalBstLabel'))} ${escapeHtml(formatNumber(fusedBST))}</div>`;
    }
    
    // Damage Taken
    if (opts.damage) {
        const teraType = document.getElementById('teraTypeFusion')?.value || null;
        const eff = calculateTypeEffectiveness(fusedType1, fusedType2, activeAbility, passiveOn ? passiveAbility : null, teraType);
        html += renderDamageTable(eff);
    }
    
    return html;
}

// ===== UI FUNCTIONS =====
function resetAbilitySelect(selectId) {
    const select = document.getElementById(selectId);
    if (!select) return;
    select.innerHTML = '';
    const option = document.createElement('option');
    option.value = '';
    option.textContent = t('common.none');
    select.appendChild(option);
}

function setSelectValue(selectId, value) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const hasOption = Array.from(select.options).some(option => option.value === value);
    select.value = hasOption ? value : (select.options[0]?.value || '');
}

function updateStatsLink(panel) {
    const link = document.getElementById(`statsLink-${panel}`);
    if (!link) return;
    const pokemon = panel === 'p1' ? selectedP1 : selectedP2;
    if (!pokemon) {
        link.href = STATS_CALCULATOR_URL;
        link.hidden = true;
        link.setAttribute('aria-label', t('link.openStats'));
        return;
    }
    const params = new URLSearchParams();
    params.set('pokemon', pokemon.name || '');
    const nature = document.getElementById(panel === 'p1' ? 'activeNature' : 'activeNature2')?.value || '';
    if (nature) params.set('nature', nature);
    link.href = `${STATS_CALCULATOR_URL}?${params.toString()}`;
    link.hidden = false;
    link.setAttribute('aria-label', t('link.openStatsAria', { name: pokemon.name || '' }));
}

function clearPanel(panel) {
    const isP1 = panel === 'p1';
    document.getElementById(`title-${panel}`).textContent = t(isP1 ? 'panel.pokemon1' : 'panel.pokemon2');
    document.getElementById(`details-${panel}`).innerHTML = '';
    const idEl = document.getElementById(`id-${panel}`);
    if (idEl) idEl.textContent = '';
    resetAbilitySelect(isP1 ? 'activeAbility1' : 'activeAbility');
    const natureSelect = document.getElementById(isP1 ? 'activeNature' : 'activeNature2');
    if (natureSelect) natureSelect.value = '';
    const teraSelect = document.getElementById(isP1 ? 'teraType1' : 'teraType2');
    if (teraSelect) teraSelect.value = '';
    updateStatsLink(panel);
}

function clearFusion() {
    fusionRenderId += 1;
    hasFusion = false;
    document.getElementById('fusion-details').innerHTML = '';
}

function renderPanel(panel) {
    const pokemon = panel === 'p1' ? selectedP1 : selectedP2;
    const detailsEl = document.getElementById(`details-${panel}`);
    if (!pokemon) {
        detailsEl.innerHTML = '';
        updateStatsLink(panel);
        return;
    }
    detailsEl.innerHTML = renderPokemonDetails(pokemon, panel);
    setupEvolutionLinks(panel);
    updateStatsLink(panel);
}

function populateList(listId, filter = '') {
    const list = document.getElementById(listId);
    list.innerHTML = '';
    
    const panel = listId.replace('list-', '');
    const filterLower = filter.toLowerCase();
    
    let pokemonList = Object.entries(pokemonData).filter(([name, stats]) => {
        // Name or ID filter
        if (filterLower && !name.toLowerCase().includes(filterLower) && !String(stats.id).includes(filterLower)) return false;
        
        // Scope check
        if (FILTER_STATE.scope === 'p1' && panel === 'p2') return true;
        if (FILTER_STATE.scope === 'p2' && panel === 'p1') return true;
        
        // Apply filters
        return pokemonPassesFilters(stats);
    });
    
    // Sort
    const sk = FILTER_STATE.sortKey;
    const sa = FILTER_STATE.sortAsc;
    pokemonList.sort((a, b) => {
        let valA, valB;
        if (sk === 'Name') {
            valA = a[0].toLowerCase();
            valB = b[0].toLowerCase();
            return sa ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else {
            const key = STAT_KEYMAP[sk];
            valA = parseFloat(a[1][key] || 0);
            valB = parseFloat(b[1][key] || 0);
            return sa ? valA - valB : valB - valA;
        }
    });
    
    const totalMatches = pokemonList.length;
    const visibleList = pokemonList.slice(0, MAX_VISIBLE_RESULTS);
    const selectedName = (panel === 'p1' ? selectedP1 : selectedP2)?.name || '';
    let activeIndex = visibleList.findIndex(([name]) => name === selectedName);
    if (activeIndex < 0 && visibleList.length > 0) activeIndex = 0;
    const fragment = document.createDocumentFragment();
    if (totalMatches === 0) {
        const note = document.createElement('div');
        note.className = 'pokemon-list-note';
        note.textContent = t('list.noMatches');
        fragment.appendChild(note);
    } else {
        const matchLabel = t(totalMatches === 1 ? 'list.matchOne' : 'list.matchMany', { count: totalMatches });
        const hasActiveQuery = Boolean(filterLower || FILTER_STATE.enabled);
        let noteText = '';
        if (totalMatches > visibleList.length) {
            noteText = t('list.truncated', { shown: visibleList.length, total: totalMatches });
        } else if (hasActiveQuery) {
            noteText = matchLabel;
        }
        if (noteText) {
            const note = document.createElement('div');
            note.className = 'pokemon-list-note';
            note.textContent = noteText;
            fragment.appendChild(note);
        }
    }
    for (let i = 0; i < visibleList.length; i++) {
        const [name] = visibleList[i];
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'pokemon-list-item';
        item.textContent = name;
        item.tabIndex = i === activeIndex ? 0 : -1;
        if (name === selectedName) item.classList.add('selected');
        item.addEventListener('click', (e) => selectPokemon(name, listId, e));
        fragment.appendChild(item);
    }
    list.appendChild(fragment);
}

function handleListKeydown(e) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'].includes(e.key)) return;
    const list = e.currentTarget;
    const items = Array.from(list.querySelectorAll('.pokemon-list-item'));
    if (!items.length) return;
    let index = items.indexOf(document.activeElement);
    if (e.key === 'Escape') {
        e.preventDefault();
        const panel = list.id.replace('list-', '');
        const search = document.getElementById(`search-${panel}`);
        if (search) search.focus();
        return;
    }
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        index = index < 0 ? 0 : Math.min(index + 1, items.length - 1);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        index = index < 0 ? 0 : Math.max(index - 1, 0);
    } else if (e.key === 'Home') {
        e.preventDefault();
        index = 0;
    } else if (e.key === 'End') {
        e.preventDefault();
        index = items.length - 1;
    }
    items.forEach((item, i) => {
        item.tabIndex = i === index ? 0 : -1;
    });
    items[index].focus();
}

function handleSearchKeydown(e) {
    const panel = e.currentTarget.id.replace('search-', '');
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        const first = document.querySelector(`#list-${panel} .pokemon-list-item`);
        if (first) first.focus();
    } else if (e.key === 'Escape' && e.currentTarget.value) {
        e.preventDefault();
        e.currentTarget.value = '';
        populateList(`list-${panel}`, '');
    }
}

function selectPokemon(name, listId, event) {
    const panel = listId.replace('list-', '');
    
    // Update selection visual
    document.querySelectorAll(`#${listId} .pokemon-list-item`).forEach(el => el.classList.remove('selected'));
    if (event?.currentTarget) {
        event.currentTarget.classList.add('selected');
    }
    
    const pokemon = { ...pokemonData[name], name };
    if (panel === 'p1') {
        selectedP1 = pokemon;
    } else {
        selectedP2 = pokemon;
    }
    document.getElementById(`title-${panel}`).textContent = name;
    populateActiveAbilityDropdown(pokemon, panel);
    renderPanel(panel);
    clearFusion();
    setStatus(t('status.selected', { name }));
    updateUrlState();
}

function setupEvolutionLinks(panel) {
    const container = panel === 'p1' ? document.getElementById('details-p1') : document.getElementById('details-p2');
    container.querySelectorAll('.evo-species').forEach(el => {
        el.addEventListener('click', (e) => {
            e.stopPropagation();
            const name = el.dataset.name;
            if (pokemonData[name]) {
                const listId = panel === 'p1' ? 'list-p1' : 'list-p2';
                const searchId = panel === 'p1' ? 'search-p1' : 'search-p2';
                const pokemon = { ...pokemonData[name], name };
                if (panel === 'p1') {
                    selectedP1 = pokemon;
                } else {
                    selectedP2 = pokemon;
                }
                document.getElementById(`title-${panel}`).textContent = name;
                populateActiveAbilityDropdown(pokemon, panel);
                renderPanel(panel);
                clearFusion();
                
                // Populate and highlight in list
                document.getElementById(searchId).value = name;
                populateList(listId, name);
                document.querySelectorAll(`#${listId} .pokemon-list-item`).forEach(item => {
                    if (item.textContent === name) {
                        item.classList.add('selected');
                        item.scrollIntoView({ block: 'center' });
                    }
                });
                
                setStatus(t('status.selected', { name }));
                updateUrlState();
            } else {
                setStatus(t('status.notFound', { name }));
            }
        });
    });
}

function populateActiveAbilityDropdown(pokemon, panel) {
    const selectId = panel === 'p1' ? 'activeAbility1' : 'activeAbility';
    const select = document.getElementById(selectId);
    const abilities = (pokemon.abilities || '').split(', ').filter(a => a);
    
    select.innerHTML = '';
    abilities.forEach(ability => {
        const option = document.createElement('option');
        option.value = ability;
        option.textContent = ability;
        select.appendChild(option);
    });
    
    if (abilities.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = t('common.none');
        select.appendChild(option);
    }
    
    if (select.options.length > 0) {
        select.selectedIndex = 0;
    }
}

function fuse() {
    if (!selectedP1 || !selectedP2) {
        setStatus(t('status.selectTwo'));
        return;
    }
    
    const fusion = renderFusionDetails(selectedP1, selectedP2);
    document.getElementById('fusion-details').innerHTML = fusion;
    hasFusion = true;
    fusionRenderId += 1;
    const fusionSprite = document.querySelector('#fusion-details .fusion-sprite');
    if (fusionSprite) {
        enhanceFusionSprite(fusionSprite, selectedP1, selectedP2, fusionRenderId);
    }
    
    const { fusedType1, fusedType2 } = computeFusedTyping(selectedP1.type1, selectedP1.type2, selectedP2.type1, selectedP2.type2);
    const fusedType = fusedType2 && fusedType2 !== fusedType1 ? `${fusedType1}/${fusedType2}` : fusedType1;
    
    const activeAbilityEl = document.getElementById('activeAbility');
    const activeAbility = activeAbilityEl ? activeAbilityEl.value : '';
    
    setStatus(t('status.fused', {
        p1: selectedP1.name,
        p2: selectedP2.name,
        type: fusedType,
        ability: activeAbility || t('common.none')
    }));
}

function swap() {
    if (!selectedP1 && !selectedP2) {
        setStatus(t('status.noSwap'));
        return;
    }

    // Save current dropdown values before swapping
    const p1Values = {
        nature: document.getElementById('activeNature')?.value || '',
        ability: document.getElementById('activeAbility1')?.value || '',
        tera: document.getElementById('teraType1')?.value || ''
    };
    const p2Values = {
        nature: document.getElementById('activeNature2')?.value || '',
        ability: document.getElementById('activeAbility')?.value || '',
        tera: document.getElementById('teraType2')?.value || ''
    };
    
    const temp = selectedP1;
    selectedP1 = selectedP2;
    selectedP2 = temp;
    
    if (selectedP1) {
        document.getElementById('title-p1').textContent = selectedP1.name;
        populateActiveAbilityDropdown(selectedP1, 'p1');
        setSelectValue('activeAbility1', p2Values.ability);
        setSelectValue('activeNature', p2Values.nature);
        setSelectValue('teraType1', p2Values.tera);
        renderPanel('p1');
    } else {
        clearPanel('p1');
    }
    if (selectedP2) {
        document.getElementById('title-p2').textContent = selectedP2.name;
        populateActiveAbilityDropdown(selectedP2, 'p2');
        setSelectValue('activeAbility', p1Values.ability);
        setSelectValue('activeNature2', p1Values.nature);
        setSelectValue('teraType2', p1Values.tera);
        renderPanel('p2');
    } else {
        clearPanel('p2');
    }
    
    populateList('list-p1', document.getElementById('search-p1').value);
    populateList('list-p2', document.getElementById('search-p2').value);
    
    if (hasFusion && selectedP1 && selectedP2) {
        fuse();
    } else {
        clearFusion();
    }
    setStatus(t('status.swapped'));
    updateUrlState();
}

function clearSelections() {
    selectedP1 = null;
    selectedP2 = null;
    clearPanel('p1');
    clearPanel('p2');
    clearFusion();
    const fusionTera = document.getElementById('teraTypeFusion');
    if (fusionTera) fusionTera.value = '';
    document.getElementById('search-p1').value = '';
    document.getElementById('search-p2').value = '';
    populateList('list-p1', '');
    populateList('list-p2', '');
    setStatus(t('status.ready'));
    updateUrlState();
}

function initNatures() {
    const selectors = ['activeNature', 'activeNature2'];
    
    selectors.forEach(selectId => {
        const select = document.getElementById(selectId);
        if (!select) return;
        
        select.innerHTML = '';
        
        const noneOption = document.createElement('option');
        noneOption.value = '';
        noneOption.textContent = t('common.none');
        select.appendChild(noneOption);
        
        Object.keys(NATURES).sort().forEach(nature => {
            const option = document.createElement('option');
            option.value = nature;
            option.textContent = nature;
            select.appendChild(option);
        });
    });
}

function initTeraTypes() {
    const selectors = ['teraType1', 'teraType2', 'teraTypeFusion'];
    
    selectors.forEach(selectId => {
        const select = document.getElementById(selectId);
        if (!select) return;
        
        select.innerHTML = '';
        
        const noneOption = document.createElement('option');
        noneOption.value = '';
        noneOption.textContent = t('common.none');
        select.appendChild(noneOption);
        
        TERA_TYPES.forEach(type => {
            const option = document.createElement('option');
            option.value = type;
            option.textContent = type;
            select.appendChild(option);
        });
    });
}

function getFocusableElements(container) {
    return Array.from(container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter(el => !el.disabled && el.tabIndex !== -1 && !el.hidden && !el.closest('[hidden]'));
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
    modalReturnFocus = document.activeElement;
    modal.classList.add('show');
    modal.setAttribute('aria-hidden', 'false');
    const focusable = getFocusableElements(modal);
    (focusable[0] || modal).focus();
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('show');
    modal.setAttribute('aria-hidden', 'true');
    if (modalReturnFocus && typeof modalReturnFocus.focus === 'function') {
        modalReturnFocus.focus();
    }
    modalReturnFocus = null;
}

function toggleModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    if (modal.classList.contains('show')) {
        closeModal(modalId);
    } else {
        openModal(modalId);
    }
}

function handleModalKeydown(e) {
    const modal = e.currentTarget;
    if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(modal.id);
        return;
    }
    if (e.key !== 'Tab') return;
    const focusable = getFocusableElements(modal);
    if (!focusable.length) {
        e.preventDefault();
        return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
    }
}

function toggleDisplayOptions() {
    toggleModal('displayOptionsModal');
}

function resetDisplayOptions() {
    displayOptions.p1 = { type: true, abilities: true, hidden_ability: true, passive: true, bst: true, total_bst: true, evolution: true, damage: true };
    displayOptions.p2 = { type: true, abilities: true, hidden_ability: true, passive: true, bst: true, total_bst: true, evolution: true, damage: true };
    displayOptions.fusion = { fused_sprite: true, fused_type: true, abilities: true, bst: true, total_bst: true, ability_effects: true, damage: true };
    
    document.querySelectorAll('#displayOptionsModal input[type="checkbox"]').forEach(cb => {
        cb.checked = true;
    });
    
    refreshDisplay();
    saveSettings();
    setStatus(t('status.displayReset'));
}

function refreshDisplay() {
    renderPanel('p1');
    renderPanel('p2');
    if (hasFusion && selectedP1 && selectedP2) fuse();
}

// ===== FILTERS =====
function toggleFiltersModal() {
    const modal = document.getElementById('filtersModal');
    if (!modal) return;
    if (modal.classList.contains('show')) {
        closeModal('filtersModal');
    } else {
        syncFilterUIFromState();
        openModal('filtersModal');
    }
}

function updateTypeFilterUI() {
    const mode = document.getElementById('typeMode').value;
    const typeB = document.getElementById('typeB');
    const typeHelp = document.getElementById('typeHelp');
    
    if (mode === 'mono') {
        typeB.disabled = true;
        typeB.style.opacity = '0.5';
        typeHelp.textContent = t('filters.typeHelpMono');
    } else if (mode === 'dual') {
        typeB.disabled = false;
        typeB.style.opacity = '1';
        typeHelp.textContent = t('filters.typeHelpDual');
    } else if (mode === 'a_or_b') {
        typeB.disabled = false;
        typeB.style.opacity = '1';
        typeHelp.textContent = t('filters.typeHelpAOrB');
    }
}

function syncFilterUIFromState() {
    document.getElementById('filterEnabled').checked = FILTER_STATE.enabled;
    document.getElementById('filterScope').value = FILTER_STATE.scope;
    document.getElementById('sortKey').value = FILTER_STATE.sortKey;
    document.getElementById('sortOrder').value = FILTER_STATE.sortAsc ? 'asc' : 'desc';
    document.getElementById('genFilter').value = String(FILTER_STATE.genFilter);
    document.getElementById('typeMode').value = FILTER_STATE.typeFilter.mode;
    document.getElementById('typeA').value = FILTER_STATE.typeFilter.typeA || '';
    document.getElementById('typeB').value = FILTER_STATE.typeFilter.typeB || '';

    document.querySelectorAll('#statFilters .stat-filter-row').forEach(row => {
        const checkbox = row.querySelector('input[type="checkbox"]');
        const stat = checkbox.dataset.stat;
        const rule = FILTER_STATE.rules[stat];
        checkbox.checked = rule.on;
        row.querySelector('.stat-op').value = rule.op;
        row.querySelector('input[type="number"]').value = rule.value;
    });

    const damageList = document.getElementById('damageFiltersList');
    damageList.innerHTML = '';
    FILTER_STATE.damageFilters.forEach(filter => {
        damageList.appendChild(createDamageFilterRow(filter));
    });
    updateTypeFilterUI();
}

function createDamageFilterRow(filter = null) {
    const row = document.createElement('div');
    row.className = 'filter-row damage-filter-row';
    
    row.innerHTML = `
        <label>
            <input type="checkbox" class="damage-filter-enabled" aria-label="${escapeHtml(t('filters.enableDamage'))}" ${filter && filter.on ? 'checked' : ''}>
        </label>
        <select class="damage-filter-type" aria-label="${escapeHtml(t('filters.damageType'))}">
            <option value="">${escapeHtml(t('filters.typePlaceholder'))}</option>
            ${ALL_TYPES.map(type => `<option value="${type}" ${filter && filter.typeName === type ? 'selected' : ''}>${type}</option>`).join('')}
        </select>
        <select class="damage-filter-op" aria-label="${escapeHtml(t('filters.damageOperator'))}">
            <option value=">=" ${!filter || filter.op === '>=' ? 'selected' : ''}>>=</option>
            <option value="<=" ${filter && filter.op === '<=' ? 'selected' : ''}><=</option>
            <option value=">" ${filter && filter.op === '>' ? 'selected' : ''}>></option>
            <option value="<" ${filter && filter.op === '<' ? 'selected' : ''}><</option>
            <option value="=" ${filter && filter.op === '=' ? 'selected' : ''}>=</option>
        </select>
        <input type="number" class="damage-filter-value" aria-label="${escapeHtml(t('filters.damageValue'))}" value="${filter ? filter.value : 1}" step="0.25" min="0">
        <button type="button" class="damage-filter-remove btn-danger" aria-label="${escapeHtml(t('filters.removeDamage'))}" style="padding: 2px 8px; font-size: 10px;">X</button>
    `;
    
    row.querySelector('.damage-filter-remove').addEventListener('click', () => {
        row.remove();
    });
    
    return row;
}

function addDamageFilter() {
    const list = document.getElementById('damageFiltersList');
    const newFilter = { on: true, typeName: '', op: '>=', value: 1 };
    list.appendChild(createDamageFilterRow(newFilter));
}

function initFilters() {
    // Populate type dropdowns
    const typeA = document.getElementById('typeA');
    const typeB = document.getElementById('typeB');
    
    ALL_TYPES.forEach(type => {
        typeA.add(new Option(type, type));
        typeB.add(new Option(type, type));
    });
    
    // Type mode change handler
    document.getElementById('typeMode').addEventListener('change', updateTypeFilterUI);
    updateTypeFilterUI();
    
    // Add damage filter button
    document.getElementById('addDamageFilterBtn').addEventListener('click', addDamageFilter);
    
    // Generate stat filters
    const statFiltersEl = document.getElementById('statFilters');
    statFiltersEl.innerHTML = '';
    
    const statKeys = ['HP', 'Attack', 'Defense', 'Sp. Atk', 'Sp. Def', 'Speed', 'BST', 'ID'];
    
    for (const stat of statKeys) {
        const row = document.createElement('div');
        row.className = 'stat-filter-row';
        
        const rule = FILTER_STATE.rules[stat];
        const label = statLabel(stat);
        
        row.innerHTML = `
            <label>${escapeHtml(label)}</label>
            <input type="checkbox" data-stat="${stat}" aria-label="${escapeHtml(t('filters.statEnabled', { stat: label }))}" ${rule.on ? 'checked' : ''}>
            <select data-stat="${stat}" class="stat-op" aria-label="${escapeHtml(t('filters.statOperator', { stat: label }))}">
                <option value=">=" ${rule.op === '>=' ? 'selected' : ''}>>=</option>
                <option value="<=" ${rule.op === '<=' ? 'selected' : ''}><=</option>
                <option value=">" ${rule.op === '>' ? 'selected' : ''}>></option>
                <option value="<" ${rule.op === '<' ? 'selected' : ''}><</option>
                <option value="=" ${rule.op === '=' ? 'selected' : ''}>=</option>
            </select>
            <input type="number" data-stat="${stat}" aria-label="${escapeHtml(t('filters.statValue', { stat: label }))}" value="${rule.value}" min="0" step="1">
        `;
        
        statFiltersEl.appendChild(row);
    }
    syncFilterUIFromState();
}

function applyFilters() {
    FILTER_STATE.enabled = document.getElementById('filterEnabled').checked;
    FILTER_STATE.scope = document.getElementById('filterScope').value;
    FILTER_STATE.sortKey = document.getElementById('sortKey').value;
    FILTER_STATE.sortAsc = document.getElementById('sortOrder').value === 'asc';
    FILTER_STATE.genFilter = parseInt(document.getElementById('genFilter').value);
    
    // Type filter
    FILTER_STATE.typeFilter.mode = document.getElementById('typeMode').value;
    FILTER_STATE.typeFilter.typeA = document.getElementById('typeA').value;
    FILTER_STATE.typeFilter.typeB = document.getElementById('typeB').value;
    
    // Stat filters
    document.querySelectorAll('#statFilters .stat-filter-row').forEach(row => {
        const stat = row.querySelector('input[type="checkbox"]').dataset.stat;
        FILTER_STATE.rules[stat].on = row.querySelector('input[type="checkbox"]').checked;
        FILTER_STATE.rules[stat].op = row.querySelector('.stat-op').value;
        FILTER_STATE.rules[stat].value = parseFloat(row.querySelector('input[type="number"]').value) || 0;
    });
    
    // Damage filters
    const damageFilterRows = document.querySelectorAll('.damage-filter-row');
    FILTER_STATE.damageFilters = [];
    damageFilterRows.forEach(row => {
        FILTER_STATE.damageFilters.push({
            on: row.querySelector('.damage-filter-enabled').checked,
            typeName: row.querySelector('.damage-filter-type').value,
            op: row.querySelector('.damage-filter-op').value,
            value: parseFloat(row.querySelector('.damage-filter-value').value) || 1
        });
    });
    
    updateFilterButtonState();
    populateList('list-p1', document.getElementById('search-p1').value);
    populateList('list-p2', document.getElementById('search-p2').value);
    setStatus(t('status.filtersApplied'));
}

function clearFilters() {
    FILTER_STATE.enabled = false;
    FILTER_STATE.scope = 'both';
    FILTER_STATE.sortKey = 'ID';
    FILTER_STATE.sortAsc = true;
    FILTER_STATE.genFilter = 0;
    FILTER_STATE.typeFilter = { mode: 'mono', typeA: '', typeB: '' };
    FILTER_STATE.damageFilters = [];
    
    for (const stat in FILTER_STATE.rules) {
        FILTER_STATE.rules[stat] = { on: false, op: '>=', value: 0 };
    }
    
    syncFilterUIFromState();
    updateFilterButtonState();
    
    populateList('list-p1', document.getElementById('search-p1').value);
    populateList('list-p2', document.getElementById('search-p2').value);
    setStatus(t('status.filtersCleared'));
}

// ===== INITIALIZATION =====
function init() {
    // Load data from global pokemonData
    if (typeof POKEMON_DATA !== 'undefined') {
        pokemonData = POKEMON_DATA;
    } else {
        console.error('Pokemon data not loaded!');
        setStatus(t('status.dataMissing'));
        return;
    }
    
    // Load saved display and calculation preferences
    loadSavedSettings();
    applyTranslations();

    // Initialize filters
    initFilters();
    updateFilterButtonState();
    
    // Initialize natures
    initNatures();
    
    // Initialize Tera types
    initTeraTypes();

    // Restore shared state from URL and populate lists
    loadStateFromUrl();
    populateList('list-p1');
    populateList('list-p2');
    
    // Sprite error handler (capture phase: error doesn't bubble from <img>)
    document.addEventListener('error', (e) => {
        const img = e.target;
        if (img.tagName !== 'IMG' || !img.closest('.pokemon-sprite')) return;
        img.style.display = 'none';
        img.parentElement.classList.add('no-sprite');
    }, true);
    
    // Search handlers
    const debouncedPopulateP1 = debounce((value) => populateList('list-p1', value), 120);
    const debouncedPopulateP2 = debounce((value) => populateList('list-p2', value), 120);
    for (const searchId of ['search-p1', 'search-p2']) {
        const searchInput = document.getElementById(searchId);
        searchInput.addEventListener('input', (e) => {
            if (searchId === 'search-p1') debouncedPopulateP1(e.target.value);
            else debouncedPopulateP2(e.target.value);
        });
        searchInput.addEventListener('keydown', handleSearchKeydown);
    }
    for (const listId of ['list-p1', 'list-p2']) {
        const list = document.getElementById(listId);
        if (list) list.addEventListener('keydown', handleListKeydown);
    }
    
    // Button handlers
    document.getElementById('fuseBtn').addEventListener('click', fuse);
    document.getElementById('swapBtn').addEventListener('click', swap);
    document.getElementById('clearBtn').addEventListener('click', clearSelections);
    document.getElementById('copyLinkBtn').addEventListener('click', copyShareLink);
    document.getElementById('displayOptionsBtn').addEventListener('click', toggleDisplayOptions);
    document.getElementById('closeOptionsBtn').addEventListener('click', toggleDisplayOptions);
    document.getElementById('resetOptionsBtn').addEventListener('click', resetDisplayOptions);
    
    // Filter handlers
    document.getElementById('filtersBtn').addEventListener('click', toggleFiltersModal);
    document.getElementById('closeFiltersBtn').addEventListener('click', toggleFiltersModal);
    document.getElementById('applyFiltersBtn').addEventListener('click', applyFilters);
    document.getElementById('clearFiltersBtn').addEventListener('click', clearFilters);

    const languageSelect = document.getElementById('languageSelect');
    if (languageSelect) {
        languageSelect.addEventListener('change', (e) => {
            selectedLanguage = SUPPORTED_LANGUAGES.includes(e.target.value) ? e.target.value : 'en';
            applyTranslations();
            saveSettings();
            if (!hasFusion) setStatus(t('status.readyInit'));
        });
    }
    
    // Modal keyboard handling
    ['displayOptionsModal', 'filtersModal'].forEach(id => {
        const modal = document.getElementById(id);
        if (modal) modal.addEventListener('keydown', handleModalKeydown);
    });
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const openModalEl = document.querySelector('.modal.show');
        if (openModalEl) closeModal(openModalEl.id);
    });
    
    // Active ability selector (Pokemon 2)
    document.getElementById('activeAbility').addEventListener('change', () => {
        renderPanel('p2');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    // Active ability selector (Pokemon 1)
    document.getElementById('activeAbility1').addEventListener('change', () => {
        renderPanel('p1');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    // Active nature selector (Pokemon 1)
    document.getElementById('activeNature').addEventListener('change', () => {
        renderPanel('p1');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    // Active nature selector (Pokemon 2)
    document.getElementById('activeNature2').addEventListener('change', () => {
        renderPanel('p2');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    // Challenge toggles
    for (const toggleId of ['flipStatChallenge', 'inverseBattle', 'passiveActive']) {
        document.getElementById(toggleId).addEventListener('change', () => {
            refreshDisplay();
            saveSettings();
            updateUrlState();
        });
    }
    
    // Tera type selectors
    document.getElementById('teraType1').addEventListener('change', () => {
        renderPanel('p1');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    document.getElementById('teraType2').addEventListener('change', () => {
        renderPanel('p2');
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    document.getElementById('teraTypeFusion').addEventListener('change', () => {
        if (hasFusion) fuse();
        updateUrlState();
    });
    
    // Display options
    document.querySelectorAll('#displayOptionsModal input[type="checkbox"]').forEach(cb => {
        cb.addEventListener('change', () => {
            displayOptions[cb.dataset.panel][cb.dataset.key] = cb.checked;
            refreshDisplay();
            saveSettings();
        });
    });
    
    if (!hasFusion) setStatus(t('status.readyInit'));
}

// Start when DOM is ready
document.addEventListener('DOMContentLoaded', init);
