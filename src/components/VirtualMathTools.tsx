import { useRef, useState } from 'react';
import { Compass, Pencil, RotateCw, Ruler, X } from 'lucide-react';

export interface ActiveMathToolState {
  ruler: boolean;
  protractor: boolean;
  compass: boolean;
}

interface VirtualMathToolsProps {
  activeTools: ActiveMathToolState;
  onCloseTool: (tool: keyof ActiveMathToolState) => void;
  onStampLine?: (x1: number, y1: number, x2: number, y2: number) => void;
  onStampAngle?: (vx: number, vy: number, baseAngleDeg: number, measureDeg: number) => void;
  onStampCompassArc?: (cx: number, cy: number, radius: number) => void;
}

const COMPASS_PRESETS = [45, 75, 110, 150, 190];

export function VirtualMathTools({
  activeTools,
  onCloseTool,
  onStampLine,
  onStampAngle,
  onStampCompassArc,
}: VirtualMathToolsProps) {
  const [rulerPos, setRulerPos] = useState({ x: 220, y: 260, angle: 0 });
  const [protPos, setProtPos] = useState({ x: 480, y: 200, angle: 0, measureDeg: 45 });
  const [compPos, setCompPos] = useState({ x: 380, y: 360, radius: 110 });

  const dragRef = useRef<{
    target: 'ruler' | 'protractor' | 'compass';
    mode: 'move' | 'rotate' | 'measure';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origAngle: number;
    origMeasure: number;
  } | null>(null);

  const handleGlobalPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.target === 'ruler') {
      if (d.mode === 'move') setRulerPos((p) => ({ ...p, x: d.origX + dx, y: d.origY + dy }));
      else setRulerPos((p) => ({ ...p, angle: Math.round(d.origAngle + dx * 0.45) }));
    } else if (d.target === 'protractor') {
      if (d.mode === 'move') {
        setProtPos((p) => ({ ...p, x: d.origX + dx, y: d.origY + dy }));
      } else if (d.mode === 'rotate') {
        setProtPos((p) => ({ ...p, angle: Math.round(d.origAngle + dx * 0.45) }));
      } else if (d.mode === 'measure') {
        // Compute angle from protractor vertex center in screen coords
        const vx = d.origX + 150;
        const vy = d.origY + 150;
        const rawRad = Math.atan2(vy - e.clientY, e.clientX - vx);
        let deg = (((rawRad * 180) / Math.PI + d.origAngle) % 360 + 360) % 360;
        // Protractor measures 0 (right) to 180 (left)
        if (deg > 180 && deg < 270) deg = 180;
        else if (deg >= 270) deg = 0;
        setProtPos((p) => ({ ...p, measureDeg: Math.round(deg) }));
      }
    } else if (d.target === 'compass') {
      if (d.mode === 'move') setCompPos((p) => ({ ...p, x: d.origX + dx, y: d.origY + dy }));
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const stampRulerLine = () => {
    if (!onStampLine) return;
    const cx = rulerPos.x + 230;
    const cy = rulerPos.y + 34;
    const rad = (rulerPos.angle * Math.PI) / 180;
    // Top edge of the 460x68 ruler is offset -34px in local Y
    const topMidX = cx + 34 * Math.sin(rad);
    const topMidY = cy - 34 * Math.cos(rad);
    const halfLen = 220;
    const x1 = topMidX - halfLen * Math.cos(rad);
    const y1 = topMidY - halfLen * Math.sin(rad);
    const x2 = topMidX + halfLen * Math.cos(rad);
    const y2 = topMidY + halfLen * Math.sin(rad);
    onStampLine(x1, y1, x2, y2);
  };

  const hasAny = activeTools.ruler || activeTools.protractor || activeTools.compass;
  if (!hasAny) return null;

  const measureRad = (protPos.measureDeg * Math.PI) / 180;
  const rayX = 150 + Math.cos(measureRad) * 136;
  const rayY = 150 - Math.sin(measureRad) * 136;

  return (
    <div
      onPointerMove={handleGlobalPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className="pointer-events-none fixed inset-0 z-30"
    >
      {/* Virtual Ruler */}
      {activeTools.ruler && (
        <div
          style={{
            left: rulerPos.x,
            top: rulerPos.y,
            transform: `rotate(${rulerPos.angle}deg)`,
          }}
          className="pointer-events-auto absolute w-[460px] h-[68px] bg-amber-100/95 border-2 border-amber-700/80 rounded-md shadow-lg cursor-move flex flex-col justify-between select-none"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragRef.current = {
              target: 'ruler',
              mode: 'move',
              startX: e.clientX,
              startY: e.clientY,
              origX: rulerPos.x,
              origY: rulerPos.y,
              origAngle: rulerPos.angle,
              origMeasure: 0,
            };
          }}
        >
          <div className="flex justify-between px-2 pt-0.5 pointer-events-none">
            {Array.from({ length: 41 }).map((_, i) => (
              <div key={i} className="flex flex-col items-center">
                <div
                  className={`w-[1px] bg-amber-900 ${
                    i % 5 === 0 ? 'h-4' : i % 2 === 0 ? 'h-2.5' : 'h-1.5'
                  }`}
                />
                {i % 5 === 0 && (
                  <span className="text-[9px] font-mono-math text-amber-950">{i / 2}</span>
                )}
              </div>
            ))}
          </div>
          <div className="px-2 pb-1 flex items-center justify-between gap-1 text-[11px] font-mono-math text-amber-950">
            <span className="inline-flex items-center gap-1 font-semibold">
              <Ruler className="w-3.5 h-3.5" />
              {rulerPos.angle}°
            </span>
            <div className="flex items-center gap-1">
              {[0, 30, 45, 90].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setRulerPos((p) => ({ ...p, angle: deg }))}
                  className="px-1.5 py-0.5 bg-amber-200/80 hover:bg-amber-300 rounded text-[10px]"
                >
                  {deg}°
                </button>
              ))}
              {onStampLine && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={stampRulerLine}
                  className="px-2 py-0.5 bg-blue-700 hover:bg-blue-800 text-white rounded text-[10px] font-sans font-semibold inline-flex items-center gap-1"
                  title="Draw a straight line along the ruler's top edge"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  Draw Line
                </button>
              )}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  dragRef.current = {
                    target: 'ruler',
                    mode: 'rotate',
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: rulerPos.x,
                    origY: rulerPos.y,
                    origAngle: rulerPos.angle,
                    origMeasure: 0,
                  };
                }}
                className="px-1.5 py-0.5 bg-amber-300 hover:bg-amber-400 rounded text-amber-950 inline-flex items-center gap-1 cursor-ew-resize"
                title="Drag left/right to rotate"
              >
                <RotateCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onCloseTool('ruler')}
                className="p-0.5 hover:bg-amber-300 rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Virtual Protractor with Interactive Angle Arm */}
      {activeTools.protractor && (
        <div
          style={{
            left: protPos.x,
            top: protPos.y,
            transform: `rotate(${protPos.angle}deg)`,
            transformOrigin: '150px 150px',
          }}
          className="pointer-events-auto absolute w-[300px] h-[190px] cursor-move select-none"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragRef.current = {
              target: 'protractor',
              mode: 'move',
              startX: e.clientX,
              startY: e.clientY,
              origX: protPos.x,
              origY: protPos.y,
              origAngle: protPos.angle,
              origMeasure: protPos.measureDeg,
            };
          }}
        >
          <svg viewBox="0 0 300 165" className="w-full h-[165px] drop-shadow-md overflow-visible">
            <path
              d="M 10 150 A 140 140 0 0 1 290 150 Z"
              fill="rgba(224, 242, 254, 0.78)"
              stroke="#0369A1"
              strokeWidth="2"
            />
            {Array.from({ length: 37 }).map((_, idx) => {
              const deg = idx * 5;
              const rad = (deg * Math.PI) / 180;
              const rOuter = 140;
              const rInner = deg % 30 === 0 ? 118 : deg % 10 === 0 ? 126 : 132;
              const x1 = 150 + Math.cos(rad) * rOuter;
              const y1 = 150 - Math.sin(rad) * rOuter;
              const x2 = 150 + Math.cos(rad) * rInner;
              const y2 = 150 - Math.sin(rad) * rInner;
              return (
                <g key={deg}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#0C4A6E"
                    strokeWidth={deg % 30 === 0 ? 1.5 : 0.8}
                  />
                  {deg % 30 === 0 && (
                    <text
                      x={150 + Math.cos(rad) * 102}
                      y={150 - Math.sin(rad) * 102 + 3}
                      textAnchor="middle"
                      className="fill-sky-950 text-[9px] font-mono-math font-semibold"
                    >
                      {deg}°
                    </text>
                  )}
                </g>
              );
            })}

            {/* Base 0-degree reference ray */}
            <line x1="150" y1="150" x2="290" y2="150" stroke="#0369A1" strokeWidth="2" />
            {/* Interactive Measured Angle Ray */}
            <line
              x1="150"
              y1="150"
              x2={rayX}
              y2={rayY}
              stroke="#DC2626"
              strokeWidth="2.5"
            />
            <circle cx="150" cy="150" r="4.5" fill="#0369A1" />
            {/* Draggable Tip Handle for measuring angle */}
            <circle
              cx={rayX}
              cy={rayY}
              r="9"
              fill="#DC2626"
              stroke="#FFFFFF"
              strokeWidth="2"
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as unknown as HTMLElement).setPointerCapture(e.pointerId);
                dragRef.current = {
                  target: 'protractor',
                  mode: 'measure',
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: protPos.x,
                  origY: protPos.y,
                  origAngle: protPos.angle,
                  origMeasure: protPos.measureDeg,
                };
              }}
            />
          </svg>

          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="bg-white border border-sky-300 rounded-lg shadow px-2 py-1 flex items-center justify-between gap-1.5 text-[11px] font-mono-math text-sky-950"
          >
            <span className="font-semibold text-red-700">∠ {protPos.measureDeg}°</span>
            <div className="flex items-center gap-1">
              {onStampAngle && (
                <button
                  type="button"
                  onClick={() =>
                    onStampAngle(
                      protPos.x + 150,
                      protPos.y + 150,
                      protPos.angle,
                      protPos.measureDeg,
                    )
                  }
                  className="px-2 py-0.5 bg-blue-700 hover:bg-blue-800 text-white rounded text-[10px] font-sans font-semibold"
                >
                  Stamp Angle
                </button>
              )}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  dragRef.current = {
                    target: 'protractor',
                    mode: 'rotate',
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: protPos.x,
                    origY: protPos.y,
                    origAngle: protPos.angle,
                    origMeasure: protPos.measureDeg,
                  };
                }}
                className="px-1.5 py-0.5 bg-sky-100 hover:bg-sky-200 rounded cursor-ew-resize"
                title="Drag left/right to rotate protractor"
              >
                <RotateCw className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onCloseTool('protractor')}
                className="p-0.5 hover:bg-sky-200 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Virtual Compass */}
      {activeTools.compass && (
        <div
          style={{
            left: compPos.x - compPos.radius,
            top: compPos.y - compPos.radius,
            width: compPos.radius * 2,
            height: compPos.radius * 2,
          }}
          className="pointer-events-auto absolute rounded-full border-2 border-dashed border-blue-600/80 bg-blue-50/15 flex items-center justify-center cursor-move select-none"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            dragRef.current = {
              target: 'compass',
              mode: 'move',
              startX: e.clientX,
              startY: e.clientY,
              origX: compPos.x,
              origY: compPos.y,
              origAngle: 0,
              origMeasure: 0,
            };
          }}
        >
          <div className="w-2.5 h-2.5 rounded-full bg-blue-700" />
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute -bottom-11 left-1/2 -translate-x-1/2 bg-white border border-slate-300 rounded-xl shadow-md px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5 text-blue-700" />
            {COMPASS_PRESETS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setCompPos((p) => ({ ...p, radius: r }))}
                className={`px-1.5 py-0.5 rounded font-mono-math text-[10px] ${
                  compPos.radius === r
                    ? 'bg-blue-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {r}
              </button>
            ))}
            {onStampCompassArc && (
              <button
                type="button"
                onClick={() => onStampCompassArc(compPos.x, compPos.y, compPos.radius)}
                className="px-2 py-0.5 bg-blue-700 text-white rounded hover:bg-blue-800 font-medium"
              >
                Draw Circle
              </button>
            )}
            <button
              type="button"
              onClick={() => onCloseTool('compass')}
              className="p-0.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
