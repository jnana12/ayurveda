import { AlertCircle, CheckCircle2, RefreshCw, WifiOff } from 'lucide-react';
import type { SyncStatus } from '../types/medicine';

interface SyncStatusBannerProps {
  status: SyncStatus;
  totalMedicines: number;
  onSyncNow: () => void;
}

export function SyncStatusBanner({
  status,
  totalMedicines,
  onSyncNow,
}: SyncStatusBannerProps) {
  const { isOnline, isSyncing, outcome, syncedCount, errorMessage } = status;

  return (
    <div className="space-y-2">
      {/* Minimal Status Toast Only When Needed */}
      {outcome === 'synced' && syncedCount > 0 && !errorMessage && (
        <div className="animate-card-up flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-900 backdrop-blur-md dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Synced {syncedCount}{' '}
              {syncedCount === 1 ? 'formulation' : 'formulations'} for offline
              use.
            </span>
          </div>
          <span className="font-mono text-[10px] opacity-70">
            {totalMedicines} total
          </span>
        </div>
      )}

      {!isOnline && (
        <div className="animate-card-up flex items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 backdrop-blur-md dark:text-amber-200">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Offline Mode — browsing {totalMedicines} cached{' '}
              {totalMedicines === 1 ? 'remedy' : 'remedies'}.
            </span>
          </div>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold transition hover:bg-amber-500/30"
          >
            <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="animate-card-up flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-900 backdrop-blur-md dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
