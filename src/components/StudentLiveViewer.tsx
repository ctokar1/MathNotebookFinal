import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LogOut,
  Moon,
  MoveHorizontal,
  Radio,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { InputGestureSettings, LiveClassSession, Slide } from '../types/board';
import type { JoinedStudentConnection } from './StudentJoinModal';
import {
  DEFAULT_PAGE_HEIGHT,
  PAGE_WIDTH,
  WhiteboardCanvas,
} from './WhiteboardCanvas';
import {
  registerLiveParticipant,
  saveJoinedClassToHistory,
  subscribeLiveSession,
  subscribeLiveSlide,
} from '../lib/liveClassService';
import { InkOverIcon } from './InkOverLogo';

interface StudentLiveViewerProps {
  connection: JoinedStudentConnection;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLeave: () => void;
}

const NOOP_GESTURE_SETTINGS: InputGestureSettings = {
  stylusOnlyInk: false,
  palmEraseEnabled: false,
  autoSnapShapes: false,
  circleToEraseEnabled: false,
};

export function StudentLiveViewer({
  connection,
  theme,
  onToggleTheme,
  onLeave,
}: StudentLiveViewerProps) {
  const [session, setSession] = useState<LiveClassSession | null>(connection.initialSession);
  const [liveSlide, setLiveSlide] = useState<Slide | null>(null);
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 });
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  const fitSlideToViewport = useCallback(
    (slideHeight = DEFAULT_PAGE_HEIGHT) => {
      const el = mainRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pad = rect.width < 640 ? 12 : 28;
      const scaleX = (rect.width - pad * 2) / PAGE_WIDTH;
      const scaleY = (rect.height - pad * 2) / slideHeight;
      const scale = Math.max(0.25, Math.min(2, Math.min(scaleX, scaleY)));
      const x = (rect.width - PAGE_WIDTH * scale) / 2;
      const y = Math.max(pad, (rect.height - slideHeight * scale) / 2);
      setViewport({ x, y, scale });
    },
    [],
  );

  const fitWidthToViewport = useCallback(() => {
    const el = mainRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = rect.width < 640 ? 10 : 24;
    const scale = Math.max(0.25, Math.min(2.2, (rect.width - pad * 2) / PAGE_WIDTH));
    const x = (rect.width - PAGE_WIDTH * scale) / 2;
    setViewport({ x, y: pad, scale });
  }, []);

  const zoomByFactor = (factor: number) => {
    const el = mainRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setViewport((vp) => {
      const nextScale = Math.max(0.25, Math.min(2.8, vp.scale * factor));
      const worldX = (cx - vp.x) / vp.scale;
      const worldY = (cy - vp.y) / vp.scale;
      return {
        scale: nextScale,
        x: cx - worldX * nextScale,
        y: cy - worldY * nextScale,
      };
    });
  };

  // Subscribe to Teacher-Paced session updates in real time
  useEffect(() => {
    const unsub = subscribeLiveSession(
      connection.classCode,
      (nextSession) => {
        setSession(nextSession);
        if (nextSession) {
          saveJoinedClassToHistory({
            classCode: connection.classCode,
            hostName: nextSession.hostName,
            lastDeckTitle: nextSession.deckTitle,
            studentName: connection.displayName,
            authType: connection.authType,
            lastJoinedAtMs: Date.now(),
          });
        }
      },
      (err) => {
        console.error('Live session sync error:', err);
      },
    );
    return unsub;
  }, [connection.classCode, connection.displayName, connection.authType]);

  // Register/refresh participant presence whenever session becomes active
  useEffect(() => {
    if (!session?.isActive) return;
    registerLiveParticipant(connection.classCode, {
      participantId: connection.participantId,
      displayName: connection.displayName,
      authType: connection.authType,
      uid: connection.uid,
    }).catch(() => {
      // ignore presence heartbeat failure
    });
  }, [
    session?.isActive,
    connection.classCode,
    connection.participantId,
    connection.displayName,
    connection.authType,
    connection.uid,
  ]);

  // Subscribe ONLY to the teacher's currently presented slide (real-time annotations & reveals)
  useEffect(() => {
    if (!session?.isActive || !session.activeSlideId) {
      setLiveSlide(null);
      return;
    }
    const unsub = subscribeLiveSlide(
      connection.classCode,
      session.activeSlideId,
      (nextSlide) => {
        setLiveSlide(nextSlide);
      },
      (err) => {
        console.error('Live slide sync error:', err);
      },
    );
    return unsub;
  }, [connection.classCode, session?.isActive, session?.activeSlideId]);

  // Refit viewport when switching to a new slide or resizing window
  const currentHeight = liveSlide?.canvasHeight || DEFAULT_PAGE_HEIGHT;
  useEffect(() => {
    if (!liveSlide?.id) return;
    fitSlideToViewport(currentHeight);
  }, [liveSlide?.id, currentHeight, fitSlideToViewport]);

  useEffect(() => {
    const onResize = () => fitSlideToViewport(currentHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [currentHeight, fitSlideToViewport]);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* Top Student Classroom Bar */}
      <header className="h-12 px-3 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <InkOverIcon className="w-7 h-7 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                session?.isActive
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  session?.isActive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              {session?.isActive ? 'LIVE · Teacher-Paced' : 'Waiting for Teacher'}
            </span>

            <span className="font-mono-math text-xs font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[#142033] dark:text-white border border-slate-200 dark:border-slate-700 shrink-0">
              {connection.classCode}
            </span>

            {session && (
              <span className="hidden sm:inline text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                {session.hostName} · {session.deckTitle}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {session?.isActive && (
            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-mono-math font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              Slide {Math.min(session.activeSlideIndex + 1, session.slideCount)} / {session.slideCount}
            </span>
          )}

          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-xs font-medium text-[#155DFC] dark:text-blue-300 max-w-[140px] truncate">
            {connection.displayName}
          </span>

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-amber-300 inline-flex items-center justify-center"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="h-8 px-3 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 border border-transparent dark:border-slate-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </header>

      {/* Main Synced Lesson Stage */}
      <main ref={mainRef} className="flex-1 relative min-w-0 min-h-0">
        {session?.isActive && liveSlide ? (
          <>
            <WhiteboardCanvas
              slide={liveSlide}
              toolMode="pan"
              penType="ballpoint"
              penColor="#155DFC"
              penSize={4}
              eraserSize={22}
              shapeKind="rect"
              gestureSettings={NOOP_GESTURE_SETTINGS}
              readOnly={true}
              onChangeSlide={() => {
                // Read-only teacher-paced view: mutations stay local/disabled
              }}
              onPlotPointsFromTable={() => {}}
              selectedElementId={selectedElementId}
              onSelectElement={setSelectedElementId}
              viewport={viewport}
              onViewportChange={setViewport}
              darkMode={theme === 'dark'}
            />

            {/* Bottom Zoom & Sync Controls */}
            <div className="absolute bottom-3 right-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-xl shadow-md px-1.5 py-1 flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={fitWidthToViewport}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                title="Fit Slide Width"
              >
                <MoveHorizontal className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                <span>Fit Width</span>
              </button>
              <div className="h-4 w-[1px] bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                onClick={() => zoomByFactor(0.85)}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => fitSlideToViewport(currentHeight)}
                className="px-1.5 py-1 font-mono-math text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg tabular-nums"
                title="Fit Page"
              >
                {Math.round(viewport.scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomByFactor(1.15)}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="h-full w-full flex items-center justify-center p-6">
            <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg p-7 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#155DFC]/10 text-[#155DFC] dark:text-blue-400 flex items-center justify-center mx-auto">
                <Radio className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-[#142033] dark:text-white">
                  Waiting for {session?.hostName || 'your teacher'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  You are connected to Class ID <strong className="font-mono-math">{connection.classCode}</strong>. As soon as your teacher starts presenting, their live slides and annotations will appear here automatically.
                </p>
              </div>
              <div className="pt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Joined as {connection.displayName}</span>
                <span>·</span>
                <button
                  type="button"
                  onClick={onLeave}
                  className="text-[#155DFC] dark:text-blue-400 font-semibold hover:underline"
                >
                  Switch Class
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
