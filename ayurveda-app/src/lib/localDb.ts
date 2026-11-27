import { Capacitor } from '@capacitor/core';
import {
  CapacitorSQLite,
  SQLiteConnection,
  type SQLiteDBConnection,
} from '@capacitor-community/sqlite';
import type { LocalMedicine } from '../types/medicine';

const DB_NAME = 'ayurveda_local';
const DEFAULT_SYNC_TS = '1970-01-01T00:00:00Z';
const LAST_SYNC_KEY = 'last_sync_timestamp';

const IDB_NAME = 'ayurveda_local_web';
const IDB_VERSION = 1;
const STORE_MEDICINES = 'medicines';
const STORE_METADATA = 'sync_metadata';

function normalizeMedicine(row: Record<string, unknown>): LocalMedicine {
  return {
    sku_id: String(row.sku_id ?? ''),
    medicine_name: String(row.medicine_name ?? ''),
    sanskrit_name: row.sanskrit_name != null ? String(row.sanskrit_name) : null,
    category: String(row.category ?? ''),
    what_it_fixes: String(row.what_it_fixes ?? ''),
    ingredients: row.ingredients != null ? String(row.ingredients) : null,
    specifications:
      row.specifications != null ? String(row.specifications) : null,
    dosage: row.dosage != null ? String(row.dosage) : null,
    contraindications:
      row.contraindications != null ? String(row.contraindications) : null,
    remote_image_url:
      row.remote_image_url != null ? String(row.remote_image_url) : null,
    local_image_path:
      row.local_image_path != null ? String(row.local_image_path) : null,
    updated_at: String(row.updated_at ?? DEFAULT_SYNC_TS),
  };
}

class LocalMedicineDatabase {
  private sqlite: SQLiteConnection | null = null;
  private nativeDb: SQLiteDBConnection | null = null;
  private idb: IDBDatabase | null = null;
  private memoryMeds = new Map<string, LocalMedicine>();
  private memoryMeta = new Map<string, string>();
  private initPromise: Promise<void> | null = null;

