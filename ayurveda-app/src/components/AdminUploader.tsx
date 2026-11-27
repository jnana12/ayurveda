import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Image as ImageIcon,
  Lock,
  LogOut,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  isSupabaseConfigured,
  MEDICINE_IMAGES_BUCKET,
  supabase,
} from '../lib/supabase';
import {
  PUBLIC_EXCEL_COLUMNS,
  REQUIRED_EXCEL_COLUMNS,
  type ParsedMedicineRow,
  type PublicMedicine,
} from '../types/medicine';

interface ParseAudit {
  fileName: string;
  includedColumns: string[];
  strippedColumns: string[];
  rows: ParsedMedicineRow[];
  validationErrors: string[];
}

interface ImageUploadProgress {
  skuId: string;
  fileName: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  message?: string;
}

const PUBLIC_COLUMN_SET = new Set<string>(PUBLIC_EXCEL_COLUMNS);

function cleanCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).trim();
}

function cleanOptionalCell(val: unknown): string | null {
  const s = cleanCell(val);
  return s.length > 0 ? s : null;
}

/**
 * Strictly parses an uploaded .xlsx file in-browser and strips ALL columns
 * starting with PRIVATE_ or outside the public schema before any network call.
 */
function parseAndSanitizeWorkbook(
  buffer: ArrayBuffer,
  fileName: string,
): ParseAudit {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];

  if (!firstSheetName) {
    return {
      fileName,
      includedColumns: [],
      strippedColumns: [],
      rows: [],
      validationErrors: ['The uploaded workbook contains no sheets.'],
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const headerMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
  });

  if (headerMatrix.length === 0) {
    return {
      fileName,
      includedColumns: [],
      strippedColumns: [],
      rows: [],
      validationErrors: ['The first worksheet is empty.'],
    };
  }

  const rawHeaders = (headerMatrix[0] ?? [])
    .map((h) => cleanCell(h))
    .filter((h) => h.length > 0);

  const includedColumns: string[] = [];
  const strippedColumns: string[] = [];

  for (const header of rawHeaders) {
    if (header.startsWith('PRIVATE_') || !PUBLIC_COLUMN_SET.has(header)) {
      strippedColumns.push(header);
    } else {
      includedColumns.push(header);
    }
  }

  const validationErrors: string[] = [];
  for (const reqCol of REQUIRED_EXCEL_COLUMNS) {
    if (!includedColumns.includes(reqCol)) {
      validationErrors.push(`Missing required column: "${reqCol}"`);
    }
  }

  const rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
  });

  const rows: ParsedMedicineRow[] = [];
  rawRecords.forEach((raw, idx) => {
    // Explicitly build an object using ONLY public schema keys;
    // PRIVATE_* keys are never copied into memory for upload.
    const sku_id = cleanCell(raw.sku_id);
    const medicine_name = cleanCell(raw.medicine_name);
    const category = cleanCell(raw.category);
    const what_it_fixes = cleanCell(raw.what_it_fixes);

    if (!sku_id && !medicine_name && !category && !what_it_fixes) {
      return; // skip completely blank trailing rows
    }

    if (!sku_id || !medicine_name || !category || !what_it_fixes) {
      validationErrors.push(
        `Row ${idx + 2}: sku_id, medicine_name, category, and what_it_fixes are required.`,
      );
      return;
    }

    rows.push({
      sku_id,
      medicine_name,
      sanskrit_name: cleanOptionalCell(raw.sanskrit_name),
      category,
      what_it_fixes,
      ingredients: cleanOptionalCell(raw.ingredients),
      specifications: cleanOptionalCell(raw.specifications),
      dosage: cleanOptionalCell(raw.dosage),
      contraindications: cleanOptionalCell(raw.contraindications),
      image_filename: cleanOptionalCell(raw.image_filename),
    });
  });

  return {
    fileName,
    includedColumns,
    strippedColumns,
    rows,
    validationErrors,
  };
}

