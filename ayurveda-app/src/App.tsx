import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Network } from '@capacitor/network';
import { Leaf, Moon, RefreshCw, Sun } from 'lucide-react';
import { MedicineDetail } from './components/MedicineDetail';
import { MedicineList } from './components/MedicineList';
import { SplashScreen } from './components/SplashScreen';
import { SyncStatusBanner } from './components/SyncStatusBanner';
import { localDb } from './lib/localDb';
import { POLL_INTERVAL_MS } from './lib/googleSheets';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { runDeltaSync } from './lib/syncEngine';
import type { LocalMedicine, SyncStatus } from './types/medicine';

const AdminUploader = lazy(() =>
  import('./components/AdminUploader').then((m) => ({
    default: m.AdminUploader,
  })),
);

type RoutePath = '/' | '/admin';

function readRoute(): RoutePath {
  if (Capacitor.isNativePlatform()) return '/';
  return window.location.pathname.startsWith('/admin') ? '/admin' : '/';
}

const SAMPLE_DEMO_MEDICINES: LocalMedicine[] = [
  {
    sku_id: 'AYU-001',
    medicine_name: 'Ashwagandha Churna',
    sanskrit_name: 'Withania somnifera (Balya)',
    category: 'Rasayana',
    what_it_fixes:
      'Chronic stress, fatigue, poor sleep quality, low vitality, and adrenal exhaustion.',
    ingredients: 'Pure standardized Withania somnifera root powder (100%).',
    specifications: 'Fine 80-mesh root churna, 100g amber glass jar.',
    dosage:
      '1/2 to 1 tsp (3–5 g) twice daily with warm milk or lukewarm water after meals.',
    contraindications:
      'Avoid during pregnancy. Use with caution in hyperthyroidism or autoimmune conditions unless directed by a qualified vaidya.',
    remote_image_url: null,
    local_image_path: null,
    updated_at: '2026-01-15T08:00:00Z',
  },
  {
    sku_id: 'AYU-002',
    medicine_name: 'Triphala Churna',
    sanskrit_name: 'Triphala (Amalaki, Bibhitaki, Haritaki)',
    category: 'Digestive',
    what_it_fixes:
      'Sluggish digestion, occasional constipation, bloating, and gentle gut detoxification.',
    ingredients:
      'Equal parts Emblica officinalis, Terminalia bellirica, and Terminalia chebula.',
    specifications: '1:1:1 classical ratio dried fruit pericarp powder, 200g.',
    dosage: '1 tsp (3–5 g) steeped in warm water at bedtime.',
    contraindications:
      'Not recommended during acute diarrhea, dysentery, or pregnancy.',
    remote_image_url: null,
    local_image_path: null,
    updated_at: '2026-01-15T08:05:00Z',
  },
  {
    sku_id: 'AYU-003',
    medicine_name: 'Brahmi Vati',
    sanskrit_name: 'Bacopa monnieri (Medhya Rasayana)',
    category: 'Neurological',
    what_it_fixes:
      'Mental fatigue, poor concentration, nervous restlessness, and cognitive strain.',
    ingredients:
      'Bacopa monnieri, Shankhapushpi, Vacha, Jatamansi, and Swarna Makshika Bhasma.',
    specifications: '250mg compressed classical tablets, bottle of 60.',
    dosage: '1–2 tablets twice daily after meals with water or ghee.',
    contraindications:
      'Consult physician before combining with sedatives, anticonvulsants, or thyroid medication.',
    remote_image_url: null,
    local_image_path: null,
    updated_at: '2026-01-15T08:10:00Z',
  },
];

