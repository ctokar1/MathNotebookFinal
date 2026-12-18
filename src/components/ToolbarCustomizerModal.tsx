import { useRef, useState } from 'react';
import type React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Box,
  CircleDot,
  Compass,
  Eraser,
  Globe,
  GripVertical,
  Hand,
  Highlighter,
  MousePointer2,
  MoveHorizontal,
  Pen,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Shapes,
  SlidersHorizontal,
  SquareX,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { DesmosIcon } from './InkOverLogo';

export function AngleMeasureIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M20 19H5L16 5" />
      <path d="M10.5 12A8 8 0 0 1 13 19" />
      <circle cx="15" cy="14" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export type ToolbarLocation = 'left' | 'right' | 'top' | 'bottom' | 'middle';
export type ToolbarSize = 'compact' | 'medium' | 'large';
export type ToolbarTheme = 'auto' | 'dark' | 'frosted';

export type ToolbarToolId =
  | 'select'
  | 'pan'
  | 'pen'
  | 'eraser'
  | 'clear-ink'
  | 'clear-obj'
  | 'shapes'
  | 'angle-label'
  | 'text'
  | 'laser'
  | 'insert'
  | 'inkover'
  | 'desmos'
  | 'undo'
  | 'redo'
  | 'ruler'
  | 'protractor'
  | 'compass'
  | 'graph'
  | 'fit-width'
  | 'add-slide';

export interface ToolbarConfig {
  location: ToolbarLocation;
  size: ToolbarSize;
  showLabels: boolean;
  alignCenter: boolean;
  appearance: ToolbarTheme;
  floatingWidthPx?: number | null;
  tools: ToolbarToolId[];
}

export interface ToolbarToolMeta {
  id: ToolbarToolId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  category: 'Core' | 'Actions & Math' | 'Apps';
}

export const ALL_TOOLBAR_TOOLS: ToolbarToolMeta[] = [
  { id: 'select', label: 'Select', description: 'Select, box-lasso ink, or move items', icon: MousePointer2, category: 'Core' },
  { id: 'pan', label: 'Pan', description: 'Drag to pan around the canvas', icon: Hand, category: 'Core' },
  { id: 'pen', label: 'Pen', description: 'Standard, Calligraphy, Highlighter & Crayon', icon: Pen, category: 'Core' },
  { id: 'eraser', label: 'Eraser', description: 'Brush & Circle-to-Erase tool', icon: Eraser, category: 'Core' },
  { id: 'clear-ink', label: 'Clear Ink', description: 'Erase all handwritten ink on slide', icon: Trash2, category: 'Actions & Math' },
  { id: 'clear-obj', label: 'Clear Obj', description: 'Remove unlocked shapes & objects', icon: SquareX, category: 'Actions & Math' },
  { id: 'shapes', label: 'Shapes', description: 'Lines, arrows, triangles & axes', icon: Shapes, category: 'Core' },
  { id: 'angle-label', label: 'Angle Measure', description: 'Click between two lines to label angle & arc', icon: AngleMeasureIcon, category: 'Core' },
  { id: 'text', label: 'Text', description: 'Rich text & math formula boxes', icon: Type, category: 'Core' },
  { id: 'laser', label: 'Laser', description: 'Fading presentation laser pointer', icon: CircleDot, category: 'Core' },
  { id: 'insert', label: 'Insert', description: '3D models, graphs, tables & media', icon: Box, category: 'Apps' },
  { id: 'inkover', label: 'InkOver', description: 'Annotate any website or screen', icon: Globe, category: 'Apps' },
  { id: 'desmos', label: 'Desmos', description: 'Toggle Desmos in right margin', icon: DesmosIcon, category: 'Apps' },
  { id: 'undo', label: 'Undo', description: 'Undo last board edit', icon: Undo2, category: 'Actions & Math' },
  { id: 'redo', label: 'Redo', description: 'Redo undone board edit', icon: Redo2, category: 'Actions & Math' },
  { id: 'ruler', label: 'Ruler', description: 'Toggle virtual classroom ruler', icon: Ruler, category: 'Actions & Math' },
  { id: 'protractor', label: 'Protractor', description: 'Toggle angle protractor', icon: Highlighter, category: 'Actions & Math' },
  { id: 'compass', label: 'Compass', description: 'Toggle circle compass tool', icon: Compass, category: 'Actions & Math' },
  { id: 'graph', label: 'Graph', description: 'Insert interactive XY graph', icon: TrendingUp, category: 'Actions & Math' },
  { id: 'fit-width', label: 'Fit Width', description: 'Horizontally fit canvas to screen', icon: MoveHorizontal, category: 'Actions & Math' },
  { id: 'add-slide', label: 'New Slide', description: 'Add a blank slide to deck', icon: Plus, category: 'Actions & Math' },
];

