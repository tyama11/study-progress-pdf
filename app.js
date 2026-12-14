import {
  DEFAULT_CONFIG,
  buildPages,
  clampInt,
  formatRanges,
  optimizeLayoutForPages,
  parseBulkUnitsText,
  validateUnits,
} from './sheet-builder.js?v=3';

const STORAGE_KEY_CURRENT = 'study_progress_pdf_current_v2';
const STORAGE_KEY_PRESETS = 'study_progress_pdf_presets_v1';

const $ = (id) => document.getElementById(id);

const dom = {
  inputTotalProblems: $('inputTotalProblems'),
  inputStartNumber: $('inputStartNumber'),
  problemRangeHint: $('problemRangeHint'),
  inputShowTitle: $('inputShowTitle'),
  titleOptionsBox: $('titleOptionsBox'),
  inputTitle: $('inputTitle'),
  inputShowMetaFields: $('inputShowMetaFields'),

  inputUseUnits: $('inputUseUnits'),
  unitToggleLabel: $('unitToggleLabel'),
  unitOffHint: $('unitOffHint'),
  unitEditorBox: $('unitEditorBox'),
  unitStatusBox: $('unitStatusBox'),
  unitList: $('unitList'),
  btnAddUnit: $('btnAddUnit'),
  btnFillRemaining: $('btnFillRemaining'),
  btnToggleBulk: $('btnToggleBulk'),
  bulkUnitBox: $('bulkUnitBox'),
  textareaBulkUnits: $('textareaBulkUnits'),
  btnApplyBulkUnits: $('btnApplyBulkUnits'),
  selectUnitBreakMode: $('selectUnitBreakMode'),
  inputIncludeUnassigned: $('inputIncludeUnassigned'),

  layoutModeBtns: Array.from(document.querySelectorAll('[data-layout-mode]')),
  pageModeBox: $('pageModeBox'),
  manualModeBox: $('manualModeBox'),
  inputTargetPages: $('inputTargetPages'),
  pageQuickBtns: Array.from(document.querySelectorAll('[data-pages]')),
  autoLayoutNote: $('autoLayoutNote'),

  selectRounds: $('selectRounds'),
  selectCheckStyle: $('selectCheckStyle'),
  selectMemoWidth: $('selectMemoWidth'),
  inputNumberLabel: $('inputNumberLabel'),
  inputMemoLabel: $('inputMemoLabel'),
  roundLabelsGrid: $('roundLabelsGrid'),
  selectColumnsPerPage: $('selectColumnsPerPage'),
  inputRowsPerColumn: $('inputRowsPerColumn'),
  selectTheme: $('selectTheme'),
  selectOrientation: $('selectOrientation'),
  selectHeaderTextColor: $('selectHeaderTextColor'),
  inputGroupEvery5: $('inputGroupEvery5'),
  inputShowLegend: $('inputShowLegend'),
  inputShowPageNumbers: $('inputShowPageNumbers'),

  btnPresetModern: $('btnPresetModern'),
  btnPresetUnits: $('btnPresetUnits'),
  btnPresetClassic: $('btnPresetClassic'),

  inputPresetName: $('inputPresetName'),
  btnSavePreset: $('btnSavePreset'),
  savedPresetList: $('savedPresetList'),

  summaryBadge: $('summaryBadge'),
  btnPrintPdf: $('btnPrintPdf'),
  previewViewport: $('previewViewport'),
  sheetsContainer: $('sheetsContainer'),
  zoomButtons: Array.from(document.querySelectorAll('.zoom-btn')),
};

let state = loadInitialState();
let zoomMode = 'fit'; // 'fit' | '0.75' | '1'
let dynamicPageStyleEl = null;

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CURRENT);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...cloneDeep(DEFAULT_CONFIG),
        ...parsed,
        units: Array.isArray(parsed.units)
          ? parsed.units
          : cloneDeep(DEFAULT_CONFIG.units),
        roundLabels: Array.isArray(parsed.roundLabels)
          ? parsed.roundLabels
          : [...DEFAULT_CONFIG.roundLabels],
      };
    }
  } catch {
    // ignore storage errors
  }
  return cloneDeep(DEFAULT_CONFIG);
}

function saveCurrentState() {
  try {
    localStorage.setItem(STORAGE_KEY_CURRENT, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function loadSavedPresets() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESETS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSavedPresets(presets) {
  try {
    localStorage.setItem(STORAGE_KEY_PRESETS, JSON.stringify(presets));
  } catch {
    // ignore storage errors
  }
}

function syncLayoutModeUI() {
  const isPages = state.layoutMode !== 'manual';
  dom.layoutModeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.layoutMode === (isPages ? 'pages' : 'manual'));
  });
  dom.pageModeBox.classList.toggle('hidden', !isPages);
  dom.manualModeBox.classList.toggle('hidden', isPages);

  dom.pageQuickBtns.forEach((btn) => {
    const p = Number.parseInt(btn.dataset.pages, 10);
    btn.classList.toggle('active', p === clampInt(state.targetPages, 1, 50, 2));
  });
}

