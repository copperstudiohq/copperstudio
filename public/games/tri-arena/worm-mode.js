import { WormGame } from './worm-simulation.js';
import { WormRenderer } from './worm-renderer.js';
import { WORM_SKINS, wormSkin } from './worm-cosmetics.js';
import { WORM_UPGRADE_CATALOG } from './worm-upgrades.js';
import { WORM_HATS, WORM_TRAILS, normalizeWormCustomization } from './worm-accessories.js';
import { WORM_CUSTOM_ENEMIES, WORM_CUSTOM_WAVE_COUNT, WORM_CUSTOM_MAX_COUNT, WORM_CUSTOM_MAX_WAVE_ENEMIES, WORM_CUSTOM_MAX_SEGMENTS,
  createWormCustomSetup, validateWormCustomSetup, readWormCustomSaves, saveWormCustomSetup, removeWormCustomSetup } from './worm-custom.js';

const RECORD_KEY = 'rain-arena-worm-record-v1';
const EASY_RECORD_KEY = 'rain-arena-worm-easy-record-v1';
const SKIN_KEY = 'rain-arena-worm-skin-v1';
const CUSTOMIZATION_KEY = 'rain-arena-worm-customization-v1';
const MENU_TABS = ['play', 'customize', 'custom'];
const CUSTOM_UPGRADES = WORM_UPGRADE_CATALOG.filter(entry => Number.isFinite(entry.maxLevel) && entry.id !== 'length');
const CUSTOM_UPGRADE_LIMIT = CUSTOM_UPGRADES.reduce((sum, entry) => sum + entry.maxLevel, 0);
const CONTROL_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']);

