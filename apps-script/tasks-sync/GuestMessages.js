/**
 * BrettOS — Cabin guest message harvester (Dec 15 2026).
 *
 * Pulls every guest-written message for the Milam Ridge cabin out of Gmail into ONE place:
 * the `Guest_Messages` tab of this (bound) spreadsheet, and tags each Gmail thread with the
 * `Guest Messages` label. Covers:
 *   - Airbnb guest messages ........ from express@airbnb.com ("RE: Reservation/Inquiry for ...")
 *   - Airbnb opening notes ......... from automated@airbnb.com (inquiry, booking request, booking confirmed)
 *   - Vrbo guest messages .......... from sender@messages.homeaway.com ("X has replied to your message")
 *
 * Runs at the END of pollAll() every 15 minutes (no trigger of its own, no new OAuth scope: it only uses
 * GmailApp + SpreadsheetApp.getActive(), which this project already holds). The first runs work
 * through the whole mailbox history (time-boxed per run); after that it only looks at the last 3 days.
 *
 * Never stores money: payout/earnings/price lines are never written. Only the guest's own words.
 *
 * NOTHING FAILS SILENTLY: a message the parser can't read still becomes a row with
 * Parse_Status = needs_review (cleaned excerpt, money stripped); run errors go to the
 * Guest_Msg_Runs tab and the script log. pollGuestMessages_() never throws into pollAll.
 *
 * Pure parsing functions (parseAirbnbExpress_, parseAirbnbAutomated_, parseVrbo_) take plain
 * strings so they can be unit-tested outside Apps Script (see test/guest-messages.test.js).
 */

const GUEST_MSG_TAB = 'Guest_Messages';
const GUEST_MSG_RUNS_TAB = 'Guest_Msg_Runs';
const GUEST_MSG_LABEL = 'Guest Messages';
const GUEST_MSG_COLS = [
  'Received_At', 'Platform', 'Guest_Name', 'Stay_Dates', 'Msg_Type', 'Message',
  'Reservation_Ref', 'Parse_Status', 'Gmail_Link', 'Gmail_Message_ID',
  // Human / later-AI columns — the script never writes these after creating the row.
  'Topic', 'Follow_Up', 'Notes',
];
const GUEST_MSG_QUERY =
  '(from:express@airbnb.com OR from:sender@messages.homeaway.com OR ' +
  '(from:automated@airbnb.com subject:(inquiry OR "Reservation Request" OR "Reservation confirmed")))';
const GUEST_MSG_TIME_BUDGET_MS = 25 * 1000;   // keeps pollAll well inside its limits
const GUEST_MSG_MAX_PER_RUN = 60;             // small writes: the Dec 15 first run timed out the Sheets service with one huge write + sort
const GUEST_MSG_PAGE = 50;
const GUEST_MSG_PARSER_VERSION = '3';         // bump to make the script clear its rows once and re-harvest with a fixed parser

// ---------- pure helpers (testable) ----------

const MONEY_RE_ = /\$|PAYOUT|EARN|GUEST PAID|POTENTIAL EARNINGS|service fee|Cleaning fee|Taxes|TOTAL \(USD\)/i;

function titleCase_(s) {
  return String(s || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, p, c) => p + c.toUpperCase()).trim();
}

