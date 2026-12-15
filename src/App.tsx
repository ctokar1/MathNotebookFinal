import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Bold,
  Box,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  CopyPlus,
  Crop,
  Eraser,
  EyeOff,
  FileUp,
  GripVertical,
  Hand,
  Highlighter,
  Italic,
  Layers,
  LogIn,
  Maximize2,
  Minimize2,
  MousePointer2,
  MoveHorizontal,
  Pen,
  Plus,
  Presentation,
  Redo2,
  Ruler,
  Save,
  Shapes,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  SquareX,
  Trash2,
  Type,
  Underline,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  signOutTeacher,
  testConnection,
} from './lib/firebase';
import {
  createShareableCloudLink,
  deleteDeckFromCloud,
  ensureTeacherProfile,
  fetchPersonalDecks,
  fetchSharedDecks,
  loadDeckFromCloud,
  publishToSharedLibrary,
  saveToPersonalLibrary,
  seedStarterSharedLessons,
} from './lib/libraryService';
import {
  exportDeckAsEditableJson,
  exportDeckToPdf,
  exportSlideToPng,
  importDeckFromJsonFile,
  importPdfAsSlides,
} from './lib/pdfTools';
import { createEmptyBlankDeck, createStarterBlankDeck } from './lib/seedDecks';
import {
  createId,
  getStrokeBounds,
  MATH_SYMBOL_GROUPS,
  TEXT_FONT_OPTIONS,
} from './lib/mathUtils';
import type {
  BackgroundType,
  BoardElement,
  Deck,
  FontFamilyOption,
  InputGestureSettings,
  LibraryDeckMeta,
  MathRecognitionResult,
  PenType,
  PlottedPoint,
  ShapeElement,
  ShapeKind,
  Slide,
  Stroke,
  ToolMode,
} from './types/board';
import {
  DEFAULT_PAGE_HEIGHT,
  isLineShapeKind,
  PAGE_WIDTH,
  WhiteboardCanvas,
} from './components/WhiteboardCanvas';
import { VirtualMathTools, type ActiveMathToolState } from './components/VirtualMathTools';
import { WebAnnotatorOverlay } from './components/WebAnnotatorOverlay';
import { LibraryModal } from './components/LibraryModal';
import { MathRecognitionModal } from './components/MathRecognitionModal';
import { InsertMediaModal, type InsertTab } from './components/InsertMediaModal';

const LOCAL_STORAGE_KEY = 'axiomboard_local_deck_v1';

const PEN_COLORS = [
  '#0F172A',
  '#1D4ED8',
  '#059669',
  '#DC2626',
  '#D97706',
  '#7C3AED',
  '#EC4899',
  '#0284C7',
  '#FFFFFF',
];

const PEN_SIZES = [2, 4, 7, 12, 18];
const ERASER_SIZES = [10, 22, 38, 60, 88, 120];
const SHAPE_WIDTHS = [2, 4, 7, 12];
const SHAPE_FILLS = [
  { label: 'None', value: 'transparent' },
  { label: 'Blue Tint', value: 'rgba(29, 78, 216, 0.16)' },
  { label: 'Sky Tint', value: 'rgba(2, 132, 199, 0.16)' },
  { label: 'Green Tint', value: 'rgba(5, 150, 105, 0.16)' },
  { label: 'Red Tint', value: 'rgba(220, 38, 38, 0.16)' },
  { label: 'Amber Tint', value: 'rgba(217, 119, 6, 0.18)' },
  { label: 'White', value: '#FFFFFF' },
];

const SHAPE_CATEGORIES: { category: string; items: { kind: ShapeKind; label: string }[] }[] = [
  {
    category: 'Lines & Vectors',
    items: [
      { kind: 'line', label: 'Line Segment' },
      { kind: 'arrow', label: 'Arrow / Ray' },
      { kind: 'double-arrow', label: 'Double Arrow' },
      { kind: 'dashed-line', label: 'Dashed Line' },
    ],
  },
  {
    category: '2D Geometry',
    items: [
      { kind: 'rect', label: 'Rectangle' },
      { kind: 'circle', label: 'Circle / Ellipse' },
      { kind: 'triangle', label: 'Triangle' },
      { kind: 'right-triangle', label: 'Right Triangle' },
      { kind: 'parallelogram', label: 'Parallelogram' },
      { kind: 'trapezoid', label: 'Trapezoid' },
    ],
  },
  {
    category: 'Coordinate',
    items: [{ kind: 'axes', label: 'XY Axes' }],
  },
];

