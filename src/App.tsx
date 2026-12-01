/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Award, CheckCircle2, Sparkles, X } from 'lucide-react';
import { BottomTray } from './components/BottomTray';
import { PauseModal, VictoryModal } from './components/GameModals';
import { JournalModal, JournalTab } from './components/JournalModal';
import { ProgressPanel } from './components/ProgressPanel';
import { ReagentDrawer } from './components/ReagentDrawer';
import { TitleScreen } from './components/TitleScreen';
import { TopHud } from './components/TopHud';
import {
  ACHIEVEMENTS,
  DISCOVERIES,
  GUIDED_CHALLENGES,
  REAGENTS,
  getLevelFromXp,
} from './data/chemistryData';
import {
  buildMixtureDisplayName,
  createInitialBeakerState,
  createShowcaseBeakerState,
  evaluateBeakerSnapshot,
  stepBeakerSimulation,
} from './engine/chemistryEngine';
import { LabSceneManager } from './three/LabSceneManager';
import {
  BeakerState,
  GameMode,
  GameScreenState,
  PlayerProgress,
  ReagentDef,
  SavedMixture,
  ToolId,
} from './types/chemistry';
import { soundEngine } from './utils/soundEngine';

const STORAGE_KEY = 'science-ahead-8-mixture-lab-v1';

interface ToastBanner {
  id: string;
  kind: 'discovery' | 'mission' | 'achievement' | 'info';
  title: string;
  subtitle: string;
  xp?: number;
}

const DEFAULT_PROGRESS: PlayerProgress = {
  xp: 0,
  level: 1,
  completedChallenges: [],
  unlockedDiscoveries: [],
  unlockedAchievements: [],
  experimentsRun: 0,
  separationsPerformed: 0,
  savedMixtures: [],
};

