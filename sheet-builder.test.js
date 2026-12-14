import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  buildItems,
  buildPages,
  formatRanges,
  optimizeLayoutForPages,
  parseBulkUnitsText,
  validateUnits,
} from './sheet-builder.js';

test('default 262 problems without units matches attached PDF layout (2 pages, 4 cols x 40 rows)', () => {
  const result = buildPages({
    ...DEFAULT_CONFIG,
    useUnits: false,
    totalProblems: 262,
    columnsPerPage: 4,
    rowsPerColumn: 40,
  });

  assert.equal(result.totalPages, 2);
  assert.equal(result.totalProblemsRendered, 262);

  // Page 1: 4 full columns (1-40, 41-80, 81-120, 121-160)
  assert.equal(result.pages[0].columns.length, 4);
  assert.equal(result.pages[0].columns[0][0].number, 1);
  assert.equal(result.pages[0].columns[0].at(-1).number, 40);
  assert.equal(result.pages[0].columns[3][0].number, 121);
  assert.equal(result.pages[0].columns[3].at(-1).number, 160);

  // Page 2: 3 columns (161-200, 201-240, 241-262) — no empty 4th column
  assert.equal(result.pages[1].columns.length, 3);
  assert.equal(result.pages[1].columns[0][0].number, 161);
  assert.equal(result.pages[1].columns[0].at(-1).number, 200);
  assert.equal(result.pages[1].columns[2][0].number, 241);
  assert.equal(result.pages[1].columns[2].at(-1).number, 262);
  assert.equal(result.pages[1].columns[2].length, 22);
});

test('units inline mode prevents orphaned unit header at bottom of column', () => {
  const result = buildPages({
    ...DEFAULT_CONFIG,
    useUnits: true,
    unitBreakMode: 'inline',
    columnsPerPage: 2,
    rowsPerColumn: 10,
    units: [
      { id: '1', name: '単元A', start: 1, end: 8 }, // 1 header + 8 rows = 9 rows
      { id: '2', name: '単元B', start: 9, end: 15 }, // would be row 10 if orphaned -> must move to col 2
    ],
  });

  assert.equal(result.totalPages, 1);
  assert.equal(result.pages[0].columns.length, 2);
  assert.equal(result.pages[0].columns[0].length, 9);
  assert.equal(result.pages[0].columns[0][0].type, 'unit');
  assert.equal(result.pages[0].columns[1][0].type, 'unit');
  assert.equal(result.pages[0].columns[1][0].name, '単元B');
});

test('units column break and page break modes work as expected', () => {
  const colRes = buildPages({
    ...DEFAULT_CONFIG,
    useUnits: true,
    unitBreakMode: 'column',
    columnsPerPage: 4,
    rowsPerColumn: 40,
    units: [
      { id: '1', name: 'A', start: 1, end: 5 },
      { id: '2', name: 'B', start: 6, end: 10 },
    ],
  });
  assert.equal(colRes.totalPages, 1);
  assert.equal(colRes.pages[0].columns.length, 2);

  const pageRes = buildPages({
    ...DEFAULT_CONFIG,
    useUnits: true,
    unitBreakMode: 'page',
    columnsPerPage: 4,
    rowsPerColumn: 40,
    units: [
      { id: '1', name: 'A', start: 1, end: 5 },
      { id: '2', name: 'B', start: 6, end: 10 },
    ],
  });
  assert.equal(pageRes.totalPages, 2);
  assert.equal(pageRes.pages[0].columns[0][0].name, 'A');
  assert.equal(pageRes.pages[1].columns[0][0].name, 'B');
});

test('validateUnits detects missing ranges, overlaps, and invalid start > end', () => {
  const res = validateUnits({
    ...DEFAULT_CONFIG,
    useUnits: true,
    startNumber: 1,
    totalProblems: 20,
    units: [
      { id: '1', name: 'A', start: 1, end: 10 },
      { id: '2', name: 'B', start: 8, end: 15 },
    ],
  });

  assert.equal(res.valid, true);
  assert.equal(res.warnings.length, 1);
  assert.deepEqual(res.missingRanges, [[16, 20]]);
  assert.equal(formatRanges(res.missingRanges), '16〜20');

  const errRes = validateUnits({
    ...DEFAULT_CONFIG,
    useUnits: true,
    startNumber: 1,
    totalProblems: 20,
    units: [{ id: '1', name: 'Bad', start: 10, end: 5 }],
  });
  assert.equal(errRes.valid, false);
  assert.equal(errRes.errors.length, 1);
});

test('includeUnassigned appends missing ranges as その他', () => {
  const items = buildItems({
    ...DEFAULT_CONFIG,
    useUnits: true,
    startNumber: 1,
    totalProblems: 10,
    includeUnassigned: true,
    units: [{ id: '1', name: 'A', start: 1, end: 6 }],
  });

  const unitNames = items.filter((i) => i.type === 'unit').map((i) => i.name);
  assert.deepEqual(unitNames, ['A', 'その他']);
  const numbers = items.filter((i) => i.type === 'problem').map((i) => i.number);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('optimizeLayoutForPages fits 262 problems into exact target pages (1, 2, 3)', () => {
  for (const targetPages of [1, 2, 3]) {
    const opt = optimizeLayoutForPages({
      ...DEFAULT_CONFIG,
      useUnits: false,
      totalProblems: 262,
      rounds: 2,
      targetPages,
    });
    assert.equal(opt.fitted, true);
    assert.equal(opt.actualPages, targetPages);
    const built = buildPages({
      ...DEFAULT_CONFIG,
      useUnits: false,
      totalProblems: 262,
      columnsPerPage: opt.columnsPerPage,
      rowsPerColumn: opt.rowsPerColumn,
    });
    assert.equal(built.totalPages, targetPages);
    assert.equal(built.totalProblemsRendered, 262);
  }
});

test('optimizeLayoutForPages reports fitted=false when problem count exceeds 1-page physical limit', () => {
  const opt = optimizeLayoutForPages({
    ...DEFAULT_CONFIG,
    useUnits: false,
    totalProblems: 1000,
    targetPages: 1,
  });
  assert.equal(opt.fitted, false);
  assert.ok(opt.actualPages > 1);
});

test('parseBulkUnitsText parses comma, range, and space-separated lines', () => {
  const parsed = parseBulkUnitsText(
    '第1章 数と式, 1, 40\n第2章 集合と命題 41-80\n第3章 2次関数\t81〜140'
  );
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].name, '第1章 数と式');
  assert.equal(parsed[0].start, 1);
  assert.equal(parsed[0].end, 40);
  assert.equal(parsed[1].name, '第2章 集合と命題');
  assert.equal(parsed[1].start, 41);
  assert.equal(parsed[1].end, 80);
  assert.equal(parsed[2].name, '第3章 2次関数');
  assert.equal(parsed[2].start, 81);
  assert.equal(parsed[2].end, 140);
});
