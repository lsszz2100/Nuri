(function (root) {
  const MAX_QUERY = 100;
  const MAX_TOKENS = 8;
  const isEntry = (h) => h !== null && typeof h === 'object';

  function normalizeQuery(q) {
    return typeof q === 'string' ? q.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY) : '';
  }

  function tokenize(q) {
    return normalizeQuery(q).toLowerCase().split(' ').filter(Boolean).slice(0, MAX_TOKENS);
  }

  function statusGroup(h) {
    return isEntry(h) && (h.status === 'done' || h.status === 'error') ? h.status : 'unfinished';
  }

  function filterHistory(list, opts = {}) {
    if (!Array.isArray(list)) return [];
    const tokens = tokenize(opts.query);
    const byStatus = ['done', 'error', 'unfinished'].includes(opts.status);
    return list.filter((h) => {
      if (!isEntry(h) || (byStatus && statusGroup(h) !== opts.status)) return false;
      if (!tokens.length) return true;
      if (typeof h.goal !== 'string') return false;
      const goal = h.goal.toLowerCase();
      return tokens.every((token) => goal.includes(token));
    });
  }

  function timestamp(h) {
    const time = h.time ?? h.id;
    if (typeof time === 'number') return time;
    if (typeof h.time === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(time)) return Date.parse(time);
    return NaN;
  }

  function summarizeActivity(list, now = Date.now()) {
    const value = now instanceof Date ? now.getTime() : now;
    const end = typeof value === 'number' && Number.isFinite(new Date(value).getTime()) ? value : Date.now();
    const monday = new Date(end);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const start = monday.setHours(0, 0, 0, 0);
    const days = new Set();
    const counts = { done: 0, error: 0, unfinished: 0 };
    let total = 0;
    for (const h of Array.isArray(list) ? list : []) {
      if (!isEntry(h)) continue;
      total++;
      const time = timestamp(h);
      if (!(time >= start && time <= end)) continue;
      counts[statusGroup(h)]++;
      days.add(new Date(time).toDateString());
    }
    const finished = counts.done + counts.error;
    return {
      total, week: finished + counts.unfinished,
      weekDone: counts.done, weekError: counts.error, weekUnfinished: counts.unfinished,
      successRate: finished ? Math.round(100 * counts.done / finished) : 0,
      activeDays: days.size,
    };
  }

  const api = { normalizeQuery, tokenize, statusGroup, filterHistory, summarizeActivity };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ANB.historyFilter = api;
})(typeof self !== 'undefined' ? self : this);
