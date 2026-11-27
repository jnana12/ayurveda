import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

const PUBLIC_COLUMNS = [
  'sku_id',
  'medicine_name',
  'sanskrit_name',
  'category',
  'what_it_fixes',
  'ingredients',
  'specifications',
  'dosage',
  'contraindications',
  'image_filename',
];
const REQUIRED_COLUMNS = ['sku_id', 'medicine_name', 'category', 'what_it_fixes'];
const PUBLIC_COLUMN_SET = new Set(PUBLIC_COLUMNS);
const BUCKET = 'medicine-images';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.join(APP_ROOT, '.env'));
loadEnvFile(path.resolve(APP_ROOT, '..', '.env'));

const excelPath = path.resolve(
  APP_ROOT,
  process.env.EXCEL_PATH || path.join('data', 'medicines.xlsx'),
);
const imagesDir = path.resolve(
  APP_ROOT,
  process.env.IMAGES_DIR || path.join('data', 'images'),
);
const cacheFile = path.join(path.dirname(excelPath), '.sync-cache.json');

const args = new Set(process.argv.slice(2));
const initOnly = args.has('--init-only');
const runOnce = args.has('--once');

function ensureStarterWorkbook() {
  fs.mkdirSync(path.dirname(excelPath), { recursive: true });
  fs.mkdirSync(imagesDir, { recursive: true });

  if (fs.existsSync(excelPath)) return false;

  const sampleRows = [
    {
      sku_id: 'AYU-001',
      medicine_name: 'Ashwagandha Churna',
      sanskrit_name: 'Withania somnifera (Balya)',
      category: 'Rasayana',
      what_it_fixes:
        'Chronic stress, fatigue, poor sleep quality, low vitality, and adrenal exhaustion.',
      ingredients: 'Pure standardized Withania somnifera root powder (100%).',
      specifications: 'Fine 80-mesh root churna, 100g amber glass jar.',
      dosage: '1/2 to 1 tsp (3-5 g) twice daily with warm milk or water after meals.',
      contraindications:
        'Avoid during pregnancy. Use caution in hyperthyroidism or autoimmune conditions.',
      image_filename: 'ashwagandha.jpg',
      PRIVATE_cost: 185,
      PRIVATE_supplier: 'Kottakkal Herbals Co.',
      PRIVATE_notes: 'Batch #2026-A1, margin 42%',
    },
    {
      sku_id: 'AYU-002',
      medicine_name: 'Triphala Churna',
      sanskrit_name: 'Triphala (Amalaki, Bibhitaki, Haritaki)',
      category: 'Digestive',
      what_it_fixes:
        'Sluggish digestion, occasional constipation, bloating, and gentle gut detoxification.',
      ingredients:
        'Equal parts Emblica officinalis, Terminalia bellirica, Terminalia chebula.',
      specifications: '1:1:1 classical ratio dried fruit pericarp powder, 200g.',
      dosage: '1 tsp (3-5 g) steeped in warm water at bedtime.',
      contraindications:
        'Not recommended during acute diarrhea, dysentery, or pregnancy.',
      image_filename: 'triphala.jpg',
      PRIVATE_cost: 120,
      PRIVATE_supplier: 'Vaidya Botanicals Pvt Ltd',
      PRIVATE_notes: 'Standard shelf stock',
    },
    {
      sku_id: 'AYU-003',
      medicine_name: 'Brahmi Vati',
      sanskrit_name: 'Bacopa monnieri (Medhya Rasayana)',
      category: 'Neurological',
      what_it_fixes:
        'Mental fatigue, poor concentration, nervous restlessness, and cognitive strain.',
      ingredients:
        'Bacopa monnieri, Shankhapushpi, Vacha, Jatamansi, Swarna Makshika Bhasma.',
      specifications: '250mg compressed classical tablets, bottle of 60.',
      dosage: '1-2 tablets twice daily after meals with water or ghee.',
      contraindications:
        'Consult physician before combining with sedatives, anticonvulsants, or thyroid medication.',
      image_filename: 'brahmi.jpg',
      PRIVATE_cost: 240,
      PRIVATE_supplier: 'Rishikesh Herbs',
      PRIVATE_notes: 'Keep dry in storage',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Medicines');
  XLSX.writeFile(wb, excelPath);
  return true;
}

function cleanCell(val) {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function cleanOptional(val) {
  const s = cleanCell(val);
  return s.length > 0 ? s : null;
}

function sha256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function getContentType(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

const FETCH_HEADERS = {
  'User-Agent': 'AyurvedaFormularyWatcher/1.0 (local-catalog-sync)',
  Accept: 'application/json, image/*;q=0.9',
};

function buildSearchTerms(row) {
  const terms = [];
  if (row.sanskrit_name) {
    // Extract Latin binomial before parentheses, e.g. "Withania somnifera (Balya)" -> "Withania somnifera"
    const base = row.sanskrit_name.split('(')[0].trim();
    if (base) terms.push(base);
    // Also extract text inside parentheses if meaningful
    const parenMatch = row.sanskrit_name.match(/\(([^)]+)\)/);
    if (parenMatch?.[1]) {
      terms.push(parenMatch[1].split('/')[0].trim());
    }
  }
  if (row.medicine_name) {
    const cleaned = row.medicine_name
      .replace(/\b(churna|vati|satva|avaleha|kwath|tablet|capsule|syrup|oil|tailam|ghrita)\b/gi, '')
      .trim();
    if (cleaned) terms.push(cleaned);
    terms.push(row.medicine_name);
  }
  return Array.from(new Set(terms.filter(Boolean)));
}

async function queryWikipediaImage(term) {
  const apiUrl =
    'https://en.wikipedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrsearch: term,
      gsrlimit: '4',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '800',
      format: 'json',
    }).toString();

  const res = await fetch(apiUrl, { headers: FETCH_HEADERS });
  if (!res.ok) return null;
  const json = await res.json();
  const pages = Object.values(json?.query?.pages || {});
  pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const page of pages) {
    if (page?.thumbnail?.source) {
      return page.thumbnail.source;
    }
  }
  return null;
}

