export const PUBLIC_EXCEL_COLUMNS = [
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
] as const;

export const REQUIRED_EXCEL_COLUMNS = [
  'sku_id',
  'medicine_name',
  'category',
  'what_it_fixes',
] as const;

export type PublicExcelColumn = (typeof PUBLIC_EXCEL_COLUMNS)[number];

/** Public medicine row stored in Supabase PostgreSQL. */
export interface PublicMedicine {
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
  updated_at: string;
}

/** Local medicine row persisted on-device in SQLite (and IndexedDB web fallback). */
export interface LocalMedicine {
  sku_id: string;
  medicine_name: string;
  sanskrit_name: string | null;
  category: string;
  what_it_fixes: string;
  ingredients: string | null;
  specifications: string | null;
  dosage: string | null;
  contraindications: string | null;
  remote_image_url: string | null;
  local_image_path: string | null;
  updated_at: string;
}

/** Sanitized Excel row ready for preview and upload (never contains PRIVATE_* fields). */
export interface ParsedMedicineRow {
  sku_id: string;
  medicine_name: string;
  sanskrit_name: string | null;
  category: string;
  what_it_fixes: string;
  ingredients: string | null;
  specifications: string | null;
  dosage: string | null;
  contraindications: string | null;
  image_filename: string | null;
}

export type SyncOutcome =
  | 'synced'
  | 'up_to_date'
  | 'offline'
  | 'unconfigured'
  | 'error';

export interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  outcome: SyncOutcome | null;
  syncedCount: number;
  errorMessage: string | null;
}
