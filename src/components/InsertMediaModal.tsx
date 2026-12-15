import { useRef, useState } from 'react';
import {
  Box,
  Calculator,
  Eye,
  Film,
  Globe,
  Grid2x2,
  LineChart,
  Mic,
  Square,
  Table,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { BoardElement, Model3DKind } from '../types/board';
import { createId, evaluateMathExpr, MATH_SYMBOL_GROUPS } from '../lib/mathUtils';

interface InsertMediaModalProps {
  initialTab?: InsertTab;
  onClose: () => void;
  onInsertElement: (el: BoardElement) => void;
}

export type InsertTab =
  | 'equation'
  | 'graph'
  | 'table'
  | 'model3d'
  | 'sorting'
  | 'reveal'
  | 'media';

export function InsertMediaModal({
  initialTab = 'equation',
  onClose,
  onInsertElement,
}: InsertMediaModalProps) {
  const [tab, setTab] = useState<InsertTab>(initialTab);

  // Equation
  const [eqText, setEqText] = useState('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');

  // Graph
  const [graphTitle, setGraphTitle] = useState('Function Explorer');
  const [graphExpr, setGraphExpr] = useState('0.5*x^2 - 2*x + 1');

  // Table
  const [tableTitle, setTableTitle] = useState('Function Values');
  const [tableFormula, setTableFormula] = useState('2*x + 1');

  // 3D Model
  const [modelTitle, setModelTitle] = useState('Conic Sections Explorer');
  const [modelKind, setModelKind] = useState<Model3DKind>('conic-sections');

  // Sorting Game
  const [sortTitle, setSortTitle] = useState('Classify Functions by Family');
  const [sortCats, setSortCats] = useState('Linear, Quadratic, Exponential');
  const [sortItemsRaw, setSortItemsRaw] = useState(
    'y = 3x - 4 | Linear\ny = x² + 2x | Quadratic\ny = 2^x | Exponential\ny = -0.5x + 7 | Linear\ny = (x - 3)² | Quadratic\ny = 5(0.8)^x | Exponential',
  );

  // Reveal Card
  const [revPrompt, setRevPrompt] = useState('Solve for $x$: $2x^{2} - 8 = 0$');
  const [revAnswer, setRevAnswer] = useState('x = 2 \\text{ or } x = -2');

  // Video / Audio / Web
  const [videoTitle, setVideoTitle] = useState('Lesson Concept Video');
  const [videoUrl, setVideoUrl] = useState('https://www.youtube.com/watch?v=WUvTyaaNkzM');
  const [audioTitle, setAudioTitle] = useState('Teacher Voice Explanation');
  const [recording, setRecording] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [sortError, setSortError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [webTitle, setWebTitle] = useState('Interactive Simulation');
  const [webUrl, setWebUrl] = useState('https://phet.colorado.edu/sims/html/graphing-quadratics/latest/graphing-quadratics_all.html');

  const toggleRecording = async () => {
    setAudioError(null);
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          setRecordedAudioUrl(String(reader.result));
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch (err) {
      setAudioError(
        err instanceof Error
          ? `Microphone unavailable: ${err.message}`
          : 'Microphone access was denied or unavailable.',
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-slate-950/80 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Insert Math Tool or Interactive Activity
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-5 py-2.5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5">
          {(
            [
              { id: 'equation', label: 'Equation & Symbols', icon: Calculator },
              { id: 'graph', label: 'Graph', icon: LineChart },
              { id: 'table', label: 'Data Table', icon: Table },
              { id: 'model3d', label: '3D Model', icon: Box },
              { id: 'sorting', label: 'Sorting Game', icon: Grid2x2 },
              { id: 'reveal', label: 'Hidden Reveal', icon: Eye },
              { id: 'media', label: 'Video / Audio / Web', icon: Film },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                  tab === item.id
                    ? 'bg-blue-700 text-white'
                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'equation' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                LaTeX or Math Expression
                <input
                  value={eqText}
                  onChange={(e) => setEqText(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono-math"
                />
              </label>
              <div className="space-y-2">
                {MATH_SYMBOL_GROUPS.map((g) => (
                  <div key={g.group}>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">{g.group}</div>
                    <div className="flex flex-wrap gap-1">
                      {g.items.map((sym) => (
                        <button
                          key={sym.label}
                          type="button"
                          onClick={() => setEqText((p) => p + sym.insert)}
                          className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-xs font-mono-math text-slate-800 dark:text-slate-200"
                        >
                          {sym.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onInsertElement({
                    id: createId('eq'),
                    kind: 'equation',
                    x: 160,
                    y: 160,
                    w: 380,
                    h: 96,
                    latex: eqText,
                    plainText: eqText,
                    color: '#1D4ED8',
                    fontSize: 22,
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Add Equation to Slide
              </button>
            </div>
          )}

          {tab === 'graph' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Graph Title
                <input
                  value={graphTitle}
                  onChange={(e) => setGraphTitle(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Initial Function f(x)
                <input
                  value={graphExpr}
                  onChange={(e) => setGraphExpr(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono-math"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  onInsertElement({
                    id: createId('grp'),
                    kind: 'graph',
                    x: 140,
                    y: 140,
                    w: 460,
                    h: 340,
                    title: graphTitle,
                    functions: [
                      {
                        id: createId('fn'),
                        expr: graphExpr,
                        color: '#1D4ED8',
                        visible: true,
                      },
                    ],
                    points: [],
                    xMin: -8,
                    xMax: 8,
                    yMin: -8,
                    yMax: 8,
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Insert Interactive Graph
              </button>
            </div>
          )}

          {tab === 'table' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Table Title
                <input
                  value={tableTitle}
                  onChange={(e) => setTableTitle(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Optional Linked Formula y = f(x) (auto-computes y when x changes)
                <input
                  value={tableFormula}
                  onChange={(e) => setTableFormula(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono-math"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const sampleXs = [-2, 0, 2, 4];
                  const trimmedFormula = tableFormula.trim();
                  const initialRows = sampleXs.map((xVal) => {
                    if (!trimmedFormula) return [String(xVal), ''];
                    const yVal = evaluateMathExpr(trimmedFormula, xVal);
                    return [
                      String(xVal),
                      Number.isFinite(yVal) ? String(Number(yVal.toFixed(3))) : '',
                    ];
                  });
                  onInsertElement({
                    id: createId('tbl'),
                    kind: 'table',
                    x: 180,
                    y: 160,
                    w: 360,
                    h: 220,
                    title: tableTitle.trim() || 'Data Table',
                    headers: ['x', trimmedFormula ? `y = ${trimmedFormula}` : 'y'],
                    rows: initialRows,
                    linkedFormula: trimmedFormula || undefined,
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Insert Math Table
              </button>
            </div>
          )}

          {tab === 'model3d' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                3D Model Title
                <input
                  value={modelTitle}
                  onChange={(e) => setModelTitle(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Geometry Preset
                <select
                  value={modelKind}
                  onChange={(e) => setModelKind(e.target.value as Model3DKind)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="conic-sections">Double Cone & Cutting Plane (Conic Sections)</option>
                  <option value="tetrahedron">Tetrahedron (4 Faces)</option>
                  <option value="cube">Hexahedron / Cube (6 Faces)</option>
                  <option value="octahedron">Octahedron (8 Faces)</option>
                  <option value="dodecahedron">Dodecahedron (12 Faces)</option>
                  <option value="icosahedron">Icosahedron (20 Faces)</option>
                  <option value="cylinder-cone-sphere">Cylinder, Cone & Sphere Comparison</option>
                  <option value="surface-wave">Multivariable Surface z = sin(x)cos(y)</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  onInsertElement({
                    id: createId('m3d'),
                    kind: 'model3d',
                    x: 160,
                    y: 120,
                    w: 480,
                    h: 400,
                    title: modelTitle,
                    modelKind,
                    conicAngle: 22,
                    wireframe: false,
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Insert Interactive 3D Model
              </button>
            </div>
          )}

          {tab === 'sorting' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Activity Title
                <input
                  value={sortTitle}
                  onChange={(e) => setSortTitle(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Categories (comma separated)
                <input
                  value={sortCats}
                  onChange={(e) => setSortCats(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Cards (one per line: Card Label | Correct Category)
                <textarea
                  rows={5}
                  value={sortItemsRaw}
                  onChange={(e) => setSortItemsRaw(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono-math"
                />
              </label>
              {sortError && (
                <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                  {sortError}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  const categories = sortCats
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const items = sortItemsRaw
                    .split('\n')
                    .map((line) => line.split('|').map((s) => s.trim()))
                    .filter(([label, cat]) => label && cat)
                    .map(([label, correctCategory]) => ({
                      id: createId('si'),
                      label,
                      correctCategory,
                    }));
                  if (categories.length === 0 || items.length === 0) {
                    setSortError('Please enter at least one category and one "Card | Category" line.');
                    return;
                  }
                  setSortError(null);
                  onInsertElement({
                    id: createId('srt'),
                    kind: 'sorting',
                    x: 80,
                    y: 120,
                    w: 840,
                    h: 410,
                    title: sortTitle.trim() || 'Sorting Activity',
                    categories,
                    items,
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Insert Drag-and-Drop Sorting Activity
              </button>
            </div>
          )}

          {tab === 'reveal' && (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Question / Prompt
                <input
                  value={revPrompt}
                  onChange={(e) => setRevPrompt(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                Hidden Answer (LaTeX or Text)
                <input
                  value={revAnswer}
                  onChange={(e) => setRevAnswer(e.target.value)}
                  className="mt-1 w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono-math"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  onInsertElement({
                    id: createId('rev'),
                    kind: 'reveal',
                    x: 200,
                    y: 180,
                    w: 380,
                    h: 170,
                    prompt: revPrompt,
                    answerLatex: revAnswer,
                    answerText: revAnswer,
                    revealed: false,
                    accentColor: '#1D4ED8',
                  });
                  onClose();
                }}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg"
              >
                Insert Hidden-Reveal Card
              </button>
            </div>
          )}

          {tab === 'media' && (
            <div className="space-y-5">
              {/* Video */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  Embed Video (YouTube, Vimeo, or MP4)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    placeholder="Video title"
                    className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono-math"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onInsertElement({
                      id: createId('vid'),
                      kind: 'video',
                      x: 160,
                      y: 140,
                      w: 480,
                      h: 310,
                      title: videoTitle,
                      url: videoUrl,
                    });
                    onClose();
                  }}
                  className="px-4 py-1.5 bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-600"
                >
                  Insert Video Player
                </button>
              </div>

              {/* Audio Clip */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  Audio Clip (Record Voice Note or Upload Audio)
                </div>
                <input
                  value={audioTitle}
                  onChange={(e) => setAudioTitle(e.target.value)}
                  className="w-full bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleRecording}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 ${
                      recording
                        ? 'bg-red-600 text-white'
                        : 'bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {recording ? 'Stop Recording' : 'Record Voice Memo'}
                  </button>
                  <label className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    Upload MP3/WAV
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onloadend = () => setRecordedAudioUrl(String(reader.result));
                        reader.readAsDataURL(f);
                      }}
                    />
                  </label>
                </div>
                {audioError && (
                  <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg px-2.5 py-1.5">
                    {audioError}
                  </p>
                )}
                {recordedAudioUrl && (
                  <div className="flex items-center gap-2 pt-1">
                    <audio src={recordedAudioUrl} controls className="h-8 flex-1" />
                    <button
                      type="button"
                      onClick={() => {
                        onInsertElement({
                          id: createId('aud'),
                          kind: 'audio',
                          x: 200,
                          y: 200,
                          w: 320,
                          h: 96,
                          title: audioTitle,
                          src: recordedAudioUrl,
                        });
                        onClose();
                      }}
                      className="px-3 py-1.5 bg-blue-700 text-white text-xs font-medium rounded-lg"
                    >
                      Add Audio to Slide
                    </button>
                  </div>
                )}
              </div>

              {/* Embedded Interactive Web Page */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  Embed Interactive Web Simulation / Calculator
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    value={webTitle}
                    onChange={(e) => setWebTitle(e.target.value)}
                    className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={webUrl}
                    onChange={(e) => setWebUrl(e.target.value)}
                    className="bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono-math"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onInsertElement({
                      id: createId('web'),
                      kind: 'webframe',
                      x: 120,
                      y: 120,
                      w: 620,
                      h: 420,
                      title: webTitle,
                      url: webUrl,
                    });
                    onClose();
                  }}
                  className="px-4 py-1.5 bg-slate-900 dark:bg-blue-700 text-white text-xs font-medium rounded-lg hover:bg-slate-800 dark:hover:bg-blue-600"
                >
                  Insert Interactive Web Frame
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
