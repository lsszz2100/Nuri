'use strict';

const models = { gemini: 'Gemini', claude: 'Claude', gpt: 'GPT' };
const modes = { browser: '브라우저 자동화', desktop: '컴퓨터 제어', autopilot: '오토파일럿', assistant: '어시스턴트' };
const statuses = { done: '완료', error: '오류', stopped: '중지됨', running: '진행 중', '': '진행 중' };

function text(value) {
  try {
    return value == null ? '' : String(value).slice(0, 60000).replaceAll('[object Object]', '');
  } catch {
    return '';
  }
}

function localTime(date) {
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function taskFileName(goal, now = new Date()) {
  let stem = Array.from(text(goal).replace(/[\r\n\t]/g, ' ').replace(/[\\/:*?"<>|\x00-\x1f\x7f-\x9f]/g, '')
    .replace(/[\s-]+/g, '-').replace(/^[-.]+/, '')).slice(0, 40).join('').replace(/[-.]+$/, '');
  if (!stem || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem)) stem = 'task';
  return `nuri-${stem}-${localTime(now).replace(/[-:]/g, '').replace(' ', '-')}.md`;
}

const line = (value) => text(value).replace(/\s+/g, ' ').trim();
const quote = (value) => '> ' + value.replace(/\r\n?|\n/g, '\n> ');
const list = (value) => Array.isArray(value) ? value : [];
const fileName = (file) => line(file?.name ?? file);

function taskMarkdown(entry) {
  let result = '';
  const full = () => result.length >= 500000;
  function add(part) {
    result += part.slice(0, 500000 - result.length);
  }
  function meta(key, value) {
    if (value) add(`\n- ${key}: ${value}`);
  }
  function label(names, key) {
    return typeof key === 'string' && Object.hasOwn(names, key) ? names[key] : '';
  }
  try {
    const goal = Array.from(line(entry?.goal));
    add('# 작업 기록: ' + (goal.length > 200 ? goal.slice(0, 199).join('') + '…' : goal.join('')));
    const time = entry?.time;
    if (typeof time === 'number' || typeof time === 'string') meta('시각', localTime(new Date(time)));
    meta('모델', label(models, entry?.provider));
    meta('방식', label(modes, entry?.mode));
    meta('상태', label(statuses, entry?.status));
    meta('예약 실행', line(entry?.scheduled));
    add('\n\n## 대화 기록');
    const log = list(entry?.log);
    if (!log.length) add('\n\n_대화 기록이 저장되지 않았습니다._');
    for (const item of log) {
      if (full()) break;
      switch (item?.t) {
        case 'user': {
          add('\n\n**요청**\n\n' + text(item.text));
          let first = true;
          for (const file of list(item.files)) {
            if (full()) break;
            const name = fileName(file);
            if (!name) continue;
            add((first ? '\n첨부: ' : ', ') + name);
            first = false;
          }
          break;
        }
        case 'step': {
          add(`\n\n### 단계 ${line(item.step)} · ${line(item.label)}`);
          const thought = text(item.thought);
          if (thought) add('\n\n' + quote('생각: ' + thought));
          break;
        }
        case 'fail':
        case 'note':
          add('\n\n' + quote((item.t === 'fail' ? '실패: ' : '') + text(item.text)));
          break;
        case 'card':
          add('\n\n### ' + line(item.title) + '\n\n' + text(item.body));
          for (const file of list(item.files)) {
            if (full()) break;
            meta('파일', fileName(file));
          }
          meta('폴더', line(item.dir));
          break;
        case 'plan':
          add('\n\n### 계획 · ' + line(item.title) + '\n');
          for (const [index, step] of list(item.steps).entries()) {
            if (full()) break;
            add(`\n${index + 1}. [${line(step?.tool)}] ${line(step?.title)}`);
            const output = text(step?.output);
            if (output) add('\n   → ' + output);
          }
          break;
      }
    }
  } catch {
    // Keep the readable part of a damaged entry.
  }
  return result;
}

module.exports = { taskMarkdown, taskFileName };
