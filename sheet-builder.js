/**
 * Core layout & pagination engine for Study Progress PDF Generator.
 * Pure ES module so it runs identically in the browser and in Node.js tests.
 */

export const DEFAULT_CONFIG = {
  title: '参考書 進捗管理表',
  showTitle: true,
  showMetaFields: true,
  showPageNumbers: true,
  showLegend: true,
  startNumber: 1,
  totalProblems: 262,
  useUnits: false,
  unitBreakMode: 'inline', // 'inline' | 'column' | 'page'
  includeUnassigned: false,
  units: [
    { id: 'u1', name: '第1章 数と式', start: 1, end: 40 },
    { id: 'u2', name: '第2章 集合と命題', start: 41, end: 80 },
    { id: 'u3', name: '第3章 2次関数', start: 81, end: 140 },
    { id: 'u4', name: '第4章 図形と計量', start: 141, end: 200 },
    { id: 'u5', name: '第5章 データの分析', start: 201, end: 262 },
  ],
  layoutMode: 'pages', // 'pages' | 'manual'
  targetPages: 2,
  rounds: 3,
  roundLabels: ['1回目', '2回目', '3回目', '4回目', '5回目'],
  memoWidth: 'normal', // 'none' | 'narrow' | 'normal' | 'wide'
  memoLabel: 'メモ',
  numberLabel: 'No.',
  checkStyle: 'box', // 'blank' | 'box' | 'split'
  groupEvery5: true,
  columnsPerPage: 4,
  rowsPerColumn: 40,
  orientation: 'portrait', // 'portrait' | 'landscape'
  theme: 'navy', // 'classic-blue' | 'navy' | 'emerald' | 'slate' | 'mono'
  headerTextColor: 'white', // 'white' | 'black'
};

/**
 * Clamp an integer to [min, max], returning fallback if NaN.
 */
