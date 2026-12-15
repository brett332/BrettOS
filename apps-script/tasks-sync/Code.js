/**
 * BrettOS Master Sheet Setup Script
 * Run this ONCE from the BrettOS Master Google Sheet:
 *   Extensions → Apps Script → paste this → Run setupBrettOSSheet()
 * 
 * What it does:
 *   - Renames Sheet1 to "Tasks" and adds all column headers
 *   - Creates all remaining tabs with headers
 *   - Seeds the Patterns tab with PAT-001 through PAT-017
 *   - Freezes header rows and bolds them
 *   - Sets column widths for readability
 */

function setupBrettOSSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // ── TAB DEFINITIONS ──────────────────────────────────────────────────────────

  const tabs = {

    Tasks: [
      "Task_ID", "Title", "Description", "Status", "Project_ID",
      "Venture", "Context", "Device", "Location_Tags", "Energy",
      "Priority", "AI_Tags", "Source", "WBM_ID", "Due_Date",
      "Created_Date", "Completed_Date", "Notes", "Next_Action"
    ],

    Projects: [
      "Project_ID", "Title", "Description", "Status", "Venture",
      "Phase", "AI_Tags", "Pattern_Flags", "Created_Date", "Notes", "Hub_Link"
    ],

    WBM: [
      "WBM_ID", "Text", "Capture_Date", "Capture_Method", "Venture",
      "Location", "AI_Tags", "Spawned_Task_ID", "Spawned_Project_ID",
      "Status", "Resolution_Notes", "Pattern_Triggered"
    ],

    Patterns: [
      "Pattern_ID", "Pattern_Text", "Category", "Source_Type",
      "Evidence_IDs", "Confidence", "First_Seen", "Last_Seen",
      "Applied_To", "Active"
    ],

    AI_Log: [
      "Log_ID", "Timestamp", "Action_Type", "Input_Token_Count",
      "Output_Token_Count", "Items_Processed", "Accepted_Count",
      "Rejected_Count", "Edited_Count", "Notes"
    ],

    Batch_Queue: [
      "Batch_ID", "Source", "Raw_Input", "Status",
      "Created", "Processed_At", "Item_Count", "Results_JSON"
    ],

    Hub_Summaries: [
      "Venture", "Metric_Name", "Value", "Priority",
      "Link", "Last_Updated", "Source"
    ],

    Dev_Log: [
      "ID", "Text", "Status", "Created", "Active"
    ]
  };

  // ── CREATE / RENAME TABS ─────────────────────────────────────────────────────

  // Rename the default "Sheet1" to "Tasks"
  const defaultSheet = ss.getSheetByName("Sheet1");
  if (defaultSheet) defaultSheet.setName("Tasks");

  const tabOrder = ["Tasks", "Projects", "WBM", "Patterns", "AI_Log", "Batch_Queue", "Hub_Summaries", "Dev_Log"];

  tabOrder.forEach(tabName => {
    let sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }

    const headers = tabs[tabName];
    const headerRange = sheet.getRange(1, 1, 1, headers.length);

    // Write headers
    headerRange.setValues([headers]);

    // Style headers
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#1a1a2e");
    headerRange.setFontColor("#ffffff");
    headerRange.setFontSize(10);

    // Freeze header row
    sheet.setFrozenRows(1);

    // Auto-resize columns (generous minimum)
    headers.forEach((_, i) => {
      sheet.setColumnWidth(i + 1, 140);
    });

    // Make first column (ID) narrower
    sheet.setColumnWidth(1, 120);

    // Make text/description columns wider
    const wideColumns = ["Title", "Description", "Text", "Pattern_Text",
                         "Notes", "Next_Action", "Raw_Input", "Results_JSON",
                         "Resolution_Notes", "AI_Tags"];
    headers.forEach((header, i) => {
      if (wideColumns.includes(header)) {
        sheet.setColumnWidth(i + 1, 260);
      }
    });
  });

  // ── SEED PATTERNS TAB ────────────────────────────────────────────────────────

  const patternsSheet = ss.getSheetByName("Patterns");
  const today = new Date().toISOString().split("T")[0];

  const seedPatterns = [
    ["PAT-001", "Every data entity needs a unique auto-generated ID", "system_design", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-002", "Status changes need SMS notification hooks", "system_design", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-003", "All tools must work on Samsung Galaxy S23 Ultra (mobile-first)", "tooling", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-004", "Single index.html deployment — no subfolders", "tooling", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-005", "Cloudflare Worker for API calls — never expose keys in frontend or GitHub", "tooling", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-006", "Edit Worker via Cloudflare dashboard only — never Wrangler or GitHub-connected", "tooling", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-007", "Google Sheets as backend — avoid paid databases", "tooling", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-008", "Every tool needs a Dev Log / Wishlist tab built in", "workflow", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-009", "Role-based access — define admin/vendor/tenant/owner pattern before writing UI", "system_design", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-010", "Activity logs and note trails on all entities", "system_design", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-011", "Batch AI calls instead of one-at-a-time to minimize token usage", "workflow", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-012", "AI follow-up questions should be multiple-choice to reduce cognitive load", "workflow", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-013", "Simplicity is a feature — never let system maintenance become a burden", "personal", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-014", "SKU/code systems for physical inventory: CITYCODE-PRODUCTCODE-DirectionNumber", "business", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-015", "SMS is primary notification channel — email is secondary", "communication", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-016", "Lockbox/access info must be surfaced in context (WO detail, vendor SMS)", "system_design", "manual", "", "confirmed", today, today, "", "TRUE"],
    ["PAT-017", "Token efficiency is a design requirement, not an afterthought", "workflow", "manual", "", "confirmed", today, today, "", "TRUE"],
  ];

  // Write seed patterns starting at row 2
  if (seedPatterns.length > 0) {
    patternsSheet.getRange(2, 1, seedPatterns.length, seedPatterns[0].length)
      .setValues(seedPatterns);
  }

  // ── SEED DEV LOG ─────────────────────────────────────────────────────────────

  const devSheet = ss.getSheetByName("Dev_Log");
  const devSeed = [
    ["DL-001", "Build Quick Capture tab (Phase 1)", "planned", today, "TRUE"],
    ["DL-002", "Build Tasks tab with filters (Phase 1)", "planned", today, "TRUE"],
    ["DL-003", "Build AI Batch Processor (Phase 2)", "wishlist", today, "TRUE"],
    ["DL-004", "Voice to text input (Phase 6)", "wishlist", today, "TRUE"],
    ["DL-005", "Email intake via Cloudflare Email Routing (Phase 6)", "wishlist", today, "TRUE"],
    ["DL-006", "SMS intake via Twilio after A2P resolved (Phase 6)", "wishlist", today, "TRUE"],
    ["DL-007", "Dashboard with venture summary tiles (Phase 5)", "wishlist", today, "TRUE"],
    ["DL-008", "Pattern learning loop (Phase 3)", "wishlist", today, "TRUE"],
  ];
  devSheet.getRange(2, 1, devSeed.length, devSeed[0].length).setValues(devSeed);

  // ── REORDER TABS ─────────────────────────────────────────────────────────────

  tabOrder.forEach((tabName, i) => {
    const sheet = ss.getSheetByName(tabName);
    if (sheet) ss.moveActiveSheet && ss.setActiveSheet(sheet) && ss.moveActiveSheet(i + 1);
  });

  // ── DONE ─────────────────────────────────────────────────────────────────────

  SpreadsheetApp.getUi().alert(
    "✅ BrettOS Master sheet is ready!\n\n" +
    "Tabs created: Tasks, Projects, WBM, Patterns, AI_Log, Batch_Queue, Hub_Summaries, Dev_Log\n" +
    "Patterns: 17 seed patterns loaded\n" +
    "Dev Log: 8 starter items loaded\n\n" +
    "Next step: Create Cloudflare Worker brett-os.brett-2f8.workers.dev"
  );
}
