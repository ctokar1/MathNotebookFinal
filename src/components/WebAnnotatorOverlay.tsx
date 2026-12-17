import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eraser,
  ExternalLink,
  GripHorizontal,
  Maximize2,
  MonitorUp,
  MousePointerClick,
  PanelLeft,
  PanelRight,
  PenLine,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { Stroke } from '../types/board';
import { createId, splitStrokeByEraser } from '../lib/mathUtils';
import { InkOverIcon } from './InkOverLogo';

export type InkOverDockSide = 'left' | 'right';

export interface InkOverLoadRequest {
  url: string;
  title?: string;
  nonce: number;
}

interface WebAnnotatorOverlayProps {
  layoutMode: 'overlay' | 'docked';
  dockSide: InkOverDockSide;
  isResizingSplit?: boolean;
  externalLoadRequest?: InkOverLoadRequest | null;
  onActiveUrlChange?: (url: string) => void;
  onDockToMargin: (side: InkOverDockSide) => void;
  onUndockToOverlay: () => void;
  onDragHoverMarginChange?: (hoveringSide: InkOverDockSide | null) => void;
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
  { label: 'Desmos Calculator', shortLabel: 'Desmos', url: 'https://www.desmos.com/calculator' },
  {
    label: 'PhET Quadratics',
    shortLabel: 'PhET',
    url: 'https://phet.colorado.edu/sims/html/graphing-quadratics/latest/graphing-quadratics_all.html',
  },
  { label: 'GeoGebra Classic', shortLabel: 'GeoGebra', url: 'https://www.geogebra.org/classic' },
];

const OVERLAY_SIZES = [2, 4, 7, 12];