function syncControlsFromState() {
  dom.inputTotalProblems.value = state.totalProblems;
  dom.inputStartNumber.value = state.startNumber;
  dom.inputShowTitle.checked = Boolean(state.showTitle);
  dom.titleOptionsBox.classList.toggle('hidden', !state.showTitle);
  dom.inputTitle.value = state.title || '';
  dom.inputShowMetaFields.checked = Boolean(state.showMetaFields);

  dom.inputUseUnits.checked = Boolean(state.useUnits);
  dom.unitToggleLabel.textContent = state.useUnits ? '設定する' : '設定しない';
  dom.unitOffHint.classList.toggle('hidden', state.useUnits);
  dom.unitEditorBox.classList.toggle('hidden', !state.useUnits);
  dom.selectUnitBreakMode.value = state.unitBreakMode || 'inline';
  dom.inputIncludeUnassigned.checked = Boolean(state.includeUnassigned);

  dom.inputTargetPages.value = state.targetPages ?? 2;
  syncLayoutModeUI();

  dom.selectRounds.value = String(state.rounds);
  dom.selectCheckStyle.value = state.checkStyle || 'box';
  dom.selectMemoWidth.value = state.memoWidth || 'normal';
  dom.inputNumberLabel.value = state.numberLabel ?? '';
  dom.inputMemoLabel.value = state.memoLabel ?? '';
  dom.selectColumnsPerPage.value = String(state.columnsPerPage);
  dom.inputRowsPerColumn.value = state.rowsPerColumn;
  dom.selectTheme.value = state.theme || 'navy';
  dom.selectOrientation.value = state.orientation || 'portrait';
  dom.selectHeaderTextColor.value = state.headerTextColor || 'white';
  dom.inputGroupEvery5.checked = Boolean(state.groupEvery5);
  dom.inputShowLegend.checked = Boolean(state.showLegend);
  dom.inputShowPageNumbers.checked = Boolean(state.showPageNumbers);

  renderRoundLabelInputs();
  renderUnitEditorList();
  renderSavedPresets();
}

function renderRoundLabelInputs() {
  const rounds = clampInt(state.rounds, 1, 5, 3);
  dom.roundLabelsGrid.innerHTML = '';
  for (let i = 0; i < rounds; i += 1) {
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 12;
    input.value = state.roundLabels[i] ?? `${i + 1}回目`;
    input.placeholder = `${i + 1}回目`;
    input.setAttribute('aria-label', `${i + 1}列目の見出し`);
    input.addEventListener('input', (e) => {
      state.roundLabels[i] = e.target.value;
      saveCurrentState();
      renderPreview();
    });
    dom.roundLabelsGrid.appendChild(input);
  }
}

function renderUnitEditorList() {
  dom.unitList.innerHTML = '';

  state.units.forEach((unit, idx) => {
    const item = document.createElement('div');
    item.className = 'unit-item';

    const top = document.createElement('div');
    top.className = 'unit-item-top';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = unit.name;
    nameInput.placeholder = `単元 ${idx + 1}（例：第${idx + 1}章）`;
    nameInput.setAttribute('aria-label', `単元${idx + 1}の名前`);
    nameInput.addEventListener('input', (e) => {
      state.units[idx].name = e.target.value;
      saveCurrentState();
      renderUnitStatus();
      renderPreview();
    });

    const btns = document.createElement('div');
    btns.className = 'unit-item-btns';

    const btnUp = document.createElement('button');
    btnUp.type = 'button';
    btnUp.className = 'icon-btn';
    btnUp.title = '上へ移動';
    btnUp.textContent = '↑';
    btnUp.disabled = idx === 0;
    btnUp.addEventListener('click', () => moveUnit(idx, -1));

    const btnDown = document.createElement('button');
    btnDown.type = 'button';
    btnDown.className = 'icon-btn';
    btnDown.title = '下へ移動';
    btnDown.textContent = '↓';
    btnDown.disabled = idx === state.units.length - 1;
    btnDown.addEventListener('click', () => moveUnit(idx, 1));

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'icon-btn danger';
    btnDel.title = '削除';
    btnDel.textContent = '×';
    btnDel.addEventListener('click', () => removeUnit(idx));

    btns.append(btnUp, btnDown, btnDel);
    top.append(nameInput, btns);

    const bottom = document.createElement('div');
    bottom.className = 'unit-item-bottom';

    const startInput = document.createElement('input');
    startInput.type = 'number';
    startInput.min = '1';
    startInput.max = '9999';
    startInput.value = unit.start;
    startInput.setAttribute('aria-label', `単元${idx + 1}の開始番号`);

    const tilde = document.createElement('span');
    tilde.textContent = '〜';

    const endInput = document.createElement('input');
    endInput.type = 'number';
    endInput.min = '1';
    endInput.max = '9999';
    endInput.value = unit.end;
    endInput.setAttribute('aria-label', `単元${idx + 1}の終了番号`);

    const countBadge = document.createElement('span');
    countBadge.className = 'unit-count-badge';
    const updateCountBadge = () => {
      const s = Number.parseInt(String(state.units[idx].start), 10);
      const e = Number.parseInt(String(state.units[idx].end), 10);
      if (!Number.isNaN(s) && !Number.isNaN(e) && e >= s) {
        countBadge.textContent = `${e - s + 1}問`;
      } else {
        countBadge.textContent = '要確認';
      }
    };
    updateCountBadge();

    startInput.addEventListener('input', (e) => {
      state.units[idx].start = e.target.value;
      updateCountBadge();
      saveCurrentState();
      renderUnitStatus();
      renderPreview();
    });

    endInput.addEventListener('input', (e) => {
      state.units[idx].end = e.target.value;
      updateCountBadge();
      saveCurrentState();
      renderUnitStatus();
      renderPreview();
    });

    bottom.append(startInput, tilde, endInput, countBadge);
    item.append(top, bottom);
    dom.unitList.appendChild(item);
  });

  renderUnitStatus();
}

