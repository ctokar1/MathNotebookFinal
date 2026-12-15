import { Plus, ScatterChart } from 'lucide-react';
import type { DataTableElement, PlottedPoint } from '../types/board';
import { evaluateMathExpr } from '../lib/mathUtils';

interface DataTableWidgetProps {
  element: DataTableElement;
  onUpdate: (patch: Partial<DataTableElement>) => void;
  onPlotPoints: (points: PlottedPoint[], title: string) => void;
  interactive: boolean;
}

export function DataTableWidget({
  element,
  onUpdate,
  onPlotPoints,
  interactive,
}: DataTableWidgetProps) {
  const handleCellChange = (rIdx: number, cIdx: number, value: string) => {
    const nextRows = element.rows.map((row, r) =>
      r === rIdx ? row.map((cell, c) => (c === cIdx ? value : cell)) : row,
    );
    // Auto-compute column 2 if linkedFormula is set and column 0 changed
    if (cIdx === 0 && element.linkedFormula && element.headers.length >= 2) {
      if (value.trim() === '') {
        nextRows[rIdx][1] = '';
      } else {
        const xNum = parseFloat(value);
        if (Number.isFinite(xNum)) {
          const yNum = evaluateMathExpr(element.linkedFormula, xNum);
          nextRows[rIdx][1] = Number.isFinite(yNum) ? String(Number(yNum.toFixed(3))) : '';
        }
      }
    }
    onUpdate({ rows: nextRows });
  };

  const addRow = () => {
    const empty = element.headers.map(() => '');
    onUpdate({ rows: [...element.rows, empty] });
  };

  const sendToGraph = () => {
    const pts: PlottedPoint[] = [];
    for (const row of element.rows) {
      const x = parseFloat(row[0]);
      const y = parseFloat(row[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pts.push({ x, y, label: `(${x}, ${y})` });
      }
    }
    if (pts.length > 0) {
      onPlotPoints(pts, element.title);
    }
  };

  return (
    <div className="w-full h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-sm flex flex-col overflow-hidden">
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{element.title}</span>
        {interactive && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5 shrink-0"
          >
            <button
              type="button"
              onClick={sendToGraph}
              className="px-2 py-0.5 text-[11px] font-medium bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 rounded hover:bg-sky-100 dark:hover:bg-sky-900/60 inline-flex items-center gap-1"
              title="Create or update graph from table points"
            >
              <ScatterChart className="w-3 h-3" />
              Plot
            </button>
            <button
              type="button"
              onClick={addRow}
              className="px-2 py-0.5 text-[11px] font-medium bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded hover:bg-slate-200 dark:hover:bg-slate-600 inline-flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              Row
            </button>
          </div>
        )}
      </div>

      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="flex-1 overflow-auto p-2"
      >
        <table className="w-full border-collapse text-xs font-mono-math tabular-nums">
          <thead>
            <tr>
              {element.headers.map((h, idx) => (
                <th
                  key={idx}
                  className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-left font-semibold text-slate-700 dark:text-slate-200"
                >
                  <input
                    value={h}
                    disabled={!interactive}
                    onChange={(e) => {
                      const next = element.headers.map((col, c) =>
                        c === idx ? e.target.value : col,
                      );
                      onUpdate({ headers: next });
                    }}
                    className="w-full bg-transparent focus:outline-none"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {element.rows.map((row, rIdx) => (
              <tr key={rIdx}>
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="border border-slate-200 dark:border-slate-700 px-2 py-1">
                    <input
                      value={cell}
                      disabled={!interactive}
                      onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
                      className="w-full bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