export function WebAnnotatorOverlay({
  layoutMode,
  dockSide,
  isResizingSplit = false,
  externalLoadRequest = null,
  onActiveUrlChange,
  onDockToMargin,
  onUndockToOverlay,
  onDragHoverMarginChange,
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
  const [showToolsPopover, setShowToolsPopover] = useState(false);
  const [headerDragOffset, setHeaderDragOffset] = useState<{ dx: number; dy: number } | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activePtsRef = useRef<{ x: number; y: number }[] | null>(null);
  const isPointerDownRef = useRef(false);
  const strokesRef = useRef<Stroke[]>([]);
  strokesRef.current = strokes;

  useEffect(() => {
    if (!externalLoadRequest?.url) return;
    setSourceMode('web');
    setInteractionMode('interact');
    setUrlInput(externalLoadRequest.url);
    setActiveUrl(externalLoadRequest.url);
  }, [externalLoadRequest?.nonce, externalLoadRequest?.url]);

  useEffect(() => {
    onActiveUrlChange?.(activeUrl);
  }, [activeUrl, onActiveUrlChange]);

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

  const handleHeaderDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, select, form')) return;

    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;

    const getHoverSide = (clientX: number, _dx: number): InkOverDockSide | null => {
      const edgeZone = Math.min(96, Math.max(48, window.innerWidth * 0.08));
      if (layoutMode === 'overlay') {
        if (clientX <= edgeZone) return 'left';
        if (clientX >= window.innerWidth - edgeZone) return 'right';
        return null;
      }
      if (dockSide === 'left' && clientX >= window.innerWidth - edgeZone) return 'right';
      if (dockSide === 'right' && clientX <= edgeZone) return 'left';
      return null;
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 8) {
        dragging = true;
      }
      if (!dragging) return;

      setHeaderDragOffset({ dx, dy });
      onDragHoverMarginChange?.(getHoverSide(ev.clientX, dx));
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      onDragHoverMarginChange?.(null);
      setHeaderDragOffset(null);

      if (!dragging) return;
      const dx = ev.clientX - startX;
      const hoverSide = getHoverSide(ev.clientX, dx);
      if (layoutMode === 'overlay') {
        if (hoverSide) {
          onDockToMargin(hoverSide);
        }
      } else if (layoutMode === 'docked') {
        if (hoverSide && hoverSide !== dockSide) {
          onDockToMargin(hoverSide);
        } else if (
          (dockSide === 'right' && (dx < -130 || ev.clientX < window.innerWidth * 0.45)) ||
          (dockSide === 'left' && (dx > 130 || ev.clientX > window.innerWidth * 0.55))
        ) {
          onUndockToOverlay();
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const isDocked = layoutMode === 'docked';

  return (
    <div
      style={
        headerDragOffset && !isDocked
          ? {
              transform: `translate3d(${headerDragOffset.dx * 0.35}px, ${headerDragOffset.dy * 0.25}px, 0) scale(${
                Math.abs(headerDragOffset.dx) > 100 ? 0.96 : 1
              })`,
              transition: 'none',
            }
          : undefined
      }
      className={`relative flex-1 bg-white dark:bg-slate-900 flex flex-col overflow-hidden ${
        isDocked
          ? 'h-full w-full'
          : 'rounded-xl shadow-2xl border border-slate-300 dark:border-slate-700'
      }`}
    >
      {/* Single-Row Top Control Bar (Drag handle to dock left/right or pop out) */}
      <div
        onPointerDown={handleHeaderDragStart}
        className={`bg-slate-900 text-white select-none cursor-grab active:cursor-grabbing flex items-center justify-between gap-2 shrink-0 ${
          isDocked ? 'px-2 py-1.5' : 'px-3.5 py-2'
        }`}
        title={
          isDocked
            ? 'Drag toward the center to expand, toward the opposite edge to switch margins, or use the split divider to resize'
            : 'Drag toward the left or right margin to dock as an adjustable split window'
        }
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
          <InkOverIcon className="w-5 h-5 shrink-0" />
          <span className="text-xs sm:text-sm font-semibold whitespace-nowrap truncate">
            {isDocked ? 'InkOver' : 'InkOver Live App & Web'}
          </span>
        </div>

        {/* Primary Mode Switch: Interact vs Annotate vs Eraser */}
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5 text-xs border border-slate-700 shrink-0">
          <button
            type="button"
            onClick={() => setInteractionMode('interact')}
            className={`px-2 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              interactionMode === 'interact'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
            title="Interact with the website/app underneath"
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>{isDocked ? 'Interact' : 'Interact with Site'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErasing(false);
              setInteractionMode('annotate');
            }}
            className={`px-2 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              interactionMode === 'annotate' && !erasing
                ? 'bg-[#155DFC] text-white shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
            title="Draw ink independently on the InkOver panel"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>{isDocked ? 'Annotate' : 'Annotate Over Site'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErasing(true);
              setInteractionMode('annotate');
            }}
            className={`px-1.5 sm:px-2 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
              interactionMode === 'annotate' && erasing
                ? 'bg-red-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
            title="Quick switch to InkOver Eraser"
            aria-label="InkOver Eraser"
          >
            <Eraser className="w-3.5 h-3.5" />
            {!isDocked && <span>Erase</span>}
          </button>
        </div>

        {/* Compact Window, Save & Tools Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowToolsPopover((v) => !v)}
            className={`p-1.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors ${
              showToolsPopover
                ? 'bg-[#155DFC] text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
            title="Site URL, Presets & Ink Settings"
            aria-label="Site URL, Presets & Ink Settings"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {!isDocked && <span className="hidden md:inline">Site &amp; Ink</span>}
          </button>

          <button
            type="button"
            onClick={captureSnapshotToSlide}
            className={`bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 shrink-0 ${
              isDocked ? 'p-1.5' : 'px-2.5 py-1.5'
            }`}
            title="Save InkOver to current slide"
            aria-label="Save InkOver to current slide"
          >
            <Camera className="w-3.5 h-3.5" />
            {!isDocked && <span className="hidden sm:inline">Save to Slide</span>}
          </button>

          {isDocked ? (
            <>
              <button
                type="button"
                onClick={() => onDockToMargin(dockSide === 'left' ? 'right' : 'left')}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
                title={dockSide === 'left' ? 'Move InkOver to Right Margin' : 'Move InkOver to Left Margin'}
                aria-label={dockSide === 'left' ? 'Move InkOver to Right Margin' : 'Move InkOver to Left Margin'}
              >
                {dockSide === 'left' ? (
                  <PanelRight className="w-3.5 h-3.5" />
                ) : (
                  <PanelLeft className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={onUndockToOverlay}
                className="p-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
                title="Expand InkOver to Full Overlay"
                aria-label="Expand InkOver"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onDockToMargin('left')}
                className="px-2 py-1.5 bg-slate-800 hover:bg-[#155DFC] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 border border-slate-700"
                title="Dock InkOver into left-side adjustable split window"
              >
                <PanelLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Left</span>
              </button>
              <button
                type="button"
                onClick={() => onDockToMargin('right')}
                className="px-2 py-1.5 bg-[#155DFC] hover:bg-[#0F4CE0] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                title="Dock InkOver into right-side adjustable split window"
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Right</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 bg-slate-800 hover:bg-rose-600 rounded-lg text-slate-200"
            title="Close InkOver"
            aria-label="Close InkOver"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Site URL, Presets & Ink Settings Popover (keeps main view clutter-free) */}
      {showToolsPopover && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-11 right-2.5 z-40 w-[330px] max-w-[calc(100%-1.25rem)] bg-slate-900 text-white border border-slate-700 rounded-xl shadow-2xl p-3 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">Source &amp; URL</span>
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
              <button
                type="button"
                onClick={() => setSourceMode('web')}
                className={`px-2 py-1 rounded-md font-medium ${
                  sourceMode === 'web' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                Web
              </button>
              <button
                type="button"
                onClick={() => {
                  startScreenShare();
                  setShowToolsPopover(false);
                }}
                className={`px-2 py-1 rounded-md font-medium inline-flex items-center gap-1 ${
                  sourceMode === 'screen' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
                title="Share App / Tab"
              >
                <MonitorUp className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
            </div>
          </div>

          {sourceMode === 'web' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = normalizeUrl(urlInput);
                  setUrlInput(next);
                  setActiveUrl(next);
                  setShowToolsPopover(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  className="flex-1 min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  placeholder="https://www.desmos.com/calculator"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 bg-[#155DFC] hover:bg-[#0F4CE0] rounded-lg text-xs font-semibold shrink-0"
                >
                  Go
                </button>
              </form>

              <div className="flex flex-wrap items-center gap-1.5">
                {PRESET_MATH_SITES.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      setUrlInput(s.url);
                      setActiveUrl(s.url);
                      setShowToolsPopover(false);
                    }}
                    className={`px-2 py-1 border rounded-md text-xs ${
                      activeUrl === s.url
                        ? 'bg-blue-600 border-blue-500 text-white font-medium'
                        : 'bg-slate-800 border-slate-700 text-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {s.shortLabel}
                  </button>
                ))}
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto px-2 py-1 text-slate-300 hover:text-white inline-flex items-center gap-1"
                  title="Open site in new browser tab"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Tab</span>
                </a>
              </div>
            </>
          )}

          <div className="pt-2.5 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">InkOver Pen &amp; Eraser</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setErasing(!erasing);
                    setInteractionMode('annotate');
                  }}
                  className={`p-1.5 rounded-lg ${
                    erasing && interactionMode === 'annotate'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                  title="Toggle InkOver Eraser"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setStrokes([])}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700"
                  title="Clear InkOver Annotations"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {['#DC2626', '#155DFC', '#059669', '#D97706', '#0F172A'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setErasing(false);
                      setInteractionMode('annotate');
                      setPenColor(c);
                    }}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full border-2 shrink-0 ${
                      !erasing && interactionMode === 'annotate' && penColor === c
                        ? 'border-white scale-110'
                        : 'border-slate-600/60'
                    }`}
                    title={`Ink color ${c}`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-0.5 bg-slate-800 rounded-lg px-1 py-0.5">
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
            </div>
          </div>
        </div>
      )}

      {/* Content + Independent Ink Layer + Split Resize Shield */}
      <div className="relative flex-1 bg-slate-100 dark:bg-slate-950 overflow-hidden">
        {(isResizingSplit || headerDragOffset !== null) && (
          <div className="absolute inset-0 z-30 bg-transparent cursor-col-resize" />
        )}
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
  );
}
