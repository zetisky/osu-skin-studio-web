// Main controller for osu! Skin Studio Web.
// Connects state, IndexedDB library, ZIP/.osk import & export, live previews,
// Recolor Studio, Number Generator, Playfield Border, HUD Layout Editor, and skin.ini.

import { parseZip, buildZip } from './zip.js';
import {
  SLOTS,
  SLOT_BY_KEY,
  SLOT_GROUPS,
  SOUND_KEYS,
  CURSOR_KEYS,
  IMG_EXT,
  SND_EXT,
  HIDEABLE,
  HIDE_FILES,
  DEFAULT_HIDDEN,
  HUD_TYPES,
  shortType,
  anchorFracs,
  defaultBorder,
  defaultHudLayout,
  defaultSkinIni,
  transparentPngBlob,
  groupFileMap,
  pickPreviewFile,
  pickPreviewAudio,
  slotFor,
  splitStemExt,
  isHdName,
  fieldsFromIni,
  applyFields,
  patchIni,
  rgbToHex,
  hexToRgb,
  safeFileName,
  formatBytes,
} from './core.js';
import {
  saveSkinToLibrary,
  listLibrarySkins,
  loadSkinFiles,
  deleteLibrarySkin,
  saveCursorPreset,
  listCursorPresets,
  loadCursorPresetFiles,
  deleteCursorPreset,
  saveWip,
  listWips,
  loadWip,
  deleteWip,
  getSetting,
  setSetting,
  readDroppedItems,
  readFileListAsMap,
} from './storage.js';
import { createStarterSkin } from './defaults.js';
import {
  MODE_LABELS,
  PATTERN_LABELS,
  blobToCanvas,
  recolorCanvas,
  scaleCanvas,
  recolorBlobMap,
} from './imaging.js';
import {
  getAvailableFonts,
  loadCustomFont,
  renderNumberPreviewCanvas,
  generateNumberFiles,
} from './numbergen.js';
import { paintBorderPreview, renderBorderPngBlob } from './border.js';
import { AudioPlayer } from './audio.js';
import {
  SpriteCache,
  renderHitCircleInspector,
  GameplayScenePreview,
  DEMO_DURATION_MS,
  drawDigitString,
  renderSkinCompositeThumbnail,
} from './preview.js';
import { HudLayoutEditor } from './hud_editor.js';

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);

