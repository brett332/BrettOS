#!/usr/bin/env node
/**
 * Deploys EVERY file in apps-script/tasks-sync/ (.js / .json / .html) to the live, container-bound
 * Apps Script project via a Google service account (no clasp, no human OAuth session).
 *
 * DRIFT GUARD (Dec 15 2026): the live project gets edited directly in the editor sometimes
 * (e.g. the Dec 4 LIST_CACHE_ quota fix, the Dec 15 guest-message install). The old version of
 * this script replaced live files with git's copy no matter what, which would have silently
 * erased those edits. Now, before writing anything, each live file must equal either
 *   - what git deployed last time (BASE_SHA), so it's safe to update, or
 *   - what we're about to deploy, so there's nothing to change.
 * Anything else = edited outside git -> the job FAILS LOUDLY and changes nothing. Fix by running
 * the "Pull live Apps Script into repo" workflow (push to a sync/apps-script-live* branch), review,
 * merge, and re-run.
 *
 * Auth requirements (one-time, already done Sep 28 2026): Apps Script API toggle on for Brett,
 * domain-wide delegation for the service account with BOTH script.projects and
 * script.deployments scopes. Key lives only in the APPSSCRIPT_SA_KEY_B64 GitHub secret.
 *
 * Env: APPSSCRIPT_SA_KEY_B64 (required), BASE_SHA (commit deployed before this push),
 *      DRY_RUN=1 (check only, write nothing).
 */
const { execSync } = require('child_process');
const path = require('path');
const { SCRIPT_ID, DEPLOYMENT_ID, SRC_REL, EXT_BY_TYPE, listRepoFiles, checkDrift, scriptClient } = require('./apps-script-common');

function baseSource(baseSha, name, type) {
  if (!baseSha || /^0+$/.test(baseSha)) return null;
  const p = `${SRC_REL}/${name}${EXT_BY_TYPE[type] || ''}`;
  try {
    return execSync(`git show ${baseSha}:${p}`, { cwd: path.join(__dirname, '..', '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) { return null; } // not in git at base
}

async function main() {
  const dryRun = process.env.DRY_RUN === '1';
  let baseSha = (process.env.BASE_SHA || '').trim();
  if (!baseSha || /^0+$/.test(baseSha)) {   // manual run: compare against the previous commit
    try { baseSha = execSync('git rev-parse HEAD^', { cwd: path.join(__dirname, '..', '..'), encoding: 'utf8' }).trim(); } catch (e) { baseSha = ''; }
  }
  console.log(`Drift check base: ${baseSha || '(none)'}`);
  const head = listRepoFiles();
  console.log(`Repo files: ${head.map(f => f.file).join(', ')}`);

  const script = await scriptClient();
  const { data } = await script.projects.getContent({ scriptId: SCRIPT_ID });
  const live = (data.files || []).map(f => ({ name: f.name, type: f.type, source: f.source }));
  console.log(`Live files: ${live.map(f => f.name).join(', ')}`);

  const base = {};
  for (const f of live) base[f.name] = baseSource(baseSha, f.name, f.type);
  const { drift, unchanged } = checkDrift(live, head, base);

  if (drift.length) {
    console.error(`DRIFT: these live files were edited outside git and would be overwritten: ${drift.join(', ')}`);
    console.error('Nothing was changed. Run the "Pull live Apps Script into repo" workflow, review the diff, merge it, then deploy again.');
    process.exit(1);
  }
  if (unchanged) { console.log('Live project already matches the repo exactly. Nothing to deploy.'); return; }
  if (dryRun) { console.log('DRY_RUN: drift check passed; would deploy the repo files above.'); return; }

  await script.projects.updateContent({
    scriptId: SCRIPT_ID,
    requestBody: { files: head.map(f => ({ name: f.name, type: f.type, source: f.source })) },
  });
  console.log('updateContent succeeded.');

  const timestamp = new Date().toISOString();
  const { data: version } = await script.projects.versions.create({
    scriptId: SCRIPT_ID, requestBody: { description: `auto-deploy ${timestamp}` },
  });
  console.log(`Created version ${version.versionNumber}`);

  await script.projects.deployments.update({
    scriptId: SCRIPT_ID, deploymentId: DEPLOYMENT_ID,
    requestBody: { deploymentConfig: { scriptId: SCRIPT_ID, versionNumber: version.versionNumber, manifestFileName: 'appsscript', description: `auto-deploy ${timestamp}` } },
  });
  console.log(`Deployment ${DEPLOYMENT_ID} now points at version ${version.versionNumber}. Done.`);
}

main().catch(err => {
  console.error('Deploy failed:', err && err.response && err.response.data ? JSON.stringify(err.response.data, null, 2) : err);
  process.exit(1);
});
