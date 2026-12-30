const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { normalizeQuery, tokenize, statusGroup, filterHistory, summarizeActivity } = require('../ui/js/history-filter');

const tasks = Object.freeze([
  { goal: 'Alpha 보고서', status: 'done', pinned: true },
  { goal: 'beta ALPHA', status: 'error' },
  { goal: '보고서 작성', status: 'running' },
  { goal: 123 },
].map(Object.freeze));
const monday = new Date(2025, 0, 6).getTime();
const sunday = new Date(2025, 0, 12, 23, 59, 59, 999);
const summary = (list) => summarizeActivity(list, sunday);

test('non-string queries are empty', () => {
  for (const q of [null, undefined, 42, {}, []]) assert.equal(normalizeQuery(q), '');
});
test('collapse whitespace and preserve case', () => {
  assert.equal(normalizeQuery('  ABC\n  한글\t '), 'ABC 한글');
});
test('truncate after normalization', () => {
  assert.equal(normalizeQuery('   ' + '가'.repeat(101)), '가'.repeat(100));
});
test('lowercase at most eight tokens', () => {
  assert.deepEqual(tokenize(' A B C D E F G H I '), 'abcdefgh'.split(''));
  assert.deepEqual(tokenize('  '), []);
});
test('group terminal and other statuses', () => {
  assert.deepEqual(tasks.map(statusGroup), ['done', 'error', 'unfinished', 'unfinished']);
  for (const h of [null, 'done', 0, undefined]) assert.equal(statusGroup(h), 'unfinished');
});
test('ignore non-arrays and non-object entries', () => {
  assert.deepEqual(filterHistory({}), []);
  assert.deepEqual(filterHistory([null, tasks[0], 'x', 1]), [tasks[0]]);
});
test('empty search returns a new array in original order', () => {
  const result = filterHistory(tasks, { query: '  ' });
  assert.notEqual(result, tasks);
  assert.deepEqual(result, tasks);
  assert.equal(result[0], tasks[0]);
});
test('case insensitive substring search', () => {
  assert.deepEqual(filterHistory(tasks, { query: 'LpH' }), tasks.slice(0, 2));
});
test('require every token in any order', () => {
  assert.deepEqual(filterHistory(tasks, { query: '보고서 alpha' }), [tasks[0]]);
});
test('non-string goals cannot match tokens', () => {
  assert.deepEqual(filterHistory(tasks, { query: '123' }), []);
});
test('filter by status with all as fallback', () => {
  for (const status of ['all', 'unknown']) assert.deepEqual(filterHistory(tasks, { status }), tasks);
  assert.deepEqual(filterHistory(tasks, { status: 'done' }), [tasks[0]]);
  assert.deepEqual(filterHistory(tasks, { status: 'error' }), [tasks[1]]);
  assert.deepEqual(filterHistory(tasks, { status: 'unfinished' }), tasks.slice(2));
});
test('combine status and search over hundreds of entries', () => {
  const list = Array.from({ length: 200 }, () => tasks).flat();
  assert.deepEqual(filterHistory(list, { query: 'alpha', status: 'error' }), Array(200).fill(tasks[1]));
});
test('empty activity', () => {
  assert.deepEqual(summary([]), { total: 0, week: 0, weekDone: 0, weekError: 0,
    weekUnfinished: 0, successRate: 0, activeDays: 0 });
});
test('include local Monday midnight and now, exclude previous Sunday and future', () => {
  const list = [monday - 1, monday, +sunday, +sunday + 1].map((time) => ({ time }));
  assert.equal(summary(list).week, 2);
  assert.equal(summarizeActivity(list, monday).week, 1);
});
test('accept ISO, milliseconds and missing time with numeric id', () => {
  assert.equal(summary([{ time: new Date(monday).toISOString() }, { time: monday }, { id: monday }]).week, 3);
});
test('invalid times count only toward total, malformed entries are skipped', () => {
  const result = summary([null, 42, 'x', {}, { time: 'bad', id: monday }, { time: NaN }, { id: String(monday) }]);
  assert.equal(result.total, 4);
  assert.equal(result.week, 0);
});
test('weekly status counts and rounded success rate exclude unfinished from denominator', () => {
  const list = ['done', 'error', 'done', 'running'].map((status) => ({ time: monday, status }));
  assert.deepEqual(summary(list), { total: 4, week: 4, weekDone: 2, weekError: 1,
    weekUnfinished: 1, successRate: 67, activeDays: 1 });
});
test('no terminal tasks gives zero success rate', () => {
  assert.equal(summary([{ time: monday }]).successRate, 0);
});
test('count local days across midnight', () => {
  const midnight = +new Date(2025, 0, 7);
  assert.equal(summary([monday, midnight - 1, midnight].map((time) => ({ time }))).activeDays, 2);
});
test('invalid now falls back to current time', (t) => {
  t.mock.method(Date, 'now', () => monday);
  assert.equal(summarizeActivity([{ time: monday }], new Date(NaN)).week, 1);
});

test('sidebar events filter pinned and recent tasks while summary uses all tasks', () => {
  const nodes = {};
  const el = (_, cls, textContent) => ({
    textContent, children: [], value: '',
    cloneNode() {},
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; },
    addEventListener(type, fn) { assert.ok(!this[type]); this[type] = fn; },
  });
  const $ = (id) => nodes[id] ??= el();
  const list = tasks.slice(0, 2).map((h, id) => ({ ...h, id, time: monday }));
  const ANB = { $, el, state: {}, schedules: {}, svg() {}, store: { load: () => list },
    api: { onAgent() {}, onLoginBlocked() {} }, t: (key, data) => data ? String(data.week) : key };
  const context = vm.createContext({ ANB, document: el(), Date: class extends Date { static now() { return monday; } } });
  for (const file of ['history-filter', 'chat']) {
    vm.runInContext(fs.readFileSync(require.resolve('../ui/js/' + file), 'utf8'), context);
  }
  $('historyFilter').value = 'all';
  $('historySearch').value = '보고서';
  $('historySearch').input();
  assert.equal($('pinnedLabel').hidden, false);
  assert.equal($('pinnedList').children.length, 1);
  $('historyFilter').value = 'error';
  $('historyFilter').change();
  assert.equal($('pinnedLabel').hidden, true);
  assert.equal($('historyList').children[0].textContent, '조건에 맞는 작업이 없습니다');
  assert.equal($('historySummary').textContent, '2');
  assert.equal($('historySummary').hidden, false);
  $('historySearch').value = '';
  $('historySearch').input();
  assert.equal($('historyList').children[0].title, 'beta ALPHA');
  list.length = 0;
  ANB.chat.renderHistory();
  assert.equal($('historySummary').hidden, true);
});
