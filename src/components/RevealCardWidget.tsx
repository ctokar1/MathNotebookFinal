import { Eye, EyeOff } from 'lucide-react';
import type { RevealCardElement } from '../types/board';
import { MathRenderer, RichMathText } from './MathRenderer';

interface RevealCardWidgetProps {
  element: RevealCardElement;
  onUpdate: (patch: Partial<RevealCardElement>) => void;
}

export function RevealCardWidget({ element, onUpdate }: RevealCardWidgetProps) {
  return (
    <div className="w-full h-full bg-white border border-slate-300 rounded-xl shadow-sm flex flex-col overflow-hidden">
      <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">Hidden-Reveal Check</span>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onUpdate({ revealed: !element.revealed })}
          className="px-2.5 py-1 text-xs font-medium rounded-md bg-blue-700 text-white hover:bg-blue-800 inline-flex items-center gap-1.5 transition-colors"
        >
          {element.revealed ? (
            <>
              <EyeOff className="w-3.5 h-3.5" />
              Hide Answer
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" />
              Reveal Answer
            </>
          )}
        </button>
      </div>

      <div className="flex-1 p-3.5 flex flex-col justify-between gap-2 overflow-auto">
        <div className="text-sm font-medium text-slate-800 leading-snug">
          <RichMathText text={element.prompt} />
        </div>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onUpdate({ revealed: !element.revealed })}
          className={`w-full rounded-lg border p-3 text-left transition-all ${
            element.revealed
              ? 'bg-emerald-50/70 border-emerald-300 text-emerald-950'
              : 'bg-slate-900 border-slate-800 text-slate-100 hover:bg-slate-800'
          }`}
        >
          {element.revealed ? (
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-emerald-700">Revealed Solution</div>
              <div className="text-base">
                {element.answerLatex ? (
                  <MathRenderer latex={element.answerLatex} />
                ) : (
                  <RichMathText text={element.answerText} preferMath />
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 py-1 text-xs font-medium text-slate-200">
              <Eye className="w-4 h-4" />
              <span>Tap to reveal worked answer</span>
            </div>
          )}
        </button>
      </div>
    </div>
  );
}