export function App() {
  const [route, setRoute] = useState<RoutePath>(readRoute);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  // All hooks must be declared before any conditional return
  const [allMedicines, setAllMedicines] = useState<LocalMedicine[]>([]);
  const [selectedMedicine, setSelectedMedicine] = useState<LocalMedicine | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [isLoadingLocal, setIsLoadingLocal] = useState(true);

  // Splash screen state
  const [showSplash, setShowSplash] = useState(true);
  const [dataReady, setDataReady] = useState(false);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isSyncing: false,
    lastSyncedAt: null,
    outcome: null,
    syncedCount: 0,
    errorMessage: null,
  });

  // Polling interval ref for Google Sheets auto-refresh
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onPopState = () => setRoute(readRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshFromLocalDb = useCallback(async () => {
    const all = await localDb.getAll();
    setAllMedicines(all);
  }, []);

  const triggerSync = useCallback(async () => {
    setSyncStatus((prev) => ({
      ...prev,
      isSyncing: true,
      errorMessage: null,
    }));

    const result = await runDeltaSync();

    setSyncStatus({
      isOnline: result.isOnline,
      isSyncing: false,
      lastSyncedAt: result.lastSyncedAt,
      outcome: result.outcome,
      syncedCount: result.syncedCount,
      errorMessage: result.errorMessage,
    });

    if (result.outcome === 'synced' && result.syncedCount > 0) {
      await refreshFromLocalDb();
    }
  }, [refreshFromLocalDb]);

  useEffect(() => {
    if (!selectedMedicine) return;
    const latest = allMedicines.find(
      (m) => m.sku_id === selectedMedicine.sku_id,
    );
    if (latest && latest.updated_at !== selectedMedicine.updated_at) {
      setSelectedMedicine(latest);
    }
  }, [allMedicines, selectedMedicine]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        await localDb.init();
        const [all, lastTs] = await Promise.all([
          localDb.getAll(),
          localDb.getLastSyncTimestamp(),
        ]);

        if (!active) return;
        setAllMedicines(all);
        setSyncStatus((prev) => ({
          ...prev,
          lastSyncedAt:
            lastTs === '1970-01-01T00:00:00Z' ? null : lastTs,
        }));
      } finally {
        if (active) setIsLoadingLocal(false);
      }

      if (active) {
        const result = await runDeltaSync();
        if (!active) return;

        setSyncStatus({
          isOnline: result.isOnline,
          isSyncing: false,
          lastSyncedAt: result.lastSyncedAt,
          outcome: result.outcome,
          syncedCount: result.syncedCount,
          errorMessage: result.errorMessage,
        });

        if (result.outcome === 'synced' && result.syncedCount > 0) {
          await refreshFromLocalDb();
        }

        // Mark data ready for splash screen dismissal
        setDataReady(true);
      }
    }

    void bootstrap();

    const listenerPromise = Network.addListener(
      'networkStatusChange',
      (status) => {
        setSyncStatus((prev) => ({ ...prev, isOnline: status.connected }));
        if (status.connected) {
          void triggerSync();
        }
      },
    ).catch(() => null);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void triggerSync();
      }
    };
    const handleOnline = () => {
      setSyncStatus((prev) => ({ ...prev, isOnline: true }));
      void triggerSync();
    };
    const handleOffline = () => {
      setSyncStatus((prev) => ({ ...prev, isOnline: false, outcome: 'offline' }));
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Supabase realtime channel (kept as secondary live-sync)
    const realtimeChannel = supabase
      ? supabase
          .channel('medicines-live-sync')
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'medicines' },
            () => {
              void triggerSync();
            },
          )
          .subscribe()
      : null;

    // Google Sheets polling — auto-refresh every POLL_INTERVAL_MS
    pollIntervalRef.current = setInterval(() => {
      void triggerSync();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (realtimeChannel && supabase) {
        void supabase.removeChannel(realtimeChannel);
      }
      void listenerPromise.then((handle) => handle?.remove());
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredMedicines = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    const activeCat =
      selectedCategory && selectedCategory !== 'All'
        ? selectedCategory.trim().toLowerCase()
        : null;

    if (!needle && !activeCat) return allMedicines;

    return allMedicines.filter((med) => {
      if (activeCat && med.category.toLowerCase() !== activeCat) {
        return false;
      }
      if (!needle) return true;
      return (
        med.medicine_name.toLowerCase().includes(needle) ||
        (med.sanskrit_name ?? '').toLowerCase().includes(needle) ||
        med.what_it_fixes.toLowerCase().includes(needle)
      );
    });
  }, [allMedicines, searchQuery, selectedCategory]);

  const categories = useMemo(() => {
    const unique = new Set(allMedicines.map((m) => m.category).filter(Boolean));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [allMedicines]);

  const handleLoadSampleData = async () => {
    await localDb.upsertMany(SAMPLE_DEMO_MEDICINES);
    await refreshFromLocalDb();
  };

  // ── Conditional render AFTER all hooks ──────────────────────────────────────

  // Splash screen overlay
  if (showSplash) {
    return (
      <SplashScreen
        dataReady={dataReady}
        onFinished={() => setShowSplash(false)}
      />
    );
  }

  if (!isSupabaseConfigured && !import.meta.env.VITE_GOOGLE_SHEET_ID) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F8F6F1] px-6 text-center dark:bg-[#070B09]">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 dark:bg-red-900/40">
          <span className="text-2xl">⚠️</span>
        </div>
        <h2 className="font-serif text-xl font-semibold text-[#141715] dark:text-[#F2EFE9]">
          No data source configured
        </h2>
        <p className="max-w-sm text-sm text-[#5A5750] dark:text-[#A9B5AD]">
          Add one of these to <code className="rounded bg-black/5 px-1 py-0.5 font-mono dark:bg-white/10">ayurveda-app/.env</code>:
        </p>
        <pre className="rounded-xl bg-black/5 px-5 py-3 text-left text-xs font-mono text-[#2A2A25] dark:bg-white/[0.06] dark:text-[#D4E0D8]">
          {'# Option 1: Google Sheet (recommended)\nVITE_GOOGLE_SHEET_ID=your-google-sheet-id\n\n# Option 2: Supabase\nVITE_SUPABASE_URL=https://your-project.supabase.co\nVITE_SUPABASE_ANON_KEY=your-anon-key'}
        </pre>
        <p className="text-xs text-[#8C887E]">Then restart the dev server with <code className="rounded bg-black/5 px-1 font-mono dark:bg-white/10">npm run dev</code>.</p>
      </div>
    );
  }

  let syncLabel = 'Offline';
  if (syncStatus.isSyncing) {
    syncLabel = 'Syncing…';
  } else if (syncStatus.isOnline) {
    syncLabel = `${allMedicines.length} Ready`;
  }

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-[#F8F6F1] text-[#141715] dark:bg-[#070B09] dark:text-[#F2EFE9]">
      {/* Minimal Navigation */}
      <header className="sticky top-0 z-30 border-b border-black/[0.07] bg-[#F8F6F1] dark:border-white/[0.07] dark:bg-[#070B09]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              if (route === '/admin') {
                window.history.pushState({}, '', '/');
                setRoute('/');
              }
              setSelectedMedicine(null);
            }}
            className="group flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1E4D3B] text-white shadow-sm transition-transform duration-300 group-hover:scale-105 dark:bg-emerald-400 dark:text-[#070B09]">
              <img
                src="/app-logo.svg"
                alt=""
                className="h-7 w-7 rounded-lg"
                onError={(e) => {
                  // Fallback to Leaf icon if SVG not found
                  e.currentTarget.style.display = 'none';
                  e.currentTarget.nextElementSibling?.classList.remove('hidden');
                }}
              />
              <Leaf className="hidden h-[18px] w-[18px]" />
            </div>
            <div className="min-w-0">
              <span className="block truncate font-serif text-xl font-semibold tracking-tight text-[#141715] dark:text-[#F2EFE9]">
                Ayurveda Formulary
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {/* Subtle Integrated Live/Offline Pill */}
            <button
              type="button"
              onClick={triggerSync}
              disabled={syncStatus.isSyncing || !syncStatus.isOnline}
              title="Tap to refresh catalog"
              className="inline-flex items-center gap-2 rounded-full border border-black/[0.07] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#3C3B36] transition hover:bg-gray-50 disabled:opacity-70 dark:border-white/[0.09] dark:bg-white/[0.06] dark:text-[#C5D1C8] dark:hover:bg-white/[0.1]"
            >
              {syncStatus.isOnline ? (
                <span className="relative flex h-2 w-2">
                  <span className="animate-pulse-beacon absolute inline-flex h-full w-full rounded-full bg-emerald-500" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
              ) : (
                <span className="h-2 w-2 rounded-full bg-amber-500" />
              )}
              <span>{syncLabel}</span>
              <RefreshCw
                className={`h-3 w-3 opacity-60 ${
                  syncStatus.isSyncing ? 'animate-spin' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle dark mode"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-black/[0.07] bg-white text-[#3C3B36] transition hover:bg-gray-50 active:scale-95 dark:border-white/[0.09] dark:bg-white/[0.06] dark:text-amber-300 dark:hover:bg-white/[0.1]"
            >
              {darkMode ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-6xl px-4 pt-5 sm:px-6 lg:px-8">
        {route === '/admin' ? (
          <Suspense
            fallback={
              <div className="rounded-3xl border border-black/[0.06] bg-white/70 p-8 text-center text-sm text-[#6B675E] dark:border-white/[0.08] dark:bg-white/[0.04]">
                Loading…
              </div>
            }
          >
            <AdminUploader />
          </Suspense>
        ) : selectedMedicine ? (
          <MedicineDetail
            medicine={selectedMedicine}
            onBack={() => setSelectedMedicine(null)}
          />
        ) : (
          <div className="space-y-4">
            <SyncStatusBanner
              status={syncStatus}
              totalMedicines={allMedicines.length}
              onSyncNow={triggerSync}
            />

            <MedicineList
              medicines={filteredMedicines}
              allMedicines={allMedicines}
              categories={categories}
              searchQuery={searchQuery}
              selectedCategory={selectedCategory}
              isLoading={isLoadingLocal}
              isSyncing={syncStatus.isSyncing}
              isSupabaseConfigured={isSupabaseConfigured}
              onSearchChange={setSearchQuery}
              onCategoryChange={setSelectedCategory}
              onSelectMedicine={setSelectedMedicine}
              onSyncNow={triggerSync}
              onLoadSampleData={handleLoadSampleData}
            />
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