function showToast(msg, isError = false) {
  const container = $('toastContainer');
  const el = document.createElement('div');
  el.className = `toast${isError ? ' error' : ''}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function makeObjectUrlManager() {
  const urls = [];
  return {
    create(blob) {
      const u = URL.createObjectURL(blob);
      urls.push(u);
      return u;
    },
    clear() {
      while (urls.length) URL.revokeObjectURL(urls.pop());
    },
  };
}

// --------------------------------------------------------------------------
// App State
// --------------------------------------------------------------------------
const state = {
  project: {
    id: null,
    name: 'Neon Studio Starter',
    files: new Map(), // lowercase filename -> Blob
    skinIni: defaultSkinIni('Neon Studio Starter', 'osu! Skin Studio Web'),
    hidden: new Set(DEFAULT_HIDDEN),
    border: defaultBorder(),
    hudLayout: defaultHudLayout(),
    hudLayoutEnabled: false,
  },
  iniFields: null,
  inspectorComboIdx: 0,
  approachScale: 1.45,
  dirty: false,
  librarySkins: [],
  libraryCursors: [],
  activePickerSlot: null,
  activeSoundSwapMode: null, // 'all' | 'hitsounds' | null
  pendingReplaceTarget: null,
  recolorState: {
    slotKey: null,
    srcCanvas: null,
    mode: 'tint',
    pattern: 'solid',
    colors: [[255, 102, 170]],
    weights: [1],
    angle: 45,
    strength: 1.0,
    detail: 1.0,
    scale: 1.0,
  },
  partialSkinId: null,
};

const audio = new AudioPlayer();
const spriteCache = new SpriteCache();
const slotUrls = makeObjectUrlManager();
const fileTableUrls = makeObjectUrlManager();
const pickerUrls = makeObjectUrlManager();

let scenePreview = null;
let fullPreview = null;
let hudEditor = null;
let rawIniSyncLock = false;
let dynamicStyleTag = null;
let previewScrubbing = false;

const previewOpts = {
  cs: 4.0,
  ar: 9.0,
  dim: 0.8,
  showHud: true,
  mode: 'auto',
  autoSounds: false,
  mods: { hd: false, hr: false, dt: false },
  bgImage: null,
};

function fmtTimeMs(ms) {
  const sec = Math.max(0, ms) / 1000;
  const whole = Math.floor(sec);
  const tenths = Math.floor((sec - whole) * 10);
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

function getPreviewHitSounds() {
  const groups = groupFileMap(state.project.files);
  const hs = groups.get('hitsounds');
  const cbGroup = groups.get('combobreak');
  const find = (map, re) => {
    if (!map) return null;
    for (const [name, blob] of map.entries()) {
      if (re.test(name)) return blob;
    }
    return null;
  };
  const normal = find(hs, /normal-hitnormal\./) || (hs ? pickPreviewAudio('hitsounds', hs)?.blob : null) || null;
  const clap = find(hs, /normal-hitclap\./) || normal;
  const tick = find(hs, /normal-slidertick\./) || normal;
  const combobreak = cbGroup ? pickPreviewAudio('combobreak', cbGroup)?.blob || null : null;
  return { normal, clap, tick, combobreak };
}

function updateResolutionBadge() {
  const stats = spriteCache.getResolutionStats();
  const isHd = stats.mode === 'hd';
  $('btnResHd')?.classList.toggle('active', isHd);
  $('btnResSd')?.classList.toggle('active', !isHd);
  const inspBtn = $('btnInspectorRes');
  if (inspBtn) {
    inspBtn.textContent = isHd ? '@2x' : '1x';
    inspBtn.title = isHd
      ? 'Mostrando HD (@2x) — clique para alternar para SD (1x)'
      : 'Mostrando SD (1x) — clique para alternar para HD (@2x)';
  }
  const pill = $('previewResInfo');
  if (pill) {
    pill.textContent = isHd
      ? `HD: ${stats.usingHd} @2x · ${stats.usingSd} 1x`
      : `SD: ${stats.usingSd} 1x · ${stats.usingHd} @2x`;
  }
}

function applyResolutionMode(mode) {
  const next = mode === 'sd' ? 'sd' : 'hd';
  previewOpts.resMode = next;
  spriteCache.setResolutionMode(next);
  updateResolutionBadge();
  refreshInspector();
  refreshOverlapStrips();
  if (scenePreview) scenePreview.render();
  if (fullPreview) fullPreview.render();
}

function syncPreviewOptionsToEngines() {
  const isPlay = previewOpts.mode === 'play';
  if (scenePreview) scenePreview.setOptions({ ...previewOpts, mods: { ...previewOpts.mods } });
  if (fullPreview) fullPreview.setOptions({ ...previewOpts, mods: { ...previewOpts.mods } });
  $('fullPreviewCanvas')?.classList.toggle('interactive-play', isPlay);
  $('scenePreviewCanvas')?.classList.toggle('interactive-play', isPlay);
  $('btnModeAuto')?.classList.toggle('active', !isPlay);
  $('btnModePlay')?.classList.toggle('active', isPlay);
  $('chkInteractiveMode').checked = isPlay;
  $('chkShowHud').checked = previewOpts.showHud;
  $('fullShowHud').checked = previewOpts.showHud;
  $('fullAutoSounds').checked = previewOpts.autoSounds;
  $('fullCs').value = previewOpts.cs;
  $('fullCsVal').textContent = previewOpts.cs.toFixed(1);
  $('csScaleSlider').value = previewOpts.cs;
  $('csScaleVal').textContent = previewOpts.cs.toFixed(1);
  $('fullAr').value = previewOpts.ar;
  $('fullArVal').textContent = previewOpts.ar.toFixed(1);
  $('fullDim').value = Math.round(previewOpts.dim * 100);
  $('fullDimVal').textContent = `${Math.round(previewOpts.dim * 100)}%`;
  $('modHd')?.classList.toggle('active', previewOpts.mods.hd);
  $('modHr')?.classList.toggle('active', previewOpts.mods.hr);
  $('modDt')?.classList.toggle('active', previewOpts.mods.dt);
}

function switchTab(tabName) {
  document.querySelectorAll('.nav-item').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });
  const shell = document.querySelector('.app-shell');
  const isPreview = tabName === 'preview';
  shell?.classList.toggle('preview-wide', isPreview);

  if (isPreview) {
    if (scenePreview && fullPreview) {
      fullPreview.seekMs(scenePreview.timeMs);
      fullPreview.setPlaying(scenePreview.playing);
      $('btnFullPlayPause').textContent = scenePreview.playing ? '⏸ Pausar' : '▶ Reproduzir';
      scenePreview.setActive(false);
      fullPreview.setActive(true);
    }
  } else {
    if (scenePreview && fullPreview) {
      scenePreview.seekMs(fullPreview.timeMs);
      scenePreview.setPlaying(fullPreview.playing);
      $('btnPreviewPlayPause').textContent = fullPreview.playing ? '⏸' : '▶';
      fullPreview.setActive(false);
      scenePreview.setActive(true);
    }
  }
  if (tabName === 'playfield' && hudEditor) {
    hudEditor.render();
  }
}

// --------------------------------------------------------------------------
// Themes
// --------------------------------------------------------------------------
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  if (dynamicStyleTag) {
    dynamicStyleTag.remove();
    dynamicStyleTag = null;
  }
  if (theme === 'dynamic') {
    const combos = state.iniFields?.combos || [[255, 102, 170]];
    const c1 = combos[0] || [255, 102, 170];
    const c2 = combos[1 % combos.length] || [96, 214, 255];
    dynamicStyleTag = document.createElement('style');
    dynamicStyleTag.textContent = `
      [data-theme="dynamic"] {
        --bg: rgb(${Math.round(c1[0] * 0.08)}, ${Math.round(c1[1] * 0.08)}, ${Math.round(c1[2] * 0.09 + 12)});
        --bg-elev: rgb(${Math.round(c1[0] * 0.11)}, ${Math.round(c1[1] * 0.11)}, ${Math.round(c1[2] * 0.12 + 18)});
        --card: rgb(${Math.round(c1[0] * 0.14)}, ${Math.round(c1[1] * 0.14)}, ${Math.round(c1[2] * 0.15 + 24)});
        --card-hover: rgb(${Math.round(c1[0] * 0.19)}, ${Math.round(c1[1] * 0.19)}, ${Math.round(c1[2] * 0.2 + 30)});
        --accent: ${rgbToHex(c1)};
        --accent-soft: rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, 0.18);
        --accent-2: ${rgbToHex(c2)};
      }
    `;
    document.head.appendChild(dynamicStyleTag);
  }
  setSetting('theme', theme).catch(() => {});
}

// --------------------------------------------------------------------------
// Core Refresh Pipeline
// --------------------------------------------------------------------------
function markDirty(flag = true) {
  state.dirty = flag;
  $('unsavedBadge').hidden = !flag;
}

function getHitNormalBlob() {
  const groups = groupFileMap(state.project.files);
  const hs = groups.get('hitsounds');
  if (!hs) return null;
  const pick = pickPreviewAudio('hitsounds', hs);
  return pick ? pick.blob : null;
}

async function refreshSpritesAndPreviews() {
  state.iniFields = fieldsFromIni(state.project.skinIni);
  await spriteCache.loadFromFiles(state.project.files);

  const payload = {
    iniFields: state.iniFields,
    borderCfg: state.project.border,
    hiddenSet: state.project.hidden,
    hitSounds: getPreviewHitSounds(),
  };
  if (scenePreview) scenePreview.setState(payload);
  if (fullPreview) fullPreview.setState(payload);
  updateResolutionBadge();
  refreshInspector();
  refreshOverlapStrips();
  if (hudEditor) hudEditor.render();
  if ($('themeSelect').value === 'dynamic') applyTheme('dynamic');
}

function refreshInspector() {
  const fields = state.iniFields || fieldsFromIni(state.project.skinIni);
  const combos = fields.combos || [];
  if (state.inspectorComboIdx >= combos.length) state.inspectorComboIdx = 0;

  renderHitCircleInspector($('hitCircleCanvas'), spriteCache, fields, {
    comboIdx: state.inspectorComboIdx,
    approachScale: state.approachScale,
    numberText: String(state.inspectorComboIdx + 1),
    scale: 1.0,
  });

  $('comboIndicator').textContent = `Combo ${state.inspectorComboIdx + 1}`;
  const dotsWrap = $('inspectorComboDots');
  dotsWrap.innerHTML = '';
  combos.forEach((rgb, idx) => {
    const dot = document.createElement('button');
    dot.className = `combo-dot${idx === state.inspectorComboIdx ? ' active' : ''}`;
    dot.style.background = rgbToHex(rgb);
    dot.title = `Combo ${idx + 1} (${rgb.join(',')})`;
    dot.onclick = () => {
      state.inspectorComboIdx = idx;
      refreshInspector();
    };
    dotsWrap.appendChild(dot);
  });
}

function refreshOverlapStrips() {
  const fields = state.iniFields || fieldsFromIni(state.project.skinIni);
  const renderStrip = (canvasId, prefix, sample, overlap, scale) => {
    const c = $(canvasId);
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    drawDigitString(ctx, spriteCache, prefix, sample, overlap, c.width / 2, c.height / 2, scale, 'center');
  };
  renderStrip('stripHitNumbers', fields.hitCirclePrefix || 'default', '12345', fields.hitCircleOverlap, 0.72);
  renderStrip('stripScoreNumbers', fields.scorePrefix || 'score', '98.42%', fields.scoreOverlap, 0.72);
  renderStrip('stripComboNumbers', fields.comboPrefix || fields.scorePrefix || 'score', '428x', fields.comboOverlap, 0.76);

  $('ovHitCircle').value = fields.hitCircleOverlap;
  $('ovHitCircleVal').textContent = String(fields.hitCircleOverlap);
  $('ovScore').value = fields.scoreOverlap;
  $('ovScoreVal').textContent = String(fields.scoreOverlap);
  $('ovCombo').value = fields.comboOverlap;
  $('ovComboVal').textContent = String(fields.comboOverlap);
}

function updateTopMeta() {
  const name = state.iniFields?.name || state.project.name || 'Sem nome';
  $('projectSubtitle').textContent = name;
  $('statFiles').textContent = String(state.project.files.size);
}

// --------------------------------------------------------------------------
// Slot Cards Rendering (Build + HUD tabs)
// --------------------------------------------------------------------------
function createSlotCard(slot, slotFilesMap) {
  const card = document.createElement('div');
  card.className = 'slot-card';
  const count = slotFilesMap ? slotFilesMap.size : 0;
  const hasHd = slotFilesMap ? [...slotFilesMap.keys()].some((k) => isHdName(k)) : false;

  const thumb = document.createElement('div');
  thumb.className = `slot-thumb${slot.kind === 'image' ? ' checker-bg' : ''}`;

  if (slot.kind === 'image') {
    const pick = pickPreviewFile(slot.key, slotFilesMap);
    if (pick) {
      const img = document.createElement('img');
      img.src = slotUrls.create(pick.blob);
      img.alt = slot.label;
      thumb.appendChild(img);
    } else {
      const empty = document.createElement('div');
      empty.className = 'slot-empty';
      empty.textContent = '×';
      thumb.appendChild(empty);
    }
    if (hasHd) {
      const badge = document.createElement('span');
      badge.className = 'hd-badge';
      badge.textContent = '@2x';
      thumb.appendChild(badge);
    }
  } else {
    const icon = document.createElement('div');
    icon.style.fontSize = '28px';
    icon.style.opacity = count ? '0.95' : '0.3';
    icon.textContent = count ? '♪' : '×';
    thumb.appendChild(icon);
  }

  const info = document.createElement('div');
  info.className = 'slot-info';
  const lbl = document.createElement('div');
  lbl.className = 'slot-label';
  lbl.textContent = slot.label;
  const cnt = document.createElement('div');
  cnt.className = 'slot-count';
  cnt.textContent = count ? `${count} arquivo${count > 1 ? 's' : ''}` : 'Vazio';
  info.append(lbl, cnt);

  const actions = document.createElement('div');
  actions.className = 'slot-actions';

  if (slot.kind === 'image') {
    const btnPick = document.createElement('button');
    btnPick.className = 'btn btn-xs';
    btnPick.textContent = 'Trocar';
    btnPick.onclick = (e) => {
      e.stopPropagation();
      openSlotPicker(slot.key);
    };
    actions.appendChild(btnPick);

    if (count > 0) {
      const btnRc = document.createElement('button');
      btnRc.className = 'btn btn-xs';
      btnRc.textContent = 'Recolorir';
      btnRc.onclick = (e) => {
        e.stopPropagation();
        openRecolorModal(slot.key);
      };
      actions.appendChild(btnRc);
    }
  } else {
    const audioPick = pickPreviewAudio(slot.key, slotFilesMap);
    const seekBar = document.createElement('input');
    seekBar.type = 'range';
    seekBar.min = '0';
    seekBar.max = '1';
    seekBar.step = '0.01';
    seekBar.value = '0';
    seekBar.className = 'slot-seek';
    seekBar.hidden = slot.key !== 'applause' && slot.key !== 'fail';
    seekBar.onclick = (e) => e.stopPropagation();
    seekBar.oninput = (e) => {
      e.stopPropagation();
      if (audio.currentKey === `slot:${slot.key}`) {
        audio.seek(Number(seekBar.value));
      }
    };

    const btnPlay = document.createElement('button');
    btnPlay.className = 'btn btn-xs btn-sound-toggle';
    btnPlay.disabled = !audioPick;
    btnPlay.textContent = '▶ Ouvir';

    const btnStop = document.createElement('button');
    btnStop.className = 'btn btn-xs btn-sound-stop';
    btnStop.textContent = '■';
    btnStop.title = 'Parar som';
    btnStop.hidden = true;
    btnStop.onclick = (e) => {
      e.stopPropagation();
      audio.stop();
      document.querySelectorAll('.btn-sound-stop').forEach((b) => (b.hidden = true));
      seekBar.value = '0';
    };

    btnPlay.onclick = async (e) => {
      e.stopPropagation();
      if (!audioPick) return;
      document.querySelectorAll('.btn-sound-stop').forEach((b) => (b.hidden = true));
      seekBar.value = '0';
      btnStop.hidden = false;
      const started = await audio.playBlob(
        `slot:${slot.key}`,
        audioPick.blob,
        {
          onProgress: (frac) => {
            seekBar.value = String(frac);
          },
          onEnded: () => {
            btnStop.hidden = true;
            seekBar.value = '0';
          },
        },
        { restart: true }
      );
      if (!started && audio.currentKey !== `slot:${slot.key}`) {
        btnStop.hidden = true;
      }
    };

    const btnSwap = document.createElement('button');
    btnSwap.className = 'btn btn-xs';
    btnSwap.textContent = 'Trocar';
    btnSwap.onclick = (e) => {
      e.stopPropagation();
      openSlotPicker(slot.key);
    };
    actions.append(btnPlay, btnStop, btnSwap);
    if (!seekBar.hidden) {
      card.append(thumb, info, actions, seekBar);
      card.onclick = (e) => {
        if (e.target.closest('.slot-actions, .slot-seek')) return;
        openSlotPicker(slot.key);
      };
      return card;
    }
  }

  card.append(thumb, info, actions);
  card.onclick = (e) => {
    if (e.target.closest('.slot-actions, .slot-seek')) return;
    openSlotPicker(slot.key);
  };
  return card;
}

function renderBuildAndHudTabs() {
  slotUrls.clear();
  const groups = groupFileMap(state.project.files);

  const buildContainer = $('buildGroups');
  buildContainer.innerHTML = '';
  for (const grpName of SLOT_GROUPS) {
    if (grpName === 'HUD') continue;
    const grpSlots = SLOTS.filter((s) => s.group === grpName);
    const wrap = document.createElement('div');
    wrap.className = 'slot-group';
    const title = document.createElement('div');
    title.className = 'slot-group-title';
    title.textContent = grpName;
    const grid = document.createElement('div');
    grid.className = 'slot-grid';
    for (const s of grpSlots) {
      grid.appendChild(createSlotCard(s, groups.get(s.key)));
    }
    wrap.append(title, grid);
    buildContainer.appendChild(wrap);
  }

  const hudGrid = $('hudSlotsGrid');
  hudGrid.innerHTML = '';
  for (const s of SLOTS.filter((x) => x.group === 'HUD')) {
    hudGrid.appendChild(createSlotCard(s, groups.get(s.key)));
  }
}

// --------------------------------------------------------------------------
// skin.ini Tab
// --------------------------------------------------------------------------
function renderIniTab() {
  const f = state.iniFields || fieldsFromIni(state.project.skinIni);
  $('iniName').value = f.name;
  $('iniAuthor').value = f.author;
  $('iniVersion').value = f.version;
  $('iniSliderBorder').value = rgbToHex(f.sliderBorder || [255, 255, 255]);
  $('iniUseTrackOverride').checked = Boolean(f.sliderTrackOverride);
  $('iniSliderTrack').value = rgbToHex(f.sliderTrackOverride || [20, 22, 34]);
  $('iniSliderTrack').disabled = !f.sliderTrackOverride;
  $('iniCursorExpand').checked = f.cursorExpand;
  $('iniCursorRotate').checked = f.cursorRotate;
  $('iniCursorCentre').checked = f.cursorCentre;
  $('iniSliderBallTint').checked = f.allowSliderBallTint;
  $('iniOverlayAbove').checked = f.hitCircleOverlayAboveNumber;

  const comboList = $('comboList');
  comboList.innerHTML = '';
  f.combos.forEach((rgb, i) => {
    const chip = document.createElement('div');
    chip.className = 'combo-chip';
    const lbl = document.createElement('span');
    lbl.className = 'small muted';
    lbl.textContent = `C${i + 1}`;
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = rgbToHex(rgb);
    picker.oninput = () => {
      f.combos[i] = hexToRgb(picker.value);
      commitIniFields(f);
    };
    chip.append(lbl, picker);
    if (f.combos.length > 1) {
      const rm = document.createElement('button');
      rm.className = 'btn btn-xs btn-danger';
      rm.textContent = '×';
      rm.onclick = () => {
        f.combos.splice(i, 1);
        commitIniFields(f);
        renderIniTab();
      };
      chip.appendChild(rm);
    }
    comboList.appendChild(chip);
  });

  if (!rawIniSyncLock) {
    $('iniRawEditor').value = state.project.skinIni;
  }
}

function commitIniFields(fields) {
  state.iniFields = fields;
  state.project.skinIni = applyFields(state.project.skinIni, fields);
  state.project.files.set('skin.ini', new Blob([state.project.skinIni], { type: 'text/plain' }));
  state.project.name = fields.name || state.project.name;
  rawIniSyncLock = true;
  $('iniRawEditor').value = state.project.skinIni;
  rawIniSyncLock = false;
  markDirty(true);
  updateTopMeta();
  refreshInspector();
  refreshOverlapStrips();
  if (scenePreview) {
    scenePreview.setState({ iniFields: state.iniFields });
  }
  if (fullPreview) {
    fullPreview.setState({ iniFields: state.iniFields });
  }
  if ($('themeSelect').value === 'dynamic') applyTheme('dynamic');
}

// --------------------------------------------------------------------------
// Playfield & HUD Layout Tab
// --------------------------------------------------------------------------
function renderHideables() {
  const wrap = $('hideableList');
  wrap.innerHTML = '';
  for (const item of HIDEABLE) {
    const lbl = document.createElement('label');
    lbl.className = 'hideable-item';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = state.project.hidden.has(item.key);
    chk.onchange = () => {
      if (chk.checked) state.project.hidden.add(item.key);
      else state.project.hidden.delete(item.key);
      markDirty(true);
    };
    const txt = document.createElement('div');
    const titleDiv = document.createElement('div');
    titleDiv.className = 'hideable-title';
    titleDiv.textContent = item.label;
    const descDiv = document.createElement('div');
    descDiv.className = 'hideable-desc';
    descDiv.textContent = item.desc;
    txt.append(titleDiv, descDiv);
    lbl.append(chk, txt);
    wrap.appendChild(lbl);
  }
}

function syncBorderControlsFromState() {
  const b = state.project.border;
  $('borderEnabled').checked = Boolean(b.enabled);
  $('borderStyle').value = b.style;
  $('borderThickness').value = b.thickness;
  $('borderColor').value = rgbToHex(b.color);
  $('borderOpacity').value = b.opacity;
  $('borderOutside').value = b.outside;
  $('borderOutsideColor').value = rgbToHex(b.outside_color);
  $('borderOutsideOpacity').value = b.outside_opacity;
  $('borderCorner').value = b.style === 'corners' ? b.corner : b.stripe;
  paintBorderPreview($('borderPreviewCanvas'), b);
  if (scenePreview) scenePreview.setState({ borderCfg: b });
  if (fullPreview) fullPreview.setState({ borderCfg: b });
}

function build3x3Grid(containerId, currentAnchor, onPick) {
  const wrap = $(containerId);
  wrap.innerHTML = '';
  const [cfx, cfy] = anchorFracs(currentAnchor);
  for (const fy of [0, 0.5, 1]) {
    for (const fx of [0, 0.5, 1]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (Math.abs(cfx - fx) < 0.01 && Math.abs(cfy - fy) < 0.01) {
        btn.classList.add('active');
      }
      btn.title = `(${fx}, ${fy})`;
      btn.onclick = () => onPick(fx, fy);
      wrap.appendChild(btn);
    }
  }
}

function syncHudInspector(layout, selected) {
  $('hudJsonPreview').value = JSON.stringify(layout, null, 2);
  $('hudLayoutEnabled').checked = Boolean(state.project.hudLayoutEnabled);
  const comp =
    selected && layout?.DrawableInfo?.[selected.section]?.[selected.index]
      ? layout.DrawableInfo[selected.section][selected.index]
      : null;

  $('btnHudDelete').disabled = !comp;
  if (!comp) {
    $('hudSelBox').innerHTML = '<div class="muted small">Selecione um componente no palco</div>';
    $('hudSelControls').hidden = true;
    return;
  }
  const st = shortType(comp);
  const meta = HUD_TYPES[st] || { label: st };
  $('hudSelBox').textContent = `${meta.label} (${selected.section})`;
  $('hudSelControls').hidden = false;
  $('hudPosX').value = Number(comp.Position?.x ?? 0);
  $('hudPosY').value = Number(comp.Position?.y ?? 0);
  const sc = Number(comp.Scale?.x ?? 1);
  $('hudScale').value = sc;
  $('hudScaleVal').textContent = sc.toFixed(2);

  build3x3Grid('anchorGrid', comp.Anchor, (fx, fy) => hudEditor.updateSelectedAnchor(fx, fy));
  build3x3Grid('originGrid', comp.Origin, (fx, fy) => hudEditor.updateSelectedOrigin(fx, fy));
}

// --------------------------------------------------------------------------
// Files Table Tab
// --------------------------------------------------------------------------
function renderFilesTable() {
  fileTableUrls.clear();
  const q = $('filesSearch').value.trim().toLowerCase();
  const tbody = $('filesTableBody');
  tbody.innerHTML = '';

  const names = [...state.project.files.keys()].sort().filter((n) => !q || n.includes(q));
  for (const name of names) {
    const blob = state.project.files.get(name);
    const slot = slotFor(name);
    const { ext } = splitStemExt(name);

    const tr = document.createElement('tr');
    const tdPrev = document.createElement('td');
    if (IMG_EXT.has(ext)) {
      const img = document.createElement('img');
      img.className = 'file-mini-thumb';
      img.src = fileTableUrls.create(blob);
      tdPrev.appendChild(img);
    } else if (SND_EXT.has(ext)) {
      const wrap = document.createElement('div');
      wrap.className = 'row-gap';
      wrap.style.flexWrap = 'nowrap';
      wrap.style.gap = '4px';

      const btnP = document.createElement('button');
      btnP.className = 'btn btn-xs';
      btnP.textContent = '▶';
      btnP.title = 'Tocar / reiniciar som';

      const btnS = document.createElement('button');
      btnS.className = 'btn btn-xs btn-sound-stop';
      btnS.textContent = '■';
      btnS.title = 'Parar som';
      btnS.hidden = true;
      btnS.onclick = () => {
        audio.stop();
        document.querySelectorAll('.btn-sound-stop').forEach((b) => (b.hidden = true));
      };

      btnP.onclick = async () => {
        document.querySelectorAll('.btn-sound-stop').forEach((b) => (b.hidden = true));
        btnS.hidden = false;
        const started = await audio.playBlob(
          `file:${name}`,
          blob,
          {
            onEnded: () => {
              btnS.hidden = true;
            },
          },
          { restart: true }
        );
        if (!started && audio.currentKey !== `file:${name}`) {
          btnS.hidden = true;
        }
      };
      wrap.append(btnP, btnS);
      tdPrev.appendChild(wrap);
    } else {
      tdPrev.textContent = '—';
    }

    const tdName = document.createElement('td');
    const codeEl = document.createElement('code');
    codeEl.textContent = name;
    tdName.appendChild(codeEl);
    const tdSlot = document.createElement('td');
    tdSlot.textContent = slot ? slot.label : 'Extra';
    const tdSize = document.createElement('td');
    tdSize.textContent = formatBytes(blob.size);
    const tdAct = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'row-gap';
    const btnReplace = document.createElement('button');
    btnReplace.className = 'btn btn-xs';
    btnReplace.textContent = 'Substituir';
    btnReplace.title = 'Substituir mantendo o nome base e usando a extensão do novo arquivo';
    btnReplace.onclick = () => {
      state.pendingReplaceTarget = name;
      if (SND_EXT.has(ext)) $('fileInputReplace').accept = '.wav,.mp3,.ogg';
      else if (IMG_EXT.has(ext)) $('fileInputReplace').accept = '.png,.jpg,.jpeg';
      else $('fileInputReplace').accept = '';
      $('fileInputReplace').click();
    };
    const btnDl = document.createElement('button');
    btnDl.className = 'btn btn-xs';
    btnDl.textContent = 'Baixar';
    btnDl.onclick = () => downloadBlob(blob, name);
    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-xs btn-danger';
    btnDel.textContent = 'Remover';
    btnDel.onclick = async () => {
      state.project.files.delete(name);
      markDirty(true);
      await refreshAll();
      showToast(`Removido: ${name}`);
    };
    wrap.append(btnReplace, btnDl, btnDel);
    tdAct.appendChild(wrap);

    tr.append(tdPrev, tdName, tdSlot, tdSize, tdAct);
    tbody.appendChild(tr);
  }
}

// --------------------------------------------------------------------------
// Library Tab
// --------------------------------------------------------------------------
async function refreshLibraryData() {
  state.librarySkins = await listLibrarySkins();
  state.libraryCursors = await listCursorPresets();
  renderLibraryTab();
}

function renderLibraryTab() {
  const q = $('librarySearch').value.trim().toLowerCase();
  const skinsGrid = $('librarySkinsGrid');
  skinsGrid.innerHTML = '';

  const filteredSkins = state.librarySkins.filter(
    (s) => !q || s.name.toLowerCase().includes(q) || (s.author || '').toLowerCase().includes(q)
  );
  if (!filteredSkins.length) {
    skinsGrid.innerHTML = '<div class="muted small">Nenhuma skin importada ainda.</div>';
  }
  for (const skin of filteredSkins) {
    const card = document.createElement('div');
    card.className = 'lib-card';
    const img = document.createElement('img');
    img.className = 'lib-thumb';
    if (skin.thumb) img.src = skin.thumb;
    const body = document.createElement('div');
    body.className = 'lib-body';
    const metaWrap = document.createElement('div');
    const titleEl = document.createElement('div');
    titleEl.className = 'lib-title';
    titleEl.textContent = skin.name;
    const metaEl = document.createElement('div');
    metaEl.className = 'lib-meta';
    metaEl.textContent = `${skin.author || 'Autor desconhecido'} · ${skin.fileCount} arquivos`;
    metaWrap.append(titleEl, metaEl);
    body.appendChild(metaWrap);
    const acts = document.createElement('div');
    acts.className = 'row-gap';

    const btnLoad = document.createElement('button');
    btnLoad.className = 'btn btn-xs btn-primary';
    btnLoad.textContent = 'Carregar';
    btnLoad.onclick = async () => {
      const files = await loadSkinFiles(skin.id);
      await loadProjectFromFiles(skin.name, files);
      showToast(`Skin carregada: ${skin.name}`);
    };

    const btnPart = document.createElement('button');
    btnPart.className = 'btn btn-xs';
    btnPart.textContent = 'Usar partes…';
    btnPart.onclick = () => openPartialModal(skin);

    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-xs btn-danger';
    btnDel.textContent = 'Excluir';
    btnDel.onclick = async () => {
      await deleteLibrarySkin(skin.id);
      await refreshLibraryData();
      showToast('Skin removida da biblioteca.');
    };

    acts.append(btnLoad, btnPart, btnDel);
    body.appendChild(acts);
    card.append(img, body);
    skinsGrid.appendChild(card);
  }

  const curGrid = $('libraryCursorsGrid');
  curGrid.innerHTML = '';
  const filteredCursors = state.libraryCursors.filter((c) => !q || c.name.toLowerCase().includes(q));
  if (!filteredCursors.length) {
    curGrid.innerHTML = '<div class="muted small">Nenhum preset de cursor salvo. Salve ao recolorir um cursor!</div>';
  }
  for (const cur of filteredCursors) {
    const card = document.createElement('div');
    card.className = 'lib-card';
    const img = document.createElement('img');
    img.className = 'lib-thumb checker-bg';
    img.style.objectFit = 'contain';
    img.style.padding = '16px';
    if (cur.thumb) img.src = cur.thumb;
    const body = document.createElement('div');
    body.className = 'lib-body';
    const titleEl = document.createElement('div');
    titleEl.className = 'lib-title';
    titleEl.textContent = cur.name;
    body.appendChild(titleEl);
    const acts = document.createElement('div');
    acts.className = 'row-gap';
    const btnUse = document.createElement('button');
    btnUse.className = 'btn btn-xs btn-primary';
    btnUse.textContent = 'Aplicar';
    btnUse.onclick = async () => {
      const files = await loadCursorPresetFiles(cur.id);
      for (const [k, b] of files.entries()) state.project.files.set(k, b);
      markDirty(true);
      await refreshAll();
      showToast(`Cursor "${cur.name}" aplicado.`);
    };
    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-xs btn-danger';
    btnDel.textContent = 'Excluir';
    btnDel.onclick = async () => {
      await deleteCursorPreset(cur.id);
      await refreshLibraryData();
    };
    acts.append(btnUse, btnDel);
    body.appendChild(acts);
    card.append(img, body);
    curGrid.appendChild(card);
  }
}

// --------------------------------------------------------------------------
// Project Loading / Importing / Exporting
// --------------------------------------------------------------------------
async function loadProjectFromFiles(fallbackName, filesMap) {
  const newFiles = new Map();
  for (const [k, v] of filesMap.entries()) {
    newFiles.set(k.toLowerCase(), v);
  }

  let iniText = defaultSkinIni(fallbackName, '');
  if (newFiles.has('skin.ini')) {
    iniText = await newFiles.get('skin.ini').text();
  } else {
    newFiles.set('skin.ini', new Blob([iniText], { type: 'text/plain' }));
  }

  let hudLayout = defaultHudLayout();
  let hudEnabled = false;
  if (newFiles.has('mainhudcomponents.json')) {
    try {
      const parsed = JSON.parse(await newFiles.get('mainhudcomponents.json').text());
      if (parsed && parsed.DrawableInfo) {
        hudLayout = parsed;
        hudEnabled = true;
      }
    } catch {}
  }

  state.project = {
    id: null,
    name: fieldsFromIni(iniText).name || fallbackName,
    files: newFiles,
    skinIni: iniText,
    hidden: new Set(DEFAULT_HIDDEN),
    border: defaultBorder(),
    hudLayout,
    hudLayoutEnabled: hudEnabled,
  };
  markDirty(false);
  await refreshAll();
}

async function importSkinAndAddToLibrary(name, filesMap, loadAsCurrent = true) {
  if (!filesMap || filesMap.size === 0) {
    showToast('Nenhum arquivo encontrado para importar.', true);
    return;
  }
  let iniText = defaultSkinIni(name, '');
  if (filesMap.has('skin.ini')) {
    iniText = await filesMap.get('skin.ini').text();
  }
  const fields = fieldsFromIni(iniText);
  const thumb = await renderSkinCompositeThumbnail(filesMap, iniText);
  await saveSkinToLibrary(
    { name: fields.name || name, author: fields.author || '', skinIni: iniText, thumb },
    filesMap
  );
  await refreshLibraryData();
  if (loadAsCurrent) {
    await loadProjectFromFiles(fields.name || name, filesMap);
  }
  showToast(`Skin "${fields.name || name}" importada (${filesMap.size} arquivos)!`);
}

async function exportOsk() {
  try {
    const outFiles = new Map();
    for (const [k, b] of state.project.files.entries()) {
      outFiles.set(k.toLowerCase(), b);
    }

    // Inject current skin.ini
    outFiles.set('skin.ini', new Blob([state.project.skinIni], { type: 'text/plain' }));

    // Inject hideable 1x1 transparent PNGs
    const blank = transparentPngBlob();
    for (const key of state.project.hidden) {
      for (const fname of HIDE_FILES[key] || []) {
        outFiles.set(fname.toLowerCase(), blank);
      }
    }

    // Inject playfield border overlay
    if (state.project.border && state.project.border.enabled) {
      const borderBlob = await renderBorderPngBlob(state.project.border);
      outFiles.set('scorebar-bg.png', borderBlob);
    }

    // Inject MainHUDComponents.json
    if (state.project.hudLayoutEnabled && state.project.hudLayout) {
      outFiles.set(
        'mainhudcomponents.json',
        new Blob([JSON.stringify(state.project.hudLayout, null, 2)], { type: 'application/json' })
      );
    }

    const entries = [...outFiles.entries()].map(([name, data]) => ({
      name: name === 'mainhudcomponents.json' ? 'MainHUDComponents.json' : name,
      data,
    }));
    const zipBlob = await buildZip(entries);
    const filename = `${safeFileName(state.iniFields?.name || state.project.name)}.osk`;
    downloadBlob(zipBlob, filename);
    markDirty(false);
    showToast(`Exportado com sucesso: ${filename}`);
  } catch (err) {
    console.error(err);
    showToast(`Erro ao exportar .osk: ${err.message}`, true);
  }
}

async function refreshAll() {
  await refreshSpritesAndPreviews();
  updateTopMeta();
  renderBuildAndHudTabs();
  renderIniTab();
  renderHideables();
  syncBorderControlsFromState();
  if (hudEditor) {
    hudEditor.setLayout(state.project.hudLayout);
    syncHudInspector(state.project.hudLayout, hudEditor.selected);
  }
  renderFilesTable();
}

// --------------------------------------------------------------------------
// Modals
// --------------------------------------------------------------------------
function openModal(modalId) {
  $('modalBackdrop').hidden = false;
  document.querySelectorAll('.modal').forEach((m) => (m.hidden = m.id !== modalId));
}

function closeModals() {
  $('modalBackdrop').hidden = true;
  document.querySelectorAll('.modal').forEach((m) => (m.hidden = true));
}

async function openSlotPicker(slotKey) {
  const slot = SLOT_BY_KEY[slotKey];
  if (!slot) return;
  state.activePickerSlot = slotKey;
  state.activeSoundSwapMode = null;
  pickerUrls.clear();

  $('pickerTitle').textContent = `Escolher: ${slot.label}`;
  $('btnPickerUpload').hidden = false;
  $('btnPickerClear').hidden = false;

  const grid = $('pickerGrid');
  grid.innerHTML = '';

  let count = 0;
  for (const skin of state.librarySkins) {
    const files = await loadSkinFiles(skin.id);
    const groups = groupFileMap(files);
    const bundle = groups.get(slotKey);
    if (!bundle || !bundle.size) continue;
    count++;

    const item = document.createElement('div');
    item.className = 'picker-item';
    if (slot.kind === 'image') {
      const pick = pickPreviewFile(slotKey, bundle);
      if (pick) {
        const img = document.createElement('img');
        img.className = 'checker-bg';
        img.src = pickerUrls.create(pick.blob);
        item.appendChild(img);
      }
    } else {
      const icon = document.createElement('div');
      icon.style.cssText = 'height:64px;display:grid;place-items:center;font-size:28px;';
      icon.textContent = '♪';
      item.appendChild(icon);
    }
    const lbl = document.createElement('div');
    lbl.className = 'small';
    lbl.style.fontWeight = '600';
    lbl.textContent = skin.name;
    item.appendChild(lbl);

    item.onclick = async () => {
      // Remove existing files for this slot
      replaceSlotFiles(slotKey, bundle);
      closeModals();
      await refreshAll();
      showToast(`${slot.label} substituído por "${skin.name}"`);
    };
    grid.appendChild(item);
  }

  $('pickerCount').textContent = `${count} opç${count === 1 ? 'ão' : 'ões'} na biblioteca`;
  if (!count) {
    grid.innerHTML = '<div class="muted small">Nenhuma skin na biblioteca contém este slot. Envie arquivo(s) acima ou importe uma skin!</div>';
  }
  openModal('modalPicker');
}

async function openSoundSwapPicker(mode) {
  state.activeSoundSwapMode = mode;
  state.activePickerSlot = null;
  pickerUrls.clear();
  $('pickerTitle').textContent = mode === 'all' ? 'Trocar TODOS os sons de uma skin' : 'Trocar todos os hitsounds de uma skin';
  $('btnPickerUpload').hidden = true;
  $('btnPickerClear').hidden = true;

  const grid = $('pickerGrid');
  grid.innerHTML = '';
  let count = 0;

  for (const skin of state.librarySkins) {
    const files = await loadSkinFiles(skin.id);
    const groups = groupFileMap(files);
    const targetKeys = mode === 'all' ? SOUND_KEYS : ['hitsounds'];
    const hasAny = targetKeys.some((k) => groups.has(k));
    if (!hasAny) continue;
    count++;

    const item = document.createElement('div');
    item.className = 'picker-item';
    const iconDiv = document.createElement('div');
    iconDiv.style.cssText = 'height:64px;display:grid;place-items:center;font-size:28px;';
    iconDiv.textContent = '♫';
    const nameDiv = document.createElement('div');
    nameDiv.className = 'small';
    nameDiv.style.fontWeight = '600';
    nameDiv.textContent = skin.name;
    item.append(iconDiv, nameDiv);
    item.onclick = async () => {
      for (const k of targetKeys) {
        if (groups.has(k)) replaceSlotFiles(k, groups.get(k));
      }
      closeModals();
      await refreshAll();
      showToast(mode === 'all' ? `Todos os sons copiados de "${skin.name}"` : `Hitsounds copiados de "${skin.name}"`);
    };
    grid.appendChild(item);
  }
  $('pickerCount').textContent = `${count} skin${count === 1 ? '' : 's'} com sons`;
  if (!count) grid.innerHTML = '<div class="muted small">Importe skins com sons na Biblioteca para usar esta troca rápida.</div>';
  openModal('modalPicker');
}

function replaceSlotFiles(slotKey, newMap) {
  const slot = SLOT_BY_KEY[slotKey];
  if (!slot) return;
  for (const existing of [...state.project.files.keys()]) {
    const s = slotFor(existing);
    if (s && s.key === slotKey) {
      state.project.files.delete(existing);
    }
  }
  if (newMap) {
    for (const [name, blob] of newMap.entries()) {
      state.project.files.set(name.toLowerCase(), blob);
    }
  }
  markDirty(true);
}

// ---- Recolor Studio ----
function renderRecolorColors() {
  const wrap = $('rcColorsList');
  wrap.innerHTML = '';
  const rc = state.recolorState;
  rc.colors.forEach((rgb, i) => {
    const row = document.createElement('div');
    row.className = 'rc-color-row';
    const col = document.createElement('input');
    col.type = 'color';
    col.value = rgbToHex(rgb);
    col.oninput = () => {
      rc.colors[i] = hexToRgb(col.value);
      updateRecolorPreview();
    };
    const w = document.createElement('input');
    w.type = 'range';
    w.min = '0.2';
    w.max = '4';
    w.step = '0.1';
    w.value = String(rc.weights[i] ?? 1);
    w.oninput = () => {
      rc.weights[i] = Number(w.value);
      updateRecolorPreview();
    };
    row.append(col, w);
    if (rc.colors.length > 1) {
      const rm = document.createElement('button');
      rm.className = 'btn btn-xs btn-danger';
      rm.textContent = '×';
      rm.onclick = () => {
        rc.colors.splice(i, 1);
        rc.weights.splice(i, 1);
        renderRecolorColors();
        updateRecolorPreview();
      };
      row.appendChild(rm);
    }
    wrap.appendChild(row);
  });
}

function drawPreviewCanvasFitted(target, src) {
  const ctx = target.getContext('2d');
  ctx.clearRect(0, 0, target.width, target.height);
  if (!src) return;
  const pad = 12;
  const s = Math.min((target.width - pad * 2) / src.width, (target.height - pad * 2) / src.height, 4);
  const w = src.width * s;
  const h = src.height * s;
  ctx.drawImage(src, (target.width - w) / 2, (target.height - h) / 2, w, h);
}

function updateRecolorPreview() {
  const rc = state.recolorState;
  if (!rc.srcCanvas) return;
  drawPreviewCanvasFitted($('recolorBefore'), rc.srcCanvas);
  const result = scaleCanvas(recolorCanvas(rc.srcCanvas, rc), rc.scale);
  drawPreviewCanvasFitted($('recolorAfter'), result);
}

async function openRecolorModal(slotKey) {
  const slot = SLOT_BY_KEY[slotKey];
  const groups = groupFileMap(state.project.files);
  const bundle = groups.get(slotKey);
  const pick = pickPreviewFile(slotKey, bundle);
  if (!pick) return;

  state.recolorState.slotKey = slotKey;
  state.recolorState.srcCanvas = await blobToCanvas(pick.blob);
  $('recolorTitle').textContent = `Recolorir: ${slot.label}`;
  $('rcSaveCursor').parentElement.hidden = !CURSOR_KEYS.includes(slotKey);
  $('rcSaveCursor').checked = false;

  const modeSel = $('rcMode');
  modeSel.innerHTML = MODE_LABELS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  modeSel.value = state.recolorState.mode;

  const patSel = $('rcPattern');
  patSel.innerHTML = PATTERN_LABELS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  patSel.value = state.recolorState.pattern;

  renderRecolorColors();
  updateRecolorPreview();
  openModal('modalRecolor');
}

// ---- Number Generator ----
function readNumGenStyle() {
  return {
    family: $('ngFont').value || 'Segoe UI',
    px: Number($('ngPx').value) || 56,
    bold: $('ngBold').checked,
    italic: $('ngItalic').checked,
    fill: hexToRgb($('ngFill1').value),
    useGradient: $('ngUseGrad').checked,
    fill2: hexToRgb($('ngFill2').value),
    outline: hexToRgb($('ngOutline').value),
    outlineW: Number($('ngOutlineW').value) || 0,
    shadow: $('ngShadow').checked,
    shadowColor: [0, 0, 0],
    shadowBlur: 10,
    overlap: Number($('ngOverlap').value) || 0,
  };
}

function populateFontSelect(selectName) {
  const sel = $('ngFont');
  const fonts = getAvailableFonts();
  sel.textContent = '';
  for (const f of fonts) {
    const opt = document.createElement('option');
    opt.value = f;
    opt.textContent = f;
    sel.appendChild(opt);
  }
  if (selectName && fonts.includes(selectName)) sel.value = selectName;
}

function updateNumGenPreview() {
  renderNumberPreviewCanvas($('ngKind').value, readNumGenStyle(), $('numGenCanvas'));
}

// ---- WIP Modal ----
async function openWipModal(saveMode) {
  $('wipModalTitle').textContent = saveMode ? 'Salvar WIP' : 'Abrir WIP';
  $('wipSaveBar').hidden = !saveMode;
  $('wipNameInput').value = `${state.iniFields?.name || state.project.name} WIP`;

  const list = $('wipList');
  list.innerHTML = '';
  const wips = await listWips();
  if (!wips.length) {
    list.innerHTML = '<div class="muted small">Nenhum projeto WIP salvo ainda.</div>';
  }
  for (const w of wips) {
    const row = document.createElement('div');
    row.className = 'wip-item';
    const dt = new Date(w.updatedAt || Date.now()).toLocaleString('pt-BR');
    const infoWrap = document.createElement('div');
    const nameEl = document.createElement('strong');
    nameEl.textContent = w.name;
    const metaEl = document.createElement('div');
    metaEl.className = 'muted tiny';
    metaEl.textContent = `${w.fileCount} arquivos · ${dt}`;
    infoWrap.append(nameEl, metaEl);
    row.appendChild(infoWrap);
    const acts = document.createElement('div');
    acts.className = 'row-gap';
    const btnOpen = document.createElement('button');
    btnOpen.className = 'btn btn-xs btn-primary';
    btnOpen.textContent = 'Abrir';
    btnOpen.onclick = async () => {
      const full = await loadWip(w.id);
      if (!full) return;
      state.project = {
        id: full.id,
        name: full.name,
        files: full.files,
        skinIni: full.skinIni || defaultSkinIni(full.name),
        hidden: new Set(full.hidden || []),
        border: full.border || defaultBorder(),
        hudLayout: full.hudLayout || defaultHudLayout(),
        hudLayoutEnabled: Boolean(full.hudLayoutEnabled),
      };
      markDirty(false);
      closeModals();
      await refreshAll();
      showToast(`WIP "${full.name}" carregado.`);
    };
    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-xs btn-danger';
    btnDel.textContent = 'Excluir';
    btnDel.onclick = async () => {
      await deleteWip(w.id);
      openWipModal(saveMode);
    };
    acts.append(btnOpen, btnDel);
    row.appendChild(acts);
    list.appendChild(row);
  }
  openModal('modalWip');
}

// ---- Partial Import ("Usar partes...") ----
function openPartialModal(skin) {
  state.partialSkinId = skin.id;
  $('partialTitle').textContent = `Usar partes de: ${skin.name}`;
  const items = [
    ['combos', 'Cores de combo (Combo1..8)'],
    ['sliders', 'Cores de slider (Border / Track / Ball)'],
    ['overlaps', 'Espaçamento de números (Overlap)'],
    ['hudlayout', 'Layout de HUD osu!lazer (MainHUDComponents.json)'],
    ['cursor', 'Cursor & Cursor Trail'],
    ['hitsounds', 'Hitsounds'],
    ['allsounds', 'Todos os sons'],
    ['results', 'Tela de resultados (ranking-*)'],
  ];
  const wrap = $('partialList');
  wrap.innerHTML = items
    .map(([k, lbl]) => `<label><input type="checkbox" value="${k}" /> <span>${lbl}</span></label>`)
    .join('');
  openModal('modalPartial');
}

// --------------------------------------------------------------------------
// Wire Events & Bootstrap
// --------------------------------------------------------------------------
function bindEvents() {
  // Navigation tabs
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.onclick = () => switchTab(btn.dataset.tab);
  });

  // Topbar actions
  $('btnImportOsk').onclick = () => $('fileInputOsk').click();
  $('btnImportFolder').onclick = () => $('fileInputFolder').click();
  $('btnLibImport').onclick = () => $('fileInputOsk').click();
  $('btnSaveWip').onclick = () => openWipModal(true);
  $('btnOpenWip').onclick = () => openWipModal(false);
  $('btnExportOsk').onclick = exportOsk;

  $('fileInputOsk').onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseZip(await file.arrayBuffer());
      const map = new Map();
      for (const [k, v] of parsed.entries()) map.set(k, v.blob);
      await importSkinAndAddToLibrary(file.name.replace(/\.(osk|zip)$/i, ''), map, true);
    } catch (err) {
      showToast(`Falha ao importar .osk: ${err.message}`, true);
    }
  };

  $('fileInputFolder').onchange = async (e) => {
    const files = e.target.files;
    if (!files || !files.length) return;
    const firstPath = files[0].webkitRelativePath || '';
    const folderName = firstPath.split('/')[0] || 'Pasta Importada';
    const map = await readFileListAsMap(files);
    e.target.value = '';
    await importSkinAndAddToLibrary(folderName, map, true);
  };

  $('fileInputReplace').onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const originalName = state.pendingReplaceTarget;
    state.pendingReplaceTarget = null;
    if (!file || !originalName) return;

    const slash = originalName.lastIndexOf('/');
    const dirPrefix = slash >= 0 ? originalName.slice(0, slash + 1) : '';
    const { stem: origStem, ext: origExt } = splitStemExt(originalName);
    const { ext: newExt } = splitStemExt(file.name);

    if (SND_EXT.has(origExt) && !SND_EXT.has(newExt)) {
      showToast('Use um arquivo de áudio (.wav, .mp3 ou .ogg) para substituir este som.', true);
      return;
    }
    if (IMG_EXT.has(origExt) && !IMG_EXT.has(newExt)) {
      showToast('Use uma imagem (.png, .jpg ou .jpeg) para substituir esta imagem.', true);
      return;
    }

    const finalExt = newExt || origExt;
    const targetName = (dirPrefix + origStem + finalExt).toLowerCase();

    audio.stop();
    state.project.files.delete(originalName);
    state.project.files.set(targetName, file);

    if (targetName === 'skin.ini') {
      state.project.skinIni = await file.text();
    } else if (targetName === 'mainhudcomponents.json') {
      try {
        const parsed = JSON.parse(await file.text());
        if (parsed && parsed.DrawableInfo) {
          state.project.hudLayout = parsed;
          state.project.hudLayoutEnabled = true;
        }
      } catch {
        showToast('Aviso: MainHUDComponents.json inválido.', true);
      }
    }

    markDirty(true);
    await refreshAll();
    if (targetName === originalName) {
      showToast(`Substituído: ${targetName}`);
    } else {
      showToast(`Substituído: ${originalName} → ${targetName}`);
    }
  };

  $('themeSelect').onchange = () => applyTheme($('themeSelect').value);

  $('volumeSlider').oninput = () => {
    const v = Number($('volumeSlider').value);
    audio.setVolume(v);
    $('volumeLabel').textContent = `${Math.round(v * 100)}%`;
    $('volumeIcon').textContent = v === 0 ? '🔇' : v < 0.45 ? '🔉' : '🔊';
  };
  $('btnVolume').onclick = () => {
    $('volumePopover').classList.toggle('open');
  };

  // Build actions
  $('btnSwapAllSounds').onclick = () => openSoundSwapPicker('all');
  $('btnSwapHitsounds').onclick = () => openSoundSwapPicker('hitsounds');

  // HUD Overlaps
  const bindOverlap = (sliderId, key) => {
    $(sliderId).oninput = () => {
      const val = Number($(sliderId).value);
      const f = fieldsFromIni(state.project.skinIni);
      f[key] = val;
      commitIniFields(f);
    };
  };
  bindOverlap('ovHitCircle', 'hitCircleOverlap');
  bindOverlap('ovScore', 'scoreOverlap');
  bindOverlap('ovCombo', 'comboOverlap');

  // Number Gen modal
  $('btnOpenNumberGen').onclick = () => {
    populateFontSelect();
    updateNumGenPreview();
    openModal('modalNumberGen');
  };
  ['ngKind', 'ngFont', 'ngPx', 'ngFill1', 'ngUseGrad', 'ngFill2', 'ngOutline', 'ngOutlineW', 'ngOverlap', 'ngBold', 'ngItalic', 'ngShadow'].forEach((id) => {
    $(id).addEventListener('input', updateNumGenPreview);
    $(id).addEventListener('change', updateNumGenPreview);
  });
  $('btnNgLoadFont').onclick = () => $('fileInputFont').click();
  $('fileInputFont').onchange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const name = await loadCustomFont(file);
      populateFontSelect(name);
      updateNumGenPreview();
      showToast(`Fonte carregada: ${name}`);
    } catch (err) {
      showToast(`Erro ao carregar fonte: ${err.message}`, true);
    }
  };
  $('btnNgApply').onclick = async () => {
    const kind = $('ngKind').value;
    const style = readNumGenStyle();
    const generated = await generateNumberFiles(kind, style);
    replaceSlotFiles(kind, generated);
    const f = fieldsFromIni(state.project.skinIni);
    if (kind === 'hitnumbers') f.hitCircleOverlap = style.overlap;
    if (kind === 'scorenumbers') f.scoreOverlap = style.overlap;
    if (kind === 'combonumbers') {
      f.comboPrefix = 'combo';
      f.comboOverlap = style.overlap;
    }
    commitIniFields(f);
    closeModals();
    await refreshAll();
    showToast(`Números gerados (${generated.size} arquivos 1x + @2x)!`);
  };

  // Playfield border
  const updateBorderFromUi = () => {
    const b = state.project.border;
    b.enabled = $('borderEnabled').checked;
    b.style = $('borderStyle').value;
    b.thickness = Number($('borderThickness').value) || 0;
    b.color = hexToRgb($('borderColor').value);
    b.opacity = Number($('borderOpacity').value);
    b.outside = $('borderOutside').value;
    b.outside_color = hexToRgb($('borderOutsideColor').value);
    b.outside_opacity = Number($('borderOutsideOpacity').value);
    const extra = Math.max(4, Number($('borderCorner').value) || 10);
    if (b.style === 'corners') b.corner = extra;
    else b.stripe = extra;
    markDirty(true);
    paintBorderPreview($('borderPreviewCanvas'), b);
    if (scenePreview) scenePreview.setState({ borderCfg: b });
  };
  ['borderEnabled', 'borderStyle', 'borderThickness', 'borderColor', 'borderOpacity', 'borderOutside', 'borderOutsideColor', 'borderOutsideOpacity', 'borderCorner'].forEach((id) => {
    $(id).addEventListener('input', updateBorderFromUi);
    $(id).addEventListener('change', updateBorderFromUi);
  });

  // HUD Editor controls
  const addSel = $('hudAddSelect');
  for (const [key, meta] of Object.entries(HUD_TYPES)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = meta.label;
    addSel.appendChild(opt);
  }
  $('btnHudAdd').onclick = () => hudEditor.addComponent(addSel.value);
  $('btnHudDelete').onclick = () => hudEditor.deleteSelected();
  $('btnHudReset').onclick = () => hudEditor.resetDefault();
  $('hudSnapToggle').onchange = () => hudEditor.setSnapEnabled($('hudSnapToggle').checked);
  $('hudLayoutEnabled').onchange = () => {
    state.project.hudLayoutEnabled = $('hudLayoutEnabled').checked;
    markDirty(true);
  };
  $('hudPosX').oninput = () => hudEditor.updateSelectedProps({ x: $('hudPosX').value });
  $('hudPosY').oninput = () => hudEditor.updateSelectedProps({ y: $('hudPosY').value });
  $('hudScale').oninput = () => {
    const s = Number($('hudScale').value);
    $('hudScaleVal').textContent = s.toFixed(2);
    hudEditor.updateSelectedProps({ scale: s });
  };
  document.querySelectorAll('[data-hud-align]').forEach((btn) => {
    btn.onclick = () => hudEditor.alignSelected(btn.dataset.hudAlign);
  });
  document.querySelectorAll('[data-snap-x][data-snap-y]').forEach((btn) => {
    btn.onclick = () => hudEditor.snapSelectedToGrid(Number(btn.dataset.snapX), Number(btn.dataset.snapY));
  });
  $('btnHudCenterAll').onclick = () => hudEditor.alignSelected('center');
  document.querySelectorAll('[data-nudge-x][data-nudge-y]').forEach((btn) => {
    let repeatDelay = null;
    let repeatTimer = null;
    const stopRepeat = () => {
      if (repeatDelay) {
        clearTimeout(repeatDelay);
        repeatDelay = null;
      }
      if (repeatTimer) {
        clearInterval(repeatTimer);
        repeatTimer = null;
      }
    };
    const fireNudge = () => {
      const step = Number($('hudNudgeStep').value) || 1;
      const dx = Number(btn.dataset.nudgeX) * step;
      const dy = Number(btn.dataset.nudgeY) * step;
      hudEditor.nudgeSelected(dx, dy);
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      fireNudge();
      stopRepeat();
      repeatDelay = setTimeout(() => {
        repeatTimer = setInterval(fireNudge, 55);
      }, 320);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((evt) => {
      btn.addEventListener(evt, stopRepeat);
    });
  });
  window.addEventListener('keydown', (e) => {
    if (!$('tab-playfield').classList.contains('active')) return;
    if (!$('modalBackdrop').hidden) return;
    if (!hudEditor || !hudEditor.selected) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const step = e.shiftKey ? 10 : (e.altKey || e.ctrlKey ? 0.5 : 1);
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      hudEditor.nudgeSelected(-step, 0);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      hudEditor.nudgeSelected(step, 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      hudEditor.nudgeSelected(0, -step);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      hudEditor.nudgeSelected(0, step);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      hudEditor.deleteSelected();
    } else if (e.key === 'Escape') {
      hudEditor.clearSelection();
    }
  });
  $('btnCopyHudJson').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('hudJsonPreview').value);
      showToast('MainHUDComponents.json copiado!');
    } catch {
      showToast('Não foi possível copiar automaticamente.', true);
    }
  };

  // skin.ini tab
  const bindIniField = (id, fn) => {
    $(id).addEventListener('input', () => {
      const f = fieldsFromIni(state.project.skinIni);
      fn(f);
      commitIniFields(f);
    });
    $(id).addEventListener('change', () => {
      const f = fieldsFromIni(state.project.skinIni);
      fn(f);
      commitIniFields(f);
    });
  };
  bindIniField('iniName', (f) => (f.name = $('iniName').value));
  bindIniField('iniAuthor', (f) => (f.author = $('iniAuthor').value));
  bindIniField('iniVersion', (f) => (f.version = $('iniVersion').value));
  bindIniField('iniSliderBorder', (f) => (f.sliderBorder = hexToRgb($('iniSliderBorder').value)));
  $('iniUseTrackOverride').onchange = () => {
    const on = $('iniUseTrackOverride').checked;
    $('iniSliderTrack').disabled = !on;
    const f = fieldsFromIni(state.project.skinIni);
    f.sliderTrackOverride = on ? hexToRgb($('iniSliderTrack').value) : null;
    commitIniFields(f);
  };
  bindIniField('iniSliderTrack', (f) => {
    if ($('iniUseTrackOverride').checked) f.sliderTrackOverride = hexToRgb($('iniSliderTrack').value);
  });
  bindIniField('iniCursorExpand', (f) => (f.cursorExpand = $('iniCursorExpand').checked));
  bindIniField('iniCursorRotate', (f) => (f.cursorRotate = $('iniCursorRotate').checked));
  bindIniField('iniCursorCentre', (f) => (f.cursorCentre = $('iniCursorCentre').checked));
  bindIniField('iniSliderBallTint', (f) => (f.allowSliderBallTint = $('iniSliderBallTint').checked));
  bindIniField('iniOverlayAbove', (f) => (f.hitCircleOverlayAboveNumber = $('iniOverlayAbove').checked));

  $('btnAddCombo').onclick = () => {
    const f = fieldsFromIni(state.project.skinIni);
    if (f.combos.length >= 8) {
      showToast('O osu! suporta no máximo 8 cores de combo.', true);
      return;
    }
    f.combos.push([255, 102, 170]);
    commitIniFields(f);
    renderIniTab();
  };

  $('iniRawEditor').oninput = () => {
    if (rawIniSyncLock) return;
    state.project.skinIni = $('iniRawEditor').value;
    state.project.files.set('skin.ini', new Blob([state.project.skinIni], { type: 'text/plain' }));
    state.iniFields = fieldsFromIni(state.project.skinIni);
    state.project.name = state.iniFields.name || state.project.name;
    rawIniSyncLock = true;
    renderIniTab();
    rawIniSyncLock = false;
    markDirty(true);
    updateTopMeta();
    refreshInspector();
    refreshOverlapStrips();
    if (scenePreview) scenePreview.setState({ iniFields: state.iniFields });
    if (fullPreview) fullPreview.setState({ iniFields: state.iniFields });
  };

  // Library & Files search
  $('librarySearch').oninput = renderLibraryTab;
  $('libraryDropzone').onclick = () => $('fileInputOsk').click();
  $('filesSearch').oninput = renderFilesTable;

  // Preview sidebar controls
  $('approachSlider').oninput = () => {
    state.approachScale = Number($('approachSlider').value);
    $('approachVal').textContent = `${state.approachScale.toFixed(2)}×`;
    refreshInspector();
  };
  $('btnExpandPreview').onclick = () => switchTab('preview');
  $('btnPreviewPlayPause').onclick = () => {
    const next = !scenePreview.playing;
    scenePreview.setPlaying(next);
    if (fullPreview) fullPreview.setPlaying(next);
    $('btnPreviewPlayPause').textContent = next ? '⏸' : '▶';
    $('btnFullPlayPause').textContent = next ? '⏸ Pausar' : '▶ Reproduzir';
  };
  $('chkInteractiveMode').onchange = () => {
    previewOpts.mode = $('chkInteractiveMode').checked ? 'play' : 'auto';
    syncPreviewOptionsToEngines();
  };
  $('chkShowHud').onchange = () => {
    previewOpts.showHud = $('chkShowHud').checked;
    syncPreviewOptionsToEngines();
  };
  $('csScaleSlider').oninput = () => {
    previewOpts.cs = Number($('csScaleSlider').value);
    syncPreviewOptionsToEngines();
  };

  // Full widescreen Preview tab controls
  $('btnFullPlayPause').onclick = () => {
    const next = !fullPreview.playing;
    fullPreview.setPlaying(next);
    if (scenePreview) scenePreview.setPlaying(next);
    $('btnFullPlayPause').textContent = next ? '⏸ Pausar' : '▶ Reproduzir';
    $('btnPreviewPlayPause').textContent = next ? '⏸' : '▶';
  };
  $('fullTimeline').addEventListener('pointerdown', () => { previewScrubbing = true; });
  $('fullTimeline').addEventListener('pointerup', () => { previewScrubbing = false; });
  $('fullTimeline').oninput = () => {
    const ms = Number($('fullTimeline').value);
    fullPreview.seekMs(ms);
    if (scenePreview) scenePreview.seekMs(ms);
    $('fullTimeLabel').textContent = `${fmtTimeMs(ms)} / ${fmtTimeMs(DEMO_DURATION_MS)}`;
  };
  $('btnModeAuto').onclick = () => {
    previewOpts.mode = 'auto';
    syncPreviewOptionsToEngines();
  };
  $('btnModePlay').onclick = () => {
    previewOpts.mode = 'play';
    syncPreviewOptionsToEngines();
    showToast('Modo jogar ativo! Use mouse + Z/X para acertar as notas.');
  };
  $('modHd').onclick = () => {
    previewOpts.mods.hd = !previewOpts.mods.hd;
    syncPreviewOptionsToEngines();
  };
  $('modHr').onclick = () => {
    previewOpts.mods.hr = !previewOpts.mods.hr;
    syncPreviewOptionsToEngines();
  };
  $('modDt').onclick = () => {
    previewOpts.mods.dt = !previewOpts.mods.dt;
    syncPreviewOptionsToEngines();
  };
  $('fullCs').oninput = () => {
    previewOpts.cs = Number($('fullCs').value);
    syncPreviewOptionsToEngines();
  };
  $('fullAr').oninput = () => {
    previewOpts.ar = Number($('fullAr').value);
    syncPreviewOptionsToEngines();
  };
  $('fullDim').oninput = () => {
    previewOpts.dim = Number($('fullDim').value) / 100;
    syncPreviewOptionsToEngines();
  };
  $('fullShowHud').onchange = () => {
    previewOpts.showHud = $('fullShowHud').checked;
    syncPreviewOptionsToEngines();
  };
  $('fullAutoSounds').onchange = () => {
    previewOpts.autoSounds = $('fullAutoSounds').checked;
    syncPreviewOptionsToEngines();
  };
  $('btnResHd').onclick = () => applyResolutionMode('hd');
  $('btnResSd').onclick = () => applyResolutionMode('sd');
  $('btnInspectorRes').onclick = () => applyResolutionMode(spriteCache.resolutionMode === 'hd' ? 'sd' : 'hd');
  $('btnPreviewBg').onclick = () => $('fileInputPreviewBg').click();
  $('btnPreviewBgReset').onclick = () => {
    previewOpts.bgImage = null;
    syncPreviewOptionsToEngines();
    showToast('Fundo padrão restaurado.');
  };
  $('fileInputPreviewBg').onchange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      previewOpts.bgImage = img;
      syncPreviewOptionsToEngines();
      URL.revokeObjectURL(url);
      showToast('Fundo do preview atualizado!');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast('Não foi possível carregar essa imagem.', true);
    };
    img.src = url;
  };
  $('btnFullFullscreen').onclick = async () => {
    const stage = $('fullPreviewStage');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      showToast('Tela cheia não disponível neste navegador.', true);
    }
  };
  window.addEventListener('keydown', (e) => {
    if (!$('tab-preview').classList.contains('active')) return;
    if (!$('modalBackdrop').hidden) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === 'z') {
      fullPreview.handleKeyHit('k1');
    } else if (key === 'x') {
      fullPreview.handleKeyHit('k2');
    } else if (key === ' ') {
      e.preventDefault();
      $('btnFullPlayPause').click();
    }
  });

  // Modal close
  document.querySelectorAll('[data-close]').forEach((btn) => (btn.onclick = closeModals));
  $('modalBackdrop').onclick = (e) => {
    if (e.target === $('modalBackdrop')) closeModals();
  };

  // Slot picker upload/clear
  $('btnPickerUpload').onclick = () => $('fileInputSlot').click();
  $('fileInputSlot').onchange = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    const slotKey = state.activePickerSlot;
    if (!files.length || !slotKey) return;
    const slot = SLOT_BY_KEY[slotKey];
    const valid = new Map();
    for (const file of files) {
      const { stem, ext } = splitStemExt(file.name);
      const exts = slot.kind === 'image' ? IMG_EXT : SND_EXT;
      if (!exts.has(ext)) continue;
      if (slot.primary) {
        const hd = stem.endsWith('@2x') && slot.kind === 'image';
        valid.set(`${slot.primary}${hd ? '@2x' : ''}${ext}`, file);
      } else {
        valid.set(file.name.toLowerCase(), file);
      }
    }
    if (!valid.size) {
      showToast('Nenhum arquivo compatível com este slot.', true);
      return;
    }
    replaceSlotFiles(slotKey, valid);
    closeModals();
    await refreshAll();
    showToast(`${slot.label} atualizado (${valid.size} arquivo(s)).`);
  };
  $('btnPickerClear').onclick = async () => {
    if (!state.activePickerSlot) return;
    const slot = SLOT_BY_KEY[state.activePickerSlot];
    replaceSlotFiles(state.activePickerSlot, null);
    closeModals();
    await refreshAll();
    showToast(`${slot.label} limpo.`);
  };

  // Recolor modal events
  $('rcMode').onchange = () => {
    state.recolorState.mode = $('rcMode').value;
    updateRecolorPreview();
  };
  $('rcPattern').onchange = () => {
    state.recolorState.pattern = $('rcPattern').value;
    updateRecolorPreview();
  };
  $('btnRcAddColor').onclick = () => {
    if (state.recolorState.colors.length >= 5) return;
    state.recolorState.colors.push([96, 214, 255]);
    state.recolorState.weights.push(1);
    renderRecolorColors();
    updateRecolorPreview();
  };
  $('rcStrength').oninput = () => {
    state.recolorState.strength = Number($('rcStrength').value);
    $('rcStrengthVal').textContent = `${Math.round(state.recolorState.strength * 100)}%`;
    updateRecolorPreview();
  };
  $('rcDetail').oninput = () => {
    state.recolorState.detail = Number($('rcDetail').value);
    $('rcDetailVal').textContent = `${Math.round(state.recolorState.detail * 100)}%`;
    updateRecolorPreview();
  };
  $('rcAngle').oninput = () => {
    state.recolorState.angle = Number($('rcAngle').value);
    $('rcAngleVal').textContent = `${state.recolorState.angle}°`;
    updateRecolorPreview();
  };
  $('rcScale').oninput = () => {
    state.recolorState.scale = Number($('rcScale').value);
    $('rcScaleVal').textContent = `${state.recolorState.scale.toFixed(2)}×`;
    updateRecolorPreview();
  };
  $('btnRcApply').onclick = async () => {
    const rc = state.recolorState;
    const groups = groupFileMap(state.project.files);
    const bundle = groups.get(rc.slotKey);
    if (!bundle) return;
    const updated = await recolorBlobMap(bundle, rc, { recolor: true, scale: rc.scale });
    replaceSlotFiles(rc.slotKey, updated);

    if ($('rcSaveCursor').checked && CURSOR_KEYS.includes(rc.slotKey)) {
      const thumb = $('recolorAfter').toDataURL('image/png');
      const curFiles = new Map();
      const g2 = groupFileMap(state.project.files);
      for (const ck of CURSOR_KEYS) {
        if (g2.has(ck)) {
          for (const [fn, bl] of g2.get(ck).entries()) curFiles.set(fn, bl);
        }
      }
      await saveCursorPreset(`${SLOT_BY_KEY[rc.slotKey].label} ${new Date().toLocaleTimeString('pt-BR')}`, curFiles, thumb);
      await refreshLibraryData();
    }

    closeModals();
    await refreshAll();
    showToast(`${SLOT_BY_KEY[rc.slotKey].label} recolorido!`);
  };

  // WIP Save
  $('btnConfirmSaveWip').onclick = async () => {
    const name = $('wipNameInput').value.trim() || `WIP ${new Date().toLocaleString('pt-BR')}`;
    const thumb = await renderSkinCompositeThumbnail(state.project.files, state.project.skinIni);
    const saved = await saveWip(
      {
        id: state.project.id,
        name,
        skinIni: state.project.skinIni,
        hidden: [...state.project.hidden],
        border: state.project.border,
        hudLayout: state.project.hudLayout,
        hudLayoutEnabled: state.project.hudLayoutEnabled,
        thumb,
      },
      state.project.files
    );
    state.project.id = saved.id;
    markDirty(false);
    closeModals();
    showToast(`WIP salvo: ${name}`);
  };

  // Partial Import Apply
  $('btnPartialApply').onclick = async () => {
    const skin = state.librarySkins.find((s) => s.id === state.partialSkinId);
    if (!skin) return;
    const checks = [...$('partialList').querySelectorAll('input:checked')].map((el) => el.value);
    if (!checks.length) {
      closeModals();
      return;
    }
    const srcFiles = await loadSkinFiles(skin.id);
    const srcGroups = groupFileMap(srcFiles);
    const srcIni = srcFiles.has('skin.ini') ? await srcFiles.get('skin.ini').text() : skin.skinIni || '';
    const srcFields = fieldsFromIni(srcIni);
    const curFields = fieldsFromIni(state.project.skinIni);
    let iniChanged = false;

    for (const key of checks) {
      if (key === 'combos') {
        curFields.combos = srcFields.combos;
        iniChanged = true;
      } else if (key === 'sliders') {
        curFields.sliderBorder = srcFields.sliderBorder;
        curFields.sliderTrackOverride = srcFields.sliderTrackOverride;
        curFields.sliderBall = srcFields.sliderBall;
        iniChanged = true;
      } else if (key === 'overlaps') {
        curFields.hitCircleOverlap = srcFields.hitCircleOverlap;
        curFields.scoreOverlap = srcFields.scoreOverlap;
        curFields.comboOverlap = srcFields.comboOverlap;
        iniChanged = true;
      } else if (key === 'hudlayout' && srcFiles.has('mainhudcomponents.json')) {
        try {
          state.project.hudLayout = JSON.parse(await srcFiles.get('mainhudcomponents.json').text());
          state.project.hudLayoutEnabled = true;
        } catch {}
      } else if (key === 'cursor') {
        for (const ck of CURSOR_KEYS) {
          if (srcGroups.has(ck)) replaceSlotFiles(ck, srcGroups.get(ck));
        }
      } else if (key === 'hitsounds' && srcGroups.has('hitsounds')) {
        replaceSlotFiles('hitsounds', srcGroups.get('hitsounds'));
      } else if (key === 'allsounds') {
        for (const sk of SOUND_KEYS) {
          if (srcGroups.has(sk)) replaceSlotFiles(sk, srcGroups.get(sk));
        }
      } else if (key === 'results' && srcGroups.has('results')) {
        replaceSlotFiles('results', srcGroups.get('results'));
      }
    }

    if (iniChanged) commitIniFields(curFields);
    markDirty(true);
    closeModals();
    await refreshAll();
    showToast(`Partes importadas de "${skin.name}"!`);
  };

  // Global drag-and-drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    dragDepth++;
    $('dragOverlay').hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $('dragOverlay').hidden = true;
  });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    $('dragOverlay').hidden = true;
    try {
      const { name, files } = await readDroppedItems(e.dataTransfer);
      if (files.size > 0) {
        await importSkinAndAddToLibrary(name, files, true);
      }
    } catch (err) {
      showToast(`Erro ao importar arquivos: ${err.message}`, true);
    }
  });
}

async function init() {
  // Restore theme
  const savedTheme = await getSetting('theme', 'osu-dark');
  $('themeSelect').value = savedTheme;
  applyTheme(savedTheme);

  // Initialize previews & HUD editor
  scenePreview = new GameplayScenePreview($('scenePreviewCanvas'), spriteCache, audio, { isMini: true });
  fullPreview = new GameplayScenePreview($('fullPreviewCanvas'), spriteCache, audio, {
    isMini: false,
    onTimeUpdate: (ms) => {
      if (!previewScrubbing) {
        $('fullTimeline').value = String(Math.round(ms));
        $('fullTimeLabel').textContent = `${fmtTimeMs(ms)} / ${fmtTimeMs(DEMO_DURATION_MS)}`;
      }
    },
  });
  syncPreviewOptionsToEngines();
  hudEditor = new HudLayoutEditor($('hudEditorCanvas'), spriteCache, (layout, selected, kind) => {
    state.project.hudLayout = layout;
    if (kind === 'commit') markDirty(true);
    syncHudInspector(layout, selected);
  });

  bindEvents();

  // Load starter skin
  const starter = await createStarterSkin();
  state.project.name = starter.name;
  state.project.skinIni = starter.skinIni;
  state.project.files = starter.files;
  state.iniFields = fieldsFromIni(starter.skinIni);

  await refreshLibraryData();
  await refreshAll();

  scenePreview.start();
}

init().catch((err) => {
  console.error('Initialization failed:', err);
  showToast('Erro ao inicializar o estúdio. Veja o console.', true);
});