  private get isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  async init(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.doInit().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private async doInit(): Promise<void> {
    if (this.isNative) {
      this.sqlite = new SQLiteConnection(CapacitorSQLite);
      const consistency = await this.sqlite.checkConnectionsConsistency();
      const isConn = (await this.sqlite.isConnection(DB_NAME, false)).result;

      if (consistency.result && isConn) {
        this.nativeDb = await this.sqlite.retrieveConnection(DB_NAME, false);
      } else {
        this.nativeDb = await this.sqlite.createConnection(
          DB_NAME,
          false,
          'no-encryption',
          1,
          false,
        );
      }

      await this.nativeDb.open();
      await this.nativeDb.execute(`
        CREATE TABLE IF NOT EXISTS medicines (
          sku_id TEXT PRIMARY KEY NOT NULL,
          medicine_name TEXT NOT NULL,
          sanskrit_name TEXT,
          category TEXT NOT NULL,
          what_it_fixes TEXT NOT NULL,
          ingredients TEXT,
          specifications TEXT,
          dosage TEXT,
          contraindications TEXT,
          remote_image_url TEXT,
          local_image_path TEXT,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sync_metadata (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_medicines_name ON medicines(medicine_name);
        CREATE INDEX IF NOT EXISTS idx_medicines_category ON medicines(category);
      `);
      return;
    }

    // Web preview fallback using IndexedDB (falls back to memory Map if IDB unavailable).
    if (typeof indexedDB !== 'undefined') {
      this.idb = await new Promise<IDBDatabase | null>((resolve) => {
        try {
          const request = indexedDB.open(IDB_NAME, IDB_VERSION);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(STORE_MEDICINES)) {
              db.createObjectStore(STORE_MEDICINES, { keyPath: 'sku_id' });
            }
            if (!db.objectStoreNames.contains(STORE_METADATA)) {
              db.createObjectStore(STORE_METADATA, { keyPath: 'key' });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    }
  }

  async getAll(): Promise<LocalMedicine[]> {
    await this.init();

    if (this.nativeDb) {
      const res = await this.nativeDb.query(
        'SELECT * FROM medicines ORDER BY medicine_name COLLATE NOCASE ASC;',
      );
      return (res.values ?? []).map(normalizeMedicine);
    }

    if (this.idb) {
      const items = await new Promise<LocalMedicine[]>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_MEDICINES, 'readonly');
        const req = tx.objectStore(STORE_MEDICINES).getAll();
        req.onsuccess = () =>
          resolve((req.result as Record<string, unknown>[]).map(normalizeMedicine));
        req.onerror = () => reject(req.error);
      });
      return items.sort((a, b) =>
        a.medicine_name.localeCompare(b.medicine_name),
      );
    }

    return Array.from(this.memoryMeds.values()).sort((a, b) =>
      a.medicine_name.localeCompare(b.medicine_name),
    );
  }

  async search(query: string, category?: string): Promise<LocalMedicine[]> {
    await this.init();
    const trimmed = query.trim();
    const activeCategory =
      category && category !== 'All' ? category.trim() : undefined;

    if (this.nativeDb) {
      const conditions: string[] = [];
      const params: string[] = [];

      if (trimmed) {
        const pattern = `%${trimmed}%`;
        conditions.push(
          '(medicine_name LIKE ? COLLATE NOCASE OR COALESCE(sanskrit_name, \'\') LIKE ? COLLATE NOCASE OR what_it_fixes LIKE ? COLLATE NOCASE)',
        );
        params.push(pattern, pattern, pattern);
      }

      if (activeCategory) {
        conditions.push('category = ? COLLATE NOCASE');
        params.push(activeCategory);
      }

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const res = await this.nativeDb.query(
        `SELECT * FROM medicines ${whereClause} ORDER BY medicine_name COLLATE NOCASE ASC;`,
        params,
      );
      return (res.values ?? []).map(normalizeMedicine);
    }

    const all = await this.getAll();
    const needle = trimmed.toLowerCase();
    return all.filter((med) => {
      if (
        activeCategory &&
        med.category.toLowerCase() !== activeCategory.toLowerCase()
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        med.medicine_name.toLowerCase().includes(needle) ||
        (med.sanskrit_name ?? '').toLowerCase().includes(needle) ||
        med.what_it_fixes.toLowerCase().includes(needle)
      );
    });
  }

  async getBySku(skuId: string): Promise<LocalMedicine | null> {
    await this.init();

    if (this.nativeDb) {
      const res = await this.nativeDb.query(
        'SELECT * FROM medicines WHERE sku_id = ? LIMIT 1;',
        [skuId],
      );
      const row = res.values?.[0];
      return row ? normalizeMedicine(row) : null;
    }

    if (this.idb) {
      return new Promise<LocalMedicine | null>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_MEDICINES, 'readonly');
        const req = tx.objectStore(STORE_MEDICINES).get(skuId);
        req.onsuccess = () =>
          resolve(
            req.result
              ? normalizeMedicine(req.result as Record<string, unknown>)
              : null,
          );
        req.onerror = () => reject(req.error);
      });
    }

    return this.memoryMeds.get(skuId) ?? null;
  }

  async upsertMany(items: LocalMedicine[]): Promise<void> {
    if (items.length === 0) return;
    await this.init();

    if (this.nativeDb) {
      const sql = `
        INSERT INTO medicines (
          sku_id, medicine_name, sanskrit_name, category, what_it_fixes,
          ingredients, specifications, dosage, contraindications,
          remote_image_url, local_image_path, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(sku_id) DO UPDATE SET
          medicine_name = excluded.medicine_name,
          sanskrit_name = excluded.sanskrit_name,
          category = excluded.category,
          what_it_fixes = excluded.what_it_fixes,
          ingredients = excluded.ingredients,
          specifications = excluded.specifications,
          dosage = excluded.dosage,
          contraindications = excluded.contraindications,
          remote_image_url = excluded.remote_image_url,
          local_image_path = excluded.local_image_path,
          updated_at = excluded.updated_at;
      `;

      const set = items.map((m) => ({
        statement: sql,
        values: [
          m.sku_id,
          m.medicine_name,
          m.sanskrit_name,
          m.category,
          m.what_it_fixes,
          m.ingredients,
          m.specifications,
          m.dosage,
          m.contraindications,
          m.remote_image_url,
          m.local_image_path,
          m.updated_at,
        ],
      }));

      await this.nativeDb.executeSet(set, true);
      return;
    }

    if (this.idb) {
      await new Promise<void>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_MEDICINES, 'readwrite');
        const store = tx.objectStore(STORE_MEDICINES);
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    }

    for (const item of items) {
      this.memoryMeds.set(item.sku_id, item);
    }
  }

  async deleteNotIn(validSkuIds: string[]): Promise<void> {
    await this.init();
    const validSet = new Set(validSkuIds);

    if (this.nativeDb) {
      if (validSkuIds.length === 0) {
        await this.nativeDb.run('DELETE FROM medicines;');
        return;
      }
      const existing = await this.getAll();
      const toDelete = existing
        .map((m) => m.sku_id)
        .filter((id) => !validSet.has(id));
      if (toDelete.length === 0) return;

      const placeholders = toDelete.map(() => '?').join(', ');
      await this.nativeDb.run(
        `DELETE FROM medicines WHERE sku_id IN (${placeholders});`,
        toDelete,
      );
      return;
    }

    if (this.idb) {
      const existing = await this.getAll();
      const toDelete = existing
        .map((m) => m.sku_id)
        .filter((id) => !validSet.has(id));
      if (toDelete.length === 0) return;

      await new Promise<void>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_MEDICINES, 'readwrite');
        const store = tx.objectStore(STORE_MEDICINES);
        for (const id of toDelete) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    }

    for (const key of this.memoryMeds.keys()) {
      if (!validSet.has(key)) {
        this.memoryMeds.delete(key);
      }
    }
  }

  async getMetadata(key: string): Promise<string | null> {
    await this.init();

    if (this.nativeDb) {
      const res = await this.nativeDb.query(
        'SELECT value FROM sync_metadata WHERE key = ? LIMIT 1;',
        [key],
      );
      const val = res.values?.[0]?.value;
      return val != null ? String(val) : null;
    }

    if (this.idb) {
      return new Promise<string | null>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_METADATA, 'readonly');
        const req = tx.objectStore(STORE_METADATA).get(key);
        req.onsuccess = () =>
          resolve(
            req.result
              ? String((req.result as { value: string }).value)
              : null,
          );
        req.onerror = () => reject(req.error);
      });
    }

    return this.memoryMeta.get(key) ?? null;
  }

  async setMetadata(key: string, value: string): Promise<void> {
    await this.init();

    if (this.nativeDb) {
      await this.nativeDb.run(
        `INSERT INTO sync_metadata (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
        [key, value],
      );
      return;
    }

    if (this.idb) {
      await new Promise<void>((resolve, reject) => {
        const tx = this.idb!.transaction(STORE_METADATA, 'readwrite');
        tx.objectStore(STORE_METADATA).put({ key, value });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    }

    this.memoryMeta.set(key, value);
  }

  async getLastSyncTimestamp(): Promise<string> {
    const val = await this.getMetadata(LAST_SYNC_KEY);
    return val ?? DEFAULT_SYNC_TS;
  }

  async setLastSyncTimestamp(timestamp: string): Promise<void> {
    await this.setMetadata(LAST_SYNC_KEY, timestamp);
  }
}

export const localDb = new LocalMedicineDatabase();
