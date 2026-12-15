/**
 * Shared helpers for the Apps Script deploy + live-pull jobs (BrettOS master project).
 *
 * Auth: service account from APPSSCRIPT_SA_KEY_B64 (GitHub Actions secret), impersonating
 * brett@bmoremanagement.com via domain-wide delegation. See deploy-apps-script.js for the
 * one-time Google-side setup this depends on.
 */
const fs = require('fs');
const path = require('path');

const SCRIPT_ID = '1GnQ5-6PalnMFADIwjQKDzkEF5cbhqR-APvUHgd7g0CKb48CsOQJVV3YD';
const DEPLOYMENT_ID = 'AKfycbwboTdUJ3datXm7R2XTn3gyaYPxhEWbz7iIPyAZJvO-b3RaOo8zueFZqQGxTT6loPGsug';
const SRC_REL = 'apps-script/tasks-sync';
const SRC_DIR = path.join(__dirname, '..', '..', SRC_REL);

const TYPE_BY_EXT = { '.js': 'SERVER_JS', '.json': 'JSON', '.html': 'HTML' };
const EXT_BY_TYPE = { SERVER_JS: '.js', JSON: '.json', HTML: '.html' };

/** Every file in apps-script/tasks-sync that belongs in the Apps Script project (dotfiles like .clasp.json excluded). */
function listRepoFiles(dir = SRC_DIR) {
  return fs.readdirSync(dir)
    .filter(f => !f.startsWith('.') && TYPE_BY_EXT[path.extname(f)])
    .map(f => ({
      name: path.basename(f, path.extname(f)),
      type: TYPE_BY_EXT[path.extname(f)],
      file: f,
      source: fs.readFileSync(path.join(dir, f), 'utf8'),
    }));
}

/**
 * PURE drift check. A live file is safe to replace only if it still equals what git last
 * deployed (base) or already equals what we're about to deploy (head). Anything else means
 * someone edited the live project outside git, and deploying would silently erase that work.
 *
 * live: [{name, source}]  head: [{name, source}]  base: {name -> source|null} (null = not in git at base)
 * Returns { drift: [names], unchanged: bool }
 */
function checkDrift(live, head, base) {
  const headBy = Object.fromEntries(head.map(f => [f.name, f.source]));
  const drift = [];
  for (const f of live) {
    const h = headBy[f.name];
    const b = base[f.name];
    if (h !== undefined && f.source === h) continue;           // already identical to what we deploy
    if (b !== undefined && b !== null && f.source === b) continue; // untouched since last deploy -> safe to update
    drift.push(f.name);
  }
  const liveNames = new Set(live.map(f => f.name));
  const unchanged = drift.length === 0 &&
    head.length === live.length &&
    head.every(f => liveNames.has(f.name) && live.find(l => l.name === f.name).source === f.source);
  return { drift, unchanged };
}

async function scriptClient() {
  const { google } = require('googleapis');
  const keyB64 = process.env.APPSSCRIPT_SA_KEY_B64;
  if (!keyB64) throw new Error('APPSSCRIPT_SA_KEY_B64 is empty or not set. It must be a GitHub Actions secret.');
  const key = JSON.parse(Buffer.from(keyB64, 'base64').toString('utf8'));
  const auth = new google.auth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: [
      'https://www.googleapis.com/auth/script.projects',
      'https://www.googleapis.com/auth/script.deployments',
    ],
    subject: 'brett@bmoremanagement.com',
  });
  await auth.authorize();
  return google.script({ version: 'v1', auth });
}

module.exports = { SCRIPT_ID, DEPLOYMENT_ID, SRC_REL, SRC_DIR, TYPE_BY_EXT, EXT_BY_TYPE, listRepoFiles, checkDrift, scriptClient };
