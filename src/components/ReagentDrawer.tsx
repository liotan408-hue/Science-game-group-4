import { useMemo, useState } from 'react';
import {
  Beaker,
  Droplets,
  Filter,
  Flame,
  Magnet,
  Search,
  Sparkles,
  Split,
  TestTube,
} from 'lucide-react';
import { LAB_TOOLS, REAGENTS } from '../data/chemistryData';
import { GameMode, ReagentDef, ToolDef, ToolId } from '../types/chemistry';

interface ReagentDrawerProps {
  mode: GameMode;
  suggestedItems: string[];
  suggestedTools: ToolId[];
  onAddReagent: (reagent: ReagentDef) => void;
  onUseTool: (toolId: ToolId) => void;
  isHeating: boolean;
  isStirring: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

type FilterTab = 'all' | 'liquid' | 'solid' | 'indicator' | 'tool';

function ToolIcon({ id, className }: { id: ToolId; className?: string }) {
  switch (id) {
    case 'stirrer':
      return <Sparkles className={className} />;
    case 'burner':
      return <Flame className={className} />;
    case 'filter':
      return <Filter className={className} />;
    case 'magnet':
      return <Magnet className={className} />;
    case 'separator':
      return <Split className={className} />;
  }
}

export function ReagentDrawer({
  mode,
  suggestedItems,
  suggestedTools,
  onAddReagent,
  onUseTool,
  isHeating,
  isStirring,
  mobileOpen = false,
  onCloseMobile,
}: ReagentDrawerProps) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');

  const filteredReagents = useMemo(() => {
    if (tab === 'tool') return [];
    return REAGENTS.filter((r) => {
      if (tab !== 'all' && r.category !== tab) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return r.name.toLowerCase().includes(q) || r.formula.toLowerCase().includes(q);
    });
  }, [tab, search]);

  const filteredTools = useMemo(() => {
    if (tab !== 'all' && tab !== 'tool') return [];
    return LAB_TOOLS.filter((t) => {
      if (!search.trim()) return true;
      return t.name.toLowerCase().includes(search.toLowerCase());
    });
  }, [tab, search]);

  const handleDragStartReagent = (e: React.DragEvent, reagent: ReagentDef) => {
    e.dataTransfer.setData('application/x-lab-type', 'reagent');
    e.dataTransfer.setData('application/x-lab-id', reagent.id);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragStartTool = (e: React.DragEvent, tool: ToolDef) => {
    e.dataTransfer.setData('application/x-lab-type', 'tool');
    e.dataTransfer.setData('application/x-lab-id', tool.id);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside
      className={`pointer-events-auto fixed inset-x-3 top-32 bottom-28 z-30 flex-col rounded-2xl border border-white/20 bg-slate-950/94 p-3 ring-1 ring-inset ring-white/5 shadow-[0_20px_54px_rgba(2,6,23,0.82)] md:inset-x-auto md:bottom-auto md:left-5 md:top-20 md:z-20 md:flex md:max-h-[calc(100dvh-188px)] md:w-64 lg:w-72 md:p-3.5 ${
        mobileOpen ? 'flex' : 'hidden'
      }`}
    >
      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search substances & tools..."
            className="w-full rounded-xl border border-white/10 bg-slate-800/90 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-400 outline-none focus:border-sky-400"
          />
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-xl bg-white/10 px-2.5 py-2 text-xs font-semibold text-slate-200 md:hidden cursor-pointer"
          >
            Done
          </button>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div className="mt-2.5 grid grid-cols-5 gap-1 rounded-xl bg-slate-800/80 p-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'liquid', label: 'Liq' },
            { id: 'solid', label: 'Solid' },
            { id: 'indicator', label: 'Test' },
            { id: 'tool', label: 'Tools' },
          ] as Array<{ id: FilterTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              tab === item.id
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Shelf Hint */}
      <div className="mt-2.5 flex items-center justify-between px-0.5 text-[11px] text-slate-400">
        <span>Drag to beaker or tap to add</span>
        <span className="font-mono text-slate-300">
          {mode === 'sandbox' ? '∞ Sandbox' : 'Guided'}
        </span>
      </div>

      {/* Scrollable Reagent & Tool Grid */}
      <div className="lab-scroll mt-2 grid grid-cols-2 gap-2 overflow-y-auto pr-1">
        {filteredReagents.map((reagent) => {
          const isSuggested = mode === 'guided' && suggestedItems.includes(reagent.id);
          return (
            <button
              key={reagent.id}
              type="button"
              draggable
              onDragStart={(e) => handleDragStartReagent(e, reagent)}
              onClick={() => onAddReagent(reagent)}
              title={`${reagent.name} (${reagent.formula}) — ${reagent.description}`}
              className={`group relative flex flex-col items-start rounded-xl border p-2.5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-grab active:cursor-grabbing ${
                isSuggested
                  ? 'border-sky-400/70 bg-sky-500/15 hover:bg-sky-500/25'
                  : 'border-white/10 bg-slate-800/75 hover:border-white/25 hover:bg-slate-800'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15"
                  style={{ backgroundColor: `${reagent.colorHex}28` }}
                >
                  {reagent.category === 'liquid' ? (
                    <Droplets className="h-4 w-4" style={{ color: reagent.colorHex }} />
                  ) : reagent.category === 'indicator' ? (
                    <TestTube className="h-4 w-4" style={{ color: reagent.colorHex }} />
                  ) : (
                    <Beaker className="h-4 w-4" style={{ color: reagent.colorHex }} />
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {mode === 'sandbox' ? '∞' : reagent.unitLabel}
                </span>
              </div>
              <div className="mt-2 w-full truncate text-xs font-semibold text-white">
                {reagent.name}
              </div>
              <div className="w-full truncate font-mono text-[10px] text-slate-400">
                {reagent.formula}
              </div>
            </button>
          );
        })}

        {filteredTools.map((tool) => {
          const isSuggested = mode === 'guided' && suggestedTools.includes(tool.id);
          const isActive =
            (tool.id === 'burner' && isHeating) || (tool.id === 'stirrer' && isStirring);
          return (
            <button
              key={tool.id}
              type="button"
              draggable
              onDragStart={(e) => handleDragStartTool(e, tool)}
              onClick={() => onUseTool(tool.id)}
              title={`${tool.name} — ${tool.description}`}
              className={`group relative flex flex-col items-start rounded-xl border p-2.5 text-left transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer ${
                isActive
                  ? 'border-amber-400 bg-amber-500/25'
                  : isSuggested
                    ? 'border-emerald-400/70 bg-emerald-500/15 hover:bg-emerald-500/25'
                    : 'border-white/10 bg-slate-800/75 hover:border-white/25 hover:bg-slate-800'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15"
                  style={{ backgroundColor: `${tool.accentHex}28` }}
                >
                  <ToolIcon id={tool.id} className="h-4 w-4" />
                </div>
                <span className="font-mono text-[10px] text-slate-300">
                  {isActive ? 'ON' : tool.shortAction}
                </span>
              </div>
              <div className="mt-2 w-full truncate text-xs font-semibold text-white">
                {tool.name}
              </div>
              <div className="w-full truncate text-[10px] text-slate-400">
                {tool.shortAction} tool
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