/** Trim each line, drop link-only lines, collapse 3+ blank lines. */
function tidyMessage_(text) {
  const lines = String(text || '').split('\n').map(l => l.trim())
    .filter(l => !/^\[?https?:\/\//.test(l));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().replace(/^[“"]\s*/, '').replace(/\s*[”"]$/, '').trim();
}

/** Excerpt for rows the parser couldn't read: no links, no money, max 600 chars. */
function safeExcerpt_(body) {
  const lines = String(body || '').split('\n').map(l => l.trim())
    .filter(l => l && !/https?:\/\//.test(l) && !/^%opentrack%$/.test(l) && !MONEY_RE_.test(l));
  return lines.join('\n').slice(0, 600);
}

function airbnbThreadId_(body) {
  const m = String(body || '').match(/hosting\/thread\/(\d+)/);
  return m ? 'airbnb-thread ' + m[1] : '';
}

/** "RE: Reservation for Covered Deck, ..., Feb 10 – 12" -> "Feb 10 – 12" */
function airbnbSubjectDates_(subject) {
  const s = String(subject || '');
  let m = s.match(/ for (?:today through |)([A-Z][a-z]{2,8} \d{1,2}(?:,? \d{4})? [–-] (?:[A-Z][a-z]{2,8} )?\d{1,2}(?:, \d{4})?|[A-Z][a-z]+ \d{1,2}, \d{4})\s*$/);
  if (m) return m[1];
  m = s.match(/, ([A-Z][a-z]{2} \d{1,2} [–-] (?:[A-Z][a-z]{2} )?\d{1,2})\s*$/);
  return m ? m[1] : '';
}

/** Airbnb guest message (express@airbnb.com). */
function parseAirbnbExpress_(subject, body) {
  const out = { platform: 'Airbnb', name: '', dates: airbnbSubjectDates_(subject), type: '', message: '', ref: airbnbThreadId_(body), status: 'ok' };
  out.type = /^RE: Inquiry/i.test(subject) ? 'Inquiry message' : 'Message';
  const m = String(body || '').match(/communicate through Airbnb[\s\S]*?\]\.?\s*\n\s*\n\s*([^\n]+)\n\s*\n\s*([^\n]+)\n\s*\n([\s\S]*?)\n\s*\nReply\b/);
  if (!m) { out.status = 'needs_review'; out.message = safeExcerpt_(body); return out; }
  out.name = titleCase_(m[1]);
  out.message = tidyMessage_(m[3]);
  if (/^Reacted .{1,4} to /.test(out.message)) out.type = 'Reaction';
  if (!out.message) { out.status = 'needs_review'; out.message = safeExcerpt_(body); }
  return out;
}

/** Airbnb inquiry / booking request / booking confirmed (automated@airbnb.com): the guest's opening note. */
function parseAirbnbAutomated_(subject, body) {
  const s = String(subject || '');
  const out = { platform: 'Airbnb', name: '', dates: '', type: '', message: '', ref: '', status: 'ok' };
  let m;
  if ((m = s.match(/^Reservation confirmed - (.+?) arrives /))) { out.type = 'Booking note'; out.name = m[1].trim(); }
  else if (/Reservation Request/i.test(s)) out.type = 'Booking request';
  else out.type = 'Inquiry';
  if (!out.name) {
    m = String(body).match(/RESPOND TO ([^\n’']+)[’']S (?:REQUEST|INQUIRY)/i);
    if (m) out.name = titleCase_(m[1]);
  }
  m = String(body).match(/CONFIRMATION CODE\s*\n\s*([A-Z0-9]{6,})/);
  const thread = airbnbThreadId_(body);
  out.ref = [m ? 'conf ' + m[1] : '', thread].filter(Boolean).join(' / ');
  m = String(body).match(/Check-in[ \t]+Checkout[ \t]*\r?\n\s*([^\n]+)/);
  out.dates = m ? m[1].replace(/\s+/g, ' ').trim() : airbnbSubjectDates_(s);

  const lines = String(body || '').split('\n');
  const start = lines.findIndex(l => /Identity verified/.test(l));
  if (start < 0) { out.status = 'needs_review'; out.message = safeExcerpt_(body); return out; }
  const STOP = /^(Send .* a Message|Pre-approve|Accept\/Decline|Review inquiry|Invite to book|Reply\b|https?:\/\/|\[https?:\/\/)/;
  const msg = [];
  let begun = false;
  for (let i = start + 1; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    if (!begun) {
      if (!line) continue;
      if (/^\s{3,}/.test(raw)) continue;                                   // indented profile lines (reviews, location)
      if (/^On Airbnb since|reviews?$/.test(line)) continue;
      if (!/^[“"]/.test(line) && /^[A-Z][A-Za-z .'-]+, [A-Za-z .]+$/.test(line) && line.length <= 40) continue; // "Columbus, OH"
      begun = true;
    }
    if (STOP.test(line)) break;
    if (/Send .* a Message/.test(line)) { msg.push(line.replace(/Send .* a Message.*$/, '')); break; }
    msg.push(line);
  }
  out.message = tidyMessage_(msg.join('\n'));
  if (!out.message) out.status = 'no_message';
  return out;
}

/** Vrbo guest message (sender@messages.homeaway.com). htmlBody is optional (reservation ID lives there). */
function parseVrbo_(subject, body, htmlBody) {
  const s = String(subject || '');
  const out = { platform: 'Vrbo', name: '', dates: '', type: 'Message', message: '', ref: '', status: 'ok' };
  let m = s.match(/^(Reservation|Inquiry) from (.+?): (.+?) - Vrbo/);
  if (m) { out.type = m[1] === 'Inquiry' ? 'Inquiry message' : 'Message'; out.name = m[2].trim(); out.dates = m[3].trim(); }
  const text = String(htmlBody || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  m = text.match(/Reservation ID\s*(\d+)/);
  if (m) out.ref = 'vrbo-res ' + m[1];
  m = String(body || '').match(/has replied to your message\s*\n([\s\S]*?)\n\s*-{5,}/);
  if (!m) { out.status = 'needs_review'; out.message = safeExcerpt_(body); return out; }
  out.message = tidyMessage_(m[1]);
  if (!out.message) { out.status = 'needs_review'; out.message = safeExcerpt_(body); }
  return out;
}

/** Route one email to the right parser. */
function parseGuestEmail_(from, subject, body, htmlBody) {
  const f = String(from || '').toLowerCase();
  // Gmail delivers non-breaking / thin spaces around dates ("Feb\\u00a010 \\u2013 12"); normalize before matching.
  const SP = new RegExp('[' + String.fromCharCode(0xa0, 0x2007, 0x2009, 0x202f) + ']', 'g');
  subject = String(subject || '').replace(SP, ' ');
  body = String(body || '').replace(SP, ' ');
  if (f.indexOf('express@airbnb.com') >= 0) return parseAirbnbExpress_(subject, body);
  if (f.indexOf('automated@airbnb.com') >= 0) return parseAirbnbAutomated_(subject, body);
  if (f.indexOf('homeaway.com') >= 0 || f.indexOf('vrbo.com') >= 0) return parseVrbo_(subject, body, htmlBody);
  return { platform: '?', name: '', dates: '', type: '', message: safeExcerpt_(body), ref: '', status: 'needs_review' };
}

// ---------- Apps Script side ----------

function guestMsgSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(GUEST_MSG_TAB);
  if (!sh) {
    sh = ss.insertSheet(GUEST_MSG_TAB);
    sh.getRange(1, 1, 1, GUEST_MSG_COLS.length).setValues([GUEST_MSG_COLS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.setColumnWidth(GUEST_MSG_COLS.indexOf('Message') + 1, 480);
  }
  return sh;
}

function guestMsgLog_(summary, error) {
  try {
    const ss = SpreadsheetApp.getActive();
    let sh = ss.getSheetByName(GUEST_MSG_RUNS_TAB);
    if (!sh) {
      sh = ss.insertSheet(GUEST_MSG_RUNS_TAB);
      sh.getRange(1, 1, 1, 3).setValues([['Run_At', 'Summary', 'Error']]).setFontWeight('bold');
    }
    sh.appendRow([new Date(), summary, error || '']);
    const extra = sh.getLastRow() - 201;          // keep the newest 200 runs
    if (extra > 0) sh.deleteRows(2, extra);
  } catch (e) { console.error('guestMsgLog_ failed: ' + e); }
}

/**
 * Called from pollAll() every 15 min. Backfills history in time-boxed chunks, then
 * watches the last 3 days. Idempotent: dedupes on Gmail message ID.
 */
function pollGuestMessages_() {
  const started = Date.now();
  const props = PropertiesService.getScriptProperties();
  let added = 0, review = 0, skippedEmpty = 0, scanned = 0;
  try {
    const sh = guestMsgSheet_();
    // One-time rebuild when the parser changes (only script-written rows; run before anyone fills Topic/Follow_Up/Notes).
    if (props.getProperty('GUEST_MSG_PARSER_VERSION') !== GUEST_MSG_PARSER_VERSION) {
      if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
      ['GUEST_MSG_BACKFILL_DONE', 'GUEST_MSG_BACKFILL_START', 'GUEST_MSG_EMPTY_IDS'].forEach(k => props.deleteProperty(k));
      props.setProperty('GUEST_MSG_PARSER_VERSION', GUEST_MSG_PARSER_VERSION);
    }
    const idCol = GUEST_MSG_COLS.indexOf('Gmail_Message_ID') + 1;
    const last = sh.getLastRow();
    const seen = new Set(last > 1 ? sh.getRange(2, idCol, last - 1, 1).getValues().map(r => String(r[0])) : []);
    // Opening notes we already decided were empty are remembered so they aren't re-read every run.
    const emptyIds = new Set(JSON.parse(props.getProperty('GUEST_MSG_EMPTY_IDS') || '[]'));
    let label = GmailApp.getUserLabelByName(GUEST_MSG_LABEL) || GmailApp.createLabel(GUEST_MSG_LABEL);

    const backfillDone = props.getProperty('GUEST_MSG_BACKFILL_DONE') === 'true';
    const query = backfillDone ? GUEST_MSG_QUERY + ' newer_than:3d' : GUEST_MSG_QUERY;
    let start = backfillDone ? 0 : Number(props.getProperty('GUEST_MSG_BACKFILL_START') || 0);
    const rows = [];
    let timedOut = false;

    outer:
    while (true) {
      const threads = GmailApp.search(query, start, GUEST_MSG_PAGE);
      if (!threads.length) break;
      for (const thread of threads) {
        if (Date.now() - started > GUEST_MSG_TIME_BUDGET_MS || rows.length >= GUEST_MSG_MAX_PER_RUN) { timedOut = true; break outer; }
        let threadHadOne = false;
        for (const msg of thread.getMessages()) {
          const id = msg.getId();
          if (seen.has(id) || emptyIds.has(id)) { threadHadOne = threadHadOne || seen.has(id); continue; }
          const from = msg.getFrom();
          if (!/express@airbnb\.com|automated@airbnb\.com|homeaway\.com|vrbo\.com/i.test(from)) continue;
          scanned++;
          const subject = msg.getSubject();
          const isVrbo = /homeaway|vrbo/i.test(from);
          const p = parseGuestEmail_(from, subject, msg.getPlainBody(), isVrbo ? msg.getBody() : '');
          if (p.status === 'no_message') { emptyIds.add(id); skippedEmpty++; continue; }
          if (p.status === 'needs_review') review++;
          rows.push([msg.getDate(), p.platform, p.name, p.dates, p.type, p.message, p.ref, p.status,
            'https://mail.google.com/mail/u/0/#all/' + thread.getId(), id, '', '', '']);
          seen.add(id);
          threadHadOne = true;
        }
        if (threadHadOne) thread.addLabel(label);
      }
      if (threads.length < GUEST_MSG_PAGE) break;
      start += GUEST_MSG_PAGE;
    }

    if (rows.length) {
      // Newest at the top without sorting the whole tab. Backfill batches arrive newest-first, so they are
      // appended below; once caught up, new messages are inserted at the top.
      rows.sort((a, b) => b[0] - a[0]);
      if (backfillDone) {
        sh.insertRowsBefore(2, rows.length);
        sh.getRange(2, 1, rows.length, GUEST_MSG_COLS.length).setValues(rows);
      } else {
        sh.getRange(sh.getLastRow() + 1, 1, rows.length, GUEST_MSG_COLS.length).setValues(rows);
      }
      added = rows.length;
    }
    props.setProperty('GUEST_MSG_EMPTY_IDS', JSON.stringify(Array.from(emptyIds).slice(-2000)));
    if (!backfillDone) {
      if (timedOut) props.setProperty('GUEST_MSG_BACKFILL_START', String(start));
      else { props.setProperty('GUEST_MSG_BACKFILL_DONE', 'true'); props.deleteProperty('GUEST_MSG_BACKFILL_START'); }
    }
    if (added || review || !backfillDone) {
      guestMsgLog_(`${backfillDone ? 'watch' : (timedOut ? 'backfill (continuing)' : 'backfill (finished)')}: ` +
        `${added} added, ${review} need review, ${skippedEmpty} bookings with no note, ${scanned} read`, '');
    }
  } catch (err) {
    console.error('pollGuestMessages_ failed: ' + (err && err.stack || err));
    guestMsgLog_(`failed after ${added} added`, String(err && err.stack || err));
  }
}

/** Manual helper: wipe progress and re-harvest everything (does not delete existing rows; dedupe protects them). */
function resetGuestMessageBackfill() {
  const props = PropertiesService.getScriptProperties();
  ['GUEST_MSG_BACKFILL_DONE', 'GUEST_MSG_BACKFILL_START', 'GUEST_MSG_EMPTY_IDS'].forEach(k => props.deleteProperty(k));
}

if (typeof module !== 'undefined') {
  module.exports = { parseAirbnbExpress_, parseAirbnbAutomated_, parseVrbo_, parseGuestEmail_, safeExcerpt_, airbnbSubjectDates_ };
}