function syncTotalProblemsToUnits(info) {
  if (info.minUnitStart === null || info.maxUnitEnd === null) return;
  state.startNumber = info.minUnitStart;
  state.totalProblems = Math.max(1, info.maxUnitEnd - info.minUnitStart + 1);
  dom.inputStartNumber.value = state.startNumber;
  dom.inputTotalProblems.value = state.totalProblems;
  saveCurrentState();
  renderUnitStatus();
  renderPreview();
}

function renderUnitStatus() {
  if (!state.useUnits) return;
  const info = validateUnits(state);

  dom.unitStatusBox.className = 'unit-status';
  dom.unitStatusBox.innerHTML = '';

  const textDiv = document.createElement('div');
  dom.unitStatusBox.appendChild(textDiv);

  if (info.errors.length > 0) {
    dom.unitStatusBox.classList.add('err');
    textDiv.textContent = info.errors[0];
    return;
  }

  const startNum = clampInt(state.startNumber, 1, 9999, 1);
  const endNum = startNum + info.totalExpected - 1;
  const hasMismatch =
    info.missingRanges.length > 0 ||
    info.warnings.length > 0 ||
    info.unitTotalCount !== info.totalExpected;

  if (!hasMismatch) {
    dom.unitStatusBox.classList.add('ok');
    textDiv.textContent = `全 ${info.totalExpected} 問（${startNum}〜${endNum}）が単元に一致しています。`;
    return;
  }

  dom.unitStatusBox.classList.add('warn');
  const lines = [];
  if (info.warnings.length > 0) {
    lines.push(info.warnings[0]);
  }
  if (info.missingRanges.length > 0) {
    lines.push(
      `未割当: ${formatRanges(info.missingRanges)}（単元合計 ${info.unitTotalCount}問 / 総問題数 ${info.totalExpected}問）`
    );
  } else if (info.unitTotalCount !== info.totalExpected) {
    lines.push(
      `単元合計 ${info.unitTotalCount}問 と総問題数 ${info.totalExpected}問 が不一致です。`
    );
  }
  lines.push(
    state.includeUnassigned
      ? '※現在は未割当も「その他」として出力されます。'
      : '※現在は単元で指定した番号のみ出力されます。'
  );
  textDiv.textContent = lines.join(' ');

  const actions = document.createElement('div');
  actions.className = 'unit-status-actions';

  if (info.minUnitStart !== null && info.maxUnitEnd !== null) {
    const targetCount = info.maxUnitEnd - info.minUnitStart + 1;
    if (targetCount !== info.totalExpected || info.minUnitStart !== startNum) {
      const btnSync = document.createElement('button');
      btnSync.type = 'button';
      btnSync.className = 'unit-fix-btn';
      btnSync.textContent = `総問題数を単元に合わせる（${targetCount}問）`;
      btnSync.addEventListener('click', () => syncTotalProblemsToUnits(info));
      actions.appendChild(btnSync);
    }
  }

  if (info.missingRanges.length > 0) {
    const btnFill = document.createElement('button');
    btnFill.type = 'button';
    btnFill.className = 'unit-fix-btn';
    btnFill.textContent = '未割当を単元に追加';
    btnFill.addEventListener('click', fillRemainingUnits);
    actions.appendChild(btnFill);
  }

  if (actions.childElementCount > 0) {
    dom.unitStatusBox.appendChild(actions);
  }
}