function loadProgress(): PlayerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      completedChallenges: Array.isArray(parsed.completedChallenges)
        ? parsed.completedChallenges
        : [],
      unlockedDiscoveries: Array.isArray(parsed.unlockedDiscoveries)
        ? parsed.unlockedDiscoveries
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      savedMixtures: Array.isArray(parsed.savedMixtures) ? parsed.savedMixtures : [],
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<LabSceneManager | null>(null);

  const [gameScreen, setGameScreen] = useState<GameScreenState>('TITLE_MENU');
  const [mode, setMode] = useState<GameMode>('guided');
  const [challengeIdx, setChallengeIdx] = useState(0);
  const [beakerState, setBeakerState] = useState<BeakerState>(createShowcaseBeakerState);
  const [progress, setProgress] = useState<PlayerProgress>(loadProgress);
  const [isMuted, setIsMuted] = useState(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [journalTab, setJournalTab] = useState<JournalTab>('challenges');
  const [mobilePanel, setMobilePanel] = useState<'none' | 'reagents' | 'progress'>('none');
  const [cabinet3DOpen, setCabinet3DOpen] = useState(false);
  const [hoveredCabinetMixture, setHoveredCabinetMixture] = useState<SavedMixture | null>(null);
  const [isDragOverCanvas, setIsDragOverCanvas] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  const victoryShownRef = useRef(
    loadProgress().completedChallenges.length >= GUIDED_CHALLENGES.length
  );
  const loadSavedMixtureRef = useRef<(mixture: SavedMixture) => void>(() => {});

  const snapshot = useMemo(() => evaluateBeakerSnapshot(beakerState), [beakerState]);
  const levelInfo = useMemo(() => getLevelFromXp(progress.xp), [progress.xp]);
  const activeChallenge = GUIDED_CHALLENGES[challengeIdx] ?? GUIDED_CHALLENGES[0];

  const showToast = useCallback((banner: Omit<ToastBanner, 'id'>) => {
    setToast({ ...banner, id: `${Date.now()}-${Math.random()}` });
  }, []);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Persist progress
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // ignore storage quota errors
    }
  }, [progress]);

  // Mount Three.js 3D Lab Scene once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const manager = new LabSceneManager(mount, {
      onLoadMixtureFromCabinet: (mixture) => {
        loadSavedMixtureRef.current(mixture);
      },
      onCabinetOpenChange: (open) => {
        setCabinet3DOpen(open);
        if (!open) setHoveredCabinetMixture(null);
      },
      onHoverCabinetMixture: (mixture) => {
        setHoveredCabinetMixture(mixture);
      },
    });
    sceneRef.current = manager;
    return () => {
      manager.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync simulation snapshot to 3D scene
  useEffect(() => {
    sceneRef.current?.syncSimulation(beakerState, snapshot);
    if (gameScreen === 'PLAYING' && snapshot.bubbleRate > 0.55) {
      soundEngine.playFizzBurst();
    }
  }, [beakerState, snapshot, gameScreen]);

  // Sync saved mixtures to 3D Glass Collection Cabinet ("Lemari Koleksi")
  useEffect(() => {
    sceneRef.current?.syncCabinet(progress.savedMixtures);
  }, [progress.savedMixtures]);

  // Sync Title Mode auto-orbit
  useEffect(() => {
    sceneRef.current?.setTitleMode(gameScreen === 'TITLE_MENU');
  }, [gameScreen]);

  // Real-time chemistry kinetics loop (20 Hz)
  useEffect(() => {
    if (gameScreen !== 'PLAYING') return;
    const interval = window.setInterval(() => {
      setBeakerState((prev) => stepBeakerSimulation(prev, 0.05));
    }, 50);
    return () => window.clearInterval(interval);
  }, [gameScreen]);

  // Keyboard shortcuts: 'H' to toggle HUD, 'Escape' to pause/resume or close modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'Escape') {
        if (journalOpen) {
          setJournalOpen(false);
          return;
        }
        if (gameScreen === 'PLAYING') {
          setGameScreen('PAUSED');
        } else if (gameScreen === 'PAUSED') {
          setGameScreen('PLAYING');
        }
        return;
      }

      if (gameScreen === 'PLAYING' && !journalOpen && (e.key === 'h' || e.key === 'H')) {
        setHudCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameScreen, journalOpen]);

  const unlockDiscoveryAndCheckProgress = useCallback(
    (discoveryId: string | null, isSeparationAction = false) => {
      if (gameScreen !== 'PLAYING') return;

      setProgress((prev) => {
        let xpGain = 0;
        let nextDiscoveries = prev.unlockedDiscoveries;
        let nextChallenges = prev.completedChallenges;
        const nextAchievements = [...prev.unlockedAchievements];
        const nextSeparations = prev.separationsPerformed + (isSeparationAction ? 1 : 0);

        if (discoveryId && !nextDiscoveries.includes(discoveryId)) {
          const entry = DISCOVERIES.find((d) => d.id === discoveryId);
          if (entry) {
            nextDiscoveries = [...nextDiscoveries, discoveryId];
            xpGain += entry.xpReward;
            soundEngine.playDiscoveryChime();
            showToast({
              kind: 'discovery',
              title: `Discovered: ${entry.title}`,
              subtitle: entry.keyTakeaway,
              xp: entry.xpReward,
            });
          }
        }

        if (discoveryId) {
          for (const ch of GUIDED_CHALLENGES) {
            if (ch.targetDiscoveryId === discoveryId && !nextChallenges.includes(ch.id)) {
              nextChallenges = [...nextChallenges, ch.id];
              xpGain += ch.xpReward;
              if (ch.id === activeChallenge.id) {
                soundEngine.playDiscoveryChime();
                showToast({
                  kind: 'mission',
                  title: `Mission ${ch.number} Complete: ${ch.title}`,
                  subtitle: 'Great work! Advance to the next Book 8 mission anytime.',
                  xp: ch.xpReward,
                });
              }
            }
          }
        }

        const grantAch = (id: string) => {
          if (!nextAchievements.includes(id)) {
            const def = ACHIEVEMENTS.find((a) => a.id === id);
            if (def) {
              nextAchievements.push(id);
              xpGain += def.xpReward;
              showToast({
                kind: 'achievement',
                title: `Achievement Unlocked: ${def.title}`,
                subtitle: def.description,
                xp: def.xpReward,
              });
            }
          }
        };

        if (prev.experimentsRun >= 1) grantAch('ach_first_mix');
        const solutionCount = [
          'disc_salt_solution',
          'disc_sugar_solution',
          'disc_copper_solution',
        ].filter((id) => nextDiscoveries.includes(id)).length;
        if (solutionCount >= 3) grantAch('ach_three_solutions');
        if (nextSeparations >= 3) grantAch('ach_separator');
        if (
          nextDiscoveries.includes('disc_baking_soda_vinegar') ||
          nextDiscoveries.includes('disc_effervescent_fizz')
        ) {
          grantAch('ach_gas_producer');
        }
        if (
          nextDiscoveries.includes('disc_evaporation_crystals') ||
          nextDiscoveries.includes('disc_copper_crystals')
        ) {
          grantAch('ach_crystal_grower');
        }
        if (
          nextDiscoveries.includes('disc_ph_indicator') &&
          nextDiscoveries.includes('disc_starch_iodine')
        ) {
          grantAch('ach_color_detective');
        }
        if (nextChallenges.length >= 5) grantAch('ach_half_book');
        if (nextChallenges.length >= 10) grantAch('ach_master_scientist');

        const nextXp = prev.xp + xpGain;
        const nextLevel = getLevelFromXp(nextXp).level;

        if (
          nextChallenges.length >= GUIDED_CHALLENGES.length &&
          !victoryShownRef.current
        ) {
          victoryShownRef.current = true;
          window.setTimeout(() => {
            setGameScreen('VICTORY');
          }, 900);
        }

        return {
          ...prev,
          xp: nextXp,
          level: nextLevel,
          completedChallenges: nextChallenges,
          unlockedDiscoveries: nextDiscoveries,
          unlockedAchievements: nextAchievements,
          separationsPerformed: nextSeparations,
        };
      });
    },
    [activeChallenge.id, gameScreen, showToast]
  );

  // Trigger discovery checks whenever snapshot.discoveryId updates during active play
  useEffect(() => {
    if (gameScreen === 'PLAYING' && snapshot.discoveryId) {
      unlockDiscoveryAndCheckProgress(snapshot.discoveryId, false);
    }
  }, [gameScreen, snapshot.discoveryId, unlockDiscoveryAndCheckProgress]);

  const handleStartGame = useCallback((selectedMode: GameMode) => {
    soundEngine.playUiClick();
    setMode(selectedMode);
    setBeakerState(createInitialBeakerState());
    setHudCollapsed(false);
    setMobilePanel('none');
    setGameScreen('PLAYING');
  }, []);

  const handleAddReagent = useCallback((reagent: ReagentDef) => {
    soundEngine.playDrop(reagent.category !== 'solid');
    sceneRef.current?.triggerPourEffect(reagent.colorHex);

    setBeakerState((prev) => {
      const currentCount = prev.items[reagent.id] ?? 0;
      const nextItems = {
        ...prev.items,
        [reagent.id]: Math.min(5, currentCount + 1),
      };
      const isAqueousAdd = ['water', 'vinegar', 'lemon', 'limewater', 'ethanol'].includes(
        reagent.id
      );
      const nextEvap = isAqueousAdd ? Math.max(0, prev.evaporation - 0.5) : prev.evaporation;

      return {
        ...prev,
        items: nextItems,
        evaporation: nextEvap,
        lastActionLabel: `Added ${reagent.name}`,
        lastActionTime: Date.now(),
      };
    });

    setProgress((prev) => ({ ...prev, experimentsRun: prev.experimentsRun + 1 }));
  }, []);

  const handleRemoveItem = useCallback((id: string) => {
    setBeakerState((prev) => {
      const nextItems = { ...prev.items };
      delete nextItems[id];
      const nextDissolve = { ...prev.dissolveProgress };
      delete nextDissolve[id];
      return {
        ...prev,
        items: nextItems,
        dissolveProgress: nextDissolve,
      };
    });
  }, []);

  const handleResetBeaker = useCallback(() => {
    soundEngine.playUiClick();
    setBeakerState(createInitialBeakerState());
  }, []);

  const handleSaveToCabinet = useCallback(() => {
    const activeEntries = Object.entries(beakerState.items).filter(([, count]) => count > 0);
    if (activeEntries.length === 0) return;

    soundEngine.playDiscoveryChime();
    const displayName = buildMixtureDisplayName(beakerState.items, snapshot.title);
    const entry: SavedMixture = {
      id: `mix-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: displayName,
      classification: snapshot.classification,
      items: { ...beakerState.items },
      liquidColor: snapshot.liquidColor,
      liquidOpacity: snapshot.liquidOpacity,
      hasOilLayer: snapshot.hasOilLayer,
      hasHoneyLayer: snapshot.hasHoneyLayer,
      hasGlycerinLayer: snapshot.hasGlycerinLayer,
      precipitateColor: snapshot.precipitateColor,
      crystalColor: snapshot.crystalColor,
      phLevel: snapshot.phLevel,
      temperature: beakerState.temperature,
      savedAt: Date.now(),
    };

    setProgress((prev) => ({
      ...prev,
      savedMixtures: [entry, ...prev.savedMixtures].slice(0, 24),
    }));

    showToast({
      kind: 'discovery',
      title: `Saved to Cabinet: ${displayName}`,
      subtitle: 'Labeled and displayed inside your 3D glass specimen cabinet.',
    });
  }, [beakerState.items, beakerState.temperature, snapshot, showToast]);

  const handleLoadSavedMixture = useCallback(
    (mixture: SavedMixture) => {
      soundEngine.playDrop(true);
      sceneRef.current?.triggerPourEffect(mixture.liquidColor);
      setBeakerState({
        ...createInitialBeakerState(),
        items: { ...mixture.items },
        temperature: mixture.temperature,
        lastActionLabel: `Loaded ${mixture.name} from Cabinet`,
        lastActionTime: Date.now(),
      });
      showToast({
        kind: 'info',
        title: `Loaded ${mixture.name}`,
        subtitle: 'Poured back into your main lab beaker for further experiments.',
      });
    },
    [showToast]
  );

  useEffect(() => {
    loadSavedMixtureRef.current = handleLoadSavedMixture;
  }, [handleLoadSavedMixture]);

  const handleDeleteSavedMixture = useCallback((id: string) => {
    soundEngine.playUiClick();
    setProgress((prev) => ({
      ...prev,
      savedMixtures: prev.savedMixtures.filter((m) => m.id !== id),
    }));
  }, []);

  const handleRestartAllProgress = useCallback(() => {
    soundEngine.playUiClick();
    victoryShownRef.current = false;
    setProgress(DEFAULT_PROGRESS);
    setChallengeIdx(0);
    setMode('guided');
    setBeakerState(createInitialBeakerState());
    setGameScreen('PLAYING');
  }, []);

  const handleUseTool = useCallback(
    (toolId: ToolId) => {
      if (toolId === 'stirrer') {
        soundEngine.playStir();
        setBeakerState((prev) => ({
          ...prev,
          isStirring: !prev.isStirring,
        }));
        return;
      }

      if (toolId === 'burner') {
        soundEngine.playUiClick();
        setBeakerState((prev) => ({
          ...prev,
          isHeating: !prev.isHeating,
        }));
        return;
      }

      if (toolId === 'magnet') {
        const hasIron = (beakerState.items.iron ?? 0) > 0;
        if (!hasIron) {
          showToast({
            kind: 'info',
            title: 'No Magnetic Solids Found',
            subtitle: 'Add Iron Filings (Fe) to see the Bar Magnet pull them out!',
          });
          return;
        }
        const hadOtherMatter = Object.keys(beakerState.items).some(
          (k) => k !== 'iron' && (beakerState.items[k] ?? 0) > 0
        );
        soundEngine.playMagnetSnap();
        sceneRef.current?.triggerToolAnimation('magnet');
        window.setTimeout(() => {
          setBeakerState((prev) => {
            const nextItems = { ...prev.items };
            delete nextItems.iron;
            return { ...prev, items: nextItems, lastActionLabel: 'Separated Iron with Magnet' };
          });
          if (hadOtherMatter) {
            unlockDiscoveryAndCheckProgress('disc_magnetic_separation', true);
          }
        }, 700);
        return;
      }

      if (toolId === 'filter') {
        const hasInsoluble =
          (beakerState.items.sand ?? 0) > 0 ||
          (beakerState.items.iron ?? 0) > 0 ||
          (beakerState.items.cornstarch ?? 0) > 0 ||
          snapshot.precipitateAmount > 0.1;
        const hasLiquid = snapshot.liquidLevel > 0.05;
        if (!hasLiquid) {
          showToast({
            kind: 'info',
            title: 'Liquid Needed for Filtration',
            subtitle: 'Add water to form a suspension before pouring through filter paper.',
          });
          return;
        }
        if (!hasInsoluble) {
          showToast({
            kind: 'info',
            title: 'Nothing Trapped on Filter Paper',
            subtitle:
              'Dissolved solutes (like salt or sugar) pass right through filter paper! Try Sand.',
          });
          return;
        }
        const hadSand = (beakerState.items.sand ?? 0) > 0;
        soundEngine.playFilterDrip();
        sceneRef.current?.triggerToolAnimation(
          'filter',
          hadSand ? '#D4A373' : snapshot.precipitateColor ?? '#F8FAFC',
          snapshot.liquidColor
        );
        setBeakerState((prev) => {
          const nextItems = { ...prev.items };
          delete nextItems.sand;
          delete nextItems.iron;
          delete nextItems.cornstarch;
          return {
            ...prev,
            items: nextItems,
            lastActionLabel: 'Filtered out insoluble residue',
          };
        });
        unlockDiscoveryAndCheckProgress(hadSand ? 'disc_filtration_sand' : null, true);
        return;
      }

      if (toolId === 'separator') {
        const hasLayeredMix =
          (snapshot.hasOilLayer && snapshot.liquidLevel >= 0.05) ||
          snapshot.hasHoneyLayer ||
          snapshot.hasGlycerinLayer;
        if (!hasLayeredMix) {
          showToast({
            kind: 'info',
            title: 'Requires Immiscible Layers',
            subtitle:
              'Combine Cooking Oil, Water, Glycerin, or Honey first to decant the lower layer.',
          });
          return;
        }
        soundEngine.playFilterDrip();
        sceneRef.current?.triggerToolAnimation('separator');
        setBeakerState((prev) => {
          const nextItems = { ...prev.items };
          if (prev.items.honey) {
            delete nextItems.honey;
          } else if (prev.items.glycerin) {
            delete nextItems.glycerin;
          } else {
            delete nextItems.water;
            delete nextItems.vinegar;
            delete nextItems.lemon;
            delete nextItems.limewater;
          }
          return {
            ...prev,
            items: nextItems,
            lastActionLabel: 'Decanted denser bottom layer',
          };
        });
        unlockDiscoveryAndCheckProgress('disc_decant_oil_water', true);
      }
    },
    [beakerState.items, snapshot, showToast, unlockDiscoveryAndCheckProgress]
  );

  const handleToggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundEngine.setMuted(next);
  };

  // Drag-and-drop onto 3D canvas
  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (gameScreen !== 'PLAYING') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOverCanvas) {
      setIsDragOverCanvas(true);
      sceneRef.current?.setDraggingOver(true);
    }
  };

  const handleCanvasDragLeave = () => {
    setIsDragOverCanvas(false);
    sceneRef.current?.setDraggingOver(false);
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (gameScreen !== 'PLAYING') return;
    e.preventDefault();
    setIsDragOverCanvas(false);
    sceneRef.current?.setDraggingOver(false);

    const itemType = e.dataTransfer.getData('application/x-lab-type');
    const itemId = e.dataTransfer.getData('application/x-lab-id');

    if (itemType === 'reagent') {
      const found = REAGENTS.find((r) => r.id === itemId);
      if (found) handleAddReagent(found);
    } else if (itemType === 'tool') {
      handleUseTool(itemId as ToolId);
    } else if (itemType === 'saved-mixture') {
      const found = progress.savedMixtures.find((m) => m.id === itemId);
      if (found) {
        handleLoadSavedMixture(found);
        setJournalOpen(false);
      }
    }
  };

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-slate-950">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <div
        ref={canvasMountRef}
        onDragOver={handleCanvasDragOver}
        onDragLeave={handleCanvasDragLeave}
        onDrop={handleCanvasDrop}
        className="absolute inset-0 h-full w-full"
      />

      {/* Title Screen Overlay */}
      {gameScreen === 'TITLE_MENU' && (
        <TitleScreen
          selectedMode={mode}
          onSelectMode={setMode}
          onStart={handleStartGame}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
          completedCount={progress.completedChallenges.length}
          totalChallenges={GUIDED_CHALLENGES.length}
        />
      )}

      {/* Active Play HUD */}
      {gameScreen !== 'TITLE_MENU' && (
        <>
          {/* Discovery / Mission Toast */}
          {toast && (
            <div className="pointer-events-none fixed left-1/2 top-20 z-40 w-[92vw] max-w-md -translate-x-1/2">
              <div className="flex items-start gap-3 rounded-2xl border border-amber-400/40 bg-slate-900/95 px-4 py-3 shadow-2xl">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
                  {toast.kind === 'achievement' ? (
                    <Award className="h-4 w-4" />
                  ) : toast.kind === 'mission' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-xs font-bold text-white">{toast.title}</h4>
                    {toast.xp && (
                      <span className="font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
                        +{toast.xp} XP
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-300">
                    {toast.subtitle}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Unified Top HUD + Mobile Drawer Toggles */}
          {!hudCollapsed && (
            <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2 px-3 pt-2.5 md:px-5 md:pt-3.5">
              <TopHud
                mode={mode}
                onModeChange={setMode}
                level={levelInfo.level}
                progressPct={levelInfo.progressPct}
                xp={progress.xp}
                cabinetCount={progress.savedMixtures.length}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
                onOpenJournal={() => {
                  setJournalTab('challenges');
                  setJournalOpen(true);
                }}
                onOpenCabinet={() => {
                  setJournalTab('cabinet');
                  setJournalOpen(true);
                }}
                onResetBeaker={handleResetBeaker}
                onResetCamera={() => sceneRef.current?.resetCamera()}
                onPause={() => setGameScreen('PAUSED')}
              />
              <div className="pointer-events-auto flex items-center justify-between gap-2 md:hidden">
                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === 'reagents' ? 'none' : 'reagents'))
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-lg cursor-pointer ${
                    mobilePanel === 'reagents'
                      ? 'border-sky-400 bg-sky-500 text-slate-950'
                      : 'border-white/15 bg-slate-900/94 text-sky-300'
                  }`}
                >
                  {mobilePanel === 'reagents' ? 'Hide Substances' : 'Substances & Water'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMobilePanel((p) => (p === 'progress' ? 'none' : 'progress'))
                  }
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold shadow-lg cursor-pointer ${
                    mobilePanel === 'progress'
                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                      : 'border-white/15 bg-slate-900/94 text-amber-300'
                  }`}
                >
                  {mobilePanel === 'progress' ? 'Hide Missions' : 'Missions & Readout'}
                </button>
              </div>
            </div>
          )}

          {/* Left Reagent & Tool Drawer */}
          {!hudCollapsed && (
            <ReagentDrawer
              mode={mode}
              suggestedItems={activeChallenge.suggestedItems}
              suggestedTools={activeChallenge.suggestedTools}
              onAddReagent={(reagent) => {
                handleAddReagent(reagent);
                setMobilePanel('none');
              }}
              onUseTool={(toolId) => {
                handleUseTool(toolId);
                setMobilePanel('none');
              }}
              isHeating={beakerState.isHeating}
              isStirring={beakerState.isStirring}
              mobileOpen={mobilePanel === 'reagents'}
              onCloseMobile={() => setMobilePanel('none')}
            />
          )}

          {/* Right Progress Tracker & Live Mixture Inspector */}
          {!hudCollapsed && (
            <ProgressPanel
              mode={mode}
              progress={progress}
              levelInfo={levelInfo}
              snapshot={snapshot}
              temperature={beakerState.temperature}
              activeChallenge={activeChallenge}
              onPrevChallenge={() =>
                setChallengeIdx(
                  (i) => (i - 1 + GUIDED_CHALLENGES.length) % GUIDED_CHALLENGES.length
                )
              }
              onNextChallenge={() =>
                setChallengeIdx((i) => (i + 1) % GUIDED_CHALLENGES.length)
              }
              onOpenJournal={() => {
                setJournalTab('achievements');
                setJournalOpen(true);
              }}
              mobileOpen={mobilePanel === 'progress'}
              onCloseMobile={() => setMobilePanel('none')}
            />
          )}

          {/* Floating 3D Cabinet Inspection Bar */}
          {gameScreen === 'PLAYING' && cabinet3DOpen && !journalOpen && (
            <div className="pointer-events-none fixed inset-x-0 bottom-36 z-20 flex flex-col items-center gap-1.5 px-3 sm:bottom-28">
              {hoveredCabinetMixture && (
                <div className="flex items-center gap-2 rounded-xl border border-sky-400/50 bg-slate-950/95 px-3 py-1.5 text-xs shadow-lg">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                    style={{ backgroundColor: hoveredCabinetMixture.liquidColor }}
                  />
                  <span className="font-display font-bold text-white">
                    {hoveredCabinetMixture.name}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    · {hoveredCabinetMixture.classification}
                  </span>
                </div>
              )}
              <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-cyan-400/40 bg-slate-950/94 px-3.5 py-2 ring-1 ring-inset ring-cyan-300/10 shadow-[0_14px_38px_rgba(2,6,23,0.85)]">
                <Archive className="h-4 w-4 shrink-0 text-cyan-300" />
                <span className="text-xs font-medium text-slate-200">
                  {progress.savedMixtures.length > 0
                    ? 'Drag or tap a bottle to pour back into the beaker'
                    : 'Cabinet open — mix & save mixtures to fill shelves'}
                </span>
                <button
                  type="button"
                  onClick={() => sceneRef.current?.setCabinetOpen(false, true)}
                  className="flex items-center gap-1 rounded-xl bg-cyan-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-300 whitespace-nowrap cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Close Doors
                </button>
              </div>
            </div>
          )}

          {/* Bottom Mixing Hotbar & Collapse Toggle */}
          <BottomTray
            beakerState={beakerState}
            hudCollapsed={hudCollapsed}
            onToggleHud={() => setHudCollapsed((p) => !p)}
            onRemoveItem={handleRemoveItem}
            onUseTool={handleUseTool}
            onResetBeaker={handleResetBeaker}
            onSaveToCabinet={handleSaveToCabinet}
            onOpenReagents={() => setMobilePanel('reagents')}
          />

          {/* Lab Journal & Lemari Collection Modal */}
          <JournalModal
            open={journalOpen}
            initialTab={journalTab}
            onClose={() => setJournalOpen(false)}
            progress={progress}
            onSelectChallenge={(idx) => {
              setMode('guided');
              setChallengeIdx(idx);
              handleResetBeaker();
            }}
            onLoadMixture={handleLoadSavedMixture}
            onDeleteMixture={handleDeleteSavedMixture}
            onFocusCabinet3D={() => sceneRef.current?.focusCabinet()}
          />

          {/* Pause Modal */}
          <PauseModal
            open={gameScreen === 'PAUSED'}
            mode={mode}
            onResume={() => setGameScreen('PLAYING')}
            onSwitchMode={setMode}
            onResetBeaker={handleResetBeaker}
            onRestartAll={handleRestartAllProgress}
            onReturnToTitle={() => {
              setBeakerState(createShowcaseBeakerState());
              setGameScreen('TITLE_MENU');
            }}
          />

          {/* Victory Modal */}
          <VictoryModal
            open={gameScreen === 'VICTORY'}
            progress={progress}
            onContinueExploring={() => {
              setMode('sandbox');
              setGameScreen('PLAYING');
            }}
            onPlayAgain={handleRestartAllProgress}
          />
        </>
      )}
    </main>
  );
}
