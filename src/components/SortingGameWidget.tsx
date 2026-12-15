import { useState } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import type { SortingGameElement } from '../types/board';

interface SortingGameWidgetProps {
  element: SortingGameElement;
  onUpdate: (patch: Partial<SortingGameElement>) => void;
}

export function SortingGameWidget({ element, onUpdate }: SortingGameWidgetProps) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);

  const assignItem = (itemId: string, category: string | undefined) => {
    onUpdate({
      checked: false,
      items: element.items.map((it) =>
        it.id === itemId ? { ...it, placedCategory: category } : it,
      ),
    });
    setSelectedItemId(null);
  };

  const unassigned = element.items.filter((it) => !it.placedCategory);
  const correctCount = element.items.filter(
    (it) => it.placedCategory === it.correctCategory,
  ).length;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="w-full h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-sm flex flex-col overflow-hidden"
    >
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{element.title}</h4>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Drag cards into categories or tap a card then tap a bucket.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {element.checked && (
            <span className="text-xs font-semibold font-mono-math text-slate-800 dark:text-slate-100">
              {correctCount}/{element.items.length} Correct
            </span>
          )}
          <button
            type="button"
            onClick={() => onUpdate({ checked: true })}
            className="px-3 py-1 bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-blue-800 transition-colors"
          >
            Check Answers
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdate({
                checked: false,
                items: element.items.map((it) => ({ ...it, placedCategory: undefined })),
              })
            }
            className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
            title="Reset Sorting Board"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Unassigned Pool */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => {
          if (draggedItemId) assignItem(draggedItemId, undefined);
          setDraggedItemId(null);
        }}
        className="px-4 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-700 flex flex-wrap gap-2 min-h-[56px]"
      >
        {unassigned.length === 0 ? (
          <span className="text-xs text-slate-400 dark:text-slate-500 italic">All cards sorted into categories.</span>
        ) : (
          unassigned.map((item) => (
            <button
              key={item.id}
              type="button"
              draggable
              onDragStart={() => setDraggedItemId(item.id)}
              onClick={() => setSelectedItemId(selectedItemId === item.id ? null : item.id)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-mono-math font-medium transition-all cursor-grab active:cursor-grabbing ${
                selectedItemId === item.id
                  ? 'bg-blue-50 dark:bg-blue-950/70 border-blue-600 text-blue-900 dark:text-blue-200 ring-2 ring-blue-200 dark:ring-blue-800'
                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-500'
              }`}
            >
              {item.label}
            </button>
          ))
        )}
      </div>

      {/* Category Drop Zones */}
      <div
        className="flex-1 grid gap-3 p-3 overflow-auto"
        style={{
          gridTemplateColumns: `repeat(${Math.max(element.categories.length, 1)}, minmax(0, 1fr))`,
        }}
      >
        {element.categories.map((cat) => {
          const placed = element.items.filter((it) => it.placedCategory === cat);
          return (
            <div
              key={cat}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedItemId) assignItem(draggedItemId, cat);
                setDraggedItemId(null);
              }}
              onClick={() => {
                if (selectedItemId) assignItem(selectedItemId, cat);
              }}
              className={`border rounded-xl p-3 flex flex-col gap-2 transition-colors ${
                selectedItemId
                  ? 'border-blue-400 dark:border-blue-500 bg-blue-50/30 dark:bg-blue-950/30 cursor-pointer'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/40'
              }`}
            >
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 pb-1.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <span>{cat}</span>
                <span className="text-slate-400 dark:text-slate-500 font-mono-math">{placed.length}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {placed.map((item) => {
                  const isCorrect = item.placedCategory === item.correctCategory;
                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDraggedItemId(item.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        assignItem(item.id, undefined);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono-math flex items-center justify-between gap-2 cursor-pointer ${
                        element.checked
                          ? isCorrect
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                            : 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-700 text-red-900 dark:text-red-200'
                          : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                      title="Click to return card to pool"
                    >
                      <span className="truncate">{item.label}</span>
                      {element.checked &&
                        (isCorrect ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
