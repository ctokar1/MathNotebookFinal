import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eraser,
  ExternalLink,
  Globe,
  MonitorUp,
  MousePointerClick,
  PenLine,
  Trash2,
  X,
} from 'lucide-react';
import type { Stroke } from '../types/board';
import { createId, splitStrokeByEraser } from '../lib/mathUtils';

interface WebAnnotatorOverlayProps {
  onClose: () => void;
  onCaptureToSlide: (imageDataUrl: string, title: string) => void;
  onCaptureWebToSlide: (payload: {
    url: string;
    title: string;
    strokes: Stroke[];
    canvasWidth: number;
    canvasHeight: number;
  }) => void;
}

const PRESET_MATH_SITES = [
  { label: 'Desmos Calculator', url: 'https://www.desmos.com/calculator' },
  {
    label: 'PhET Quadratics',
    url: 'https://phet.colorado.edu/sims/html/graphing-quadratics/latest/graphing-quadratics_all.html',
  },
  { label: 'GeoGebra Classic', url: 'https://www.geogebra.org/classic' },
];

const OVERLAY_SIZES = [2, 4, 7, 12];

export function WebAnnotatorOverlay({
  onClose,
  onCaptureToSlide,
  onCaptureWebToSlide,
}: WebAnnotatorOverlayProps) {
  const [sourceMode, setSourceMode] = useState<'web' | 'screen'>('web');
  const [interactionMode, setInteractionMode] = useState<'interact' | 'annotate'>('interact');
  const [urlInput, setUrlInput] = useState(PRESET_MATH_SITES[0].url);
  const [activeUrl, setActiveUrl] = useState(PRESET_MATH_SITES[0].url);
  const [penColor, setPenColor] = useState('#DC2626');
  const [penWidth, setPenWidth] = useState(4);
  const [erasing, setErasing] = useState(false);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [screenError, setScreenError] = useState<string | null>(null);
  const [isScreenActive, setIsScreenActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activePtsRef = useRef<{ x: number; y: number }[] | null>(null);
  const isPointerDownRef = useRef(false);
  const strokesRef = useRef<Stroke[]>([]);
  strokesRef.current = strokes;

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const redrawOverlay = (list: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.floor(rect.width) || canvas.height !== Math.floor(rect.height)) {
      canvas.width = Math.floor(rect.width);
      canvas.height = Math.floor(rect.height);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const s of list) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
  };

  useEffect(() => {
    redrawOverlay(strokes);
  }, [strokes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      redrawOverlay(strokesRef.current);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const startScreenShare = async () => {
    setScreenError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      setSourceMode('screen');
      setInteractionMode('annotate');
      setIsScreenActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      stream.getVideoTracks()[0].addEventListener('ended', () => {
        setIsScreenActive(false);
      });
    } catch (err) {
      setScreenError(
        err instanceof Error
          ? err.message
          : 'Screen capture permission was cancelled or unavailable.',
      );
    }
  };

  const captureSnapshotToSlide = () => {
    const inkCanvas = canvasRef.current;
    if (!inkCanvas) return;

    if (sourceMode === 'screen' && videoRef.current && videoRef.current.videoWidth > 0) {
      const out = document.createElement('canvas');
      out.width = 1280;
      out.height = 720;
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, 1280, 720);

      // Draw video preserving aspect ratio just like object-contain
      const vw = videoRef.current.videoWidth;
      const vh = videoRef.current.videoHeight;
      const scale = Math.min(1280 / vw, 720 / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(videoRef.current, (1280 - dw) / 2, (720 - dh) / 2, dw, dh);

      const inkScale = Math.min(1280 / Math.max(inkCanvas.width, 1), 720 / Math.max(inkCanvas.height, 1));
      const idw = inkCanvas.width * inkScale;
      const idh = inkCanvas.height * inkScale;
      ctx.drawImage(inkCanvas, (1280 - idw) / 2, (720 - idh) / 2, idw, idh);

      const dataUrl = out.toDataURL('image/jpeg', 0.85);
      onCaptureToSlide(dataUrl, 'Annotated App Capture');
      onClose();
      return;
    }

    // Website mode: embed the live site frame AND map all overlay strokes directly on top of it
    const matchedPreset = PRESET_MATH_SITES.find((p) => p.url === activeUrl);
    onCaptureWebToSlide({
      url: activeUrl,
      title: matchedPreset?.label || activeUrl.replace(/^https?:\/\//i, '').split('/')[0] || 'Embedded Math Site',
      strokes,
      canvasWidth: Math.max(inkCanvas.width, 1),
      canvasHeight: Math.max(inkCanvas.height, 1),
    });
    onClose();
  };

  const normalizeUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return activeUrl;
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex flex-col p-3 md:p-5">
      <div className="flex-1 bg-white dark:bg-slate-900 rounded-xl overflow-hidden shadow-2xl flex flex-col border border-slate-300 dark:border-slate-700">
        {/* Top Control Bar */}
        <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <img
                src="/icon-192.png"
                alt=""
                aria-hidden="true"
                className="w-5 h-5 rounded-[22%] shrink-0"
              />
              <span className="text-sm font-semibold whitespace-nowrap">InkOver Live App &amp; Web</span>
            </div>

            {/* Primary Mode Switch: Interact vs Annotate */}
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 text-xs border border-slate-700">
              <button
                type="button"
                onClick={() => setInteractionMode('interact')}
                className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  interactionMode === 'interact'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MousePointerClick className="w-3.5 h-3.5" />
                Interact with Site
              </button>
              <button
                type="button"
                onClick={() => setInteractionMode('annotate')}
                className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  interactionMode === 'annotate'
                    ? 'bg-[#155DFC] text-white shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <PenLine className="w-3.5 h-3.5" />
                Annotate Over Site
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 max-w-xl">
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setSourceMode('web')}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  sourceMode === 'web' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Website
              </button>
              <button
                type="button"
                onClick={startScreenShare}
                className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 ${
                  sourceMode === 'screen' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <MonitorUp className="w-3.5 h-3.5" />
                Share App / Tab
              </button>
            </div>

            {sourceMode === 'web' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = normalizeUrl(urlInput);
                  setUrlInput(next);
                  setActiveUrl(next);
                }}
                className="flex-1 flex items-center gap-1.5"
              >
                <input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="flex-1 bg-slate-800 border border-slate-700 rounded px-2.5 py-1 text-xs text-white focus:outline-none focus:border-sky-500"
                  placeholder="https://www.desmos.com/calculator"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 rounded text-xs font-medium"
                >
                  Go
                </button>
              </form>
            )}
          </div>

          {/* Ink Controls */}
          <div className="flex items-center gap-2">
            {['#DC2626', '#1D4ED8', '#059669', '#D97706', '#0F172A'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setErasing(false);
                  setInteractionMode('annotate');
                  setPenColor(c);
                }}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border-2 ${
                  !erasing && penColor === c ? 'border-white scale-110' : 'border-transparent'
                }`}
                title={`Ink color ${c}`}
              />
            ))}

            {/* Discrete Pen Sizes */}
            <div className="flex items-center gap-1 bg-slate-800 rounded-lg px-1.5 py-1">
              {OVERLAY_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => {
                    setErasing(false);
                    setInteractionMode('annotate');
                    setPenWidth(sz);
                  }}
                  className={`w-6 h-6 rounded flex items-center justify-center ${
                    !erasing && penWidth === sz ? 'bg-[#155DFC]' : 'hover:bg-slate-700'
                  }`}
                  title={`Pen size ${sz}px`}
                >
                  <span
                    className="rounded-full bg-white"
                    style={{ width: Math.min(12, sz + 2), height: Math.min(12, sz + 2) }}
                  />
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setErasing(!erasing);
                setInteractionMode('annotate');
              }}
              className={`p-1.5 rounded ${
                erasing ? 'bg-red-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
              title="Toggle Eraser"
            >
              <Eraser className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStrokes([])}
              className="p-1.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700"
              title="Clear Overlay Ink"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={captureSnapshotToSlide}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              Save to Slide
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-bar with presets & clear mode hint */}
        {sourceMode === 'web' && (
          <div className="px-4 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">Math Sites:</span>
            {PRESET_MATH_SITES.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setUrlInput(s.url);
                  setActiveUrl(s.url);
                }}
                className={`px-2 py-0.5 border rounded text-xs ${
                  activeUrl === s.url
                    ? 'bg-blue-50 dark:bg-blue-950/70 border-blue-500 text-blue-800 dark:text-blue-200 font-medium'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-blue-400'
                }`}
              >
                {s.label}
              </button>
            ))}
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2 py-0.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
              title="If a site blocks embedding, open it in a tab and click Share App / Tab above"
            >
              <ExternalLink className="w-3 h-3" />
              Open in Tab
            </a>
            <span
              className={`ml-auto text-[11px] font-medium ${
                interactionMode === 'interact' ? 'text-emerald-700 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-400'
              }`}
            >
              {interactionMode === 'interact'
                ? 'Site Interaction Active — Click, scroll & type inside the page (switch to Annotate Over Site to draw)'
                : 'Annotation Active — Draw over the page (switch to Interact with Site to click buttons)'}
            </span>
          </div>
        )}

        {/* Content + Pass-Through / Active Ink Layer */}
        <div className="relative flex-1 bg-slate-100 dark:bg-slate-950 overflow-hidden">
          {sourceMode === 'web' ? (
            <iframe
              src={activeUrl}
              title="External Math Tool"
              className="w-full h-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            />
          ) : (
            <div className="w-full h-full bg-slate-950 flex items-center justify-center">
              {isScreenActive ? (
                <video ref={videoRef} autoPlay playsInline className="w-full h-full object-contain" />
              ) : (
                <div className="text-center text-slate-300 p-6 max-w-md">
                  <p className="text-sm font-medium mb-2">
                    {screenError ||
                      'Share any open browser tab, PDF viewer, or desktop app to annotate over it.'}
                  </p>
                  <button
                    type="button"
                    onClick={startScreenShare}
                    className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg"
                  >
                    Select Window or Tab
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Annotation Canvas: pointer-events-none in Interact mode so clicks pass right through to the site! */}
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              if (interactionMode !== 'annotate') return;
              isPointerDownRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              const rect = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - rect.left;
              const y = e.clientY - rect.top;
              if (erasing) {
                setStrokes((prev) =>
                  prev.flatMap((s) => splitStrokeByEraser(s, x, y, 18).strokes),
                );
                return;
              }
              activePtsRef.current = [{ x, y }];
            }}
            onPointerMove={(e) => {
              if (interactionMode !== 'annotate' || !isPointerDownRef.current) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - rect.left;
              const y = e.clientY - rect.top;
              if (erasing) {
                setStrokes((prev) =>
                  prev.flatMap((s) => splitStrokeByEraser(s, x, y, 18).strokes),
                );
                return;
              }
              if (!activePtsRef.current) return;
              activePtsRef.current.push({ x, y });
              const ctx = canvasRef.current?.getContext('2d');
              if (ctx && activePtsRef.current.length >= 2) {
                const pts = activePtsRef.current;
                ctx.strokeStyle = penColor;
                ctx.lineWidth = penWidth;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(pts[pts.length - 2].x, pts[pts.length - 2].y);
                ctx.lineTo(x, y);
                ctx.stroke();
              }
            }}
            onPointerUp={() => {
              isPointerDownRef.current = false;
              if (!activePtsRef.current || activePtsRef.current.length < 2) {
                activePtsRef.current = null;
                return;
              }
              const pts = activePtsRef.current.map((p, idx) => ({ ...p, p: 0.5, t: idx }));
              activePtsRef.current = null;
              setStrokes((prev) => [
                ...prev,
                {
                  id: createId('ovr'),
                  penType: 'ballpoint',
                  color: penColor,
                  width: penWidth,
                  opacity: 1,
                  points: pts,
                  createdAt: Date.now(),
                },
              ]);
            }}
            onPointerCancel={() => {
              isPointerDownRef.current = false;
              activePtsRef.current = null;
            }}
            className={`board-surface absolute inset-0 w-full h-full z-10 ${
              interactionMode === 'annotate'
                ? 'pointer-events-auto cursor-crosshair'
                : 'pointer-events-none'
            }`}
          />
        </div>
      </div>
    </div>
  );
}