async function downloadToFile(url, destPath) {
  const res = await fetch(url, { headers: FETCH_HEADERS });
  if (!res.ok) return false;
  const arr = await res.arrayBuffer();
  if (arr.byteLength < 1024) return false;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, Buffer.from(arr));
  return true;
}

/**
 * Automatically resolves an image file for a medicine row:
 * 1. Uses matching local file in data/images/ if present.
 * 2. If image_filename is an http(s) URL, downloads it into data/images/.
 * 3. Otherwise searches Wikimedia/Wikipedia for the botanical/medicine name
 *    and caches the downloaded .jpg into data/images/.
 */
async function resolveOrFetchImage(row, imageLookup) {
  if (row.image_filename && /^https?:\/\//i.test(row.image_filename)) {
    const safeSku = row.sku_id.replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetPath = path.join(imagesDir, `${safeSku}.jpg`);
    if (!fs.existsSync(targetPath)) {
      const ok = await downloadToFile(row.image_filename, targetPath);
      if (ok) {
        console.log(`  ↓ Downloaded image from URL for ${row.sku_id}`);
      }
    }
    return fs.existsSync(targetPath) ? targetPath : null;
  }

  if (row.image_filename) {
    const localHit = imageLookup.get(row.image_filename.toLowerCase());
    if (localHit && fs.existsSync(localHit)) {
      return localHit;
    }
  }

  // Fallback check by <sku_id>.jpg in data/images/
  const safeSku = row.sku_id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const defaultName = row.image_filename || `${safeSku}.jpg`;
  const targetPath = path.join(imagesDir, path.basename(defaultName));
  if (fs.existsSync(targetPath)) {
    return targetPath;
  }

  // Auto-fetch botanical photo from Wikipedia/Wikimedia
  const terms = buildSearchTerms(row);
  for (const term of terms) {
    try {
      const imgUrl = await queryWikipediaImage(term);
      if (imgUrl && (await downloadToFile(imgUrl, targetPath))) {
        console.log(
          `  ↓ Auto-fetched botanical image for ${row.sku_id} ("${term}") -> ${path.basename(targetPath)}`,
        );
        imageLookup.set(path.basename(targetPath).toLowerCase(), targetPath);
        return targetPath;
      }
    } catch {
      // Try next search term
    }
  }

  return null;
}