function moveUnit(idx, delta) {
  const next = idx + delta;
  if (next < 0 || next >= state.units.length) return;
  const copy = [...state.units];
  [copy[idx], copy[next]] = [copy[next], copy[idx]];
  state.units = copy;
  saveCurrentState();
  renderUnitEditorList();
  renderPreview();
}

function removeUnit(idx) {
  state.units.splice(idx, 1);
  saveCurrentState();
  renderUnitEditorList();
  renderPreview();
}

function addUnit() {
  const startNum = clampInt(state.startNumber, 1, 9999, 1);
  const total = clampInt(state.totalProblems, 1, 5000, 160);
  const maxEnd = startNum + total - 1;

  let nextStart = startNum;
  if (state.units.length > 0) {
    const lastEnd = Number.parseInt(
      String(state.units[state.units.length - 1].end),
      10
    );
    if (!Number.isNaN(lastEnd)) {
      nextStart = lastEnd + 1;
    }
  }
  const nextEnd = Math.min(maxEnd, Math.max(nextStart, nextStart + 19));

  state.units.push({
    id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `第${state.units.length + 1}章`,
    start: nextStart,
    end: nextEnd,
  });
  saveCurrentState();
  renderUnitEditorList();
  renderPreview();
}

function fillRemainingUnits() {
  const info = validateUnits(state);
  if (info.missingRanges.length === 0) return;

  info.missingRanges.forEach(([s, e]) => {
    state.units.push({
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `第${state.units.length + 1}章`,
      start: s,
      end: e,
    });
  });
  saveCurrentState();
  renderUnitEditorList();
  renderPreview();
}

function renderSavedPresets() {
  const presets = loadSavedPresets();
  dom.savedPresetList.innerHTML = '';

  if (presets.length === 0) {
    const p = document.createElement('p');
    p.className = 'saved-preset-empty';
    p.textContent = '保存済みの設定はありません。';
    dom.savedPresetList.appendChild(p);
    return;
  }

  presets.forEach((preset, idx) => {
    const row = document.createElement('div');
    row.className = 'saved-preset-row';

    const nameBtn = document.createElement('span');
    nameBtn.className = 'saved-preset-name';
    nameBtn.textContent = preset.name;
    nameBtn.title = 'クリックして読み込み';
    nameBtn.addEventListener('click', () => {
      state = {
        ...cloneDeep(DEFAULT_CONFIG),
        ...cloneDeep(preset.config),
      };
      saveCurrentState();
      syncControlsFromState();
      renderPreview();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'icon-btn danger';
    delBtn.title = '削除';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      const updated = loadSavedPresets();
      updated.splice(idx, 1);
      saveSavedPresets(updated);
      renderSavedPresets();
    });

    row.append(nameBtn, delBtn);
    dom.savedPresetList.appendChild(row);
  });
}

function updateDynamicPrintOrientation() {
  if (!dynamicPageStyleEl) {
    dynamicPageStyleEl = document.createElement('style');
    document.head.appendChild(dynamicPageStyleEl);
  }
  const orient = state.orientation === 'landscape' ? 'landscape' : 'portrait';
  dynamicPageStyleEl.textContent = `@media print { @page { size: A4 ${orient}; margin: 0; } }`;
}

/**
 * Compute column widths inside a single block table (in %).
 * Guarantees enough physical mm width for `maxDigits` so problem numbers never clip.
 */
function computeSubColumnWidths(rounds, memoWidth, maxDigits, columnsPerPage, orientation) {
  const usableW = orientation === 'landscape' ? 275 : 188;
  const colW = usableW / Math.max(1, columnsPerPage);

  // Required physical mm for problem number column (tabular-nums + padding)
  const minNumMm = maxDigits >= 4 ? 10.6 : maxDigits === 3 ? 8.6 : 6.8;
  const minNumPct = (minNumMm / colW) * 100;
  const baseNumPct = rounds >= 4 ? 15 : 17;
  const numW = Math.min(34, Math.max(baseNumPct, Math.ceil(minNumPct)));

  let memoW = 0;
  if (memoWidth === 'narrow') memoW = 18;
  else if (memoWidth === 'normal') memoW = rounds <= 2 ? 36 : rounds === 3 ? 25 : 20;
  else if (memoWidth === 'wide') memoW = rounds <= 2 ? 44 : rounds === 3 ? 32 : 26;

  // Ensure attempt columns always retain enough space
  const minRoundsTotalPct = rounds * 12;
  if (numW + memoW + minRoundsTotalPct > 100) {
    memoW = Math.max(0, 100 - numW - minRoundsTotalPct);
  }

  const remaining = Math.max(20, 100 - numW - memoW);
  const roundW = remaining / rounds;
  return { numW, memoW, roundW };
}

