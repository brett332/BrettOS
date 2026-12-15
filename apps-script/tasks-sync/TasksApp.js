/**
 * TasksApp.js (Nov 30 2026, RidgeCo TASK_MANAGER_BUILD_BRIEF_v1.0, R1 R11 R12 R13 R17 R19 R21 R22 R32).
 * Bridges Google Tasks <-> the Tasks app (ridgeco.app/tasks.html, Worker route /tasks/*). Additive: the existing Sheet sync in TasksSync.js is untouched
 * except that (1) pollAll() calls syncWithTasksApp_() last, (2) doGet(e) answers ?connect=<code>, (3) pushProjectTasksToGoogle_ stands down once the app owns Google Tasks.
 *
 * NO SECRET IS EVER PASTED. Settings > "Connect Google Tasks" in the app opens this web app with ?connect=<one-time code>; doGet trades it for a long-lived
 * bridge key and keeps it in Script Properties (TASKS_BRIDGE_KEY). The Worker keeps only a hash. Re-connecting rotates the key.
 * Modes (kept by the Worker): off -> import (this script only PUSHES everything; nothing is written to Google) -> on (two-way). Brett taps Apply import in the app.
 * New file on purpose (R32): clasp maps by file name; never name anything here Code.js.
 */
var TASKS_APP_WORKER_ = 'https://maintenance-hub.brett-2f8.workers.dev';
var TASKS_APP_MAX_WRITES_ = 40;          // Google writes per run (gate D3)
var TASKS_APP_MAX_MS_ = 180000;          // 3 minutes per run (R22; cut from 4.5 when pollAll went to 15 min)
var TASKS_APP_PUSH_CHUNK_ = 150;

function tasksAppProps_() { return PropertiesService.getScriptProperties(); }
function tasksAppKey_() { return tasksAppProps_().getProperty('TASKS_BRIDGE_KEY') || ''; }

function tasksAppFetch_(method, path, body) {
  var res = UrlFetchApp.fetch(TASKS_APP_WORKER_ + path, {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Tasks-Bridge': tasksAppKey_() }, payload: body === undefined ? undefined : JSON.stringify(body)
  });
  var code = res.getResponseCode(), text = res.getContentText(), j = null;
  try { j = JSON.parse(text); } catch (e) { j = null; }
  if (code >= 400 || !j) throw new Error(method + ' ' + path + ' -> HTTP ' + code + ' ' + String(text).slice(0, 160));
  return j;
}

/** Called from doGet(e) when the URL has ?connect=<code>. */
function tasksAppConnect_(code) {
  var res = UrlFetchApp.fetch(TASKS_APP_WORKER_ + '/tasks/bridge/claim', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ code: String(code) }) });
  var j = null; try { j = JSON.parse(res.getContentText()); } catch (e) { j = null; }
  var ok = res.getResponseCode() === 200 && j && j.key;
  if (ok) tasksAppProps_().setProperty('TASKS_BRIDGE_KEY', j.key);
  var msg = ok ? 'Google Tasks is connected to the Tasks app (mode: ' + j.mode + '). You can close this tab and go back to the app.' : 'Could not connect: the code was wrong or expired. Go back to the Tasks app and tap Connect Google Tasks again.';
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:18px system-ui;padding:24px"><p>' + msg + '</p></body>').setTitle('Tasks connect');
}

