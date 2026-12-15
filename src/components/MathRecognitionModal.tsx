import { Calculator, Eye, LineChart, Loader2, Sparkles, Type, Wand2, X } from 'lucide-react';
import type { MathRecognitionResult } from '../types/board';
import { MathRenderer, RichMathText } from './MathRenderer';

interface MathRecognitionModalProps {
  loading: boolean;
  error: string | null;
  result: MathRecognitionResult | null;
  previewDataUrl: string | null;
  hasSelectedStrokes?: boolean;
  onClose: () => void;
  onInsertEquation: (res: MathRecognitionResult) => void;
  onReplaceWithEquation?: (res: MathRecognitionResult) => void;
  onInsertRevealCard: (res: MathRecognitionResult) => void;
  onInsertGraph: (expr: string) => void;
  onInsertText: (text: string) => void;
  onReplaceWithText?: (text: string) => void;
}

export function MathRecognitionModal({
  loading,
  error,
  result,
  previewDataUrl,
  hasSelectedStrokes = false,
  onClose,
  onInsertEquation,
  onReplaceWithEquation,
  onInsertRevealCard,
  onInsertGraph,
  onInsertText,
  onReplaceWithText,
}: MathRecognitionModalProps) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-blue-700" />
            <h3 className="text-base font-semibold text-slate-900">
              {hasSelectedStrokes
                ? 'Selected Annotation → Math Type'
                : 'Handwriting & Math Equation Recognition'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {previewDataUrl && (
            <div className="border border-slate-200 rounded-xl bg-slate-50 p-3 flex justify-center">
              <img
                src={previewDataUrl}
                alt="Handwritten selection preview"
                className="max-h-40 object-contain"
              />
            </div>
          )}

          {loading && (
            <div className="py-10 flex flex-col items-center gap-2.5 text-base text-slate-600">
              <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
              <span>Analyzing handwritten strokes and converting to math type...</span>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          {result && !loading && (
            <div className="space-y-4">
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-2">
                <div className="text-xs font-medium text-slate-500 capitalize">
                  Detected {result.category}
                </div>
                <div className="text-2xl text-slate-900">
                  <MathRenderer latex={result.latex || result.recognizedText} />
                </div>
                <div className="text-sm font-mono-math text-slate-500">
                  Typed: {result.recognizedText}
                </div>
              </div>

              {result.isSolvable && result.solution && (
                <div className="border border-emerald-200 bg-emerald-50/70 rounded-xl p-4 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-emerald-800 mb-1">Solution</div>
                    <div className="text-lg font-semibold text-emerald-950">
                      <RichMathText text={result.solution} preferMath />
                    </div>
                  </div>
                  {result.steps?.length > 0 && (
                    <div className="pt-2 border-t border-emerald-200/70 space-y-2">
                      <div className="text-xs font-semibold text-slate-600">Step-by-Step Guide</div>
                      <ol className="space-y-2">
                        {result.steps.map((st, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-800">
                            <span className="mt-1 w-5 h-5 rounded-full bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div className="flex-1 min-w-0">
                              <RichMathText text={st} />
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {onReplaceWithEquation && (
                  <button
                    type="button"
                    onClick={() => {
                      onReplaceWithEquation(result);
                      onClose();
                    }}
                    className="px-4 py-3 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <Wand2 className="w-4.5 h-4.5" />
                    {hasSelectedStrokes ? 'Turn Selected Ink into Math Type' : 'Replace Ink with Math Type'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onInsertEquation(result);
                    onClose();
                  }}
                  className={`px-4 py-3 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 ${
                    onReplaceWithEquation
                      ? 'border border-slate-300 hover:bg-slate-50 text-slate-800'
                      : 'bg-blue-700 hover:bg-blue-800 text-white'
                  }`}
                >
                  <Calculator className="w-4.5 h-4.5" />
                  Keep Ink & Add Equation Card
                </button>
                {onReplaceWithText ? (
                  <button
                    type="button"
                    onClick={() => {
                      onReplaceWithText(result.recognizedText);
                      onClose();
                    }}
                    className="px-4 py-3 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <Type className="w-4.5 h-4.5" />
                    {hasSelectedStrokes ? 'Turn Selected Ink into Text' : 'Replace Ink with Typed Text'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onInsertText(result.recognizedText);
                      onClose();
                    }}
                    className="px-4 py-3 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <Type className="w-4.5 h-4.5" />
                    Convert to Typed Text
                  </button>
                )}
                {result.isSolvable && result.solution && (
                  <button
                    type="button"
                    onClick={() => {
                      onInsertRevealCard(result);
                      onClose();
                    }}
                    className="px-4 py-3 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <Eye className="w-4.5 h-4.5 text-emerald-700" />
                    Insert as Hidden-Reveal Card
                  </button>
                )}
                {result.graphExpression && (
                  <button
                    type="button"
                    onClick={() => {
                      onInsertGraph(result.graphExpression);
                      onClose();
                    }}
                    className="px-4 py-3 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <LineChart className="w-4.5 h-4.5 text-sky-700" />
                    Plot on Interactive Graph
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
