const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, '');
const dataScript = fs.readFileSync(path.join(root, 'website', 'pokemon_data.js'), 'utf8');
const translationsScript = fs.readFileSync(path.join(root, 'website', 'translations.js'), 'utf8');
const siteScript = fs.readFileSync(path.join(root, 'website', 'script.js'), 'utf8');

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function createApp(url = 'https://example.test/') {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  await new Promise(resolve => {
    if (window.document.readyState === 'complete') resolve();
    else window.addEventListener('load', resolve);
  });
  window.Element.prototype.scrollIntoView = () => {};
  const copied = [];
  Object.defineProperty(window.navigator, 'clipboard', {
    value: {
      writeText: async (text) => {
        copied.push(text);
      }
    },
    configurable: true
  });
  window.eval(`${dataScript}\n${translationsScript}\n${siteScript}\ninit();`);
  return { dom, window, document: window.document, copied };
}

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

(async () => {
  await check('initial list render shows capped results and note', async () => {
    const app = await createApp();
    const items = app.document.querySelectorAll('#list-p1 .pokemon-list-item');
    assert.strictEqual(items.length, 250);
    assert.strictEqual(items[0].textContent, 'Bulbasaur');
    const note = app.document.querySelector('#list-p1 .pokemon-list-note');
    assert.ok(note);
    assert.ok(note.textContent.includes('Showing first 250 of 1498 matches'));
    assert.strictEqual(app.document.getElementById('statsLink-p1').hidden, true);
    assert.strictEqual(app.document.querySelector('.top-links .external-link').getAttribute('href'), 'https://www.roundsalmon4.com/pokestatscalc-web/');
  });

  await check('search matches IDs and shows match count', async () => {
    const app = await createApp();
    const search = app.document.getElementById('search-p1');
    search.value = '25';
    search.dispatchEvent(new app.window.Event('input', { bubbles: true }));
    await wait(150);
    const items = Array.from(app.document.querySelectorAll('#list-p1 .pokemon-list-item'));
    assert.ok(items.some(item => item.textContent === 'Pikachu'));
    const note = app.document.querySelector('#list-p1 .pokemon-list-note');
    assert.ok(note.textContent.includes('matches'));
  });

  await check('result list supports arrow, Home/End, and Escape navigation', async () => {
    const app = await createApp();
    const search = app.document.getElementById('search-p1');
    const list = app.document.getElementById('list-p1');
    const items = Array.from(list.querySelectorAll('.pokemon-list-item'));
    assert.strictEqual(items[0].tabIndex, 0);
    assert.strictEqual(items[1].tabIndex, -1);

    search.focus();
    search.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.strictEqual(app.document.activeElement, items[0]);

    items[0].dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    assert.strictEqual(app.document.activeElement, items[1]);
    assert.strictEqual(items[1].tabIndex, 0);
    assert.strictEqual(items[0].tabIndex, -1);

    items[1].dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    assert.strictEqual(app.document.activeElement, items[0]);

    items[0].dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    assert.strictEqual(app.document.activeElement, items[items.length - 1]);

    items[items.length - 1].dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.strictEqual(app.document.activeElement, search);
  });

  await check('shared URL restores selections, settings, and fusion', async () => {
    const url = 'https://example.test/?p1=Bulbasaur&p2=Charmander&a1=Chlorophyll&a2=Solar+Power&n1=Timid&n2=Modest&t1=Fire&t2=Water&tf=Grass&flip=1&inv=1&passive=0';
    const app = await createApp(url);
    const doc = app.document;
    assert.strictEqual(doc.getElementById('title-p1').textContent, 'Bulbasaur');
    assert.strictEqual(doc.getElementById('title-p2').textContent, 'Charmander');
    assert.strictEqual(doc.getElementById('activeAbility1').value, 'Chlorophyll');
    assert.strictEqual(doc.getElementById('activeAbility').value, 'Solar Power');
    assert.strictEqual(doc.getElementById('activeNature').value, 'Timid');
    assert.strictEqual(doc.getElementById('activeNature2').value, 'Modest');
    assert.strictEqual(doc.getElementById('teraType1').value, 'Fire');
    assert.strictEqual(doc.getElementById('teraType2').value, 'Water');
    assert.strictEqual(doc.getElementById('teraTypeFusion').value, 'Grass');
    assert.strictEqual(doc.getElementById('flipStatChallenge').checked, true);
    assert.strictEqual(doc.getElementById('inverseBattle').checked, true);
    assert.strictEqual(doc.getElementById('passiveActive').checked, false);
    assert.ok(doc.getElementById('fusion-details').innerHTML.length > 0);
    assert.strictEqual(doc.querySelector('#fusion-details .fusion-sprite').getAttribute('title'), 'Fusion sprite preview');
    assert.ok(doc.getElementById('status-bar').textContent.includes('Fused: Bulbasaur + Charmander'));
    assert.strictEqual(doc.getElementById('statsLink-p1').hidden, false);
    assert.strictEqual(doc.getElementById('statsLink-p1').getAttribute('href'), 'https://www.roundsalmon4.com/pokestatscalc-web/?pokemon=Bulbasaur&nature=Timid');
    assert.strictEqual(doc.getElementById('statsLink-p1').getAttribute('aria-label'), 'Open Bulbasaur in Stats Calculator');
    assert.strictEqual(doc.getElementById('statsLink-p2').getAttribute('href'), 'https://www.roundsalmon4.com/pokestatscalc-web/?pokemon=Charmander&nature=Modest');
  });

  await check('selection updates URL and Copy Link copies current URL', async () => {
    const app = await createApp();
    const doc = app.document;
    const findItem = (panel, name) => Array.from(doc.querySelectorAll(`#list-${panel} .pokemon-list-item`))
      .find(item => item.textContent === name);

    findItem('p1', 'Bulbasaur').click();
    findItem('p2', 'Charmander').click();
    doc.getElementById('fuseBtn').click();

    let params = new URLSearchParams(app.window.location.search);
    assert.strictEqual(params.get('p1'), 'Bulbasaur');
    assert.strictEqual(params.get('p2'), 'Charmander');
    assert.strictEqual(params.get('flip'), '0');
    assert.strictEqual(params.get('inv'), '0');
    assert.strictEqual(params.get('passive'), '1');
    assert.ok(doc.getElementById('status-bar').textContent.includes('Fused: Bulbasaur + Charmander'));

    const ability = doc.getElementById('activeAbility');
    ability.value = 'Solar Power';
    ability.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    params = new URLSearchParams(app.window.location.search);
    assert.strictEqual(params.get('a2'), 'Solar Power');

    doc.getElementById('copyLinkBtn').click();
    await wait(20);
    assert.strictEqual(app.copied.length, 1);
    assert.strictEqual(app.copied[0], app.window.location.href);
    assert.strictEqual(doc.getElementById('status-bar').textContent, 'Fusion link copied to clipboard');

    assert.strictEqual(doc.getElementById('statsLink-p1').getAttribute('href'), 'https://www.roundsalmon4.com/pokestatscalc-web/?pokemon=Bulbasaur');

    doc.getElementById('clearBtn').click();
    assert.strictEqual(app.window.location.search, '');
    assert.strictEqual(doc.getElementById('title-p1').textContent, 'Pokémon 1');
    assert.strictEqual(doc.getElementById('id-p1').textContent, '');
    assert.strictEqual(doc.getElementById('activeAbility1').value, '');
    assert.strictEqual(doc.getElementById('statsLink-p1').hidden, true);
  });

  await check('display options modal traps focus and closes on Escape', async () => {
    const app = await createApp();
    const doc = app.document;
    const opener = doc.getElementById('displayOptionsBtn');
    const modal = doc.getElementById('displayOptionsModal');
    opener.focus();
    opener.click();
    assert.ok(modal.classList.contains('show'));
    assert.strictEqual(modal.getAttribute('aria-hidden'), 'false');
    assert.ok(modal.contains(doc.activeElement));

    const focusable = Array.from(modal.querySelectorAll('button, input, select, [href]'))
      .filter(el => !el.disabled && el.tabIndex !== -1);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    last.focus();
    last.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    assert.strictEqual(doc.activeElement, first);
    first.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
    assert.strictEqual(doc.activeElement, last);

    last.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(!modal.classList.contains('show'));
    assert.strictEqual(modal.getAttribute('aria-hidden'), 'true');
    assert.strictEqual(doc.activeElement, opener);
  });

  await check('filters modal restores applied state on reopen and closes on Escape', async () => {
    const app = await createApp();
    const doc = app.document;
    const opener = doc.getElementById('filtersBtn');
    const modal = doc.getElementById('filtersModal');
    opener.focus();
    opener.click();
    assert.ok(modal.classList.contains('show'));
    const enable = doc.getElementById('filterEnabled');
    assert.strictEqual(enable.checked, false);
    enable.checked = true;
    enable.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    enable.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(!modal.classList.contains('show'));
    assert.strictEqual(doc.activeElement, opener);

    opener.focus();
    opener.click();
    assert.ok(modal.classList.contains('show'));
    assert.strictEqual(enable.checked, false);
    modal.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.ok(!modal.classList.contains('show'));
    assert.strictEqual(doc.activeElement, opener);
  });

  await check('language selector translates interface and persists choice', async () => {
    const app = await createApp();
    const doc = app.document;
    const languageSelect = doc.getElementById('languageSelect');
    assert.strictEqual(languageSelect.value, 'en');
    assert.strictEqual(doc.getElementById('fuseBtn').textContent, 'Fuse');

    languageSelect.value = 'fr';
    languageSelect.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.strictEqual(doc.documentElement.lang, 'fr');
    assert.strictEqual(doc.querySelector('h1').textContent, 'Calculateur de fusion PokéRogue');
    assert.strictEqual(doc.getElementById('fuseBtn').textContent, 'Fusionner');
    assert.strictEqual(doc.querySelector('.top-links .external-link').textContent, 'Calculateur de statistiques ↗');
    assert.strictEqual(doc.getElementById('status-bar').textContent, 'Prêt - Sélectionnez deux Pokémon et cliquez sur Fusionner');
    assert.strictEqual(JSON.parse(app.window.localStorage.getItem('fusioncalc.settings.v1')).language, 'fr');

    languageSelect.value = 'de';
    languageSelect.dispatchEvent(new app.window.Event('change', { bubbles: true }));
    assert.strictEqual(doc.documentElement.lang, 'de');
    assert.strictEqual(doc.getElementById('fuseBtn').textContent, 'Fusionieren');
    assert.ok(doc.getElementById('typeHelp').textContent.includes('Filtert'));
  });

  console.log(`All ${passed} DOM tests passed.`);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
