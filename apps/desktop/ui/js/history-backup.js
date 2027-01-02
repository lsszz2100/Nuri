(function (root) {
  const FORMAT = 'nuri-history-backup';
  const VERSION = 1;
  const MAX_ENTRIES = 500;
  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_LOG_ITEMS = 300;
  const MAX_TEXT = 6000;
  const MAX_DEPTH = 4;
  const MAX_KEYS = 40;
  const MAX_ID = 64;
  const MAX_GOAL = 4000;
  const MAX_LABEL = 32;
  const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);
  const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const array = (v) => Array.isArray(v) ? v : [];
  const isoDate = (v) => typeof v === 'string' && v.length <= MAX_ID &&
    /^\d{4}-\d{2}-\d{2}(T\S+)?$/.test(v) && Number.isFinite(Date.parse(v));

  function cleanValue(v, depth = 0) {
    if (typeof v === 'string') return v.slice(0, MAX_TEXT);
    if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return v;
    if (depth >= MAX_DEPTH) return undefined;
    if (Array.isArray(v)) {
      return v.slice(0, MAX_LOG_ITEMS).map((item) => cleanValue(item, depth + 1))
        .filter((item) => item !== undefined);
    }
    if (!record(v)) return undefined;
    const result = {};
    for (const key of Object.keys(v).slice(0, MAX_KEYS)) {
      if (unsafeKeys.has(key) || key.length > MAX_TEXT) continue;
      const value = cleanValue(v[key], depth + 1);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  function sanitizeEntry(raw) {
    if (!record(raw)) return null;
    if (typeof raw.id !== 'string' && !Number.isFinite(raw.id)) return null;
    const id = String(raw.id).slice(0, MAX_ID);
    const goal = typeof raw.goal === 'string' ? raw.goal.slice(0, MAX_GOAL) : '';
    if (!id.trim() || !goal.trim()) return null;
    const status = ['done', 'error'].includes(raw.status) ? raw.status : '';
    const entry = { id, goal, status };
    if ((Number.isFinite(raw.time) && Number.isFinite(new Date(raw.time).getTime())) || isoDate(raw.time)) {
      entry.time = raw.time;
    }
    for (const key of ['mode', 'provider', 'quality', 'scheduled', 'thread']) {
      if (typeof raw[key] === 'string') {
        entry[key] = raw[key].slice(0, key === 'scheduled' || key === 'thread' ? MAX_ID : MAX_LABEL);
      }
    }
    if (typeof raw.pinned === 'boolean') entry.pinned = raw.pinned;
    if (typeof raw.scheduled === 'boolean') entry.scheduled = raw.scheduled;
    if (Array.isArray(raw.log)) {
      entry.log = raw.log.slice(0, MAX_LOG_ITEMS).filter(record).map((item) => cleanValue(item));
    }
    return entry;
  }

  function validEntries(list, limit = MAX_ENTRIES) {
    const entries = [];
    for (const raw of array(list)) {
      const entry = sanitizeEntry(raw);
      if (entry) entries.push(entry);
      if (entries.length >= limit) break;
    }
    return entries;
  }

  function buildBackup(list, now = Date.now()) {
    const entries = validEntries(list);
    return { format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(), count: entries.length, entries };
  }

  function serializeBackup(list, now = Date.now()) {
    return JSON.stringify(buildBackup(list, now), null, 2);
  }

  function parseBackup(text) {
    const fail = (error) => ({ ok: false, error });
    if (typeof text !== 'string') return fail('invalid-json');
    if (text.length > MAX_FILE_BYTES || new TextEncoder().encode(text).length > MAX_FILE_BYTES) return fail('too-large');
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return fail('invalid-json');
    }
    if (data?.format !== FORMAT || !Number.isInteger(data.version) || data.version < 1) return fail('not-backup');
    if (data.version > VERSION) return fail('unsupported-version');
    const entries = validEntries(data.entries);
    if (!entries.length) return fail('empty');
    const exportedAt = isoDate(data.exportedAt) ? data.exportedAt : null;
    return { ok: true, entries, exportedAt, count: entries.length };
  }

  function mergeHistory(existing, incoming) {
    const list = validEntries(existing, Infinity);
    const seen = new Set(list.map((entry) => entry.id));
    let added = 0;
    for (const raw of array(incoming)) {
      const entry = sanitizeEntry(raw);
      if (!entry || seen.has(entry.id)) continue;
      seen.add(entry.id);
      list.push(entry);
      added++;
    }
    return { list, added, skipped: array(incoming).length - added };
  }

  const api = { FORMAT, VERSION, MAX_ENTRIES, MAX_FILE_BYTES, MAX_LOG_ITEMS, MAX_TEXT,
    sanitizeEntry, buildBackup, serializeBackup, parseBackup, mergeHistory };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ANB.historyBackup = api;
})(typeof self !== 'undefined' ? self : this);
