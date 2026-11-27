import { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardList,
  FlaskConical,
  HardDrive,
  HeartPulse,
  Leaf,
  Pill,
} from 'lucide-react';
import { resolveMedicineImageSrc } from '../lib/imageCache';
import type { LocalMedicine } from '../types/medicine';

interface MedicineDetailProps {
  medicine: LocalMedicine;
  onBack: () => void;
}

interface DetailCardProps {
  icon: React.ReactNode;
  title: string;
  content: string | null;
  delayMs?: number;
}

function DetailCard({ icon, title, content, delayMs = 0 }: DetailCardProps) {
  if (!content) return null;
  return (
    <section
      style={{ animationDelay: `${delayMs}ms` }}
      className="animate-card-up rounded-[24px] border border-black/[0.07] bg-white/80 p-5 shadow-[0_8px_28px_-16px_rgba(20,23,21,0.14)] backdrop-blur-xl dark:border-white/[0.08] dark:bg-white/[0.04] dark:shadow-none"
    >
      <div className="flex items-center gap-2.5 text-xs font-semibold tracking-wider text-[#2A624B] uppercase dark:text-emerald-300">
        {icon}
        <h2>{title}</h2>
      </div>
      <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#252420] dark:text-[#E6EAE7]">
        {content}
      </p>
    </section>
  );
}

export function MedicineDetail({ medicine, onBack }: MedicineDetailProps) {
  const imgSrc = resolveMedicineImageSrc(medicine);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [medicine.sku_id]);

  return (
    <article className="animate-view-morph space-y-5 pb-16">
      {/* Clean Floating Back Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="group inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white/80 px-4 py-2 text-xs font-semibold text-[#141715] backdrop-blur-md transition duration-200 hover:bg-white active:scale-95 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F2EFE9] dark:hover:bg-white/[0.12]"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
          Back to Formulary
        </button>

        <span className="rounded-full border border-black/[0.06] bg-white/60 px-3 py-1 font-mono text-[11px] font-medium text-[#6B675E] backdrop-blur-md dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#9AA79E]">
          {medicine.sku_id}
        </span>
      </div>

      {/* Editorial Split Hero */}
      <div className="overflow-hidden rounded-[30px] border border-black/[0.07] bg-white/85 shadow-[0_20px_50px_-24px_rgba(20,23,21,0.2)] backdrop-blur-xl lg:grid lg:grid-cols-12 dark:border-white/[0.08] dark:bg-white/[0.04] dark:shadow-none">
        <div className="relative aspect-[16/10] w-full bg-[#EAE6DC] lg:col-span-5 lg:aspect-auto lg:min-h-[340px] dark:bg-[#111A15]">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={medicine.medicine_name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#173A2C] via-[#22503D] to-[#2F6A51] text-white/85">
              <Leaf className="h-12 w-12" />
              <span className="font-serif text-sm italic">
                {medicine.category}
              </span>
            </div>
          )}

          {medicine.local_image_path && (
            <span className="absolute right-3.5 bottom-3.5 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              <HardDrive className="h-3 w-3 text-emerald-300" />
              Saved Offline
            </span>
          )}
        </div>

        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
          <span className="inline-block w-fit rounded-full bg-[#1E4D3B]/10 px-3 py-1 text-xs font-semibold text-[#1E4D3B] dark:bg-emerald-400/15 dark:text-emerald-300">
            {medicine.category}
          </span>

          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-tight text-[#141715] sm:text-4xl dark:text-[#F2EFE9]">
            {medicine.medicine_name}
          </h1>

          {medicine.sanskrit_name && (
            <p className="mt-1 font-serif text-lg italic text-[#8D5B2B] dark:text-amber-300/85">
              {medicine.sanskrit_name}
            </p>
          )}

          <div className="mt-6 rounded-2xl border border-black/[0.05] bg-[#F8F6F1]/80 p-4 dark:border-white/[0.06] dark:bg-black/25">
            <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wider text-[#2A624B] uppercase dark:text-emerald-300">
              <HeartPulse className="h-4 w-4" />
              <span>Therapeutic Indications</span>
            </div>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-[#252420] sm:text-[15px] dark:text-[#E6EAE7]">
              {medicine.what_it_fixes}
            </p>
          </div>
        </div>
      </div>

      {/* Bento Specification Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <DetailCard
          icon={<Pill className="h-4 w-4" />}
          title="Dosage & Administration"
          content={medicine.dosage}
          delayMs={60}
        />

        <DetailCard
          icon={<FlaskConical className="h-4 w-4" />}
          title="Key Ingredients"
          content={medicine.ingredients}
          delayMs={120}
        />

        <DetailCard
          icon={<ClipboardList className="h-4 w-4" />}
          title="Specifications"
          content={medicine.specifications}
          delayMs={180}
        />
      </div>

      {/* Contraindications Safety Panel */}
      {medicine.contraindications && (
        <section
          aria-label="Contraindications and Precautions"
          style={{ animationDelay: '220ms' }}
          className="animate-card-up rounded-[24px] border border-red-500/20 bg-red-500/[0.07] p-5 backdrop-blur-md dark:border-red-400/20 dark:bg-red-500/[0.08]"
        >
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-red-700 uppercase dark:text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <h2>Contraindications &amp; Precautions</h2>
          </div>
          <p className="mt-2.5 whitespace-pre-line text-[15px] leading-relaxed text-red-950 dark:text-red-100">
            {medicine.contraindications}
          </p>
        </section>
      )}
    </article>
  );
}
