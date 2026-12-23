const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { taskMarkdown, taskFileName } = require('../src/task-markdown');

const now = new Date(2026, 1, 3, 4, 5);

test('exports metadata and transcript in replay order', () => {
  const log = [
    { t: 'user', text: '시작', files: ['a', 'b'] },
    { t: 'step', step: 1, label: '검색', thought: '첫 줄\n다음 줄' },
    { t: 'fail', text: '재시도' },
    { t: 'card', title: '결과', body: '본문', files: [{ name: 'a' }, 'b'], dir: 'work' },
    { t: 'note', text: '확인' },
    { t: 'plan', title: '정리', steps: [{ tool: 'ask', title: '질문', output: '답' }] },
    { t: 'plan_step', text: 'skip' },
  ];
  const entry = { goal: '보고서', provider: 'gpt', mode: 'desktop', status: 'done', scheduled: '매일', log };
  for (const time of [+now, now.toISOString()]) {
    assert.equal(taskMarkdown({ ...entry, time }), `# 작업 기록: 보고서
- 시각: 2026-02-03 04:05
- 모델: GPT
- 방식: 컴퓨터 제어
- 상태: 완료
- 예약 실행: 매일

## 대화 기록

**요청**

시작
첨부: a, b

### 단계 1 · 검색

> 생각: 첫 줄
> 다음 줄

> 실패: 재시도

### 결과

본문
- 파일: a
- 파일: b
- 폴더: work

> 확인

### 계획 · 정리

1. [ask] 질문
   → 답`);
  }
});

test('empty or missing log uses fallback', () => {
  for (const log of [[], undefined]) assert.match(taskMarkdown({ log }), /_대화 기록이 저장되지 않았습니다\._$/);
});

test('invalid fields and unknown items are harmless', () => {
  const md = taskMarkdown({ time: 'bad', goal: {}, log: [null, { t: 'other', text: 'skip' },
    { t: 'step' }, { t: 'card', body: { toString: null } }, { t: 'note', text: 42 }] });
  assert.doesNotMatch(md, /undefined|null|object Object|skip|시각/);
  assert.match(md, /> 42$/);
});

test('limits individual values and the document', () => {
  const item = { t: 'note', text: 'x'.repeat(70000) };
  assert.equal(taskMarkdown({ log: [item] }).split('> ')[1].length, 60000);
  assert.equal(taskMarkdown({ log: Array(10).fill(item) }).length, 500000);
});

test('title fits one line and 200 characters', () => {
  assert.equal(taskMarkdown({ goal: '  가\n  나\t' + '다'.repeat(210) }).split('\n')[0],
    '# 작업 기록: 가 나 ' + '다'.repeat(195) + '…');
});

test('safe local filename preserves Korean', () => {
  const name = (goal) => taskFileName(goal, now);
  assert.equal(name('..첫\t--작업\n\\/:*?"<>|\x01끝.-'), 'nuri-첫-작업-끝-20260203-0405.md');
  for (const goal of ['', 'CON', 'lpt9', '..']) assert.equal(name(goal), 'nuri-task-20260203-0405.md');
  assert.equal(name('가'.repeat(50)), name('가'.repeat(40)));
});

test('non-array history recovers on the next saved task', () => {
  let raw = '{}';
  const ANB = { state: {} };
  const localStorage = { getItem: () => raw, setItem: (_, data) => { raw = data; } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../ui/js/store'), 'utf8'), { ANB, localStorage });
  assert.equal(ANB.store.get(1), null);
  ANB.store.add({ id: 1 });
  ANB.store.appendLog(1, { t: 'note', text: 'ok' });
  assert.equal(ANB.store.get(1).log[0].text, 'ok');
});

test('export only writes to the dialog selection', async (ctx) => {
  const Module = require('node:module');
  const load = Module._load;
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'nuri-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let selection = { canceled: true };
  const dialog = { showSaveDialog: async () => selection };
  const app = { getPath: () => dir };
  let handler;
  const ipc = { on() {}, handle(key, fn) { if (key === 'history:export') handler = fn; } };
  try {
    Module._load = (req, ...args) => req === 'electron' ? { app, dialog } : load(req, ...args);
    require('../src/ipc').registerIpc({ ipc, getWindow: () => null });
  } finally {
    Module._load = load;
  }
  const entry = { goal: '../escape', path: path.join(dir, 'ignored') };
  assert.equal(await handler(null, entry), null);
  for (const name of ['report', 'report.markdown']) {
    selection = { filePath: path.join(dir, name) };
    assert.equal(await handler(null, 'bad'), null);
    const file = path.join(dir, name.includes('.') ? name : name + '.md');
    assert.deepEqual(await handler(null, entry), { path: file });
    assert.equal(fs.readFileSync(file, 'utf8'), taskMarkdown(entry));
  }
  selection = { filePath: path.join(dir, 'missing', 'file.md') };
  assert.ok((await handler(null, entry)).error);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['report.markdown', 'report.md']);
});
