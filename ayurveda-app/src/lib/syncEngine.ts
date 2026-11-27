import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { localDb } from './localDb';
import { supabase } from './supabase';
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

/**
 * Performs a silent or manual delta sync:
 * 1. Checks @capacitor/network status; returns gracefully if offline.
 * 2. Queries Supabase for rows with updated_at > last_sync_timestamp.
 * 3. Upserts rows into local SQLite / IndexedDB (images load lazily in UI).
 * 4. Updates last_sync_timestamp.
 *
 * NOTE: Image caching is intentionally skipped here to keep sync fast.
 * Images are loaded lazily via <img> tags in the UI and cached by the
 * browser/service-worker automatically.
 */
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

  const lastSync = await readLastSyncTimestamp();

  if (!isOnline) {
    return {
      outcome: 'offline',
      isOnline: false,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage: null,
    };
  }

  if (!supabase) {
    return {
      outcome: 'unconfigured',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage:
        'Supabase credentials are not configured (.env). Running in local offline mode.',
    };
  }

  try {
    // Single query: only fetch rows changed since last sync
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
        // Store the remote URL directly — browser will cache image on first load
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
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected sync failure';
    return {
      outcome: 'error',
      isOnline: true,
      syncedCount: 0,
      lastSyncedAt: toDisplayLastSync(lastSync),
      errorMessage: message,
    };
  }
}