export function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(String(value), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Validate unit definitions against startNumber..endNumber.
 * Returns { valid, errors, warnings, coveredCount, totalExpected, missingRanges }.
 */
export function validateUnits(config) {
  const startNum = clampInt(config.startNumber, 1, 9999, 1);
  const total = clampInt(config.totalProblems, 1, 5000, 160);
  const endNum = startNum + total - 1;
  const errors = [];
  const warnings = [];

  if (!config.useUnits) {
    return {
      valid: true,
      errors,
      warnings,
      coveredCount: total,
      totalExpected: total,
      missingRanges: [],
    };
  }

  const units = Array.isArray(config.units) ? config.units : [];
  if (units.length === 0) {
    errors.push('単元が1つも登録されていません。単元を追加してください。');
    return {
      valid: false,
      errors,
      warnings,
      coveredCount: 0,
      totalExpected: total,
      missingRanges: [[startNum, endNum]],
    };
  }

  const seen = new Map(); // problemNumber -> unitIndex
  const normalized = [];
  let unitTotalCount = 0;
  let minUnitStart = null;
  let maxUnitEnd = null;

  units.forEach((u, idx) => {
    const label = (u.name || '').trim() || `単元 ${idx + 1}`;
    const s = Number.parseInt(String(u.start), 10);
    const e = Number.parseInt(String(u.end), 10);

    if (Number.isNaN(s) || Number.isNaN(e)) {
      errors.push(`「${label}」の開始・終了番号を数値で入力してください。`);
      return;
    }
    if (s < 1 || e < 1) {
      errors.push(`「${label}」の問題番号は1以上にしてください。`);
      return;
    }
    if (s > e) {
      errors.push(`「${label}」の開始番号(${s})が終了番号(${e})より大きくなっています。`);
      return;
    }
    if (e - s + 1 > 5000) {
      errors.push(`「${label}」の問題数が多すぎます（5000問以内にしてください）。`);
      return;
    }

    unitTotalCount += e - s + 1;
    if (minUnitStart === null || s < minUnitStart) minUnitStart = s;
    if (maxUnitEnd === null || e > maxUnitEnd) maxUnitEnd = e;

    if (s < startNum || e > endNum) {
      warnings.push(
        `「${label}」(${s}〜${e})は設定範囲(${startNum}〜${endNum})の外を含んでいます。`
      );
    }

    let overlapWith = null;
    for (let n = s; n <= e; n += 1) {
      if (seen.has(n) && overlapWith === null) {
        overlapWith = seen.get(n);
      }
      seen.set(n, label);
    }
    if (overlapWith !== null) {
      warnings.push(`「${label}」(${s}〜${e})は「${overlapWith}」と番号が重複しています。`);
    }

    normalized.push({ name: label, start: s, end: e });
  });

  // Compute missing ranges within startNum..endNum
  const missingRanges = [];
  let rangeStart = null;
  let coveredInExpected = 0;
  for (let n = startNum; n <= endNum; n += 1) {
    if (seen.has(n)) {
      coveredInExpected += 1;
      if (rangeStart !== null) {
        missingRanges.push([rangeStart, n - 1]);
        rangeStart = null;
      }
    } else if (rangeStart === null) {
      rangeStart = n;
    }
  }
  if (rangeStart !== null) {
    missingRanges.push([rangeStart, endNum]);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    coveredCount: coveredInExpected,
    totalExpected: total,
    unitTotalCount,
    uniqueUnitCount: seen.size,
    minUnitStart,
    maxUnitEnd,
    missingRanges,
  };
}

/**
 * Format ranges like [[1, 10], [15, 15], [20, 30]] -> "1〜10, 15, 20〜30"
 */
export function formatRanges(ranges) {
  return ranges
    .map(([s, e]) => (s === e ? `${s}` : `${s}〜${e}`))
    .join(', ');
}

/**
 * Build the flat sequence of items (unit headers and problem rows) from config.
 * Each item is either:
 *   { type: 'unit', name: string, rangeText: string, breakBefore: 'none' | 'column' | 'page' }
 *   { type: 'problem', number: number, stripeIndex: number }
 */
export function buildItems(config) {
  const startNum = clampInt(config.startNumber, 1, 9999, 1);
  const total = clampInt(config.totalProblems, 1, 5000, 160);
  const endNum = startNum + total - 1;

  if (!config.useUnits) {
    const items = [];
    for (let i = 0; i < total; i += 1) {
      items.push({
        type: 'problem',
        number: startNum + i,
        stripeIndex: i,
      });
    }
    return items;
  }

  const units = Array.isArray(config.units) ? config.units : [];
  const validUnits = [];
  const covered = new Set();

  units.forEach((u, idx) => {
    const s = Number.parseInt(String(u.start), 10);
    const e = Number.parseInt(String(u.end), 10);
    if (Number.isNaN(s) || Number.isNaN(e) || s < 1 || e < s || e - s + 1 > 5000) {
      return;
    }
    const name = (u.name || '').trim() || `単元 ${idx + 1}`;
    validUnits.push({ name, start: s, end: e });
    for (let n = s; n <= e; n += 1) {
      covered.add(n);
    }
  });

  if (config.includeUnassigned) {
    let rangeStart = null;
    for (let n = startNum; n <= endNum; n += 1) {
      if (!covered.has(n)) {
        if (rangeStart === null) rangeStart = n;
      } else if (rangeStart !== null) {
        validUnits.push({ name: 'その他', start: rangeStart, end: n - 1 });
        rangeStart = null;
      }
    }
    if (rangeStart !== null) {
      validUnits.push({ name: 'その他', start: rangeStart, end: endNum });
    }
  }

  const breakMode = config.unitBreakMode || 'inline';
  const items = [];

  validUnits.forEach((u, idx) => {
    const rangeText = u.start === u.end ? `${u.start}` : `${u.start}〜${u.end}`;
    items.push({
      type: 'unit',
      name: u.name,
      rangeText,
      breakBefore: idx === 0 ? 'none' : breakMode,
    });
    for (let n = u.start; n <= u.end; n += 1) {
      items.push({
        type: 'problem',
        number: n,
        stripeIndex: n - u.start,
      });
    }
  });

  return items;
}

/**
 * Paginate items into A4 pages -> columns -> rows.
 * Prevents orphaned unit headers at the very bottom row of a column.
 *
 * Returns:
 *   {
 *     pages: Array<{ pageNumber: number, columns: Array<Array<Item>> }>,
 *     totalProblemsRendered: number,
 *     totalPages: number,
 *     columnsPerPage: number,
 *     rowsPerColumn: number,
 *   }
 */
export function buildPages(config) {
  const columnsPerPage = clampInt(config.columnsPerPage, 1, 6, 4);
  const rowsPerColumn = clampInt(config.rowsPerColumn, 10, 60, 40);
  const items = buildItems(config);

  const pages = [];
  let currentPage = [];
  let currentCol = [];

  const flushColumn = () => {
    if (currentCol.length > 0) {
      currentPage.push(currentCol);
      currentCol = [];
    }
    if (currentPage.length >= columnsPerPage) {
      pages.push({ pageNumber: pages.length + 1, columns: currentPage });
      currentPage = [];
    }
  };

  const flushPage = () => {
    if (currentCol.length > 0) {
      currentPage.push(currentCol);
      currentCol = [];
    }
    if (currentPage.length > 0) {
      pages.push({ pageNumber: pages.length + 1, columns: currentPage });
      currentPage = [];
    }
  };

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];

    if (item.type === 'unit') {
      if (item.breakBefore === 'page') {
        flushPage();
      } else if (item.breakBefore === 'column') {
        flushColumn();
      } else if (currentCol.length >= rowsPerColumn - 1) {
        // Avoid orphaned unit header as the sole last row of a column
        flushColumn();
      }
    } else if (currentCol.length >= rowsPerColumn) {
      flushColumn();
    }

    currentCol.push(item);
  }

  flushPage();

  const totalProblemsRendered = items.reduce(
    (acc, item) => acc + (item.type === 'problem' ? 1 : 0),
    0
  );

  return {
    pages,
    totalProblemsRendered,
    totalPages: pages.length,
    columnsPerPage,
    rowsPerColumn,
  };
}

