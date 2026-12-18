import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  Bold,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  ClipboardPaste,
  Compass,
  Copy,
  CopyPlus,
  Eraser,
  EyeOff,
  Feather,
  FileDown,
  FileUp,
  FolderOpen,
  Globe,
  GripHorizontal,
  GripVertical,
  Hand,
  Highlighter,
  Italic,
  Layers,
  LayoutGrid,
  LogIn,
  Maximize2,
  Minimize2,
  Moon,
  MousePointer2,
  MoveHorizontal,
  Pen,
  Pencil,
  Plus,
  Presentation,
  Radio,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Settings2,
  Shapes,
  Sigma,
  SlidersHorizontal,
  SquareX,
  Sun,
  Trash2,
  TrendingUp,
  Type,
  Underline,
  Undo2,
  Users,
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
import { createEmptyBlankDeck } from './lib/seedDecks';
import {
  createId,
  MATH_SYMBOL_GROUPS,
  resolveShapeFill,
  TEXT_FONT_OPTIONS,
} from './lib/mathUtils';
import {
  computeAngleLabelBounds,
  recomputeSlideAngleLabels,
} from './lib/angleLabelUtils';
import type {
  AngleLabelElement,
  BackgroundType,
  BoardElement,
  Deck,
  FontFamilyOption,
  InputGestureSettings,
  LibraryDeckMeta,
  LiveClassSession,
  LiveParticipant,
  PenType,
  PlottedPoint,
  ShapeElement,
  ShapeKind,
  Slide,
  Stroke,
  ToolMode,
} from './types/board';
import {
  type AngleLabelDefaults,
  DEFAULT_PAGE_HEIGHT,
  isLineShapeKind,
  PAGE_WIDTH,
  WhiteboardCanvas,
} from './components/WhiteboardCanvas';
import { VirtualMathTools, type ActiveMathToolState } from './components/VirtualMathTools';
import {
  WebAnnotatorOverlay,
  type InkOverDockSide,
  type InkOverLoadRequest,
} from './components/WebAnnotatorOverlay';
import { LibraryModal } from './components/LibraryModal';
import { InsertMediaModal, type InsertTab } from './components/InsertMediaModal';
import { DesmosIcon, InkOverIcon, InkOverLockup } from './components/InkOverLogo';
import { LiveBroadcastModal } from './components/LiveBroadcastModal';
import { StudentJoinModal, type JoinedStudentConnection } from './components/StudentJoinModal';
import { StudentLiveViewer } from './components/StudentLiveViewer';
import {
  AngleMeasureIcon,
  DEFAULT_TOOLBAR_CONFIG,
  loadSavedToolbarConfig,
  TOOLBAR_STORAGE_KEY,
  ToolbarCustomizerModal,
  type ToolbarConfig,
  type ToolbarSize,
  type ToolbarToolId,
} from './components/ToolbarCustomizerModal';
import { SlidePreviewCanvas } from './components/SlidePreviewCard';
import {
  ensureTeacherClassCode,
  normalizeClassCode,
  startLiveBroadcast,
  stopLiveBroadcast,
  subscribeLiveParticipants,
  syncLiveActiveSlide,
  syncLiveSlideMeta,
} from './lib/liveClassService';

const THEME_STORAGE_KEY = 'inkover_theme_v1';
const LEGACY_THEME_STORAGE_KEY = 'axiomboard_theme_v1';
const TOOL_SETTINGS_LAYOUT_KEY = 'inkover_tool_settings_layout_v1';

interface ToolSettingsLayoutState {
  x: number | null;
  y: number | null;
  orientation: 'vertical' | 'horizontal';
}

function loadSavedToolSettingsLayout(): ToolSettingsLayoutState {
  try {
    const raw = localStorage.getItem(TOOL_SETTINGS_LAYOUT_KEY);
    if (!raw) return { x: null, y: null, orientation: 'vertical' };
    const parsed = JSON.parse(raw) as Partial<ToolSettingsLayoutState>;
    return {
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : null,
      y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : null,
      orientation: parsed.orientation === 'horizontal' ? 'horizontal' : 'vertical',
    };
  } catch {
    return { x: null, y: null, orientation: 'vertical' };
  }
}

const PEN_COLORS = [
  '#142033',
  '#155DFC',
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
  { label: 'Blue', value: '#1D4ED8' },
  { label: 'Sky', value: '#0284C7' },
  { label: 'Green', value: '#059669' },
  { label: 'Red', value: '#DC2626' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Purple', value: '#7C3AED' },
  { label: 'White', value: '#FFFFFF' },
];

const CANVAS_COLOR_PRESETS: { label: string; value: string }[] = [
  { label: 'Crisp White', value: '#FEFEFE' },
  { label: 'Warm Cream', value: '#FEFCE8' },
  { label: 'Soft Paper', value: '#F1F5F9' },
  { label: 'Sky Tint', value: '#EFF6FF' },
  { label: 'Soft Mint', value: '#ECFDF5' },
  { label: 'Soft Rose', value: '#FFF1F2' },
  { label: 'Slate Chalkboard', value: '#1E293B' },
  { label: 'Green Chalkboard', value: '#143326' },
  { label: 'Deep Navy', value: '#172554' },
  { label: 'Midnight Black', value: '#0F172A' },
];

function isCanvasHexDark(color: string): boolean {
  const clean = color.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return 0.299 * r + 0.587 * g + 0.114 * b < 140;
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.299 * r + 0.587 * g + 0.114 * b < 140;
  }
  return false;
}

const SHAPE_CATEGORIES: { category: string; items: { kind: ShapeKind; label: string }[] }[] = [
  {
    category: 'Lines & Angles',
    items: [
      { kind: 'line', label: 'Line Segment' },
      { kind: 'arrow', label: 'Arrow / Ray' },
      { kind: 'double-arrow', label: 'Double Arrow' },
      { kind: 'dashed-line', label: 'Dashed Line' },
      { kind: 'dotted-line', label: 'Dotted Line' },
      { kind: 'perpendicular', label: 'Perpendicular ⊥' },
      { kind: 'parallel-lines', label: 'Parallel ∥' },
      { kind: 'angle-acute', label: 'Angle' },
    ],
  },
  {
    category: '2D Geometry',
    items: [
      { kind: 'rect', label: 'Rectangle' },
      { kind: 'rounded-rect', label: 'Rounded Rect' },
      { kind: 'circle', label: 'Circle / Ellipse' },
      { kind: 'semicircle', label: 'Semicircle' },
      { kind: 'triangle', label: 'Triangle' },
      { kind: 'right-triangle', label: 'Right Triangle' },
      { kind: 'diamond', label: 'Rhombus' },
      { kind: 'parallelogram', label: 'Parallelogram' },
      { kind: 'trapezoid', label: 'Trapezoid' },
      { kind: 'pentagon', label: 'Pentagon' },
      { kind: 'hexagon', label: 'Hexagon' },
      { kind: 'octagon', label: 'Octagon' },
    ],
  },
  {
    category: '3D Solids',
    items: [
      { kind: 'cube', label: 'Cube / Prism' },
      { kind: 'cylinder', label: 'Cylinder' },
      { kind: 'cone', label: 'Cone' },
      { kind: 'sphere', label: 'Sphere' },
      { kind: 'pyramid', label: 'Pyramid' },
      { kind: 'triangular-prism', label: 'Triangular Prism' },
    ],
  },
  {
    category: 'Algebra & Graphs',
    items: [
      { kind: 'axes', label: 'XY Plane (4-Quad)' },
      { kind: 'quadrant-1', label: '1st Quadrant' },
      { kind: 'number-line', label: 'Number Line' },
      { kind: 'parabola', label: 'Parabola y=x²' },
      { kind: 'abs-v', label: 'Absolute Val |x|' },
      { kind: 'sine-wave', label: 'Sine Wave' },
      { kind: 'cos-wave', label: 'Cos Wave' },
      { kind: 'venn-2', label: 'Venn Diagram' },
    ],
  },
  {
    category: 'Diagrams & Objects',
    items: [
      { kind: 'star', label: '5-Point Star' },
      { kind: 'speech-bubble', label: 'Callout Bubble' },
      { kind: 'brace-left', label: 'Curly Brace {' },
      { kind: 'cross-plus', label: 'Plus / Cross' },
      { kind: 'grid-box', label: 'Area Grid' },
      { kind: 'fraction-bar', label: 'Fraction Bar' },
    ],
  },
];