/**
 * Compute row height (mm) and font size (pt) so rowsPerColumn + 1 header row
 * always fit cleanly inside A4 without overflowing to a blank page.
 */
function computeRowMetrics(effectiveCols, effectiveRows, maxDigits) {
  const isLandscape = state.orientation === 'landscape';
  const pageH = isLandscape ? 210 : 297;
  const padV = isLandscape ? 20 : 24;
  const titleH = state.showTitle ? 13 : 0;
  const footerH = state.showPageNumbers || state.showLegend ? 6.5 : 0;
  const usableH = pageH - padV - titleH - footerH - 1.2;

  const totalLines = effectiveRows + 1;
  const rawRowH = usableH / totalLines;
  const rowH = Math.min(8.2, Math.max(3.5, rawRowH));

  let fontPt = 8.5;
  if (rowH < 4.4) fontPt = 6.5;
  else if (rowH < 5.2) fontPt = 7.2;
  else if (rowH < 5.9) fontPt = 7.8;
  else if (effectiveCols >= 5 || state.rounds >= 4) fontPt = 7.5;

  let numFontPt = fontPt;
  if (maxDigits >= 4 && effectiveCols >= 5 && !isLandscape) {
    numFontPt = Math.min(numFontPt, 6.6);
  } else if (maxDigits >= 3 && effectiveCols >= 6 && !isLandscape) {
    numFontPt = Math.min(numFontPt, 6.8);
  }

  return {
    rowH: rowH.toFixed(2),
    fontPt: fontPt.toFixed(1),
    numFontPt: numFontPt.toFixed(1),
  };
}