export const DEFAULT_TOOLBAR_CONFIG: ToolbarConfig = {
  location: 'left',
  size: 'medium',
  showLabels: true,
  alignCenter: false,
  appearance: 'auto',
  floatingWidthPx: null,
  tools: [
    'select',
    'pan',
    'pen',
    'eraser',
    'clear-ink',
    'clear-obj',
    'shapes',
    'angle-label',
    'text',
    'laser',
    'insert',
    'inkover',
    'desmos',
  ],
};

export const TOOLBAR_STORAGE_KEY = 'inkover_toolbar_config_v1';
const TOOLBAR_MIGRATED_ANGLE_LABEL_KEY = 'inkover_migrated_angle_label_v1';

export function loadSavedToolbarConfig(): ToolbarConfig {
  try {
    const raw = localStorage.getItem(TOOLBAR_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(TOOLBAR_MIGRATED_ANGLE_LABEL_KEY, '1');
      return DEFAULT_TOOLBAR_CONFIG;
    }
    const parsed = JSON.parse(raw) as Partial<ToolbarConfig>;
    const validToolIds = new Set(ALL_TOOLBAR_TOOLS.map((t) => t.id));
    let tools = Array.isArray(parsed.tools)
      ? parsed.tools.filter((id): id is ToolbarToolId => validToolIds.has(id as ToolbarToolId))
      : [...DEFAULT_TOOLBAR_CONFIG.tools];

    tools = tools.length > 0 ? Array.from(new Set(tools)) : [...DEFAULT_TOOLBAR_CONFIG.tools];

    if (!localStorage.getItem(TOOLBAR_MIGRATED_ANGLE_LABEL_KEY)) {
      localStorage.setItem(TOOLBAR_MIGRATED_ANGLE_LABEL_KEY, '1');
      if (!tools.includes('angle-label')) {
        const shapesIdx = tools.indexOf('shapes');
        if (shapesIdx >= 0) {
          tools.splice(shapesIdx + 1, 0, 'angle-label');
        } else {
          tools.push('angle-label');
        }
      }
    }

    return {
      location:
        parsed.location && ['left', 'right', 'top', 'bottom', 'middle'].includes(parsed.location)
          ? parsed.location
          : DEFAULT_TOOLBAR_CONFIG.location,
      size:
        parsed.size && ['compact', 'medium', 'large'].includes(parsed.size)
          ? parsed.size
          : DEFAULT_TOOLBAR_CONFIG.size,
      showLabels:
        typeof parsed.showLabels === 'boolean' ? parsed.showLabels : DEFAULT_TOOLBAR_CONFIG.showLabels,
      alignCenter:
        typeof parsed.alignCenter === 'boolean'
          ? parsed.alignCenter
          : DEFAULT_TOOLBAR_CONFIG.alignCenter,
      appearance:
        parsed.appearance && ['auto', 'dark', 'frosted'].includes(parsed.appearance)
          ? parsed.appearance
          : DEFAULT_TOOLBAR_CONFIG.appearance,
      floatingWidthPx:
        typeof parsed.floatingWidthPx === 'number' && Number.isFinite(parsed.floatingWidthPx)
          ? Math.max(200, Math.min(1400, Math.round(parsed.floatingWidthPx)))
          : null,
      tools,
    };
  } catch {
    return DEFAULT_TOOLBAR_CONFIG;
  }
}

interface ToolbarCustomizerModalProps {
  config: ToolbarConfig;
  onChange: (next: ToolbarConfig) => void;
  onReset: () => void;
  onClose: () => void;
}

