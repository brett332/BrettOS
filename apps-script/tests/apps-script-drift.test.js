const assert = require('assert');
const { checkDrift } = require('../../.github/scripts/apps-script-common');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

const f = (name, source) => ({ name, source });

t('live untouched since last deploy -> safe to update', () => {
  const r = checkDrift([f('A', 'old')], [f('A', 'new')], { A: 'old' });
  assert.deepEqual(r.drift, []); assert.equal(r.unchanged, false);
});
t('live already equals head -> unchanged', () => {
  const r = checkDrift([f('A', 'x'), f('B', 'y')], [f('A', 'x'), f('B', 'y')], { A: null, B: null });
  assert.deepEqual(r.drift, []); assert.equal(r.unchanged, true);
});
t('live edited in the editor (differs from base and head) -> drift', () => {
  const r = checkDrift([f('TasksSync', 'old+LIST_CACHE_')], [f('TasksSync', 'old+feature')], { TasksSync: 'old' });
  assert.deepEqual(r.drift, ['TasksSync']);
});
t('file exists only live, not in git -> drift (would be lost)', () => {
  const r = checkDrift([f('A', 'a'), f('Code', 'setup')], [f('A', 'a')], { A: 'a', Code: null });
  assert.deepEqual(r.drift, ['Code']);
});
t('Dec 15 scenario: merging the sync PR (head == live, base stale) -> no drift, unchanged', () => {
  const live = [f('TasksSync', 'live'), f('GuestMessages', 'g'), f('Code', 'c')];
  const r = checkDrift(live, live.map(x => ({ ...x })), { TasksSync: 'stale', GuestMessages: null, Code: null });
  assert.deepEqual(r.drift, []); assert.equal(r.unchanged, true);
});
t('Dec 15 scenario without the sync: old repo deploy -> blocked', () => {
  const live = [f('TasksSync', 'live'), f('GuestMessages', 'g'), f('Code', 'c')];
  const r = checkDrift(live, [f('TasksSync', 'stale'), f('appsscript', '{}')], { TasksSync: 'stale-older', GuestMessages: null, Code: null });
  assert.deepEqual(r.drift.sort(), ['Code', 'GuestMessages', 'TasksSync']);
});
t('new file added in repo only -> not drift, not unchanged', () => {
  const r = checkDrift([f('A', 'a')], [f('A', 'a'), f('B', 'b')], { A: 'a' });
  assert.deepEqual(r.drift, []); assert.equal(r.unchanged, false);
});
console.log(n + ' passed');
