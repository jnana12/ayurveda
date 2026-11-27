/**
 * Google Sheets live-sync engine.
 *
 * HOW IT WORKS
 * ─────────────
 * 1. The user publishes a Google Sheet to the web (File → Share → Publish to web).
 * 2. We fetch the sheet via the Google Visualization JSON endpoint — this is a
 *    public, CORS-safe, stable Google API that returns structured row data
 *    without needing any API key or Apps Script deployment.
 * 3. The app polls every POLL_INTERVAL_MS (default 60 s) for live updates.
 *
 * IMAGE URLS
 * ──────────
 * The sheet must have an `image_url` column. Users can paste:
 *   • A Google Drive share link  → auto-converted to a direct thumbnail URL
 *   • Any public image URL       → used as-is
 */

/** Interval (ms) between automatic polls of the Google Sheet. */
export const POLL_INTERVAL_MS = 15_000;

// ── Google Drive link → direct image URL ───────────────────────────────────

/**
 * Converts a Google Drive sharing link to a direct-access image URL.
 * Handles formats:
 *   • https://drive.google.com/file/d/FILE_ID/view?usp=sharing
 *   • https://drive.google.com/open?id=FILE_ID
 *   • Already-direct URLs (returned as-is)
 */
export function toDriveDirectUrl(url: string | null | undefined): string | null {
  if (!url || !url.trim()) return null;
  const trimmed = url.trim();

  // Extract file ID from /d/FILE_ID pattern
  const dMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (dMatch) {
    return `https://lh3.googleusercontent.com/d/${dMatch[1]}=s800`;
  }

  // Extract file ID from ?id=FILE_ID pattern
  const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idMatch) {
    return `https://lh3.googleusercontent.com/d/${idMatch[1]}=s800`;
  }

  // Already a usable URL
  return trimmed;
}

// ── Sheet data types ───────────────────────────────────────────────────────

export interface SheetMedicineRow {
  sku_id: string;
  medicine_name: string;
  sanskrit_name: string | null;
  category: string;
  what_it_fixes: string;
  ingredients: string | null;
  specifications: string | null;
  dosage: string | null;
  contraindications: string | null;
  image_url: string | null;
}

// ── Column-name normalizer ─────────────────────────────────────────────────

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')       // "Medicine Name" → "medicine_name"
    .replace(/[^a-z0-9_]/g, '');    // Strip stray punctuation
}

// ── Fetch & parse ──────────────────────────────────────────────────────────

/**
 * Extract the Google Sheet ID from a full URL or bare ID string.
 */
function extractSheetId(input: string): string {
  const match = input.match(/\/d\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : input.trim();
}

/**
 * Fetches all rows from a published Google Sheet via the Visualization API.
 *
 * The endpoint returns JSONP-wrapped data like:
 *   google.visualization.Query.setResponse({...json...});
 * We strip the wrapper and parse the inner JSON object.
 */
export async function fetchSheetData(
  sheetUrlOrId: string,
  gid = '0',
): Promise<SheetMedicineRow[]> {
  const sheetId = extractSheetId(sheetUrlOrId);
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&gid=${gid}`;

  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Google Sheet fetch failed (HTTP ${response.status})`);
  }

  const text = await response.text();

  // Strip JSONP wrapper:  google.visualization.Query.setResponse({...});
  const startIdx = text.indexOf('{');
  const endIdx = text.lastIndexOf('}');
  if (startIdx < 0 || endIdx < 0) {
    throw new Error('Unexpected Google Sheet response format');
  }

  const json = JSON.parse(text.slice(startIdx, endIdx + 1));

  if (json.status === 'error') {
    const msg = json.errors?.[0]?.detailed_message ?? 'Unknown sheet error';
    throw new Error(`Google Sheet API error: ${msg}`);
  }

  const table = json.table;
  if (!table?.cols || !table?.rows) {
    return [];
  }

  // Build header map  (column index → normalized name)
  const headers: string[] = (table.cols as Array<{ label?: string }>).map(
    (col, idx) => normalizeHeader(col.label || `col_${idx}`),
  );

  // Map rows → SheetMedicineRow[]
  const medicines: SheetMedicineRow[] = [];

  for (const row of table.rows as Array<{ c: Array<{ v?: unknown } | null> }>) {
    const cells = row.c;
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      const cell = cells[i];
      obj[headers[i]] = cell?.v != null ? String(cell.v) : '';
    }

    // Skip blank rows (no sku_id)
    const skuId = obj.sku_id?.trim();
    if (!skuId) continue;

    medicines.push({
      sku_id: skuId,
      medicine_name: obj.medicine_name?.trim() || 'Unnamed',
      sanskrit_name: obj.sanskrit_name?.trim() || null,
      category: obj.category?.trim() || 'General',
      what_it_fixes: obj.what_it_fixes?.trim() || '',
      ingredients: obj.ingredients?.trim() || null,
      specifications: obj.specifications?.trim() || null,
      dosage: obj.dosage?.trim() || null,
      contraindications: obj.contraindications?.trim() || null,
      image_url: toDriveDirectUrl(obj.image_url),
    });
  }

  return medicines;
}