export default function App() {
  // Deck & Slide state
  const [deck, setDeck] = useState<Deck>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Deck;
        if (parsed && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore invalid storage
    }
    return createStarterBlankDeck();
  });

  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [undoStack, setUndoStack] = useState<Slide[][]>([]);
  const [redoStack, setRedoStack] = useState<Slide[][]>([]);

  // Tooling state
  const [toolMode, setToolMode] = useState<ToolMode>('pen');
  const [penType, setPenType] = useState<PenType>('ballpoint');
  const [penColor, setPenColor] = useState('#1D4ED8');
  const [penSize, setPenSize] = useState(4);
  const [eraserSize, setEraserSize] = useState(22);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('right-triangle');
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<string[]>([]);
  const [mathSelectMode, setMathSelectMode] = useState(false);
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 });

  // Gesture & Input Recognition settings
  const [gestureSettings, setGestureSettings] = useState<InputGestureSettings>({
    stylusOnlyInk: false,
    palmEraseEnabled: true,
    autoSnapShapes: false,
    circleToEraseEnabled: true,
  });

  // Virtual math tools & overlays
  const [virtualTools, setVirtualTools] = useState<ActiveMathToolState>({
    ruler: false,
    protractor: false,
    compass: false,
  });
  const [showSymbolPopover, setShowSymbolPopover] = useState(false);
  const [showGesturePopover, setShowGesturePopover] = useState(false);
  const [showPenMenu, setShowPenMenu] = useState(false);
  const [showEraserMenu, setShowEraserMenu] = useState(false);
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [showMathToolsMenu, setShowMathToolsMenu] = useState(false);
  const [showPdfMenu, setShowPdfMenu] = useState(false);

  const closeAllToolMenus = useCallback(() => {
    setShowPenMenu(false);
    setShowEraserMenu(false);
    setShowShapeMenu(false);
    setShowSymbolPopover(false);
    setShowMathToolsMenu(false);
    setShowGesturePopover(false);
    setShowPdfMenu(false);
  }, []);

  // Modals & modes
  const [presentMode, setPresentMode] = useState(false);
  const [showWebOverlay, setShowWebOverlay] = useState(false);
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [insertModalTab, setInsertModalTab] = useState<InsertTab | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Math Handwriting Recognition state
  const [recognitionState, setRecognitionState] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    result: MathRecognitionResult | null;
    previewDataUrl: string | null;
    targetStrokeIds: string[];
    targetBounds: { x: number; y: number; w: number; h: number } | null;
  }>({
    open: false,
    loading: false,
    error: null,
    result: null,
    previewDataUrl: null,
    targetStrokeIds: [],
    targetBounds: null,
  });

  // Firebase Auth & Libraries
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sharedDecks, setSharedDecks] = useState<LibraryDeckMeta[]>([]);
  const [personalDecks, setPersonalDecks] = useState<LibraryDeckMeta[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'saving' | 'saved' | 'error'>('local');

  const autoSaveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const pdfAppendInputRef = useRef<HTMLInputElement | null>(null);
  const pdfReplaceInputRef = useRef<HTMLInputElement | null>(null);

  // Slide drag-to-reorder state & refs (pointer-based so mouse, stylus & touch all work)
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const slideChipRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const slideDragRef = useRef<{
    fromIdx: number;
    startX: number;
    startY: number;
    dragging: boolean;
    targetIdx: number;
  } | null>(null);
  const justDraggedSlideRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Test Firestore connection on boot + check ?share=<linkId>
  useEffect(() => {
    testConnection();
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    if (shareId) {
      loadDeckFromCloud('cloud_links', shareId)
        .then((loaded) => {
          setDeck(loaded);
          setCurrentSlideIdx(0);
          showToast(`Loaded shared class notes: ${loaded.title}`);
        })
        .catch(() => {
          showToast('Could not load the shared cloud link.');
        });
    }
  }, [showToast]);

  const refreshLibraries = useCallback(async (activeUser: User) => {
    setLibraryLoading(true);
    try {
      const [shared, personal] = await Promise.all([
        fetchSharedDecks(),
        fetchPersonalDecks(activeUser.uid),
      ]);
      setSharedDecks(shared);
      setPersonalDecks(personal);
    } catch (err) {
      console.error('Library refresh failed:', err);
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  // Firebase Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          await ensureTeacherProfile(u);
          await refreshLibraries(u);
        } catch (err) {
          console.error('Teacher profile / library init failed:', err);
        }
      } else {
        setSharedDecks([]);
        setPersonalDecks([]);
      }
    });
    return unsub;
  }, [refreshLibraries]);

  // Persist local backup & debounced auto-save to Personal Library when signed in
  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(deck));
    } catch {
      // ignore storage quota errors on large PDFs
    }

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (!authReady || !user || !isDirtyRef.current || deck.origin === 'cloud-link') return;
    // Automatically save edits (including forked Shared Library decks!) to Personal Library
    if (deck.origin === 'shared' || deck.origin === 'personal') {
      const targetDeckSnapshot = deck;
      setSyncStatus('saving');
      autoSaveTimerRef.current = window.setTimeout(async () => {
        try {
          const saved = await saveToPersonalLibrary(user, targetDeckSnapshot);
          isDirtyRef.current = false;
          setDeck((prev) =>
            prev.id === targetDeckSnapshot.id
              ? {
                  ...prev,
                  id: saved.id,
                  origin: 'personal',
                  ownerUid: saved.ownerUid,
                  sourceSharedDeckId: saved.sourceSharedDeckId,
                  sourceAuthorName: saved.sourceAuthorName,
                }
              : prev,
          );
          setSyncStatus('saved');
          refreshLibraries(user);
        } catch {
          setSyncStatus('error');
        }
      }, 1800);
    }

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [deck, authReady, user, refreshLibraries]);

  const currentSlide = deck.slides[Math.min(currentSlideIdx, deck.slides.length - 1)];

  useEffect(() => {
    setSelectedStrokeIds([]);
    setMathSelectMode(false);
  }, [currentSlideIdx]);

  const selectedElement = useMemo(
    () => currentSlide?.elements.find((el) => el.id === selectedElementId) ?? null,
    [currentSlide, selectedElementId],
  );

  const handleSlideChange = useCallback(
    (updater: (prev: Slide) => Slide, pushUndo = true) => {
      isDirtyRef.current = true;
      setDeck((prevDeck) => {
        if (pushUndo) {
          setUndoStack((u) => [...u.slice(-24), prevDeck.slides]);
          setRedoStack([]);
        }
        const nextSlides = prevDeck.slides.map((s, idx) =>
          idx === currentSlideIdx ? updater(s) : s,
        );
        return { ...prevDeck, slides: nextSlides, updatedAtMs: Date.now() };
      });
    },
    [currentSlideIdx],
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevSlides = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, deck.slides]);
    isDirtyRef.current = true;
    setDeck((d) => ({ ...d, slides: prevSlides, updatedAtMs: Date.now() }));
    setCurrentSlideIdx((i) => Math.max(0, Math.min(i, prevSlides.length - 1)));
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextSlides = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, deck.slides]);
    isDirtyRef.current = true;
    setDeck((d) => ({ ...d, slides: nextSlides, updatedAtMs: Date.now() }));
    setCurrentSlideIdx((i) => Math.max(0, Math.min(i, nextSlides.length - 1)));
  };

  const addSlide = () => {
    isDirtyRef.current = true;
    setUndoStack((u) => [...u.slice(-24), deck.slides]);
    setRedoStack([]);
    const newSlide: Slide = {
      id: createId('slide'),
      order: deck.slides.length,
      title: `Slide ${deck.slides.length + 1}`,
      backgroundType: 'blank',
      backgroundColor: '#FFFFFF',
      strokes: [],
      elements: [],
    };
    setDeck((prev) => ({
      ...prev,
      slides: [...prev.slides, newSlide],
      updatedAtMs: Date.now(),
    }));
    setCurrentSlideIdx(deck.slides.length);
    setSelectedElementId(null);
  };

  const duplicateSlide = () => {
    isDirtyRef.current = true;
    setUndoStack((u) => [...u.slice(-24), deck.slides]);
    setRedoStack([]);
    const copy: Slide = {
      ...JSON.parse(JSON.stringify(currentSlide)),
      id: createId('slide'),
      title: `${currentSlide.title} (Copy)`,
    };
    const nextSlides = [...deck.slides];
    nextSlides.splice(currentSlideIdx + 1, 0, copy);
    setDeck((prev) => ({
      ...prev,
      slides: nextSlides.map((s, i) => ({ ...s, order: i })),
      updatedAtMs: Date.now(),
    }));
    setCurrentSlideIdx(currentSlideIdx + 1);
  };

  const deleteCurrentSlide = () => {
    if (deck.slides.length <= 1) return;
    isDirtyRef.current = true;
    setUndoStack((u) => [...u.slice(-24), deck.slides]);
    setRedoStack([]);
    const nextSlides = deck.slides
      .filter((_, idx) => idx !== currentSlideIdx)
      .map((s, i) => ({ ...s, order: i }));
    setDeck((prev) => ({ ...prev, slides: nextSlides, updatedAtMs: Date.now() }));
    setCurrentSlideIdx(Math.max(0, currentSlideIdx - 1));
    setSelectedElementId(null);
  };

  const reorderSlide = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (
        fromIdx === toIdx ||
        fromIdx < 0 ||
        toIdx < 0 ||
        fromIdx >= deck.slides.length ||
        toIdx >= deck.slides.length
      ) {
        return;
      }
      isDirtyRef.current = true;
      const activeId = deck.slides[currentSlideIdx]?.id;
      setUndoStack((u) => [...u.slice(-24), deck.slides]);
      setRedoStack([]);
      const nextSlides = [...deck.slides];
      const [moved] = nextSlides.splice(fromIdx, 1);
      nextSlides.splice(toIdx, 0, moved);
      const reindexed = nextSlides.map((s, i) => ({ ...s, order: i }));
      setDeck((prev) => ({
        ...prev,
        slides: reindexed,
        updatedAtMs: Date.now(),
      }));
      const nextActiveIdx = reindexed.findIndex((s) => s.id === activeId);
      if (nextActiveIdx !== -1) {
        setCurrentSlideIdx(nextActiveIdx);
      }
    },
    [deck.slides, currentSlideIdx],
  );

  const insertBoardElement = (el: BoardElement) => {
    handleSlideChange(
      (prev) => ({
        ...prev,
        elements: [...prev.elements, el],
      }),
      true,
    );
    setSelectedElementId(el.id);
    setToolMode('select');
  };

  const handlePlotPointsFromTable = (points: PlottedPoint[], title: string) => {
    const existingGraph = currentSlide.elements.find((el) => el.kind === 'graph');
    if (existingGraph && existingGraph.kind === 'graph') {
      handleSlideChange(
        (prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === existingGraph.id && el.kind === 'graph'
              ? { ...el, points }
              : el,
          ),
        }),
        true,
      );
      showToast(`Plotted ${points.length} points onto "${existingGraph.title}"`);
    } else {
      insertBoardElement({
        id: createId('grp'),
        kind: 'graph',
        x: 120,
        y: 140,
        w: 440,
        h: 330,
        title: `${title} Plot`,
        functions: [],
        points,
        xMin: -8,
        xMax: 8,
        yMin: -8,
        yMax: 8,
      });
      showToast(`Created graph with ${points.length} plotted points`);
    }
  };

  const insertSymbolToBoard = (symbol: string) => {
    if (selectedElement && selectedElement.kind === 'text') {
      handleSlideChange(
        (prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === selectedElement.id && el.kind === 'text'
              ? { ...el, text: el.text + symbol }
              : el,
          ),
        }),
        true,
      );
    } else {
      insertBoardElement({
        id: createId('sym'),
        kind: 'text',
        x: 240,
        y: 220,
        w: 140,
        h: 58,
        text: symbol,
        color: penColor,
        fontSize: 30,
        fontFamily: 'serif',
        bold: false,
      });
    }
    setShowSymbolPopover(false);
  };

  // Handwriting & Math Recognition via /api/recognize-math (supports selected strokes or whole slide)
  const runHandwritingRecognition = async (explicitStrokeIds?: string[]) => {
    const requestedIds =
      explicitStrokeIds && explicitStrokeIds.length > 0
        ? explicitStrokeIds
        : selectedStrokeIds.length > 0
          ? selectedStrokeIds
          : currentSlide.strokes.map((s) => s.id);

    const idSet = new Set(requestedIds);
    const targetStrokes = currentSlide.strokes.filter((s) => idSet.has(s.id));

    if (targetStrokes.length === 0) {
      showToast('Write an equation or select handwritten strokes first.');
      return;
    }

    const allPts = targetStrokes.flatMap((s) => s.points);
    if (allPts.length === 0) {
      showToast('Write an equation or select handwritten strokes first.');
      return;
    }

    setMathSelectMode(false);

    const bounds = getStrokeBounds(allPts);
    const pad = 32;
    const cropX = Math.max(0, bounds.minX - pad);
    const cropY = Math.max(0, bounds.minY - pad);
    const cropW = Math.max(120, Math.min(PAGE_WIDTH - cropX, bounds.width + pad * 2));
    const cropH = Math.max(
      90,
      Math.min((currentSlide.canvasHeight || DEFAULT_PAGE_HEIGHT) - cropY, bounds.height + pad * 2),
    );

    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(cropW, cropH));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(cropW * scale));
    out.height = Math.max(1, Math.round(cropH * scale));
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.scale(scale, scale);
    ctx.translate(-cropX, -cropY);

    for (const s of targetStrokes) {
      if (s.points.length === 0) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0.75, s.opacity);
      const lowerColor = s.color.trim().toLowerCase();
      const renderColor =
        lowerColor === '#ffffff' || lowerColor === '#fff' || lowerColor === 'white'
          ? '#0F172A'
          : s.color;
      ctx.strokeStyle = renderColor;
      ctx.fillStyle = renderColor;
      ctx.lineWidth = Math.max(2, s.width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, Math.max(2, s.width / 2), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    const previewDataUrl = out.toDataURL('image/jpeg', 0.8);
    const targetStrokeIds = targetStrokes.map((s) => s.id);
    const targetBounds = {
      x: Math.max(24, bounds.minX),
      y: Math.max(24, bounds.minY),
      w: Math.max(260, Math.min(680, bounds.width + 64)),
      h: Math.max(96, Math.min(280, bounds.height + 48)),
    };

    setRecognitionState({
      open: true,
      loading: true,
      error: null,
      result: null,
      previewDataUrl,
      targetStrokeIds,
      targetBounds,
    });

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 30000);

    try {
      const resp = await fetch('/api/recognize-math', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: previewDataUrl,
          mode: explicitStrokeIds && explicitStrokeIds.length > 0 ? 'fast' : 'auto',
        }),
        signal: controller.signal,
      });
      const rawText = await resp.text();
      let data: Partial<MathRecognitionResult> & { error?: string } = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          if (!resp.ok) {
            throw new Error(`Recognition service returned HTTP ${resp.status}. Please try again.`);
          }
          throw new Error('Unexpected response format from recognition service.');
        }
      }
      if (!resp.ok) {
        throw new Error(data.error || `Recognition failed (HTTP ${resp.status}).`);
      }
      setRecognitionState((prev) => ({
        ...prev,
        loading: false,
        result: {
          recognizedText: String(data.recognizedText || ''),
          latex: String(data.latex || data.recognizedText || ''),
          category:
            data.category === 'text' ||
            data.category === 'expression' ||
            data.category === 'geometry'
              ? data.category
              : 'equation',
          isSolvable: Boolean(data.isSolvable),
          solution: String(data.solution || ''),
          steps: Array.isArray(data.steps) ? data.steps.map(String) : [],
          graphExpression: String(data.graphExpression || ''),
        },
      }));
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'Recognition timed out. Try boxing just one equation and retrying.'
          : err instanceof Error
            ? err.message
            : 'Unable to recognize handwriting.';
      setRecognitionState((prev) => ({
        ...prev,
        loading: false,
        error: msg,
      }));
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  // Teacher Google Sign-In
  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.');
    }
  };

  const handleOpenSharedDeck = async (deckId: string) => {
    try {
      const loaded = await loadDeckFromCloud('shared_decks', deckId);
      isDirtyRef.current = false;
      setDeck(loaded);
      setCurrentSlideIdx(0);
      setUndoStack([]);
      setRedoStack([]);
      setSyncStatus('local');
      showToast('Opened shared lesson. Edits will auto-save to your Personal Library.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open shared lesson.');
    }
  };

  const handleOpenPersonalDeck = async (deckId: string) => {
    try {
      const loaded = await loadDeckFromCloud('personal_decks', deckId);
      isDirtyRef.current = false;
      setDeck(loaded);
      setCurrentSlideIdx(0);
      setUndoStack([]);
      setRedoStack([]);
      setSyncStatus('saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to open personal lesson.');
    }
  };

  const handleSavePersonalNow = async () => {
    if (!user) {
      await handleSignIn();
      return;
    }
    setSyncStatus('saving');
    try {
      const saved = await saveToPersonalLibrary(user, deck);
      isDirtyRef.current = false;
      setDeck(saved);
      setSyncStatus('saved');
      await refreshLibraries(user);
      showToast('Saved to My Personal Library.');
    } catch (err) {
      setSyncStatus('error');
      showToast(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handlePublishShared = async () => {
    if (!user) return;
    try {
      const meta = await publishToSharedLibrary(user, deck);
      await refreshLibraries(user);
      showToast(`Published "${meta.title}" to Shared Department Library.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to publish to Shared Library.');
    }
  };

  const handlePdfImport = async (file: File, mode: 'append' | 'replace' = 'append') => {
    try {
      showToast('Rendering PDF pages onto slides...');
      const pdfSlides = await importPdfAsSlides(file);
      if (pdfSlides.length === 0) throw new Error('No readable pages found.');
      isDirtyRef.current = true;
      if (mode === 'replace') {
        setDeck((prev) => ({
          ...prev,
          title: file.name.replace(/\.pdf$/i, ''),
          slides: pdfSlides,
          updatedAtMs: Date.now(),
        }));
        setCurrentSlideIdx(0);
        showToast(`Created slideshow with ${pdfSlides.length} PDF pages ready to annotate.`);
      } else {
        const startIdx = deck.slides.length;
        setDeck((prev) => ({
          ...prev,
          slides: [...prev.slides, ...pdfSlides].map((s, idx) => ({ ...s, order: idx })),
          updatedAtMs: Date.now(),
        }));
        setCurrentSlideIdx(startIdx);
        showToast(`Added ${pdfSlides.length} PDF page${pdfSlides.length > 1 ? 's' : ''} to slideshow.`);
      }
      setSelectedElementId(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF import failed.');
    }
  };

  const fitBoardToViewport = useCallback(() => {
    const el = mainRef.current;
    if (!el) {
      setViewport({ x: 0, y: 0, scale: 1 });
      return;
    }
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const pageH = currentSlide.canvasHeight || DEFAULT_PAGE_HEIGHT;
    const fitScale = Math.min((cw - 48) / PAGE_WIDTH, (ch - 56) / DEFAULT_PAGE_HEIGHT, 1);
    const scale = Math.max(0.45, Number(fitScale.toFixed(3)));
    const scaledH = pageH * scale;
    setViewport({
      scale,
      x: (cw - PAGE_WIDTH * scale) / 2,
      y: scaledH + 56 <= ch ? Math.max(16, (ch - scaledH) / 2) : 20,
    });
  }, [currentSlide.canvasHeight]);

  const fitWidthToViewport = useCallback(() => {
    const el = mainRef.current;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const pageH = currentSlide.canvasHeight || DEFAULT_PAGE_HEIGHT;
    const scale = Math.max(0.4, Math.min(2.5, Number(((cw - 32) / PAGE_WIDTH).toFixed(3))));
    const scaledH = pageH * scale;
    setViewport({
      scale,
      x: (cw - PAGE_WIDTH * scale) / 2,
      y: scaledH + 40 <= ch ? Math.max(16, (ch - scaledH) / 2) : 16,
    });
  }, [currentSlide.canvasHeight]);

  const zoomByFactor = useCallback(
    (factor: number) => {
      const el = mainRef.current;
      setViewport((v) => {
        const nextScale = Math.max(0.35, Math.min(3.0, Number((v.scale * factor).toFixed(3))));
        if (!el) return { ...v, scale: nextScale };
        const cx = el.clientWidth / 2;
        const cy = el.clientHeight / 2;
        const worldX = (cx - v.x) / v.scale;
        const worldY = (cy - v.y) / v.scale;
        return {
          scale: nextScale,
          x: cx - worldX * nextScale,
          y: cy - worldY * nextScale,
        };
      });
    },
    [],
  );

  const handleImageSlideImport = (file: File) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const src = String(reader.result);
      const newSlide: Slide = {
        id: createId('slide'),
        order: deck.slides.length,
        title: file.name,
        backgroundType: 'image',
        backgroundColor: '#FFFFFF',
        backgroundAsset: src,
        strokes: [],
        elements: [],
      };
      isDirtyRef.current = true;
      setDeck((prev) => ({
        ...prev,
        slides: [...prev.slides, newSlide],
        updatedAtMs: Date.now(),
      }));
      setCurrentSlideIdx(deck.slides.length);
      showToast('Added image slide for annotation.');
    };
    reader.readAsDataURL(file);
  };

  const isReadOnlyLink = deck.origin === 'cloud-link';

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Top Bar Contract (3 zones, single row, clean typography) */}
      {!presentMode && (
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0 z-30">
          {/* Zone 1: Single-line Brand Wordmark */}
          <span className="font-serif-math text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            AxiomBoard
          </span>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-7 text-base font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setShowLibraryModal(true)}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Library
            </button>
            <button
              type="button"
              onClick={() => setInsertModalTab('graph')}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Math Tools
            </button>
            <button
              type="button"
              onClick={() => setShowWebOverlay(true)}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Ink Over App
            </button>
            <button
              type="button"
              onClick={() => exportDeckToPdf(deck)}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Export PDF
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                closeAllToolMenus();
                setPresentMode(true);
                setSelectedElementId(null);
              }}
              className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Presentation className="w-4.5 h-4.5" />
              Present
            </button>
          </div>
        </header>
      )}

      {/* Workspace Utility Strip (below header, hidden in Present mode — overflow-visible so popovers never clip) */}
      {!presentMode && (
        <div className="min-h-14 px-5 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 z-30 overflow-visible">
          {/* Left: Deck Title & Origin Metadata */}
          <div className="flex items-center gap-2.5 min-w-0">
            <input
              value={deck.title}
              disabled={isReadOnlyLink}
              onChange={(e) => {
                isDirtyRef.current = true;
                setDeck((prev) => ({ ...prev, title: e.target.value, updatedAtMs: Date.now() }));
              }}
              className="text-base font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-white rounded-lg px-2.5 py-1.5 focus:outline-none w-52 sm:w-64 truncate"
              title="Edit lesson title"
            />
            <span className="hidden xl:inline text-xs text-slate-500 whitespace-nowrap">
              {deck.origin === 'shared'
                ? 'Shared Master · edits save to Personal'
                : deck.origin === 'personal'
                  ? 'Personal Library'
                  : deck.origin === 'cloud-link'
                    ? 'Read-Only Cloud Link'
                    : 'Local Draft'}
            </span>
          </div>

          {/* Center: Undo/Redo, Background, Import PDF, Symbols, Instruments, Gestures, Recognition */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Prominent Smart-Board Undo / Redo */}
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0 || isReadOnlyLink}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 disabled:opacity-35 inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Undo"
            >
              <Undo2 className="w-5 h-5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0 || isReadOnlyLink}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 disabled:opacity-35 inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Redo"
            >
              <Redo2 className="w-5 h-5" />
              <span>Redo</span>
            </button>

            <div className="h-6 w-[1px] bg-slate-300 mx-0.5" />

            {/* Background Grid Selector */}
            <select
              aria-label="Board Grid Background"
              disabled={isReadOnlyLink}
              value={currentSlide.backgroundType}
              onChange={(e) =>
                handleSlideChange((prev) => ({
                  ...prev,
                  backgroundType: e.target.value as BackgroundType,
                }))
              }
              className="text-sm font-medium bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="blank">Blank Canvas</option>
              <option value="grid">Square Graph Grid</option>
              <option value="coordinate">XY Coordinate Plane</option>
              <option value="isometric">Isometric Dots</option>
              <option value="polar">Polar Grid</option>
              <option value="lined">Ruled Notebook</option>
              {currentSlide.backgroundType === 'pdf' && <option value="pdf">PDF Page</option>}
              {currentSlide.backgroundType === 'image' && <option value="image">Image Slide</option>}
            </select>

            {/* Import PDF directly into slideshow */}
            {!isReadOnlyLink && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showPdfMenu;
                    closeAllToolMenus();
                    setShowPdfMenu(next);
                  }}
                  className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileUp className="w-4.5 h-4.5 text-blue-700" />
                  Import PDF
                </button>
                {showPdfMenu && (
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-2 z-50 space-y-1 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPdfMenu(false);
                        pdfAppendInputRef.current?.click();
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-blue-50 hover:text-blue-900 font-medium"
                    >
                      Append Pages to This Slideshow
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPdfMenu(false);
                        pdfReplaceInputRef.current?.click();
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-slate-100 text-slate-700 font-medium"
                    >
                      Start New Slideshow from PDF
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick Math Symbols */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showSymbolPopover;
                  closeAllToolMenus();
                  setShowSymbolPopover(next);
                }}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sigma className="w-4.5 h-4.5 text-blue-700" />
                Symbols
              </button>
              {showSymbolPopover && (
                <div className="absolute right-0 mt-2 w-96 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-3">
                  <div className="text-sm font-semibold text-slate-900">
                    Quick Math Symbols (Click to Insert)
                  </div>
                  {MATH_SYMBOL_GROUPS.map((g) => (
                    <div key={g.group}>
                      <div className="text-xs text-slate-500 mb-1.5">{g.group}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {g.items.map((sym) => (
                          <button
                            key={sym.label}
                            type="button"
                            onClick={() => insertSymbolToBoard(sym.insert)}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-blue-100 hover:text-blue-900 rounded-lg text-sm font-mono-math"
                          >
                            {sym.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Virtual Geometry Manipulatives (Ruler, Protractor, Compass, Screen Shade) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showMathToolsMenu;
                  closeAllToolMenus();
                  setShowMathToolsMenu(next);
                }}
                className={`px-3.5 py-2 border rounded-xl text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  virtualTools.ruler || virtualTools.protractor || virtualTools.compass || currentSlide.curtain?.enabled
                    ? 'bg-sky-50 border-sky-500 text-sky-900'
                    : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <Compass className="w-4.5 h-4.5 text-sky-700" />
                Instruments
              </button>
              {showMathToolsMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-xl p-2.5 z-50 space-y-1.5 text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setVirtualTools((t) => ({ ...t, ruler: !t.ruler }));
                      setShowMathToolsMenu(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <Ruler className="w-4.5 h-4.5" /> Ruler
                    </span>
                    <span className="text-xs text-slate-500">
                      {virtualTools.ruler ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVirtualTools((t) => ({ ...t, protractor: !t.protractor }));
                      setShowMathToolsMenu(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <CircleDot className="w-4.5 h-4.5" /> Protractor
                    </span>
                    <span className="text-xs text-slate-500">
                      {virtualTools.protractor ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVirtualTools((t) => ({ ...t, compass: !t.compass }));
                      setShowMathToolsMenu(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <Compass className="w-4.5 h-4.5" /> Compass
                    </span>
                    <span className="text-xs text-slate-500">
                      {virtualTools.compass ? 'On' : 'Off'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSlideChange((prev) => ({
                        ...prev,
                        curtain: {
                          enabled: !prev.curtain?.enabled,
                          edge: prev.curtain?.edge || 'top',
                          coverage: prev.curtain?.coverage || 50,
                        },
                      }));
                      setShowMathToolsMenu(false);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2.5 font-medium">
                      <EyeOff className="w-4.5 h-4.5" /> Screen Shade
                    </span>
                    <span className="text-xs text-slate-500">
                      {currentSlide.curtain?.enabled ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Text Formatting Bar when a text box is selected */}
            {selectedElement && selectedElement.kind === 'text' && (
              <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-300 rounded-xl px-2.5 py-1.5">
                <select
                  value={selectedElement.fontFamily}
                  onChange={(e) =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, fontFamily: e.target.value as FontFamilyOption }
                          : el,
                      ),
                    }))
                  }
                  style={{
                    fontFamily:
                      TEXT_FONT_OPTIONS.find((f) => f.value === selectedElement.fontFamily)
                        ?.cssFamily,
                  }}
                  className="text-sm bg-transparent focus:outline-none max-w-[150px]"
                  title="Text Font"
                >
                  {TEXT_FONT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} style={{ fontFamily: opt.cssFamily }}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={10}
                  max={144}
                  value={selectedElement.fontSize}
                  onChange={(e) =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, fontSize: Math.max(10, Math.min(144, Number(e.target.value) || 18)) }
                          : el,
                      ),
                    }))
                  }
                  className="w-14 text-sm font-mono-math text-center border-l border-slate-200 pl-1"
                  title="Font Size (or drag bottom-right corner on board)"
                />
                <button
                  type="button"
                  onClick={() =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, bold: !el.bold }
                          : el,
                      ),
                    }))
                  }
                  className={`p-1.5 rounded-lg ${selectedElement.bold ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                  title="Bold"
                >
                  <Bold className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, italic: !el.italic }
                          : el,
                      ),
                    }))
                  }
                  className={`p-1.5 rounded-lg ${selectedElement.italic ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                  title="Italic"
                >
                  <Italic className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, underline: !el.underline }
                          : el,
                      ),
                    }))
                  }
                  className={`p-1.5 rounded-lg ${selectedElement.underline ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                  title="Underline"
                >
                  <Underline className="w-4 h-4" />
                </button>
                <div className="h-5 w-[1px] bg-slate-200 mx-0.5" />
                {PEN_COLORS.slice(0, 7).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      handleSlideChange((prev) => ({
                        ...prev,
                        elements: prev.elements.map((el) =>
                          el.id === selectedElement.id && el.kind === 'text'
                            ? { ...el, color: c }
                            : el,
                        ),
                      }))
                    }
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 rounded-full border ${
                      selectedElement.color === c
                        ? 'ring-2 ring-blue-600 ring-offset-1'
                        : 'border-slate-300'
                    }`}
                    title={`Text color ${c}`}
                  />
                ))}
                <input
                  type="color"
                  value={selectedElement.color}
                  onChange={(e) =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, color: e.target.value }
                          : el,
                      ),
                    }))
                  }
                  className="w-6 h-6 rounded cursor-pointer border border-slate-300"
                  title="Custom text color"
                />
              </div>
            )}

            {/* Gesture & Touch Discrimination Settings */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showGesturePopover;
                  closeAllToolMenus();
                  setShowGesturePopover(next);
                }}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4.5 h-4.5 text-slate-700" />
                Gestures
              </button>
              {showGesturePopover && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-2xl shadow-xl p-4 z-50 space-y-3 text-sm">
                  <div className="font-semibold text-slate-900">Touch & Input Recognition</div>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gestureSettings.stylusOnlyInk}
                      onChange={(e) =>
                        setGestureSettings((g) => ({ ...g, stylusOnlyInk: e.target.checked }))
                      }
                      className="mt-1 w-4 h-4 accent-blue-700"
                    />
                    <span>
                      <span className="font-medium text-slate-800 block">
                        Stylus Inks / Finger Selects
                      </span>
                      <span className="text-xs text-slate-500">
                        Disable to allow multi-touch simultaneous writing with fingers.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gestureSettings.palmEraseEnabled}
                      onChange={(e) =>
                        setGestureSettings((g) => ({ ...g, palmEraseEnabled: e.target.checked }))
                      }
                      className="mt-1 w-4 h-4 accent-blue-700"
                    />
                    <span>
                      <span className="font-medium text-slate-800 block">
                        Palm / Closed-Fist Eraser
                      </span>
                      <span className="text-xs text-slate-500">
                        Broad touch contact automatically erases ink.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gestureSettings.circleToEraseEnabled}
                      onChange={(e) =>
                        setGestureSettings((g) => ({
                          ...g,
                          circleToEraseEnabled: e.target.checked,
                        }))
                      }
                      className="mt-1 w-4 h-4 accent-blue-700"
                    />
                    <span>
                      <span className="font-medium text-slate-800 block">
                        Circle & Tap Center to Erase
                      </span>
                      <span className="text-xs text-slate-500">
                        Loop around strokes/objects then tap the center to clear all.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gestureSettings.autoSnapShapes}
                      onChange={(e) =>
                        setGestureSettings((g) => ({ ...g, autoSnapShapes: e.target.checked }))
                      }
                      className="mt-1 w-4 h-4 accent-blue-700"
                    />
                    <span>
                      <span className="font-medium text-slate-800 block">
                        Auto-Snap Freehand Shapes
                      </span>
                      <span className="text-xs text-slate-500">
                        Converts freehand lines, circles, triangles & rectangles into crisp shapes.
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </div>

            {/* Box-Select Part of Annotation -> Math Type */}
            <button
              type="button"
              disabled={isReadOnlyLink}
              onClick={() => {
                closeAllToolMenus();
                setMathSelectMode((m) => !m);
              }}
              className={`px-3.5 py-2 border rounded-xl text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 ${
                mathSelectMode
                  ? 'bg-blue-700 border-blue-700 text-white'
                  : 'bg-white border-slate-300 hover:bg-slate-100 text-slate-800'
              }`}
              title="Drag a box over part of your handwriting to turn just that equation into math type"
            >
              <Crop className="w-4.5 h-4.5" />
              {mathSelectMode ? 'Cancel Box' : 'Box to Math'}
            </button>

            {/* AI Handwriting & Math Equation Recognition */}
            <button
              type="button"
              disabled={isReadOnlyLink}
              onClick={() => runHandwritingRecognition()}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white rounded-xl text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Convert handwritten notes or selected ink into typed text, LaTeX, or step-by-step solutions"
            >
              <Sparkles className="w-4.5 h-4.5 text-sky-400" />
              {selectedStrokeIds.length > 0
                ? `Math Type (${selectedStrokeIds.length})`
                : 'Recognize Math'}
            </button>
          </div>

          {/* Right: Fit Width, Zoom + Teacher Account / Save */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fitWidthToViewport}
              className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Fit Slide Horizontally to Screen Width"
            >
              <MoveHorizontal className="w-4.5 h-4.5 text-blue-700" />
              <span>Fit Width</span>
            </button>
            <div className="flex items-center border border-slate-300 bg-white rounded-xl text-sm">
              <button
                type="button"
                onClick={() => zoomByFactor(0.85)}
                className="p-2 hover:bg-slate-100 rounded-l-xl"
                title="Zoom Out"
              >
                <ZoomOut className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={fitBoardToViewport}
                className="px-2.5 py-1.5 font-mono-math text-slate-700 hover:bg-slate-100"
                title="Fit Whole Page to Screen"
              >
                {Math.round(viewport.scale * 100)}%
              </button>
              <button
                type="button"
                onClick={() => zoomByFactor(1.15)}
                className="p-2 hover:bg-slate-100 rounded-r-xl"
                title="Zoom In"
              >
                <ZoomIn className="w-4.5 h-4.5" />
              </button>
            </div>

            {user ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSavePersonalNow}
                  className="px-3 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Save className="w-4.5 h-4.5 text-blue-700" />
                  {syncStatus === 'saving'
                    ? 'Saving...'
                    : syncStatus === 'saved'
                      ? 'Saved'
                      : 'Save Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLibraryModal(true)}
                  className="px-3 py-2 bg-slate-200/70 hover:bg-slate-200 rounded-xl text-sm font-medium text-slate-800 max-w-[140px] truncate"
                  title={user.email || ''}
                >
                  {user.email?.split('@')[0] || user.displayName}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl text-sm font-medium text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-4.5 h-4.5 text-blue-700" />
                Teacher Sign In
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Board Area */}
      <div className="flex-1 relative flex min-h-0 overflow-hidden">
        {/* Left Drawing Toolbar (Available in BOTH Edit Mode and Present Mode!) */}
        {!isReadOnlyLink && (
          <aside className="w-[82px] bg-white border-r border-slate-200 flex flex-col items-center py-1.5 gap-0.5 z-30 shrink-0">
            <ToolButton
              active={toolMode === 'select' && !mathSelectMode}
              onClick={() => {
                setMathSelectMode(false);
                setToolMode('select');
                closeAllToolMenus();
              }}
              label="Select"
              tooltip="Select, Drag Box for Ink, or Move Objects"
              icon={MousePointer2}
            />
            <ToolButton
              active={toolMode === 'pan'}
              onClick={() => {
                setMathSelectMode(false);
                setSelectedStrokeIds([]);
                setToolMode('pan');
                closeAllToolMenus();
              }}
              label="Pan"
              tooltip="Pan Page"
              icon={Hand}
            />

            {/* Pen + Flyout */}
            <div className="relative">
              <ToolButton
                active={toolMode === 'pen'}
                onClick={() => {
                  const next = toolMode === 'pen' ? !showPenMenu : true;
                  closeAllToolMenus();
                  setMathSelectMode(false);
                  setSelectedStrokeIds([]);
                  setToolMode('pen');
                  setShowPenMenu(next);
                }}
                label="Pen"
                tooltip="Pen & Highlighters"
                icon={penType === 'highlighter' ? Highlighter : Pen}
              />
              {showPenMenu && (
                <div className="absolute left-[80px] top-0 w-72 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Pen Type</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'ballpoint', label: 'Ballpoint' },
                          { id: 'calligraphy', label: 'Calligraphy' },
                          { id: 'highlighter', label: 'Highlighter' },
                          { id: 'chalk', label: 'Chalk / Pencil' },
                        ] as const
                      ).map((pt) => (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => {
                            setPenType(pt.id);
                            setToolMode('pen');
                          }}
                          className={`px-3 py-2.5 rounded-xl text-sm font-medium ${
                            penType === pt.id
                              ? 'bg-blue-700 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {pt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Ink Color</div>
                    <div className="flex flex-wrap gap-2 items-center">
                      {PEN_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setPenColor(c)}
                          style={{ backgroundColor: c }}
                          className={`w-8 h-8 rounded-full border ${
                            penColor === c ? 'ring-2 ring-blue-600 ring-offset-2' : 'border-slate-300'
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={penColor}
                        onChange={(e) => setPenColor(e.target.value)}
                        className="w-8 h-8 rounded-lg cursor-pointer border border-slate-300"
                        title="Custom ink color"
                      />
                    </div>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Pen Size</div>
                    <div className="grid grid-cols-5 gap-2">
                      {PEN_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => {
                            setPenSize(sz);
                            setToolMode('pen');
                          }}
                          className={`py-2 rounded-xl flex flex-col items-center justify-center gap-1 border text-xs font-mono-math ${
                            penSize === sz
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                          title={`${sz}px`}
                        >
                          <span
                            className="rounded-full"
                            style={{
                              width: Math.min(18, Math.max(4, sz)),
                              height: Math.min(18, Math.max(4, sz)),
                              backgroundColor: penSize === sz ? '#FFFFFF' : '#0F172A',
                            }}
                          />
                          <span>{sz}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Eraser + Flyout (Increasing Visual Circle Sizes; Circle-to-Erase built in) */}
            <div className="relative">
              <ToolButton
                active={toolMode === 'eraser'}
                onClick={() => {
                  const next = toolMode === 'eraser' ? !showEraserMenu : true;
                  closeAllToolMenus();
                  setMathSelectMode(false);
                  setSelectedStrokeIds([]);
                  setToolMode('eraser');
                  setShowEraserMenu(next);
                }}
                label="Eraser"
                tooltip="Eraser (Drag to erase or circle items & tap center)"
                icon={Eraser}
              />
              {showEraserMenu && (
                <div className="absolute left-[80px] top-0 w-80 bg-white border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-4">
                  <div>
                    <div className="text-xs font-semibold text-slate-500 mb-2">Eraser Size</div>
                    <div className="flex items-center justify-between gap-1.5">
                      {ERASER_SIZES.map((sz, idx) => {
                        const dia = 9 + idx * 5;
                        const active = eraserSize === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => {
                              setEraserSize(sz);
                              setToolMode('eraser');
                            }}
                            className={`w-11 h-11 rounded-full flex items-center justify-center border transition-colors ${
                              active
                                ? 'bg-blue-700 border-blue-700'
                                : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                            }`}
                            title={`Eraser diameter ${sz}px`}
                            aria-label={`Eraser size ${idx + 1}`}
                          >
                            <span
                              className="rounded-full border-2"
                              style={{
                                width: dia,
                                height: dia,
                                borderColor: active ? '#FFFFFF' : '#334155',
                                backgroundColor: active ? 'rgba(255,255,255,0.28)' : 'transparent',
                              }}
                            />
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 mt-2.5">
                      Drag to erase ink, or circle around strokes &amp; objects and tap the center to erase everything inside.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (currentSlide.strokes.length > 0) {
                        handleSlideChange((prev) => ({ ...prev, strokes: [] }), true);
                        showToast('Cleared all ink (tap Undo to restore)');
                      }
                      setShowEraserMenu(false);
                    }}
                    className="w-full px-3 py-2.5 border border-red-200 text-red-700 hover:bg-red-50 rounded-xl text-sm font-medium"
                  >
                    Clear All Ink on Slide
                  </button>
                </div>
              )}
            </div>

            {/* Quick Erase All Ink Button on Left Bar */}
            <ToolButton
              active={false}
              onClick={() => {
                closeAllToolMenus();
                setMathSelectMode(false);
                setSelectedStrokeIds([]);
                if (currentSlide.strokes.length === 0) {
                  showToast('No ink on this slide to clear.');
                  return;
                }
                handleSlideChange((prev) => ({ ...prev, strokes: [] }), true);
                showToast('Cleared all ink on slide (tap Undo to restore)');
              }}
              label="Clear Ink"
              tooltip="Quick Erase All Ink on Slide"
              icon={Trash2}
            />

            {/* Quick Clear Objects Button on Left Bar (Shapes, Lines, Text, Equations, etc.) */}
            <ToolButton
              active={false}
              onClick={() => {
                closeAllToolMenus();
                setMathSelectMode(false);
                setSelectedElementId(null);
                if (currentSlide.elements.length === 0) {
                  showToast('No objects on this slide to clear.');
                  return;
                }
                handleSlideChange((prev) => ({ ...prev, elements: [] }), true);
                showToast('Cleared all shapes, lines, and objects (tap Undo to restore)');
              }}
              label="Clear Obj"
              tooltip="Clear All Shapes, Lines, Text & Objects on Slide"
              icon={SquareX}
            />

            {/* Categorized Shapes + Flyout */}
            <div className="relative">
              <ToolButton
                active={toolMode === 'shape'}
                onClick={() => {
                  const next = toolMode === 'shape' ? !showShapeMenu : true;
                  closeAllToolMenus();
                  setMathSelectMode(false);
                  setSelectedStrokeIds([]);
                  setToolMode('shape');
                  setShowShapeMenu(next);
                }}
                label="Shapes"
                tooltip="Categorized Shapes & Lines"
                icon={Shapes}
              />
              {showShapeMenu && (
                <div className="absolute left-[80px] top-0 w-64 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-50 space-y-3 max-h-[75vh] overflow-y-auto">
                  {SHAPE_CATEGORIES.map((group) => (
                    <div key={group.category}>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-2 mb-1">
                        {group.category}
                      </div>
                      <div className="space-y-1">
                        {group.items.map((opt) => (
                          <button
                            key={opt.kind}
                            type="button"
                            onClick={() => {
                              setShapeKind(opt.kind);
                              setToolMode('shape');
                              setShowShapeMenu(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-xl text-sm font-medium ${
                              shapeKind === opt.kind && toolMode === 'shape'
                                ? 'bg-blue-700 text-white'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <ToolButton
              active={toolMode === 'text'}
              onClick={() => {
                setMathSelectMode(false);
                setSelectedStrokeIds([]);
                setToolMode('text');
                closeAllToolMenus();
              }}
              label="Text"
              tooltip="Text & Formula Box (Click text to edit)"
              icon={Type}
            />
            <ToolButton
              active={toolMode === 'laser'}
              onClick={() => {
                setMathSelectMode(false);
                setSelectedStrokeIds([]);
                setToolMode('laser');
                closeAllToolMenus();
              }}
              label="Laser"
              tooltip="Laser Pointer"
              icon={CircleDot}
            />

            <div className="w-10 h-[1px] bg-slate-200 my-1" />

            <ToolButton
              active={false}
              onClick={() => {
                closeAllToolMenus();
                setInsertModalTab('model3d');
              }}
              label="Insert"
              tooltip="Insert 3D Model / Graph / Sorting Game / Media"
              icon={Box}
            />
          </aside>
        )}

        {/* Canvas Viewport */}
        <main ref={mainRef} className="flex-1 relative min-w-0 min-h-0">
          <WhiteboardCanvas
            slide={currentSlide}
            toolMode={toolMode}
            penType={penType}
            penColor={penColor}
            penSize={penSize}
            eraserSize={eraserSize}
            shapeKind={shapeKind}
            gestureSettings={gestureSettings}
            readOnly={isReadOnlyLink}
            onChangeSlide={handleSlideChange}
            onPlotPointsFromTable={handlePlotPointsFromTable}
            selectedElementId={selectedElementId}
            onSelectElement={setSelectedElementId}
            viewport={viewport}
            onViewportChange={setViewport}
            onStartCanvasInteraction={closeAllToolMenus}
            selectedStrokeIds={selectedStrokeIds}
            onSelectStrokes={setSelectedStrokeIds}
            mathSelectMode={mathSelectMode}
            onRecognizeStrokes={(ids) => {
              setMathSelectMode(false);
              runHandwritingRecognition(ids);
            }}
          />

          {/* Box-to-Math Instruction Banner */}
          {mathSelectMode && !isReadOnlyLink && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-blue-700 text-white rounded-2xl shadow-xl px-4 py-2 flex items-center gap-3 text-sm font-medium">
              <Crop className="w-4.5 h-4.5 shrink-0" />
              <span>Drag a box around any handwritten equation to convert it into Math Type</span>
              <button
                type="button"
                onClick={() => setMathSelectMode(false)}
                className="px-2.5 py-1 bg-white/15 hover:bg-white/25 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Quick Floating Color & Discrete Size Strip (Pen / Shape) — Available in Edit & Present Mode */}
          {!isReadOnlyLink && !mathSelectMode && (toolMode === 'pen' || toolMode === 'shape') && (
            <div className="absolute top-3 left-3 z-20 bg-white/95 border border-slate-200 rounded-2xl shadow-md px-3.5 py-2 flex items-center gap-2">
              {PEN_COLORS.slice(0, 7).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setPenColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-full border ${
                    penColor === c ? 'ring-2 ring-blue-600 ring-offset-2' : 'border-slate-300'
                  }`}
                  title={`Ink color ${c}`}
                />
              ))}
              <input
                type="color"
                value={penColor}
                onChange={(e) => setPenColor(e.target.value)}
                className="w-7 h-7 rounded-lg cursor-pointer border border-slate-300"
                title="Custom ink color"
              />
              <div className="h-6 w-[1px] bg-slate-200 mx-0.5" />
              {PEN_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPenSize(sz)}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    penSize === sz ? 'bg-blue-700' : 'hover:bg-slate-100'
                  }`}
                  title={`Size ${sz}px`}
                >
                  <span
                    className="rounded-full"
                    style={{
                      width: Math.min(16, Math.max(4, sz)),
                      height: Math.min(16, Math.max(4, sz)),
                      backgroundColor: penSize === sz ? '#FFFFFF' : '#334155',
                    }}
                  />
                </button>
              ))}
              <div className="h-6 w-[1px] bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={() => {
                  setToolMode('pen');
                  setPenType(penType === 'highlighter' ? 'ballpoint' : 'highlighter');
                }}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium ${
                  penType === 'highlighter'
                    ? 'bg-amber-100 text-amber-900'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {penType === 'highlighter' ? 'Highlighter' : 'Pen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setMathSelectMode(false);
                  setSelectedStrokeIds([]);
                  setToolMode('eraser');
                }}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
                title="Switch to Eraser"
              >
                <Eraser className="w-4 h-4 text-slate-600" />
                <span>Eraser</span>
              </button>
            </div>
          )}

          {/* Quick Floating Eraser Circles Strip — Available in Edit & Present Mode */}
          {!isReadOnlyLink && !mathSelectMode && toolMode === 'eraser' && (
            <div className="absolute top-3 left-3 z-20 bg-white/95 border border-slate-200 rounded-2xl shadow-md px-3.5 py-2 flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-500 mr-0.5">Eraser:</span>
              {ERASER_SIZES.map((sz, idx) => {
                const dia = 8 + idx * 5;
                const active = eraserSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setEraserSize(sz)}
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                      active ? 'bg-blue-700 shadow-sm' : 'hover:bg-slate-100'
                    }`}
                    title={`Eraser diameter ${sz}px (draw a loop anytime to circle-erase)`}
                    aria-label={`Eraser size ${idx + 1}`}
                  >
                    <span
                      className="rounded-full border-2"
                      style={{
                        width: dia,
                        height: dia,
                        borderColor: active ? '#FFFFFF' : '#334155',
                        backgroundColor: active ? 'rgba(255,255,255,0.28)' : 'rgba(51,65,85,0.08)',
                      }}
                    />
                  </button>
                );
              })}
              <div className="h-6 w-[1px] bg-slate-200 mx-0.5" />
              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setToolMode('pen');
                }}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5"
                title="Switch back to Pen"
              >
                <Pen className="w-4 h-4 text-blue-700" />
                <span>Pen</span>
              </button>
            </div>
          )}

          {/* Text Formatting Bar in Present Mode when a text box is selected */}
          {presentMode && !isReadOnlyLink && selectedElement && selectedElement.kind === 'text' && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-2 bg-white/95 border border-slate-200 rounded-2xl shadow-md px-3.5 py-2 max-w-[92vw]"
            >
              <select
                value={selectedElement.fontFamily}
                onChange={(e) =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, fontFamily: e.target.value as FontFamilyOption }
                        : el,
                    ),
                  }))
                }
                style={{
                  fontFamily:
                    TEXT_FONT_OPTIONS.find((f) => f.value === selectedElement.fontFamily)
                      ?.cssFamily,
                }}
                className="text-sm bg-transparent focus:outline-none max-w-[150px]"
                title="Text Font"
              >
                {TEXT_FONT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} style={{ fontFamily: opt.cssFamily }}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={10}
                max={144}
                value={selectedElement.fontSize}
                onChange={(e) =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, fontSize: Math.max(10, Math.min(144, Number(e.target.value) || 18)) }
                        : el,
                    ),
                  }))
                }
                className="w-14 text-sm font-mono-math text-center border-l border-slate-200 pl-1"
                title="Font Size (or drag bottom-right corner on board)"
              />
              <button
                type="button"
                onClick={() =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, bold: !el.bold }
                        : el,
                    ),
                  }))
                }
                className={`p-2 rounded-lg ${selectedElement.bold ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                title="Bold"
              >
                <Bold className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, italic: !el.italic }
                        : el,
                    ),
                  }))
                }
                className={`p-2 rounded-lg ${selectedElement.italic ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                title="Italic"
              >
                <Italic className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, underline: !el.underline }
                        : el,
                    ),
                  }))
                }
                className={`p-2 rounded-lg ${selectedElement.underline ? 'bg-slate-200' : 'hover:bg-slate-100'}`}
                title="Underline"
              >
                <Underline className="w-4.5 h-4.5" />
              </button>
              <div className="h-5 w-[1px] bg-slate-200 mx-0.5" />
              {PEN_COLORS.slice(0, 7).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    handleSlideChange((prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'text'
                          ? { ...el, color: c }
                          : el,
                      ),
                    }))
                  }
                  style={{ backgroundColor: c }}
                  className={`w-6 h-6 rounded-full border ${
                    selectedElement.color === c
                      ? 'ring-2 ring-blue-600 ring-offset-1'
                      : 'border-slate-300'
                  }`}
                  title={`Text color ${c}`}
                />
              ))}
              <input
                type="color"
                value={selectedElement.color}
                onChange={(e) =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    elements: prev.elements.map((el) =>
                      el.id === selectedElement.id && el.kind === 'text'
                        ? { ...el, color: e.target.value }
                        : el,
                    ),
                  }))
                }
                className="w-6 h-6 rounded cursor-pointer border border-slate-300"
                title="Custom text color"
              />
            </div>
          )}

          {/* Selected Shape Customization Bar — Available in Edit & Present Mode */}
          {!isReadOnlyLink &&
            selectedElement &&
            selectedElement.kind === 'shape' && (
              <ShapeInspectorBar
                shape={selectedElement}
                onChange={(patch) =>
                  handleSlideChange(
                    (prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'shape'
                          ? { ...el, ...patch }
                          : el,
                      ),
                    }),
                    true,
                  )
                }
              />
            )}

          {/* Present Mode Floating Classroom Bar (Smart-Board Sized with Full Tools, Undo/Redo, Fit Width) */}
          {presentMode && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white border border-slate-700 rounded-2xl shadow-2xl px-4 py-2.5 flex flex-wrap items-center justify-center gap-2 max-w-[96vw]">
              <button
                type="button"
                disabled={currentSlideIdx === 0}
                onClick={() => setCurrentSlideIdx((i) => Math.max(0, i - 1))}
                className="p-2.5 rounded-xl hover:bg-slate-800 disabled:opacity-35"
                title="Previous Slide"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-sm font-mono-math px-2 tabular-nums whitespace-nowrap">
                {currentSlideIdx + 1} / {deck.slides.length}
              </span>
              <button
                type="button"
                disabled={currentSlideIdx >= deck.slides.length - 1}
                onClick={() => setCurrentSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1))}
                className="p-2.5 rounded-xl hover:bg-slate-800 disabled:opacity-35"
                title="Next Slide"
              >
                <ArrowRight className="w-5 h-5" />
              </button>

              <div className="h-6 w-[1px] bg-slate-700 mx-1" />

              {!isReadOnlyLink && (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    className="px-3 py-2 rounded-xl hover:bg-slate-800 disabled:opacity-35 inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
                    title="Undo"
                  >
                    <Undo2 className="w-5 h-5" />
                    <span className="hidden lg:inline">Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    className="px-3 py-2 rounded-xl hover:bg-slate-800 disabled:opacity-35 inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
                    title="Redo"
                  >
                    <Redo2 className="w-5 h-5" />
                    <span className="hidden lg:inline">Redo</span>
                  </button>

                  <div className="h-6 w-[1px] bg-slate-700 mx-1" />

                  {/* Present Mode Quick Symbols (bottom-up popover) */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showSymbolPopover;
                        closeAllToolMenus();
                        setShowSymbolPopover(next);
                      }}
                      className={`px-3 py-2 rounded-xl inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${
                        showSymbolPopover ? 'bg-blue-600' : 'hover:bg-slate-800'
                      }`}
                      title="Insert Math Symbol"
                    >
                      <Sigma className="w-5 h-5" />
                      <span className="hidden xl:inline">Symbols</span>
                    </button>
                    {showSymbolPopover && (
                      <div className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-96 bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl p-4 z-50 space-y-3">
                        <div className="text-sm font-semibold text-slate-900">
                          Quick Math Symbols (Click to Insert)
                        </div>
                        {MATH_SYMBOL_GROUPS.map((g) => (
                          <div key={g.group}>
                            <div className="text-xs text-slate-500 mb-1.5">{g.group}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {g.items.map((sym) => (
                                <button
                                  key={sym.label}
                                  type="button"
                                  onClick={() => insertSymbolToBoard(sym.insert)}
                                  className="px-3 py-1.5 bg-slate-100 hover:bg-blue-100 hover:text-blue-900 rounded-lg text-sm font-mono-math"
                                >
                                  {sym.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Present Mode Instruments (bottom-up popover) */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !showMathToolsMenu;
                        closeAllToolMenus();
                        setShowMathToolsMenu(next);
                      }}
                      className={`px-3 py-2 rounded-xl inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${
                        virtualTools.ruler || virtualTools.protractor || virtualTools.compass || currentSlide.curtain?.enabled
                          ? 'bg-sky-600'
                          : 'hover:bg-slate-800'
                      }`}
                      title="Geometry Instruments & Screen Shade"
                    >
                      <Compass className="w-5 h-5" />
                      <span className="hidden xl:inline">Instruments</span>
                    </button>
                    {showMathToolsMenu && (
                      <div className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 w-64 bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl p-2.5 z-50 space-y-1.5 text-sm">
                        <button
                          type="button"
                          onClick={() => {
                            setVirtualTools((t) => ({ ...t, ruler: !t.ruler }));
                            setShowMathToolsMenu(false);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                        >
                          <span className="inline-flex items-center gap-2.5 font-medium">
                            <Ruler className="w-4.5 h-4.5" /> Ruler
                          </span>
                          <span className="text-xs text-slate-500">
                            {virtualTools.ruler ? 'On' : 'Off'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVirtualTools((t) => ({ ...t, protractor: !t.protractor }));
                            setShowMathToolsMenu(false);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                        >
                          <span className="inline-flex items-center gap-2.5 font-medium">
                            <CircleDot className="w-4.5 h-4.5" /> Protractor
                          </span>
                          <span className="text-xs text-slate-500">
                            {virtualTools.protractor ? 'On' : 'Off'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVirtualTools((t) => ({ ...t, compass: !t.compass }));
                            setShowMathToolsMenu(false);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                        >
                          <span className="inline-flex items-center gap-2.5 font-medium">
                            <Compass className="w-4.5 h-4.5" /> Compass
                          </span>
                          <span className="text-xs text-slate-500">
                            {virtualTools.compass ? 'On' : 'Off'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSlideChange((prev) => ({
                              ...prev,
                              curtain: {
                                enabled: !prev.curtain?.enabled,
                                edge: prev.curtain?.edge || 'top',
                                coverage: prev.curtain?.coverage || 50,
                              },
                            }));
                            setShowMathToolsMenu(false);
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 flex items-center justify-between"
                        >
                          <span className="inline-flex items-center gap-2.5 font-medium">
                            <EyeOff className="w-4.5 h-4.5" /> Screen Shade
                          </span>
                          <span className="text-xs text-slate-500">
                            {currentSlide.curtain?.enabled ? 'On' : 'Off'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      closeAllToolMenus();
                      setMathSelectMode((m) => !m);
                    }}
                    className={`px-3 py-2 rounded-xl inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap ${
                      mathSelectMode ? 'bg-blue-600' : 'hover:bg-slate-800'
                    }`}
                    title="Box-select part of your handwriting to convert to Math Type"
                  >
                    <Crop className="w-5 h-5" />
                    <span className="hidden lg:inline">
                      {mathSelectMode ? 'Cancel Box' : 'Box to Math'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runHandwritingRecognition()}
                    className="px-3 py-2 rounded-xl hover:bg-slate-800 inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
                    title="Recognize Handwritten Math"
                  >
                    <Sparkles className="w-5 h-5 text-sky-400" />
                    <span className="hidden lg:inline">
                      {selectedStrokeIds.length > 0
                        ? `Math Type (${selectedStrokeIds.length})`
                        : 'Recognize Math'}
                    </span>
                  </button>
                </>
              )}

              <div className="h-6 w-[1px] bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={fitWidthToViewport}
                className="px-3 py-2 rounded-xl hover:bg-slate-800 inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap"
                title="Fit Slide Horizontally to Screen"
              >
                <MoveHorizontal className="w-5 h-5" />
                <span className="hidden md:inline">Fit Width</span>
              </button>
              <button
                type="button"
                onClick={fitBoardToViewport}
                className="p-2.5 rounded-xl hover:bg-slate-800"
                title="Fit Whole Page to Screen"
              >
                <Maximize2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() =>
                  handleSlideChange((prev) => ({
                    ...prev,
                    curtain: {
                      enabled: !prev.curtain?.enabled,
                      edge: prev.curtain?.edge || 'top',
                      coverage: prev.curtain?.coverage || 50,
                    },
                  }))
                }
                className={`p-2.5 rounded-xl ${
                  currentSlide.curtain?.enabled ? 'bg-sky-600' : 'hover:bg-slate-800'
                }`}
                title="Toggle Screen Shade"
              >
                <EyeOff className="w-5 h-5" />
              </button>

              <div className="h-6 w-[1px] bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setPresentMode(false);
                }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Minimize2 className="w-4.5 h-4.5" />
                Exit
              </button>
            </div>
          )}

          {/* Read-Only Cloud Link Banner */}
          {isReadOnlyLink && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-white border border-slate-300 rounded-xl shadow-md px-4 py-2 flex items-center gap-3 text-sm">
              <span className="font-medium text-slate-700">
                Viewing shared class notes ({deck.authorName || 'Teacher'})
              </span>
              {user ? (
                <button
                  type="button"
                  onClick={handleSavePersonalNow}
                  className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg"
                >
                  Save Copy to My Library
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white font-semibold rounded-lg"
                >
                  Sign In to Edit Copy
                </button>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Bottom Slide Strip (Edit Mode) — Quick Prev/Next on bottom-left */}
      {!presentMode && (
        <footer className="h-16 px-5 bg-white border-t border-slate-200 flex items-center justify-between gap-4 shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            {/* Bottom-Left Quick Prev / Next Navigation */}
            <div className="flex items-center gap-1 border border-slate-200 rounded-xl px-1.5 py-1 bg-slate-50 shrink-0">
              <button
                type="button"
                disabled={currentSlideIdx === 0}
                onClick={() => {
                  setCurrentSlideIdx((i) => Math.max(0, i - 1));
                  setSelectedElementId(null);
                }}
                className="p-2 hover:bg-white rounded-lg disabled:opacity-35 text-slate-700"
                title="Previous Slide"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-sm font-mono-math text-slate-700 px-1.5 tabular-nums whitespace-nowrap">
                {currentSlideIdx + 1} / {deck.slides.length}
              </span>
              <button
                type="button"
                disabled={currentSlideIdx >= deck.slides.length - 1}
                onClick={() => {
                  setCurrentSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1));
                  setSelectedElementId(null);
                }}
                className="p-2 hover:bg-white rounded-lg disabled:opacity-35 text-slate-700"
                title="Next Slide"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto py-1">
              <span className="text-sm font-medium text-slate-500 inline-flex items-center gap-1.5 shrink-0 mr-1">
                <Layers className="w-4.5 h-4.5" />
                Slides
              </span>
              {deck.slides.map((s, idx) => {
                const isDraggingThis = dragSlideIdx === idx;
                const isDropHere = dropTargetIdx === idx && dragSlideIdx !== null && dragSlideIdx !== idx;
                const canReorder = !isReadOnlyLink && deck.slides.length > 1;
                return (
                  <button
                    key={s.id}
                    ref={(el) => {
                      if (el) slideChipRefs.current.set(s.id, el);
                      else slideChipRefs.current.delete(s.id);
                    }}
                    type="button"
                    onPointerDown={(e) => {
                      if (!canReorder || (e.pointerType === 'mouse' && e.button !== 0)) return;
                      const startX = e.clientX;
                      const startY = e.clientY;
                      slideDragRef.current = {
                        fromIdx: idx,
                        startX,
                        startY,
                        dragging: false,
                        targetIdx: idx,
                      };

                      const handleWindowMove = (ev: PointerEvent) => {
                        const drag = slideDragRef.current;
                        if (!drag) return;
                        if (!drag.dragging) {
                          if (Math.hypot(ev.clientX - drag.startX, ev.clientY - drag.startY) < 7) {
                            return;
                          }
                          drag.dragging = true;
                          setDragSlideIdx(drag.fromIdx);
                        }
                        let bestIdx = drag.fromIdx;
                        let bestDist = Infinity;
                        deck.slides.forEach((slideItem, candidateIdx) => {
                          const node = slideChipRefs.current.get(slideItem.id);
                          if (!node) return;
                          const rect = node.getBoundingClientRect();
                          const midX = rect.left + rect.width / 2;
                          const dist = Math.abs(ev.clientX - midX);
                          if (dist < bestDist) {
                            bestDist = dist;
                            bestIdx = candidateIdx;
                          }
                        });
                        drag.targetIdx = bestIdx;
                        setDropTargetIdx(bestIdx);
                      };

                      const handleWindowUp = () => {
                        window.removeEventListener('pointermove', handleWindowMove);
                        window.removeEventListener('pointerup', handleWindowUp);
                        window.removeEventListener('pointercancel', handleWindowUp);
                        const drag = slideDragRef.current;
                        slideDragRef.current = null;
                        setDragSlideIdx(null);
                        setDropTargetIdx(null);
                        if (drag?.dragging) {
                          justDraggedSlideRef.current = true;
                          window.setTimeout(() => {
                            justDraggedSlideRef.current = false;
                          }, 50);
                          if (drag.targetIdx !== drag.fromIdx) {
                            reorderSlide(drag.fromIdx, drag.targetIdx);
                          }
                        }
                      };

                      window.addEventListener('pointermove', handleWindowMove);
                      window.addEventListener('pointerup', handleWindowUp);
                      window.addEventListener('pointercancel', handleWindowUp);
                    }}
                    onClick={() => {
                      if (justDraggedSlideRef.current) return;
                      setCurrentSlideIdx(idx);
                      setSelectedElementId(null);
                    }}
                    title={canReorder ? 'Click to switch slide · Drag to reorder' : s.title}
                    className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-all select-none ${
                      canReorder ? 'cursor-grab active:cursor-grabbing touch-none' : ''
                    } ${
                      idx === currentSlideIdx
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    } ${isDraggingThis ? 'opacity-45 scale-95' : ''} ${
                      isDropHere && dragSlideIdx !== null && dragSlideIdx < idx
                        ? 'border-r-4 border-r-blue-600 ring-2 ring-blue-500/40'
                        : isDropHere && dragSlideIdx !== null && dragSlideIdx > idx
                          ? 'border-l-4 border-l-blue-600 ring-2 ring-blue-500/40'
                          : ''
                    }`}
                  >
                    {canReorder && (
                      <GripVertical
                        className={`w-3.5 h-3.5 shrink-0 ${
                          idx === currentSlideIdx ? 'text-blue-200' : 'text-slate-400'
                        }`}
                      />
                    )}
                    <span className="font-mono-math">{idx + 1}.</span>
                    <span>{s.title}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {!isReadOnlyLink && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => pdfAppendInputRef.current?.click()}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-sm font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                title="Import PDF pages into slideshow"
              >
                <FileUp className="w-4.5 h-4.5 text-blue-700" />
                Import PDF
              </button>
              <button
                type="button"
                onClick={addSlide}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4.5 h-4.5" />
                Add Slide
              </button>
              <button
                type="button"
                onClick={duplicateSlide}
                className="p-2.5 border border-slate-300 hover:bg-slate-100 rounded-xl text-slate-700"
                title="Duplicate Slide"
              >
                <CopyPlus className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                disabled={deck.slides.length <= 1}
                onClick={deleteCurrentSlide}
                className="p-2.5 border border-slate-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-35 rounded-xl text-slate-700"
                title="Delete Slide"
              >
                <Trash2 className="w-4.5 h-4.5" />
              </button>
            </div>
          )}
        </footer>
      )}

      {/* Hidden PDF File Inputs for direct slideshow import */}
      <input
        ref={pdfAppendInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePdfImport(f, 'append');
          e.target.value = '';
        }}
      />
      <input
        ref={pdfReplaceInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handlePdfImport(f, 'replace');
          e.target.value = '';
        }}
      />

      {/* Virtual Ruler, Protractor & Compass Overlays */}
      <VirtualMathTools
        activeTools={virtualTools}
        onCloseTool={(t) => setVirtualTools((prev) => ({ ...prev, [t]: false }))}
        onStampLine={(x1, y1, x2, y2) => {
          const rect = mainRef.current?.getBoundingClientRect();
          const ox = rect ? rect.left : 0;
          const oy = rect ? rect.top : 0;
          const wx1 = (x1 - ox - viewport.x) / viewport.scale;
          const wy1 = (y1 - oy - viewport.y) / viewport.scale;
          const wx2 = (x2 - ox - viewport.x) / viewport.scale;
          const wy2 = (y2 - oy - viewport.y) / viewport.scale;
          insertBoardElement({
            id: createId('rul'),
            kind: 'shape',
            shapeKind: 'line',
            x: wx1,
            y: wy1,
            w: wx2 - wx1,
            h: wy2 - wy1,
            strokeColor: penColor,
            fillColor: 'transparent',
            strokeWidth: Math.max(2, penSize),
          });
        }}
        onStampAngle={(vx, vy, baseAngleDeg, measureDeg) => {
          const rect = mainRef.current?.getBoundingClientRect();
          const ox = rect ? rect.left : 0;
          const oy = rect ? rect.top : 0;
          const wvx = (vx - ox - viewport.x) / viewport.scale;
          const wvy = (vy - oy - viewport.y) / viewport.scale;
          const rayLen = 180 / viewport.scale;
          const baseRad = (baseAngleDeg * Math.PI) / 180;
          const measRad = ((baseAngleDeg - measureDeg) * Math.PI) / 180;
          handleSlideChange(
            (prev) => ({
              ...prev,
              elements: [
                ...prev.elements,
                {
                  id: createId('ang1'),
                  kind: 'shape',
                  shapeKind: 'arrow',
                  x: wvx,
                  y: wvy,
                  w: Math.cos(baseRad) * rayLen,
                  h: Math.sin(baseRad) * rayLen,
                  strokeColor: penColor,
                  fillColor: 'transparent',
                  strokeWidth: Math.max(2, penSize),
                },
                {
                  id: createId('ang2'),
                  kind: 'shape',
                  shapeKind: 'arrow',
                  x: wvx,
                  y: wvy,
                  w: Math.cos(measRad) * rayLen,
                  h: Math.sin(measRad) * rayLen,
                  strokeColor: '#DC2626',
                  fillColor: 'transparent',
                  strokeWidth: Math.max(2, penSize),
                },
              ],
            }),
            true,
          );
          showToast(`Stamped ${measureDeg}° angle onto slide`);
        }}
        onStampCompassArc={(cx, cy, radius) => {
          const rect = mainRef.current?.getBoundingClientRect();
          const offsetX = rect ? cx - rect.left : cx;
          const offsetY = rect ? cy - rect.top : cy;
          const wx = (offsetX - viewport.x) / viewport.scale;
          const wy = (offsetY - viewport.y) / viewport.scale;
          const wr = radius / viewport.scale;
          insertBoardElement({
            id: createId('cmp'),
            kind: 'shape',
            shapeKind: 'circle',
            x: wx - wr,
            y: wy - wr,
            w: wr * 2,
            h: wr * 2,
            strokeColor: penColor,
            fillColor: 'transparent',
            strokeWidth: Math.max(2, penSize),
          });
        }}
      />

      {/* Live App / Web Ink Overlay */}
      {showWebOverlay && (
        <WebAnnotatorOverlay
          onClose={() => setShowWebOverlay(false)}
          onCaptureToSlide={(dataUrl, title) => {
            insertBoardElement({
              id: createId('cap'),
              kind: 'image',
              x: 60,
              y: 40,
              w: 1160,
              h: 640,
              src: dataUrl,
              caption: title,
            });
            showToast('Saved annotated capture onto current slide.');
          }}
          onCaptureWebToSlide={({ url, title, strokes: overlayStrokes, canvasWidth, canvasHeight }) => {
            const frameX = 40;
            const frameY = 36;
            const frameW = 1200;
            const frameH = 648;
            const sx = frameW / Math.max(canvasWidth, 1);
            const sy = frameH / Math.max(canvasHeight, 1);
            const mappedStrokes: Stroke[] = overlayStrokes.map((st) => ({
              ...st,
              id: createId('webink'),
              width: Math.max(2, Math.round(st.width * Math.min(sx, sy))),
              points: st.points.map((p) => ({
                ...p,
                x: frameX + p.x * sx,
                y: frameY + p.y * sy,
              })),
            }));
            const frameId = createId('web');
            handleSlideChange(
              (prev) => ({
                ...prev,
                elements: [
                  ...prev.elements,
                  {
                    id: frameId,
                    kind: 'webframe',
                    x: frameX,
                    y: frameY,
                    w: frameW,
                    h: frameH,
                    title,
                    url,
                  },
                ],
                strokes: [...prev.strokes, ...mappedStrokes],
              }),
              true,
            );
            setSelectedElementId(frameId);
            setToolMode('select');
            showToast(`Saved ${title} & ${mappedStrokes.length} ink strokes onto slide.`);
          }}
        />
      )}

      {/* Teacher Presentation Library & Import/Export Modal */}
      {showLibraryModal && (
        <LibraryModal
          user={user}
          currentDeck={deck}
          sharedDecks={sharedDecks}
          personalDecks={personalDecks}
          loading={libraryLoading}
          onClose={() => setShowLibraryModal(false)}
          onSignIn={handleSignIn}
          onSignOut={async () => {
            try {
              await signOutTeacher();
              showToast('Signed out');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Sign-out failed.');
            }
          }}
          onOpenSharedDeck={handleOpenSharedDeck}
          onOpenPersonalDeck={handleOpenPersonalDeck}
          onSavePersonalCopy={handleSavePersonalNow}
          onPublishToShared={handlePublishShared}
          onDeleteDeck={async (col, id) => {
            try {
              await deleteDeckFromCloud(col, id);
              if (user) await refreshLibraries(user);
              showToast('Deleted presentation.');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not delete presentation.');
            }
          }}
          onCreateCloudLink={async () => {
            if (!user) return null;
            try {
              const url = await createShareableCloudLink(user, deck);
              showToast('Created shareable cloud link.');
              return url;
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not create cloud link.');
              return null;
            }
          }}
          onSeedStarterLessons={async () => {
            if (!user) return;
            try {
              await seedStarterSharedLessons(user);
              await refreshLibraries(user);
              showToast('Added 3 starter high school math lessons to Shared Library.');
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Could not add starter lessons.');
            }
          }}
          onNewBlankDeck={() => {
            isDirtyRef.current = false;
            setDeck(createEmptyBlankDeck());
            setCurrentSlideIdx(0);
            setUndoStack([]);
            setRedoStack([]);
          }}
          onImportPdf={handlePdfImport}
          onImportJson={async (file) => {
            try {
              const loaded = await importDeckFromJsonFile(file);
              isDirtyRef.current = true;
              setDeck(loaded);
              setCurrentSlideIdx(0);
              showToast(`Loaded "${loaded.title}"`);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Invalid file.');
            }
          }}
          onImportImageSlide={handleImageSlideImport}
          onExportPdf={() => exportDeckToPdf(deck)}
          onExportJson={() => exportDeckAsEditableJson(deck)}
          onExportPng={() => exportSlideToPng(currentSlide)}
        />
      )}

      {/* Insert Math Tool / Interactive Activity Modal */}
      {insertModalTab && (
        <InsertMediaModal
          initialTab={insertModalTab}
          onClose={() => setInsertModalTab(null)}
          onInsertElement={insertBoardElement}
        />
      )}

      {/* AI Handwriting & Math Equation Recognition Modal */}
      {recognitionState.open && (
        <MathRecognitionModal
          loading={recognitionState.loading}
          error={recognitionState.error}
          result={recognitionState.result}
          previewDataUrl={recognitionState.previewDataUrl}
          hasSelectedStrokes={
            recognitionState.targetStrokeIds.length > 0 &&
            recognitionState.targetStrokeIds.length < currentSlide.strokes.length
          }
          onClose={() => setRecognitionState((p) => ({ ...p, open: false }))}
          onInsertEquation={(res) => {
            const box = recognitionState.targetBounds;
            insertBoardElement({
              id: createId('eq'),
              kind: 'equation',
              x: box ? box.x : 160,
              y: box ? box.y : 160,
              w: box ? Math.max(320, box.w) : 400,
              h: box ? Math.max(105, box.h) : 120,
              latex: res.latex,
              plainText: res.recognizedText,
              color: '#1D4ED8',
              fontSize: 22,
              solution: res.solution,
              steps: res.steps,
              showSolution: false,
            });
          }}
          onReplaceWithEquation={(res) => {
            const removeSet = new Set(recognitionState.targetStrokeIds);
            const box = recognitionState.targetBounds;
            const eqId = createId('eq');
            handleSlideChange(
              (prev) => ({
                ...prev,
                strokes: prev.strokes.filter((s) => !removeSet.has(s.id)),
                elements: [
                  ...prev.elements,
                  {
                    id: eqId,
                    kind: 'equation',
                    x: box ? box.x : 160,
                    y: box ? box.y : 160,
                    w: box ? Math.max(320, box.w) : 400,
                    h: box ? Math.max(105, box.h) : 120,
                    latex: res.latex,
                    plainText: res.recognizedText,
                    color: '#1D4ED8',
                    fontSize: 24,
                    solution: res.solution,
                    steps: res.steps,
                    showSolution: false,
                  },
                ],
              }),
              true,
            );
            setSelectedStrokeIds([]);
            setSelectedElementId(eqId);
            setToolMode('select');
          }}
          onInsertRevealCard={(res) => {
            const promptMath = (res.latex || res.recognizedText || '').trim();
            insertBoardElement({
              id: createId('rev'),
              kind: 'reveal',
              x: 180,
              y: 180,
              w: 400,
              h: 170,
              prompt: promptMath ? `Solve: $${promptMath}$` : 'Solve:',
              answerLatex: res.solution,
              answerText: res.solution,
              revealed: false,
              accentColor: '#059669',
            });
          }}
          onInsertGraph={(expr) => {
            insertBoardElement({
              id: createId('grp'),
              kind: 'graph',
              x: 140,
              y: 140,
              w: 440,
              h: 330,
              title: `Graph of ${expr}`,
              functions: [{ id: createId('fn'), expr, color: '#1D4ED8', visible: true }],
              points: [],
              xMin: -8,
              xMax: 8,
              yMin: -8,
              yMax: 8,
            });
          }}
          onInsertText={(text) => {
            const box = recognitionState.targetBounds;
            insertBoardElement({
              id: createId('txt'),
              kind: 'text',
              x: box ? box.x : 180,
              y: box ? box.y : 180,
              w: box ? Math.max(260, box.w) : 360,
              h: box ? Math.max(70, box.h) : 80,
              text,
              color: '#0F172A',
              fontSize: 22,
              fontFamily: 'sans',
            });
          }}
          onReplaceWithText={(text) => {
            const removeSet = new Set(recognitionState.targetStrokeIds);
            const box = recognitionState.targetBounds;
            const txtId = createId('txt');
            handleSlideChange(
              (prev) => ({
                ...prev,
                strokes: prev.strokes.filter((s) => !removeSet.has(s.id)),
                elements: [
                  ...prev.elements,
                  {
                    id: txtId,
                    kind: 'text',
                    x: box ? box.x : 180,
                    y: box ? box.y : 180,
                    w: box ? Math.max(260, box.w) : 360,
                    h: box ? Math.max(70, box.h) : 80,
                    text,
                    color: '#0F172A',
                    fontSize: 22,
                    fontFamily: 'sans',
                  },
                ],
              }),
              true,
            );
            setSelectedStrokeIds([]);
            setSelectedElementId(txtId);
            setToolMode('select');
          }}
        />
      )}

      {/* Quiet Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-16 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg border border-slate-700">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

function ShapeInspectorBar({
  shape,
  onChange,
}: {
  shape: ShapeElement;
  onChange: (patch: Partial<ShapeElement>) => void;
}) {
  const isLine = isLineShapeKind(shape.shapeKind);
  const lineStyle = shape.lineStyle || (shape.dashed || shape.shapeKind === 'dashed-line' ? 'dashed' : 'solid');
  const startArrow = shape.startArrow ?? shape.shapeKind === 'double-arrow';
  const endArrow = shape.endArrow ?? (shape.shapeKind === 'arrow' || shape.shapeKind === 'double-arrow');
  const lineLength = Math.round(Math.hypot(shape.w, shape.h));
  const lineAngle = Math.round((Math.atan2(-shape.h, shape.w) * 180) / Math.PI);

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-3 right-3 z-20 bg-white/95 border border-slate-200 rounded-2xl shadow-lg px-4 py-2 flex flex-wrap items-center gap-2.5 text-sm max-w-[880px]"
    >
      {/* Outline Color */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-semibold text-slate-500 mr-0.5">Stroke:</span>
        {PEN_COLORS.slice(0, 7).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange({ strokeColor: c })}
            style={{ backgroundColor: c }}
            className={`w-6 h-6 rounded-full border ${
              shape.strokeColor === c ? 'ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
            }`}
            title={`Stroke color ${c}`}
          />
        ))}
        <input
          type="color"
          value={shape.strokeColor}
          onChange={(e) => onChange({ strokeColor: e.target.value })}
          className="w-6 h-6 rounded cursor-pointer border border-slate-300"
          title="Custom stroke color"
        />
      </div>

      {/* Fill Color (for 2D Shapes) */}
      {!isLine && (
        <>
          <div className="h-5 w-[1px] bg-slate-200" />
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 mr-0.5">Fill:</span>
            {SHAPE_FILLS.map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => onChange({ fillColor: f.value })}
                style={{
                  backgroundColor: f.value === 'transparent' ? '#F8FAFC' : f.value,
                }}
                className={`w-6 h-6 rounded border text-xs flex items-center justify-center ${
                  shape.fillColor === f.value ? 'ring-2 ring-blue-600 ring-offset-1' : 'border-slate-300'
                }`}
                title={`Fill: ${f.label}`}
              >
                {f.value === 'transparent' ? '∅' : ''}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="h-5 w-[1px] bg-slate-200" />

      {/* Outline Thickness */}
      <div className="flex items-center gap-1">
        {SHAPE_WIDTHS.map((w) => (
          <button
            key={w}
            type="button"
            onClick={() => onChange({ strokeWidth: w })}
            className={`px-2 py-1 rounded-lg font-mono-math text-xs ${
              shape.strokeWidth === w
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title={`Stroke thickness ${w}px`}
          >
            {w}px
          </button>
        ))}
      </div>

      <div className="h-5 w-[1px] bg-slate-200" />

      {/* Solid / Dashed / Dotted */}
      <div className="flex items-center bg-slate-100 rounded-xl p-0.5">
        {(['solid', 'dashed', 'dotted'] as const).map((styleOpt) => (
          <button
            key={styleOpt}
            type="button"
            onClick={() =>
              onChange({
                lineStyle: styleOpt,
                dashed: styleOpt === 'dashed',
              })
            }
            className={`px-2.5 py-1 rounded-lg text-xs capitalize font-medium ${
              lineStyle === styleOpt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {styleOpt}
          </button>
        ))}
      </div>

      {/* Line-specific Arrowheads + Length/Angle Readout */}
      {isLine ? (
        <>
          <div className="h-5 w-[1px] bg-slate-200" />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange({ startArrow: !startArrow })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                startArrow
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Toggle arrow on start endpoint"
            >
              ← Start
            </button>
            <button
              type="button"
              onClick={() => onChange({ endArrow: !endArrow })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                endArrow
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Toggle arrow on end endpoint"
            >
              End →
            </button>
          </div>
          <span className="text-xs font-mono-math text-slate-500 ml-0.5">
            {lineLength}px · {lineAngle}°
          </span>
        </>
      ) : (
        <>
          <div className="h-5 w-[1px] bg-slate-200" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChange({ rotation: (((shape.rotation || 0) - 15) % 360 + 360) % 360 })}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-mono-math"
              title="Rotate -15°"
            >
              -15°
            </button>
            <button
              type="button"
              onClick={() => onChange({ rotation: 0 })}
              className="px-2 py-1 rounded-lg hover:bg-slate-100 text-xs font-mono-math text-slate-700"
              title="Reset rotation to 0°"
            >
              {Math.round(shape.rotation || 0)}°
            </button>
            <button
              type="button"
              onClick={() => onChange({ rotation: ((shape.rotation || 0) + 15) % 360 })}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-mono-math"
              title="Rotate +15°"
            >
              +15°
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ToolButton({
  active,
  onClick,
  label,
  tooltip,
  icon: Icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  tooltip?: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={tooltip || label}
      aria-label={tooltip || label}
      className={`w-16 h-[46px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
        active
          ? 'bg-blue-700 text-white shadow-sm'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <Icon className="w-5 h-5" />
      <span className="text-[11px] font-semibold leading-none">{label}</span>
    </button>
  );
}