export default function App() {
  // Deck & Slide state — always open to a fresh, unsaved blank untitled presentation
  const [deck, setDeck] = useState<Deck>(() => createEmptyBlankDeck());

  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const [undoStack, setUndoStack] = useState<Slide[][]>([]);
  const [redoStack, setRedoStack] = useState<Slide[][]>([]);

  // Tooling state
  const [toolMode, setToolMode] = useState<ToolMode>('pen');
  const [penType, setPenType] = useState<PenType>('ballpoint');
  const [penColor, setPenColor] = useState('#155DFC');
  const [penSize, setPenSize] = useState(4);
  const [eraserSize, setEraserSize] = useState(22);
  const [shapeKind, setShapeKind] = useState<ShapeKind>('right-triangle');
  const [axesDefaultStep, setAxesDefaultStep] = useState<number>(1);
  const [axesDefaultShowGrid, setAxesDefaultShowGrid] = useState<boolean>(true);
  const [defaultShowTransversal, setDefaultShowTransversal] = useState<boolean>(false);
  const [defaultTransversalAngle, setDefaultTransversalAngle] = useState<number>(65);
  const [defaultAngleMeasure, setDefaultAngleMeasure] = useState<number>(45);
  const [defaultShowAngleMeasure, setDefaultShowAngleMeasure] = useState<boolean>(true);
  const [defaultGridRows, setDefaultGridRows] = useState<number>(3);
  const [defaultGridCols, setDefaultGridCols] = useState<number>(3);
  const [defaultFractionNum, setDefaultFractionNum] = useState<number>(1);
  const [defaultFractionDen, setDefaultFractionDen] = useState<number>(4);
  const [angleLabelDefaults, setAngleLabelDefaults] = useState<AngleLabelDefaults>({
    displayMode: 'measure',
    variableText: 'x',
    showDegreeSymbol: true,
    precision: 'int',
    showArc: true,
    arcRadius: 26,
    arcStyle: 'auto',
    color: '#155DFC',
    fontSize: 15,
    showHalo: true,
  });
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<string[]>([]);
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
  const [toolSettingsCollapsed, setToolSettingsCollapsed] = useState(false);
  const [showShapeMenu, setShowShapeMenu] = useState(false);
  const [expandedShapeCats, setExpandedShapeCats] = useState<Record<string, boolean>>({
    'Lines & Angles': true,
    '2D Geometry': true,
    '3D Solids': false,
    'Algebra & Graphs': true,
    'Diagrams & Objects': false,
  });
  const [showMathToolsMenu, setShowMathToolsMenu] = useState(false);
  const [showPdfMenu, setShowPdfMenu] = useState(false);
  const [showCanvasColorMenu, setShowCanvasColorMenu] = useState(false);

  const closeAllToolMenus = useCallback(() => {
    setShowShapeMenu(false);
    setShowSymbolPopover(false);
    setShowMathToolsMenu(false);
    setShowGesturePopover(false);
    setShowPdfMenu(false);
    setShowCanvasColorMenu(false);
  }, []);

  // Modals & modes
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved =
        localStorage.getItem(THEME_STORAGE_KEY) || localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });
  const [presentMode, setPresentMode] = useState(false);
  const [inkOverMode, setInkOverMode] = useState<'closed' | 'overlay' | 'docked'>('closed');
  const [inkOverDockSide, setInkOverDockSide] = useState<InkOverDockSide>('right');
  const [inkOverSplitPct, setInkOverSplitPct] = useState(44);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const [inkOverMarginPreview, setInkOverMarginPreview] = useState<InkOverDockSide | null>(null);
  const [inkOverButtonDrag, setInkOverButtonDrag] = useState<{ x: number; y: number } | null>(null);
  const [inkOverLoadReq, setInkOverLoadReq] = useState<InkOverLoadRequest | null>(null);
  const [inkOverActiveUrl, setInkOverActiveUrl] = useState('https://www.desmos.com/calculator');
  const [fitWidthRequestNonce, setFitWidthRequestNonce] = useState(0);
  const workspaceRowRef = useRef<HTMLDivElement | null>(null);
  const inkOverDraggedRef = useRef(false);
  const isReadOnlyLink = deck.origin === 'cloud-link';
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [insertModalTab, setInsertModalTab] = useState<InsertTab | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toolbarConfig, setToolbarConfig] = useState<ToolbarConfig>(() => loadSavedToolbarConfig());
  const [showToolbarCustomizer, setShowToolbarCustomizer] = useState(false);
  const [middleToolbarOffset, setMiddleToolbarOffset] = useState({ x: 0, y: 0 });
  const middleToolbarOffsetRef = useRef(middleToolbarOffset);
  middleToolbarOffsetRef.current = middleToolbarOffset;
  const floatingToolbarRef = useRef<HTMLDivElement | null>(null);

  const [toolSettingsLayout, setToolSettingsLayout] = useState<ToolSettingsLayoutState>(() =>
    loadSavedToolSettingsLayout(),
  );
  const toolSettingsLayoutRef = useRef(toolSettingsLayout);
  toolSettingsLayoutRef.current = toolSettingsLayout;
  const toolSettingsBoxRef = useRef<HTMLDivElement | null>(null);
  const toolSettingsCollapsedBtnRef = useRef<HTMLButtonElement | null>(null);
  const justDraggedToolSettingsRef = useRef(false);

  const [bottomTrayExpanded, setBottomTrayExpanded] = useState(false);
  const [bottomTrayHeight, setBottomTrayHeight] = useState(280);
  const bottomTrayHeightRef = useRef(bottomTrayHeight);
  bottomTrayHeightRef.current = bottomTrayHeight;
  const [editingSlideId, setEditingSlideId] = useState<string | null>(null);
  const [editingSlideTitle, setEditingSlideTitle] = useState('');
  const [copiedSlide, setCopiedSlide] = useState<Slide | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(toolbarConfig));
    } catch {
      // ignore storage errors
    }
  }, [toolbarConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(TOOL_SETTINGS_LAYOUT_KEY, JSON.stringify(toolSettingsLayout));
    } catch {
      // ignore storage errors
    }
  }, [toolSettingsLayout]);

  const verticalToolbarWidth =
    toolbarConfig.size === 'compact'
      ? toolbarConfig.showLabels
        ? 66
        : 52
      : toolbarConfig.size === 'large'
        ? toolbarConfig.showLabels
          ? 96
          : 72
        : toolbarConfig.showLabels
          ? 82
          : 60;
  const leftToolbarPx =
    !isReadOnlyLink && toolbarConfig.location === 'left' ? verticalToolbarWidth : 0;
  const rightToolbarPx =
    (!isReadOnlyLink && toolbarConfig.location === 'right' ? verticalToolbarWidth : 0) +
    (presentMode ? verticalToolbarWidth : 0);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      setPenColor((c) => {
        const up = c.toUpperCase();
        if (next === 'dark' && (up === '#0F172A' || up === '#142033' || up === '#000000')) {
          return '#F8FAFC';
        }
        if (next === 'light' && (up === '#F8FAFC' || up === '#FFFFFF')) {
          return '#142033';
        }
        return c;
      });
      return next;
    });
  }, []);

  // Firebase Auth & Libraries
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sharedDecks, setSharedDecks] = useState<LibraryDeckMeta[]>([]);
  const [personalDecks, setPersonalDecks] = useState<LibraryDeckMeta[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'saving' | 'saved' | 'error'>('local');

  // Live Classroom Broadcast (Teacher-Paced Screen Sync) & Student Join Portal
  const [teacherClassCode, setTeacherClassCode] = useState<string | null>(null);
  const [classCodeLoading, setClassCodeLoading] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveSession, setLiveSession] = useState<LiveClassSession | null>(null);
  const [liveParticipants, setLiveParticipants] = useState<LiveParticipant[]>([]);
  const [showLiveModal, setShowLiveModal] = useState(false);
  const [showStudentJoinModal, setShowStudentJoinModal] = useState(false);
  const [initialJoinCode, setInitialJoinCode] = useState('');
  const [studentConnection, setStudentConnection] = useState<JoinedStudentConnection | null>(null);

  const lastSyncedDeckMetaRef = useRef<{
    deckId: string;
    slideCount: number;
    slideIdx: number;
    title: string;
  } | null>(null);
  const lastSyncedSlideRef = useRef<Slide | null>(null);

  const autoSaveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);
  const mainRef = useRef<HTMLElement | null>(null);
  const pdfAppendInputRef = useRef<HTMLInputElement | null>(null);
  const pdfReplaceInputRef = useRef<HTMLInputElement | null>(null);

  const detectMarginSide = useCallback(
    (clientX: number, includeToolbarZone = false): InkOverDockSide | null => {
      const rect = workspaceRowRef.current?.getBoundingClientRect();
      const leftEdge = rect ? rect.left + leftToolbarPx : leftToolbarPx;
      const rightEdge = rect ? rect.right - rightToolbarPx : window.innerWidth - rightToolbarPx;
      const span = Math.max(300, rightEdge - leftEdge);
      const zone = Math.min(64, Math.max(36, span * 0.055));

      if (clientX <= leftEdge + zone && (includeToolbarZone || clientX >= leftEdge - 20)) {
        return 'left';
      }
      if (clientX >= rightEdge - zone) {
        return 'right';
      }
      return null;
    },
    [leftToolbarPx, rightToolbarPx],
  );

  const handleStartSplitResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const rowEl = workspaceRowRef.current;
      if (!rowEl) return;
      setIsResizingSplit(true);
      document.body.style.cursor = 'col-resize';

      const onMove = (ev: PointerEvent) => {
        const rect = rowEl.getBoundingClientRect();
        const usableWidth = Math.max(420, rect.width - leftToolbarPx - rightToolbarPx);
        const rawWidth =
          inkOverDockSide === 'left'
            ? ev.clientX - (rect.left + leftToolbarPx)
            : rect.right - rightToolbarPx - ev.clientX;
        const clampedWidth = Math.max(300, Math.min(usableWidth - 280, rawWidth));
        const pct = (clampedWidth / rect.width) * 100;
        setInkOverSplitPct(Number(pct.toFixed(2)));
      };

      const onUp = () => {
        setIsResizingSplit(false);
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [inkOverDockSide, leftToolbarPx, rightToolbarPx],
  );

  const handleMiddleToolbarDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...middleToolbarOffsetRef.current };
    const onMove = (ev: PointerEvent) => {
      setMiddleToolbarOffset({
        x: orig.x + (ev.clientX - startX),
        y: orig.y + (ev.clientY - startY),
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  const handleFloatingToolbarResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, edge: 'left' | 'right') => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const barEl = floatingToolbarRef.current;
      const containerEl = mainRef.current;
      if (!barEl) return;
      const startX = e.clientX;
      const startWidth = barEl.offsetWidth;
      const startOffsetX = middleToolbarOffsetRef.current.x;
      const maxW = Math.max(260, (containerEl?.clientWidth || window.innerWidth) - 24);
      const minW = 210;
      document.body.style.cursor = 'ew-resize';

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const rawW = edge === 'right' ? startWidth + dx : startWidth - dx;
        const nextW = Math.round(Math.max(minW, Math.min(maxW, rawW)));
        const actualDelta = nextW - startWidth;
        setMiddleToolbarOffset((prev) => ({
          ...prev,
          x: startOffsetX + (edge === 'right' ? actualDelta / 2 : -actualDelta / 2),
        }));
        setToolbarConfig((prev) => ({ ...prev, floatingWidthPx: nextW }));
      };

      const onUp = () => {
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [],
  );

  const handleToolSettingsDragStart = useCallback(
    (e: React.PointerEvent<HTMLElement>, isCollapsedTrigger = false) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      if (!isCollapsedTrigger) {
        e.preventDefault();
      }
      const mainEl = mainRef.current;
      const hostEl = isCollapsedTrigger
        ? toolSettingsCollapsedBtnRef.current
        : toolSettingsBoxRef.current;
      if (!mainEl || !hostEl) return;

      const mainRect = mainEl.getBoundingClientRect();
      const hostRect = hostEl.getBoundingClientRect();
      const startLeft = hostRect.left - mainRect.left;
      const startTop = hostRect.top - mainRect.top;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      justDraggedToolSettingsRef.current = false;

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!dragging && dist < (isCollapsedTrigger ? 5 : 3)) return;
        if (!dragging) {
          dragging = true;
          justDraggedToolSettingsRef.current = true;
        }
        const curMainRect = mainEl.getBoundingClientRect();
        const curW = hostEl.offsetWidth || hostRect.width;
        const curH = hostEl.offsetHeight || hostRect.height;
        const maxX = Math.max(8, curMainRect.width - curW - 8);
        const maxY = Math.max(8, curMainRect.height - curH - 8);
        const nextX = Math.round(Math.max(8, Math.min(maxX, startLeft + (ev.clientX - startX))));
        const nextY = Math.round(Math.max(8, Math.min(maxY, startTop + (ev.clientY - startY))));
        setToolSettingsLayout((prev) => ({ ...prev, x: nextX, y: nextY }));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (dragging) {
          window.setTimeout(() => {
            justDraggedToolSettingsRef.current = false;
          }, 60);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [],
  );

  const handleBottomTrayResize = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = bottomTrayHeightRef.current;
    document.body.style.cursor = 'ns-resize';

    const onMove = (ev: PointerEvent) => {
      const nextH = Math.round(Math.max(200, Math.min(520, startH + (startY - ev.clientY))));
      setBottomTrayHeight(nextH);
    };

    const onUp = () => {
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, []);

  const handleInkOverButtonPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      inkOverDraggedRef.current = false;

      const onMove = (ev: PointerEvent) => {
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!dragging && dist > 10) {
          dragging = true;
          inkOverDraggedRef.current = true;
        }
        if (!dragging) return;
        setInkOverButtonDrag({ x: ev.clientX, y: ev.clientY });
        setInkOverMarginPreview(detectMarginSide(ev.clientX, false));
      };

      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setInkOverButtonDrag(null);
        setInkOverMarginPreview(null);

        if (dragging) {
          const side = detectMarginSide(ev.clientX, false);
          if (side) {
            closeAllToolMenus();
            setInkOverDockSide(side);
            setInkOverMode('docked');
          }
          window.setTimeout(() => {
            inkOverDraggedRef.current = false;
          }, 0);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [closeAllToolMenus, detectMarginSide],
  );

  // Slide drag-to-reorder state & refs (pointer-based so mouse, stylus & touch all work)
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const slideChipRefs = useRef<Map<string, HTMLElement>>(new Map());
  const organizerCardRefs = useRef<Map<string, HTMLElement>>(new Map());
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

  // Test Firestore connection on boot + check ?share=<linkId> or ?join=<classCode>
  useEffect(() => {
    testConnection();
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get('share');
    const joinCode = params.get('join');
    if (joinCode) {
      setInitialJoinCode(normalizeClassCode(joinCode));
      setShowStudentJoinModal(true);
    } else if (shareId) {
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
          setClassCodeLoading(true);
          const code = await ensureTeacherClassCode(u);
          setTeacherClassCode(code);
          setClassCodeLoading(false);
          await refreshLibraries(u);
        } catch (err) {
          setClassCodeLoading(false);
          console.error('Teacher profile / library init failed:', err);
        }
      } else {
        setSharedDecks([]);
        setPersonalDecks([]);
        setTeacherClassCode(null);
        setIsLive(false);
        setLiveSession(null);
        setLiveParticipants([]);
      }
    });
    return unsub;
  }, [refreshLibraries]);

  // Auto-save edits to Personal Library only when signed in and working on a saved/forked cloud deck
  useEffect(() => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    if (!authReady || !user || !isDirtyRef.current || deck.origin === 'cloud-link') {
      return;
    }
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

  // Subscribe to connected students while Teacher Live Broadcast is active
  useEffect(() => {
    if (!isLive || !teacherClassCode) {
      setLiveParticipants([]);
      return;
    }
    const unsub = subscribeLiveParticipants(
      teacherClassCode,
      (list) => setLiveParticipants(list),
      (err) => console.error('Live participants listener error:', err),
    );
    return unsub;
  }, [isLive, teacherClassCode]);

  // Real-time Teacher-Paced Mode: sync slide navigation, added slides, or switched decks immediately
  useEffect(() => {
    if (!isLive || !teacherClassCode || !user) return;
    const prev = lastSyncedDeckMetaRef.current;
    if (
      !prev ||
      prev.deckId !== deck.id ||
      prev.slideCount !== deck.slides.length
    ) {
      lastSyncedDeckMetaRef.current = {
        deckId: deck.id,
        slideCount: deck.slides.length,
        slideIdx: currentSlideIdx,
        title: deck.title,
      };
      lastSyncedSlideRef.current = currentSlide;
      startLiveBroadcast(user, teacherClassCode, deck, currentSlideIdx)
        .then((session) => setLiveSession(session))
        .catch((err) => console.error('Live deck sync failed:', err));
      return;
    }

    if (prev.slideIdx !== currentSlideIdx || prev.title !== deck.title) {
      lastSyncedDeckMetaRef.current = {
        deckId: deck.id,
        slideCount: deck.slides.length,
        slideIdx: currentSlideIdx,
        title: deck.title,
      };
      lastSyncedSlideRef.current = currentSlide;
      syncLiveSlideMeta(teacherClassCode, deck, currentSlideIdx).catch((err) =>
        console.error('Live slide switch sync failed:', err),
      );
    }
  }, [isLive, teacherClassCode, user, deck, currentSlideIdx, currentSlide]);

  // Real-time Teacher-Paced Mode: debounce live stroke, annotation, reveal, and shade updates on active slide
  useEffect(() => {
    if (!isLive || !teacherClassCode || !currentSlide) return;
    if (lastSyncedSlideRef.current === currentSlide) return;
    const slideSnapshot = currentSlide;
    const orderSnapshot = currentSlideIdx;
    const timer = window.setTimeout(() => {
      lastSyncedSlideRef.current = slideSnapshot;
      syncLiveActiveSlide(teacherClassCode, slideSnapshot, orderSnapshot).catch((err) =>
        console.error('Live active slide sync failed:', err),
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isLive, teacherClassCode, currentSlide, currentSlideIdx]);

  useEffect(() => {
    setSelectedStrokeIds([]);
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
          idx === currentSlideIdx ? recomputeSlideAngleLabels(updater(s)) : s,
        );
        return { ...prevDeck, slides: nextSlides, updatedAtMs: Date.now() };
      });
    },
    [currentSlideIdx],
  );

  const currentUsesThemeDefault =
    !currentSlide?.backgroundColor ||
    currentSlide.backgroundColor.trim().toUpperCase() === '#FFFFFF';
  const currentCanvasDisplayColor = currentUsesThemeDefault
    ? theme === 'dark' &&
      currentSlide?.backgroundType !== 'pdf' &&
      currentSlide?.backgroundType !== 'image'
      ? '#182234'
      : '#FFFFFF'
    : currentSlide.backgroundColor;

  const setSlideCanvasColor = useCallback(
    (rawColor: string, applyToAll = false) => {
      const normalized =
        rawColor.trim().toUpperCase() === '#FFFFFF' && theme === 'dark' && !applyToAll
          ? '#FFFFFF'
          : rawColor;
      const effectiveIsDark =
        normalized.trim().toUpperCase() === '#FFFFFF'
          ? theme === 'dark'
          : isCanvasHexDark(normalized);

      if (applyToAll) {
        isDirtyRef.current = true;
        setDeck((prevDeck) => {
          setUndoStack((u) => [...u.slice(-24), prevDeck.slides]);
          setRedoStack([]);
          return {
            ...prevDeck,
            slides: prevDeck.slides.map((s) =>
              s.backgroundType === 'pdf' || s.backgroundType === 'image'
                ? s
                : { ...s, backgroundColor: normalized },
            ),
            updatedAtMs: Date.now(),
          };
        });
      } else {
        handleSlideChange((prev) => ({
          ...prev,
          backgroundColor: normalized,
        }));
      }

      setPenColor((c) => {
        const up = c.toUpperCase();
        if (effectiveIsDark && (up === '#0F172A' || up === '#000000')) return '#F8FAFC';
        if (!effectiveIsDark && (up === '#F8FAFC' || up === '#FFFFFF')) return '#0F172A';
        return c;
      });
    },
    [handleSlideChange, theme],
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

  const renameSlide = useCallback((slideId: string, rawTitle: string) => {
    const trimmed = rawTitle.trim();
    if (!trimmed) return;
    isDirtyRef.current = true;
    setDeck((prev) => {
      const target = prev.slides.find((s) => s.id === slideId);
      if (!target || target.title === trimmed) return prev;
      setUndoStack((u) => [...u.slice(-24), prev.slides]);
      setRedoStack([]);
      return {
        ...prev,
        slides: prev.slides.map((s) => (s.id === slideId ? { ...s, title: trimmed } : s)),
        updatedAtMs: Date.now(),
      };
    });
  }, []);

  const startSlideRename = useCallback(
    (slide: Slide) => {
      if (isReadOnlyLink) return;
      setEditingSlideId(slide.id);
      setEditingSlideTitle(slide.title);
    },
    [isReadOnlyLink],
  );

  const commitSlideRename = useCallback(() => {
    if (!editingSlideId) return;
    renameSlide(editingSlideId, editingSlideTitle);
    setEditingSlideId(null);
  }, [editingSlideId, editingSlideTitle, renameSlide]);

  const cancelSlideRename = useCallback(() => {
    setEditingSlideId(null);
  }, []);

  const cloneSlideWithFreshIds = useCallback((source: Slide, titleSuffix = ' (Copy)'): Slide => {
    const cloned = JSON.parse(JSON.stringify(source)) as Slide;
    return {
      ...cloned,
      id: createId('slide'),
      title: `${source.title}${titleSuffix}`,
      strokes: (cloned.strokes || []).map((st) => ({
        ...st,
        id: createId('st'),
      })),
      elements: (cloned.elements || []).map((el) => ({
        ...el,
        id: createId('el'),
      })),
    };
  }, []);

  const duplicateSlideAt = useCallback(
    (idx: number) => {
      const target = deck.slides[idx];
      if (!target) return;
      isDirtyRef.current = true;
      setUndoStack((u) => [...u.slice(-24), deck.slides]);
      setRedoStack([]);
      const copy = cloneSlideWithFreshIds(target);
      const nextSlides = [...deck.slides];
      nextSlides.splice(idx + 1, 0, copy);
      setDeck((prev) => ({
        ...prev,
        slides: nextSlides.map((s, i) => ({ ...s, order: i })),
        updatedAtMs: Date.now(),
      }));
      setCurrentSlideIdx(idx + 1);
      setSelectedElementId(null);
    },
    [cloneSlideWithFreshIds, deck.slides],
  );

  const deleteSlideAt = useCallback(
    (idx: number) => {
      if (deck.slides.length <= 1) return;
      isDirtyRef.current = true;
      setUndoStack((u) => [...u.slice(-24), deck.slides]);
      setRedoStack([]);
      const nextSlides = deck.slides
        .filter((_, sIdx) => sIdx !== idx)
        .map((s, i) => ({ ...s, order: i }));
      setDeck((prev) => ({ ...prev, slides: nextSlides, updatedAtMs: Date.now() }));
      setCurrentSlideIdx((cur) => {
        if (cur === idx) return Math.max(0, idx - 1);
        if (cur > idx) return cur - 1;
        return Math.min(cur, nextSlides.length - 1);
      });
      setSelectedElementId(null);
    },
    [deck.slides],
  );

  const copySlideToClipboard = useCallback(
    (slide: Slide) => {
      setCopiedSlide(JSON.parse(JSON.stringify(slide)) as Slide);
      showToast(`Copied "${slide.title}" — click Paste to insert a copy.`);
    },
    [showToast],
  );

  const pasteSlideAfter = useCallback(
    (afterIdx: number) => {
      if (!copiedSlide) return;
      isDirtyRef.current = true;
      setUndoStack((u) => [...u.slice(-24), deck.slides]);
      setRedoStack([]);
      const pasted = cloneSlideWithFreshIds(copiedSlide);
      const insertAt = Math.max(0, Math.min(deck.slides.length, afterIdx + 1));
      const nextSlides = [...deck.slides];
      nextSlides.splice(insertAt, 0, pasted);
      setDeck((prev) => ({
        ...prev,
        slides: nextSlides.map((s, i) => ({ ...s, order: i })),
        updatedAtMs: Date.now(),
      }));
      setCurrentSlideIdx(insertAt);
      setSelectedElementId(null);
      showToast(`Pasted "${pasted.title}"`);
    },
    [cloneSlideWithFreshIds, copiedSlide, deck.slides, showToast],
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

  const dockSavedWebframeToSide = useCallback(
    (elId: string, url: string, title: string, side: InkOverDockSide) => {
      closeAllToolMenus();
      handleSlideChange(
        (prev) => ({
          ...prev,
          elements: prev.elements.filter((item) => item.id !== elId),
        }),
        true,
      );
      setSelectedElementId((cur) => (cur === elId ? null : cur));
      setInkOverMarginPreview(null);
      setInkOverLoadReq({ url, title, nonce: Date.now() });
      setInkOverDockSide(side);
      setInkOverMode('docked');
      showToast(`Docked ${title || 'InkOver'} to ${side} margin.`);
    },
    [closeAllToolMenus, handleSlideChange, showToast],
  );

  const handleWebframeDragMove = useCallback(
    (clientX: number | null) => {
      if (clientX === null) {
        setInkOverMarginPreview(null);
        return;
      }
      setInkOverMarginPreview(detectMarginSide(clientX, true));
    },
    [detectMarginSide],
  );

  const handleWebframeDropToMargin = useCallback(
    (elId: string, url: string, title: string, clientX: number): boolean => {
      setInkOverMarginPreview(null);
      const side = detectMarginSide(clientX, true);
      if (!side) return false;
      dockSavedWebframeToSide(elId, url, title, side);
      return true;
    },
    [detectMarginSide, dockSavedWebframeToSide],
  );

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

  // Teacher / Student Google Sign-In
  const handleSignIn = async (): Promise<User | null> => {
    try {
      const cred = await signInWithGoogle();
      showToast('Signed in with Google');
      return cred.user;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-in cancelled.');
      return null;
    }
  };

  const handleStartLiveBroadcast = async () => {
    if (!user || !teacherClassCode) return;
    setLiveBusy(true);
    try {
      const session = await startLiveBroadcast(user, teacherClassCode, deck, currentSlideIdx);
      lastSyncedDeckMetaRef.current = {
        deckId: deck.id,
        slideCount: deck.slides.length,
        slideIdx: currentSlideIdx,
        title: deck.title,
      };
      lastSyncedSlideRef.current = currentSlide;
      setLiveSession(session);
      setIsLive(true);
      showToast(`Live Class started · Class ID: ${teacherClassCode}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start live broadcast.');
    } finally {
      setLiveBusy(false);
    }
  };

  const handleStopLiveBroadcast = async () => {
    if (!teacherClassCode) return;
    setLiveBusy(true);
    try {
      await stopLiveBroadcast(teacherClassCode);
      setIsLive(false);
      setLiveSession((prev) => (prev ? { ...prev, isActive: false } : null));
      lastSyncedDeckMetaRef.current = null;
      lastSyncedSlideRef.current = null;
      showToast('Live broadcast ended.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not stop live broadcast.');
    } finally {
      setLiveBusy(false);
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
    const scale = Math.max(0.22, Math.min(2.5, Number(((cw - 32) / PAGE_WIDTH).toFixed(3))));
    const scaledH = pageH * scale;
    setViewport({
      scale,
      x: (cw - PAGE_WIDTH * scale) / 2,
      y: scaledH + 40 <= ch ? Math.max(16, (ch - scaledH) / 2) : 16,
    });
  }, [currentSlide.canvasHeight]);

  useEffect(() => {
    if (fitWidthRequestNonce === 0) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      fitWidthToViewport();
      raf2 = requestAnimationFrame(() => {
        fitWidthToViewport();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [fitWidthRequestNonce, fitWidthToViewport]);

  // Keep dragged Tool Settings box/bar inside the canvas viewport when resizing or toggling orientation
  useEffect(() => {
    const clampPos = () => {
      const mainEl = mainRef.current;
      const hostEl = toolSettingsCollapsed
        ? toolSettingsCollapsedBtnRef.current
        : toolSettingsBoxRef.current;
      const layout = toolSettingsLayoutRef.current;
      if (!mainEl || !hostEl || layout.x === null || layout.y === null) return;
      const maxX = Math.max(8, mainEl.clientWidth - hostEl.offsetWidth - 8);
      const maxY = Math.max(8, mainEl.clientHeight - hostEl.offsetHeight - 8);
      const clampedX = Math.round(Math.max(8, Math.min(maxX, layout.x)));
      const clampedY = Math.round(Math.max(8, Math.min(maxY, layout.y)));
      if (clampedX !== layout.x || clampedY !== layout.y) {
        setToolSettingsLayout((prev) => ({ ...prev, x: clampedX, y: clampedY }));
      }
    };

    const raf = requestAnimationFrame(clampPos);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(clampPos) : null;
    if (ro && mainRef.current) ro.observe(mainRef.current);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [
    toolSettingsCollapsed,
    toolSettingsLayout.orientation,
    toolMode,
    inkOverMode,
    inkOverSplitPct,
    bottomTrayExpanded,
    bottomTrayHeight,
  ]);

  const handleToggleDesmosMargin = useCallback(() => {
    closeAllToolMenus();
    const isDesmosDockedRight =
      inkOverMode === 'docked' &&
      inkOverDockSide === 'right' &&
      inkOverActiveUrl.toLowerCase().includes('desmos.com');

    if (isDesmosDockedRight) {
      setInkOverMode('closed');
      setFitWidthRequestNonce((n) => n + 1);
      return;
    }

    const desmosUrl = 'https://www.desmos.com/calculator';
    setInkOverLoadReq({
      url: desmosUrl,
      title: 'Desmos Calculator',
      nonce: Date.now(),
    });
    setInkOverActiveUrl(desmosUrl);
    setInkOverDockSide('right');
    setInkOverMode('docked');
    setFitWidthRequestNonce((n) => n + 1);
  }, [closeAllToolMenus, inkOverActiveUrl, inkOverDockSide, inkOverMode]);

  const zoomByFactor = useCallback(
    (factor: number) => {
      const el = mainRef.current;
      setViewport((v) => {
        const nextScale = Math.max(0.22, Math.min(3.0, Number((v.scale * factor).toFixed(3))));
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

  if (studentConnection) {
    return (
      <StudentLiveViewer
        connection={studentConnection}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLeave={() => {
          setStudentConnection(null);
          const url = new URL(window.location.href);
          if (url.searchParams.has('join')) {
            url.searchParams.delete('join');
            window.history.replaceState({}, '', url.toString());
          }
        }}
      />
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* Unified Single-Row Top Bar (Left: Brand & File | Center: Canvas & Tools | Right: Settings, Account & Present) */}
      {!presentMode && (
        <header className="h-12 px-3 sm:px-4 bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 lg:gap-4 shrink-0 z-40 overflow-visible">
          {/* Zone 1 (Left): Brand & Lesson File (Title, Library, Save, PDF Import/Export) */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="shrink-0">
              <InkOverLockup iconClassName="w-7 h-7" showWordmark={true} />
            </div>

            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700/80 mx-0.5 shrink-0" />

            <input
              value={deck.title}
              disabled={isReadOnlyLink}
              onChange={(e) => {
                isDirtyRef.current = true;
                setDeck((prev) => ({ ...prev, title: e.target.value, updatedAtMs: Date.now() }));
              }}
              className="text-xs sm:text-[13px] font-semibold text-[#142033] dark:text-slate-100 bg-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800/70 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-[#155DFC] focus:bg-white dark:focus:bg-slate-800 rounded-lg px-2 py-1 focus:outline-none min-w-[80px] w-28 sm:w-36 lg:w-44 xl:w-52 shrink truncate transition-colors"
              title={
                deck.origin === 'shared'
                  ? 'Lesson title (Shared Master · edits save to Personal)'
                  : deck.origin === 'personal'
                    ? 'Lesson title (Personal Library)'
                    : deck.origin === 'cloud-link'
                      ? 'Lesson title (Read-Only Cloud Link)'
                      : 'Edit lesson title (Local Draft)'
              }
              aria-label="Lesson title"
            />

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setShowLibraryModal(true);
                }}
                className="h-8 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                title="Open Presentation Library & Files"
                aria-label="Library"
              >
                <FolderOpen className="w-4 h-4 text-[#155DFC] dark:text-blue-400 shrink-0" />
                <span className="hidden lg:inline">Library</span>
              </button>

              {user && !isReadOnlyLink && (
                <button
                  type="button"
                  onClick={handleSavePersonalNow}
                  className="h-8 px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  title={
                    syncStatus === 'saving'
                      ? 'Saving to Personal Library...'
                      : syncStatus === 'saved'
                        ? 'Saved to Personal Library'
                        : 'Save to Personal Library'
                  }
                  aria-label="Save to Personal Library"
                >
                  {syncStatus === 'saved' ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Save className="w-4 h-4 text-[#155DFC] dark:text-blue-400 shrink-0" />
                  )}
                  <span className="hidden xl:inline">
                    {syncStatus === 'saving'
                      ? 'Saving...'
                      : syncStatus === 'saved'
                        ? 'Saved'
                        : 'Save'}
                  </span>
                </button>
              )}

              {/* Unified PDF Import & Export Menu */}
              <div className="relative hidden sm:block">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showPdfMenu;
                    closeAllToolMenus();
                    setShowPdfMenu(next);
                  }}
                  className={`h-8 px-2 rounded-lg text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    showPdfMenu
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                  title="Import or Export PDF & Images"
                  aria-label="PDF Import and Export"
                >
                  <FileUp className="w-4 h-4 text-[#155DFC] dark:text-blue-400 shrink-0" />
                  <span className="hidden lg:inline">PDF</span>
                  <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                </button>
                {showPdfMenu && (
                  <div className="absolute left-0 mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-2 z-50 space-y-1 text-xs">
                    {!isReadOnlyLink && (
                      <>
                        <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          Import
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPdfMenu(false);
                            pdfAppendInputRef.current?.click();
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-900 dark:hover:text-blue-200 font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2"
                        >
                          <FileUp className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400 shrink-0" />
                          <span>Append PDF Pages to Deck</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowPdfMenu(false);
                            pdfReplaceInputRef.current?.click();
                          }}
                          className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2"
                        >
                          <FileUp className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>New Slideshow from PDF</span>
                        </button>
                        <div className="my-1 border-t border-slate-200 dark:border-slate-700/80" />
                      </>
                    )}
                    <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      Export
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPdfMenu(false);
                        exportDeckToPdf(deck);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2"
                    >
                      <FileDown className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400 shrink-0" />
                      <span>Export Slideshow to PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPdfMenu(false);
                        exportSlideToPng(currentSlide);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2"
                    >
                      <FileDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Export Current Slide (PNG)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Zone 2 (Center): History, Canvas Surface & Teaching Tools */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            {/* History Segmented Control */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/70 divide-x divide-slate-200 dark:divide-slate-700/80 overflow-hidden">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0 || isReadOnlyLink}
                className="w-8 h-8 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35 inline-flex items-center justify-center transition-colors"
                title="Undo"
                aria-label="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0 || isReadOnlyLink}
                className="w-8 h-8 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-35 inline-flex items-center justify-center transition-colors"
                title="Redo"
                aria-label="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>

            {/* Canvas Grid & Background Color Group */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/70 divide-x divide-slate-200 dark:divide-slate-700/80">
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
                className="h-8 text-xs font-medium bg-transparent pl-2.5 pr-1.5 text-slate-700 dark:text-slate-200 focus:outline-none w-[124px] lg:w-[132px] cursor-pointer"
                title="Canvas Background Pattern"
              >
                <option value="blank" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Blank Canvas</option>
                <option value="grid" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Square Grid</option>
                <option value="coordinate" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">XY Plane</option>
                <option value="isometric" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Isometric</option>
                <option value="polar" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Polar Grid</option>
                <option value="lined" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Ruled Lines</option>
                {currentSlide.backgroundType === 'pdf' && <option value="pdf" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">PDF Page</option>}
                {currentSlide.backgroundType === 'image' && <option value="image" className="bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100">Image Slide</option>}
              </select>

              {!isReadOnlyLink && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showCanvasColorMenu;
                      closeAllToolMenus();
                      setShowCanvasColorMenu(next);
                    }}
                    className={`w-8 h-8 inline-flex items-center justify-center relative rounded-r-lg transition-colors ${
                      showCanvasColorMenu
                        ? 'bg-blue-50 dark:bg-blue-950/60'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                    title="Change Canvas Color"
                    aria-label="Change Canvas Color"
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-slate-400/80 dark:border-slate-500 shadow-2xs"
                      style={{ backgroundColor: currentCanvasDisplayColor }}
                    />
                  </button>
                  {showCanvasColorMenu && (
                    <div className="absolute left-1/2 -translate-x-1/2 mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-3.5 z-50 space-y-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          Canvas Color
                        </span>
                        <button
                          type="button"
                          onClick={() => setSlideCanvasColor('#FFFFFF')}
                          className={`px-2 py-0.5 rounded-md font-medium border transition-colors ${
                            currentUsesThemeDefault
                              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-800 dark:text-blue-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                          title="Automatically follow Light / Dark mode"
                        >
                          Theme Auto
                        </button>
                      </div>

                      <div className="grid grid-cols-5 gap-2">
                        {CANVAS_COLOR_PRESETS.map((preset) => {
                          const isActive =
                            !currentUsesThemeDefault &&
                            currentSlide.backgroundColor?.toUpperCase() === preset.value.toUpperCase();
                          return (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => setSlideCanvasColor(preset.value)}
                              style={{ backgroundColor: preset.value }}
                              className={`w-9 h-9 rounded-xl border transition-transform hover:scale-105 ${
                                isActive
                                  ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900 border-blue-600'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                              title={preset.label}
                              aria-label={preset.label}
                            />
                          );
                        })}
                      </div>

                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium cursor-pointer">
                          <input
                            type="color"
                            value={currentCanvasDisplayColor}
                            onChange={(e) => {
                              const picked = e.target.value;
                              const safeVal =
                                theme === 'dark' && picked.toUpperCase() === '#FFFFFF'
                                  ? '#FEFEFE'
                                  : picked;
                              setSlideCanvasColor(safeVal);
                            }}
                            className="w-7 h-7 rounded cursor-pointer border border-slate-300 dark:border-slate-600 bg-transparent"
                            title="Pick any custom canvas color"
                          />
                          <span>Custom</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setSlideCanvasColor(
                              currentUsesThemeDefault ? '#FFFFFF' : currentSlide.backgroundColor,
                              true,
                            );
                            setShowCanvasColorMenu(false);
                            showToast('Applied canvas color to all slides');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-medium"
                        >
                          Apply to All
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Teaching & Geometry Utilities (Symbols & Instruments) */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/70 divide-x divide-slate-200 dark:divide-slate-700/80">
              {/* Quick Math Symbols */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showSymbolPopover;
                    closeAllToolMenus();
                    setShowSymbolPopover(next);
                  }}
                  className={`h-8 px-2.5 rounded-l-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    showSymbolPopover
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                  title="Insert Math Symbols"
                  aria-label="Insert Math Symbols"
                >
                  <Sigma className="w-4 h-4 text-[#155DFC] dark:text-blue-400" />
                  <span className="hidden 2xl:inline">Symbols</span>
                </button>
                {showSymbolPopover && (
                  <div className="absolute left-1/2 -translate-x-1/2 mt-1.5 w-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-4 z-50 space-y-3">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      Quick Math Symbols (Click to Insert)
                    </div>
                    {MATH_SYMBOL_GROUPS.map((g) => (
                      <div key={g.group}>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">{g.group}</div>
                        <div className="flex flex-wrap gap-1.5">
                          {g.items.map((sym) => (
                            <button
                              key={sym.label}
                              type="button"
                              onClick={() => insertSymbolToBoard(sym.insert)}
                              className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/60 hover:text-blue-900 dark:hover:text-blue-200 rounded-lg text-sm font-mono-math"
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
                  className={`h-8 px-2.5 rounded-r-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    virtualTools.ruler || virtualTools.protractor || virtualTools.compass || currentSlide.curtain?.enabled
                      ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                  title="Geometry Instruments & Screen Shade"
                  aria-label="Geometry Instruments and Screen Shade"
                >
                  <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span className="hidden 2xl:inline">Instruments</span>
                </button>
                {showMathToolsMenu && (
                  <div className="absolute left-1/2 -translate-x-1/2 mt-1.5 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-2.5 z-50 space-y-1.5 text-sm">
                    <button
                      type="button"
                      onClick={() => {
                        setVirtualTools((t) => ({ ...t, ruler: !t.ruler }));
                        setShowMathToolsMenu(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2.5 font-medium">
                        <Ruler className="w-4.5 h-4.5" /> Ruler
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {virtualTools.ruler ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVirtualTools((t) => ({ ...t, protractor: !t.protractor }));
                        setShowMathToolsMenu(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2.5 font-medium">
                        <CircleDot className="w-4.5 h-4.5" /> Protractor
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {virtualTools.protractor ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVirtualTools((t) => ({ ...t, compass: !t.compass }));
                        setShowMathToolsMenu(false);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2.5 font-medium">
                        <Compass className="w-4.5 h-4.5" /> Compass
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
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
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2.5 font-medium">
                        <EyeOff className="w-4.5 h-4.5" /> Screen Shade
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {currentSlide.curtain?.enabled ? 'On' : 'Off'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Zone 3 (Right): Preferences, Account, Classroom & Present */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* App Preferences & Account */}
            <div className="flex items-center gap-0.5">
              {/* Gesture, Stylus & Toolbar Settings */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showGesturePopover;
                    closeAllToolMenus();
                    setShowGesturePopover(next);
                  }}
                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                    showGesturePopover
                      ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                  title="Input, Gestures & Toolbar Settings"
                  aria-label="Input, Gestures and Toolbar Settings"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                {showGesturePopover && (
                  <div className="absolute right-0 mt-1.5 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl p-4 z-50 space-y-3 text-sm">
                    <div className="font-semibold text-slate-900 dark:text-white">Touch & Input Recognition</div>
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
                        <span className="font-medium text-slate-800 dark:text-slate-200 block">
                          Stylus Inks / Finger Selects
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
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
                        <span className="font-medium text-slate-800 dark:text-slate-200 block">
                          Palm / Closed-Fist Eraser
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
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
                        <span className="font-medium text-slate-800 dark:text-slate-200 block">
                          Circle & Tap Center to Erase
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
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
                        <span className="font-medium text-slate-800 dark:text-slate-200 block">
                          Auto-Snap Freehand Shapes
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Converts freehand lines, circles, triangles & rectangles into crisp shapes.
                        </span>
                      </span>
                    </label>
                    {!isReadOnlyLink && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => {
                            closeAllToolMenus();
                            setShowToolbarCustomizer(true);
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-center gap-1.5"
                        >
                          <Settings2 className="w-3.5 h-3.5 text-[#155DFC]" />
                          Customize Drawing Toolbar...
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Light / Dark Mode Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-amber-300 inline-flex items-center justify-center transition-colors"
                title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Account / Sign In */}
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    closeAllToolMenus();
                    setShowLibraryModal(true);
                  }}
                  className="w-8 h-8 ml-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-[#155DFC]/40 rounded-full text-xs font-semibold text-[#142033] dark:text-slate-100 inline-flex items-center justify-center shrink-0 overflow-hidden transition-all"
                  title={`Account: ${user.email || user.displayName || 'Teacher'} (Open Library)`}
                  aria-label="Account and Library"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{(user.displayName || user.email || 'T').charAt(0).toUpperCase()}</span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="h-8 px-2.5 ml-0.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  title="Teacher Google Sign In"
                  aria-label="Sign In"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                  <span className="hidden lg:inline">Sign In</span>
                </button>
              )}
            </div>

            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700/80 mx-0.5 shrink-0" />

            {/* Classroom & Presentation Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setInitialJoinCode('');
                  setShowStudentJoinModal(true);
                }}
                className="h-8 px-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                title="Join a Teacher's Live Class with Class ID"
                aria-label="Join Class"
              >
                <Users className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                <span className="hidden sm:inline">Join</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setShowLiveModal(true);
                }}
                className={`h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isLive
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                }`}
                title={
                  isLive && teacherClassCode
                    ? `Broadcasting Live · Class ID ${teacherClassCode}`
                    : 'Go Live & Share Permanent Class ID'
                }
              >
                <Radio className={`w-3.5 h-3.5 ${isLive ? 'animate-pulse text-white' : 'text-[#155DFC] dark:text-blue-400'}`} />
                <span>
                  {isLive && teacherClassCode
                    ? `Live · ${teacherClassCode}${liveParticipants.length > 0 ? ` (${liveParticipants.length})` : ''}`
                    : 'Go Live'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeAllToolMenus();
                  setPresentMode(true);
                  setSelectedElementId(null);
                }}
                className="h-8 px-3 bg-[#155DFC] hover:bg-[#0F4CE0] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Presentation className="w-4 h-4" />
                <span>Present</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Board Area (supports Top, Bottom, Left, Right, or Floating Middle Toolbar) */}
      {(() => {
        const isHorizontalBar =
          toolbarConfig.location === 'top' ||
          toolbarConfig.location === 'bottom' ||
          toolbarConfig.location === 'middle';
        const isDarkToolbar = toolbarConfig.appearance === 'dark';
        const surfaceClasses =
          toolbarConfig.appearance === 'dark'
            ? 'bg-[#0F172A] text-slate-100 border-slate-800'
            : toolbarConfig.appearance === 'frosted'
              ? 'bg-white/85 dark:bg-[#0F172A]/85 backdrop-blur-md border-slate-200/80 dark:border-slate-800/80'
              : 'bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-800';

        const shapeMenuPosClass =
          toolbarConfig.location === 'right'
            ? 'right-full mr-2 top-0'
            : toolbarConfig.location === 'top'
              ? 'top-full mt-2 left-0'
              : toolbarConfig.location === 'bottom' || toolbarConfig.location === 'middle'
                ? 'bottom-full mb-2 left-0'
                : 'left-full ml-2 top-0';

        const renderToolbarButton = (toolId: ToolbarToolId) => {
          const btnProps = {
            size: toolbarConfig.size,
            showLabel: toolbarConfig.showLabels,
            horizontal: isHorizontalBar,
            isDarkSurface: isDarkToolbar,
          };

          switch (toolId) {
            case 'select':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'select'}
                  onClick={() => {
                    setToolMode('select');
                    closeAllToolMenus();
                  }}
                  label="Select"
                  tooltip="Select, Drag Box for Ink, or Move Objects"
                  icon={MousePointer2}
                />
              );
            case 'pan':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'pan'}
                  onClick={() => {
                    setSelectedStrokeIds([]);
                    setToolMode('pan');
                    closeAllToolMenus();
                  }}
                  label="Pan"
                  tooltip="Pan Page"
                  icon={Hand}
                />
              );
            case 'pen':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'pen'}
                  onClick={() => {
                    closeAllToolMenus();
                    setSelectedStrokeIds([]);
                    if (toolMode === 'pen') {
                      setToolSettingsCollapsed((c) => !c);
                    } else {
                      setToolMode('pen');
                      setToolSettingsCollapsed(false);
                    }
                  }}
                  label="Pen"
                  tooltip="Pen & Highlighters (vertical Tool Settings stay open while drawing)"
                  icon={
                    penType === 'highlighter'
                      ? Highlighter
                      : penType === 'calligraphy'
                        ? Feather
                        : penType === 'chalk'
                          ? Pencil
                          : Pen
                  }
                />
              );
            case 'eraser':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'eraser'}
                  onClick={() => {
                    closeAllToolMenus();
                    setSelectedStrokeIds([]);
                    if (toolMode === 'eraser') {
                      setToolSettingsCollapsed((c) => !c);
                    } else {
                      setToolMode('eraser');
                      setToolSettingsCollapsed(false);
                    }
                  }}
                  label="Eraser"
                  tooltip="Eraser (Drag to erase or draw a circle & tap to erase inside)"
                  icon={Eraser}
                />
              );
            case 'clear-ink':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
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
              );
            case 'clear-obj':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
                    if (currentSlide.elements.length === 0) {
                      setSelectedElementId(null);
                      showToast('No objects on this slide to clear.');
                      return;
                    }
                    const unlockedCount = currentSlide.elements.filter((el) => !el.locked).length;
                    if (unlockedCount === 0) {
                      showToast('All objects on this slide are locked.');
                      return;
                    }
                    const selectedEl = currentSlide.elements.find((el) => el.id === selectedElementId);
                    if (!selectedEl?.locked) {
                      setSelectedElementId(null);
                    }
                    const lockedCount = currentSlide.elements.length - unlockedCount;
                    handleSlideChange(
                      (prev) => ({
                        ...prev,
                        elements: prev.elements.filter((el) => Boolean(el.locked)),
                      }),
                      true,
                    );
                    showToast(
                      lockedCount > 0
                        ? `Cleared ${unlockedCount} unlocked object${unlockedCount === 1 ? '' : 's'} (${lockedCount} locked kept)`
                        : 'Cleared all unlocked objects (tap Undo to restore)',
                    );
                  }}
                  label="Clear Obj"
                  tooltip="Clear Unlocked Shapes, Lines, Text & Objects on Slide"
                  icon={SquareX}
                />
              );
            case 'shapes':
              return (
                <div key={toolId} className="relative">
                  <ToolButton
                    {...btnProps}
                    active={toolMode === 'shape'}
                    onClick={() => {
                      const next = toolMode === 'shape' ? !showShapeMenu : true;
                      closeAllToolMenus();
                      setSelectedStrokeIds([]);
                      setToolMode('shape');
                      setShowShapeMenu(next);
                    }}
                    label="Shapes"
                    tooltip="Categorized Shapes & Lines"
                    icon={Shapes}
                  />
                  {showShapeMenu && (() => {
                    const allExpanded = SHAPE_CATEGORIES.every(
                      (g) => expandedShapeCats[g.category] ?? true,
                    );
                    return (
                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute ${shapeMenuPosClass} w-[336px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 z-50 space-y-2 max-h-[72vh] overflow-y-auto`}
                      >
                        <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-slate-200/80 dark:border-slate-800">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Shapes & Objects
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const nextVal = !allExpanded;
                              const nextState: Record<string, boolean> = {};
                              for (const g of SHAPE_CATEGORIES) {
                                nextState[g.category] = nextVal;
                              }
                              setExpandedShapeCats(nextState);
                            }}
                            className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline px-1.5 py-0.5 rounded"
                          >
                            {allExpanded ? 'Collapse all' : 'Expand all'}
                          </button>
                        </div>

                        {SHAPE_CATEGORIES.map((group) => {
                          const isOpen = expandedShapeCats[group.category] ?? true;
                          const hasActiveChild =
                            toolMode === 'shape' &&
                            group.items.some((item) => item.kind === shapeKind);
                          return (
                            <div
                              key={group.category}
                              className="rounded-xl border border-slate-200/70 dark:border-slate-800/90 bg-slate-50/50 dark:bg-slate-950/40 overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedShapeCats((prev) => ({
                                    ...prev,
                                    [group.category]: !isOpen,
                                  }))
                                }
                                className="w-full flex items-center justify-between px-2.5 py-1.5 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 transition-colors"
                              >
                                <span className="flex items-center gap-1.5">
                                  {isOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  )}
                                  <span
                                    className={`text-[11px] font-bold uppercase tracking-wider ${
                                      hasActiveChild
                                        ? 'text-blue-600 dark:text-blue-400'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {group.category}
                                  </span>
                                </span>
                                <span className="text-[10px] font-mono-math text-slate-400">
                                  {group.items.length}
                                </span>
                              </button>

                              {isOpen && (
                                <div className="p-1.5 pt-0.5 grid grid-cols-2 gap-1">
                                  {group.items.map((opt) => {
                                    const isSelected =
                                      shapeKind === opt.kind && toolMode === 'shape';
                                    return (
                                      <button
                                        key={opt.kind}
                                        type="button"
                                        onClick={() => {
                                          setShapeKind(opt.kind);
                                          setToolMode('shape');
                                          setShowShapeMenu(false);
                                        }}
                                        className={`w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors ${
                                          isSelected
                                            ? 'bg-blue-700 text-white shadow-2xs'
                                            : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                                        }`}
                                        title={opt.label}
                                      >
                                        <span className="w-4.5 h-4.5 flex items-center justify-center shrink-0">
                                          <ShapeMenuGlyph kind={opt.kind} />
                                        </span>
                                        <span className="truncate">{opt.label}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              );
            case 'angle-label':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'angle-label'}
                  onClick={() => {
                    closeAllToolMenus();
                    setSelectedStrokeIds([]);
                    if (toolMode === 'angle-label') {
                      setToolSettingsCollapsed((c) => !c);
                    } else {
                      setToolMode('angle-label');
                      setToolSettingsCollapsed(false);
                    }
                  }}
                  label="Angle"
                  tooltip="Angle Measure Tool (Click between two intersecting lines to add/remove label)"
                  icon={AngleMeasureIcon}
                />
              );
            case 'text':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'text'}
                  onClick={() => {
                    setSelectedStrokeIds([]);
                    setToolMode('text');
                    closeAllToolMenus();
                  }}
                  label="Text"
                  tooltip="Text & Formula Box (Click text to edit)"
                  icon={Type}
                />
              );
            case 'laser':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={toolMode === 'laser'}
                  onClick={() => {
                    setSelectedStrokeIds([]);
                    setToolMode('laser');
                    closeAllToolMenus();
                  }}
                  label="Laser"
                  tooltip="Laser Pointer"
                  icon={CircleDot}
                />
              );
            case 'insert':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
                    setInsertModalTab('model3d');
                  }}
                  label="Insert"
                  tooltip="Insert 3D Model / Graph / Sorting Game / Media"
                  icon={Box}
                />
              );
            case 'inkover':
              return (
                <div
                  key={toolId}
                  onPointerDown={handleInkOverButtonPointerDown}
                  className="flex justify-center cursor-grab active:cursor-grabbing"
                >
                  <ToolButton
                    {...btnProps}
                    active={inkOverMode !== 'closed'}
                    onClick={() => {
                      if (inkOverDraggedRef.current) {
                        inkOverDraggedRef.current = false;
                        return;
                      }
                      closeAllToolMenus();
                      setInkOverMode((m) => (m === 'closed' ? 'overlay' : 'closed'));
                    }}
                    label="InkOver"
                    tooltip="Click for InkOver, or drag to the left or right margin for an adjustable split window"
                    icon={Globe}
                  />
                </div>
              );
            case 'desmos':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={
                    inkOverMode === 'docked' &&
                    inkOverDockSide === 'right' &&
                    inkOverActiveUrl.toLowerCase().includes('desmos.com')
                  }
                  activeVariant="emerald"
                  onClick={handleToggleDesmosMargin}
                  label="Desmos"
                  tooltip="Toggle Desmos Calculator in right margin and fit canvas horizontally"
                  icon={DesmosIcon}
                />
              );
            case 'undo':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  label="Undo"
                  tooltip="Undo"
                  icon={Undo2}
                />
              );
            case 'redo':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  label="Redo"
                  tooltip="Redo"
                  icon={Redo2}
                />
              );
            case 'ruler':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={virtualTools.ruler}
                  onClick={() => {
                    closeAllToolMenus();
                    setVirtualTools((t) => ({ ...t, ruler: !t.ruler }));
                  }}
                  label="Ruler"
                  tooltip="Toggle Virtual Ruler"
                  icon={Ruler}
                />
              );
            case 'protractor':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={virtualTools.protractor}
                  onClick={() => {
                    closeAllToolMenus();
                    setVirtualTools((t) => ({ ...t, protractor: !t.protractor }));
                  }}
                  label="Protractor"
                  tooltip="Toggle Protractor"
                  icon={Highlighter}
                />
              );
            case 'compass':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={virtualTools.compass}
                  onClick={() => {
                    closeAllToolMenus();
                    setVirtualTools((t) => ({ ...t, compass: !t.compass }));
                  }}
                  label="Compass"
                  tooltip="Toggle Virtual Compass"
                  icon={Compass}
                />
              );
            case 'graph':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
                    setInsertModalTab('graph');
                  }}
                  label="Graph"
                  tooltip="Insert XY Graph"
                  icon={TrendingUp}
                />
              );
            case 'fit-width':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
                    fitWidthToViewport();
                  }}
                  label="Fit"
                  tooltip="Fit Slide Horizontally"
                  icon={MoveHorizontal}
                />
              );
            case 'add-slide':
              return (
                <ToolButton
                  key={toolId}
                  {...btnProps}
                  active={false}
                  onClick={() => {
                    closeAllToolMenus();
                    addSlide();
                  }}
                  label="New Slide"
                  tooltip="Add New Blank Slide"
                  icon={Plus}
                />
              );
          }
        };

        const customizeButton = (
          <ToolButton
            key="__customize__"
            size={toolbarConfig.size}
            showLabel={toolbarConfig.showLabels}
            horizontal={isHorizontalBar}
            isDarkSurface={isDarkToolbar}
            active={showToolbarCustomizer}
            onClick={() => {
              closeAllToolMenus();
              setShowToolbarCustomizer(true);
            }}
            label="Edit"
            tooltip="Customize Toolbar (Size, Location, Tools)"
            icon={Settings2}
          />
        );

        const renderSideSlideNav = (horizontalLayout = false) =>
          horizontalLayout ? (
            <div className="flex items-center gap-0.5 px-1 shrink-0">
              <button
                type="button"
                disabled={currentSlideIdx === 0}
                onClick={() => setCurrentSlideIdx((i) => Math.max(0, i - 1))}
                className={`p-1 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                  isDarkToolbar
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Previous Slide"
                aria-label="Previous Slide"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <span
                className={`text-[10px] font-mono-math font-semibold tabular-nums px-0.5 ${
                  isDarkToolbar ? 'text-slate-300' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {currentSlideIdx + 1}/{deck.slides.length}
              </span>
              <button
                type="button"
                disabled={currentSlideIdx >= deck.slides.length - 1}
                onClick={() =>
                  setCurrentSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1))
                }
                className={`p-1 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                  isDarkToolbar
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Next Slide"
                aria-label="Next Slide"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="w-full px-1 flex flex-col items-center gap-0.5 shrink-0">
              <div className="flex items-center justify-center gap-0.5 w-full">
                <button
                  type="button"
                  disabled={currentSlideIdx === 0}
                  onClick={() => setCurrentSlideIdx((i) => Math.max(0, i - 1))}
                  className={`p-1 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                    isDarkToolbar
                      ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Previous Slide"
                  aria-label="Previous Slide"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={currentSlideIdx >= deck.slides.length - 1}
                  onClick={() =>
                    setCurrentSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1))
                  }
                  className={`p-1 rounded-md transition-colors disabled:opacity-30 disabled:pointer-events-none ${
                    isDarkToolbar
                      ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                  title="Next Slide"
                  aria-label="Next Slide"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <span
                className={`text-[9px] font-mono-math font-semibold tabular-nums leading-none ${
                  isDarkToolbar ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {currentSlideIdx + 1}/{deck.slides.length}
              </span>
            </div>
          );

        const toolbarBrandIconSizeClass =
          toolbarConfig.size === 'compact'
            ? 'w-7 h-7'
            : toolbarConfig.size === 'large'
              ? 'w-9 h-9'
              : 'w-8 h-8';

        const renderSideAside = (side: 'left' | 'right') => (
          <aside
            style={{ width: verticalToolbarWidth }}
            className={`${side === 'left' ? 'order-1 border-r' : 'order-5 border-l'} ${surfaceClasses} flex flex-col items-center justify-start py-1.5 gap-0.5 z-30 shrink-0`}
          >
            {presentMode && (
              <div
                className="pt-1 pb-1 pointer-events-none select-none shrink-0 flex items-center justify-center"
                aria-label="InkOver"
              >
                <InkOverIcon className={toolbarBrandIconSizeClass} variant="brand" />
              </div>
            )}
            {toolbarConfig.alignCenter && <div className="flex-1" />}
            {toolbarConfig.tools.map((id) => renderToolbarButton(id))}
            <div
              className={`w-10 h-[1px] my-0.5 ${
                isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
            {customizeButton}
            <div
              className={`w-10 h-[1px] my-0.5 ${
                isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
            {renderSideSlideNav(false)}
            {toolbarConfig.alignCenter && <div className="flex-1" />}
          </aside>
        );

        const presentColorBtnSizeClass =
          toolbarConfig.size === 'compact'
            ? toolbarConfig.showLabels
              ? 'w-13 h-[34px] gap-0.5'
              : 'w-9 h-9'
            : toolbarConfig.size === 'large'
              ? toolbarConfig.showLabels
                ? 'w-[84px] h-[52px] gap-1'
                : 'w-14 h-14'
              : toolbarConfig.showLabels
                ? 'w-16 h-[40px] gap-0.5'
                : 'w-11 h-11';
        const presentColorDotClass =
          toolbarConfig.size === 'compact'
            ? 'w-4 h-4'
            : toolbarConfig.size === 'large'
              ? 'w-6 h-6'
              : 'w-5 h-5';
        const presentLabelClass =
          toolbarConfig.size === 'compact'
            ? 'text-[10px] font-semibold leading-none'
            : toolbarConfig.size === 'large'
              ? 'text-xs font-semibold leading-none'
              : 'text-[11px] font-semibold leading-none';

        const renderPresentSideAside = () => (
          <aside
            style={{ width: verticalToolbarWidth }}
            aria-label="Present Mode Toolbar"
            className={`order-6 border-l ${surfaceClasses} flex flex-col items-center py-1.5 gap-0.5 z-30 shrink-0 ${
              toolbarConfig.alignCenter ? 'justify-center' : 'justify-start'
            }`}
          >
            {isReadOnlyLink && (
              <>
                <div
                  className="pt-1 pb-1 pointer-events-none select-none shrink-0 flex items-center justify-center"
                  aria-label="InkOver"
                >
                  <InkOverIcon className={toolbarBrandIconSizeClass} variant="brand" />
                </div>
                {renderSideSlideNav(false)}
                <div
                  className={`w-10 h-[1px] my-0.5 ${
                    isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              </>
            )}

            {!isReadOnlyLink && (
              <>
                <ToolButton
                  size={toolbarConfig.size}
                  showLabel={toolbarConfig.showLabels}
                  horizontal={false}
                  isDarkSurface={isDarkToolbar}
                  active={false}
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  label="Undo"
                  tooltip="Undo"
                  icon={Undo2}
                />
                <ToolButton
                  size={toolbarConfig.size}
                  showLabel={toolbarConfig.showLabels}
                  horizontal={false}
                  isDarkSurface={isDarkToolbar}
                  active={false}
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  label="Redo"
                  tooltip="Redo"
                  icon={Redo2}
                />

                {/* Present Mode Quick Symbols (opens to the left of right-hand bar) */}
                <div className="relative flex justify-center">
                  <ToolButton
                    size={toolbarConfig.size}
                    showLabel={toolbarConfig.showLabels}
                    horizontal={false}
                    isDarkSurface={isDarkToolbar}
                    active={showSymbolPopover}
                    onClick={() => {
                      const next = !showSymbolPopover;
                      closeAllToolMenus();
                      setShowSymbolPopover(next);
                    }}
                    label="Symbols"
                    tooltip="Insert Math Symbol"
                    icon={Sigma}
                  />
                  {showSymbolPopover && (
                    <div className="absolute right-full mr-2 top-0 w-96 max-h-[75vh] overflow-y-auto bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-4 z-50 space-y-3 whitespace-normal">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Quick Math Symbols (Click to Insert)
                      </div>
                      {MATH_SYMBOL_GROUPS.map((g) => (
                        <div key={g.group}>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                            {g.group}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {g.items.map((sym) => (
                              <button
                                key={sym.label}
                                type="button"
                                onClick={() => insertSymbolToBoard(sym.insert)}
                                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 hover:text-blue-900 dark:hover:text-blue-200 rounded-lg text-sm font-mono-math"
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

                {/* Present Mode Geometry Instruments (opens to the left of right-hand bar) */}
                <div className="relative flex justify-center">
                  <ToolButton
                    size={toolbarConfig.size}
                    showLabel={toolbarConfig.showLabels}
                    horizontal={false}
                    isDarkSurface={isDarkToolbar}
                    active={
                      showMathToolsMenu ||
                      virtualTools.ruler ||
                      virtualTools.protractor ||
                      virtualTools.compass
                    }
                    onClick={() => {
                      const next = !showMathToolsMenu;
                      closeAllToolMenus();
                      setShowMathToolsMenu(next);
                    }}
                    label="Tools"
                    tooltip="Geometry Instruments & Screen Shade"
                    icon={Compass}
                  />
                  {showMathToolsMenu && (
                    <div className="absolute right-full mr-2 top-0 w-64 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 z-50 space-y-1.5 text-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setVirtualTools((t) => ({ ...t, ruler: !t.ruler }));
                          setShowMathToolsMenu(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5 font-medium">
                          <Ruler className="w-4.5 h-4.5" /> Ruler
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {virtualTools.ruler ? 'On' : 'Off'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVirtualTools((t) => ({ ...t, protractor: !t.protractor }));
                          setShowMathToolsMenu(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5 font-medium">
                          <CircleDot className="w-4.5 h-4.5" /> Protractor
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {virtualTools.protractor ? 'On' : 'Off'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVirtualTools((t) => ({ ...t, compass: !t.compass }));
                          setShowMathToolsMenu(false);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5 font-medium">
                          <Compass className="w-4.5 h-4.5" /> Compass
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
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
                        className="w-full px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2.5 font-medium">
                          <EyeOff className="w-4.5 h-4.5" /> Screen Shade
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {currentSlide.curtain?.enabled ? 'On' : 'Off'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={Boolean(currentSlide.curtain?.enabled)}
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
              label="Shade"
              tooltip="Toggle Screen Shade"
              icon={EyeOff}
            />

            <div
              className={`w-10 h-[1px] my-0.5 ${
                isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />

            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={() => zoomByFactor(1.15)}
              label="Zoom +"
              tooltip="Zoom In"
              icon={ZoomIn}
            />
            <button
              type="button"
              onClick={fitBoardToViewport}
              title="Reset zoom to fit page"
              className={`text-[10px] font-mono-math font-semibold tabular-nums px-1.5 py-0.5 rounded-md transition-colors ${
                isDarkToolbar
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {Math.round(viewport.scale * 100)}%
            </button>
            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={() => zoomByFactor(0.85)}
              label="Zoom -"
              tooltip="Zoom Out"
              icon={ZoomOut}
            />
            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={fitWidthToViewport}
              label="Fit W"
              tooltip="Fit Slide Horizontally to Screen"
              icon={MoveHorizontal}
            />
            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={fitBoardToViewport}
              label="Fit Pg"
              tooltip="Fit Whole Page to Screen"
              icon={Maximize2}
            />

            {!isReadOnlyLink && (
              <div className="relative flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showCanvasColorMenu;
                    closeAllToolMenus();
                    setShowCanvasColorMenu(next);
                  }}
                  title="Change Canvas Color"
                  aria-label="Change Canvas Color"
                  className={`${presentColorBtnSizeClass} rounded-xl flex flex-col items-center justify-center transition-colors shrink-0 ${
                    showCanvasColorMenu
                      ? 'bg-[#155DFC] text-white shadow-sm'
                      : isDarkToolbar
                        ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span
                    className={`${presentColorDotClass} rounded-full border-2 ${
                      showCanvasColorMenu ? 'border-white' : 'border-slate-300 dark:border-slate-500'
                    }`}
                    style={{ backgroundColor: currentCanvasDisplayColor }}
                  />
                  {toolbarConfig.showLabels && <span className={presentLabelClass}>Board</span>}
                </button>
                {showCanvasColorMenu && (
                  <div className="absolute right-full mr-2 bottom-0 w-64 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-3.5 z-50 space-y-3 text-xs whitespace-normal">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        Canvas Color
                      </span>
                      <button
                        type="button"
                        onClick={() => setSlideCanvasColor('#FFFFFF')}
                        className={`px-2 py-0.5 rounded-md font-medium border transition-colors ${
                          currentUsesThemeDefault
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-800 dark:text-blue-200'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        Theme Auto
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {CANVAS_COLOR_PRESETS.map((preset) => {
                        const isActive =
                          !currentUsesThemeDefault &&
                          currentSlide.backgroundColor?.toUpperCase() === preset.value.toUpperCase();
                        return (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() => setSlideCanvasColor(preset.value)}
                            style={{ backgroundColor: preset.value }}
                            className={`w-9 h-9 rounded-xl border transition-transform hover:scale-105 ${
                              isActive
                                ? 'ring-2 ring-blue-600 ring-offset-2 dark:ring-offset-slate-900 border-blue-600'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            title={preset.label}
                            aria-label={preset.label}
                          />
                        );
                      })}
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium cursor-pointer">
                        <input
                          type="color"
                          value={currentCanvasDisplayColor}
                          onChange={(e) => {
                            const picked = e.target.value;
                            const safeVal =
                              theme === 'dark' && picked.toUpperCase() === '#FFFFFF'
                                ? '#FEFEFE'
                                : picked;
                            setSlideCanvasColor(safeVal);
                          }}
                          className="w-7 h-7 rounded cursor-pointer border border-slate-300 dark:border-slate-600 bg-transparent"
                        />
                        <span>Custom</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setSlideCanvasColor(
                            currentUsesThemeDefault ? '#FFFFFF' : currentSlide.backgroundColor,
                            true,
                          );
                          setShowCanvasColorMenu(false);
                          showToast('Applied canvas color to all slides');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-medium"
                      >
                        Apply to All
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={toggleTheme}
              label={theme === 'dark' ? 'Light' : 'Dark'}
              tooltip={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              icon={theme === 'dark' ? Sun : Moon}
            />

            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={isLive}
              activeVariant="emerald"
              onClick={() => {
                closeAllToolMenus();
                setShowLiveModal(true);
              }}
              label={isLive && teacherClassCode ? teacherClassCode : 'Live'}
              tooltip="Live Class ID & QR Code"
              icon={Radio}
            />

            <div
              className={`w-10 h-[1px] my-0.5 ${
                isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />

            <ToolButton
              size={toolbarConfig.size}
              showLabel={toolbarConfig.showLabels}
              horizontal={false}
              isDarkSurface={isDarkToolbar}
              active={false}
              onClick={() => {
                closeAllToolMenus();
                setPresentMode(false);
              }}
              label="Exit"
              tooltip="Exit Present Mode"
              icon={Minimize2}
            />
          </aside>
        );

        const renderHorizontalBar = (edge: 'top' | 'bottom') => (
          <aside
            className={`${edge === 'top' ? 'border-b' : 'border-t'} ${surfaceClasses} px-2.5 py-1 flex items-center justify-start gap-1 z-30 shrink-0`}
          >
            {presentMode && (
              <div
                className="pr-1.5 pointer-events-none select-none shrink-0 flex items-center justify-center"
                aria-label="InkOver"
              >
                <InkOverIcon className={toolbarBrandIconSizeClass} variant="brand" />
              </div>
            )}
            {toolbarConfig.alignCenter && <div className="flex-1" />}
            <div
              className={`flex flex-wrap items-center gap-1 min-w-0 ${
                toolbarConfig.alignCenter ? 'justify-center' : 'justify-start'
              }`}
            >
              {presentMode && (
                <>
                  {renderSideSlideNav(true)}
                  <div
                    className={`h-6 w-[1px] mx-0.5 ${
                      isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                </>
              )}
              {toolbarConfig.tools.map((id) => renderToolbarButton(id))}
              <div
                className={`h-6 w-[1px] mx-0.5 ${
                  isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
              {customizeButton}
            </div>
            {toolbarConfig.alignCenter && <div className="flex-1" />}
          </aside>
        );

        return (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {!isReadOnlyLink && toolbarConfig.location === 'top' && renderHorizontalBar('top')}

            <div ref={workspaceRowRef} className="flex-1 relative flex min-h-0 overflow-hidden">
              {!isReadOnlyLink && toolbarConfig.location === 'left' && renderSideAside('left')}

              {/* Canvas Viewport */}
              <main
                ref={mainRef}
                className={`flex-1 relative min-w-0 min-h-0 ${
                  inkOverMode === 'docked' && inkOverDockSide === 'left' ? 'order-4' : 'order-2'
                }`}
              >
                <WhiteboardCanvas
                  slide={currentSlide}
                  toolMode={toolMode}
                  penType={penType}
                  penColor={penColor}
                  penSize={penSize}
                  eraserSize={eraserSize}
                  shapeKind={shapeKind}
                  axesDefaultStep={axesDefaultStep}
                  axesDefaultShowGrid={axesDefaultShowGrid}
                  defaultShowTransversal={defaultShowTransversal}
                  defaultTransversalAngle={defaultTransversalAngle}
                  defaultAngleMeasure={defaultAngleMeasure}
                  defaultShowAngleMeasure={defaultShowAngleMeasure}
                  defaultGridRows={defaultGridRows}
                  defaultGridCols={defaultGridCols}
                  defaultFractionNum={defaultFractionNum}
                  defaultFractionDen={defaultFractionDen}
                  angleLabelDefaults={angleLabelDefaults}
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
                  darkMode={theme === 'dark'}
                  onWebframeDragMove={handleWebframeDragMove}
                  onWebframeDropToMargin={handleWebframeDropToMargin}
                  onDockWebframeToSide={dockSavedWebframeToSide}
                />

                {/* Persistent Draggable Tool Settings Bar / Box (Vertical or Horizontal) */}
                {!isReadOnlyLink &&
                  (toolMode === 'pen' ||
                    toolMode === 'shape' ||
                    toolMode === 'eraser' ||
                    toolMode === 'angle-label') &&
                  (() => {
                    const hasCustomPos = toolSettingsLayout.x !== null && toolSettingsLayout.y !== null;
                    const defaultPosClass =
                      toolbarConfig.location === 'right' ? 'top-2.5 right-2.5' : 'top-2.5 left-2.5';
                    const customPosStyle = hasCustomPos
                      ? { left: toolSettingsLayout.x!, top: toolSettingsLayout.y! }
                      : undefined;
                    const isHorizontalSettings = toolSettingsLayout.orientation === 'horizontal';
                    const headerTitle =
                      toolMode === 'eraser'
                        ? 'Eraser'
                        : toolMode === 'shape'
                          ? 'Shape'
                          : toolMode === 'angle-label'
                            ? 'Angle'
                            : 'Pen';

                    if (toolSettingsCollapsed) {
                      return (
                        <button
                          ref={toolSettingsCollapsedBtnRef}
                          type="button"
                          style={customPosStyle}
                          onPointerDown={(e) => handleToolSettingsDragStart(e, true)}
                          onClick={() => {
                            if (justDraggedToolSettingsRef.current) return;
                            setToolSettingsCollapsed(false);
                          }}
                          className={`absolute ${
                            hasCustomPos ? '' : defaultPosClass
                          } z-20 px-2.5 py-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-xl shadow-md flex flex-col items-center gap-1 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-grab active:cursor-grabbing touch-none select-none`}
                          title="Click to open Tool Settings · Drag anywhere on canvas"
                          aria-label="Show or drag Tool Settings"
                        >
                          <SlidersHorizontal className="w-4 h-4 text-[#155DFC]" />
                          <span className="text-[10px] font-semibold leading-none">Settings</span>
                        </button>
                      );
                    }

                    return (
                      <div
                        ref={toolSettingsBoxRef}
                        style={customPosStyle}
                        onPointerDown={(e) => e.stopPropagation()}
                        className={`absolute ${hasCustomPos ? '' : defaultPosClass} z-20 ${
                          isHorizontalSettings
                            ? 'max-w-[calc(100%-16px)] overflow-x-auto px-2.5 py-1.5 flex flex-row items-center gap-2'
                            : `${toolMode === 'angle-label' ? 'w-[104px]' : 'w-[82px]'} max-h-[calc(100%-16px)] overflow-y-auto p-1.5 flex flex-col items-center gap-1.5`
                        } bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg select-none`}
                        aria-label="Tool Settings"
                      >
                      {/* Draggable Header + Orientation Toggle + Collapse */}
                      <div
                        onPointerDown={(e) => handleToolSettingsDragStart(e, false)}
                        onDoubleClick={() =>
                          setToolSettingsLayout((prev) => ({ ...prev, x: null, y: null }))
                        }
                        title="Drag to move anywhere on canvas (double-click to reset position)"
                        className={`${
                          isHorizontalSettings
                            ? 'flex flex-col items-center gap-1 pr-2 border-r border-slate-200 dark:border-slate-700 shrink-0'
                            : 'w-full flex flex-col items-center gap-0.5 px-0.5 pt-0.5'
                        } cursor-grab active:cursor-grabbing touch-none`}
                      >
                        {!isHorizontalSettings && (
                          <div className="w-full flex items-center justify-center text-slate-400">
                            <GripHorizontal className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div className="w-full flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {isHorizontalSettings && (
                              <GripVertical className="w-3 h-3 text-slate-400" />
                            )}
                            <span>{headerTitle}</span>
                          </span>
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            className="flex items-center gap-0.5 shrink-0"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setToolSettingsLayout((prev) => ({
                                  ...prev,
                                  orientation:
                                    prev.orientation === 'vertical' ? 'horizontal' : 'vertical',
                                }))
                              }
                              className="w-4.5 h-4.5 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title={
                                isHorizontalSettings
                                  ? 'Switch Tool Settings to Vertical'
                                  : 'Switch Tool Settings to Horizontal'
                              }
                              aria-label="Toggle Tool Settings orientation"
                            >
                              {isHorizontalSettings ? (
                                <ArrowUpDown className="w-3 h-3" />
                              ) : (
                                <ArrowLeftRight className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setToolSettingsCollapsed(true)}
                              className="w-4.5 h-4.5 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                              title="Minimize Tool Settings"
                              aria-label="Minimize Tool Settings"
                            >
                              {isHorizontalSettings ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : toolbarConfig.location === 'right' ? (
                                <ChevronRight className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronLeft className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {toolMode === 'pen' || toolMode === 'shape' ? (
                        <>
                          {/* Pen Types */}
                          {toolMode === 'pen' && (
                            <>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'flex items-center gap-1 shrink-0'
                                    : 'grid grid-cols-2 gap-1 w-full'
                                }
                              >
                                {(
                                  [
                                    { id: 'ballpoint', label: 'Standard Pen', Icon: Pen },
                                    { id: 'calligraphy', label: 'Calligraphy Pen', Icon: Feather },
                                    { id: 'highlighter', label: 'Highlighter', Icon: Highlighter },
                                    { id: 'chalk', label: 'Crayon / Chalk', Icon: Pencil },
                                  ] as const
                                ).map(({ id, label, Icon }) => (
                                  <button
                                    key={id}
                                    type="button"
                                    onClick={() => {
                                      setPenType(id);
                                      setToolMode('pen');
                                    }}
                                    title={label}
                                    aria-label={label}
                                    className={`h-7 ${
                                      isHorizontalSettings ? 'w-7' : ''
                                    } rounded-lg flex items-center justify-center transition-colors ${
                                      penType === id
                                        ? 'bg-[#155DFC] text-white shadow-2xs'
                                        : 'bg-slate-100/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    <Icon className="w-3.5 h-3.5" />
                                  </button>
                                ))}
                              </div>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                    : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                }
                              />
                            </>
                          )}

                          {/* Ink Color Swatches + Custom Color */}
                          <div
                            className={
                              isHorizontalSettings
                                ? 'flex items-center gap-1.5 shrink-0'
                                : 'grid grid-cols-2 gap-1.5 w-full justify-items-center py-0.5'
                            }
                          >
                            {PEN_COLORS.map((rawC, idx) => {
                              const c = theme === 'dark' && idx === 0 ? '#F8FAFC' : rawC;
                              const active = penColor === c;
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() => setPenColor(c)}
                                  style={{ backgroundColor: c }}
                                  className={`w-6 h-6 rounded-full border transition-transform shrink-0 ${
                                    active
                                      ? 'ring-2 ring-[#155DFC] ring-offset-1 dark:ring-offset-slate-900 scale-105'
                                      : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                                  }`}
                                  title={`Ink color ${c}`}
                                  aria-label={`Ink color ${c}`}
                                />
                              );
                            })}
                            <label
                              className="w-6 h-6 rounded-full cursor-pointer border border-slate-300 dark:border-slate-600 overflow-hidden flex items-center justify-center bg-gradient-to-tr from-rose-500 via-amber-400 to-sky-500 hover:scale-105 transition-transform shrink-0"
                              title="Custom ink color"
                            >
                              <input
                                type="color"
                                value={penColor}
                                onChange={(e) => setPenColor(e.target.value)}
                                className="opacity-0 w-full h-full cursor-pointer"
                                aria-label="Custom ink color"
                              />
                            </label>
                          </div>

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          {/* Stroke Size */}
                          <div
                            className={
                              isHorizontalSettings
                                ? 'flex items-center gap-1 shrink-0'
                                : 'flex flex-col gap-1 w-full'
                            }
                          >
                            {PEN_SIZES.map((sz) => {
                              const active = penSize === sz;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => setPenSize(sz)}
                                  className={`h-7 ${
                                    isHorizontalSettings ? 'px-2 gap-1.5' : 'w-full justify-between px-2'
                                  } rounded-lg flex items-center text-[11px] font-mono-math transition-colors shrink-0 ${
                                    active
                                      ? 'bg-[#155DFC] text-white shadow-2xs'
                                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                  title={`Stroke size ${sz}px`}
                                >
                                  <span className="w-4 flex items-center justify-center">
                                    <span
                                      className="rounded-full"
                                      style={{
                                        width: Math.min(14, Math.max(3, sz)),
                                        height: Math.min(14, Math.max(3, sz)),
                                        backgroundColor:
                                          active || theme === 'dark' ? '#FFFFFF' : '#1E293B',
                                      }}
                                    />
                                  </span>
                                  <span>{sz}</span>
                                </button>
                              );
                            })}
                          </div>

                          {toolMode === 'shape' &&
                            (shapeKind === 'axes' ||
                              shapeKind === 'quadrant-1' ||
                              shapeKind === 'number-line') && (
                              <>
                                <div
                                  className={
                                    isHorizontalSettings
                                      ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                      : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                  }
                                />
                                <div
                                  className={
                                    isHorizontalSettings
                                      ? 'flex items-center gap-1 shrink-0'
                                      : 'flex flex-col items-center gap-1 w-full'
                                  }
                                >
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Scale
                                  </span>
                                  <div className={isHorizontalSettings ? 'flex items-center gap-1' : 'grid grid-cols-2 gap-1 w-full'}>
                                    {[1, 2, 5, 10].map((stepVal) => (
                                      <button
                                        key={stepVal}
                                        type="button"
                                        onClick={() => setAxesDefaultStep(stepVal)}
                                        className={`h-6 px-1.5 rounded-md text-[11px] font-mono-math transition-colors ${
                                          axesDefaultStep === stepVal
                                            ? 'bg-[#155DFC] text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                        title={`Count by ${stepVal}s`}
                                      >
                                        {stepVal}
                                      </button>
                                    ))}
                                  </div>
                                  {(shapeKind === 'axes' || shapeKind === 'quadrant-1') && (
                                    <button
                                      type="button"
                                      onClick={() => setAxesDefaultShowGrid((g) => !g)}
                                      className={`h-6 ${
                                        isHorizontalSettings ? 'px-2' : 'w-full'
                                      } rounded-md text-[10px] font-semibold transition-colors ${
                                        axesDefaultShowGrid
                                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                                      }`}
                                      title="Include grid background on coordinate plane"
                                    >
                                      Grid {axesDefaultShowGrid ? 'On' : 'Off'}
                                    </button>
                                  )}
                                </div>
                              </>
                            )}

                          {toolMode === 'shape' && shapeKind === 'parallel-lines' && (
                            <>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                    : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                }
                              />
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'flex items-center gap-1.5 shrink-0'
                                    : 'flex flex-col items-center gap-1 w-full'
                                }
                              >
                                <button
                                  type="button"
                                  onClick={() => setDefaultShowTransversal((v) => !v)}
                                  className={`h-6 ${
                                    isHorizontalSettings ? 'px-2' : 'w-full'
                                  } rounded-md text-[10px] font-semibold transition-colors ${
                                    defaultShowTransversal
                                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                                  }`}
                                  title="Include intersecting transversal line"
                                >
                                  Transv {defaultShowTransversal ? 'On' : 'Off'}
                                </button>
                                {defaultShowTransversal && (
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] font-semibold text-slate-400">∠</span>
                                    <input
                                      type="number"
                                      min={15}
                                      max={165}
                                      value={defaultTransversalAngle}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        if (Number.isFinite(val)) {
                                          setDefaultTransversalAngle(Math.max(15, Math.min(165, val)));
                                        }
                                      }}
                                      className="w-11 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                      title="Transversal intersection angle (degrees)"
                                    />
                                  </div>
                                )}
                              </div>
                            </>
                          )}

                          {toolMode === 'shape' && shapeKind === 'angle-acute' && (
                            <>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                    : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                }
                              />
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'flex items-center gap-1.5 shrink-0'
                                    : 'flex flex-col items-center gap-1 w-full'
                                }
                              >
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Angle
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={355}
                                  value={defaultAngleMeasure}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    if (Number.isFinite(val)) {
                                      setDefaultAngleMeasure(Math.max(1, Math.min(355, val)));
                                    }
                                  }}
                                  className="w-12 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                  title="Angle measure in degrees"
                                />
                                <button
                                  type="button"
                                  onClick={() => setDefaultShowAngleMeasure((v) => !v)}
                                  className={`h-6 ${
                                    isHorizontalSettings ? 'px-2' : 'w-full'
                                  } rounded-md text-[10px] font-semibold transition-colors ${
                                    defaultShowAngleMeasure
                                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                                  }`}
                                  title="Show or hide angle degree measure"
                                >
                                  Label {defaultShowAngleMeasure ? 'On' : 'Off'}
                                </button>
                              </div>
                            </>
                          )}

                          {toolMode === 'shape' && shapeKind === 'grid-box' && (
                            <>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                    : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                }
                              />
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'flex items-center gap-1.5 shrink-0'
                                    : 'flex flex-col items-center gap-1 w-full'
                                }
                              >
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Grid
                                </span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={defaultGridRows}
                                    onChange={(e) => {
                                      const val = Math.round(Number(e.target.value));
                                      if (Number.isFinite(val)) {
                                        setDefaultGridRows(Math.max(1, Math.min(12, val)));
                                      }
                                    }}
                                    className="w-9 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                    title="Number of rows"
                                  />
                                  <span className="text-[10px] text-slate-400">×</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={12}
                                    value={defaultGridCols}
                                    onChange={(e) => {
                                      const val = Math.round(Number(e.target.value));
                                      if (Number.isFinite(val)) {
                                        setDefaultGridCols(Math.max(1, Math.min(12, val)));
                                      }
                                    }}
                                    className="w-9 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                    title="Number of columns"
                                  />
                                </div>
                              </div>
                            </>
                          )}

                          {toolMode === 'shape' && shapeKind === 'fraction-bar' && (
                            <>
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                    : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                                }
                              />
                              <div
                                className={
                                  isHorizontalSettings
                                    ? 'flex items-center gap-1.5 shrink-0'
                                    : 'flex flex-col items-center gap-1 w-full'
                                }
                              >
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  Frac
                                </span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={defaultFractionDen}
                                    value={defaultFractionNum}
                                    onChange={(e) => {
                                      const val = Math.round(Number(e.target.value));
                                      if (Number.isFinite(val)) {
                                        setDefaultFractionNum(
                                          Math.max(0, Math.min(defaultFractionDen, val)),
                                        );
                                      }
                                    }}
                                    className="w-9 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                    title="Numerator (shaded parts)"
                                  />
                                  <span className="text-xs font-bold text-slate-400">/</span>
                                  <input
                                    type="number"
                                    min={1}
                                    max={16}
                                    value={defaultFractionDen}
                                    onChange={(e) => {
                                      const val = Math.round(Number(e.target.value));
                                      if (Number.isFinite(val)) {
                                        const clampedDen = Math.max(1, Math.min(16, val));
                                        setDefaultFractionDen(clampedDen);
                                        if (defaultFractionNum > clampedDen) {
                                          setDefaultFractionNum(clampedDen);
                                        }
                                      }
                                    }}
                                    className="w-9 h-6 px-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100"
                                    title="Denominator (total equal parts)"
                                  />
                                </div>
                              </div>
                            </>
                          )}

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          {/* Quick Switch to Eraser */}
                          <button
                            type="button"
                            onClick={() => {
                              closeAllToolMenus();
                              setSelectedStrokeIds([]);
                              setToolMode('eraser');
                            }}
                            className={`${
                              isHorizontalSettings ? 'px-2.5 py-1.5 shrink-0' : 'w-full py-1.5'
                            } rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1 transition-colors`}
                            title="Switch to Eraser"
                          >
                            <Eraser className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                            <span>Erase</span>
                          </button>
                        </>
                      ) : toolMode === 'angle-label' ? (
                        <>
                          {/* Display Mode: Measure vs Variable */}
                          <div
                            className={
                              isHorizontalSettings
                                ? 'flex items-center gap-1 shrink-0'
                                : 'grid grid-cols-2 gap-1 w-full'
                            }
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setAngleLabelDefaults((d) => ({ ...d, displayMode: 'measure' }))
                              }
                              className={`h-6 px-1.5 rounded-md text-[10px] font-semibold transition-colors ${
                                angleLabelDefaults.displayMode === 'measure'
                                  ? 'bg-[#155DFC] text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                              title="Show measured degrees"
                            >
                              Deg°
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAngleLabelDefaults((d) => ({ ...d, displayMode: 'variable' }))
                              }
                              className={`h-6 px-1.5 rounded-md text-[10px] font-semibold transition-colors ${
                                angleLabelDefaults.displayMode === 'variable'
                                  ? 'bg-[#155DFC] text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                              title="Label with variable or algebraic expression"
                            >
                              Var
                            </button>
                          </div>

                          {angleLabelDefaults.displayMode === 'variable' ? (
                            <div
                              className={
                                isHorizontalSettings
                                  ? 'flex items-center gap-1 shrink-0'
                                  : 'flex flex-col gap-1 w-full'
                              }
                            >
                              <div className={isHorizontalSettings ? 'flex items-center gap-0.5' : 'grid grid-cols-3 gap-0.5 w-full'}>
                                {['x', 'y', 'z', 'θ', 'α', 'β'].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() =>
                                      setAngleLabelDefaults((d) => ({ ...d, variableText: v }))
                                    }
                                    className={`h-5 px-1 rounded text-[10px] font-mono-math transition-colors ${
                                      angleLabelDefaults.variableText === v
                                        ? 'bg-blue-700 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                value={angleLabelDefaults.variableText}
                                onChange={(e) =>
                                  setAngleLabelDefaults((d) => ({ ...d, variableText: e.target.value }))
                                }
                                placeholder="x, 2x+10"
                                className={`${
                                  isHorizontalSettings ? 'w-20' : 'w-full'
                                } h-6 px-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-[11px] font-mono-math text-center text-slate-800 dark:text-slate-100`}
                                title="Variable or expression (e.g. x, θ, 2x + 10)"
                              />
                            </div>
                          ) : (
                            <div className={isHorizontalSettings ? 'flex items-center gap-1 shrink-0' : 'grid grid-cols-2 gap-1 w-full'}>
                              <button
                                type="button"
                                onClick={() =>
                                  setAngleLabelDefaults((d) => ({ ...d, precision: 'int' }))
                                }
                                className={`h-6 px-1 rounded-md text-[10px] font-mono-math transition-colors ${
                                  angleLabelDefaults.precision === 'int'
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                                title="Whole degree rounding"
                              >
                                1°
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setAngleLabelDefaults((d) => ({ ...d, precision: 'tenth' }))
                                }
                                className={`h-6 px-1 rounded-md text-[10px] font-mono-math transition-colors ${
                                  angleLabelDefaults.precision === 'tenth'
                                    ? 'bg-blue-700 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                }`}
                                title="One decimal place precision"
                              >
                                0.1°
                              </button>
                            </div>
                          )}

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-full h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          {/* Arc Toggle & Style */}
                          <div className={isHorizontalSettings ? 'flex items-center gap-1 shrink-0' : 'flex flex-col gap-1 w-full'}>
                            <div className={isHorizontalSettings ? 'flex items-center gap-1' : 'grid grid-cols-2 gap-1 w-full'}>
                              <button
                                type="button"
                                onClick={() =>
                                  setAngleLabelDefaults((d) => ({ ...d, showArc: !d.showArc }))
                                }
                                className={`h-6 px-1 rounded-md text-[10px] font-semibold transition-colors ${
                                  angleLabelDefaults.showArc
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                                }`}
                                title="Show or hide angle arc"
                              >
                                Arc {angleLabelDefaults.showArc ? 'On' : 'Off'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setAngleLabelDefaults((d) => ({
                                    ...d,
                                    showDegreeSymbol: !d.showDegreeSymbol,
                                  }))
                                }
                                className={`h-6 px-1 rounded-md text-[10px] font-semibold transition-colors ${
                                  angleLabelDefaults.showDegreeSymbol
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                                }`}
                                title="Include degree symbol (°)"
                              >
                                ° {angleLabelDefaults.showDegreeSymbol ? 'On' : 'Off'}
                              </button>
                            </div>

                            {angleLabelDefaults.showArc && (
                              <div className={isHorizontalSettings ? 'flex items-center gap-0.5' : 'grid grid-cols-4 gap-0.5 w-full'}>
                                {(
                                  [
                                    { id: 'auto', label: '90' },
                                    { id: 'single', label: '1' },
                                    { id: 'double', label: '2' },
                                    { id: 'triple', label: '3' },
                                  ] as const
                                ).map((st) => (
                                  <button
                                    key={st.id}
                                    type="button"
                                    onClick={() =>
                                      setAngleLabelDefaults((d) => ({ ...d, arcStyle: st.id }))
                                    }
                                    className={`h-5 rounded text-[10px] font-mono-math transition-colors ${
                                      angleLabelDefaults.arcStyle === st.id
                                        ? 'bg-[#155DFC] text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                    }`}
                                    title={
                                      st.id === 'auto'
                                        ? 'Auto right-angle square at 90°, single arc otherwise'
                                        : `${st.label} congruent arc mark(s)`
                                    }
                                  >
                                    {st.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Text Size & Halo */}
                          <div className={isHorizontalSettings ? 'flex items-center gap-1 shrink-0' : 'flex flex-col gap-1 w-full'}>
                            <div className={isHorizontalSettings ? 'flex items-center gap-0.5' : 'grid grid-cols-4 gap-0.5 w-full'}>
                              {[12, 15, 19, 24].map((fs) => (
                                <button
                                  key={fs}
                                  type="button"
                                  onClick={() =>
                                    setAngleLabelDefaults((d) => ({ ...d, fontSize: fs }))
                                  }
                                  className={`h-5 rounded text-[10px] font-mono-math transition-colors ${
                                    angleLabelDefaults.fontSize === fs
                                      ? 'bg-[#155DFC] text-white'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                                  }`}
                                  title={`Label text size ${fs}px`}
                                >
                                  {fs}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setAngleLabelDefaults((d) => ({ ...d, showHalo: !d.showHalo }))
                              }
                              className={`h-5 ${
                                isHorizontalSettings ? 'px-2' : 'w-full'
                              } rounded text-[10px] font-semibold transition-colors ${
                                angleLabelDefaults.showHalo
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-400/60'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-transparent'
                              }`}
                              title="Background pill behind label text for legibility"
                            >
                              Halo {angleLabelDefaults.showHalo ? 'On' : 'Off'}
                            </button>
                          </div>

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-full h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          {/* Color Swatches */}
                          <div
                            className={
                              isHorizontalSettings
                                ? 'flex items-center gap-1 shrink-0'
                                : 'grid grid-cols-3 gap-1 w-full justify-items-center py-0.5'
                            }
                          >
                            {PEN_COLORS.slice(0, 5).map((rawC, idx) => {
                              const c = theme === 'dark' && idx === 0 ? '#F8FAFC' : rawC;
                              const active = angleLabelDefaults.color === c;
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={() =>
                                    setAngleLabelDefaults((d) => ({ ...d, color: c }))
                                  }
                                  style={{ backgroundColor: c }}
                                  className={`w-5.5 h-5.5 rounded-full border transition-transform shrink-0 ${
                                    active
                                      ? 'ring-2 ring-[#155DFC] ring-offset-1 dark:ring-offset-slate-900 scale-105'
                                      : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                                  }`}
                                  title={`Angle label color ${c}`}
                                />
                              );
                            })}
                            <label
                              className="w-5.5 h-5.5 rounded-full cursor-pointer border border-slate-300 dark:border-slate-600 overflow-hidden flex items-center justify-center bg-gradient-to-tr from-rose-500 via-amber-400 to-sky-500 hover:scale-105 transition-transform shrink-0"
                              title="Custom angle label color"
                            >
                              <input
                                type="color"
                                value={angleLabelDefaults.color}
                                onChange={(e) =>
                                  setAngleLabelDefaults((d) => ({ ...d, color: e.target.value }))
                                }
                                className="opacity-0 w-full h-full cursor-pointer"
                                aria-label="Custom angle label color"
                              />
                            </label>
                          </div>

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-full h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          <button
                            type="button"
                            onClick={() => {
                              closeAllToolMenus();
                              setToolMode('select');
                            }}
                            className={`${
                              isHorizontalSettings ? 'px-2.5 py-1.5 shrink-0' : 'w-full py-1.5'
                            } rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1 transition-colors`}
                            title="Switch to Select Tool"
                          >
                            <MousePointer2 className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                            <span>Select</span>
                          </button>
                        </>
                      ) : (
                        <>
                          {/* Eraser Sizes */}
                          <div
                            className={
                              isHorizontalSettings
                                ? 'flex items-center gap-1.5 shrink-0'
                                : 'flex flex-col items-center gap-1.5 w-full py-0.5'
                            }
                          >
                            {ERASER_SIZES.map((sz, idx) => {
                              const dia = 8 + idx * 4.5;
                              const active = eraserSize === sz;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  onClick={() => setEraserSize(sz)}
                                  className={`${
                                    isHorizontalSettings ? 'w-9 h-9' : 'w-10 h-10'
                                  } rounded-full flex items-center justify-center border transition-colors shrink-0 ${
                                    active
                                      ? 'bg-[#155DFC] border-[#155DFC] shadow-sm'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                                  }`}
                                  title={`Eraser diameter ${sz}px (drag to erase or draw a circle to erase inside)`}
                                  aria-label={`Eraser size ${idx + 1}`}
                                >
                                  <span
                                    className="rounded-full border-2"
                                    style={{
                                      width: dia,
                                      height: dia,
                                      borderColor: active || theme === 'dark' ? '#FFFFFF' : '#334155',
                                      backgroundColor: active
                                        ? 'rgba(255,255,255,0.28)'
                                        : 'rgba(51,65,85,0.08)',
                                    }}
                                  />
                                </button>
                              );
                            })}
                          </div>

                          <div
                            className={
                              isHorizontalSettings
                                ? 'w-[1px] h-7 bg-slate-200 dark:bg-slate-700 shrink-0'
                                : 'w-11 h-[1px] bg-slate-200 dark:bg-slate-700'
                            }
                          />

                          {/* Clear All Ink */}
                          <button
                            type="button"
                            onClick={() => {
                              if (currentSlide.strokes.length === 0) {
                                showToast('No ink on this slide to clear.');
                                return;
                              }
                              handleSlideChange((prev) => ({ ...prev, strokes: [] }), true);
                              showToast('Cleared all ink on slide (tap Undo to restore)');
                            }}
                            className={`${
                              isHorizontalSettings ? 'px-2.5 py-1.5 shrink-0' : 'w-full py-1.5'
                            } rounded-xl text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center gap-1 transition-colors`}
                            title="Clear All Ink on Slide"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Clear</span>
                          </button>

                          {/* Quick Switch back to Pen */}
                          <button
                            type="button"
                            onClick={() => {
                              closeAllToolMenus();
                              setToolMode('pen');
                            }}
                            className={`${
                              isHorizontalSettings ? 'px-2.5 py-1.5 shrink-0' : 'w-full py-1.5'
                            } rounded-xl text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1 transition-colors`}
                            title="Switch back to Pen"
                          >
                            <Pen className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                            <span>Pen</span>
                          </button>
                        </>
                      )}
                    </div>
                  );
                })()}

          {/* Text Formatting Bar — Floating Overlay in both Edit & Present Modes */}
          {!isReadOnlyLink && selectedElement && selectedElement.kind === 'text' && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-2 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-md px-3.5 py-2 max-w-[92vw]"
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
                className="text-sm bg-transparent dark:text-slate-100 focus:outline-none max-w-[150px]"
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
                className="w-14 text-sm font-mono-math text-center bg-transparent border-l border-slate-200 dark:border-slate-700 pl-1"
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
                className={`p-2 rounded-lg ${selectedElement.bold ? 'bg-slate-200 dark:bg-slate-700' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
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
                className={`p-2 rounded-lg ${selectedElement.italic ? 'bg-slate-200 dark:bg-slate-700' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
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
                className={`p-2 rounded-lg ${selectedElement.underline ? 'bg-slate-200 dark:bg-slate-700' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                title="Underline"
              >
                <Underline className="w-4.5 h-4.5" />
              </button>
              <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700 mx-0.5" />
              {PEN_COLORS.slice(0, 7).map((rawC, idx) => {
                const c = theme === 'dark' && idx === 0 ? '#F8FAFC' : rawC;
                return (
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
                        ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    title={`Text color ${c}`}
                  />
                );
              })}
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
                className="w-6 h-6 rounded cursor-pointer border border-slate-300 dark:border-slate-600"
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
                isDark={theme === 'dark'}
                onChange={(patch, pushUndo = true) => {
                  if (patch.axesStep !== undefined && Number.isFinite(patch.axesStep) && patch.axesStep > 0) {
                    setAxesDefaultStep(patch.axesStep);
                  }
                  if (patch.axesShowGrid !== undefined) {
                    setAxesDefaultShowGrid(patch.axesShowGrid);
                  }
                  handleSlideChange(
                    (prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'shape'
                          ? { ...el, ...patch }
                          : el,
                      ),
                    }),
                    pushUndo,
                  );
                }}
              />
            )}

          {/* Selected Angle Measure Customization Bar — Available in Edit & Present Mode */}
          {!isReadOnlyLink &&
            selectedElement &&
            selectedElement.kind === 'angle-label' && (
              <AngleLabelInspectorBar
                angleLabel={selectedElement}
                isDark={theme === 'dark'}
                onChange={(patch, pushUndo = true) => {
                  const nextDisplayMode = patch.displayMode ?? selectedElement.displayMode;
                  const nextVariableText = patch.variableText ?? selectedElement.variableText;
                  const nextShowDeg = patch.showDegreeSymbol ?? selectedElement.showDegreeSymbol;
                  const nextPrecision = patch.precision ?? selectedElement.precision;
                  const nextShowArc = patch.showArc ?? selectedElement.showArc;
                  const nextArcRadius = patch.arcRadius ?? selectedElement.arcRadius;
                  const nextArcStyle = patch.arcStyle ?? selectedElement.arcStyle;
                  const nextColor = patch.color ?? selectedElement.color;
                  const nextFontSize = patch.fontSize ?? selectedElement.fontSize;
                  const nextShowHalo = patch.showHalo ?? selectedElement.showHalo ?? true;
                  const nextOffX = patch.labelOffsetX ?? selectedElement.labelOffsetX ?? 0;
                  const nextOffY = patch.labelOffsetY ?? selectedElement.labelOffsetY ?? 0;

                  setAngleLabelDefaults({
                    displayMode: nextDisplayMode,
                    variableText: nextVariableText,
                    showDegreeSymbol: nextShowDeg,
                    precision: nextPrecision,
                    showArc: nextShowArc,
                    arcRadius: nextArcRadius,
                    arcStyle: nextArcStyle,
                    color: nextColor,
                    fontSize: nextFontSize,
                    showHalo: nextShowHalo,
                  });

                  const bounds = computeAngleLabelBounds(
                    selectedElement.vx,
                    selectedElement.vy,
                    selectedElement.startAngleRad,
                    selectedElement.sweepRad,
                    selectedElement.measureDeg,
                    nextArcRadius,
                    nextArcStyle,
                    nextFontSize,
                    nextOffX,
                    nextOffY,
                  );

                  handleSlideChange(
                    (prev) => ({
                      ...prev,
                      elements: prev.elements.map((el) =>
                        el.id === selectedElement.id && el.kind === 'angle-label'
                          ? { ...el, ...patch, ...bounds }
                          : el,
                      ),
                    }),
                    pushUndo,
                  );
                }}
                onDelete={() => {
                  const removeId = selectedElement.id;
                  setSelectedElementId(null);
                  handleSlideChange(
                    (prev) => ({
                      ...prev,
                      elements: prev.elements.filter((el) => el.id !== removeId),
                    }),
                    true,
                  );
                }}
              />
            )}

          {/* Compact Floating Zoom & Fit Width Control (Edit Mode) */}
          {!presentMode && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 right-3 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-xl shadow-md px-1.5 py-1 flex items-center gap-1 text-xs"
            >
              <button
                type="button"
                onClick={fitWidthToViewport}
                className="px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                title="Fit Slide Horizontally to Screen Width"
              >
                <MoveHorizontal className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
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
                onClick={fitBoardToViewport}
                className="px-1.5 py-1 font-mono-math text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg tabular-nums"
                title="Fit Whole Page to Screen"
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
          )}

          {/* Read-Only Cloud Link Banner */}
          {isReadOnlyLink && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-md px-4 py-2 flex items-center gap-3 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">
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
          {/* Floating Draggable & Resizable Middle Toolbar */}
          {!isReadOnlyLink && toolbarConfig.location === 'middle' && (
            <div
              ref={floatingToolbarRef}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                transform: `translate(calc(-50% + ${middleToolbarOffset.x}px), ${middleToolbarOffset.y}px)`,
                width: toolbarConfig.floatingWidthPx
                  ? `${toolbarConfig.floatingWidthPx}px`
                  : undefined,
                maxWidth: 'calc(100% - 24px)',
              }}
              className={`absolute bottom-14 left-1/2 z-30 ${surfaceClasses} border rounded-2xl shadow-2xl px-1.5 py-1.5 flex items-center gap-1`}
            >
              {/* Left edge resize handle */}
              <div
                onPointerDown={(e) => handleFloatingToolbarResize(e, 'left')}
                onDoubleClick={() => {
                  setToolbarConfig((prev) => ({ ...prev, floatingWidthPx: null }));
                  setMiddleToolbarOffset((prev) => ({ ...prev, x: 0 }));
                }}
                className="w-2 self-stretch flex items-center justify-center cursor-ew-resize touch-none shrink-0 group"
                title="Drag edge to shorten or lengthen floating toolbar (double-click to auto-fit)"
              >
                <div className="w-0.5 h-5 rounded-full bg-slate-300 dark:bg-slate-600 group-hover:bg-[#155DFC] transition-colors" />
              </div>

              <div
                onPointerDown={handleMiddleToolbarDrag}
                onDoubleClick={() => setMiddleToolbarOffset({ x: 0, y: 0 })}
                className="px-0.5 py-2 cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 touch-none shrink-0"
                title="Drag to move toolbar (double-click to re-center)"
              >
                <GripVertical className="w-4 h-4" />
              </div>

              {presentMode && (
                <div
                  className="px-1 pointer-events-none select-none shrink-0 flex items-center justify-center"
                  aria-label="InkOver"
                >
                  <InkOverIcon className={toolbarBrandIconSizeClass} variant="brand" />
                </div>
              )}

              <div className="flex-1 flex flex-wrap items-center justify-center gap-1 min-w-0">
                {presentMode && (
                  <>
                    {renderSideSlideNav(true)}
                    <div
                      className={`h-6 w-[1px] mx-0.5 shrink-0 ${
                        isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  </>
                )}
                {toolbarConfig.tools.map((id) => renderToolbarButton(id))}
              </div>

              <div
                className={`h-6 w-[1px] mx-0.5 shrink-0 ${
                  isDarkToolbar ? 'bg-slate-700' : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
              {customizeButton}

              {/* Right edge resize handle */}
              <div
                onPointerDown={(e) => handleFloatingToolbarResize(e, 'right')}
                onDoubleClick={() => {
                  setToolbarConfig((prev) => ({ ...prev, floatingWidthPx: null }));
                  setMiddleToolbarOffset((prev) => ({ ...prev, x: 0 }));
                }}
                className="w-2 self-stretch flex items-center justify-center cursor-ew-resize touch-none shrink-0 group"
                title="Drag edge to shorten or lengthen floating toolbar (double-click to auto-fit)"
              >
                <div className="w-0.5 h-5 rounded-full bg-slate-300 dark:bg-slate-600 group-hover:bg-[#155DFC] transition-colors" />
              </div>
            </div>
          )}
        </main>

        {/* Left or Right Margin Drop Zone Preview while dragging InkOver */}
        {inkOverMarginPreview && (
          <div
            style={
              inkOverMarginPreview === 'left'
                ? { left: leftToolbarPx + 8, width: 96 }
                : { right: rightToolbarPx + 8, width: 96 }
            }
            className="pointer-events-none absolute top-3 bottom-3 z-50 rounded-2xl border-2 border-dashed border-[#155DFC] bg-[#155DFC]/14 backdrop-blur-[1px] flex items-center justify-center p-2"
          >
            <div className="bg-[#142033]/95 text-white border border-blue-400/50 rounded-xl shadow-lg px-2.5 py-2 text-center">
              <div className="text-[11px] font-semibold leading-tight">
                Dock {inkOverMarginPreview === 'left' ? 'Left' : 'Right'}
              </div>
            </div>
          </div>
        )}

        {/* Adjustable Split Divider + Persistent InkOver Host (Docked Left/Right Margin or Full Overlay) */}
        {inkOverMode !== 'closed' && (
          <>
            {inkOverMode === 'docked' && (
              <div
                key="inkover-split-handle"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize InkOver split window"
                onPointerDown={handleStartSplitResize}
                className="order-3 w-2.5 bg-slate-200 dark:bg-slate-800 hover:bg-[#155DFC]/25 dark:hover:bg-[#155DFC]/35 border-x border-slate-300 dark:border-slate-700 cursor-col-resize select-none touch-none flex items-center justify-center shrink-0 z-30 transition-colors group"
                title="Drag left or right to resize split window"
              >
                <div className="w-1 h-12 rounded-full bg-slate-400 dark:bg-slate-500 group-hover:bg-[#155DFC] transition-colors" />
              </div>
            )}
            <div
              key="inkover-host"
              style={inkOverMode === 'docked' ? { width: `${inkOverSplitPct}%` } : undefined}
              className={
                inkOverMode === 'docked'
                  ? `${
                      inkOverDockSide === 'left' ? 'order-2' : 'order-4'
                    } relative h-full shrink-0 min-w-[300px] max-w-[72%] z-20 flex flex-col bg-white dark:bg-slate-900 overflow-hidden`
                  : 'fixed inset-0 z-50 bg-slate-950/75 flex flex-col p-3 md:p-5'
              }
            >
              <WebAnnotatorOverlay
                layoutMode={inkOverMode}
                dockSide={inkOverDockSide}
                isResizingSplit={isResizingSplit}
                externalLoadRequest={inkOverLoadReq}
                onActiveUrlChange={setInkOverActiveUrl}
                onDockToMargin={(side) => {
                  setInkOverDockSide(side);
                  setInkOverMode('docked');
                }}
                onUndockToOverlay={() => setInkOverMode('overlay')}
                onDragHoverMarginChange={setInkOverMarginPreview}
                onClose={() => {
                  const wasDocked = inkOverMode === 'docked';
                  setInkOverMode('closed');
                  if (wasDocked) {
                    setFitWidthRequestNonce((n) => n + 1);
                  }
                }}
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
                  const frameW = 680;
                  const frameH = 420;
                  const frameX = Math.round((PAGE_WIDTH - frameW) / 2);
                  const frameY = Math.round((DEFAULT_PAGE_HEIGHT - frameH) / 2);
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
                  showToast(`Saved ${title} onto slide — grab and drag it to either margin anytime.`);
                }}
              />
            </div>
          </>
        )}

              {!isReadOnlyLink && toolbarConfig.location === 'right' && renderSideAside('right')}
              {presentMode && renderPresentSideAside()}
            </div>

            {!isReadOnlyLink && toolbarConfig.location === 'bottom' && renderHorizontalBar('bottom')}
          </div>
        );
      })()}

      {/* Floating Drag Ghost when dragging InkOver button from left toolbar */}
      {inkOverButtonDrag && (
        <div
          style={{
            left: inkOverButtonDrag.x + 14,
            top: inkOverButtonDrag.y - 18,
          }}
          className="fixed z-[60] pointer-events-none bg-[#155DFC] text-white px-3 py-1.5 rounded-xl shadow-xl text-xs font-semibold inline-flex items-center gap-1.5 border border-blue-300/40"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>
            {inkOverMarginPreview
              ? `Release to Dock ${inkOverMarginPreview === 'left' ? 'Left' : 'Right'}`
              : 'Drag to Left or Right Margin'}
          </span>
        </div>
      )}

      {/* Expandable Bottom Slide Organizer (Boxed Slide Previews, Rename, Reorder, Copy, Paste) */}
      {!presentMode && bottomTrayExpanded && (
        <section
          style={{ height: bottomTrayHeight }}
          className="bg-slate-50 dark:bg-[#0B1220] border-t border-slate-200 dark:border-slate-800 flex flex-col shrink-0 z-20 select-none"
          aria-label="Expanded Slide Organizer"
        >
          {/* Top Vertical Resize Handle */}
          <div
            onPointerDown={handleBottomTrayResize}
            className="h-2.5 w-full cursor-ns-resize flex items-center justify-center hover:bg-blue-500/10 transition-colors shrink-0 group touch-none"
            title="Drag up or down to resize slide organizer"
          >
            <div className="w-12 h-1 rounded-full bg-slate-300 dark:bg-slate-700 group-hover:bg-[#155DFC] transition-colors" />
          </div>

          {/* Organizer Header Bar */}
          <div className="px-4 pb-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <LayoutGrid className="w-4 h-4 text-[#155DFC]" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Slide Organizer
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                · {deck.slides.length} slide{deck.slides.length === 1 ? '' : 's'} · Double-click title to rename
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!isReadOnlyLink && (
                <>
                  <button
                    type="button"
                    onClick={addSlide}
                    className="h-7 px-2.5 rounded-lg bg-[#155DFC] hover:bg-[#0F4CE0] text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    New Slide
                  </button>
                  <button
                    type="button"
                    onClick={() => duplicateSlideAt(currentSlideIdx)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    title="Duplicate active slide"
                  >
                    <CopyPlus className="w-3.5 h-3.5" />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => copySlideToClipboard(currentSlide)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    title="Copy active slide"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </button>
                  <button
                    type="button"
                    disabled={!copiedSlide}
                    onClick={() => pasteSlideAfter(currentSlideIdx)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    title={
                      copiedSlide
                        ? `Paste "${copiedSlide.title}" after current slide`
                        : 'Copy a slide first to paste'
                    }
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste
                  </button>
                  <button
                    type="button"
                    disabled={deck.slides.length <= 1}
                    onClick={() => deleteSlideAt(currentSlideIdx)}
                    className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-35 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                    title="Delete active slide"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setBottomTrayExpanded(false)}
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                title="Collapse Slide Organizer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide</span>
              </button>
            </div>
          </div>

          {/* Boxed Slide Previews Grid */}
          <div className="flex-1 overflow-y-auto px-4 py-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
              {deck.slides.map((s, idx) => {
                const isActive = idx === currentSlideIdx;
                const isEditing = editingSlideId === s.id;
                const isDraggingThis = dragSlideIdx === idx;
                const isDropHere =
                  dropTargetIdx === idx && dragSlideIdx !== null && dragSlideIdx !== idx;
                const canReorder = !isReadOnlyLink && deck.slides.length > 1;

                return (
                  <div
                    key={s.id}
                    ref={(el) => {
                      if (el) organizerCardRefs.current.set(s.id, el);
                      else organizerCardRefs.current.delete(s.id);
                    }}
                    onPointerDown={(e) => {
                      if (!canReorder || isEditing || (e.pointerType === 'mouse' && e.button !== 0)) {
                        return;
                      }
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
                          const node = organizerCardRefs.current.get(slideItem.id);
                          if (!node) return;
                          const rect = node.getBoundingClientRect();
                          const midX = rect.left + rect.width / 2;
                          const midY = rect.top + rect.height / 2;
                          const dist = Math.hypot(ev.clientX - midX, ev.clientY - midY);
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
                      if (justDraggedSlideRef.current || isEditing) return;
                      setCurrentSlideIdx(idx);
                      setSelectedElementId(null);
                    }}
                    className={`group rounded-xl border bg-white dark:bg-slate-900 overflow-hidden transition-all flex flex-col ${
                      canReorder && !isEditing ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                    } ${
                      isActive
                        ? 'border-[#155DFC] ring-2 ring-[#155DFC]/45 shadow-md'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-xs'
                    } ${isDraggingThis ? 'opacity-45 scale-95' : ''} ${
                      isDropHere ? 'ring-2 ring-amber-400 border-amber-400' : ''
                    }`}
                  >
                    {/* Live Boxed 16:9 Slide Thumbnail */}
                    <div className="relative aspect-video w-full bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800 overflow-hidden">
                      <SlidePreviewCanvas slide={s} theme={theme} />
                      <span
                        className={`absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono-math font-bold tabular-nums ${
                          isActive
                            ? 'bg-[#155DFC] text-white shadow-xs'
                            : 'bg-slate-900/75 text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </div>

                    {/* Title + Quick Actions */}
                    <div className="p-2 flex flex-col gap-1.5">
                      {isEditing ? (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1"
                        >
                          <input
                            autoFocus
                            value={editingSlideTitle}
                            onChange={(e) => setEditingSlideTitle(e.target.value)}
                            onFocus={(e) => e.currentTarget.select()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitSlideRename();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelSlideRename();
                              }
                            }}
                            onBlur={commitSlideRename}
                            className="flex-1 min-w-0 px-1.5 py-0.5 text-xs font-medium rounded-md border border-[#155DFC] bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none"
                            aria-label={`Rename slide ${idx + 1}`}
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={commitSlideRename}
                            className="p-1 rounded-md bg-[#155DFC] text-white"
                            title="Save slide name"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            startSlideRename(s);
                          }}
                          className="flex items-center justify-between gap-1 min-w-0"
                        >
                          <span
                            className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate"
                            title={`${s.title} (Double-click to rename)`}
                          >
                            {s.title}
                          </span>
                          {!isReadOnlyLink && (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                startSlideRename(s);
                              }}
                              className="p-1 rounded text-slate-400 hover:text-[#155DFC] hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                              title="Rename slide"
                              aria-label={`Rename ${s.title}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {!isReadOnlyLink && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center justify-between gap-0.5 pt-1 border-t border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400"
                        >
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => reorderSlide(idx, idx - 1)}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25"
                              title="Move slide left"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx >= deck.slides.length - 1}
                              onClick={() => reorderSlide(idx, idx + 1)}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25"
                              title="Move slide right"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => copySlideToClipboard(s)}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100"
                              title="Copy slide"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {copiedSlide && (
                              <button
                                type="button"
                                onClick={() => pasteSlideAfter(idx)}
                                className="p-1 rounded hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-[#155DFC]"
                                title={`Paste "${copiedSlide.title}" after this slide`}
                              >
                                <ClipboardPaste className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => duplicateSlideAt(idx)}
                              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100"
                              title="Duplicate slide"
                            >
                              <CopyPlus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deck.slides.length <= 1}
                              onClick={() => deleteSlideAt(idx)}
                              className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 disabled:opacity-25"
                              title="Delete slide"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Compact Bottom Slide Strip (Edit Mode, 48px) */}
      {!presentMode && (
        <footer className="h-12 px-3 bg-white dark:bg-[#0F172A] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Bottom-Left Quick Prev / Next Navigation */}
            <div className="flex items-center gap-0.5 border border-slate-200 dark:border-slate-700 rounded-lg px-1 py-0.5 bg-slate-50 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                disabled={currentSlideIdx === 0}
                onClick={() => {
                  setCurrentSlideIdx((i) => Math.max(0, i - 1));
                  setSelectedElementId(null);
                }}
                className="p-1 hover:bg-white dark:hover:bg-slate-700 rounded-md disabled:opacity-35 text-slate-700 dark:text-slate-200"
                title="Previous Slide"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono-math text-slate-700 dark:text-slate-200 px-1.5 tabular-nums whitespace-nowrap">
                {currentSlideIdx + 1} / {deck.slides.length}
              </span>
              <button
                type="button"
                disabled={currentSlideIdx >= deck.slides.length - 1}
                onClick={() => {
                  setCurrentSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1));
                  setSelectedElementId(null);
                }}
                className="p-1 hover:bg-white dark:hover:bg-slate-700 rounded-md disabled:opacity-35 text-slate-700 dark:text-slate-200"
                title="Next Slide"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Expand / Collapse Slide Organizer Button */}
            <button
              type="button"
              onClick={() => setBottomTrayExpanded((v) => !v)}
              className={`h-8 px-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 transition-colors ${
                bottomTrayExpanded
                  ? 'bg-[#155DFC] border-[#155DFC] text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title={
                bottomTrayExpanded
                  ? 'Collapse Slide Organizer'
                  : 'Expand Slide Organizer (previews, rename, copy/paste, reorder)'
              }
            >
              {bottomTrayExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Slides</span>
            </button>

            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {deck.slides.map((s, idx) => {
                const isDraggingThis = dragSlideIdx === idx;
                const isDropHere = dropTargetIdx === idx && dragSlideIdx !== null && dragSlideIdx !== idx;
                const canReorder = !isReadOnlyLink && deck.slides.length > 1;
                const isEditingThisChip = editingSlideId === s.id && !bottomTrayExpanded;

                if (isEditingThisChip) {
                  return (
                    <div
                      key={s.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="px-1.5 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-[#155DFC] inline-flex items-center gap-1 shrink-0"
                    >
                      <span className="text-xs font-mono-math text-slate-500 dark:text-slate-400">
                        {idx + 1}.
                      </span>
                      <input
                        autoFocus
                        value={editingSlideTitle}
                        onChange={(e) => setEditingSlideTitle(e.target.value)}
                        onFocus={(e) => e.currentTarget.select()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitSlideRename();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelSlideRename();
                          }
                        }}
                        onBlur={commitSlideRename}
                        className="w-28 text-xs font-medium bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                        aria-label={`Rename slide ${idx + 1}`}
                      />
                    </div>
                  );
                }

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
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      startSlideRename(s);
                    }}
                    title={
                      isReadOnlyLink
                        ? s.title
                        : canReorder
                          ? 'Click to switch · Double-click to rename · Drag to reorder'
                          : 'Double-click to rename slide'
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all select-none ${
                      canReorder ? 'cursor-grab active:cursor-grabbing touch-none' : ''
                    } ${
                      idx === currentSlideIdx
                        ? 'bg-[#155DFC] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    } ${isDraggingThis ? 'opacity-45 scale-95' : ''} ${
                      isDropHere && dragSlideIdx !== null && dragSlideIdx < idx
                        ? 'border-r-4 border-r-[#155DFC] ring-2 ring-blue-500/40'
                        : isDropHere && dragSlideIdx !== null && dragSlideIdx > idx
                          ? 'border-l-4 border-l-[#155DFC] ring-2 ring-blue-500/40'
                          : ''
                    }`}
                  >
                    {canReorder && (
                      <GripVertical
                        className={`w-3 h-3 shrink-0 ${
                          idx === currentSlideIdx ? 'text-blue-200' : 'text-slate-400'
                        }`}
                      />
                    )}
                    <span className="font-mono-math">{idx + 1}.</span>
                    <span>{s.title}</span>
                    {!isReadOnlyLink && idx === currentSlideIdx && (
                      <span
                        role="button"
                        tabIndex={-1}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          startSlideRename(s);
                        }}
                        className="ml-0.5 p-0.5 rounded hover:bg-white/20 text-blue-100 hover:text-white"
                        title="Rename slide"
                        aria-label={`Rename ${s.title}`}
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {!isReadOnlyLink && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={addSlide}
                className="h-8 px-3 bg-[#142033] dark:bg-[#155DFC] hover:bg-slate-800 dark:hover:bg-[#0F4CE0] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Slide
              </button>
              <button
                type="button"
                onClick={duplicateSlide}
                className="w-8 h-8 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 inline-flex items-center justify-center"
                title="Duplicate Slide"
              >
                <CopyPlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={deck.slides.length <= 1}
                onClick={deleteCurrentSlide}
                className="w-8 h-8 border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-400 disabled:opacity-35 rounded-lg text-slate-700 dark:text-slate-200 inline-flex items-center justify-center"
                title="Delete Slide"
              >
                <Trash2 className="w-4 h-4" />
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
            setSyncStatus('local');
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

      {/* Teacher Live Classroom Broadcast Modal */}
      {showLiveModal && (
        <LiveBroadcastModal
          user={user}
          classCode={teacherClassCode}
          classCodeLoading={classCodeLoading}
          isLive={isLive}
          liveSession={liveSession}
          participants={liveParticipants}
          deckTitle={deck.title}
          slideCount={deck.slides.length}
          busy={liveBusy}
          onClose={() => setShowLiveModal(false)}
          onSignIn={handleSignIn}
          onStartLive={handleStartLiveBroadcast}
          onStopLive={handleStopLiveBroadcast}
          onEnterPresentMode={() => {
            setPresentMode(true);
            setSelectedElementId(null);
          }}
        />
      )}

      {/* Student Join Portal Modal */}
      {showStudentJoinModal && (
        <StudentJoinModal
          user={user}
          initialClassCode={initialJoinCode}
          onClose={() => setShowStudentJoinModal(false)}
          onSignInGoogle={handleSignIn}
          onConnected={(conn) => {
            setShowStudentJoinModal(false);
            setStudentConnection(conn);
          }}
        />
      )}

      {/* Toolbar Customizer Modal */}
      {showToolbarCustomizer && (
        <ToolbarCustomizerModal
          config={toolbarConfig}
          onChange={(next) => {
            if (next.location !== toolbarConfig.location) {
              setMiddleToolbarOffset({ x: 0, y: 0 });
            }
            setToolbarConfig(next);
          }}
          onReset={() => {
            setToolbarConfig(DEFAULT_TOOLBAR_CONFIG);
            setMiddleToolbarOffset({ x: 0, y: 0 });
          }}
          onClose={() => setShowToolbarCustomizer(false)}
        />
      )}

      {/* Quiet Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-24 right-4 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg border border-slate-700">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

function ShapeInspectorBar({
  shape,
  isDark = false,
  onChange,
}: {
  shape: ShapeElement;
  isDark?: boolean;
  onChange: (patch: Partial<ShapeElement>, pushUndo?: boolean) => void;
}) {
  const isLine = isLineShapeKind(shape.shapeKind);
  const canFill =
    !isLine &&
    ![
      'axes',
      'quadrant-1',
      'number-line',
      'perpendicular',
      'parallel-lines',
      'angle-acute',
      'parabola',
      'abs-v',
      'sine-wave',
      'cos-wave',
      'brace-left',
    ].includes(shape.shapeKind);
  const lineStyle =
    shape.lineStyle ||
    (shape.shapeKind === 'dotted-line'
      ? 'dotted'
      : shape.dashed || shape.shapeKind === 'dashed-line'
        ? 'dashed'
        : 'solid');
  const startArrow = shape.startArrow ?? shape.shapeKind === 'double-arrow';
  const endArrow = shape.endArrow ?? (shape.shapeKind === 'arrow' || shape.shapeKind === 'double-arrow');
  const lineLength = Math.round(Math.hypot(shape.w, shape.h));
  const lineAngle = Math.round((Math.atan2(-shape.h, shape.w) * 180) / Math.PI);
  const hasPushedOpacityUndoRef = useRef(false);

  const resolvedFill = resolveShapeFill(shape.fillColor, shape.fillOpacity, isDark);
  const hasFillColor = shape.fillColor !== 'transparent' && resolvedFill.color !== 'transparent';
  const fillOpacityPct = hasFillColor ? Math.round(resolvedFill.opacity * 100) : 0;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-3 right-3 z-20 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg px-4 py-2 flex flex-wrap items-center gap-2.5 text-sm max-w-[920px]"
    >
      {/* Outline Color */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-0.5">Stroke:</span>
        {PEN_COLORS.slice(0, 7).map((rawC, idx) => {
          const c = isDark && idx === 0 ? '#F8FAFC' : rawC;
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ strokeColor: c })}
              style={{ backgroundColor: c }}
              className={`w-6 h-6 rounded-full border ${
                shape.strokeColor === c ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900' : 'border-slate-300 dark:border-slate-600'
              }`}
              title={`Stroke color ${c}`}
            />
          );
        })}
        <input
          type="color"
          value={shape.strokeColor}
          onChange={(e) => onChange({ strokeColor: e.target.value })}
          className="w-6 h-6 rounded cursor-pointer border border-slate-300 dark:border-slate-600"
          title="Custom stroke color"
        />
      </div>

      {/* Fill Color & Opacity (for Fillable 2D Shapes) */}
      {canFill && (
        <>
          <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-0.5">Fill:</span>
            {SHAPE_FILLS.map((f) => {
              const isSelected =
                f.value === 'transparent'
                  ? !hasFillColor
                  : hasFillColor && resolvedFill.hex === f.value.toUpperCase();
              return (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => {
                    if (f.value === 'transparent') {
                      onChange({ fillColor: 'transparent' });
                    } else {
                      const nextOpacity =
                        hasFillColor && resolvedFill.opacity > 0 ? resolvedFill.opacity : 1;
                      onChange({ fillColor: f.value, fillOpacity: nextOpacity });
                    }
                  }}
                  style={{
                    backgroundColor: f.value === 'transparent' ? (isDark ? '#1E293B' : '#F8FAFC') : f.value,
                  }}
                  className={`w-6 h-6 rounded border text-xs flex items-center justify-center ${
                    isSelected ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900' : 'border-slate-300 dark:border-slate-600'
                  }`}
                  title={`Fill: ${f.label}`}
                >
                  {f.value === 'transparent' ? '∅' : ''}
                </button>
              );
            })}
            <input
              type="color"
              value={hasFillColor ? resolvedFill.hex : shape.strokeColor}
              onChange={(e) => {
                const nextOpacity =
                  hasFillColor && resolvedFill.opacity > 0 ? resolvedFill.opacity : 1;
                onChange({ fillColor: e.target.value, fillOpacity: nextOpacity });
              }}
              className="w-6 h-6 rounded cursor-pointer border border-slate-300 dark:border-slate-600"
              title="Custom fill color"
            />
            <div
              className="flex items-center gap-1.5 pl-1.5 ml-0.5 border-l border-slate-200 dark:border-slate-700"
              title="Adjust how solid vs see-through the shape fill is"
            >
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Opacity
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={fillOpacityPct}
                onPointerDown={() => {
                  hasPushedOpacityUndoRef.current = false;
                }}
                onTouchStart={() => {
                  hasPushedOpacityUndoRef.current = false;
                }}
                onChange={(e) => {
                  const pct = Math.max(0, Math.min(100, Number(e.target.value)));
                  const pushUndo = !hasPushedOpacityUndoRef.current;
                  hasPushedOpacityUndoRef.current = true;
                  if (!hasFillColor && pct > 0) {
                    onChange({ fillColor: shape.strokeColor, fillOpacity: pct / 100 }, pushUndo);
                  } else {
                    onChange({ fillOpacity: pct / 100 }, pushUndo);
                  }
                }}
                className="w-20 accent-[#155DFC] cursor-pointer"
                aria-label="Shape fill opacity"
              />
              <span className="w-8 text-right text-[11px] font-mono-math tabular-nums text-slate-600 dark:text-slate-300">
                {fillOpacityPct}%
              </span>
            </div>
          </div>
        </>
      )}

      {/* Coordinate Plane & Number Line Scale / Grid Settings */}
      {(shape.shapeKind === 'axes' ||
        shape.shapeKind === 'quadrant-1' ||
        shape.shapeKind === 'number-line') && (() => {
        const currentStep = shape.axesStep ?? 1;
        const showGrid = shape.axesShowGrid ?? true;
        const supportsGrid = shape.shapeKind === 'axes' || shape.shapeKind === 'quadrant-1';
        return (
          <>
            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Scale:
              </span>
              {[1, 2, 5, 10].map((stepOpt) => (
                <button
                  key={stepOpt}
                  type="button"
                  onClick={() => onChange({ axesStep: stepOpt })}
                  className={`px-2 py-1 rounded-lg font-mono-math text-xs transition-colors ${
                    currentStep === stepOpt
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                  title={`Count axis by ${stepOpt}s`}
                >
                  {stepOpt}
                </button>
              ))}
              <input
                type="number"
                min={0.1}
                step="any"
                value={currentStep}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    onChange({ axesStep: val });
                  }
                }}
                className="w-14 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                title="Custom axis scale step (e.g. 0.5, 3, 20, 50, 100)"
                aria-label="Custom axis scale step"
              />
            </div>

            {supportsGrid && (
              <>
                <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
                <button
                  type="button"
                  onClick={() => onChange({ axesShowGrid: !showGrid })}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    showGrid
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                  title="Toggle coordinate grid background"
                >
                  Grid: {showGrid ? 'On' : 'Off'}
                </button>
              </>
            )}
          </>
        );
      })()}

      {/* Parallel Lines + Transversal Settings */}
      {shape.shapeKind === 'parallel-lines' && (() => {
        const showTrans = shape.showTransversal ?? false;
        const transAngle = shape.transversalAngle ?? 65;
        return (
          <>
            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onChange({ showTransversal: !showTrans })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  showTrans
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Toggle intersecting transversal line"
              >
                Transversal: {showTrans ? 'On' : 'Off'}
              </button>
              {showTrans && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Angle:
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={165}
                    step={1}
                    value={transAngle}
                    onChange={(e) => onChange({ transversalAngle: Number(e.target.value) })}
                    className="w-24 accent-[#155DFC] cursor-pointer"
                    aria-label="Transversal intersection angle"
                  />
                  <input
                    type="number"
                    min={15}
                    max={165}
                    value={transAngle}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onChange({ transversalAngle: Math.max(15, Math.min(165, val)) });
                      }
                    }}
                    className="w-14 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100"
                    aria-label="Transversal angle degrees"
                  />
                  <span className="text-xs text-slate-400">°</span>
                </div>
              )}
            </div>
          </>
        );
      })()}

      {/* Angle Creator Measure & Label Settings */}
      {shape.shapeKind === 'angle-acute' && (() => {
        const measure = shape.angleMeasure ?? 45;
        const showLabel = shape.showAngleMeasure ?? true;
        return (
          <>
            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Angle:
              </span>
              {[30, 45, 60, 90, 120].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ angleMeasure: preset, anglePoints: undefined })}
                  className={`px-2 py-1 rounded-lg font-mono-math text-xs transition-colors ${
                    Math.abs(measure - preset) < 0.01
                      ? 'bg-blue-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset}°
                </button>
              ))}
              <input
                type="range"
                min={1}
                max={355}
                step={1}
                value={measure}
                onChange={(e) =>
                  onChange({ angleMeasure: Number(e.target.value), anglePoints: undefined })
                }
                className="w-24 accent-[#155DFC] cursor-pointer"
                aria-label="Angle measure slider"
              />
              <input
                type="number"
                min={1}
                max={355}
                step="any"
                value={measure}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val)) {
                    onChange({
                      angleMeasure: Math.max(1, Math.min(355, val)),
                      anglePoints: undefined,
                    });
                  }
                }}
                className="w-14 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100"
                aria-label="Angle measure degrees"
              />
              <button
                type="button"
                onClick={() => onChange({ showAngleMeasure: !showLabel })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                  showLabel
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Show or hide angle degree measure"
              >
                Measure: {showLabel ? 'Shown' : 'Hidden'}
              </button>
            </div>
          </>
        );
      })()}

      {/* Area Grid Rows & Columns Settings */}
      {shape.shapeKind === 'grid-box' && (() => {
        const rows = Math.max(1, Math.min(12, Math.round(shape.gridRows ?? 3)));
        const cols = Math.max(1, Math.min(12, Math.round(shape.gridCols ?? 3)));
        return (
          <>
            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Rows:
              </span>
              <input
                type="number"
                min={1}
                max={12}
                value={rows}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    onChange({ gridRows: Math.max(1, Math.min(12, val)) });
                  }
                }}
                className="w-14 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100"
                aria-label="Area grid rows"
              />
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Cols:
              </span>
              <input
                type="number"
                min={1}
                max={12}
                value={cols}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    onChange({ gridCols: Math.max(1, Math.min(12, val)) });
                  }
                }}
                className="w-14 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100"
                aria-label="Area grid columns"
              />
            </div>
          </>
        );
      })()}

      {/* Fraction Bar Numerator & Denominator Settings */}
      {shape.shapeKind === 'fraction-bar' && (() => {
        const den = Math.max(1, Math.min(16, Math.round(shape.fractionDen ?? 4)));
        const num = Math.max(0, Math.min(den, Math.round(shape.fractionNum ?? 1)));
        return (
          <>
            <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Fraction:
              </span>
              <input
                type="number"
                min={0}
                max={den}
                value={num}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    onChange({ fractionNum: Math.max(0, Math.min(den, val)) });
                  }
                }}
                className="w-12 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-center text-slate-800 dark:text-slate-100"
                title="Numerator (shaded parts)"
                aria-label="Fraction bar numerator"
              />
              <span className="text-sm font-bold text-slate-400">/</span>
              <input
                type="number"
                min={1}
                max={16}
                value={den}
                onChange={(e) => {
                  const val = Math.round(Number(e.target.value));
                  if (Number.isFinite(val)) {
                    const nextDen = Math.max(1, Math.min(16, val));
                    onChange({
                      fractionDen: nextDen,
                      fractionNum: Math.min(num, nextDen),
                    });
                  }
                }}
                className="w-12 h-7 px-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-center text-slate-800 dark:text-slate-100"
                title="Denominator (total parts)"
                aria-label="Fraction bar denominator"
              />
            </div>
          </>
        );
      })()}

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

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
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
            title={`Stroke thickness ${w}px`}
          >
            {w}px
          </button>
        ))}
      </div>

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

      {/* Solid / Dashed / Dotted */}
      <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5">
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
              lineStyle === styleOpt ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {styleOpt}
          </button>
        ))}
      </div>

      {/* Line-specific Arrowheads + Length/Angle Readout */}
      {isLine ? (
        <>
          <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange({ startArrow: !startArrow })}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium border ${
                startArrow
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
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
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
              title="Toggle arrow on end endpoint"
            >
              End →
            </button>
          </div>
          <span className="text-xs font-mono-math text-slate-500 dark:text-slate-400 ml-0.5">
            {lineLength}px · {lineAngle}°
          </span>
        </>
      ) : (
        <>
          <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChange({ rotation: (((shape.rotation || 0) - 15) % 360 + 360) % 360 })}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono-math"
              title="Rotate -15°"
            >
              -15°
            </button>
            <button
              type="button"
              onClick={() => onChange({ rotation: 0 })}
              className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-mono-math text-slate-700 dark:text-slate-200"
              title="Reset rotation to 0°"
            >
              {Math.round(shape.rotation || 0)}°
            </button>
            <button
              type="button"
              onClick={() => onChange({ rotation: ((shape.rotation || 0) + 15) % 360 })}
              className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-mono-math"
              title="Rotate +15°"
            >
              +15°
            </button>
          </div>
        </>
      )}

      {(shape.vertices || shape.anglePoints || shape.tailTip) && (
        <>
          <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />
          <button
            type="button"
            onClick={() =>
              onChange({ vertices: undefined, anglePoints: undefined, tailTip: undefined })
            }
            className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/70 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold inline-flex items-center gap-1"
            title="Reset custom dragged vertices back to default shape"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Shape</span>
          </button>
        </>
      )}
    </div>
  );
}

function AngleLabelInspectorBar({
  angleLabel,
  isDark = false,
  onChange,
  onDelete,
}: {
  angleLabel: AngleLabelElement;
  isDark?: boolean;
  onChange: (patch: Partial<AngleLabelElement>, pushUndo?: boolean) => void;
  onDelete: () => void;
}) {
  const hasRadiusUndoRef = useRef(false);
  const measuredWhole = Math.round(angleLabel.measureDeg);
  const hasOffset =
    Math.abs(angleLabel.labelOffsetX ?? 0) > 0.5 ||
    Math.abs(angleLabel.labelOffsetY ?? 0) > 0.5;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-3 right-3 z-20 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-lg px-4 py-2 flex flex-wrap items-center gap-2.5 text-sm max-w-[94vw]"
    >
      {/* Mode: Measure vs Variable */}
      <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5">
        <button
          type="button"
          onClick={() => onChange({ displayMode: 'measure' })}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
            angleLabel.displayMode === 'measure'
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
          title="Display measured angle in degrees"
        >
          Measure ({measuredWhole}°)
        </button>
        <button
          type="button"
          onClick={() => onChange({ displayMode: 'variable' })}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
            angleLabel.displayMode === 'variable'
              ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
          title="Display algebraic variable or expression"
        >
          Variable
        </button>
      </div>

      {/* Measure precision or Variable editor */}
      {angleLabel.displayMode === 'measure' ? (
        <div className="flex items-center gap-1">
          {(['int', 'tenth'] as const).map((prec) => (
            <button
              key={prec}
              type="button"
              onClick={() => onChange({ precision: prec })}
              className={`px-2 py-1 rounded-lg font-mono-math text-xs transition-colors ${
                angleLabel.precision === prec
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
              title={prec === 'int' ? 'Round to whole degree' : 'Show tenths (0.1°)'}
            >
              {prec === 'int' ? '1°' : '0.1°'}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          {['x', 'y', 'z', 'θ', 'α', 'β'].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => onChange({ variableText: v })}
              className={`px-2 py-1 rounded-lg font-mono-math text-xs transition-colors ${
                angleLabel.variableText === v
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {v}
            </button>
          ))}
          <input
            type="text"
            value={angleLabel.variableText}
            onChange={(e) => onChange({ variableText: e.target.value })}
            placeholder="e.g. 2x + 10"
            className="w-24 h-7 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            aria-label="Angle variable or expression"
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => onChange({ showDegreeSymbol: !angleLabel.showDegreeSymbol })}
        className={`px-2 py-1 rounded-lg text-xs font-medium border transition-colors ${
          angleLabel.showDegreeSymbol
            ? 'bg-blue-700 text-white border-blue-700'
            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
        }`}
        title="Show or hide degree symbol (°)"
      >
        °
      </button>

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

      {/* Arc Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ showArc: !angleLabel.showArc })}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
            angleLabel.showArc
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
          }`}
          title="Show or hide angle arc drawing"
        >
          Arc: {angleLabel.showArc ? 'On' : 'Off'}
        </button>
        {angleLabel.showArc && (
          <>
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 rounded-xl p-0.5">
              {(
                [
                  { id: 'auto', label: 'Auto 90°' },
                  { id: 'single', label: '1' },
                  { id: 'double', label: '2' },
                  { id: 'triple', label: '3' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onChange({ arcStyle: st.id })}
                  className={`px-2 py-1 rounded-lg text-xs font-medium transition-colors ${
                    angleLabel.arcStyle === st.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                  title={
                    st.id === 'auto'
                      ? 'Right-angle square at 90°, single arc otherwise'
                      : `${st.label} congruent arc(s)`
                  }
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1" title="Arc radius">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                R
              </span>
              <input
                type="range"
                min={12}
                max={64}
                step={2}
                value={angleLabel.arcRadius}
                onPointerDown={() => {
                  hasRadiusUndoRef.current = false;
                }}
                onChange={(e) => {
                  const pushUndo = !hasRadiusUndoRef.current;
                  hasRadiusUndoRef.current = true;
                  onChange({ arcRadius: Number(e.target.value) }, pushUndo);
                }}
                className="w-16 accent-[#155DFC] cursor-pointer"
                aria-label="Angle arc radius"
              />
            </div>
          </>
        )}
      </div>

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

      {/* Text Size */}
      <div className="flex items-center gap-1">
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Size:</span>
        {[12, 15, 19, 24].map((sz) => (
          <button
            key={sz}
            type="button"
            onClick={() => onChange({ fontSize: sz })}
            className={`px-2 py-1 rounded-lg font-mono-math text-xs transition-colors ${
              angleLabel.fontSize === sz
                ? 'bg-blue-700 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {sz}
          </button>
        ))}
        <input
          type="number"
          min={10}
          max={40}
          value={angleLabel.fontSize}
          onChange={(e) => {
            const val = Math.round(Number(e.target.value));
            if (Number.isFinite(val)) {
              onChange({ fontSize: Math.max(10, Math.min(40, val)) });
            }
          }}
          className="w-12 h-7 px-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-mono-math text-center text-slate-800 dark:text-slate-100"
          aria-label="Angle label font size"
        />
      </div>

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

      {/* Color & Halo */}
      <div className="flex items-center gap-1.5">
        {PEN_COLORS.slice(0, 7).map((rawC, idx) => {
          const c = isDark && idx === 0 ? '#F8FAFC' : rawC;
          return (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ color: c })}
              style={{ backgroundColor: c }}
              className={`w-6 h-6 rounded-full border ${
                angleLabel.color === c
                  ? 'ring-2 ring-blue-600 ring-offset-1 dark:ring-offset-slate-900'
                  : 'border-slate-300 dark:border-slate-600'
              }`}
              title={`Label color ${c}`}
            />
          );
        })}
        <input
          type="color"
          value={angleLabel.color}
          onChange={(e) => onChange({ color: e.target.value })}
          className="w-6 h-6 rounded cursor-pointer border border-slate-300 dark:border-slate-600"
          title="Custom angle label color"
        />
        <button
          type="button"
          onClick={() => onChange({ showHalo: !(angleLabel.showHalo ?? true) })}
          className={`px-2 py-1 rounded-lg text-xs font-medium border transition-colors ${
            (angleLabel.showHalo ?? true)
              ? 'bg-blue-700 text-white border-blue-700'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
          }`}
          title="Toggle background pill behind label text"
        >
          Halo
        </button>
      </div>

      {hasOffset && (
        <button
          type="button"
          onClick={() => onChange({ labelOffsetX: 0, labelOffsetY: 0 })}
          className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
          title="Snap label text back to angle bisector"
        >
          Reset Pos
        </button>
      )}

      <div className="h-5 w-[1px] bg-slate-200 dark:bg-slate-700" />

      <button
        type="button"
        onClick={onDelete}
        className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/60 text-xs font-semibold inline-flex items-center gap-1"
        title="Remove this angle measure"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Remove</span>
      </button>
    </div>
  );
}

function ToolButton({
  active,
  onClick,
  label,
  tooltip,
  icon: Icon,
  size = 'medium',
  showLabel = true,
  horizontal = false,
  isDarkSurface = false,
  activeVariant = 'blue',
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  tooltip?: string;
  icon: React.ComponentType<{ className?: string }>;
  size?: ToolbarSize;
  showLabel?: boolean;
  horizontal?: boolean;
  isDarkSurface?: boolean;
  activeVariant?: 'blue' | 'emerald';
  disabled?: boolean;
}) {
  const sizeClass =
    size === 'compact'
      ? showLabel
        ? horizontal
          ? 'min-w-[46px] px-2 h-[36px] gap-0.5'
          : 'w-13 h-[34px] gap-0.5'
        : 'w-9 h-9'
      : size === 'large'
        ? showLabel
          ? horizontal
            ? 'min-w-[68px] px-3 h-[54px] gap-1'
            : 'w-[84px] h-[52px] gap-1'
          : 'w-14 h-14'
        : showLabel
          ? horizontal
            ? 'min-w-[54px] px-2.5 h-[42px] gap-0.5'
            : 'w-16 h-[40px] gap-0.5'
          : 'w-11 h-11';

  const iconClass =
    size === 'compact' ? 'w-4 h-4' : size === 'large' ? 'w-6 h-6' : 'w-5 h-5';
  const labelClass =
    size === 'compact'
      ? 'text-[10px] font-semibold leading-none'
      : size === 'large'
        ? 'text-xs font-semibold leading-none'
        : 'text-[11px] font-semibold leading-none';

  const colorClass = active
    ? activeVariant === 'emerald'
      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/60 shadow-2xs'
      : 'bg-[#155DFC] text-white shadow-sm'
    : isDarkSurface
      ? 'text-slate-300 hover:bg-slate-800 hover:text-white'
      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={tooltip || label}
      aria-label={tooltip || label}
      className={`${sizeClass} rounded-xl flex flex-col items-center justify-center transition-colors disabled:opacity-30 disabled:pointer-events-none shrink-0 ${colorClass}`}
    >
      <Icon className={iconClass} />
      {showLabel && <span className={labelClass}>{label}</span>}
    </button>
  );
}

function ShapeMenuGlyph({ kind }: { kind: ShapeKind }) {
  return (
    <svg
      viewBox="0 0 18 18"
      className="w-4 h-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'line' && <line x1="3" y1="14" x2="15" y2="4" />}
      {kind === 'arrow' && (
        <>
          <line x1="3" y1="14" x2="14" y2="4" />
          <polyline points="9,4 14,4 14,9" />
        </>
      )}
      {kind === 'double-arrow' && (
        <>
          <line x1="3" y1="9" x2="15" y2="9" />
          <polyline points="6,6 3,9 6,12" />
          <polyline points="12,6 15,9 12,12" />
        </>
      )}
      {kind === 'dashed-line' && (
        <line x1="2.5" y1="9" x2="15.5" y2="9" strokeDasharray="3 2.5" />
      )}
      {kind === 'dotted-line' && (
        <line x1="2.5" y1="9" x2="15.5" y2="9" strokeDasharray="1 3" />
      )}
      {kind === 'perpendicular' && (
        <>
          <line x1="2.5" y1="14.5" x2="15.5" y2="14.5" />
          <line x1="9" y1="3" x2="9" y2="14.5" />
          <polyline points="9,11 12.5,11 12.5,14.5" strokeWidth={1.2} />
        </>
      )}
      {kind === 'parallel-lines' && (
        <>
          <line x1="2.5" y1="6" x2="15.5" y2="6" />
          <line x1="2.5" y1="12" x2="15.5" y2="12" />
          <polyline points="8,4.2 10.2,6 8,7.8" strokeWidth={1.2} />
          <polyline points="8,10.2 10.2,12 8,13.8" strokeWidth={1.2} />
        </>
      )}
      {kind === 'angle-acute' && (
        <>
          <polyline points="13.5,4 3.5,14 15,14" />
          <path d="M 9,14 A 5.5 5.5 0 0 0 7.4,10.1" strokeWidth={1.2} />
        </>
      )}
      {kind === 'rect' && <rect x="2.5" y="4" width="13" height="10" rx="1" />}
      {kind === 'rounded-rect' && <rect x="2.5" y="4" width="13" height="10" rx="3.5" />}
      {kind === 'circle' && <circle cx="9" cy="9" r="6" />}
      {kind === 'semicircle' && <path d="M 2.5,13 A 6.5 6.5 0 0 1 15.5,13 Z" />}
      {kind === 'triangle' && <polygon points="9,3 2.5,15 15.5,15" />}
      {kind === 'right-triangle' && (
        <>
          <polygon points="3,3 3,15 15,15" />
          <polyline points="3,12 6,12 6,15" strokeWidth={1.2} />
        </>
      )}
      {kind === 'diamond' && <polygon points="9,2.5 15.5,9 9,15.5 2.5,9" />}
      {kind === 'parallelogram' && <polygon points="5,4 15.5,4 13,14 2.5,14" />}
      {kind === 'trapezoid' && <polygon points="5,4 13,4 15.5,14 2.5,14" />}
      {kind === 'pentagon' && <polygon points="9,2.5 15.2,7 12.8,14.5 5.2,14.5 2.8,7" />}
      {kind === 'hexagon' && <polygon points="9,2.5 14.6,5.8 14.6,12.2 9,15.5 3.4,12.2 3.4,5.8" />}
      {kind === 'octagon' && (
        <polygon points="6.5,2.5 11.5,2.5 15.5,6.5 15.5,11.5 11.5,15.5 6.5,15.5 2.5,11.5 2.5,6.5" />
      )}
      {kind === 'cube' && (
        <>
          <rect x="2.5" y="6" width="9.5" height="9.5" />
          <polyline points="2.5,6 6,2.5 15.5,2.5 15.5,12 12,15.5" />
          <line x1="12" y1="6" x2="15.5" y2="2.5" />
        </>
      )}
      {kind === 'cylinder' && (
        <>
          <ellipse cx="9" cy="4.8" rx="5.5" ry="2.3" />
          <line x1="3.5" y1="4.8" x2="3.5" y2="13.2" />
          <line x1="14.5" y1="4.8" x2="14.5" y2="13.2" />
          <path d="M 3.5,13.2 A 5.5 2.3 0 0 0 14.5,13.2" />
        </>
      )}
      {kind === 'cone' && (
        <>
          <line x1="9" y1="2.5" x2="3.5" y2="13.5" />
          <line x1="9" y1="2.5" x2="14.5" y2="13.5" />
          <path d="M 3.5,13.5 A 5.5 2.2 0 0 0 14.5,13.5" />
        </>
      )}
      {kind === 'sphere' && (
        <>
          <circle cx="9" cy="9" r="6" />
          <path d="M 3,9 A 6 2 0 0 0 15,9" />
          <path d="M 3,9 A 6 2 0 0 1 15,9" strokeDasharray="2 2" opacity={0.6} />
        </>
      )}
      {kind === 'pyramid' && (
        <>
          <polygon points="9,2.5 2.5,13.5 11,15.5 15.5,12" />
          <line x1="9" y1="2.5" x2="11" y2="15.5" />
        </>
      )}
      {kind === 'triangular-prism' && (
        <>
          <polygon points="5.5,5.5 2.5,14.5 9.5,14.5" />
          <polyline points="5.5,5.5 11.5,3 15.5,12 9.5,14.5" />
        </>
      )}
      {kind === 'axes' && (
        <>
          <line x1="2.5" y1="9" x2="15.5" y2="9" />
          <line x1="9" y1="2.5" x2="9" y2="15.5" />
        </>
      )}
      {kind === 'quadrant-1' && (
        <>
          <polyline points="4,2.5 4,14 15.5,14" />
          <line x1="4" y1="10" x2="14" y2="10" strokeWidth={1} opacity={0.45} />
          <line x1="8" y1="4" x2="8" y2="14" strokeWidth={1} opacity={0.45} />
        </>
      )}
      {kind === 'number-line' && (
        <>
          <line x1="2.5" y1="9" x2="15.5" y2="9" />
          <line x1="5.5" y1="7" x2="5.5" y2="11" />
          <line x1="9" y1="6.5" x2="9" y2="11.5" />
          <line x1="12.5" y1="7" x2="12.5" y2="11" />
        </>
      )}
      {kind === 'parabola' && <path d="M 3.5,3.5 Q 9,23 14.5,3.5" />}
      {kind === 'abs-v' && <polyline points="3.5,4 9,14.5 14.5,4" />}
      {kind === 'sine-wave' && <path d="M 2,9 Q 5.5,2 9,9 T 16,9" />}
      {kind === 'cos-wave' && <path d="M 2,4 C 5,4 5.5,14 9,14 C 12.5,14 13,4 16,4" />}
      {kind === 'venn-2' && (
        <>
          <circle cx="6.8" cy="9" r="4.5" />
          <circle cx="11.2" cy="9" r="4.5" />
        </>
      )}
      {kind === 'star' && (
        <polygon points="9,2.2 10.9,6.4 15.5,7 12.1,10.2 13,14.8 9,12.5 5,14.8 5.9,10.2 2.5,7 7.1,6.4" />
      )}
      {kind === 'speech-bubble' && (
        <path d="M 3,4 Q 3,3 4,3 H 14 Q 15,3 15,4 V 11 Q 15,12 14,12 H 7 L 4.5,15 V 12 H 4 Q 3,12 3,11 Z" />
      )}
      {kind === 'brace-left' && (
        <path d="M 12.5,3 Q 9.5,3 9.5,5.5 V 7.5 Q 9.5,9 6,9 Q 9.5,9 9.5,10.5 V 12.5 Q 9.5,15 12.5,15" />
      )}
      {kind === 'cross-plus' && (
        <polygon points="7,2.5 11,2.5 11,7 15.5,7 15.5,11 11,11 11,15.5 7,15.5 7,11 2.5,11 2.5,7 7,7" />
      )}
      {kind === 'grid-box' && (
        <>
          <rect x="3" y="3" width="12" height="12" />
          <line x1="7" y1="3" x2="7" y2="15" strokeWidth={1.1} />
          <line x1="11" y1="3" x2="11" y2="15" strokeWidth={1.1} />
          <line x1="3" y1="7" x2="15" y2="7" strokeWidth={1.1} />
          <line x1="3" y1="11" x2="15" y2="11" strokeWidth={1.1} />
        </>
      )}
      {kind === 'fraction-bar' && (
        <>
          <rect x="2.5" y="6" width="3.25" height="6" fill="currentColor" fillOpacity={0.35} stroke="none" />
          <rect x="2.5" y="6" width="13" height="6" />
          <line x1="5.75" y1="6" x2="5.75" y2="12" strokeWidth={1.1} />
          <line x1="9" y1="6" x2="9" y2="12" strokeWidth={1.1} />
          <line x1="12.25" y1="6" x2="12.25" y2="12" strokeWidth={1.1} />
        </>
      )}
    </svg>
  );
}


