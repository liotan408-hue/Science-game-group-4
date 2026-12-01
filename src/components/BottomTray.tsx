import {
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Filter,
  Flame,
  Magnet,
  RotateCcw,
  Sparkles,
  Split,
  X,
} from 'lucide-react';
import { REAGENTS } from '../data/chemistryData';
import { BeakerState, ToolId } from '../types/chemistry';

interface BottomTrayProps {
  beakerState: BeakerState;
  hudCollapsed: boolean;
  onToggleHud: () => void;
  onRemoveItem: (id: string) => void;
  onUseTool: (toolId: ToolId) => void;
  onResetBeaker: () => void;
  onSaveToCabinet: () => void;
  onOpenReagents?: () => void;
}

export function BottomTray({
  beakerState,
  hudCollapsed,
  onToggleHud,
  onRemoveItem,
  onUseTool,
  onResetBeaker,
  onSaveToCabinet,
  onOpenReagents,
}: BottomTrayProps) {
  const activeItems = Object.entries(beakerState.items).filter(([, count]) => count > 0);
  const slotCount = 6;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center px-2.5 sm:bottom-4 sm:px-4">
      <button
        type="button"
        onClick={onToggleHud}
        className="pointer-events-auto mb-1.5 flex items-center gap-1.5 rounded-xl border border-white/20 bg-slate-950/92 px-3 py-1 text-[11px] font-semibold text-slate-200 ring-1 ring-inset ring-white/5 shadow-lg transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
      >
        {hudCollapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5 text-sky-400" />
            Show Controls <span className="hidden sm:inline">(H)</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5 text-sky-400" />
            Hide Controls <span className="hidden sm:inline">(H)</span>
          </>
        )}
      </button>

      {!hudCollapsed && (
        <div className="pointer-events-auto flex w-full max-w-[min(920px,96vw)] flex-col items-center justify-center gap-2 rounded-2xl border border-white/20 bg-slate-950/94 px-3 py-2.5 ring-1 ring-inset ring-white/5 shadow-[0_20px_54px_rgba(2,6,23,0.82)] md:w-auto md:flex-row md:gap-3 md:px-4">
          {/* Active Beaker Contents Slots */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {Array.from({ length: slotCount }).map((_, idx) => {
              const entry = activeItems[idx];
              if (!entry) {
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={onOpenReagents}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-dashed border-white/15 bg-slate-800/50 text-xs text-slate-400 hover:border-sky-400/50 hover:text-sky-300 sm:h-12 sm:w-12 cursor-pointer"
                    title="Tap to open Reagents & Tools or drag items onto the 3D beaker"
                  >
                    +
                  </button>
                );
              }
              const [id, count] = entry;
              const def = REAGENTS.find((r) => r.id === id);
              if (!def) return null;

              return (
                <div
                  key={id}
                  className="group relative flex h-10 w-10 flex-col items-center justify-center rounded-xl border border-white/20 bg-slate-800 px-1 text-center sm:h-12 sm:w-12"
                  title={`${def.name} (${count}×) — Click × to remove`}
                >
                  <button
                    type="button"
                    onClick={() => onRemoveItem(id)}
                    aria-label={`Remove ${def.name}`}
                    className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-md bg-rose-500 text-white sm:hidden sm:group-hover:flex cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                  <span
                    className="h-2 w-2 rounded-sm sm:h-2.5 sm:w-2.5"
                    style={{ backgroundColor: def.colorHex }}
                  />
                  <span className="mt-0.5 w-full truncate text-[8px] font-semibold text-white sm:mt-1 sm:text-[9px]">
                    {def.name.split(' ')[0]}
                  </span>
                  <span className="font-mono text-[8px] text-slate-400 tabular-nums sm:text-[9px]">
                    {count}×
                  </span>
                </div>
              );
            })}
          </div>

          <div className="hidden h-8 w-px bg-white/15 md:block" />

          {/* Direct 3D Action Lab Tools */}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => onUseTool('stirrer')}
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:py-2 sm:text-xs ${
                beakerState.isStirring
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {beakerState.isStirring ? 'Stirring' : 'Stir'}
            </button>

            <button
              type="button"
              onClick={() => onUseTool('burner')}
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:py-2 sm:text-xs ${
                beakerState.isHeating
                  ? 'bg-orange-500 text-slate-950'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              {beakerState.isHeating ? 'Heating' : 'Heat'}
            </button>

            <button
              type="button"
              onClick={() => onUseTool('filter')}
              className="flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-emerald-500/25 hover:text-emerald-200 whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:py-2 sm:text-xs"
            >
              <Filter className="h-3.5 w-3.5 text-emerald-400" />
              Filter
            </button>

            <button
              type="button"
              onClick={() => onUseTool('magnet')}
              className="flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-rose-500/25 hover:text-rose-200 whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:py-2 sm:text-xs"
            >
              <Magnet className="h-3.5 w-3.5 text-rose-400" />
              Magnet
            </button>

            <button
              type="button"
              onClick={() => onUseTool('separator')}
              className="flex items-center gap-1 rounded-xl bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-amber-500/25 hover:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer sm:px-3 sm:py-2 sm:text-xs"
            >
              <Split className="h-3.5 w-3.5 text-amber-400" />
              Separate
            </button>

            <button
              type="button"
              onClick={onSaveToCabinet}
              disabled={activeItems.length === 0}
              title="Save Mixture to Display Cabinet"
              className={`flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-3 sm:py-2 sm:text-xs ${
                activeItems.length > 0
                  ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300 cursor-pointer'
                  : 'bg-slate-800/60 text-slate-500 cursor-not-allowed'
              }`}
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              Save
            </button>

            <button
              type="button"
              onClick={onResetBeaker}
              title="Empty Beaker"
              aria-label="Empty Beaker"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-800 text-slate-300 transition-colors hover:bg-rose-500/30 hover:text-white sm:h-9 sm:w-9 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
