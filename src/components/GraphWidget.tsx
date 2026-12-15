import { useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import type { GraphElement } from '../types/board';
import { createId, evaluateMathExpr } from '../lib/mathUtils';

interface GraphWidgetProps {
  element: GraphElement;
  onUpdate: (patch: Partial<GraphElement>) => void;
  interactive: boolean;
}

const CURVE_COLORS = ['#1D4ED8', '#059669', '#DC2626', '#D97706', '#0284C7'];

export function GraphWidget({ element, onUpdate, interactive }: GraphWidgetProps) {
  const [newExpr, setNewExpr] = useState('');
  const tangentEnabled = element.showTangentAt !== null && element.showTangentAt !== undefined;
  const tangentX = element.showTangentAt ?? 1;

  const svgW = 420;
  const svgH = 260;
  const pad = 28;
  const plotW = svgW - pad * 2;
  const plotH = svgH - pad * 2;

  const mapX = (x: number) => pad + ((x - element.xMin) / (element.xMax - element.xMin)) * plotW;
  const mapY = (y: number) => pad + plotH - ((y - element.yMin) / (element.yMax - element.yMin)) * plotH;

  const gridLines = useMemo(() => {
    const xTicks: number[] = [];
    const yTicks: number[] = [];
    const xStep = Math.max(1, Math.round((element.xMax - element.xMin) / 8));
    const yStep = Math.max(1, Math.round((element.yMax - element.yMin) / 8));
    for (let x = Math.ceil(element.xMin); x <= Math.floor(element.xMax); x += xStep) xTicks.push(x);
    for (let y = Math.ceil(element.yMin); y <= Math.floor(element.yMax); y += yStep) yTicks.push(y);
    return { xTicks, yTicks };
  }, [element.xMin, element.xMax, element.yMin, element.yMax]);

  const paths = useMemo(() => {
    const ySpan = Math.max(1e-6, element.yMax - element.yMin);
    const clipMargin = Math.max(10, ySpan * 2.5);
    return element.functions.map((fn) => {
      if (!fn.visible) return { id: fn.id, color: fn.color, d: '' };
      const samples = 220;
      let d = '';
      let penDown = false;
      let prevVy: number | null = null;
      for (let i = 0; i <= samples; i++) {
        const vx = element.xMin + ((element.xMax - element.xMin) * i) / samples;
        const vy = evaluateMathExpr(fn.expr, vx);
        if (!Number.isFinite(vy) || vy < element.yMin - clipMargin || vy > element.yMax + clipMargin) {
          penDown = false;
          prevVy = null;
          continue;
        }
        if (prevVy !== null && Math.abs(vy - prevVy) > ySpan * 1.5) {
          penDown = false;
        }
        const px = mapX(vx);
        const py = mapY(vy);
        if (!penDown) {
          d += `M ${px.toFixed(1)} ${py.toFixed(1)} `;
          penDown = true;
        } else {
          d += `L ${px.toFixed(1)} ${py.toFixed(1)} `;
        }
        prevVy = vy;
      }
      return { id: fn.id, color: fn.color, d };
    });
  }, [element.functions, element.xMin, element.xMax, element.yMin, element.yMax]);

  const tangentSegment = useMemo(() => {
    if (!tangentEnabled || element.functions.length === 0) return null;
    const primary = element.functions.find((f) => f.visible) || element.functions[0];
    if (!primary) return null;
    const y0 = evaluateMathExpr(primary.expr, tangentX);
    if (!Number.isFinite(y0)) return null;
    const h = 0.001;
    const slope =
      (evaluateMathExpr(primary.expr, tangentX + h) -
        evaluateMathExpr(primary.expr, tangentX - h)) /
      (2 * h);
    if (!Number.isFinite(slope)) return null;
    const x1 = element.xMin;
    const y1 = y0 + slope * (x1 - tangentX);
    const x2 = element.xMax;
    const y2 = y0 + slope * (x2 - tangentX);
    return {
      x1: mapX(x1),
      y1: mapY(y1),
      x2: mapX(x2),
      y2: mapY(y2),
      px: mapX(tangentX),
      py: mapY(y0),
      slope,
      y0,
    };
  }, [tangentEnabled, tangentX, element.functions, element.xMin, element.xMax, element.yMin, element.yMax]);

  const addFunction = () => {
    const trimmed = newExpr.trim();
    if (!trimmed) return;
    const nextColor = CURVE_COLORS[element.functions.length % CURVE_COLORS.length];
    onUpdate({
      functions: [
        ...element.functions,
        { id: createId('fn'), expr: trimmed, color: nextColor, visible: true, label: trimmed },
      ],
    });
    setNewExpr('');
  };

  return (
    <div className="w-full h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-sm flex flex-col overflow-hidden">
      <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{element.title}</span>
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 text-[11px]"
        >
          <button
            type="button"
            onClick={() => {
              const next = !tangentEnabled;
              onUpdate({ showTangentAt: next ? tangentX : null });
            }}
            className={`px-2 py-0.5 rounded font-medium transition-colors ${
              tangentEnabled
                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
            }`}
          >
            Tangent
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdate({
                xMin: element.xMin * 1.5,
                xMax: element.xMax * 1.5,
                yMin: element.yMin * 1.5,
                yMax: element.yMax * 1.5,
              })
            }
            className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded text-slate-700 dark:text-slate-200"
            title="Zoom Out"
          >
            −
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdate({
                xMin: element.xMin / 1.5,
                xMax: element.xMax / 1.5,
                yMin: element.yMin / 1.5,
                yMax: element.yMax / 1.5,
              })
            }
            className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded text-slate-700 dark:text-slate-200"
            title="Zoom In"
          >
            +
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 bg-white dark:bg-slate-900 relative flex items-center justify-center p-1">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-full">
          <defs>
            <clipPath id={`clip_${element.id}`}>
              <rect x={pad} y={pad} width={plotW} height={plotH} />
            </clipPath>
          </defs>

          {/* Grid */}
          {gridLines.xTicks.map((x) => (
            <g key={`gx_${x}`}>
              <line
                x1={mapX(x)}
                y1={pad}
                x2={mapX(x)}
                y2={pad + plotH}
                className={x === 0 ? 'stroke-slate-500 dark:stroke-slate-400' : 'stroke-slate-200 dark:stroke-slate-700'}
                strokeWidth={x === 0 ? 1.5 : 1}
              />
              {x !== 0 && (
                <text
                  x={mapX(x)}
                  y={pad + plotH + 12}
                  textAnchor="middle"
                  className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono-math"
                >
                  {x}
                </text>
              )}
            </g>
          ))}
          {gridLines.yTicks.map((y) => (
            <g key={`gy_${y}`}>
              <line
                x1={pad}
                y1={mapY(y)}
                x2={pad + plotW}
                y2={mapY(y)}
                className={y === 0 ? 'stroke-slate-500 dark:stroke-slate-400' : 'stroke-slate-200 dark:stroke-slate-700'}
                strokeWidth={y === 0 ? 1.5 : 1}
              />
              {y !== 0 && (
                <text
                  x={pad - 6}
                  y={mapY(y) + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono-math"
                >
                  {y}
                </text>
              )}
            </g>
          ))}

          {/* Curves */}
          <g clipPath={`url(#clip_${element.id})`}>
            {paths.map(
              (p) =>
                p.d && (
                  <path
                    key={p.id}
                    d={p.d}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                ),
            )}

            {/* Plotted points */}
            {element.points.map((pt, idx) => (
              <g key={`pt_${idx}`}>
                <circle
                  cx={mapX(pt.x)}
                  cy={mapY(pt.y)}
                  r={4}
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                {pt.label && (
                  <text
                    x={mapX(pt.x) + 6}
                    y={mapY(pt.y) - 6}
                    className="fill-slate-800 dark:fill-slate-100 text-[10px] font-mono-math font-semibold"
                  >
                    {pt.label}
                  </text>
                )}
              </g>
            ))}

            {/* Tangent line */}
            {tangentSegment && (
              <g>
                <line
                  x1={tangentSegment.x1}
                  y1={tangentSegment.y1}
                  x2={tangentSegment.x2}
                  y2={tangentSegment.y2}
                  stroke="#D97706"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                />
                <circle
                  cx={tangentSegment.px}
                  cy={tangentSegment.py}
                  r={4.5}
                  fill="#D97706"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              </g>
            )}
          </g>

          <rect x={pad} y={pad} width={plotW} height={plotH} fill="none" className="stroke-slate-300 dark:stroke-slate-700" strokeWidth={1} />
        </svg>
      </div>

      {interactive && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="px-3 py-2 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 space-y-1.5"
        >
          {tangentEnabled && tangentSegment && (
            <div className="flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300 font-mono-math">
              <span className="whitespace-nowrap">
                x={tangentX.toFixed(1)}, slope={tangentSegment.slope.toFixed(2)}
              </span>
              <input
                type="range"
                min={element.xMin}
                max={element.xMax}
                step={0.1}
                value={tangentX}
                onChange={(e) => onUpdate({ showTangentAt: Number(e.target.value) })}
                className="flex-1 accent-amber-600"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {element.functions.map((fn) => (
              <div
                key={fn.id}
                className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded px-2 py-0.5 text-[11px]"
              >
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: fn.color }} />
                <input
                  value={fn.expr}
                  onChange={(e) =>
                    onUpdate({
                      functions: element.functions.map((f) =>
                        f.id === fn.id ? { ...f, expr: e.target.value } : f,
                      ),
                    })
                  }
                  className="w-24 font-mono-math bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      functions: element.functions.map((f) =>
                        f.id === fn.id ? { ...f, visible: !f.visible } : f,
                      ),
                    })
                  }
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {fn.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      functions: element.functions.filter((f) => f.id !== fn.id),
                    })
                  }
                  className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newExpr}
              onChange={(e) => setNewExpr(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addFunction();
              }}
              placeholder="Plot f(x), e.g. 2x^2 - 3x + 1 or sin(x)"
              className="flex-1 text-xs font-mono-math bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={addFunction}
              className="px-2.5 py-1 bg-blue-700 text-white text-xs font-medium rounded hover:bg-blue-800 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Plot
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