export function ToolbarCustomizerModal({
  config,
  onChange,
  onReset,
  onClose,
}: ToolbarCustomizerModalProps) {
  const activeSet = new Set(config.tools);
  const availableToAdd = ALL_TOOLBAR_TOOLS.filter((t) => !activeSet.has(t.id));

  const toolCardRefs = useRef<Map<ToolbarToolId, HTMLDivElement>>(new Map());
  const [dragToolState, setDragToolState] = useState<{
    fromIdx: number;
    overIdx: number;
    toolId: ToolbarToolId;
    x: number;
    y: number;
  } | null>(null);

  const moveTool = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= config.tools.length) return;
    const next = [...config.tools];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChange({ ...config, tools: next });
  };

  const moveToolToIndex = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= config.tools.length ||
      toIdx >= config.tools.length
    ) {
      return;
    }
    const next = [...config.tools];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item);
    onChange({ ...config, tools: next });
  };

  const startToolDrag = (
    e: React.PointerEvent<HTMLElement>,
    fromIdx: number,
    toolId: ToolbarToolId,
  ) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || config.tools.length <= 1) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;
    let currentOverIdx = fromIdx;

    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) {
        return;
      }
      dragging = true;

      let bestIdx = fromIdx;
      let bestDist = Infinity;
      config.tools.forEach((candidateId, candidateIdx) => {
        const el = toolCardRefs.current.get(candidateId);
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const midX = rect.left + rect.width / 2;
        const midY = rect.top + rect.height / 2;
        const dist = Math.hypot(ev.clientX - midX, ev.clientY - midY);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = candidateIdx;
        }
      });

      currentOverIdx = bestIdx;
      setDragToolState({
        fromIdx,
        overIdx: bestIdx,
        toolId,
        x: ev.clientX,
        y: ev.clientY,
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragToolState(null);
      if (dragging && currentOverIdx !== fromIdx) {
        moveToolToIndex(fromIdx, currentOverIdx);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const removeTool = (id: ToolbarToolId) => {
    if (config.tools.length <= 1) return;
    onChange({ ...config, tools: config.tools.filter((t) => t !== id) });
  };

  const addTool = (id: ToolbarToolId) => {
    if (activeSet.has(id)) return;
    onChange({ ...config, tools: [...config.tools, id] });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-[#155DFC] dark:text-blue-400 flex items-center justify-center">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                Customize Drawing Toolbar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Changes update live and stay saved for your workspace.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close toolbar customizer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Position / Location */}
          <section className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Toolbar Location
            </div>
            <div className="grid grid-cols-5 gap-2">
              {(
                [
                  { id: 'left', label: 'Left' },
                  { id: 'right', label: 'Right' },
                  { id: 'top', label: 'Top' },
                  { id: 'bottom', label: 'Bottom' },
                  { id: 'middle', label: 'Middle (Float)' },
                ] as const
              ).map((loc) => {
                const active = config.location === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => onChange({ ...config, location: loc.id })}
                    className={`py-2.5 px-2 rounded-xl border text-xs font-semibold transition-all ${
                      active
                        ? 'bg-[#155DFC] text-white border-[#155DFC] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {loc.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Floating Toolbar Length (when Middle Floating mode is selected) */}
          {config.location === 'middle' && (
            <section className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Floating Bar Length
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Shorten to wrap icons into rows, or widen to thin into a single line (you can also drag either edge on the bar).
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onChange({ ...config, floatingWidthPx: null })}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
                >
                  Auto Fit
                </button>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={220}
                  max={1150}
                  step={10}
                  value={config.floatingWidthPx ?? 640}
                  onChange={(e) =>
                    onChange({ ...config, floatingWidthPx: Number(e.target.value) })
                  }
                  className="flex-1 accent-[#155DFC] cursor-pointer"
                  aria-label="Floating toolbar length"
                />
                <span className="text-xs font-mono-math text-slate-600 dark:text-slate-300 w-16 text-right tabular-nums">
                  {config.floatingWidthPx ? `${config.floatingWidthPx}px` : 'Auto'}
                </span>
              </div>
            </section>
          )}

          {/* Size & Appearance */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Toolbar Size
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'compact', label: 'Small' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'large', label: 'Large' },
                  ] as const
                ).map((sz) => (
                  <button
                    key={sz.id}
                    type="button"
                    onClick={() => onChange({ ...config, size: sz.id })}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                      config.size === sz.id
                        ? 'bg-[#155DFC] text-white border-[#155DFC] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Toolbar Style
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Default' },
                    { id: 'frosted', label: 'Frosted' },
                    { id: 'dark', label: 'Dark' },
                  ] as const
                ).map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => onChange({ ...config, appearance: ap.id })}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                      config.appearance === ap.id
                        ? 'bg-[#155DFC] text-white border-[#155DFC] shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {ap.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Layout Toggles */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Show Text Labels
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Turn off for a compact icon-only bar
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.showLabels}
                onChange={(e) => onChange({ ...config, showLabels: e.target.checked })}
                className="w-4 h-4 accent-[#155DFC] rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Center Tools on Bar
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Keep icons centered along the edge
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.alignCenter}
                onChange={(e) => onChange({ ...config, alignCenter: e.target.checked })}
                className="w-4 h-4 accent-[#155DFC] rounded cursor-pointer"
              />
            </label>
          </section>

          {/* Active Tools (Drag or Arrow Reorder & Remove) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Tools ({config.tools.length}) — Drag or Use Arrows to Reorder
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-56 overflow-y-auto pr-1">
              {config.tools.map((toolId, idx) => {
                const meta = ALL_TOOLBAR_TOOLS.find((t) => t.id === toolId);
                if (!meta) return null;
                const Icon = meta.icon;
                const isBeingDragged = dragToolState?.fromIdx === idx;
                const isDropTarget =
                  dragToolState !== null &&
                  dragToolState.overIdx === idx &&
                  dragToolState.fromIdx !== idx;
                return (
                  <div
                    key={toolId}
                    ref={(el) => {
                      if (el) toolCardRefs.current.set(toolId, el);
                      else toolCardRefs.current.delete(toolId);
                    }}
                    onPointerDown={(e) => startToolDrag(e, idx, toolId)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-all select-none touch-none ${
                      config.tools.length > 1 ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${
                      isBeingDragged
                        ? 'opacity-40 scale-95 border-blue-400 bg-blue-50/40 dark:bg-blue-950/30'
                        : isDropTarget
                          ? 'border-[#155DFC] ring-2 ring-[#155DFC]/50 bg-blue-50/80 dark:bg-blue-950/45'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center shrink-0 text-slate-700 dark:text-slate-200">
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {meta.label}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {meta.description}
                        </div>
                      </div>
                    </div>
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex items-center gap-0.5 shrink-0"
                    >
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveTool(idx, -1)}
                        className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-25"
                        title="Move earlier"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === config.tools.length - 1}
                        onClick={() => moveTool(idx, 1)}
                        className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-25"
                        title="Move later"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={config.tools.length <= 1}
                        onClick={() => removeTool(toolId)}
                        className="p-1 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-25"
                        title="Remove tool from toolbar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Add Hidden / Extra Tools */}
          <section className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Add Tools to Toolbar ({availableToAdd.length} available)
            </div>
            {availableToAdd.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                All available tools are currently on your toolbar.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableToAdd.map((meta) => {
                  const Icon = meta.icon;
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      onClick={() => addTool(meta.id)}
                      title={meta.description}
                      className="px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/60 hover:border-[#155DFC] hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                      <span>{meta.label}</span>
                      <Plus className="w-3 h-3 text-slate-400" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 flex items-center justify-between">
          <button
            type="button"
            onClick={onReset}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Default
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#155DFC] hover:bg-[#0F4CE0] text-white shadow-sm"
          >
            Done
          </button>
        </div>
      </div>

      {/* Floating Drag Ghost while reordering active tools */}
      {dragToolState && (() => {
        const meta = ALL_TOOLBAR_TOOLS.find((t) => t.id === dragToolState.toolId);
        if (!meta) return null;
        const Icon = meta.icon;
        return (
          <div
            style={{
              left: dragToolState.x + 12,
              top: dragToolState.y - 16,
            }}
            className="fixed z-[80] pointer-events-none px-3 py-1.5 rounded-xl bg-[#155DFC] text-white shadow-2xl border border-blue-300/50 flex items-center gap-2 text-xs font-semibold"
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{meta.label}</span>
          </div>
        );
      })()}
    </div>
  );
}
