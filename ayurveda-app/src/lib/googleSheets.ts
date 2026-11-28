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
export const POLL_INTERVAL_MS = 60_000;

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

// ── Automatic web image fallback (Wikipedia / Wikimedia Commons) ───────────

const webImageCache = new Map<string, string | null>();

function buildSearchCandidates(
  medicineName: string,
  sanskritName: string | null,
): string[] {
  const candidates: string[] = [];

  // 1. Botanical/Sanskrit name before parentheses (e.g. "Withania somnifera (Balya)")
  if (sanskritName) {
    const cleanSanskrit = sanskritName.replace(/\(.*?\)/g, '').trim();
    // Skip multi-herb lists like "Triphala" that are better searched by medicine name
    if (cleanSanskrit && !cleanSanskrit.includes(',')) {
      candidates.push(cleanSanskrit);
    }
  }

  // 2. Base herb name without formulation suffix (e.g. "Ashwagandha Churna" -> "Ashwagandha")
  const baseHerb = medicineName
    .replace(
      /\b(Churna|Vati|Satva|Ark|Arka|Taila|Ghrita|Kwath|Kwatha|Ras|Bhasma|Guggulu|Lehya|Asava|Arishta|Tablets?|Capsules?|Powder)\b/gi,
      '',
    )
    .trim();
  if (baseHerb && !candidates.includes(baseHerb)) {
    candidates.push(baseHerb);
  }

  // 3. Full medicine name
  if (medicineName && !candidates.includes(medicineName)) {
    candidates.push(medicineName);
  }

  return candidates;
}

async function fetchWikipediaThumbnail(query: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`,
      { signal: controller.signal },
    );
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      type?: string;
      thumbnail?: { source?: string };
    };
    if (data.type === 'disambiguation') return null;

    const src = data.thumbnail?.source;
    if (!src || /\.svg(\?|$)/i.test(src)) return null;
    return src;
  } catch {
    return null;
  }
}

async function resolveWebImage(
  medicineName: string,
  sanskritName: string | null,
): Promise<string | null> {
  const cacheKey = `${medicineName}::${sanskritName ?? ''}`;
  if (webImageCache.has(cacheKey)) {
    return webImageCache.get(cacheKey) ?? null;
  }

  const candidates = buildSearchCandidates(medicineName, sanskritName);
  for (const candidate of candidates) {
    const url = await fetchWikipediaThumbnail(candidate);
    if (url) {
      webImageCache.set(cacheKey, url);
      return url;
    }
  }

  webImageCache.set(cacheKey, null);
  return null;
}

function extractCustomImageUrl(obj: Record<string, string>): string | null {
  const explicit =
    obj.image_url?.trim() ||
    obj.drive_link?.trim() ||
    obj.google_drive_link?.trim() ||
    obj.image?.trim() ||
    obj.photo?.trim();
  if (explicit) return toDriveDirectUrl(explicit);

  // Also support pasting a Google Drive / http URL into image_filename
  const filename = obj.image_filename?.trim();
  if (filename && (/^https?:\/\//i.test(filename) || filename.includes('drive.google.com'))) {
    return toDriveDirectUrl(filename);
  }

  // Fallback: scan any cell in the row for a Google Drive URL
  for (const val of Object.values(obj)) {
    const trimmed = val?.trim();
    if (
      trimmed &&
      (trimmed.includes('drive.google.com') ||
        trimmed.includes('lh3.googleusercontent.com'))
    ) {
      return toDriveDirectUrl(trimmed);
    }
  }

  return null;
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
  // Cache-busting timestamp ensures Google's CDN / "Publish to web" cache
  // doesn't serve stale data when the user edits the sheet from their phone.
  const cacheBust = Date.now();
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&gid=${gid}&_t=${cacheBust}`;

  const response = await fetch(url, {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' },
  });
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
      image_url: extractCustomImageUrl(obj),
    });
  }

  // For rows without a custom Google Drive / Sheet image URL, fetch botanical image from web
  await Promise.all(
    medicines.map(async (med) => {
      if (!med.image_url) {
        med.image_url = await resolveWebImage(
          med.medicine_name,
          med.sanskrit_name,
        );
      }
    }),
  );

  return medicines;
}