function parseExcelSanitized() {
  const buffer = fs.readFileSync(excelPath);
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Excel file has no worksheets.');
  }

  const sheet = workbook.Sheets[sheetName];
  const headerMatrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    blankrows: false,
  });

  if (headerMatrix.length === 0) {
    throw new Error('First worksheet is empty.');
  }

  const rawHeaders = (headerMatrix[0] ?? [])
    .map((h) => cleanCell(h))
    .filter(Boolean);

  const stripped = [];
  const included = [];
  for (const h of rawHeaders) {
    if (h.startsWith('PRIVATE_') || !PUBLIC_COLUMN_SET.has(h)) {
      stripped.push(h);
    } else {
      included.push(h);
    }
  }

  for (const req of REQUIRED_COLUMNS) {
    if (!included.includes(req)) {
      throw new Error(`Missing required column "${req}" in ${excelPath}`);
    }
  }

  const rawRecords = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  const rows = [];

  for (let i = 0; i < rawRecords.length; i += 1) {
    const raw = rawRecords[i];
    const sku_id = cleanCell(raw.sku_id);
    const medicine_name = cleanCell(raw.medicine_name);
    const category = cleanCell(raw.category);
    const what_it_fixes = cleanCell(raw.what_it_fixes);

    if (!sku_id && !medicine_name && !category && !what_it_fixes) continue;
    if (!sku_id || !medicine_name || !category || !what_it_fixes) {
      throw new Error(
        `Row ${i + 2}: sku_id, medicine_name, category, and what_it_fixes are required.`,
      );
    }

    rows.push({
      sku_id,
      medicine_name,
      sanskrit_name: cleanOptional(raw.sanskrit_name),
      category,
      what_it_fixes,
      ingredients: cleanOptional(raw.ingredients),
      specifications: cleanOptional(raw.specifications),
      dosage: cleanOptional(raw.dosage),
      contraindications: cleanOptional(raw.contraindications),
      image_filename: cleanOptional(raw.image_filename),
    });
  }

  return { rows, stripped, included };
}

function buildImageLookup() {
  const map = new Map();
  if (!fs.existsSync(imagesDir)) return map;
  for (const entry of fs.readdirSync(imagesDir, { withFileTypes: true })) {
    if (entry.isFile()) {
      map.set(entry.name.toLowerCase(), path.join(imagesDir, entry.name));
    }
  }
  return map;
}

function readCache() {
  if (!fs.existsSync(cacheFile)) return { rows: {} };
  try {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  } catch {
    return { rows: {} };
  }
}

function writeCache(cache) {
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 2));
}

async function createAuthedSupabase() {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const ownerEmail = (process.env.SUPABASE_OWNER_EMAIL || '').trim();
  const ownerPassword = (process.env.SUPABASE_OWNER_PASSWORD || '').trim();

  if (!url || (!serviceKey && !anonKey)) {
    throw new Error(
      'Missing VITE_SUPABASE_URL and Supabase key in .env.',
    );
  }

  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (!ownerEmail || !ownerPassword) {
    throw new Error(
      'Set SUPABASE_OWNER_EMAIL & SUPABASE_OWNER_PASSWORD (or SUPABASE_SERVICE_ROLE_KEY) in .env so the background Excel watcher can write to Supabase.',
    );
  }

  const { error } = await client.auth.signInWithPassword({
    email: ownerEmail,
    password: ownerPassword,
  });
  if (error) {
    throw new Error(`Supabase owner sign-in failed: ${error.message}`);
  }
  return client;
}

