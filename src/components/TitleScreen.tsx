import { useEffect } from 'react';
import { BookOpen, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { GameMode } from '../types/chemistry';

interface TitleScreenProps {
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onStart: (mode: GameMode) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  completedCount: number;
  totalChallenges: number;
}

export function TitleScreen({
  selectedMode,
  onSelectMode,
  onStart,
  isMuted,
  onToggleMute,
  completedCount,
  totalChallenges,
}: TitleScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onStart(selectedMode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStart, selectedMode]);

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3.5 sm:p-10 lg:p-14">
      {/* Top utility corner: sound toggle */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isMuted ? (
            <>
              <VolumeX className="h-4 w-4 text-rose-400" />
              Muted
            </>
          ) : (
            <>
              <Volume2 className="h-4 w-4 text-emerald-400" />
              Audio On
            </>
          )}
        </button>
      </div>

      {/* Bottom-aligned on mobile portrait (showcases 3D scene above), left-aligned on desktop */}
      <div className="pointer-events-auto mt-auto w-full max-w-lg rounded-2xl border border-white/20 bg-slate-950/92 p-4 ring-1 ring-inset ring-white/5 shadow-[0_24px_64px_rgba(2,6,23,0.86)] sm:my-auto sm:p-8">
        {/* Bespoke inline SVG Title Lockup */}
        <div className="flex items-center gap-3.5 sm:gap-4">
          <svg
            viewBox="0 0 72 72"
            className="h-12 w-12 shrink-0 sm:h-16 sm:w-16"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="beakerGlassGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#0284C7" stopOpacity="0.15" />
              </linearGradient>
              <linearGradient id="liqLayerGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="45%" stopColor="#0EA5E9" />
                <stop offset="100%" stopColor="#B45309" />
              </linearGradient>
            </defs>
            <rect x="4" y="4" width="64" height="64" rx="16" fill="#0F172A" stroke="#334155" strokeWidth="1.5" />
            <path
              d="M23 16 L49 16 L46 21 L46 50 C46 53.5 43.5 56 40 56 L32 56 C28.5 56 26 53.5 26 50 L26 21 Z"
              fill="url(#beakerGlassGrad)"
              stroke="#BAE6FD"
              strokeWidth="2"
              strokeLinejoin="round"
            />
            <path
              d="M27.5 34 L44.5 34 L44.5 50 C44.5 52.5 42.5 54.5 40 54.5 L32 54.5 C29.5 54.5 27.5 52.5 27.5 50 Z"
              fill="url(#liqLayerGrad)"
            />
            <line x1="29" y1="30" x2="36" y2="30" stroke="#E0F2FE" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="29" y1="38" x2="34" y2="38" stroke="#E0F2FE" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="29" y1="46" x2="36" y2="46" stroke="#E0F2FE" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="38" cy="24" r="2.2" fill="#38BDF8" />
            <circle cx="33" cy="20" r="1.5" fill="#FBBF24" />
          </svg>

          <div>
            <div className="text-[11px] font-medium text-sky-300 sm:text-xs">
              Science Ahead Book 8 · Interactive Chemistry
            </div>
            <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-white sm:mt-1 sm:text-4xl [text-wrap:balance]">
              3D Mixture Lab
            </h1>
          </div>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-slate-300 sm:mt-4 sm:text-sm">
          Mix solutes, build density towers, trigger effervescent reactions, and master laboratory separation techniques inside a live 3D workbench.
        </p>

        {/* Mode Selection */}
        <div className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-slate-900 p-1.5 sm:mt-5">
          <button
            type="button"
            onClick={() => onSelectMode('guided')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:gap-2 sm:px-3 ${
              selectedMode === 'guided'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Guided ({completedCount}/{totalChallenges})
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('sandbox')}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:gap-2 sm:px-3 ${
              selectedMode === 'sandbox'
                ? 'bg-amber-400 text-slate-950'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Free Sandbox
          </button>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={() => onStart(selectedMode)}
          className="mt-3 flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-6 py-3 font-display text-sm font-bold text-slate-950 shadow-[0_8px_24px_rgba(52,211,153,0.32)] transition-transform duration-150 hover:from-emerald-300 hover:to-teal-200 active:scale-[0.99] whitespace-nowrap cursor-pointer sm:mt-4 sm:py-3.5"
        >
          <Play className="h-4 w-4 fill-current" />
          Start Lab
        </button>

        {/* Single flat control-hint line */}
        <p className="mt-2.5 text-center text-[11px] text-slate-400 sm:mt-4">
          <span className="sm:hidden">Tap Substances to Mix · Drag to Orbit · Pinch to Zoom</span>
          <span className="hidden sm:inline">
            Drag Reagents to Beaker · Drag to Orbit · Scroll to Zoom · H Hide HUD · Esc Pause
          </span>
        </p>
      </div>

      <div className="hidden sm:block" />
    </div>
  );
}
