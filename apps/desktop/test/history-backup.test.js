const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const backup = require('../ui/js/history-backup');
const { sanitizeEntry, buildBackup, serializeBackup, parseBackup, mergeHistory } = backup;
const entry = { id: 0, goal: 'task' };
const clean = (fields) => sanitizeEntry({ ...entry, ...fields });
const date = '2026-01-01T00:00:00.000Z';
const header = { format: 'nuri-history-backup', version: 1 };

test('only records with valid ids are accepted', () => {
  for (const raw of [null, [], false, 1, 'task', { goal: 'task' }]) assert.equal(sanitizeEntry(raw), null);
  for (const id of ['', ' ', {}, NaN, Infinity]) assert.equal(clean({ id }), null);
});
test('zero and long ids become bounded strings', () => {
  assert.equal(clean().id, '0');
  assert.equal(clean({ id: 'a'.repeat(100) }).id.length, 64);
});
test('goal must contain text', () => {
  for (const goal of [false, [], '', ' ']) assert.equal(clean({ goal }), null);
  assert.equal(clean({ goal: 'a'.repeat(5000) }).goal.length, 4000);
});
test('only terminal statuses survive', () => {
  for (const status of ['done', 'error']) assert.equal(clean({ status }).status, status);
  assert.equal(clean({ status: 'running' }).status, '');
});
test('drops unknown fields and string flags', () => {
  assert.deepEqual(clean({ pinned: 'false', extra: true }), { id: '0', goal: 'task', status: '' });
  assert.equal(clean({ pinned: false }).pinned, false);
});
test('checks dates and keeps epoch zero', () => {
  for (const time of [NaN, '', 'bad', null, Infinity]) assert.equal(clean({ time }).time, undefined);
  for (const time of [date, 0]) assert.equal(clean({ time }).time, time);
});
test('limits optional fields', () => {
  for (const key of ['thread', 'scheduled', 'provider', 'mode', 'quality']) {
    assert.equal(clean({ [key]: 'x'.repeat(100) })[key].length, ['scheduled', 'thread'].includes(key) ? 64 : 32);
  }
  assert.equal(clean({ scheduled: true }).scheduled, true);
});
test('caps log and rejects non-record items', () => {
  assert.deepEqual(clean({ log: [null, [], 2, 'x', {}] }).log, [{}]);
  assert.equal(clean({ log: Array(400).fill({}) }).log.length, 300);
});
test('keeps only JSON values in nested arrays', () => {
  const values = [null, false, 1, undefined, Symbol(), 2n, () => {}, Infinity, NaN];
  assert.deepEqual(clean({ log: [{ values }] }).log[0].values, [null, false, 1]);
});
test('limits depth, key count, text and nested arrays', () => {
  const keys = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i, i]));
  const [item] = clean({ log: [{ keys, a: { b: { c: { d: {} } } }, text: 'x'.repeat(7000), values: Array(400).fill(1) }] }).log;
  assert.equal(Object.keys(item.keys).length, 40);
  assert.deepEqual(item.a.b.c, {});
  assert.equal(item.text.length, 6000);
  assert.equal(item.values.length, 300);
});
test('non-array input builds empty backup', () => {
  assert.deepEqual(buildBackup({}, 0), { ...header, exportedAt: new Date(0).toISOString(), count: 0, entries: [] });
});
test('counts valid entries and dates the backup', () => {
  assert.deepEqual(buildBackup([null, entry], Date.parse(date)), { ...header, exportedAt: date, count: 1, entries: [clean()] });
});
test('caps both build and import after validation', () => {
  const entries = [null, ...Array(501).fill(entry)];
  assert.equal(buildBackup(entries).count, 500);
  assert.equal(parseBackup(JSON.stringify({ ...header, entries })).count, 500);
});
test('pretty JSON round trips', () => {
  const text = serializeBackup([entry], Date.parse(date));
  assert.match(text, /\n  "format"/);
  assert.deepEqual(parseBackup(text), { ok: true, count: 1, exportedAt: date, entries: [clean()] });
});
for (const [error, inputs] of Object.entries({
  'too-large': ['가'.repeat(1800000)],
  'invalid-json': [null, '{'],
  'not-backup': ['null', '{}', ...[0, 1.5, '1'].map((version) => JSON.stringify({ ...header, version }))],
  'unsupported-version': [JSON.stringify({ ...header, version: 2 })],
  empty: [JSON.stringify(header), JSON.stringify({ ...header, entries: [null] })],
})) {
  test('parse rejects ' + error, () => {
    for (const input of inputs) assert.deepEqual(parseBackup(input), { ok: false, error });
  });
}
test('removes prototype keys throughout parsed logs', () => {
  const item = JSON.parse('{"__proto__":{"bad":true},"x":{"constructor":1,"prototype":2}}');
  const result = parseBackup(JSON.stringify({ ...header, entries: [{ ...entry, log: [item] }] }));
  assert.deepEqual(result.entries[0].log, [{ x: {} }]);
  assert.equal({}.bad, undefined);
});
test('merge keeps order and first match without modifying either input', () => {
  const existing = [entry, { ...entry, id: 3 }];
  const incoming = [{ ...entry, id: '0' }, { ...entry, id: 2 }, { id: 2, goal: 'later' }, { ...entry, id: 1 }];
  const before = structuredClone([existing, incoming]);
  const { list, added, skipped } = mergeHistory(existing, incoming);
  assert.deepEqual(list.map((h) => h.id), ['0', '3', '2', '1']);
  assert.equal(list[2].goal, 'task');
  assert.deepEqual([added, skipped], [2, 2]);
  assert.deepEqual([existing, incoming], before);
});
test('merge tolerates invalid lists', () => {
  assert.deepEqual(mergeHistory(null, {}), { list: [], added: 0, skipped: 0 });
});
test('history tools connect through preload and IPC', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const html = read('ui/index.html');
  assert.match(html, /history-filter\.js[^]*history-backup\.js[^]*js\/chat\.js/);
  for (const [button, action] of [['historyBackupBtn', 'export'], ['historyRestoreBtn', 'import']]) {
    assert.ok(html.includes(button) && read('ui/js/chat.js').includes(button));
    assert.ok(read('preload.js').includes(action + 'HistoryBackup'));
    for (const file of ['preload.js', 'src/ipc.js']) assert.ok(read(file).includes('history:' + action + '-backup'));
  }
  assert.match(read('ui/js/store.js'), /ANB.store = .*replaceAll/);
  assert.match(read('ui/js/chat.js'), /mergeHistory[^]*store.replaceAll/);
});

