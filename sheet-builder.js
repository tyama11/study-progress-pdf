/**
 * Core layout & pagination engine for Study Progress PDF Generator.
 * Pure ES module so it runs identically in the browser and in Node.js tests.
 */

export const DEFAULT_CONFIG = {
  title: '',
  showTitle: false,
  showMetaFields: false,
  showPageNumbers: false,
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
  rounds: 2,
  roundLabels: ['1回目', '2回目', '3回目', '4回目', '5回目'],
  memoWidth: 'normal', // 'none' | 'narrow' | 'normal' | 'wide'
  columnsPerPage: 4,
  rowsPerColumn: 40,
  orientation: 'portrait', // 'portrait' | 'landscape'
  theme: 'classic-blue', // 'classic-blue' | 'navy' | 'emerald' | 'slate' | 'mono'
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
