import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { cacheMedicineImage } from './imageCache';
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
 * 3. Downloads new/changed images to local Filesystem via imageCache.
 * 4. Upserts rows into local SQLite and updates last_sync_timestamp.
 */
export async function runDeltaSync(): Promise<DeltaSyncResult> {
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
    let deletedCount = 0;

    // Reconcile any rows deleted from the master Excel sheet
    const { data: allRemoteIds, error: idsErr } = await supabase
      .from('medicines')
      .select('sku_id');

    if (!idsErr && allRemoteIds) {
      const validIds = allRemoteIds.map((r) => String(r.sku_id));
      const localBefore = await localDb.getAll();
      const validSet = new Set(validIds);
      deletedCount = localBefore.filter((m) => !validSet.has(m.sku_id)).length;
      if (deletedCount > 0) {
        await localDb.deleteNotIn(validIds);
      }
    }

    if (remoteRows.length === 0) {
      return {
        outcome: deletedCount > 0 ? 'synced' : 'up_to_date',
        isOnline: true,
        syncedCount: deletedCount,
        lastSyncedAt: toDisplayLastSync(lastSync),
        errorMessage: null,
      };
    }

    const existingList = await localDb.getAll();
    const existingBySku = new Map(existingList.map((m) => [m.sku_id, m]));

    let maxUpdatedAt = lastSync;
    const upserts: LocalMedicine[] = [];

    for (const row of remoteRows) {
      const existing = existingBySku.get(row.sku_id);
      let localImagePath = existing?.local_image_path ?? null;

      if (row.image_url) {
        const imageChanged = row.image_url !== existing?.remote_image_url;
        if (imageChanged || !localImagePath) {
          try {
            localImagePath = await cacheMedicineImage(
              row.sku_id,
              row.image_url,
            );
          } catch (imgErr) {
            // Keep existing cached path (or null) without failing the whole sync
            console.warn(
              `Could not cache image for ${row.sku_id}:`,
              imgErr,
            );
          }
        }
      } else {
        localImagePath = null;
      }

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
        local_image_path: localImagePath,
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
