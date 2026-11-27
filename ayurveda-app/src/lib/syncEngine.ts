import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { localDb } from './localDb';
import { supabase } from './supabase';
import { fetchSheetData, type SheetMedicineRow } from './googleSheets';
import type {
  LocalMedicine,
  PublicMedicine,
  SyncOutcome,
} from '../types/medicine';

const PREF_LAST_SYNC_KEY = 'ayurveda_last_sync_timestamp';

export interface DeltaSyncResult {
  outcome: SyncOutcome;
  isOnline: boolean;
  syncedCount: number;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

function toDisplayLastSync(ts: string): string | null {
  return ts === '1970-01-01T00:00:00Z' ? null : ts;
}

async function readLastSyncTimestamp(): Promise<string> {
  const dbTs = await localDb.getLastSyncTimestamp();
  if (dbTs !== '1970-01-01T00:00:00Z') {
    return dbTs;
  }
  try {
    const pref = await Preferences.get({ key: PREF_LAST_SYNC_KEY });
    if (pref.value) {
      return pref.value;
    }
  } catch {
    // Ignore Preferences fallback error in restricted environments
  }
  return '1970-01-01T00:00:00Z';
}

async function persistLastSyncTimestamp(ts: string): Promise<void> {
  await localDb.setLastSyncTimestamp(ts);
  try {
    await Preferences.set({ key: PREF_LAST_SYNC_KEY, value: ts });
  } catch {
    // SQLite / IndexedDB already persisted the authoritative timestamp
  }
}

// ── Google Sheets sync ─────────────────────────────────────────────────────

function sheetRowToLocal(row: SheetMedicineRow): LocalMedicine {
  return {
    sku_id: row.sku_id,
    medicine_name: row.medicine_name,
    sanskrit_name: row.sanskrit_name,
    category: row.category,
    what_it_fixes: row.what_it_fixes,
    ingredients: row.ingredients,
    specifications: row.specifications,
    dosage: row.dosage,
    contraindications: row.contraindications,
    remote_image_url: row.image_url,
    local_image_path: null,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Returns the Google Sheet URL/ID from env, or null if not configured.
 */
function getSheetConfig(): { id: string; gid: string } | null {
  const raw =
    (import.meta.env.VITE_GOOGLE_SHEET_ID as string | undefined)?.trim() ?? '';
  if (!raw || raw === 'your-google-sheet-id') return null;
  const gid =
    (import.meta.env.VITE_GOOGLE_SHEET_GID as string | undefined)?.trim() ?? '0';
  return { id: raw, gid };
}

async function syncFromGoogleSheet(): Promise<DeltaSyncResult> {
  const config = getSheetConfig();
  if (!config) return syncFromSupabase(); // Fall back to Supabase

  try {
    const rows = await fetchSheetData(config.id, config.gid);

    if (rows.length === 0) {
      return {
        outcome: 'up_to_date',
        isOnline: true,
        syncedCount: 0,
        lastSyncedAt: new Date().toISOString(),
        errorMessage: null,
      };
    }

    // Build LocalMedicine rows with a content hash to detect changes
    const incoming = rows.map(sheetRowToLocal);

    // Get current local data to compare
    const existing = await localDb.getAll();
    const existingMap = new Map(existing.map((m) => [m.sku_id, m]));

    // Find rows that actually changed
    const changed: LocalMedicine[] = [];
    for (const med of incoming) {
      const old = existingMap.get(med.sku_id);
      if (!old || hasChanged(old, med)) {
        changed.push(med);
      }
    }

    // Count rows removed from the sheet
    const incomingIdSet = new Set(incoming.map((m) => m.sku_id));
    const deletedCount = existing.filter((m) => !incomingIdSet.has(m.sku_id)).length;

    // Delete rows removed from the sheet
    await localDb.deleteNotIn(Array.from(incomingIdSet));

    const now = new Date().toISOString();
    const totalChanged = changed.length + deletedCount;

    if (totalChanged > 0) {
      if (changed.length > 0) {
        await localDb.upsertMany(changed);
      }
      await persistLastSyncTimestamp(now);
      return {
        outcome: 'synced',
        isOnline: true,
        syncedCount: totalChanged,
        lastSyncedAt: now,
        errorMessage: null,
      };
    }

    return {
      outcome: 'up_to_date',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: now,
      errorMessage: null,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Google Sheet sync failed';
    // If Sheet fetch fails, try Supabase as fallback
    console.warn('[sync] Google Sheet failed, trying Supabase:', message);
    try {
      return await syncFromSupabase();
    } catch {
      return {
        outcome: 'error',
        isOnline: true,
        syncedCount: 0,
        lastSyncedAt: toDisplayLastSync(await readLastSyncTimestamp()),
        errorMessage: message,
      };
    }
  }
}

function hasChanged(old: LocalMedicine, incoming: LocalMedicine): boolean {
  return (
    old.medicine_name !== incoming.medicine_name ||
    old.sanskrit_name !== incoming.sanskrit_name ||
    old.category !== incoming.category ||
    old.what_it_fixes !== incoming.what_it_fixes ||
    old.ingredients !== incoming.ingredients ||
    old.specifications !== incoming.specifications ||
    old.dosage !== incoming.dosage ||
    old.contraindications !== incoming.contraindications ||
    old.remote_image_url !== incoming.remote_image_url
  );
}

// ── Supabase sync (fallback) ───────────────────────────────────────────────

async function syncFromSupabase(): Promise<DeltaSyncResult> {
  const lastSync = await readLastSyncTimestamp();

  if (!supabase) {
    return {
      outcome: 'unconfigured',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage:
        'No data source configured. Set VITE_GOOGLE_SHEET_ID in .env.',
    };
  }

  const { data, error } = await supabase
    .from('medicines')
    .select('*')
    .gt('updated_at', lastSync)
    .order('updated_at', { ascending: true });

  if (error) {
    return {
      outcome: 'error',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage: error.message,
    };
  }

  const remoteRows = (data ?? []) as PublicMedicine[];

  if (remoteRows.length === 0) {
    return {
      outcome: 'up_to_date',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage: null,
    };
  }

  let maxUpdatedAt = lastSync;
  const upserts: LocalMedicine[] = [];

  for (const row of remoteRows) {
    upserts.push({
      sku_id: row.sku_id,
      medicine_name: row.medicine_name,
      sanskrit_name: row.sanskrit_name ?? null,
      category: row.category,
      what_it_fixes: row.what_it_fixes,
      ingredients: row.ingredients ?? null,
      specifications: row.specifications ?? null,
      dosage: row.dosage ?? null,
      contraindications: row.contraindications ?? null,
      remote_image_url: row.image_url ?? null,
      local_image_path: null,
      updated_at: row.updated_at,
    });

    if (row.updated_at > maxUpdatedAt) {
      maxUpdatedAt = row.updated_at;
    }
  }

  await localDb.upsertMany(upserts);

  if (maxUpdatedAt > lastSync) {
    await persistLastSyncTimestamp(maxUpdatedAt);
  }

  return {
    outcome: 'synced',
    isOnline: true,
    syncedCount: upserts.length,
    lastSyncedAt: toDisplayLastSync(maxUpdatedAt),
    errorMessage: null,
  };
}

// ── Public API ─────────────────────────────────────────────────────────────

let activeSyncPromise: Promise<DeltaSyncResult> | null = null;

export function runDeltaSync(): Promise<DeltaSyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }
  activeSyncPromise = executeDeltaSync().finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeDeltaSync(): Promise<DeltaSyncResult> {
  let isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  try {
    const networkStatus = await Network.getStatus();
    isOnline = networkStatus.connected;
  } catch {
    // Fall back to navigator.onLine if Network plugin is unavailable
  }

  if (!isOnline) {
    const lastSync = await readLastSyncTimestamp();
    return {
      outcome: 'offline',
      isOnline: false,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage: null,
    };
  }

  // Try Google Sheets first (which falls back to Supabase internally)
  return syncFromGoogleSheet();
}
