// TasksApp.js (Nov 30 2026) against fake Apps Script services: no Google calls, invented data.
import fs from 'fs'; import vm from 'vm';
const src = fs.readFileSync(new URL('../apps-script/tasks-sync/TasksApp.js', import.meta.url), 'utf8');
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log('FAIL:', n, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); } };
function world({ ops = [], mode = 'on', key = 'K' } = {}) {
  const props = key ? { TASKS_BRIDGE_KEY: key } : {}, calls = [], writes = [], lists = [{ id: 'GL1', title: 'Cabin' }], gtasks = [{ id: 'G1', title: 'a', status: 'needsAction', updated: 'u', notes: 'n' }];
  const ctx = {
    Logger: { log() {} }, Utilities: { formatDate: (d, tz, f) => (f === 'H' ? '3' : '2026-12-01') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); } }) },
    SpreadsheetApp: { getActive: () => ({ getSheetByName: () => ({ clearContents() {}, getRange: () => ({ setValues: v => writes.push(['mirror', v.length]) }) }), insertSheet() {} }) },
    HtmlService: { createHtmlOutput: h => ({ html: h, setTitle() { return this; } }) },
    getOrCreateListId_: (n) => 'LIST-' + n,
    Tasks: { Tasklists: { list: () => ({ items: lists }) }, Tasks: { list: () => ({ items: gtasks }), insert: (b, l) => { writes.push(['insert', b.title, l]); return { id: 'NEW' + writes.length, updated: 'u2' }; }, patch: (b, l, id) => { writes.push(['patch', id, b.status || b.title]); return { id, updated: 'u3' }; }, remove: (l, id) => writes.push(['remove', id]) } },
    UrlFetchApp: { fetch: (url, o) => { const path = url.replace('https://maintenance-hub.brett-2f8.workers.dev', ''); calls.push({ method: o.method, path, body: o.payload ? JSON.parse(o.payload) : null, key: o.headers && o.headers['X-Tasks-Bridge'] }); let j = { ok: true };
      if (path === '/tasks/bridge/state') j = { ok: true, mode, cursor: 0 }; else if (path.startsWith('/tasks/sync/google?')) j = { ok: true, ops, cursor: 99 }; else if (path === '/tasks/bridge/claim') j = { ok: true, key: 'NEWKEY', mode: 'import' }; else if (path === '/tasks/mirror') j = { ok: true, header: ['ID'], rows: [['1']] };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(j) }; } },
  };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return { ctx, props, calls, writes };
}
{ const w = world({ key: '' }); w.ctx.syncWithTasksApp_(); t('not connected: does nothing at all', w.calls.length === 0); }
{ const w = world({ key: '' }); w.ctx.tasksAppConnect_('CODE'); t('connect stores the key it is given back, nobody sees it', w.props.TASKS_BRIDGE_KEY === 'NEWKEY' && w.calls[0].path === '/tasks/bridge/claim'); }
{ const w = world({ mode: 'import' }); w.ctx.syncWithTasksApp_(); t('import mode pushes everything and writes NOTHING to Google', w.writes.length === 0 && w.calls.some(c => c.path === '/tasks/sync/google' && c.body.tasks.length === 1) && !w.calls.some(c => c.path.startsWith('/tasks/sync/google?'))); t('every call carries the bridge key header', w.calls.every(c => c.key === 'K')); }
{ const w = world({ mode: 'off' }); w.ctx.syncWithTasksApp_(); t('off mode: only asks the state', w.calls.length === 1 && w.writes.length === 0); }
{
  const ops = Array.from({ length: 50 }, (_, i) => ({ op: 'create', task_id: 'T' + i, title: 'task ' + i, seq: i + 1, list_name: 'Projects' }));
  const w = world({ ops }); w.ctx.syncWithTasksApp_();
  t('on mode applies at most 40 Google writes per run', w.writes.filter(x => x[0] === 'insert').length === 40);
  t('cursor resumes after the 40th op, not past it', w.props.TASKS_APP_CURSOR === '40', w.props.TASKS_APP_CURSOR);
  const rep = w.calls.filter(c => c.path === '/tasks/sync/google/report'); t('applied ids are reported back in batches', rep.length >= 4 && rep.flatMap(r => r.body.applied).length === 40);
  t('mirror written once after 2am ET', w.writes.some(x => x[0] === 'mirror'));
  t('tasksAppOwnsGoogle_ true once mode is on', w.ctx.tasksAppOwnsGoogle_() === true);
}
{
  const w = world({ ops: [{ op: 'update', task_id: 'T', google_task_id: 'GX', title: '⏳ x', seq: 1, list_gid: 'GL1' }] });
  w.ctx.Tasks.Tasks.patch = () => { throw new Error('Not Found'); };
  w.ctx.syncWithTasksApp_(); const rep = w.calls.filter(c => c.path === '/tasks/sync/google/report').flatMap(r => r.body.applied);
  t('a line deleted in Google is reported as removed, never re-trashed or lost', rep.some(a => a.removed === true && a.task_id === 'T'));
}
{ const w = world({}); w.ctx.UrlFetchApp.fetch = () => { throw new Error('network down'); }; let threw = false; try { w.ctx.syncWithTasksApp_(); } catch (e) { threw = true; } t('a failure never throws out of the sync (the Sheet sync must keep running)', threw === false); }
t('marker strip matches the Worker', (() => { const w = world({}); return w.ctx.tasksAppStripMarker_('hi\n—\n↗ ridgeco.app/tasks#p=1&t=2') === 'hi'; })());
console.log(`tasks-app: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
