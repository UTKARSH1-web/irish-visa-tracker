/**
 * Fetches the latest New Delhi Visa Office (NDVO) decisions file and
 * converts it into the data/decisions.json this site reads.
 *
 * Source page (official, published by the Embassy of Ireland, New Delhi):
 *   https://www.ireland.ie/en/india/newdelhi/services/visas/processing-times-and-decisions/
 *
 * That page links to a .ods spreadsheet whose filename changes every day
 * (e.g. 20260825_NDVO_Visa_Decisions.ods), updated by the embassy each
 * morning by approx. 11:00 IST.
 *
 * DEBUGGING — if a reference number you know exists isn't showing up:
 *
 *   LOG_RAW=1 node scripts/update-decisions.mjs
 *
 * This prints:
 *   - the exact .ods URL it picked
 *   - the sheet names inside the file (in case data is split across tabs)
 *   - the detected header row and column names
 *   - the first 10 parsed rows
 *
 * Compare that against what you expect. Most issues are one of:
 *   1. The script hasn't been run yet / hasn't been re-run since your
 *      decision was published — data/decisions.json is still the empty
 *      placeholder. Run the command above (or trigger the GitHub Action).
 *   2. Your visa category is NOT processed by New Delhi at all — some
 *      categories (EU/EEA family member types, some preclearance
 *      categories) are transferred to Dublin and published in Dublin's
 *      own list instead: https://www.irishimmigration.ie/visa-decisions/
 *   3. The real file has extra title/logo rows before the actual table —
 *      this script tries to auto-detect the header row, but if it still
 *      picks the wrong row, check the LOG_RAW output and adjust
 *      HEADER_HINTS below.
 *   4. Column names differ from the guesses in mapRow() — adjust them
 *      there once you've seen the real headers via LOG_RAW.
 */

import * as XLSX from "xlsx";
import { writeFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const LISTING_PAGE =
  "https://www.ireland.ie/en/india/newdelhi/services/visas/processing-times-and-decisions/";

const OUTPUT_PATH = path.join(process.cwd(), "data", "decisions.json");
const LOG_RAW = process.env.LOG_RAW === "1";
const FORCE = process.env.FORCE === "1"; // set FORCE=1 to re-parse even if the URL hasn't changed

async function getPreviousSourceUrl() {
  try {
    const raw = await readFile(OUTPUT_PATH, "utf-8");
    const json = JSON.parse(raw);
    return json.sourceUrl || null;
  } catch {
    return null; // file doesn't exist yet or isn't valid JSON — treat as "no previous file"
  }
}

// Words that identify the header row / relevant columns. Widen these if
// LOG_RAW shows different wording in the real file.
const HEADER_HINTS = {
  ref: /application|reference|ref\b|file\s*no/i,
  status: /decision|status|outcome/i,
  category: /category|visa\s*type|type\b/i,
  date: /date/i,
};

async function findOdsUrl() {
  const res = await fetch(LISTING_PAGE, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; visa-tracker-bot/1.0)" },
  });
  if (!res.ok) {
    throw new Error(`Failed to load listing page: ${res.status}`);
  }
  const html = await res.text();

  // Collect every .ods link that looks like an NDVO decisions file, then
  // pick the one with the most recent date prefix (filenames look like
  // 20260825_NDVO_Visa_Decisions.ods) so an older archived link on the
  // same page can't accidentally win.
  const candidates = [...html.matchAll(/href="([^"]+NDVO[^"]*\.ods)"/gi)].map(m => m[1]);
  const pool = candidates.length ? candidates : [...html.matchAll(/href="([^"]+\.ods)"/gi)].map(m => m[1]);

  if (!pool.length) {
    throw new Error("Could not find any .ods link on the listing page. The page layout may have changed — inspect it manually.");
  }

  const withDates = pool.map(url => {
    const dateMatch = url.match(/(\d{8})/);
    return { url, sortKey: dateMatch ? dateMatch[1] : "" };
  });
  withDates.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  let odsUrl = withDates[0].url;
  if (odsUrl.startsWith("/")) {
    odsUrl = new URL(odsUrl, "https://www.ireland.ie").toString();
  }

  if (LOG_RAW && pool.length > 1) {
    console.log(`Found ${pool.length} .ods links, picked most recent:`, odsUrl);
    console.log("All candidates:", pool);
  }

  return odsUrl;
}

