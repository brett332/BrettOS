#!/usr/bin/env node
/**
 * Pulls every file of the LIVE BrettOS master Apps Script project into apps-script/tasks-sync/,
 * so git can be brought back in line after edits made directly in the Apps Script editor.
 * Read-only on Google's side: it only calls projects.getContent.
 *
 * Run by .github/workflows/pull-live-apps-script.yml (push to a sync/apps-script-live* branch,
 * or run it by hand). The workflow commits whatever changed back to that branch for review.
 */
const fs = require('fs');
const path = require('path');
const { SCRIPT_ID, SRC_DIR, EXT_BY_TYPE, scriptClient } = require('./apps-script-common');

async function main() {
  const script = await scriptClient();
  const { data } = await script.projects.getContent({ scriptId: SCRIPT_ID });
  const files = data.files || [];
  if (!files.length) throw new Error('Live project returned no files; refusing to touch the repo.');
  for (const f of files) {
    const ext = EXT_BY_TYPE[f.type];
    if (!ext) throw new Error(`Unknown live file type ${f.type} for ${f.name}`);
    fs.writeFileSync(path.join(SRC_DIR, f.name + ext), f.source);
    console.log(`Pulled ${f.name}${ext} (${f.type}, ${f.source.length} chars)`);
  }
  // Files in the repo folder that no longer exist live are reported, not deleted (a human decides).
  const liveNames = new Set(files.map(f => f.name + EXT_BY_TYPE[f.type]));
  const extra = fs.readdirSync(SRC_DIR).filter(f => !f.startsWith('.') && /\.(js|json|html)$/.test(f) && !liveNames.has(f));
  if (extra.length) console.log(`NOTE: in repo but not live (left alone): ${extra.join(', ')}`);
}

main().catch(err => {
  console.error('Pull failed:', err && err.response && err.response.data ? JSON.stringify(err.response.data, null, 2) : err);
  process.exit(1);
});
