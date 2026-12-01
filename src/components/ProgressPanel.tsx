import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lightbulb,
  Thermometer,
  Trophy,
} from 'lucide-react';
import { ACHIEVEMENTS, DISCOVERIES, GUIDED_CHALLENGES } from '../data/chemistryData';
import { GameMode, GuidedChallenge, PlayerProgress, SimulationSnapshot } from '../types/chemistry';

interface ProgressPanelProps {
  mode: GameMode;
  progress: PlayerProgress;
  levelInfo: { level: number; progressPct: number };
  snapshot: SimulationSnapshot;
  temperature: number;
  activeChallenge: GuidedChallenge;
  onPrevChallenge: () => void;
  onNextChallenge: () => void;
  onOpenJournal: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export function ProgressPanel({
  mode,
  progress,
  levelInfo,
  snapshot,
  temperature,
  activeChallenge,
  onPrevChallenge,
  onNextChallenge,
  onOpenJournal,
  mobileOpen = false,
  onCloseMobile,
}: ProgressPanelProps) {
  const isChallengeDone = progress.completedChallenges.includes(activeChallenge.id);

  return (
    <aside
      className={`pointer-events-auto fixed inset-x-3 top-32 bottom-28 z-30 flex-col gap-3 overflow-y-auto lab-scroll md:inset-x-auto md:bottom-auto md:right-5 md:top-20 md:z-20 md:flex md:max-h-[calc(100dvh-188px)] md:w-72 lg:w-80 ${
        mobileOpen ? 'flex' : 'hidden'
      }`}
    >
      {onCloseMobile && (
        <button
          type="button"
          onClick={onCloseMobile}
          className="self-end rounded-xl border border-white/15 bg-slate-900/95 px-3 py-1 text-xs font-semibold text-slate-200 md:hidden cursor-pointer"
        >
          Close Panel
        </button>
      )}

      {/* 1. Progress Tracker Card */}
      <div className="rounded-2xl border border-white/20 bg-slate-950/92 p-3.5 ring-1 ring-inset ring-white/5 shadow-[0_18px_48px_rgba(2,6,23,0.78)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <span className="font-display text-sm font-bold text-white">
              Level {levelInfo.level}
            </span>
          </div>
          <span className="font-mono text-xs text-emerald-300 tabular-nums">
            {levelInfo.progressPct}%
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all duration-200"
            style={{ width: `${levelInfo.progressPct}%` }}
          />
        </div>
        <div className="mt-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between text-slate-300">
            <span>Book 8 Missions</span>
            <span className="font-mono font-semibold text-sky-300 tabular-nums">
              {progress.completedChallenges.length} / {GUIDED_CHALLENGES.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Discoveries</span>
            <span className="font-mono font-semibold text-amber-300 tabular-nums">
              {progress.unlockedDiscoveries.length} / {DISCOVERIES.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-300">
            <span>Achievements</span>
            <button
              type="button"
              onClick={onOpenJournal}
              className="flex items-center gap-1 font-mono font-semibold text-emerald-300 hover:underline tabular-nums cursor-pointer"
            >
              <Award className="h-3.5 w-3.5" />
              {progress.unlockedAchievements.length} / {ACHIEVEMENTS.length}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Guided Textbook Challenge Card */}
      {mode === 'guided' && (
        <div className="rounded-2xl border border-sky-400/35 bg-slate-950/92 p-3.5 ring-1 ring-inset ring-sky-300/10 shadow-[0_18px_48px_rgba(2,6,23,0.78)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-sky-300">
              Mission {activeChallenge.number} of {GUIDED_CHALLENGES.length} · {activeChallenge.topic}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrevChallenge}
                aria-label="Previous Mission"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onNextChallenge}
                aria-label="Next Mission"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-slate-200 hover:bg-white/20 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center gap-1.5">
            <h2 className="font-display text-sm font-bold text-white">
              {activeChallenge.title}
            </h2>
            {isChallengeDone && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-300">
            {activeChallenge.objective}
          </p>

          <div className="mt-2.5 rounded-xl bg-slate-800/85 p-2.5 text-[11px] text-amber-200">
            <div className="flex items-start gap-1.5">
              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{activeChallenge.hint}</span>
            </div>
          </div>
        </div>
      )}

      {/* 3. Real-Time Mixture & Reaction Readout */}
      <div className="rounded-2xl border border-white/20 bg-slate-950/92 p-3.5 ring-1 ring-inset ring-white/5 shadow-[0_18px_48px_rgba(2,6,23,0.78)]">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>{snapshot.classification}</span>
          <span>{snapshot.isChemicalChange ? 'Chemical Change' : 'Physical State'}</span>
        </div>

        <h3 className="mt-1 font-display text-sm font-bold text-white">{snapshot.title}</h3>

        {snapshot.equation && (
          <div className="mt-1.5 rounded-lg bg-slate-950/80 px-2.5 py-1.5 font-mono text-[11px] text-sky-300">
            {snapshot.equation}
          </div>
        )}

        <p className="mt-2 text-xs leading-relaxed text-slate-300">{snapshot.summary}</p>

        {/* Live Telemetry Readings */}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-200">
            {temperature > 60 ? (
              <Flame className="h-3.5 w-3.5 text-orange-400" />
            ) : (
              <Thermometer className="h-3.5 w-3.5 text-sky-400" />
            )}
            <span className="text-slate-400">Temp:</span>
            <span className="font-mono font-semibold tabular-nums">
              {Math.round(temperature)} °C
            </span>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-slate-200">
            <span className="text-slate-400">pH:</span>
            <span className="font-mono font-semibold tabular-nums">
              {snapshot.phLevel.toFixed(1)}
            </span>
          </div>
        </div>

        <div className="mt-2 text-[11px] leading-snug text-emerald-300/90">
          {snapshot.separationTip}
        </div>
      </div>
    </aside>
  );
}