/** Pure mapping helpers (copied from the Worker's tasks-store.js; test/tasks-app.test.mjs keeps both in step). */
function tasksAppStripMarker_(notes) {
  var lines = String(notes || '').replace(/\r/g, '').split('\n').filter(function (l) { return !/ridgeco\.app\/tasks#/.test(l); });
  while (lines.length && /^\s*—\s*$/.test(lines[lines.length - 1])) lines.pop();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  return lines.join('\n');
}
function tasksAppGoogleBody_(op) {
  var b = { title: op.title, notes: op.notes || '', status: op.completed ? 'completed' : 'needsAction' };
  b.due = op.due ? op.due : null;
  if (!op.completed) b.completed = null;
  return b;
}

/** Push Google -> app. In import mode: everything, including hidden and completed. In on mode: what changed since last push (deleted shown). */
function tasksAppPush_(mode) {
  var props = tasksAppProps_(), since = (mode === 'on' && props.getProperty('TASKS_APP_FULL_ON')) ? props.getProperty('TASKS_APP_LAST_PUSH') : null, started = new Date().toISOString();
  var lists = [], tasks = [], sent = 0;
  var flush = function () { if (!lists.length && !tasks.length) return; tasksAppFetch_('POST', '/tasks/sync/google', { lists: lists, tasks: tasks }); sent += tasks.length; lists = []; tasks = []; };
  var pageL = null;
  do {
    var resL = Tasks.Tasklists.list({ maxResults: 100, pageToken: pageL });
    (resL.items || []).forEach(function (l) {
      lists.push({ id: l.id, title: l.title });
      var pageT = null;
      do {
        var opt = { maxResults: 100, showHidden: true, showCompleted: true, showDeleted: mode === 'on', pageToken: pageT };
        if (since) opt.updatedMin = since;
        var resT = Tasks.Tasks.list(l.id, opt);
        (resT.items || []).forEach(function (t) {
          tasks.push({ id: t.id, list_id: l.id, list_title: l.title, title: t.title || '', notes: t.notes || '', status: t.status, due: t.due || null, updated: t.updated, parent: t.parent || null, deleted: !!t.deleted, hidden: !!t.hidden });
          if (tasks.length >= TASKS_APP_PUSH_CHUNK_) flush();
        });
        pageT = resT.nextPageToken;
      } while (pageT);
    });
    pageL = resL.nextPageToken;
  } while (pageL);
  flush();
  props.setProperty('TASKS_APP_LAST_PUSH', started);
  if (mode === 'on') props.setProperty('TASKS_APP_FULL_ON', '1');   // the first 'on' run lists everything; later runs send only what changed
  return sent;
}

function tasksAppListId_(op) {
  if (op.list_gid) return op.list_gid;
  return getOrCreateListId_(op.list_name || 'Projects');   // existing helper in TasksSync.js (creates the list on first need)
}

/** Pull app -> Google: apply ops one at a time, report in batches, stop at 40 writes or 4.5 minutes and resume next run. */
function tasksAppApply_(startedMs) {
  var props = tasksAppProps_(), cursor = Number(props.getProperty('TASKS_APP_CURSOR') || 0);
  var res = tasksAppFetch_('GET', '/tasks/sync/google?since=' + cursor);
  var ops = (res.ops || []).slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
  var applied = [], errors = [], writes = 0, lastSeq = cursor, complete = true;
  var report = function () { if (!applied.length && !errors.length) return; tasksAppFetch_('POST', '/tasks/sync/google/report', { applied: applied, errors: errors, cursor: lastSeq, pending: 0 }); applied = []; errors = []; };
  for (var i = 0; i < ops.length; i++) {
    if (writes >= TASKS_APP_MAX_WRITES_ || Date.now() - startedMs > TASKS_APP_MAX_MS_) { complete = false; break; }
    var op = ops[i];
    try {
      var listId = tasksAppListId_(op), out = null;
      if (op.op === 'create') {
        out = Tasks.Tasks.insert(tasksAppGoogleBody_(op), listId);
      } else if (op.op === 'update' || op.op === 'next_done') {
        var patch = op.op === 'next_done' ? { status: 'completed' } : tasksAppGoogleBody_(op);
        try { out = Tasks.Tasks.patch(patch, listId, op.google_task_id); }
        catch (e) { if (/Not Found|404|deleted/i.test(String(e))) { applied.push({ task_id: op.task_id, removed: true, project_id: op.project_id }); writes++; continue; } throw e; }   // R17: line removed in Google => app marks it removed, never trashes the subtask
      } else if (op.op === 'delete') {
        try { Tasks.Tasks.remove(listId, op.google_task_id); } catch (e2) { if (!/Not Found|404|deleted/i.test(String(e2))) throw e2; }
        applied.push({ task_id: op.task_id }); writes++; if (op.seq && op.seq > lastSeq) lastSeq = op.seq; continue;
      }
      writes++;
      applied.push({ task_id: op.task_id, google_task_id: out && out.id, google_updated: out && out.updated, project_id: op.kind === 'next_step' ? op.project_id : undefined, list_gid: listId, list_name: op.list_name });
      if (op.seq && op.seq > lastSeq && op.kind !== 'next_step') lastSeq = op.seq;
    } catch (err) { errors.push({ task_id: op.task_id, error: String(err).slice(0, 200) }); complete = false; }
    if (applied.length >= 10) report();
  }
  if (complete) lastSeq = Math.max(lastSeq, res.cursor || 0);
  props.setProperty('TASKS_APP_CURSOR', String(lastSeq));
  report();
  if (complete && !errors.length) tasksAppFetch_('POST', '/tasks/sync/google/report', { applied: [], errors: [], cursor: lastSeq, pending: 0 });   // heartbeat: "good run"
  return { writes: writes, ops: ops.length, complete: complete };
}

/** Called last from pollAll(). Never throws (the Sheet sync above must keep running); a failure is reported to the Worker, which shows it on Sync health. */
function syncWithTasksApp_() {
  if (!tasksAppKey_()) return;                      // not connected yet: nothing happens (C11)
  var started = Date.now(), props = tasksAppProps_();
  try {
    var st = tasksAppFetch_('GET', '/tasks/bridge/state');
    props.setProperty('TASKS_APP_MODE', st.mode);
    if (st.mode === 'off') return;
    var pushed = tasksAppPush_(st.mode);
    if (st.mode === 'on') { tasksAppApply_(started); tasksAppMirrorIfDue_(); }
    else tasksAppFetch_('POST', '/tasks/sync/google/report', { applied: [], errors: [], pending: 0 });
    Logger.log('Tasks app sync: mode ' + st.mode + ', pushed ' + pushed);
  } catch (err) {
    Logger.log('Tasks app sync failed: ' + err);
    try { tasksAppFetch_('POST', '/tasks/sync/google/report', { applied: [], errors: [{ error: String(err).slice(0, 300) }], pending: 0 }); } catch (e2) { Logger.log('and the failure could not be reported: ' + e2); }
  }
}

/** R12: nightly mirror of the app's tasks into a Tasks_App_Mirror tab, one batched write, once a day after 2am ET. */
function tasksAppMirrorIfDue_() {
  var props = tasksAppProps_(), now = new Date(), tz = 'America/New_York';
  var day = Utilities.formatDate(now, tz, 'yyyy-MM-dd'), hour = Number(Utilities.formatDate(now, tz, 'H'));
  if (hour < 2 || props.getProperty('TASKS_APP_MIRROR_DAY') === day) return;
  var m = tasksAppFetch_('GET', '/tasks/mirror');
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName('Tasks_App_Mirror') || ss.insertSheet('Tasks_App_Mirror');
  var values = [m.header].concat(m.rows);
  sh.clearContents();
  sh.getRange(1, 1, values.length, m.header.length).setValues(values);
  props.setProperty('TASKS_APP_MIRROR_DAY', day);
}

/** True once the app owns Google Tasks writes: the old Sheet "Tasks" tab writer must stand down (R33) so two writers never patch the same task. */
function tasksAppOwnsGoogle_() { return tasksAppProps_().getProperty('TASKS_APP_MODE') === 'on'; }