async function downloadOds(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; visa-tracker-bot/1.0)" },
  });
  if (!res.ok) {
    throw new Error(`Failed to download .ods file: ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Real government exports often have title/logo rows before the actual
 * table. This scans the first ~15 rows of raw grid data for the row that
 * looks like the real header (contains something matching ref + status
 * hints) instead of assuming row 0 is the header.
 */
function findHeaderRowIndex(grid) {
  const limit = Math.min(grid.length, 15);
  for (let i = 0; i < limit; i++) {
    const row = grid[i].map(c => String(c ?? ""));
    const hasRef = row.some(c => HEADER_HINTS.ref.test(c));
    const hasStatus = row.some(c => HEADER_HINTS.status.test(c));
    if (hasRef && hasStatus) return i;
  }
  return 0; // fall back to first row if nothing matched
}

/**
 * Cleans a cell value that should represent a reference number.
 * Spreadsheet parsers turn numeric-looking cells into JS numbers, which
 * silently drops leading zeros and can add stray ".0" suffixes — this
 * undoes that.
 */
function cleanRef(value) {
  let s = String(value ?? "").trim();
  s = s.replace(/\.0$/, ""); // strip stray float suffix like "83788272.0"
  s = s.replace(/[\s\u00A0]/g, ""); // strip normal + non-breaking spaces
  return s;
}

/**
 * Maps one raw spreadsheet row (object keyed by real header names) to our
 * decisions.json shape. ⚠️ Adjust the key names here after an LOG_RAW=1
 * run if your real headers differ.
 */
function mapRow(row, headers) {
  const findKey = (regex) => headers.find(h => regex.test(h));

  const refKey = findKey(HEADER_HINTS.ref);
  const statusKey = findKey(HEADER_HINTS.status);
  const categoryKey = findKey(HEADER_HINTS.category);
  const dateKey = findKey(HEADER_HINTS.date);

  const rawRef = refKey ? row[refKey] : Object.values(row)[0];
  const rawStatus = statusKey ? row[statusKey] : Object.values(row)[1];

  if (rawRef === undefined || rawRef === "" || rawStatus === undefined || rawStatus === "") {
    return null;
  }

  const ref = cleanRef(rawRef);
  const statusText = String(rawStatus).trim().toLowerCase();
  const normalizedStatus = statusText.startsWith("appr")
    ? "Approved"
    : statusText.startsWith("ref")
    ? "Refused"
    : "Pending";

  return {
    ref,
    office: "New Delhi",
    category: categoryKey ? String(row[categoryKey] ?? "").trim() || "Unspecified" : "Unspecified",
    status: normalizedStatus,
    date: dateKey ? String(row[dateKey] ?? "").trim() : "",
  };
}

async function main() {
  console.log("Checking for a new NDVO decisions file...");
  const odsUrl = await findOdsUrl();

  const previousUrl = await getPreviousSourceUrl();
  if (!FORCE && odsUrl === previousUrl) {
    console.log("No new file yet — still on:", odsUrl);
    console.log("(Embassy hasn't published a newer list since the last check. Nothing to do.)");
    return; // exit quietly, data/decisions.json is left untouched → no git diff → no commit
  }

  console.log("New file found:", odsUrl, previousUrl ? `(previous: ${previousUrl})` : "(first run)");

  const buffer = await downloadOds(odsUrl);
  const workbook = XLSX.read(buffer, { type: "buffer" });

  if (LOG_RAW) {
    console.log("Sheets found in file:", workbook.SheetNames);
  }

  // If your real file splits decisions across multiple tabs (e.g. one per
  // visa category), change this to loop over workbook.SheetNames instead
  // of only reading the first one.
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];

  // raw:false keeps values as displayed strings (preserves leading zeros,
  // formatted dates) instead of converting numeric-looking cells to
  // JS numbers.
  const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });

  const headerRowIndex = findHeaderRowIndex(grid);
  const headers = grid[headerRowIndex].map(h => String(h ?? "").trim());
  const dataRows = grid.slice(headerRowIndex + 1);

  if (LOG_RAW) {
    console.log(`Detected header row at index ${headerRowIndex}:`, headers);
    console.log("First 10 data rows (as objects):");
  }

  const objectRows = dataRows
    .filter(r => r.some(c => String(c ?? "").trim() !== ""))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i]; });
      return obj;
    });

  if (LOG_RAW) {
    console.log(JSON.stringify(objectRows.slice(0, 10), null, 2));
  }

  const decisions = objectRows.map(r => mapRow(r, headers)).filter(Boolean);

  const output = {
    office: "New Delhi",
    sourceUrl: odsUrl,
    lastUpdated: new Date().toISOString(),
    decisions,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(output, null, 2));

  console.log(`Wrote ${decisions.length} decisions to ${OUTPUT_PATH}`);
  if (decisions.length === 0) {
    console.log("⚠️  Zero decisions parsed — run with LOG_RAW=1 and check the header detection above.");
  }
}

main().catch((err) => {
  console.error("Update failed:", err.message);
  process.exit(1);
});