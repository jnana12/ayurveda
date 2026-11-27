import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Leaf,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { resolveMedicineImageSrc } from '../lib/imageCache';
import type { LocalMedicine } from '../types/medicine';

interface MedicineListProps {
  medicines: LocalMedicine[];
  allMedicines: LocalMedicine[];
  categories: string[];
  searchQuery: string;
  selectedCategory: string;
  isLoading: boolean;
  isSyncing: boolean;
  isSupabaseConfigured: boolean;
  onSearchChange: (q: string) => void;
  onCategoryChange: (cat: string) => void;
  onSelectMedicine: (medicine: LocalMedicine) => void;
  onSyncNow: () => void;
  onLoadSampleData?: () => void;
}

const QUICK_SYMPTOMS = ['Stress', 'Digestion', 'Sleep', 'Immunity', 'Memory'];

function MedicineCardImage({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && failedSrc !== src);

  if (showImage && src) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailedSrc(src)}
        className="h-full w-full object-cover"
      />
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#173A2C] via-[#22503D] to-[#2F6A51] text-white/80">
      <Leaf className="h-10 w-10" />
    </div>
  );
}

export function MedicineList({
  medicines,
  allMedicines,
  categories,
  searchQuery,
  selectedCategory,
  isLoading,
  isSyncing,
  isSupabaseConfigured,
  onSearchChange,
  onCategoryChange,
  onSelectMedicine,
  onSyncNow,
  onLoadSampleData,
}: MedicineListProps) {
  const pullStartY = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 0) {
      pullStartY.current = e.touches[0].clientY;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pullStartY.current === null) return;
    const delta = e.touches[0].clientY - pullStartY.current;
    if (delta > 0 && window.scrollY <= 0) {
      setPullDistance(Math.min(delta * 0.45, 72));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 52 && !isSyncing) {
      onSyncNow();
    }
    pullStartY.current = null;
    setPullDistance(0);
  };

  const categoryCounts = new Map<string, number>();
  for (const med of allMedicines) {
    categoryCounts.set(
      med.category,
      (categoryCounts.get(med.category) ?? 0) + 1,
    );
  }

  const allCategories = ['All', ...categories];

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="space-y-6 pb-14"
    >
      {pullDistance > 8 && (
        <div
          className="flex items-center justify-center text-xs font-medium text-[#1E4D3B] dark:text-emerald-300"
          style={{ height: `${pullDistance}px` }}
        >
          {pullDistance >= 52 ? 'Release to refresh…' : 'Pull down to sync…'}
        </div>
      )}

      {/* Hero */}
      <section className="pt-2">
        <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-[#2A624B] uppercase dark:text-emerald-400">
          <span className="h-px w-6 bg-current opacity-60" />
          Classical Materia Medica
        </p>

        <h1 className="mt-2 font-serif text-3xl font-semibold leading-tight tracking-tight text-[#141715] sm:text-4xl dark:text-[#F2EFE9]">
          Timeless Ayurvedic{' '}
          <span className="italic text-[#1E4D3B] dark:text-emerald-300">botanical wisdom.</span>
        </h1>

        {/* Search */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full max-w-xl">
            <div className="flex items-center rounded-full border border-black/10 bg-white px-4 shadow-sm focus-within:border-[#1E4D3B]/40 focus-within:shadow-md dark:border-white/10 dark:bg-white/[0.07]">
              <Search className="h-4 w-4 shrink-0 text-[#727069] dark:text-[#8E9B92]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search herb, Sanskrit name, or condition…"
                aria-label="Search Ayurvedic medicines"
                className="min-w-0 flex-1 bg-transparent py-3 pr-2 pl-3 text-sm text-[#141715] outline-none placeholder:text-[#8C887E] dark:text-[#F2EFE9] dark:placeholder:text-[#748278]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="rounded-full p-1.5 text-[#727069] hover:text-[#141715] dark:text-[#8E9B92] dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Quick symptom pills */}
          {!searchQuery && allMedicines.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {QUICK_SYMPTOMS.slice(0, 4).map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSearchChange(term)}
                  className="shrink-0 rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-medium text-[#4A4943] hover:bg-[#1E4D3B] hover:text-white dark:border-white/10 dark:bg-white/[0.05] dark:text-[#A9B5AD] dark:hover:bg-emerald-500 dark:hover:text-white"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Category tabs */}
      {allCategories.length > 1 && (
        <div
          className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
          role="tablist"
          aria-label="Medicine categories"
        >
          {allCategories.map((cat) => {
            const active = selectedCategory === cat;
            const count =
              cat === 'All'
                ? allMedicines.length
                : categoryCounts.get(cat) ?? 0;

            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(cat)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors active:scale-95 ${
                  active
                    ? 'bg-[#1E4D3B] text-white dark:bg-emerald-400 dark:text-[#070B09]'
                    : 'border border-black/10 bg-white text-[#57544D] hover:bg-gray-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-[#9AA79E] dark:hover:bg-white/10'
                }`}
              >
                <span>{cat}</span>
                <span className="opacity-60 text-[10px]">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Cards grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-2xl bg-black/5 dark:bg-white/5"
            />
          ))}
        </div>
      ) : medicines.length === 0 ? (
        <div className="rounded-2xl border border-black/[0.07] bg-white p-10 text-center dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#1E4D3B]/10 text-[#1E4D3B] dark:bg-emerald-400/15 dark:text-emerald-300">
            <Leaf className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-serif text-xl font-semibold text-[#141715] dark:text-[#F2EFE9]">
            {allMedicines.length === 0
              ? 'Your formulary awaits'
              : 'No matching formulations'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#6B675E] dark:text-[#8E9B92]">
            {allMedicines.length === 0
              ? 'Sync once while online to store formulations permanently on your device.'
              : 'Try searching another herb, Sanskrit name, or therapeutic benefit.'}
          </p>

          {allMedicines.length === 0 &&
            !isSupabaseConfigured &&
            onLoadSampleData && (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1E4D3B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#163A2C] dark:bg-emerald-400 dark:text-[#070B09]"
              >
                <Sparkles className="h-4 w-4" />
                Load Sample Formulations
              </button>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {medicines.map((med) => {
            const imgSrc = resolveMedicineImageSrc(med);

            return (
              <button
                key={med.sku_id}
                type="button"
                onClick={() => onSelectMedicine(med)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.07] bg-white text-left shadow-sm hover:shadow-md active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#111A15]"
              >
                {/* Image */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EAE6DC] dark:bg-[#111A15]">
                  <MedicineCardImage src={imgSrc} alt={med.medicine_name} />

                  {/* Scrim */}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />

                  <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#141715] dark:bg-black/60 dark:text-white">
                      {med.category}
                    </span>

                    {med.contraindications && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Caution
                      </span>
                    )}
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-serif text-lg font-semibold leading-snug text-[#141715] dark:text-[#F2EFE9]">
                        {med.medicine_name}
                      </h3>
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-black/10 text-[#6B675E] dark:border-white/10 dark:text-[#9AA79E]">
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>

                    {med.sanskrit_name && (
                      <p className="mt-0.5 truncate font-serif text-sm italic text-[#8D5B2B] dark:text-amber-300/85">
                        {med.sanskrit_name}
                      </p>
                    )}

                    <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-[#57544D] dark:text-[#A4B0A8]">
                      {med.what_it_fixes}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