async function syncOnce(supabase, force = false) {
  const { rows, stripped } = parseExcelSanitized();
  const imageLookup = buildImageLookup();
  const cache = force ? { rows: {} } : readCache();
  const nextCacheRows = {};
  const changedPayload = [];

  for (const row of rows) {
    const { image_filename, ...publicFields } = row;
    const matchedImagePath = await resolveOrFetchImage(row, imageLookup);

    let imageHash = 'none';
    if (matchedImagePath && fs.existsSync(matchedImagePath)) {
      imageHash = sha256(fs.readFileSync(matchedImagePath));
    }

    const rowHash = sha256(JSON.stringify({ publicFields, imageHash }));
    const prevEntry = cache.rows?.[row.sku_id];
    let imageUrl = prevEntry?.imageUrl ?? null;

    const needsSync =
      !prevEntry ||
      prevEntry.rowHash !== rowHash ||
      (matchedImagePath && !imageUrl);
    if (needsSync) {
      const imageChanged =
        !prevEntry ||
        prevEntry.imageHash !== imageHash ||
        (matchedImagePath && !imageUrl);
      if (imageChanged && matchedImagePath) {
        const ext = path.extname(matchedImagePath) || '.jpg';
        const safeSku = row.sku_id.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `${safeSku}${ext}`;
        const fileBuffer = fs.readFileSync(matchedImagePath);

        const { error: uploadErr } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, fileBuffer, {
            upsert: true,
            contentType: getContentType(matchedImagePath),
          });

        if (uploadErr) {
          throw new Error(
            `Image upload failed for ${row.sku_id}: ${uploadErr.message}`,
          );
        }

        const { data: urlData } = supabase.storage
          .from(BUCKET)
          .getPublicUrl(storagePath);
        // Append short hash query param so clients detect replaced image bytes cleanly
        imageUrl = `${urlData.publicUrl}?v=${imageHash.slice(0, 8)}`;
      } else if (!matchedImagePath && !image_filename) {
        imageUrl = null;
      }

      changedPayload.push({
        ...publicFields,
        image_url: imageUrl,
        updated_at: new Date().toISOString(),
      });
    }

    nextCacheRows[row.sku_id] = { rowHash, imageHash, imageUrl };
  }

  // Detect SKUs deleted from Excel
  const currentSkuSet = new Set(rows.map((r) => r.sku_id));
  const cachedSkus = Object.keys(cache.rows || {});
  const deletedSkus = cachedSkus.filter((sku) => !currentSkuSet.has(sku));

  if (changedPayload.length > 0) {
    const { error: upsertErr } = await supabase
      .from('medicines')
      .upsert(changedPayload, { onConflict: 'sku_id' });
    if (upsertErr) {
      throw new Error(`Upsert failed: ${upsertErr.message}`);
    }
  }

  if (deletedSkus.length > 0) {
    const { error: delErr } = await supabase
      .from('medicines')
      .delete()
      .in('sku_id', deletedSkus);
    if (delErr) {
      throw new Error(`Delete failed: ${delErr.message}`);
    }
  }

  writeCache({ rows: nextCacheRows });

  if (changedPayload.length > 0 || deletedSkus.length > 0) {
    console.log(
      `[${new Date().toLocaleTimeString()}] Synced ${changedPayload.length} updated, ${deletedSkus.length} deleted (stripped ${stripped.length} private/extra columns: ${stripped.join(', ') || 'none'}).`,
    );
  }
}

async function main() {
  const created = ensureStarterWorkbook();
  if (created) {
    console.log(`Created starter Excel workbook at: ${excelPath}`);
    console.log(`Put medicine images in: ${imagesDir}`);
  }

  if (initOnly) return;

  const supabase = await createAuthedSupabase();
  console.log(`Watching Excel workbook: ${excelPath}`);
  console.log(`Watching images folder:  ${imagesDir}`);

  const runWithRetry = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await syncOnce(supabase);
        return;
      } catch (err) {
        // Retry briefly if Excel holds a transient lock during Save
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400));
        } else {
          console.error(
            `[${new Date().toLocaleTimeString()}] Sync error:`,
            err instanceof Error ? err.message : err,
          );
        }
      }
    }
  };

  await runWithRetry();
  if (runOnce) return;

  let timer = null;
  const scheduleSync = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void runWithRetry();
    }, 500);
  };

  let lastSignature = '';
  const computeSignature = () => {
    const parts = [];
    if (fs.existsSync(excelPath)) {
      const stat = fs.statSync(excelPath);
      parts.push(`xlsx:${stat.size}:${stat.mtimeMs}`);
    }
    if (fs.existsSync(imagesDir)) {
      for (const entry of fs.readdirSync(imagesDir, { withFileTypes: true })) {
        if (entry.isFile()) {
          const st = fs.statSync(path.join(imagesDir, entry.name));
          parts.push(`${entry.name}:${st.size}:${st.mtimeMs}`);
        }
      }
    }
    return parts.join('|');
  };

  lastSignature = computeSignature();

  try {
    fs.watch(path.dirname(excelPath), (_event, filename) => {
      if (!filename || filename.endsWith('.xlsx')) {
        scheduleSync();
      }
    });
    fs.watch(imagesDir, () => scheduleSync());
  } catch {
    // Fallback to polling below
  }

  // Polling backup catches atomic temp-file renames by Microsoft Excel on Windows
  setInterval(() => {
    const nextSig = computeSignature();
    if (nextSig !== lastSignature) {
      lastSignature = nextSig;
      scheduleSync();
    }
  }, 1500);
}

main().catch((err) => {
  console.error('Excel watcher failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