/** Keyboard axes are normalized by the simulation, including opposing keys. */
export function wormKeyboardInput(keys) {
  return {
    x: Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft')),
    y: Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp')),
    boost: keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

export function wormTime(seconds) {
  const time = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
}

function recordFrom(storage, key = RECORD_KEY) {
  try {
    const saved = JSON.parse(storage.getItem(key) || '{}');
    return { wave: Number.isSafeInteger(saved.wave) && saved.wave >= 0 ? saved.wave : 0,
      score: Number.isSafeInteger(saved.score) && saved.score >= 0 ? saved.score : 0 };
  } catch (error) {
    console.info('[rain-arena:worm] Local records unavailable:', error.message);
    return { wave: 0, score: 0 };
  }
}

function customizationFrom(storage) {
  try { return normalizeWormCustomization(storage ? JSON.parse(storage.getItem(CUSTOMIZATION_KEY) || 'null') : null); }
  catch (error) {
    console.info('[rain-arena:worm] Customization preference unavailable:', error.message);
    return normalizeWormCustomization(null);
  }
}

/** Own the standalone mode lifecycle without creating a 3D arena or pointer lock. */
export function bootWormMode() {
  const get = id => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Worm Mode is missing its #${id} control.`);
    return element;
  };
  const canvas = get('worm-canvas');
  const game = new WormGame();
  const renderer = new WormRenderer(canvas);
  const keys = new Set(), boostPointers = new Set();
  const ui = Object.fromEntries(['overlay', 'ready', 'paused', 'dead', 'error', 'hud', 'pause', 'start', 'resume', 'retry',
    'boost', 'play-controls', 'wave', 'score', 'time', 'status', 'health', 'health-label', 'energy', 'record',
    'result', 'result-wave', 'result-score', 'error-message', 'reload', 'boss-hud', 'boss-name', 'boss-health', 'boss-meter',
    'skin', 'skin-preview', 'skin-help', 'upgrade', 'upgrade-options', 'upgrade-next', 'mini-count',
    'menu-tabs', 'tab-play', 'tab-customize', 'panel-play', 'panel-customize', 'customize-main', 'customize-mini',
    'customize-link', 'customize-play', 'customize-preview', 'preview-title', 'preview-note', 'mini-open', 'mini-back',
    'hat', 'trail', 'trail-symbol', 'trail-symbol-field', 'mini-skin', 'mini-hat', 'mini-trail', 'mini-trail-symbol',
    'mini-trail-symbol-field', 'difficulty', 'difficulty-help', 'survival-briefing', 'easy-briefing',
    'mini-description', 'tab-custom', 'panel-custom', 'custom-open', 'custom-briefing', 'custom-name', 'custom-saved',
    'custom-save', 'custom-load', 'custom-delete', 'custom-wave-tabs', 'custom-wave-panel', 'custom-wave-total', 'custom-segments', 'custom-body-total',
    'custom-segments-range', 'custom-segments-minus', 'custom-segments-plus',
    'custom-enemies', 'custom-upgrade-total', 'custom-upgrades', 'custom-status', 'custom-play', 'custom-edit-paused',
    'custom-edit-dead', 'complete', 'complete-result', 'custom-retry', 'custom-edit-complete'].map(name => [name, get(`worm-${name}`)]));
  let pointer = null, frameId = 0, previous = performance.now(), lastHud = -Infinity, lastMode = null;
  let destroyed = false, failed = false, storage, menuTab = 'play', editingMini = false;
  let customDraft = createWormCustomSetup(), customWave = 0, customSaves = [];
  let lastValidSegments = customDraft.segments;
  const enemyControls = new Map(), upgradeControls = new Map(), waveTabs = [];
  try { storage = localStorage; } catch (error) { console.info('[rain-arena:worm] Local storage unavailable:', error.message); }
  const records = {
    survival: storage ? recordFrom(storage) : { wave: 0, score: 0 },
    easy: storage ? recordFrom(storage, EASY_RECORD_KEY) : { wave: 0, score: 0 },
  };
  let selectedSkin = 'copper';
  if (storage) try { selectedSkin = wormSkin(storage.getItem(SKIN_KEY)).id; }
  catch (error) { console.info('[rain-arena:worm] Skin preference unavailable:', error.message); }
  function options(select, entries) {
    select.replaceChildren(...entries.map(entry => {
      const option = document.createElement('option'); option.value = entry.id; option.textContent = entry.name; return option;
    }));
  }
  options(ui.skin, WORM_SKINS);
  options(ui.difficulty, [{ id: 'survival', name: 'Survival' }, { id: 'easy', name: 'Easy — bosses only' }, { id: 'custom', name: 'Custom — five waves' }]);
  options(ui['mini-skin'], [{ id: 'inherit', name: 'Same form as your worm' }, ...WORM_SKINS]);
  for (const prefix of ['', 'mini-']) {
    options(ui[`${prefix}hat`], WORM_HATS); options(ui[`${prefix}trail`], WORM_TRAILS);
  }
  function showSkin(id) {
    const skin = wormSkin(id); selectedSkin = skin.id;
    game.setSkin(selectedSkin); ui.skin.value = selectedSkin;
    ui['skin-preview'].style.backgroundColor = skin.body;
    ui['skin-preview'].style.borderColor = skin.edge;
    ui['skin-preview'].style.boxShadow = `inset 0 0 0 5px ${skin.shadow}`;
    ui['skin-preview'].dataset.form = skin.id;
    text(ui['skin-help'], skin.description || 'Choose a different worm form.');
  }
  showSkin(selectedSkin);
  game.setCustomization(customizationFrom(storage));
  syncCustomization();
  const listeners = [];
  function listen(target, type, callback, options) {
    target.addEventListener(type, callback, options);
    listeners.push(() => target.removeEventListener(type, callback, options));
  }
  function text(element, value) { if (element.textContent !== value) element.textContent = value; }
  function clearInput() {
    keys.clear(); boostPointers.clear(); pointer = null;
    ui.boost.setAttribute('aria-pressed', 'false');
  }
  function showRecord() {
    if (game.state.difficulty === 'custom') { ui.record.hidden = true; return; }
    const easy = game.state.difficulty === 'easy', record = records[easy ? 'easy' : 'survival'];
    ui.record.hidden = record.wave === 0;
    text(ui.record, `${easy ? 'EASY ' : ''}BEST WAVE ${String(record.wave).padStart(2, '0')} · BEST SCORE ${record.score.toLocaleString()}`);
  }
  function updateDifficultyMenu() {
    const easy = game.state.difficulty === 'easy', custom = game.state.difficulty === 'custom';
    ui.difficulty.value = custom ? 'custom' : easy ? 'easy' : 'survival';
    document.body.dataset.difficulty = ui.difficulty.value;
    text(ui['difficulty-help'], custom ? 'Play your five chosen waves with your starting body length and upgrades. Edit the enemies and loadout in Custom Waves. No timed upgrade choices appear.'
      : easy ? 'Easy starts fully upgraded with 10 little worms. Only bosses spawn, with no timed upgrade choices. Digging ground heals your worm. Clear a wave to skip straight to the next boss wave.'
      : 'Survive enemy waves and earn an upgrade every 30 seconds.');
    ui['survival-briefing'].hidden = easy || custom; ui['easy-briefing'].hidden = !easy;
    ui['custom-briefing'].hidden = !custom; ui['custom-open'].hidden = !custom;
    text(ui['mini-description'], custom ? 'This is a preview. Set your Mini Worm starting upgrade level in Custom Waves to choose how many helpers join you.'
      : easy ? 'This is a preview. Easy starts with 10 little worms using this look.'
      : 'This is a preview. Choose the Mini Worm survival upgrade to add one helper, up to 10.');
    showRecord();
  }
  function syncCustomization() {
    const customization = game.state.customization;
    for (const prefix of ['', 'mini-']) {
      const look = prefix ? customization.mini : customization;
      for (const field of ['hat', 'trail']) ui[`${prefix}${field}`].value = look[field];
      ui[`${prefix}trail-symbol`].value = look.trailSymbol;
      ui[`${prefix}trail-symbol-field`].hidden = look.trail !== 'custom';
    }
    ui['mini-skin'].value = customization.mini.skin;
  }
  function updateCustomizationPreview() {
    const showing = game.state.mode === 'ready' && menuTab === 'customize' && !failed;
    renderer.previewCustomization = showing ? editingMini ? 'mini' : 'worm' : null;
    if (!showing) { renderer.setCustomizationPreviewRect(null); return; }
    const slot = ui['customize-preview'].getBoundingClientRect(), bounds = canvas.getBoundingClientRect();
    renderer.setCustomizationPreviewRect({ left: slot.left - bounds.left, top: slot.top - bounds.top, width: slot.width, height: slot.height });
  }
  function renderCustomizationPreview() { updateCustomizationPreview(); renderer.render(game.state, 0); }
  function changeCustomization(partial) {
    if (game.state.mode !== 'ready' || !game.setCustomization(partial)) return;
    clearInput(); syncCustomization();
    if (storage) try { storage.setItem(CUSTOMIZATION_KEY, JSON.stringify(game.state.customization)); }
    catch (error) { console.info('[rain-arena:worm] Could not save worm customization:', error.message); }
    renderCustomizationPreview();
  }
  function showMiniEditor(show, focus = true) {
    if (game.state.mode !== 'ready') return;
    editingMini = show; game.setMiniPreview(show); clearInput();
    ui['customize-main'].hidden = show; ui['customize-mini'].hidden = !show;
    ui['mini-open'].setAttribute('aria-expanded', String(show));
    text(ui['preview-title'], show ? 'LITTLE WORM / LIVE PREVIEW' : 'YOUR WORM / LIVE PREVIEW');
    const helperNote = game.state.difficulty === 'custom' ? 'Choose your number of helpers in the Custom Waves starting upgrades. This is a preview.'
      : game.state.difficulty === 'easy' ? 'Easy starts with 10 helpers. This preview adds no helpers before you play.'
        : 'Your helper arrives when you choose the Mini Worm upgrade. This preview adds no helpers.';
    text(ui['preview-note'], show ? helperNote : 'Hats and trails change your look. Your worm keeps its normal abilities.');
    ui['customize-preview'].setAttribute('aria-label', show ? 'Live preview of your customized little worm' : 'Live preview of your customized worm');
    renderCustomizationPreview();
    if (focus) ui[show ? 'mini-skin' : 'mini-open'].focus({ preventScroll: true });
  }
  function showMenuTab(name, focus = true) {
    if (game.state.mode !== 'ready') return;
    menuTab = name; clearInput();
    for (const tab of MENU_TABS) {
      ui[`tab-${tab}`].setAttribute('aria-selected', String(tab === name));
      ui[`tab-${tab}`].setAttribute('tabindex', tab === name ? '0' : '-1');
      ui[`panel-${tab}`].hidden = tab !== name;
    }
    if (name !== 'customize') showMiniEditor(false, false);
    else renderCustomizationPreview();
    if (name === 'custom') renderCustomEditor();
    if (focus) ui[`tab-${name}`].focus({ preventScroll: true });
  }
  function customStatus(message, error = false, focus = false) {
    ui['custom-status'].setAttribute('role', error ? 'alert' : 'status');
    ui['custom-status'].dataset.error = String(error); text(ui['custom-status'], message);
    if (focus) ui['custom-status'].focus();
  }
  const sumLevels = upgrades => CUSTOM_UPGRADES.reduce((sum, entry) => sum + (Number.isFinite(upgrades?.[entry.id]) ? upgrades[entry.id] : 0), 0);
  const waveTotal = wave => Object.values(wave).reduce((sum, count) => sum + (Number.isFinite(count) ? count : 0), 0);
  const startingSegments = setup => Math.min(WORM_CUSTOM_MAX_SEGMENTS, setup.segments + (setup.upgrades.length || 0) * 2);
  const validSegmentCount = value => Number.isSafeInteger(value) && value >= 1 && value <= WORM_CUSTOM_MAX_SEGMENTS;
  function syncSegmentControls(raw) {
    const value = raw === '' ? NaN : Number(raw);
    ui['custom-segments'].value = raw === '' ? '' : String(raw);
    numberValidity(ui['custom-segments']);
    if (validSegmentCount(value)) lastValidSegments = value;
    ui['custom-segments-range'].value = String(lastValidSegments);
    ui['custom-segments-range'].setAttribute('aria-valuetext', `${lastValidSegments} starting segments`);
    ui['custom-segments-minus'].disabled = lastValidSegments <= 1;
    ui['custom-segments-plus'].disabled = lastValidSegments >= WORM_CUSTOM_MAX_SEGMENTS;
    updateCustomTotals();
  }
  function setCustomSegments(raw) {
    const total = raw === '' ? NaN : Number(raw);
    if (validSegmentCount(total)) {
      // Old saves may carry a length upgrade with a health bonus. Keep that bonus
      // where possible while exposing one exact total, rather than adding it twice.
      const legacyLevel = Math.min(customDraft.upgrades.length || 0, Math.floor((total - 1) / 2));
      customDraft.upgrades.length = legacyLevel;
      customDraft.segments = total - legacyLevel * 2;
    } else customDraft.segments = total;
    syncSegmentControls(raw);
  }
  function updateCustomTotals() {
    const total = waveTotal(customDraft.waves[customWave]);
    text(ui['custom-wave-total'], `WAVE ${customWave + 1} · ${total} / ${WORM_CUSTOM_MAX_WAVE_ENEMIES} ENEMIES`);
    ui['custom-wave-total'].dataset.invalid = String(total < 1 || total > WORM_CUSTOM_MAX_WAVE_ENEMIES);
    text(ui['custom-upgrade-total'], `${sumLevels(customDraft.upgrades)} / ${CUSTOM_UPGRADE_LIMIT} STARTING UPGRADE LEVELS`);
    const bodyValid = validSegmentCount(customDraft.segments);
    text(ui['custom-body-total'], bodyValid ? `STARTING BODY ${startingSegments(customDraft)} SEGMENTS` : 'Enter a whole starting segment count from 1 to 100.');
    ui['custom-body-total'].dataset.invalid = String(!bodyValid);
    waveTabs.forEach((tab, index) => tab.setAttribute('aria-label', `Wave ${index + 1}, ${waveTotal(customDraft.waves[index])} enemies`));
  }
  function numberValidity(input) {
    const value = input.value === '' ? NaN : Number(input.value);
    input.setAttribute('aria-invalid', String(!Number.isSafeInteger(value) || value < Number(input.min) || value > Number(input.max)));
    return value;
  }
  function showCustomWave(index, focus = false) {
    customWave = index;
    waveTabs.forEach((tab, number) => {
      tab.setAttribute('aria-selected', String(number === index)); tab.setAttribute('tabindex', number === index ? '0' : '-1');
    });
    ui['custom-wave-panel'].setAttribute('aria-labelledby', `worm-custom-wave-${index + 1}`);
    for (const [id, input] of enemyControls) {
      const count = customDraft.waves[index][id]; input.value = Number.isFinite(count) ? String(count) : '';
      input.setAttribute('aria-label', `${WORM_CUSTOM_ENEMIES.find(entry => entry.id === id).name}, wave ${index + 1}`);
      numberValidity(input);
    }
    updateCustomTotals(); if (focus) waveTabs[index].focus({ preventScroll: true });
  }
  function renderCustomEditor() {
    ui['custom-name'].value = customDraft.name;
    const count = validSegmentCount(customDraft.segments) ? startingSegments(customDraft) : customDraft.segments;
    syncSegmentControls(Number.isFinite(count) ? String(count) : '');
    for (const [id, input] of upgradeControls) {
      const level = customDraft.upgrades[id]; input.value = Number.isFinite(level) ? String(level) : ''; numberValidity(input);
    }
    showCustomWave(customWave);
  }
  function refreshCustomSaves(name = '') {
    options(ui['custom-saved'], [{ id: '', name: customSaves.length ? 'Choose a saved set' : 'No saved sets yet' }, ...customSaves.map(setup => ({ id: setup.name, name: setup.name }))]);
    ui['custom-saved'].value = customSaves.some(setup => setup.name === name) ? name : '';
    const selected = ui['custom-saved'].value !== '';
    ui['custom-load'].disabled = !selected; ui['custom-delete'].disabled = !selected;
  }
  function loadCustomSave() {
    const setup = customSaves.find(saved => saved.name === ui['custom-saved'].value);
    if (!setup) return;
    customDraft = validateWormCustomSetup(setup); customWave = 0; renderCustomEditor();
    ui['custom-load'].disabled = false; ui['custom-delete'].disabled = false;
    customStatus(`Loaded “${setup.name}”. Edit it, save it, or play your five waves.`);
  }
  function initializeCustomEditor() {
    Object.assign(ui['custom-segments'], { min: '1', max: String(WORM_CUSTOM_MAX_SEGMENTS), step: '1' });
    Object.assign(ui['custom-segments-range'], { min: '1', max: String(WORM_CUSTOM_MAX_SEGMENTS), step: '1' });
    for (let index = 0; index < WORM_CUSTOM_WAVE_COUNT; index++) {
      const tab = document.createElement('button'); tab.type = 'button'; tab.id = `worm-custom-wave-${index + 1}`;
      tab.textContent = `WAVE ${index + 1}`; tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', 'worm-custom-wave-panel');
      listen(tab, 'click', () => showCustomWave(index, true));
      listen(tab, 'keydown', event => {
        const key = event.key || event.code;
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key) || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const next = key === 'Home' ? 0 : key === 'End' ? WORM_CUSTOM_WAVE_COUNT - 1
          : (index + (key === 'ArrowRight' ? 1 : -1) + WORM_CUSTOM_WAVE_COUNT) % WORM_CUSTOM_WAVE_COUNT;
        showCustomWave(next, true);
      });
      waveTabs.push(tab);
    }
    ui['custom-wave-tabs'].replaceChildren(...waveTabs);
    function numberControl(entry, type, max) {
      const label = document.createElement('label'), title = document.createElement('span'), input = document.createElement('input');
      input.id = `worm-custom-${type}-${entry.id}`; input.type = 'number'; input.min = '0'; input.max = String(max); input.step = '1'; input.inputMode = 'numeric';
      title.textContent = `${entry.name}${entry.boss ? ' · BOSS' : type === 'upgrade' ? ` · MAX ${max}` : ''}`;
      label.htmlFor = input.id; input.setAttribute('aria-describedby', type === 'enemy' ? 'worm-custom-wave-total' : 'worm-custom-upgrade-total');
      label.append(title, input);
      listen(input, 'input', () => {
        const value = numberValidity(input);
        if (type === 'enemy') customDraft.waves[customWave][entry.id] = value;
        else customDraft.upgrades[entry.id] = value;
        updateCustomTotals();
      });
      (type === 'enemy' ? enemyControls : upgradeControls).set(entry.id, input); return label;
    }
    ui['custom-enemies'].replaceChildren(...WORM_CUSTOM_ENEMIES.map(entry => numberControl(entry, 'enemy', WORM_CUSTOM_MAX_COUNT)));
    ui['custom-upgrades'].replaceChildren(...CUSTOM_UPGRADES.map(entry => numberControl(entry, 'upgrade', entry.maxLevel)));
    try { customSaves = readWormCustomSaves(storage); }
    catch (error) { customStatus(error.message, true); }
    refreshCustomSaves(); renderCustomEditor();
  }
  function saveCustomDraft() {
    try {
      const setup = validateWormCustomSetup(customDraft);
      customSaves = saveWormCustomSetup(storage, setup); customDraft = setup;
      refreshCustomSaves(setup.name); renderCustomEditor(); customStatus(`Saved “${setup.name}” on this device.`);
    } catch (error) { customStatus(error.message, true, true); }
  }
  function returnToCustomEditor() {
    if (game.state.difficulty !== 'custom') return;
    const setup = validateWormCustomSetup(game.state.customSetup);
    if (!game.returnToMenu()) return;
    customDraft = setup; clearInput(); previous = performance.now(); lastHud = -Infinity;
    syncMode(); updateHud(); showMenuTab('custom'); customStatus('Edit your waves, load a saved set, or play again.');
    ui['custom-name'].focus();
  }
  function updateRecord() {
    if (game.state.difficulty === 'custom') return;
    const easy = game.state.difficulty === 'easy', record = records[easy ? 'easy' : 'survival'];
    if (game.state.wave <= record.wave && game.state.score <= record.score) return;
    record.wave = Math.max(record.wave, game.state.wave);
    record.score = Math.max(record.score, Math.floor(game.state.score));
    if (storage) try { storage.setItem(easy ? EASY_RECORD_KEY : RECORD_KEY, JSON.stringify(record)); }
    catch (error) { console.info('[rain-arena:worm] Could not save local record:', error.message); storage = null; }
  }
  function chooseUpgrade(id) {
    if (game.state.mode !== 'upgrade' || !game.chooseUpgrade(id)) return false;
    clearInput(); previous = performance.now(); lastHud = -Infinity;
    syncMode(); updateHud(); canvas.focus({ preventScroll: true }); return true;
  }
  function renderUpgrades() {
    const levels = game.state.upgrades?.levels || {};
    const buttons = (game.state.upgrades?.offered || []).map((id, index) => {
      const entry = WORM_UPGRADE_CATALOG.find(upgrade => upgrade.id === id);
      if (!entry) throw new Error(`Worm Mode received an unknown upgrade: ${id}`);
      const button = document.createElement('button'); button.className = 'worm-upgrade-card'; button.dataset.upgrade = id;
      const title = document.createElement('strong'), description = document.createElement('span'), level = document.createElement('small');
      title.textContent = entry.name; description.textContent = entry.description;
      level.textContent = entry.id === 'repair' ? `${index + 1} · FIELD REPAIR`
        : `${index + 1} · INSTALL LEVEL ${(levels[id] || 0) + 1}${Number.isFinite(entry.maxLevel) ? ` / ${entry.maxLevel}` : ''}`;
      button.append(title, description, level);
      button.addEventListener('click', () => chooseUpgrade(id)); return button;
    });
    if (!buttons.length) throw new Error('Worm Mode has no available upgrade choices.');
    ui['upgrade-options'].replaceChildren(...buttons); buttons[0].focus({ preventScroll: true });
  }
  function syncMode() {
    const state = game.state, mode = failed ? 'error' : state.mode;
    if (lastMode === mode) return;
    lastMode = mode; document.body.dataset.state = mode;
    ui.overlay.hidden = mode === 'playing';
    for (const name of ['ready', 'paused', 'dead', 'error', 'upgrade', 'complete']) ui[name].hidden = name !== mode;
    ui.hud.hidden = mode === 'ready' || mode === 'error';
    ui.pause.hidden = ['ready', 'dead', 'error', 'upgrade', 'complete'].includes(mode);
    ui.pause.setAttribute('aria-label', mode === 'paused' ? 'Resume Worm Mode' : 'Pause Worm Mode');
    ui.pause.innerHTML = `${mode === 'paused' ? 'RESUME' : 'PAUSE'} <kbd>ESC</kbd>`;
    ui['play-controls'].hidden = mode !== 'playing';
    const custom = state.difficulty === 'custom';
    ui['custom-edit-paused'].hidden = !custom; ui['custom-edit-dead'].hidden = !custom;
    text(ui.retry, custom ? 'RETRY YOUR FIVE WAVES' : 'BUILD ANOTHER WORM');
    if (mode !== 'playing') clearInput();
    if (mode === 'ready') updateDifficultyMenu();
    if (mode === 'dead') {
      updateRecord();
      text(ui.result, `You survived ${wormTime(state.time)} and dismantled ${state.kills || 0} enemies. The next worm is waiting.`);
      text(ui['result-wave'], String(state.wave).padStart(2, '0'));
      text(ui['result-score'], Math.floor(state.score).toLocaleString());
      ui.retry.focus({ preventScroll: true });
    } else if (mode === 'complete') {
      text(ui['complete-result'], `You cleared “${state.customSetup.name}” in ${wormTime(state.time)} with ${Math.floor(state.score).toLocaleString()} points.`);
      ui['custom-retry'].focus({ preventScroll: true });
    } else if (mode === 'paused') ui.resume.focus({ preventScroll: true });
    else if (mode === 'upgrade') renderUpgrades();
  }
  function updateHud() {
    const state = game.state, player = state.player;
    const custom = state.difficulty === 'custom';
    text(ui.wave, custom ? `${Math.max(1, state.wave)} / ${WORM_CUSTOM_WAVE_COUNT}` : String(state.wave).padStart(2, '0'));
    text(ui.score, String(Math.floor(state.score)).padStart(6, '0'));
    text(ui.time, wormTime(state.time));
    ui.health.max = player.maxHp; ui.health.value = Math.max(0, player.hp);
    ui.health.dataset.low = String(player.hp < player.maxHp * .3);
    text(ui['health-label'], `${Math.ceil(Math.max(0, player.hp))} / ${player.maxHp}`);
    ui.energy.max = player.maxEnergy || 100;
    ui.energy.value = Math.max(0, Math.min(ui.energy.max, player.energy));
    const easy = state.difficulty === 'easy';
    const phase = state.nextWaveIn > 0 ? `${easy ? 'BOSS ' : ''}WAVE CLEARED · NEXT ${easy ? 'BOSS ' : ''}WAVE IN ${Math.ceil(state.nextWaveIn)}s`
      : `${Math.max(0, state.waveRemaining || 0)} ${easy ? 'BOSSES' : 'ENEMIES'} REMAINING`;
    const threat = state.wave >= 8 ? ' · WATCH FOR BOMB WARNINGS' : state.wave >= 5 ? ' · TANKS IN THE FIELD' : state.wave >= 3 ? ' · ARMED ROBOTS INBOUND' : '';
    text(ui.status, custom ? `CUSTOM MODE · ${state.mode === 'complete' ? 'FIVE WAVES CLEARED' : state.mode === 'paused' ? 'BATTLEFIELD PAUSED' : phase}`
      : easy ? `EASY MODE · ${state.mode === 'paused' ? 'BATTLEFIELD PAUSED' : phase}`
      : state.mode === 'upgrade' ? 'TIME PAUSED · CHOOSE AN UPGRADE'
        : state.mode === 'paused' ? 'BATTLEFIELD PAUSED' : phase + (state.nextWaveIn > 0 ? '' : threat));
    const loadout = custom ? CUSTOM_UPGRADES.filter(entry => state.customSetup.upgrades[entry.id] > 0)
      .map(entry => `${entry.name} ${state.customSetup.upgrades[entry.id]}`).join(' · ') : '';
    text(ui['upgrade-next'], custom ? `STARTING BODY ${startingSegments(state.customSetup)} SEGMENTS · LOADOUT ${sumLevels(state.customSetup.upgrades)} / ${CUSTOM_UPGRADE_LIMIT} · ${loadout || 'No starting upgrades'}`
      : easy ? 'ALL UPGRADES MAXED' : state.mode === 'upgrade' ? 'SURVIVAL REWARD READY'
        : `UPGRADE IN ${Math.max(0, Math.ceil((state.upgrades?.nextAt ?? 30) - state.time))}s`);
    const miniCount = state.companions?.length || 0;
    ui['mini-count'].hidden = miniCount === 0;
    text(ui['mini-count'], `LITTLE WORMS ${miniCount} / 10`);
    const bosses = state.enemies.filter(enemy => enemy.boss && !enemy.dead && enemy.hp > 0);
    const boss = bosses[0];
    ui['boss-hud'].hidden = !boss || !['playing', 'paused'].includes(state.mode);
    if (boss) {
      const percent = Math.max(0, Math.min(100, Math.ceil(boss.hp / boss.maxHp * 100)));
      text(ui['boss-name'], `${boss.name.toUpperCase()}${bosses.length > 1 ? ` + ${bosses.length - 1}` : ''}`);
      text(ui['boss-health'], `${percent}%`); ui['boss-meter'].value = percent;
    }
    ui.boost.setAttribute('aria-pressed', String(Boolean(player.boosting)));
  }
  function start() {
    if (game.state.difficulty === 'custom') {
      try {
        const setup = validateWormCustomSetup(customDraft);
        if (!game.setCustomSetup(setup)) throw new Error('Return to the Custom Waves editor before changing a run.');
        customDraft = setup;
      } catch (error) {
        showMenuTab('custom'); customStatus(error.message, true, true); return;
      }
    }
    clearInput(); game.setMiniPreview(false); game.start(); updateCustomizationPreview(); previous = performance.now(); lastHud = -Infinity;
    syncMode(); updateHud(); canvas.focus({ preventScroll: true });
  }
  function pause() {
    if (!['playing', 'paused'].includes(game.state.mode) || failed) return;
    clearInput(); game.pause(); previous = performance.now(); syncMode(); updateHud();
    if (game.state.mode === 'playing') canvas.focus({ preventScroll: true });
  }
  function suspend() { if (game.state.mode === 'playing') pause(); else clearInput(); }
  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  }
  function showFailure(error) {
    if (failed) return;
    failed = true; clearInput(); cancelAnimationFrame(frameId);
    console.error('[rain-arena:worm] The game stopped:', error);
    text(ui['error-message'], 'Worm Mode could not continue. Reload to rebuild the battlefield, or return to the mode menu.');
    syncMode(); ui.reload.focus({ preventScroll: true });
  }
  function frame(now) {
    if (destroyed || failed) return;
    try {
      const dt = Math.max(0, Math.min(.05, (now - previous) / 1000)); previous = now;
      const input = wormKeyboardInput(keys);
      input.boost ||= boostPointers.size > 0;
      if (pointer && input.x === 0 && input.y === 0) input.target = renderer.screenToWorld(pointer.x, pointer.y);
      game.update(dt, input);
      game.drainEvents();
      updateCustomizationPreview(); renderer.render(game.state, dt);
      syncMode();
      if (now - lastHud >= 100) { updateHud(); lastHud = now; }
      frameId = requestAnimationFrame(frame);
    } catch (error) { showFailure(error); }
  }
  listen(ui.start, 'click', start); listen(ui.retry, 'click', start); listen(ui['custom-retry'], 'click', start);
  listen(ui.pause, 'click', pause); listen(ui.resume, 'click', pause);
  listen(ui.difficulty, 'change', () => {
    if (game.state.mode !== 'ready' || !game.setDifficulty(ui.difficulty.value)) return;
    clearInput(); updateDifficultyMenu(); updateHud(); renderCustomizationPreview();
  });
  for (const name of MENU_TABS) {
    listen(ui[`tab-${name}`], 'click', () => showMenuTab(name));
    listen(ui[`tab-${name}`], 'keydown', event => {
      const key = event.key || event.code;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key) || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      const next = (MENU_TABS.indexOf(name) + (key === 'ArrowRight' ? 1 : -1) + MENU_TABS.length) % MENU_TABS.length;
      showMenuTab(key === 'Home' ? MENU_TABS[0] : key === 'End' ? MENU_TABS.at(-1) : MENU_TABS[next]);
    });
  }
  listen(ui['customize-link'], 'click', () => showMenuTab('customize'));
  listen(ui['custom-open'], 'click', () => showMenuTab('custom'));
  listen(ui['custom-name'], 'input', () => { customDraft.name = ui['custom-name'].value; });
  for (const event of ['input', 'change']) {
    listen(ui['custom-segments'], event, () => setCustomSegments(ui['custom-segments'].value));
    listen(ui['custom-segments-range'], event, () => setCustomSegments(ui['custom-segments-range'].value));
  }
  listen(ui['custom-segments-minus'], 'click', () => setCustomSegments(Math.max(1, lastValidSegments - 1)));
  listen(ui['custom-segments-plus'], 'click', () => setCustomSegments(Math.min(WORM_CUSTOM_MAX_SEGMENTS, lastValidSegments + 1)));
  listen(ui['custom-save'], 'click', saveCustomDraft);
  listen(ui['custom-saved'], 'change', () => {
    const selected = ui['custom-saved'].value !== '';
    ui['custom-load'].disabled = !selected; ui['custom-delete'].disabled = !selected;
  });
  listen(ui['custom-load'], 'click', loadCustomSave);
  listen(ui['custom-delete'], 'click', () => {
    const name = ui['custom-saved'].value; if (!name) return;
    try { customSaves = removeWormCustomSetup(storage, name); refreshCustomSaves(); customStatus(`Deleted “${name}” from this device. Your draft is still available.`); }
    catch (error) { customStatus(error.message, true, true); }
  });
  listen(ui['custom-play'], 'click', () => {
    if (game.state.mode !== 'ready' || !game.setDifficulty('custom')) return;
    updateDifficultyMenu(); start();
  });
  for (const mode of ['paused', 'dead', 'complete']) listen(ui[`custom-edit-${mode}`], 'click', returnToCustomEditor);
  listen(ui['customize-play'], 'click', () => { showMenuTab('play', false); ui.start.focus({ preventScroll: true }); });
  listen(ui['mini-open'], 'click', () => showMiniEditor(true));
  listen(ui['mini-back'], 'click', () => showMiniEditor(false));
  for (const prefix of ['', 'mini-']) {
    for (const field of ['hat', 'trail', 'trailSymbol']) {
      const control = ui[`${prefix}${field === 'trailSymbol' ? 'trail-symbol' : field}`];
      listen(control, field === 'trailSymbol' ? 'input' : 'change', () => {
        const partial = { [field]: control.value };
        changeCustomization(prefix ? { mini: partial } : partial);
      });
    }
  }
  listen(ui['mini-skin'], 'change', () => changeCustomization({ mini: { skin: ui['mini-skin'].value } }));
  listen(ui.skin, 'change', () => {
    if (!['ready', 'dead'].includes(game.state.mode)) return;
    showSkin(ui.skin.value);
    if (storage) try { storage.setItem(SKIN_KEY, selectedSkin); }
    catch (error) { console.info('[rain-arena:worm] Could not save worm skin:', error.message); }
    renderCustomizationPreview();
  });
  listen(ui.upgrade, 'keydown', event => {
    if (event.key !== 'Tab' && event.code !== 'Tab') return;
    const buttons = [...ui['upgrade-options'].querySelectorAll('button')], first = buttons[0], last = buttons.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  });
  listen(ui.reload, 'click', () => location.reload());
  listen(window, 'keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target?.closest?.('input,select,textarea')) return;
    if (game.state.mode === 'upgrade') {
      const index = ({ Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 })[event.code];
      if (index !== undefined && !event.repeat) {
        const id = game.state.upgrades?.offered?.[index];
        if (id) { event.preventDefault(); chooseUpgrade(id); }
      } else if (event.code === 'Escape' || event.code === 'KeyP') event.preventDefault();
      return;
    }
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) pause(); event.preventDefault(); return;
    }
    if (game.state.mode !== 'playing' || !CONTROL_KEYS.has(event.code)) return;
    if (event.target?.closest?.('button,a,input,select,textarea')) return;
    event.preventDefault(); keys.add(event.code);
  });
  listen(window, 'keyup', event => { keys.delete(event.code); });
  listen(canvas, 'pointerdown', event => {
    if (game.state.mode !== 'playing' || event.button !== 0) return;
    event.preventDefault(); canvas.focus({ preventScroll: true });
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  listen(canvas, 'pointermove', event => {
    if (pointer?.id === event.pointerId) { pointer.x = event.clientX; pointer.y = event.clientY; }
  });
  function releasePointer(event) { if (pointer?.id === event.pointerId) pointer = null; boostPointers.delete(event.pointerId); }
  listen(window, 'pointerup', releasePointer); listen(window, 'pointercancel', releasePointer);
  listen(canvas, 'lostpointercapture', releasePointer);
  listen(canvas, 'contextmenu', event => event.preventDefault());
  listen(ui.boost, 'pointerdown', event => {
    if (game.state.mode !== 'playing') return;
    event.preventDefault(); boostPointers.add(event.pointerId); ui.boost.setPointerCapture(event.pointerId);
  });
  listen(ui.boost, 'lostpointercapture', event => boostPointers.delete(event.pointerId));
  listen(ui.boost, 'keydown', event => {
    if (game.state.mode === 'playing' && ['Space', 'Enter'].includes(event.code)) {
      event.preventDefault(); keys.add('Space');
    }
  });
  listen(ui.boost, 'keyup', event => {
    if (['Space', 'Enter'].includes(event.code)) { event.preventDefault(); keys.delete('Space'); }
  });
  listen(window, 'blur', suspend);
  listen(document, 'visibilitychange', () => { if (document.hidden) suspend(); });
  listen(window, 'resize', () => { try { resize(); } catch (error) { showFailure(error); } });
  listen(window, 'pagehide', event => {
    updateRecord();
    // The browser freezes RAF for its back-forward cache. Keep the canvas and
    // controls alive so returning restores a paused game that can be resumed.
    if (event.persisted) { suspend(); return; }
    destroyed = true; clearInput(); cancelAnimationFrame(frameId);
    for (const remove of listeners) remove(); renderer.destroy();
  });
  initializeCustomEditor(); resize(); syncMode(); updateHud(); showMenuTab('play', false); renderer.render(game.state, 0);
  frameId = requestAnimationFrame(frame);
  return { game, renderer, start, pause };
}

if (typeof document !== 'undefined' && document.getElementById('worm-canvas')) {
  try { bootWormMode(); }
  catch (error) {
    console.error('[rain-arena:worm] Startup failed:', error);
    document.body.dataset.state = 'error';
    for (const name of ['ready', 'paused', 'dead', 'upgrade', 'complete']) document.getElementById(`worm-${name}`).hidden = true;
    document.getElementById('worm-overlay').hidden = false;
    document.getElementById('worm-error').hidden = false;
    document.getElementById('worm-reload').addEventListener('click', () => location.reload());
  }
}
