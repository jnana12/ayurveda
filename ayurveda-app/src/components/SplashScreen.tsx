import { useEffect, useState } from 'react';

interface SplashScreenProps {
  /** Set to true once initial data is ready. The splash stays at least `minDurationMs`. */
  dataReady: boolean;
  /** Minimum time (ms) to show the splash, even if data loads instantly. */
  minDurationMs?: number;
  /** Called when the exit animation finishes and the splash should be removed from DOM. */
  onFinished: () => void;
}

export function SplashScreen({
  dataReady,
  minDurationMs = 2200,
  onFinished,
}: SplashScreenProps) {
  const [exiting, setExiting] = useState(false);
  const [minElapsed, setMinElapsed] = useState(false);

  // Minimum display timer
  useEffect(() => {
    const timer = setTimeout(() => setMinElapsed(true), minDurationMs);
    return () => clearTimeout(timer);
  }, [minDurationMs]);

  // Begin exit when both data is ready AND minimum time has elapsed
  useEffect(() => {
    if (dataReady && minElapsed && !exiting) {
      setExiting(true);
    }
  }, [dataReady, minElapsed, exiting]);

  // Remove from DOM after exit animation
  useEffect(() => {
    if (!exiting) return;
    const timer = setTimeout(onFinished, 600); // matches CSS exit duration
    return () => clearTimeout(timer);
  }, [exiting, onFinished]);

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#F8F6F1] dark:bg-[#070B09] ${
        exiting ? 'splash-exit' : ''
      }`}
    >
      {/* Decorative radial glow */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="splash-glow absolute left-1/2 top-1/2 h-[600px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-radial from-emerald-500/15 via-transparent to-transparent dark:from-emerald-400/10" />
      </div>

      {/* Logo container */}
      <div className="splash-logo-in relative flex flex-col items-center gap-5">
        {/* Icon circle */}
        <div className="flex h-28 w-28 items-center justify-center rounded-[32px] bg-gradient-to-br from-[#1E4D3B] to-[#2D7A5E] shadow-xl shadow-emerald-900/20 dark:shadow-emerald-400/10">
          {/* Mortar & pestle SVG */}
          <svg
            viewBox="0 0 64 64"
            className="h-16 w-16 text-white"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* Pestle */}
            <line x1="38" y1="8" x2="26" y2="22" />
            <circle cx="39" cy="7" r="2.5" fill="currentColor" stroke="none" />
            {/* Mortar bowl */}
            <path d="M12 28 C12 28, 10 46, 20 52 C26 55, 38 55, 44 52 C54 46, 52 28, 52 28" />
            {/* Mortar rim */}
            <path d="M8 28 L56 28" strokeWidth="3" />
            {/* Leaves */}
            <path
              d="M24 18 C20 14, 14 16, 16 22 C18 26, 24 24, 24 18Z"
              fill="currentColor"
              stroke="none"
              opacity="0.5"
            />
            <path
              d="M34 16 C36 10, 44 10, 42 18 C40 24, 34 20, 34 16Z"
              fill="currentColor"
              stroke="none"
              opacity="0.4"
            />
          </svg>
        </div>

        {/* App name */}
        <div className="splash-text-in flex flex-col items-center gap-1">
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#141715] dark:text-[#F2EFE9]">
            Ayurveda Formulary
          </h1>
          <p className="text-sm font-medium tracking-widest text-[#2A624B]/70 uppercase dark:text-emerald-400/60">
            Classical Materia Medica
          </p>
        </div>

        {/* Loading dots */}
        <div className="splash-dots mt-4 flex items-center gap-2">
          <span className="splash-dot h-2 w-2 rounded-full bg-[#1E4D3B] dark:bg-emerald-400" style={{ animationDelay: '0ms' }} />
          <span className="splash-dot h-2 w-2 rounded-full bg-[#1E4D3B] dark:bg-emerald-400" style={{ animationDelay: '200ms' }} />
          <span className="splash-dot h-2 w-2 rounded-full bg-[#1E4D3B] dark:bg-emerald-400" style={{ animationDelay: '400ms' }} />
        </div>
      </div>
    </div>
  );
}
