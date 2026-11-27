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
      className="space-y-7 pb-14"
    >
      {pullDistance > 8 && (
        <div
          className="flex items-center justify-center text-xs font-medium text-[#1E4D3B] transition-all dark:text-emerald-300"
          style={{ height: `${pullDistance}px` }}
        >
          {pullDistance >= 52 ? 'Release to refresh…' : 'Pull down to sync…'}
        </div>
      )}

      {/* Editorial Hero with Masked Text Reveal */}
      <section className="pt-2 sm:pt-4">
        <div className="overflow-hidden">
          <p className="animate-text-reveal inline-flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-[#2A624B] uppercase dark:text-emerald-400">
            <span className="h-px w-6 bg-current opacity-60" />
            Classical Materia Medica
          </p>
        </div>

        <h1 className="mt-3 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-[#141715] sm:text-5xl lg:text-[3.5rem] dark:text-[#F2EFE9]">
          <span className="block overflow-hidden pb-0.5">
            <span
              className="animate-text-reveal block"
              style={{ animationDelay: '70ms' }}
            >
              Timeless Ayurvedic
            </span>
          </span>
          <span className="block overflow-hidden pr-2 pb-1.5">
            <span
              className="animate-text-reveal block italic text-[#1E4D3B] dark:text-emerald-300"
              style={{ animationDelay: '150ms' }}
            >
              botanical wisdom.
            </span>
          </span>
        </h1>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          {/* Sleek Glass Search Input */}
          <div className="relative w-full max-w-xl">
            <div className="flex items-center rounded-full border border-black/[0.08] bg-white/80 px-4 shadow-[0_12px_36px_-16px_rgba(20,23,21,0.18)] backdrop-blur-xl transition-all duration-300 focus-within:border-[#1E4D3B]/40 focus-within:bg-white focus-within:shadow-[0_16px_40px_-14px_rgba(30,77,59,0.25)] dark:border-white/[0.1] dark:bg-white/[0.05] dark:shadow-none dark:focus-within:border-emerald-400/40 dark:focus-within:bg-white/[0.08]">
              <Search className="h-4 w-4 shrink-0 text-[#727069] dark:text-[#8E9B92]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search herb, Sanskrit name, or condition…"
                aria-label="Search Ayurvedic medicines"
                className="min-w-0 flex-1 bg-transparent py-3.5 pr-2 pl-3 text-sm text-[#141715] outline-none placeholder:text-[#8C887E] sm:text-[15px] dark:text-[#F2EFE9] dark:placeholder:text-[#748278]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="rounded-full p-1.5 text-[#727069] transition hover:bg-black/5 hover:text-[#141715] dark:text-[#8E9B92] dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Quick-Explore Symptom Pills */}
          {!searchQuery && allMedicines.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {QUICK_SYMPTOMS.slice(0, 4).map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSearchChange(term)}
                  className="shrink-0 rounded-full border border-black/[0.07] bg-white/55 px-3 py-1.5 text-xs font-medium text-[#4A4943] backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:border-[#1E4D3B]/30 hover:bg-white hover:text-[#1E4D3B] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#A9B5AD] dark:hover:bg-white/[0.1] dark:hover:text-emerald-300"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Minimalist Category Tabs */}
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
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-all duration-300 active:scale-95 ${
                  active
                    ? 'bg-[#141715] text-[#F8F6F1] shadow-[0_8px_20px_-8px_rgba(20,23,21,0.45)] dark:bg-[#F2EFE9] dark:text-[#070B09]'
                    : 'border border-black/[0.07] bg-white/60 text-[#57544D] backdrop-blur-md hover:bg-white hover:text-[#141715] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#9AA79E] dark:hover:bg-white/[0.09] dark:hover:text-white'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`text-[10px] ${
                    active ? 'opacity-70' : 'opacity-50'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Photo-First Showcase Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-72 animate-pulse rounded-[26px] border border-black/[0.05] bg-white/50 dark:border-white/[0.06] dark:bg-white/[0.03]"
            />
          ))}
        </div>
      ) : medicines.length === 0 ? (
        <div className="animate-card-up rounded-[28px] border border-black/[0.07] bg-white/70 p-10 text-center backdrop-blur-xl sm:p-14 dark:border-white/[0.08] dark:bg-white/[0.03]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1E4D3B]/10 text-[#1E4D3B] dark:bg-emerald-400/15 dark:text-emerald-300">
            <Leaf className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-serif text-2xl font-semibold text-[#141715] dark:text-[#F2EFE9]">
            {allMedicines.length === 0
              ? 'Your formulary awaits'
              : 'No matching formulations'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#6B675E] dark:text-[#8E9B92]">
            {allMedicines.length === 0
              ? 'Sync once while online to store formulations and botanical photos permanently on your device.'
              : 'Try searching another herb, Sanskrit name, or therapeutic benefit.'}
          </p>

          {allMedicines.length === 0 &&
            !isSupabaseConfigured &&
            onLoadSampleData && (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1E4D3B] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#163A2C] dark:bg-emerald-400 dark:text-[#070B09]"
              >
                <Sparkles className="h-4 w-4" />
                Load Sample Formulations
              </button>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {medicines.map((med, index) => {
            const imgSrc = resolveMedicineImageSrc(med);
            const staggerMs = Math.min(index * 65, 390);

            return (
              <button
                key={med.sku_id}
                type="button"
                onClick={() => onSelectMedicine(med)}
                style={{ animationDelay: `${staggerMs}ms` }}
                className="animate-card-up group flex flex-col overflow-hidden rounded-[26px] border border-black/[0.07] bg-white/80 text-left shadow-[0_10px_32px_-16px_rgba(20,23,21,0.16)] backdrop-blur-xl transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-black/[0.14] hover:bg-white hover:shadow-[0_24px_48px_-18px_rgba(20,23,21,0.22)] active:scale-[0.985] dark:border-white/[0.08] dark:bg-white/[0.04] dark:shadow-none dark:hover:border-white/[0.18] dark:hover:bg-white/[0.07]"
              >
                {/* Photo Header */}
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#EAE6DC] dark:bg-[#111A15]">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={med.medicine_name}
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#173A2C] via-[#22503D] to-[#2F6A51] text-white/80">
                      <Leaf className="h-10 w-10 transition-transform duration-500 group-hover:scale-110 group-hover:rotate-6" />
                    </div>
                  )}

                  {/* Subtle Bottom Scrim for Legible Floating Badges */}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/5 to-transparent" />

                  <div className="absolute inset-x-3.5 bottom-3 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#141715] backdrop-blur-md dark:bg-black/65 dark:text-white">
                      {med.category}
                    </span>

                    {med.contraindications && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Caution
                      </span>
                    )}
                  </div>
                </div>

                {/* Editorial Card Body */}
                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-serif text-[1.35rem] font-semibold leading-snug text-[#141715] transition-colors group-hover:text-[#1E4D3B] dark:text-[#F2EFE9] dark:group-hover:text-emerald-300">
                        {med.medicine_name}
                      </h3>
                      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/[0.08] text-[#6B675E] transition-all duration-300 group-hover:border-[#1E4D3B] group-hover:bg-[#1E4D3B] group-hover:text-white dark:border-white/[0.12] dark:text-[#9AA79E] dark:group-hover:border-emerald-400 dark:group-hover:bg-emerald-400 dark:group-hover:text-[#070B09]">
                        <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </span>
                    </div>

                    {med.sanskrit_name && (
                      <p className="mt-0.5 truncate font-serif text-sm italic text-[#8D5B2B] dark:text-amber-300/85">
                        {med.sanskrit_name}
                      </p>
                    )}

                    <p className="mt-2.5 line-clamp-2 text-[13.5px] leading-relaxed text-[#57544D] dark:text-[#A4B0A8]">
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