test('dialog cancellation, export, read-only import and localized errors', async (ctx) => {
  const Module = require('node:module');
  const { t } = require('../src/i18n');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nuri-backup-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const handlers = {};
  const ipc = { on() {}, handle(key, fn) { handlers[key] = fn; } };
  let selection = { canceled: true };
  const dialog = { showSaveDialog: async () => selection, showOpenDialog: async () => selection };
  const load = Module._load;
  try {
    Module._load = (req, ...args) => req === 'electron' ? { app: { getPath: () => dir }, dialog } : load(req, ...args);
    require('../src/ipc').registerIpc({ ipc, getWindow: () => null });
  } finally {
    Module._load = load;
  }
  const save = (list) => handlers['history:export-backup'](null, list);
  const restore = handlers['history:import-backup'];
  assert.equal(await save([entry]), null);
  assert.equal(await restore(), null);
  assert.equal((await save(null)).error, t('작업 기록을 백업하지 못했습니다.'));
  const base = path.join(dir, 'tasks');
  const file = base + '.json';
  selection = { filePath: base, filePaths: [file] };
  assert.equal((await restore()).error, t('작업 기록을 복원하지 못했습니다.'));
  assert.deepEqual(await save([entry, null]), { path: file, count: 1 });
  const text = fs.readFileSync(file, 'utf8');
  assert.deepEqual(await restore(), { entries: [clean()], count: 1, exportedAt: JSON.parse(text).exportedAt });
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  for (const invalid of ['{', '{}', serializeBackup([])]) {
    fs.writeFileSync(file, invalid);
    assert.equal((await restore()).error, t('Nuri 작업 기록 백업 파일이 아닙니다.'));
  }
  fs.writeFileSync(file, JSON.stringify({ ...header, version: 2 }));
  assert.equal((await restore()).error, t('지원하지 않는 백업 버전입니다.'));
  fs.truncateSync(file, backup.MAX_FILE_BYTES + 1);
  assert.equal((await restore()).error, t('백업 파일이 너무 큽니다.'));
  selection = { filePath: path.join(dir, 'missing', 'tasks.json') };
  assert.equal((await save([entry])).error, t('작업 기록을 백업하지 못했습니다.'));
});

test('restore reports retained entries and never retries without transcripts on quota failure', () => {
  const ANB = { state: { settings: { 'general.historyLimit': 1 } } };
  let stored;
  const localStorage = { setItem(_key, value) { stored = value; }, getItem() { return stored; } };
  const source = fs.readFileSync(path.join(__dirname, '../ui/js/store.js'), 'utf8');
  require('node:vm').runInNewContext(source, { ANB, localStorage });
  const list = [clean(), clean({ id: 1 }), clean({ id: 2, pinned: true })];
  const saved = ANB.store.replaceAll(list);
  assert.deepEqual(list.map((h) => saved.has(h)), [true, false, true]);
  assert.deepEqual(JSON.parse(stored), [list[2], list[0]]);
  ANB.store.replaceAll(null);
  let attempts = 0;
  localStorage.setItem = () => { attempts++; throw new Error('quota'); };
  assert.throws(() => ANB.store.replaceAll(list), /quota/);
  assert.equal(attempts, 1);
});