function buildBlockTable(colItems, rounds, memoWidth, maxDigits, columnsPerPage, orientation) {
  const table = document.createElement('table');
  table.className = 'block-table';

  const { numW, memoW, roundW } = computeSubColumnWidths(
    rounds,
    memoWidth,
    maxDigits,
    columnsPerPage,
    orientation
  );
  const colgroup = document.createElement('colgroup');

  const colNum = document.createElement('col');
  colNum.style.width = `${numW}%`;
  colgroup.appendChild(colNum);

  if (memoW > 0) {
    const colMemo = document.createElement('col');
    colMemo.style.width = `${memoW}%`;
    colgroup.appendChild(colMemo);
  }

  for (let r = 0; r < rounds; r += 1) {
    const colR = document.createElement('col');
    colR.style.width = `${roundW}%`;
    colgroup.appendChild(colR);
  }
  table.appendChild(colgroup);

  // Header
  const thead = document.createElement('thead');
  const headTr = document.createElement('tr');

  const thNum = document.createElement('th');
  thNum.textContent = (state.numberLabel || '').trim();
  headTr.appendChild(thNum);

  if (memoW > 0) {
    const thMemo = document.createElement('th');
    thMemo.textContent = (state.memoLabel || '').trim();
    headTr.appendChild(thMemo);
  }

  for (let r = 0; r < rounds; r += 1) {
    const thR = document.createElement('th');
    thR.textContent = (state.roundLabels[r] ?? `${r + 1}回目`).trim() || `${r + 1}回目`;
    headTr.appendChild(thR);
  }
  thead.appendChild(headTr);
  table.appendChild(thead);

  // Body
  const tbody = document.createElement('tbody');
  const totalSubCols = 1 + (memoW > 0 ? 1 : 0) + rounds;
  const checkStyle = state.checkStyle || 'blank';
  const groupEvery5 = Boolean(state.groupEvery5);

  colItems.forEach((item, rowIdx) => {
    const tr = document.createElement('tr');
    if (item.type === 'unit') {
      tr.className = 'unit-row';
      const td = document.createElement('td');
      td.colSpan = totalSubCols;
      const inner = document.createElement('div');
      inner.className = 'unit-row-inner';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'unit-row-name';
      nameSpan.textContent = item.name;

      const rangeSpan = document.createElement('span');
      rangeSpan.className = 'unit-row-range';
      rangeSpan.textContent = item.rangeText;

      inner.append(nameSpan, rangeSpan);
      td.appendChild(inner);
      tr.appendChild(td);
    } else {
      const classes = [];
      if (item.stripeIndex % 2 === 1) classes.push('zebra');
      if (
        groupEvery5 &&
        (item.stripeIndex + 1) % 5 === 0 &&
        rowIdx < colItems.length - 1 &&
        colItems[rowIdx + 1].type === 'problem'
      ) {
        classes.push('group-divider');
      }
      if (classes.length > 0) tr.className = classes.join(' ');

      const tdNum = document.createElement('td');
      tdNum.className = 'col-num';
      tdNum.textContent = String(item.number);
      tr.appendChild(tdNum);

      if (memoW > 0) {
        const tdMemo = document.createElement('td');
        tdMemo.className = 'col-memo';
        tr.appendChild(tdMemo);
      }

      for (let r = 0; r < rounds; r += 1) {
        const tdR = document.createElement('td');
        tdR.className = 'col-round';
        if (checkStyle === 'box') {
          const box = document.createElement('span');
          box.className = 'check-box-glyph';
          tdR.appendChild(box);
        } else if (checkStyle === 'split') {
          const split = document.createElement('span');
          split.className = 'check-split-guide';
          tdR.appendChild(split);
        }
        tr.appendChild(tdR);
      }
    }
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  return table;
}

function renderPreview() {
  const startNum = clampInt(state.startNumber, 1, 9999, 1);
  const total = clampInt(state.totalProblems, 1, 5000, 160);
  const endNum = startNum + total - 1;
  dom.problemRangeHint.textContent = `問題番号: ${startNum} 〜 ${endNum}（全 ${total} 問）`;

  updateDynamicPrintOrientation();

  let effectiveConfig = state;
  if (state.layoutMode !== 'manual') {
    const opt = optimizeLayoutForPages(state);
    effectiveConfig = {
      ...state,
      columnsPerPage: opt.columnsPerPage,
      rowsPerColumn: opt.rowsPerColumn,
    };
    dom.autoLayoutNote.classList.toggle('warn', !opt.fitted);
    if (opt.fitted) {
      dom.autoLayoutNote.textContent =
        opt.actualPages === opt.targetPages
          ? `自動調整: ${opt.columnsPerPage}列 × ${opt.rowsPerColumn}行 → ぴったり ${opt.actualPages} ページ`
          : `自動調整: ${opt.columnsPerPage}列 × ${opt.rowsPerColumn}行（${opt.actualPages} ページに収まります）`;
    } else {
      dom.autoLayoutNote.textContent = `${opt.targetPages} ページには収まりません（最小 ${opt.actualPages} ページ: ${opt.columnsPerPage}列 × ${opt.rowsPerColumn}行）`;
    }
  }

  const layout = buildPages(effectiveConfig);
  dom.summaryBadge.textContent = `全 ${layout.totalPages} ページ / ${layout.totalProblemsRendered} 問（${layout.columnsPerPage}列×${layout.rowsPerColumn}行）`;

  dom.sheetsContainer.innerHTML = '';

  if (layout.pages.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-preview';
    empty.textContent = '表示する問題がありません。問題数または単元設定を確認してください。';
    dom.sheetsContainer.appendChild(empty);
    applyZoom();
    return;
  }

  const rounds = clampInt(state.rounds, 1, 5, 3);
  const memoWidth = state.memoWidth || 'normal';
  let maxNumberRendered = endNum;
  layout.pages.forEach((p) => {
    p.columns.forEach((col) => {
      col.forEach((item) => {
        if (item.type === 'problem' && item.number > maxNumberRendered) {
          maxNumberRendered = item.number;
        }
      });
    });
  });
  const maxDigits = String(maxNumberRendered).length;
  const { rowH, fontPt, numFontPt } = computeRowMetrics(
    layout.columnsPerPage,
    layout.rowsPerColumn,
    maxDigits
  );
  const isLandscape = state.orientation === 'landscape';
  const showFooter = Boolean(state.showPageNumbers || state.showLegend);

  layout.pages.forEach((page) => {
    const sheet = document.createElement('section');
    sheet.className = [
      'sheet',
      `theme-${state.theme || 'navy'}`,
      state.headerTextColor === 'black' ? 'header-fg-black' : '',
      isLandscape ? 'landscape' : '',
    ]
      .filter(Boolean)
      .join(' ');
    sheet.style.setProperty('--row-h', `${rowH}mm`);
    sheet.style.setProperty('--cell-font', `${fontPt}pt`);
    sheet.style.setProperty('--num-font', `${numFontPt}pt`);

    if (state.showTitle) {
      const header = document.createElement('header');
      header.className = 'sheet-header';

      const h2 = document.createElement('h2');
      h2.className = 'sheet-title';
      h2.textContent = (state.title || '').trim() || '参考書 進捗管理表';
      header.appendChild(h2);

      if (state.showMetaFields) {
        const meta = document.createElement('div');
        meta.className = 'sheet-meta';
        meta.innerHTML =
          '<span>開始日:<span class="sheet-meta-line"></span></span>' +
          '<span>修了日:<span class="sheet-meta-line"></span></span>';
        header.appendChild(meta);
      }

      sheet.appendChild(header);
    }

    const colsGrid = document.createElement('div');
    colsGrid.className = 'sheet-columns';
    colsGrid.style.setProperty('--cols', String(layout.columnsPerPage));

    page.columns.forEach((colItems) => {
      colsGrid.appendChild(
        buildBlockTable(
          colItems,
          rounds,
          memoWidth,
          maxDigits,
          layout.columnsPerPage,
          state.orientation
        )
      );
    });

    sheet.appendChild(colsGrid);

    if (showFooter) {
      const footer = document.createElement('footer');
      footer.className = 'sheet-footer';

      if (state.showLegend) {
        const legend = document.createElement('div');
        legend.className = 'sheet-legend';
        legend.textContent = '記号例： ○ 完答　△ ヒントあり・要復習　× 解けず';
        footer.appendChild(legend);
      }

      if (state.showPageNumbers) {
        const pageNum = document.createElement('div');
        pageNum.className = 'sheet-page-num';
        pageNum.textContent = `${page.pageNumber} / ${layout.totalPages}`;
        footer.appendChild(pageNum);
      }

      sheet.appendChild(footer);
    }

    dom.sheetsContainer.appendChild(sheet);
  });

  applyZoom();
}

function applyZoom() {
  const firstSheet = dom.sheetsContainer.querySelector('.sheet');
  if (!firstSheet) {
    dom.sheetsContainer.style.transform = '';
    return;
  }

  let scale = 1;
  if (zoomMode === 'fit') {
    const availW = Math.max(320, dom.previewViewport.clientWidth - 48);
    const prevTransform = dom.sheetsContainer.style.transform;
    dom.sheetsContainer.style.transform = 'none';
    const sheetW = firstSheet.offsetWidth || 794;
    dom.sheetsContainer.style.transform = prevTransform;
    scale = Math.min(1, availW / sheetW);
  } else {
    scale = Number.parseFloat(zoomMode) || 1;
  }

  dom.sheetsContainer.style.transform = `scale(${scale.toFixed(3)})`;
}

function bindEvents() {
  dom.inputTotalProblems.addEventListener('input', (e) => {
    state.totalProblems = clampInt(e.target.value, 1, 5000, state.totalProblems);
    saveCurrentState();
    renderUnitStatus();
    renderPreview();
  });

  dom.inputStartNumber.addEventListener('input', (e) => {
    state.startNumber = clampInt(e.target.value, 1, 9999, state.startNumber);
    saveCurrentState();
    renderUnitStatus();
    renderPreview();
  });

  dom.inputShowTitle.addEventListener('change', (e) => {
    state.showTitle = e.target.checked;
    dom.titleOptionsBox.classList.toggle('hidden', !state.showTitle);
    saveCurrentState();
    renderPreview();
  });

  dom.inputTitle.addEventListener('input', (e) => {
    state.title = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.inputShowMetaFields.addEventListener('change', (e) => {
    state.showMetaFields = e.target.checked;
    saveCurrentState();
    renderPreview();
  });

  dom.inputUseUnits.addEventListener('change', (e) => {
    state.useUnits = e.target.checked;
    dom.unitToggleLabel.textContent = state.useUnits ? '設定する' : '設定しない';
    dom.unitOffHint.classList.toggle('hidden', state.useUnits);
    dom.unitEditorBox.classList.toggle('hidden', !state.useUnits);
    saveCurrentState();
    renderUnitEditorList();
    renderPreview();
  });

  dom.btnAddUnit.addEventListener('click', addUnit);
  dom.btnFillRemaining.addEventListener('click', fillRemainingUnits);

  dom.btnToggleBulk.addEventListener('click', () => {
    dom.bulkUnitBox.classList.toggle('hidden');
    if (!dom.bulkUnitBox.classList.contains('hidden')) {
      dom.textareaBulkUnits.value = state.units
        .map((u) => `${u.name}, ${u.start}, ${u.end}`)
        .join('\n');
    }
  });

  dom.btnApplyBulkUnits.addEventListener('click', () => {
    const parsed = parseBulkUnitsText(dom.textareaBulkUnits.value);
    if (parsed.length === 0) return;
    state.units = parsed;
    dom.bulkUnitBox.classList.add('hidden');
    saveCurrentState();
    renderUnitEditorList();
    renderPreview();
  });

  dom.selectUnitBreakMode.addEventListener('change', (e) => {
    state.unitBreakMode = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.inputIncludeUnassigned.addEventListener('change', (e) => {
    state.includeUnassigned = e.target.checked;
    saveCurrentState();
    renderUnitStatus();
    renderPreview();
  });

  dom.layoutModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.layoutMode = btn.dataset.layoutMode === 'manual' ? 'manual' : 'pages';
      syncLayoutModeUI();
      saveCurrentState();
      renderPreview();
    });
  });

  dom.inputTargetPages.addEventListener('input', (e) => {
    state.targetPages = clampInt(e.target.value, 1, 50, state.targetPages || 2);
    syncLayoutModeUI();
    saveCurrentState();
    renderPreview();
  });

  dom.pageQuickBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.targetPages = clampInt(btn.dataset.pages, 1, 50, 2);
      dom.inputTargetPages.value = state.targetPages;
      syncLayoutModeUI();
      saveCurrentState();
      renderPreview();
    });
  });

  dom.selectRounds.addEventListener('change', (e) => {
    state.rounds = clampInt(e.target.value, 1, 5, 3);
    saveCurrentState();
    renderRoundLabelInputs();
    renderPreview();
  });

  dom.selectCheckStyle.addEventListener('change', (e) => {
    state.checkStyle = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.selectMemoWidth.addEventListener('change', (e) => {
    state.memoWidth = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.inputNumberLabel.addEventListener('input', (e) => {
    state.numberLabel = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.inputMemoLabel.addEventListener('input', (e) => {
    state.memoLabel = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.selectColumnsPerPage.addEventListener('change', (e) => {
    state.columnsPerPage = clampInt(e.target.value, 1, 6, 4);
    saveCurrentState();
    renderPreview();
  });

  dom.inputRowsPerColumn.addEventListener('input', (e) => {
    state.rowsPerColumn = clampInt(e.target.value, 10, 60, 40);
    saveCurrentState();
    renderPreview();
  });

  dom.selectTheme.addEventListener('change', (e) => {
    state.theme = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.selectOrientation.addEventListener('change', (e) => {
    state.orientation = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.selectHeaderTextColor.addEventListener('change', (e) => {
    state.headerTextColor = e.target.value;
    saveCurrentState();
    renderPreview();
  });

  dom.inputGroupEvery5.addEventListener('change', (e) => {
    state.groupEvery5 = e.target.checked;
    saveCurrentState();
    renderPreview();
  });

  dom.inputShowLegend.addEventListener('change', (e) => {
    state.showLegend = e.target.checked;
    saveCurrentState();
    renderPreview();
  });

  dom.inputShowPageNumbers.addEventListener('change', (e) => {
    state.showPageNumbers = e.target.checked;
    saveCurrentState();
    renderPreview();
  });

  // Quick Presets
  dom.btnPresetModern.addEventListener('click', () => {
    state = cloneDeep(DEFAULT_CONFIG);
    saveCurrentState();
    syncControlsFromState();
    renderPreview();
  });

  dom.btnPresetUnits.addEventListener('click', () => {
    state = {
      ...cloneDeep(DEFAULT_CONFIG),
      title: '参考書 進捗管理表（単元別）',
      useUnits: true,
      unitBreakMode: 'inline',
      layoutMode: 'pages',
      targetPages: 2,
      rounds: 3,
      checkStyle: 'box',
      groupEvery5: true,
    };
    saveCurrentState();
    syncControlsFromState();
    renderPreview();
  });

  dom.btnPresetClassic.addEventListener('click', () => {
    state = {
      ...cloneDeep(DEFAULT_CONFIG),
      title: '',
      showTitle: false,
      showMetaFields: false,
      showLegend: false,
      showPageNumbers: false,
      useUnits: false,
      layoutMode: 'manual',
      columnsPerPage: 4,
      rowsPerColumn: 40,
      rounds: 2,
      memoWidth: 'normal',
      numberLabel: '',
      memoLabel: '',
      checkStyle: 'blank',
      groupEvery5: false,
      theme: 'classic-blue',
      headerTextColor: 'white',
    };
    saveCurrentState();
    syncControlsFromState();
    renderPreview();
  });

  dom.btnSavePreset.addEventListener('click', () => {
    const rawName = (dom.inputPresetName.value || '').trim();
    const fallbackName = (state.title || '').trim() || `設定 (${state.totalProblems}問)`;
    const name = rawName || fallbackName;
    const presets = loadSavedPresets();
    presets.unshift({ name, config: cloneDeep(state) });
    saveSavedPresets(presets.slice(0, 20));
    dom.inputPresetName.value = '';
    renderSavedPresets();
  });

  dom.zoomButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      zoomMode = btn.dataset.zoom || 'fit';
      dom.zoomButtons.forEach((b) => b.classList.toggle('active', b === btn));
      applyZoom();
    });
  });

  dom.btnPrintPdf.addEventListener('click', () => {
    const prevTitle = document.title;
    if (state.showTitle && (state.title || '').trim()) {
      document.title = state.title.trim();
    }
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  });

  window.addEventListener('resize', applyZoom);
}

syncControlsFromState();
bindEvents();
renderPreview();