export function AdminUploader() {
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [audit, setAudit] = useState<ParseAudit | null>(null);
  const [selectedImages, setSelectedImages] = useState<Map<string, File>>(
    new Map(),
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<ImageUploadProgress[]>(
    [],
  );
  const [uploadSummary, setUploadSummary] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
      },
    );
    return () => listener.subscription.unsubscribe();
  }, []);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setAuthError(null);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setAuthLoading(false);
    if (error) {
      setAuthError(error.message);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  };

  const handleExcelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadSummary(null);
    setUploadError(null);
    setUploadProgress([]);
    const buffer = await file.arrayBuffer();
    const parsed = parseAndSanitizeWorkbook(buffer, file.name);
    setAudit(parsed);
  };

  const handleImageFilesSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    const map = new Map<string, File>();
    for (const file of files) {
      map.set(file.name.toLowerCase(), file);
    }
    setSelectedImages(map);
  };

  const matchedImageCount = useMemo(() => {
    if (!audit) return 0;
    return audit.rows.filter(
      (r) =>
        r.image_filename &&
        selectedImages.has(r.image_filename.toLowerCase()),
    ).length;
  }, [audit, selectedImages]);

  const canUpload = Boolean(
    supabase &&
      session &&
      audit &&
      audit.rows.length > 0 &&
      audit.validationErrors.length === 0 &&
      !isUploading,
  );

  const handleUploadToSupabase = async () => {
    if (!supabase || !audit || audit.validationErrors.length > 0) return;

    setIsUploading(true);
    setUploadError(null);
    setUploadSummary(null);

    const rowsWithImages = audit.rows.filter(
      (r) =>
        r.image_filename &&
        selectedImages.has(r.image_filename.toLowerCase()),
    );

    const initialProgress: ImageUploadProgress[] = rowsWithImages.map((r) => ({
      skuId: r.sku_id,
      fileName: r.image_filename!,
      status: 'pending',
    }));
    setUploadProgress(initialProgress);

    const uploadedImageUrls = new Map<string, string>();

    try {
      // 1. Upload matched medicine image files to Supabase Storage
      for (let i = 0; i < rowsWithImages.length; i += 1) {
        const row = rowsWithImages[i];
        const file = selectedImages.get(row.image_filename!.toLowerCase());
        if (!file) continue;

        setUploadProgress((prev) =>
          prev.map((item) =>
            item.skuId === row.sku_id
              ? { ...item, status: 'uploading' }
              : item,
          ),
        );

        const ext = file.name.split('.').pop() || 'jpg';
        const safeSku = row.sku_id.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `${safeSku}.${ext}`;

        const { error: storageErr } = await supabase.storage
          .from(MEDICINE_IMAGES_BUCKET)
          .upload(storagePath, file, {
            upsert: true,
            contentType: file.type || 'image/jpeg',
          });

        if (storageErr) {
          setUploadProgress((prev) =>
            prev.map((item) =>
              item.skuId === row.sku_id
                ? { ...item, status: 'error', message: storageErr.message }
                : item,
            ),
          );
          throw new Error(
            `Image upload failed for ${row.sku_id}: ${storageErr.message}`,
          );
        }

        const { data: urlData } = supabase.storage
          .from(MEDICINE_IMAGES_BUCKET)
          .getPublicUrl(storagePath);

        uploadedImageUrls.set(row.sku_id, urlData.publicUrl);

        setUploadProgress((prev) =>
          prev.map((item) =>
            item.skuId === row.sku_id ? { ...item, status: 'done' } : item,
          ),
        );
      }

      // 2. Fetch existing image_urls so rows without newly uploaded images preserve theirs
      const skuIds = audit.rows.map((r) => r.sku_id);
      const { data: existingRows } = await supabase
        .from('medicines')
        .select('sku_id, image_url')
        .in('sku_id', skuIds);

      const existingUrlMap = new Map<string, string | null>(
        (existingRows ?? []).map((r) => [
          String(r.sku_id),
          (r.image_url as string | null) ?? null,
        ]),
      );

      const nowIso = new Date().toISOString();
      const publicPayload: PublicMedicine[] = audit.rows.map((row) => ({
        sku_id: row.sku_id,
        medicine_name: row.medicine_name,
        sanskrit_name: row.sanskrit_name,
        category: row.category,
        what_it_fixes: row.what_it_fixes,
        ingredients: row.ingredients,
        specifications: row.specifications,
        dosage: row.dosage,
        contraindications: row.contraindications,
        image_url:
          uploadedImageUrls.get(row.sku_id) ??
          existingUrlMap.get(row.sku_id) ??
          null,
        updated_at: nowIso,
      }));

      // 3. Upsert sanitized public records into PostgreSQL
      const { error: upsertErr } = await supabase
        .from('medicines')
        .upsert(publicPayload, { onConflict: 'sku_id' });

      if (upsertErr) {
        throw new Error(`Database upsert failed: ${upsertErr.message}`);
      }

      setUploadSummary(
        `Successfully synced ${publicPayload.length} public medicine records and ${uploadedImageUrls.size} images to Supabase. All PRIVATE_* columns remained strictly on your local device.`,
      );
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unexpected error during upload',
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Security & Privacy Banner */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/50">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-100">
              Owner Admin Portal — Client-Side Privacy Filter Active
            </h2>
            <p className="mt-1 text-sm text-emerald-900/90 dark:text-emerald-200/90">
              Your <code>.xlsx</code> file is parsed 100% locally in your browser.
              Any column prefixed with <code>PRIVATE_</code> or omitted from the
              public schema is stripped before any network request is made.
            </p>
          </div>
        </div>
      </div>

      {/* Supabase Auth Card */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-stone-900">
        {!isSupabaseConfigured ? (
          <div className="flex items-start gap-3 text-sm text-amber-800 dark:text-amber-300">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">
                Supabase environment variables are not configured.
              </p>
              <p className="mt-1 text-stone-600 dark:text-stone-400">
                Copy <code>.env.example</code> to <code>.env</code> and set{' '}
                <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> to enable owner sign-in and
                cloud upload. You can still test the local Excel parser and
                privacy stripper below.
              </p>
            </div>
          </div>
        ) : session ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <span>
                Signed in as{' '}
                <strong className="font-semibold text-stone-900 dark:text-stone-100">
                  {session.user.email}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-stone-900 dark:text-stone-100">
              <Lock className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Owner Sign In (Required for Upload)</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Owner email"
                className="rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 dark:border-stone-700 dark:bg-stone-950"
              />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            {authError && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              {authLoading ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        )}
      </section>

      {/* Step 1 & 2: File Pickers */}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-white p-6 text-center transition hover:border-emerald-600 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-emerald-500">
          <FileSpreadsheet className="h-9 w-9 text-emerald-700 dark:text-emerald-400" />
          <span className="mt-2.5 text-sm font-bold text-stone-900 dark:text-stone-100">
            1. Select Excel Catalog (.xlsx)
          </span>
          <span className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {audit ? audit.fileName : 'Click to choose medicines.xlsx'}
          </span>
          <input
            type="file"
            accept=".xlsx,.xls"
            onChange={handleExcelSelect}
            className="sr-only"
          />
        </label>

        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-300 bg-white p-6 text-center transition hover:border-emerald-600 dark:border-stone-700 dark:bg-stone-900 dark:hover:border-emerald-500">
          <ImageIcon className="h-9 w-9 text-emerald-700 dark:text-emerald-400" />
          <span className="mt-2.5 text-sm font-bold text-stone-900 dark:text-stone-100">
            2. Select Medicine Image Files
          </span>
          <span className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {selectedImages.size > 0
              ? `${selectedImages.size} images selected (${matchedImageCount} matched to rows)`
              : 'Select multiple .jpg / .png files matching image_filename'}
          </span>
          <input
            type="file"
            multiple
            accept="image/*"
            onChange={handleImageFilesSelect}
            className="sr-only"
          />
        </label>
      </div>

      {/* Parse Audit & Stripped Columns Confirmation */}
      {audit && (
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm dark:border-stone-800 dark:bg-stone-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Sanitized Preview ({audit.rows.length} valid rows)
            </h3>

            <button
              type="button"
              onClick={handleUploadToSupabase}
              disabled={!canUpload}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Upload className="h-4 w-4" />
              {isUploading
                ? 'Uploading Public Catalog…'
                : 'Push Public Catalog to Supabase'}
            </button>
          </div>

          {/* Column Audit Pills */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-emerald-50 p-3.5 dark:bg-emerald-950/40">
              <p className="text-xs font-bold tracking-wide text-emerald-800 uppercase dark:text-emerald-300">
                Public Columns Included ({audit.includedColumns.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {audit.includedColumns.map((col) => (
                  <span
                    key={col}
                    className="rounded-md bg-white px-2 py-0.5 font-mono text-xs text-emerald-900 shadow-xs dark:bg-stone-900 dark:text-emerald-300"
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-stone-100 p-3.5 dark:bg-stone-800/70">
              <p className="text-xs font-bold tracking-wide text-stone-700 uppercase dark:text-stone-300">
                Confidential / Excluded Columns Stripped (
                {audit.strippedColumns.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {audit.strippedColumns.length === 0 ? (
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    No PRIVATE_ or extra columns detected.
                  </span>
                ) : (
                  audit.strippedColumns.map((col) => (
                    <span
                      key={col}
                      className="rounded-md bg-red-100 px-2 py-0.5 font-mono text-xs text-red-800 line-through dark:bg-red-950 dark:text-red-300"
                    >
                      {col}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Validation Errors */}
          {audit.validationErrors.length > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/60 dark:text-red-200">
              <p className="font-bold">Validation Issues Found:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {audit.validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Upload Progress */}
          {uploadProgress.length > 0 && (
            <div className="space-y-2 rounded-xl border border-stone-200 p-3.5 dark:border-stone-800">
              <p className="text-xs font-bold tracking-wide text-stone-700 uppercase dark:text-stone-300">
                Image Upload Progress (
                {uploadProgress.filter((p) => p.status === 'done').length}/
                {uploadProgress.length})
              </p>
              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {uploadProgress.map((item) => (
                  <div
                    key={item.skuId}
                    className="flex items-center justify-between rounded-lg bg-stone-50 px-3 py-1.5 text-xs dark:bg-stone-800/60"
                  >
                    <span className="truncate font-mono">
                      {item.skuId} — {item.fileName}
                    </span>
                    <span
                      className={`font-semibold ${
                        item.status === 'done'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.status === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : item.status === 'uploading'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-stone-500'
                      }`}
                    >
                      {item.status.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploadSummary && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3.5 text-sm text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <span>{uploadSummary}</span>
            </div>
          )}

          {uploadError && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3.5 text-sm text-red-900 dark:bg-red-950/60 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Sanitized Preview Table */}
          {audit.rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">SKU</th>
                    <th className="px-3 py-2.5 font-semibold">Medicine Name</th>
                    <th className="px-3 py-2.5 font-semibold">Sanskrit</th>
                    <th className="px-3 py-2.5 font-semibold">Category</th>
                    <th className="px-3 py-2.5 font-semibold">What It Fixes</th>
                    <th className="px-3 py-2.5 font-semibold">Image Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {audit.rows.slice(0, 50).map((row) => {
                    const matched =
                      row.image_filename &&
                      selectedImages.has(row.image_filename.toLowerCase());
                    return (
                      <tr
                        key={row.sku_id}
                        className="hover:bg-stone-50 dark:hover:bg-stone-800/40"
                      >
                        <td className="px-3 py-2 font-mono font-medium">
                          {row.sku_id}
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {row.medicine_name}
                        </td>
                        <td className="px-3 py-2 italic text-stone-600 dark:text-stone-400">
                          {row.sanskrit_name ?? '—'}
                        </td>
                        <td className="px-3 py-2">{row.category}</td>
                        <td className="max-w-xs truncate px-3 py-2">
                          {row.what_it_fixes}
                        </td>
                        <td className="px-3 py-2">
                          {!row.image_filename ? (
                            <span className="text-stone-400">None</span>
                          ) : matched ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              ✓ {row.image_filename}
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">
                              Missing: {row.image_filename}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {audit.rows.length > 50 && (
                <p className="border-t border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-500 dark:border-stone-800 dark:bg-stone-900">
                  Showing first 50 of {audit.rows.length} sanitized rows.
                </p>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
