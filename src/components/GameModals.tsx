import { Award, BookOpen, Home, Play, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { ACHIEVEMENTS, DISCOVERIES, GUIDED_CHALLENGES } from '../data/chemistryData';
import { GameMode, PlayerProgress } from '../types/chemistry';

interface PauseModalProps {
  open: boolean;
  mode: GameMode;
  onResume: () => void;
  onSwitchMode: (mode: GameMode) => void;
  onResetBeaker: () => void;
  onRestartAll: () => void;
  onReturnToTitle: () => void;
}

export function PauseModal({
  open,
  mode,
  onResume,
  onSwitchMode,
  onResetBeaker,
  onRestartAll,
  onReturnToTitle,
}: PauseModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
        <div className="text-xs font-medium text-sky-300">
          Science Ahead 8 · Lab Paused
        </div>
        <h2 className="mt-1 font-display text-xl font-bold text-white">
          Workbench Controls
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          Your experiments and discoveries are saved automatically. Choose an action below or press Esc to resume.
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-300 whitespace-nowrap cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            Resume Lab
          </button>

          <button
            type="button"
            onClick={() => {
              onSwitchMode(mode === 'guided' ? 'sandbox' : 'guided');
              onResume();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            {mode === 'guided' ? (
              <>
                <Sparkles className="h-4 w-4 text-amber-400" />
                Switch to Sandbox Mode
              </>
            ) : (
              <>
                <BookOpen className="h-4 w-4 text-sky-400" />
                Switch to Guided Missions
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onResetBeaker();
              onResume();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-4 w-4 text-sky-300" />
            Empty Beaker
          </button>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onReturnToTitle}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-slate-800/80 px-3 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
              Title Screen
            </button>
            <button
              type="button"
              onClick={onRestartAll}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Progress
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface VictoryModalProps {
  open: boolean;
  progress: PlayerProgress;
  onContinueExploring: () => void;
  onPlayAgain: () => void;
}

export function VictoryModal({
  open,
  progress,
  onContinueExploring,
  onPlayAgain,
}: VictoryModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-amber-400/35 bg-slate-900 p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xs font-medium text-amber-300">
              Science Ahead Book 8 · All Missions Complete
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Master Mixture Scientist
            </h2>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          You have completed every guided chemistry mission—from homogeneous solutions and density layers to filtration, magnetic extraction, crystallization, and pH indicators.
        </p>

        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-slate-800/80 p-3 text-center">
            <div className="text-[11px] text-slate-400">Missions</div>
            <div className="mt-1 font-mono text-lg font-bold text-sky-300 tabular-nums">
              {progress.completedChallenges.length}/{GUIDED_CHALLENGES.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-800/80 p-3 text-center">
            <div className="text-[11px] text-slate-400">Discoveries</div>
            <div className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
              {progress.unlockedDiscoveries.length}/{DISCOVERIES.length}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-800/80 p-3 text-center">
            <div className="text-[11px] text-slate-400">Achievements</div>
            <div className="mt-1 flex items-center justify-center gap-1 font-mono text-lg font-bold text-emerald-300 tabular-nums">
              <Award className="h-4 w-4" />
              {progress.unlockedAchievements.length}/{ACHIEVEMENTS.length}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onContinueExploring}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-3 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Continue in Sandbox
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-800 px-4 py-3 text-xs font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Play Again
          </button>
        </div>
      </div>
    </div>
  );
}