/**
 * Find the most readable (columnsPerPage, rowsPerColumn) combination
 * to fit the sheet into `targetPages` A4 pages.
 *
 * Returns:
 *   {
 *     columnsPerPage: number,
 *     rowsPerColumn: number,
 *     targetPages: number,
 *     actualPages: number,
 *     fitted: boolean,
 *   }
 */
export function optimizeLayoutForPages(config) {
  const targetPages = clampInt(config.targetPages, 1, 50, 2);
  const isLandscape = config.orientation === 'landscape';
  const rounds = clampInt(config.rounds, 1, 5, 3);
  const hasMemo = (config.memoWidth || 'normal') !== 'none';

  const usableW = isLandscape ? 275 : 188;
  const pageH = isLandscape ? 210 : 297;
  const padV = isLandscape ? 20 : 24;
  const titleH = config.showTitle ? 14 : 0;
  const footerH = config.showPageNumbers || config.showLegend ? 7 : 0;
  const usableH = pageH - padV - titleH - footerH - 1;

  // Candidate column counts & row ranges by orientation
  const maxCols = isLandscape ? 6 : rounds >= 4 ? 4 : 5;
  const minRows = isLandscape ? 10 : 12;
  const maxRows = isLandscape ? 40 : 60;

  // Minimum comfortable width per block table (mm)
  const minComfortColW =
    11 + (hasMemo ? 14 : 0) + rounds * (config.checkStyle === 'split' ? 12 : 9.5);

  let best = null;
  let densest = null;

  for (let cols = 1; cols <= maxCols; cols += 1) {
    const colW = usableW / cols;

    // Track densest layout in case targetPages is physically unreachable
    const maxDensityRes = buildPages({
      ...config,
      columnsPerPage: cols,
      rowsPerColumn: maxRows,
    });
    if (
      !densest ||
      maxDensityRes.totalPages < densest.actualPages ||
      (maxDensityRes.totalPages === densest.actualPages && cols < densest.columnsPerPage)
    ) {
      densest = {
        columnsPerPage: cols,
        rowsPerColumn: maxRows,
        targetPages,
        actualPages: maxDensityRes.totalPages,
        fitted: maxDensityRes.totalPages <= targetPages,
      };
    }

    if (maxDensityRes.totalPages > targetPages) {
      continue;
    }

    // Binary search for the smallest rowsPerColumn that fits within targetPages
    let lo = minRows;
    let hi = maxRows;
    let bestRowsForCol = maxRows;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const res = buildPages({
        ...config,
        columnsPerPage: cols,
        rowsPerColumn: mid,
      });
      if (res.totalPages <= targetPages) {
        bestRowsForCol = mid;
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }

    const res = buildPages({
      ...config,
      columnsPerPage: cols,
      rowsPerColumn: bestRowsForCol,
    });

    const rowH = Math.min(8.2, usableH / (bestRowsForCol + 1));

    // Score readability & visual balance
    let score = 0;

    // 1. Exact page match is strongly preferred
    if (res.totalPages === targetPages) {
      score += 120;
    } else {
      score -= (targetPages - res.totalPages) * 40;
    }

    // 2. Comfortable row height (ideal 5.8mm - 7.8mm)
    if (rowH >= 5.8 && rowH <= 7.8) {
      score += 45;
    } else if (rowH >= 5.0) {
      score += 25 - Math.abs(rowH - 6.5) * 6;
    } else {
      score -= (5.0 - rowH) * 35;
    }

    // 3. Comfortable column width
    if (colW >= minComfortColW) {
      score += 35;
      // Slight penalty if single column is overly wide when 2+ columns look cleaner
      if (cols === 1 && colW > 140) score -= 15;
    } else {
      score -= (minComfortColW - colW) * 4.5;
    }

    // 4. Last-page fill balance (avoid having just 1 tiny trailing column if another cols fits cleanly)
    const lastPageCols = res.pages.length > 0 ? res.pages[res.pages.length - 1].columns.length : 0;
    const fillRatio = cols > 0 ? lastPageCols / cols : 1;
    score += fillRatio * 14;

    if (!best || score > best.score) {
      best = {
        score,
        columnsPerPage: cols,
        rowsPerColumn: bestRowsForCol,
        targetPages,
        actualPages: res.totalPages,
        fitted: true,
      };
    }
  }

  if (best) {
    return {
      columnsPerPage: best.columnsPerPage,
      rowsPerColumn: best.rowsPerColumn,
      targetPages: best.targetPages,
      actualPages: best.actualPages,
      fitted: true,
    };
  }

  return (
    densest || {
      columnsPerPage: 4,
      rowsPerColumn: 40,
      targetPages,
      actualPages: 1,
      fitted: true,
    }
  );
}

/**
 * Parse bulk unit text lines like:
 *   第1章 数と式, 1, 40
 *   第2章 集合と命題 41-80
 *   第3章 2次関数	81〜140
 */
export function parseBulkUnitsText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const units = [];
  lines.forEach((line, idx) => {
    // Pattern 1: "name, start, end" or tab-separated
    let match = line.match(/^(.+?)[,\t]\s*(\d+)\s*[,\t\-〜~]\s*(\d+)$/);
    if (!match) {
      // Pattern 2: "name 1-40" or "name 1〜40" or "name 1 40"
      match = line.match(/^(.+?)\s+(\d+)\s*[-〜~,\s]\s*(\d+)$/);
    }
    if (match) {
      const name = match[1].trim();
      const start = Number.parseInt(match[2], 10);
      const end = Number.parseInt(match[3], 10);
      if (name && !Number.isNaN(start) && !Number.isNaN(end)) {
        units.push({
          id: `u_bulk_${idx}_${Date.now()}`,
          name,
          start,
          end,
        });
      }
    }
  });
  return units;
}
