import { useEffect, useState } from 'react';
import {
  Archive,
  Award,
  BookOpen,
  CheckCircle2,
  Eye,
  FlaskConical,
  Lock,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ACHIEVEMENTS, DISCOVERIES, GUIDED_CHALLENGES, REAGENTS } from '../data/chemistryData';
import { buildMixtureDisplayName } from '../engine/chemistryEngine';
import { PlayerProgress, SavedMixture } from '../types/chemistry';

export type JournalTab = 'challenges' | 'discoveries' | 'achievements' | 'cabinet';

interface JournalModalProps {
  open: boolean;
  initialTab?: JournalTab;
  onClose: () => void;
  progress: PlayerProgress;
  onSelectChallenge: (idx: number) => void;
  onLoadMixture: (mixture: SavedMixture) => void;
  onDeleteMixture: (id: string) => void;
  onFocusCabinet3D: () => void;
}

export function JournalModal({
  open,
  initialTab = 'challenges',
  onClose,
  progress,
  onSelectChallenge,
  onLoadMixture,
  onDeleteMixture,
  onFocusCabinet3D,
}: JournalModalProps) {
  const [tab, setTab] = useState<JournalTab>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Science Ahead Book 8 · Lab Journal
            </h2>
            <p className="text-xs text-slate-400">
              Track unlocked chemical reactions, separation techniques, and achievements.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Lab Journal"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setTab('cabinet')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'cabinet'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Cabinet ({progress.savedMixtures.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('challenges')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'challenges'
                ? 'bg-sky-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Missions ({progress.completedChallenges.length}/{GUIDED_CHALLENGES.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('discoveries')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'discoveries'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Discoveries ({progress.unlockedDiscoveries.length}/{DISCOVERIES.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('achievements')}
            className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'achievements'
                ? 'bg-emerald-400 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Achievements ({progress.unlockedAchievements.length}/{ACHIEVEMENTS.length})
          </button>
        </div>

        {/* Body */}
        <div className="lab-scroll flex-1 overflow-y-auto p-6">
          {tab === 'challenges' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {GUIDED_CHALLENGES.map((ch, idx) => {
                const done = progress.completedChallenges.includes(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onSelectChallenge(idx);
                      onClose();
                    }}
                    className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                      done
                        ? 'border-emerald-400/40 bg-emerald-500/10 hover:bg-emerald-500/15'
                        : 'border-white/10 bg-slate-800/75 hover:border-sky-400/50 hover:bg-slate-800'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between text-xs">
                      <span className="font-mono text-sky-300">
                        Mission {ch.number} · {ch.topic}
                      </span>
                      {done ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <span className="font-mono text-amber-300 tabular-nums">
                          +{ch.xpReward} XP
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-bold text-white">
                      {ch.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-300">{ch.objective}</p>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'discoveries' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {DISCOVERIES.map((disc) => {
                const unlocked = progress.unlockedDiscoveries.includes(disc.id);
                return (
                  <div
                    key={disc.id}
                    className={`rounded-xl border p-4 ${
                      unlocked
                        ? 'border-white/15 bg-slate-800/80'
                        : 'border-white/5 bg-slate-800/35 opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {disc.category} · {disc.classification}
                      </span>
                      {unlocked ? (
                        <span className="font-mono text-emerald-300">Unlocked</span>
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-slate-500" />
                      )}
                    </div>
                    <h3 className="mt-1 font-display text-sm font-bold text-white">
                      {unlocked ? disc.title : 'Undiscovered Reaction'}
                    </h3>
                    {unlocked ? (
                      <>
                        <div className="mt-1.5 rounded-lg bg-slate-950/70 px-2 py-1 font-mono text-[11px] text-sky-300">
                          {disc.formulaOrEquation}
                        </div>
                        <p className="mt-2 text-xs text-slate-300">{disc.explanation}</p>
                        <p className="mt-1.5 text-[11px] text-amber-300">{disc.keyTakeaway}</p>
                      </>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-400">
                        Experiment in Guided Lab or Sandbox Mode to uncover this mixture or reaction.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'achievements' && (
            <div className="grid gap-3 sm:grid-cols-2">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = progress.unlockedAchievements.includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-start gap-3 rounded-xl border p-4 ${
                      unlocked
                        ? 'border-amber-400/40 bg-amber-500/10'
                        : 'border-white/10 bg-slate-800/50 opacity-70'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        unlocked ? 'bg-amber-400 text-slate-950' : 'bg-slate-700 text-slate-400'
                      }`}
                    >
                      <Award className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-bold text-white">
                          {ach.title}
                        </h3>
                        <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                          +{ach.xpReward} XP
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">{ach.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'cabinet' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-4 py-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-white">
                    Specimen Collection Cabinet
                  </h3>
                  <p className="text-xs text-slate-300">
                    Your newest 12 saved mixtures are displayed inside the 3D glass cabinet on the right side of the bench.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onFocusCabinet3D();
                    onClose();
                  }}
                  className="flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 whitespace-nowrap cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" />
                  View 3D Cabinet
                </button>
              </div>

              {progress.savedMixtures.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-slate-800/40 p-8 text-center">
                  <Archive className="mx-auto h-8 w-8 text-slate-500" />
                  <h4 className="mt-2 font-display text-sm font-bold text-white">
                    Your Display Cabinet is Empty
                  </h4>
                  <p className="mt-1 text-xs text-slate-400">
                    Mix reagents in the beaker and tap Save in the bottom tray to collect your specimen jar inside the 3D cabinet!
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {progress.savedMixtures.map((mix) => {
                    const ingredientNames = Object.entries(mix.items)
                      .filter(([, count]) => count > 0)
                      .map(([id, count]) => {
                        const r = REAGENTS.find((item) => item.id === id);
                        return r ? `${r.name} (${count}×)` : id;
                      })
                      .join(', ');

                    return (
                      <div
                        key={mix.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-lab-type', 'saved-mixture');
                          e.dataTransfer.setData('application/x-lab-id', mix.id);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        title="Drag to the 3D beaker or click Load to Beaker"
                        className="flex items-start gap-3 rounded-xl border border-white/15 bg-slate-800/80 p-3.5 cursor-grab active:cursor-grabbing hover:border-cyan-400/50 transition-colors"
                      >
                        {/* Layered mini bottle swatch */}
                        <div className="relative flex h-14 w-10 shrink-0 flex-col justify-end overflow-hidden rounded-lg border border-white/25 bg-slate-950/80 p-0.5">
                          {mix.hasOilLayer && (
                            <div className="h-2 w-full bg-amber-400/90" />
                          )}
                          <div
                            className="w-full flex-1"
                            style={{
                              backgroundColor: mix.liquidColor,
                              opacity: Math.max(0.45, mix.liquidOpacity),
                            }}
                          />
                          {(mix.hasHoneyLayer || mix.hasGlycerinLayer || mix.precipitateColor) && (
                            <div
                              className="h-2.5 w-full"
                              style={{
                                backgroundColor: mix.hasHoneyLayer
                                  ? '#b45309'
                                  : mix.hasGlycerinLayer
                                    ? '#94a3b8'
                                    : mix.precipitateColor ?? '#ffffff',
                              }}
                            />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="truncate font-display text-sm font-bold text-white">
                              {buildMixtureDisplayName(mix.items, mix.name)}
                            </h4>
                            <span className="font-mono text-[10px] text-sky-300 tabular-nums shrink-0">
                              pH {mix.phLevel.toFixed(1)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{mix.classification}</div>
                          <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                            {ingredientNames}
                          </p>
                          <div className="mt-2.5 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onLoadMixture(mix);
                                onClose();
                              }}
                              className="flex items-center gap-1 rounded-lg bg-sky-500/25 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/40 cursor-pointer"
                            >
                              <FlaskConical className="h-3 w-3" />
                              Load to Beaker
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMixture(mix.id)}
                              aria-label={`Remove ${mix.name}`}
                              className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
