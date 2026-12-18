import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Check,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eraser,
  GripHorizontal,
  Lock,
  MousePointerClick,
  Move,
  PanelLeft,
  PanelRight,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  AngleLabelElement,
  BoardElement,
  CurtainState,
  InputGestureSettings,
  PenType,
  PlottedPoint,
  ShapeElement,
  ShapeKind,
  Slide,
  Stroke,
  StrokePoint,
  ToolMode,
} from '../types/board';
import {
  applyShapeControlHandleDrag,
  computeAngleFromThreePoints,
  computeAngleGeometry,
  computeAxesGeometry,
  computeNumberLineGeometry,
  computeQuadrant1Geometry,
  computeTransversalSegment,
  createId,
  detectClosedLoop,
  doesBoxOverlapPolygon,
  doesStrokeIntersectPolygon,
  getRegularPolygonVertices,
  getShapeControlHandles,
  getShapeVerticesLocal,
  getStarVertices,
  getStrokeBounds,
  getTextFontCss,
  isPointInPolygon,
  pointDistance,
  recognizeGeometricShape,
  resolveShapeFill,
  rotatePointAround,
  splitStrokeByEraser,
  type ShapeControlHandle,
} from '../lib/mathUtils';
import {
  buildAngleLabelSvgArcPath,
  computeAngleLabelBounds,
  computeAngleLabelVisual,
  extractSlideSegments,
  findAngleSectorAtPoint,
  formatAngleLabelText,
  type AngleSectorCandidate,
} from '../lib/angleLabelUtils';
import { drawShapeOnCanvas2D } from '../lib/shapeCanvasRenderer';
import { getBoardToolCursor } from '../lib/toolCursors';
import {
  drawSingleStroke,
  renderStrokesSeamless,
  type RenderableStrokeItem,
} from '../lib/strokeRenderer';
import { MathRenderer, RichMathText } from './MathRenderer';
import { GraphWidget } from './GraphWidget';
import { DataTableWidget } from './DataTableWidget';
import { Model3DViewer } from './Model3DViewer';
import { SortingGameWidget } from './SortingGameWidget';
import { RevealCardWidget } from './RevealCardWidget';

export const PAGE_WIDTH = 1280;
export const DEFAULT_PAGE_HEIGHT = 720;

export function isLineShapeKind(kind: ShapeKind): boolean {
  return (
    kind === 'line' ||
    kind === 'arrow' ||
    kind === 'double-arrow' ||
    kind === 'dashed-line' ||
    kind === 'dotted-line'
  );
}

export interface AngleLabelDefaults {
  displayMode: 'measure' | 'variable';
  variableText: string;
  showDegreeSymbol: boolean;
  precision: 'int' | 'tenth';
  showArc: boolean;
  arcRadius: number;
  arcStyle: 'auto' | 'single' | 'double' | 'triple';
  color: string;
  fontSize: number;
  showHalo: boolean;
}

const DEFAULT_ANGLE_LABEL_SETTINGS: AngleLabelDefaults = {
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
};

interface WhiteboardCanvasProps {
  slide: Slide;
  toolMode: ToolMode;
  penType: PenType;
  penColor: string;
  penSize: number;
  eraserSize: number;
  shapeKind: ShapeKind;
  axesDefaultStep?: number;
  axesDefaultShowGrid?: boolean;
  defaultShowTransversal?: boolean;
  defaultTransversalAngle?: number;
  defaultAngleMeasure?: number;
  defaultShowAngleMeasure?: boolean;
  defaultGridRows?: number;
  defaultGridCols?: number;
  defaultFractionNum?: number;
  defaultFractionDen?: number;
  angleLabelDefaults?: AngleLabelDefaults;
  gestureSettings: InputGestureSettings;
  readOnly?: boolean;
  onChangeSlide: (updater: (prev: Slide) => Slide, pushUndo?: boolean) => void;
  onPlotPointsFromTable: (points: PlottedPoint[], title: string) => void;
  selectedElementId: string | null;
  onSelectElement: (id: string | null) => void;
  viewport: { x: number; y: number; scale: number };
  onViewportChange: (vp: { x: number; y: number; scale: number }) => void;
  onStartCanvasInteraction?: () => void;
  selectedStrokeIds?: string[];
  onSelectStrokes?: (ids: string[]) => void;
  darkMode?: boolean;
  onWebframeDragMove?: (clientX: number | null) => void;
  onWebframeDropToMargin?: (elId: string, url: string, title: string, clientX: number) => boolean;
  onDockWebframeToSide?: (elId: string, url: string, title: string, side: 'left' | 'right') => void;
}

interface ActiveStroke {
  points: StrokePoint[];
  penType: PenType | 'laser';
  color: string;
  width: number;
  opacity: number;
  isPalmErase: boolean;
  isCircleLoop: boolean;
  startedAt: number;
}

interface CircleEraseCandidate {
  polygon: { x: number; y: number }[];
  centroid: { x: number; y: number };
  strokeIds: string[];
  elementIds: string[];
}

interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

interface ElementMoveDrag {
  id: string;
  mode: 'move';
  startWorldX: number;
  startWorldY: number;
  origX: number;
  origY: number;
  origRot: number;
  minDx: number;
  maxDx: number;
  minDy: number;
  maxDy: number;
  currentDx: number;
  currentDy: number;
  moved: boolean;
  velSamples: VelocitySample[];
  pointerId?: number;
  captured?: boolean;
  startClientX?: number;
  startClientY?: number;
  attachedAngleIds?: string[];
}

interface ElementHandleDrag {
  id: string;
  mode:
    | 'resize'
    | 'resize-w'
    | 'resize-h'
    | 'text-scale-corner'
    | 'rotate'
    | 'line-start'
    | 'line-end'
    | 'shape-vertex'
    | 'angle-label-offset';
  startWorldX: number;
  startWorldY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  origRot: number;
  origFontSize?: number;
  shapeHandle?: ShapeControlHandle;
  origShapeSnapshot?: ShapeElement;
  origOffsetX?: number;
  origOffsetY?: number;
}

interface StrokesDragState {
  ids: Set<string>;
  startWorldX: number;
  startWorldY: number;
  minDx: number;
  maxDx: number;
  minDy: number;
  maxDy: number;
  currentDx: number;
  currentDy: number;
  moved: boolean;
  velSamples: VelocitySample[];
}

type ActiveThrow =
  | {
      kind: 'element';
      slideId: string;
      id: string;
      origX: number;
      origY: number;
      origRot: number;
      dx: number;
      dy: number;
      minDx: number;
      maxDx: number;
      minDy: number;
      maxDy: number;
      vx: number;
      vy: number;
      lastTime: number;
      attachedAngleIds?: string[];
    }
  | {
      kind: 'strokes';
      slideId: string;
      ids: Set<string>;
      dx: number;
      dy: number;
      minDx: number;
      maxDx: number;
      minDy: number;
      maxDy: number;
      vx: number;
      vy: number;
      lastTime: number;
    };

const THROW_MIN_SPEED = 190;
const THROW_MAX_SPEED = 2800;
const THROW_FRICTION = 3.8;
const THROW_STOP_SPEED = 16;
const THROW_RESTITUTION = 0.28;

function pushVelocitySample(samples: VelocitySample[], x: number, y: number, t: number) {
  samples.push({ x, y, t });
  while (samples.length > 10 || (samples.length > 2 && t - samples[0].t > 140)) {
    samples.shift();
  }
}

function computeThrowVelocity(samples: VelocitySample[], now: number): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples[samples.length - 1];
  if (now - last.t > 65) return { vx: 0, vy: 0 };

  let ref = samples[samples.length - 2];
  for (let i = 0; i < samples.length - 1; i++) {
    if (now - samples[i].t <= 110) {
      ref = samples[i];
      break;
    }
  }

  const dt = (last.t - ref.t) / 1000;
  if (dt < 0.008) return { vx: 0, vy: 0 };

  let vx = (last.x - ref.x) / dt;
  let vy = (last.y - ref.y) / dt;
  const speed = Math.hypot(vx, vy);
  if (speed < THROW_MIN_SPEED) return { vx: 0, vy: 0 };
  if (speed > THROW_MAX_SPEED) {
    const scale = THROW_MAX_SPEED / speed;
    vx *= scale;
    vy *= scale;
  }
  return { vx, vy };
}

function clampDelta(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getElementBoundsDeltaLimits(el: BoardElement, pageHeight: number) {
  const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);
  if (isLine) {
    const boxLeft = Math.min(el.x, el.x + el.w);
    const boxRight = Math.max(el.x, el.x + el.w);
    const boxTop = Math.min(el.y, el.y + el.h);
    const boxBottom = Math.max(el.y, el.y + el.h);
    const minDx = Math.min(0, -boxLeft);
    const maxDx = Math.max(minDx, PAGE_WIDTH - boxRight);
    const minDy = Math.min(0, -boxTop);
    const maxDy = Math.max(minDy, pageHeight - boxBottom);
    return { minDx, maxDx, minDy, maxDy };
  }
  const w = Math.max(24, Math.abs(el.w));
  const h = Math.max(24, Math.abs(el.h));
  const minDx = Math.min(0, -el.x);
  const maxDx = Math.max(minDx, PAGE_WIDTH - w - el.x);
  const minDy = Math.min(0, -el.y);
  const maxDy = Math.max(minDy, pageHeight - h - el.y);
  return { minDx, maxDx, minDy, maxDy };
}

function distanceToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

function isHexColorDark(color: string): boolean {
  const clean = color.replace('#', '').trim();
  let r = 255;
  let g = 255;
  let b = 255;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else {
    return false;
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

function adaptColorForBoard(color: string, isDarkBoard: boolean): string {
  const up = color.trim().toUpperCase();
  if (isDarkBoard) {
    if (up === '#0F172A' || up === '#000000' || up === '#000' || up === '#111827' || up === '#1E293B') {
      return '#F1F5F9';
    }
    if (up === '#1D4ED8') {
      return '#60A5FA';
    }
  } else {
    if (up === '#FFFFFF' || up === '#FFF' || up === '#F8FAFC' || up === '#F1F5F9') {
      return '#0F172A';
    }
  }
  return color;
}

interface CopiedElementEntry {
  element: BoardElement;
  sourceSlideId: string;
  pasteCount: number;
}

let sharedCopiedElement: CopiedElementEntry | null = null;

function getElementKindLabel(el: BoardElement): string {
  switch (el.kind) {
    case 'text':
      return 'Text';
    case 'shape':
      return 'Shape';
    case 'image':
      return 'Image';
    case 'equation':
      return 'Equation';
    case 'graph':
      return 'Graph';
    case 'table':
      return 'Table';
    case 'model3d':
      return '3D Model';
    case 'sorting':
      return 'Activity';
    case 'reveal':
      return 'Reveal Card';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Audio';
    case 'webframe':
      return 'Web Frame';
    case 'angle-label':
      return 'Angle Label';
  }
}

function cloneBoardElement(
  source: BoardElement,
  options: {
    offsetSteps?: number;
    targetCenter?: { x: number; y: number };
    pageHeight: number;
  },
): BoardElement {
  const cloned = JSON.parse(JSON.stringify(source)) as BoardElement;
  cloned.id = createId(cloned.kind.slice(0, 3));
  cloned.locked = false;

  if (cloned.kind === 'sorting') {
    cloned.items = cloned.items.map((item) => ({ ...item, id: createId('itm') }));
  } else if (cloned.kind === 'graph') {
    cloned.functions = cloned.functions.map((fn) => ({ ...fn, id: createId('fn') }));
  }

  const isLine = cloned.kind === 'shape' && isLineShapeKind(cloned.shapeKind);
  const { offsetSteps = 1, targetCenter, pageHeight } = options;

  if (isLine) {
    const boxW = Math.abs(cloned.w);
    const boxH = Math.abs(cloned.h);
    const minOffX = cloned.w < 0 ? boxW : 0;
    const maxOffX = PAGE_WIDTH - (cloned.w > 0 ? boxW : 0);
    const minOffY = cloned.h < 0 ? boxH : 0;
    const maxOffY = pageHeight - (cloned.h > 0 ? boxH : 0);

    if (targetCenter) {
      const targetX = targetCenter.x - cloned.w / 2;
      const targetY = targetCenter.y - cloned.h / 2;
      cloned.x = Math.round(Math.max(minOffX, Math.min(maxOffX, targetX)));
      cloned.y = Math.round(Math.max(minOffY, Math.min(maxOffY, targetY)));
    } else {
      const step = 28 * offsetSteps;
      cloned.x = Math.round(Math.max(minOffX, Math.min(maxOffX, cloned.x + step)));
      cloned.y = Math.round(Math.max(minOffY, Math.min(maxOffY, cloned.y + step)));
    }
    return cloned;
  }

  const w = Math.max(24, Math.abs(cloned.w));
  const h = Math.max(24, Math.abs(cloned.h));
  const maxX = Math.max(0, PAGE_WIDTH - w);
  const maxY = Math.max(0, pageHeight - h);

  if (targetCenter) {
    cloned.x = Math.round(Math.max(0, Math.min(maxX, targetCenter.x - w / 2)));
    cloned.y = Math.round(Math.max(0, Math.min(maxY, targetCenter.y - h / 2)));
  } else {
    const step = 28 * offsetSteps;
    cloned.x = Math.round(Math.max(0, Math.min(maxX, cloned.x + step)));
    cloned.y = Math.round(Math.max(0, Math.min(maxY, cloned.y + step)));
  }
  if (cloned.kind === 'angle-label') {
    const dx = cloned.x - source.x;
    const dy = cloned.y - source.y;
    cloned.vx = Math.round((cloned.vx + dx) * 10) / 10;
    cloned.vy = Math.round((cloned.vy + dy) * 10) / 10;
    cloned.binding = undefined;
  }
  return cloned;
}

function isPointOnElement(
  el: BoardElement,
  worldPt: { x: number; y: number },
  scale: number,
): boolean {
  if (el.kind === 'shape' && isLineShapeKind(el.shapeKind)) {
    const hitRadius = Math.max(14, (el.strokeWidth || 2) / 2 + 10) / Math.max(0.5, scale);
    return (
      distanceToSegmentSq(worldPt.x, worldPt.y, el.x, el.y, el.x + el.w, el.y + el.h) <=
      hitRadius * hitRadius
    );
  }
  if (el.kind === 'angle-label') {
    const visual = computeAngleLabelVisual(el);
    const labelHitR = Math.max(24, el.fontSize * 1.25) / Math.max(0.5, scale);
    if (Math.hypot(worldPt.x - visual.labelX, worldPt.y - visual.labelY) <= labelHitR) {
      return true;
    }
    const distV = Math.hypot(worldPt.x - el.vx, worldPt.y - el.vy);
    const maxR = Math.max(22, el.arcRadius + 16 / Math.max(0.5, scale));
    if (distV <= maxR) {
      if (distV <= 14) return true;
      const twoPi = Math.PI * 2;
      const clickAng = Math.atan2(worldPt.y - el.vy, worldPt.x - el.vx);
      const rel = (((clickAng - el.startAngleRad) % twoPi) + twoPi) % twoPi;
      return rel <= el.sweepRad + 0.15;
    }
    return false;
  }
  const w = Math.abs(el.w);
  const h = Math.abs(el.h);
  const cx = el.x + w / 2;
  const cy = el.y + h / 2;
  const dx = worldPt.x - cx;
  const dy = worldPt.y - cy;
  const rad = -((el.rotation || 0) * Math.PI) / 180;
  const lx = rad ? dx * Math.cos(rad) - dy * Math.sin(rad) : dx;
  const ly = rad ? dx * Math.sin(rad) + dy * Math.cos(rad) : dy;
  return Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2;
}

export function WhiteboardCanvas({
  slide,
  toolMode,
  penType,
  penColor,
  penSize,
  eraserSize,
  shapeKind,
  axesDefaultStep = 1,
  axesDefaultShowGrid = true,
  defaultShowTransversal = false,
  defaultTransversalAngle = 65,
  defaultAngleMeasure = 45,
  defaultShowAngleMeasure = true,
  defaultGridRows = 3,
  defaultGridCols = 3,
  defaultFractionNum = 1,
  defaultFractionDen = 4,
  angleLabelDefaults = DEFAULT_ANGLE_LABEL_SETTINGS,
  gestureSettings,
  readOnly = false,
  onChangeSlide,
  onPlotPointsFromTable,
  selectedElementId,
  onSelectElement,
  viewport,
  onViewportChange,
  onStartCanvasInteraction,
  selectedStrokeIds = [],
  onSelectStrokes,
  darkMode = false,
  onWebframeDragMove,
  onWebframeDropToMargin,
  onDockWebframeToSide,
}: WhiteboardCanvasProps) {
  const pageHeight = slide.canvasHeight || DEFAULT_PAGE_HEIGHT;
  const usesThemeDefault =
    !slide.backgroundColor || slide.backgroundColor.trim().toUpperCase() === '#FFFFFF';
  const effectiveBgColor = usesThemeDefault
    ? darkMode && slide.backgroundType !== 'pdf' && slide.backgroundType !== 'image'
      ? '#182234'
      : '#FFFFFF'
    : slide.backgroundColor;
  const isDarkBoard = Boolean(
    slide.backgroundType !== 'pdf' &&
      slide.backgroundType !== 'image' &&
      isHexColorDark(effectiveBgColor),
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const hlScratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editingTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const elementDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const elementOverlayDomRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const strokeToolbarRef = useRef<HTMLDivElement | null>(null);
  const lastBgKeyRef = useRef<string>('');
  const latestSlideRef = useRef(slide);
  latestSlideRef.current = slide;
  const onChangeSlideRef = useRef(onChangeSlide);
  onChangeSlideRef.current = onChangeSlide;
  const onWebframeDragMoveRef = useRef(onWebframeDragMove);
  onWebframeDragMoveRef.current = onWebframeDragMove;
  const onWebframeDropToMarginRef = useRef(onWebframeDropToMargin);
  onWebframeDropToMarginRef.current = onWebframeDropToMargin;

  const activeStrokesRef = useRef<Map<number, ActiveStroke>>(new Map());
  const eraserPathRef = useRef<Map<number, StrokePoint[]>>(new Map());
  const hasPushedEraseUndoRef = useRef(false);
  const hasPushedDragUndoRef = useRef(false);
  const hoverWorldPtRef = useRef<{ x: number; y: number } | null>(null);
  const hoverAngleSectorRef = useRef<{
    candidate: AngleSectorCandidate | null;
    existingId: string | null;
  } | null>(null);
  const slideSegments = useMemo(
    () => (toolMode === 'angle-label' ? extractSlideSegments(slide) : []),
    [toolMode, slide],
  );

  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; cx: number; cy: number; vp: typeof viewport } | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origVp: typeof viewport } | null>(null);
  const shapeDraftRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const marqueeDraftRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const laserStrokesRef = useRef<Stroke[]>([]);
  const [circleCandidate, setCircleCandidate] = useState<CircleEraseCandidate | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [interactiveWebframeId, setInteractiveWebframeId] = useState<string | null>(null);
  const [draggingWebframeId, setDraggingWebframeId] = useState<string | null>(null);
  const hasPushedTextUndoRef = useRef<string | null>(null);
  const cleanedEmptyTextIdsRef = useRef<Set<string>>(new Set());
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const hasAutoFitRef = useRef(false);
  const [copiedEntry, setCopiedEntry] = useState<CopiedElementEntry | null>(() => sharedCopiedElement);
  const [justCopiedFeedback, setJustCopiedFeedback] = useState(false);
  const copiedFeedbackTimerRef = useRef<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    screenX: number;
    screenY: number;
    worldX: number;
    worldY: number;
    targetElId: string | null;
  } | null>(null);

  const dragElRef = useRef<ElementMoveDrag | ElementHandleDrag | null>(null);
  const lastElementTapRef = useRef<{
    id: string;
    time: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const dragStrokesRef = useRef<StrokesDragState | null>(null);
  const committingStrokesOffsetRef = useRef<{ ids: Set<string>; dx: number; dy: number } | null>(null);
  const throwAnimRef = useRef<ActiveThrow | null>(null);
  const throwRafRef = useRef<number | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const inkRedrawRafRef = useRef<number | null>(null);
  const handleRafRef = useRef<number | null>(null);
  const pendingHandleUpdateRef = useRef<{
    apply: (prev: Slide) => Slide;
    pushUndo: boolean;
  } | null>(null);

  const curtainDragRef = useRef<{
    edge: CurtainState['edge'];
    startPos: number;
    origCoverage: number;
  } | null>(null);

  // Focus textarea reliably whenever editingTextId activates
  useEffect(() => {
    hasPushedTextUndoRef.current = null;
    if (!editingTextId) return;
    const raf = requestAnimationFrame(() => {
      const ta = editingTextareaRef.current;
      if (ta) {
        ta.focus();
        const len = ta.value.length;
        ta.setSelectionRange(len, len);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [editingTextId]);

  // Clamp viewport so the board page always has a firm top edge (y=0) and never drifts infinitely
  const clampViewport = useCallback(
    (next: { x: number; y: number; scale: number }) => {
      const container = containerRef.current;
      if (!container) return next;
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const scale = Math.max(0.22, Math.min(3.0, next.scale));
      const scaledW = PAGE_WIDTH * scale;
      const scaledH = pageHeight * scale;

      const topPad = 24;
      const bottomPad = 110;

      let y = next.y;
      if (scaledH + topPad + bottomPad <= ch) {
        const minY = -Math.round(scaledH * 0.35);
        const maxY = Math.max(topPad, ch - scaledH - topPad);
        y = Math.max(minY, Math.min(maxY, y));
      } else {
        const minY = ch - scaledH - bottomPad;
        const maxY = topPad;
        y = Math.max(minY, Math.min(maxY, y));
      }

      let x = next.x;
      if (scaledW + 48 <= cw) {
        const minX = -Math.round(scaledW * 0.45);
        const maxX = Math.max(24, cw - scaledW - 24);
        x = Math.max(minX, Math.min(maxX, x));
      } else {
        const minX = cw - scaledW - 32;
        const maxX = 32;
        x = Math.max(minX, Math.min(maxX, x));
      }

      return { x, y, scale };
    },
    [pageHeight],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || hasAutoFitRef.current) return;
    hasAutoFitRef.current = true;
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    if (cw > 0 && ch > 0) {
      const fitScale = Math.min((cw - 48) / PAGE_WIDTH, (ch - 56) / DEFAULT_PAGE_HEIGHT, 1);
      const scale = Math.max(0.45, Number(fitScale.toFixed(3)));
      onViewportChange(
        clampViewport({
          scale,
          x: (cw - PAGE_WIDTH * scale) / 2,
          y: Math.max(16, (ch - DEFAULT_PAGE_HEIGHT * scale) / 2),
        }),
      );
    }
  }, [clampViewport, onViewportChange]);

  useEffect(() => {
    const clamped = clampViewport(viewport);
    if (clamped.x !== viewport.x || clamped.y !== viewport.y || clamped.scale !== viewport.scale) {
      onViewportChange(clamped);
    }
  }, [pageHeight]);

  const copyElementById = useCallback((id: string) => {
    const found = latestSlideRef.current.elements.find((el) => el.id === id);
    if (!found) return;
    const entry: CopiedElementEntry = {
      element: JSON.parse(JSON.stringify(found)) as BoardElement,
      sourceSlideId: latestSlideRef.current.id,
      pasteCount: 0,
    };
    sharedCopiedElement = entry;
    setCopiedEntry(entry);
    setJustCopiedFeedback(true);
    if (copiedFeedbackTimerRef.current !== null) {
      window.clearTimeout(copiedFeedbackTimerRef.current);
    }
    copiedFeedbackTimerRef.current = window.setTimeout(() => {
      copiedFeedbackTimerRef.current = null;
      setJustCopiedFeedback(false);
    }, 1500);
  }, []);

  const pasteCopiedElement = useCallback(
    (atWorldPt?: { x: number; y: number }) => {
      if (readOnly) return;
      const entry = sharedCopiedElement ?? copiedEntry;
      if (!entry) return;
      const nextCount = entry.pasteCount + 1;
      const updatedEntry: CopiedElementEntry = { ...entry, pasteCount: nextCount };
      sharedCopiedElement = updatedEntry;
      setCopiedEntry(updatedEntry);

      const isSameSlide = entry.sourceSlideId === latestSlideRef.current.id;
      const offsetSteps = atWorldPt ? 0 : isSameSlide ? nextCount : nextCount - 1;
      const pasted = cloneBoardElement(entry.element, {
        offsetSteps,
        targetCenter: atWorldPt,
        pageHeight,
      });

      onChangeSlide(
        (prev) => ({
          ...prev,
          elements: [...prev.elements, pasted],
        }),
        true,
      );
      onSelectStrokes?.([]);
      onSelectElement(pasted.id);
    },
    [copiedEntry, onChangeSlide, onSelectElement, onSelectStrokes, pageHeight, readOnly],
  );

  const duplicateElementById = useCallback(
    (id: string) => {
      if (readOnly) return;
      const found = latestSlideRef.current.elements.find((el) => el.id === id);
      if (!found) return;
      const cloned = cloneBoardElement(found, {
        offsetSteps: 1,
        pageHeight,
      });
      onChangeSlide(
        (prev) => ({
          ...prev,
          elements: [...prev.elements, cloned],
        }),
        true,
      );
      onSelectStrokes?.([]);
      onSelectElement(cloned.id);
    },
    [onChangeSlide, onSelectElement, onSelectStrokes, pageHeight, readOnly],
  );

  const clearCopiedElement = useCallback(() => {
    sharedCopiedElement = null;
    setCopiedEntry(null);
    setJustCopiedFeedback(false);
  }, []);

  useEffect(() => {
    return () => {
      if (copiedFeedbackTimerRef.current !== null) {
        window.clearTimeout(copiedFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditableTarget =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (e.code === 'Space' && !isEditableTarget) {
        setSpacePressed(true);
      }

      if (e.key === 'Escape') {
        setContextMenu(null);
        if (!editingTextId && selectedElementId) {
          onSelectElement(null);
        }
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedElementId &&
        !editingTextId &&
        !isEditableTarget &&
        !readOnly
      ) {
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: prev.elements.filter((el) => el.id !== selectedElementId || el.locked),
          }),
          true,
        );
        onSelectElement(null);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && !isEditableTarget && !editingTextId && !readOnly) {
        const key = e.key.toLowerCase();
        if (key === 'c' && selectedElementId) {
          e.preventDefault();
          copyElementById(selectedElementId);
        } else if (key === 'x' && selectedElementId) {
          const found = latestSlideRef.current.elements.find((el) => el.id === selectedElementId);
          if (found) {
            e.preventDefault();
            copyElementById(selectedElementId);
            if (!found.locked) {
              onChangeSlide(
                (prev) => ({
                  ...prev,
                  elements: prev.elements.filter((el) => el.id !== selectedElementId),
                }),
                true,
              );
              onSelectElement(null);
            }
          }
        } else if (key === 'v' && (sharedCopiedElement || copiedEntry)) {
          e.preventDefault();
          pasteCopiedElement();
        } else if (key === 'd' && selectedElementId) {
          e.preventDefault();
          duplicateElementById(selectedElementId);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    copiedEntry,
    copyElementById,
    duplicateElementById,
    editingTextId,
    onChangeSlide,
    onSelectElement,
    pasteCopiedElement,
    readOnly,
    selectedElementId,
  ]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number, clampToPage = false) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const rawX = rect ? (clientX - rect.left - viewport.x) / viewport.scale : clientX;
      const rawY = rect ? (clientY - rect.top - viewport.y) / viewport.scale : clientY;
      if (!clampToPage) return { x: rawX, y: rawY };
      return {
        x: Math.max(0, Math.min(PAGE_WIDTH, rawX)),
        y: Math.max(0, Math.min(pageHeight, rawY)),
      };
    },
    [viewport, pageHeight],
  );

  // Layer 1 (Background Grid Sheet) & Layer 4 (Top Ink Overlay above elements)
  const redrawCanvas = useCallback(() => {
    const bgCanvas = bgCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    const container = containerRef.current;
    if (!bgCanvas || !inkCanvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = container.clientWidth;
    const h = container.clientHeight;
    const targetW = Math.floor(w * dpr);
    const targetH = Math.floor(h * dpr);

    if (bgCanvas.width !== targetW || bgCanvas.height !== targetH) {
      bgCanvas.width = targetW;
      bgCanvas.height = targetH;
      lastBgKeyRef.current = '';
    }
    if (inkCanvas.width !== targetW || inkCanvas.height !== targetH) {
      inkCanvas.width = targetW;
      inkCanvas.height = targetH;
    }

    // 1. Background Desk + Sheet + Math Grid (cached when viewport/background hasn't changed)
    const bgKey = `${targetW}|${targetH}|${viewport.x}|${viewport.y}|${viewport.scale}|${effectiveBgColor}|${slide.backgroundType}|${pageHeight}|${darkMode ? 1 : 0}`;
    if (lastBgKeyRef.current !== bgKey) {
      lastBgKeyRef.current = bgKey;
      const bgCtx = bgCanvas.getContext('2d');
      if (bgCtx) {
        bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bgCtx.clearRect(0, 0, w, h);
        bgCtx.fillStyle = darkMode ? '#0B1120' : '#E2E8F0';
        bgCtx.fillRect(0, 0, w, h);

        bgCtx.save();
        bgCtx.translate(viewport.x, viewport.y);
        bgCtx.scale(viewport.scale, viewport.scale);

        bgCtx.save();
        bgCtx.shadowColor = darkMode ? 'rgba(0, 0, 0, 0.45)' : 'rgba(15, 23, 42, 0.12)';
        bgCtx.shadowBlur = 18;
        bgCtx.shadowOffsetY = 4;
        bgCtx.fillStyle = effectiveBgColor;
        bgCtx.fillRect(0, 0, PAGE_WIDTH, pageHeight);
        bgCtx.restore();

        bgCtx.save();
        bgCtx.beginPath();
        bgCtx.rect(0, 0, PAGE_WIDTH, pageHeight);
        bgCtx.clip();
        drawPageGrid(bgCtx, slide.backgroundType, PAGE_WIDTH, pageHeight, viewport.scale, isDarkBoard);
        bgCtx.restore();

        bgCtx.restore();
      }
    }

    // 2. Top Ink Layer (always visible over PDFs, images, shapes, graphs, and embedded sites!)
    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      inkCtx.clearRect(0, 0, w, h);

      inkCtx.save();
      inkCtx.translate(viewport.x, viewport.y);
      inkCtx.scale(viewport.scale, viewport.scale);

      inkCtx.save();
      inkCtx.beginPath();
      inkCtx.rect(0, 0, PAGE_WIDTH, pageHeight);
      inkCtx.clip();

      const activeInkOffset = dragStrokesRef.current
        ? {
            ids: dragStrokesRef.current.ids,
            dx: dragStrokesRef.current.currentDx,
            dy: dragStrokesRef.current.currentDy,
          }
        : throwAnimRef.current?.kind === 'strokes'
          ? {
              ids: throwAnimRef.current.ids,
              dx: throwAnimRef.current.dx,
              dy: throwAnimRef.current.dy,
            }
          : committingStrokesOffsetRef.current;

      const renderItems: RenderableStrokeItem[] = [];
      for (const s of slide.strokes) {
        const displayStroke =
          s.penType === 'laser'
            ? s
            : { ...s, color: adaptColorForBoard(s.color, isDarkBoard) };
        const hasOffset =
          activeInkOffset &&
          activeInkOffset.ids.has(s.id) &&
          (activeInkOffset.dx !== 0 || activeInkOffset.dy !== 0);
        renderItems.push({
          stroke: displayStroke,
          dx: hasOffset ? activeInkOffset.dx : 0,
          dy: hasOffset ? activeInkOffset.dy : 0,
        });
      }

      activeStrokesRef.current.forEach((active) => {
        if (active.isPalmErase || active.isCircleLoop) return;
        renderItems.push({
          stroke: {
            id: 'active',
            penType: active.penType,
            color:
              active.penType === 'laser'
                ? active.color
                : adaptColorForBoard(active.color, isDarkBoard),
            width: active.width,
            opacity: active.opacity,
            points: active.points,
            createdAt: active.startedAt,
          },
        });
      });

      if (!hlScratchCanvasRef.current && typeof document !== 'undefined') {
        hlScratchCanvasRef.current = document.createElement('canvas');
      }
      renderStrokesSeamless(inkCtx, renderItems, hlScratchCanvasRef.current);

      activeStrokesRef.current.forEach((active) => {
        if (active.isPalmErase) {
          if (active.points.length >= 4) {
            inkCtx.save();
            inkCtx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
            inkCtx.lineWidth = 2 / viewport.scale;
            inkCtx.setLineDash([6 / viewport.scale, 5 / viewport.scale]);
            inkCtx.beginPath();
            active.points.forEach((p, idx) => {
              if (idx === 0) inkCtx.moveTo(p.x, p.y);
              else inkCtx.lineTo(p.x, p.y);
            });
            inkCtx.stroke();
            inkCtx.restore();
          }
          const last = active.points[active.points.length - 1];
          if (last) {
            inkCtx.save();
            inkCtx.strokeStyle = '#475569';
            inkCtx.fillStyle = 'rgba(255, 255, 255, 0.35)';
            inkCtx.lineWidth = 1.5 / viewport.scale;
            inkCtx.beginPath();
            inkCtx.arc(last.x, last.y, active.width, 0, Math.PI * 2);
            inkCtx.fill();
            inkCtx.stroke();
            inkCtx.restore();
          }
          return;
        }
        if (active.isCircleLoop) {
          inkCtx.save();
          inkCtx.strokeStyle = '#DC2626';
          inkCtx.lineWidth = 2.5 / viewport.scale;
          inkCtx.setLineDash([7 / viewport.scale, 5 / viewport.scale]);
          inkCtx.beginPath();
          active.points.forEach((p, idx) => {
            if (idx === 0) inkCtx.moveTo(p.x, p.y);
            else inkCtx.lineTo(p.x, p.y);
          });
          inkCtx.stroke();
          inkCtx.restore();
        }
      });

      const now = Date.now();
      laserStrokesRef.current = laserStrokesRef.current.filter((ls) => now - ls.createdAt < 1800);
      for (const ls of laserStrokesRef.current) {
        const age = (now - ls.createdAt) / 1800;
        drawSingleStroke(inkCtx, { ...ls, opacity: Math.max(0, 1 - age) });
      }

      if (shapeDraftRef.current) {
        const d = shapeDraftRef.current;
        drawShapePreview(
          inkCtx,
          shapeKind,
          d.x1,
          d.y1,
          d.x2 - d.x1,
          d.y2 - d.y1,
          adaptColorForBoard(penColor, isDarkBoard),
          penSize,
          isDarkBoard,
          axesDefaultStep,
          axesDefaultShowGrid,
          {
            showTransversal: defaultShowTransversal,
            transversalAngle: defaultTransversalAngle,
            angleMeasure: defaultAngleMeasure,
            showAngleMeasure: defaultShowAngleMeasure,
            gridRows: defaultGridRows,
            gridCols: defaultGridCols,
            fractionNum: defaultFractionNum,
            fractionDen: defaultFractionDen,
          },
        );
      }

      if (circleCandidate) {
        inkCtx.save();
        inkCtx.strokeStyle = '#DC2626';
        inkCtx.fillStyle = 'rgba(220, 38, 38, 0.08)';
        inkCtx.lineWidth = 2.5 / viewport.scale;
        inkCtx.setLineDash([8 / viewport.scale, 6 / viewport.scale]);
        inkCtx.beginPath();
        circleCandidate.polygon.forEach((p, idx) => {
          if (idx === 0) inkCtx.moveTo(p.x, p.y);
          else inkCtx.lineTo(p.x, p.y);
        });
        inkCtx.closePath();
        inkCtx.fill();
        inkCtx.stroke();
        inkCtx.restore();
      }

      if (marqueeDraftRef.current) {
        const m = marqueeDraftRef.current;
        const mx = Math.min(m.x1, m.x2);
        const my = Math.min(m.y1, m.y2);
        const mw = Math.abs(m.x2 - m.x1);
        const mh = Math.abs(m.y2 - m.y1);
        inkCtx.save();
        inkCtx.strokeStyle = '#1D4ED8';
        inkCtx.fillStyle = 'rgba(29, 78, 216, 0.09)';
        inkCtx.lineWidth = 2 / viewport.scale;
        inkCtx.setLineDash([6 / viewport.scale, 4 / viewport.scale]);
        inkCtx.fillRect(mx, my, mw, mh);
        inkCtx.strokeRect(mx, my, mw, mh);
        inkCtx.restore();
      }

      if (selectedStrokeIds.length > 0) {
        const selPts = slide.strokes
          .filter((s) => selectedStrokeIds.includes(s.id))
          .flatMap((s) => s.points);
        if (selPts.length > 0) {
          const b = getStrokeBounds(selPts);
          const pad = 12;
          const selDx = activeInkOffset ? activeInkOffset.dx : 0;
          const selDy = activeInkOffset ? activeInkOffset.dy : 0;
          inkCtx.save();
          inkCtx.strokeStyle = '#1D4ED8';
          inkCtx.fillStyle = 'rgba(29, 78, 216, 0.05)';
          inkCtx.lineWidth = 2 / viewport.scale;
          inkCtx.setLineDash([7 / viewport.scale, 4 / viewport.scale]);
          inkCtx.fillRect(
            b.minX - pad + selDx,
            b.minY - pad + selDy,
            b.width + pad * 2,
            b.height + pad * 2,
          );
          inkCtx.strokeRect(
            b.minX - pad + selDx,
            b.minY - pad + selDy,
            b.width + pad * 2,
            b.height + pad * 2,
          );
          inkCtx.restore();
        }
      }

      // Live Eraser Size Cursor Ring when hovering with Eraser tool
      if (toolMode === 'eraser' && hoverWorldPtRef.current && !readOnly) {
        const pt = hoverWorldPtRef.current;
        inkCtx.save();
        inkCtx.strokeStyle = '#475569';
        inkCtx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        inkCtx.lineWidth = 1.5 / viewport.scale;
        inkCtx.beginPath();
        inkCtx.arc(pt.x, pt.y, eraserSize / 2, 0, Math.PI * 2);
        inkCtx.fill();
        inkCtx.stroke();
        inkCtx.restore();
      }

      // Live Angle Measure Sector Preview when hovering with Angle Measure tool
      if (toolMode === 'angle-label' && !readOnly && hoverAngleSectorRef.current) {
        const hoverInfo = hoverAngleSectorRef.current;
        if (hoverInfo.existingId) {
          const existing = slide.elements.find(
            (el): el is AngleLabelElement =>
              el.id === hoverInfo.existingId && el.kind === 'angle-label',
          );
          if (existing) {
            const vis = computeAngleLabelVisual(existing);
            inkCtx.save();
            inkCtx.strokeStyle = '#EF4444';
            inkCtx.fillStyle = 'rgba(239, 68, 68, 0.14)';
            inkCtx.lineWidth = 2 / viewport.scale;
            inkCtx.setLineDash([5 / viewport.scale, 4 / viewport.scale]);
            inkCtx.beginPath();
            inkCtx.moveTo(existing.vx, existing.vy);
            inkCtx.arc(
              existing.vx,
              existing.vy,
              existing.arcRadius + 4,
              existing.startAngleRad,
              existing.startAngleRad + existing.sweepRad,
              false,
            );
            inkCtx.closePath();
            inkCtx.fill();
            inkCtx.stroke();

            inkCtx.setLineDash([]);
            inkCtx.font = `600 ${Math.max(11, 11 / Math.sqrt(viewport.scale))}px sans-serif`;
            inkCtx.textAlign = 'center';
            inkCtx.textBaseline = 'middle';
            const badgeY = vis.labelY - existing.fontSize * 0.9 - 10;
            inkCtx.fillStyle = '#EF4444';
            inkCtx.beginPath();
            inkCtx.roundRect(vis.labelX - 42, badgeY - 10, 84, 20, 5);
            inkCtx.fill();
            inkCtx.fillStyle = '#FFFFFF';
            inkCtx.fillText('Click to remove', vis.labelX, badgeY);
            inkCtx.restore();
          }
        } else if (hoverInfo.candidate) {
          const cand = hoverInfo.candidate;
          const previewDefaults = angleLabelDefaults ?? DEFAULT_ANGLE_LABEL_SETTINGS;
          const previewR = Math.max(14, Math.min(48, previewDefaults.arcRadius || cand.arcRadius));
          const previewText = formatAngleLabelText({
            measureDeg: cand.measureDeg,
            displayMode: previewDefaults.displayMode,
            variableText: previewDefaults.variableText,
            showDegreeSymbol: previewDefaults.showDegreeSymbol,
            precision: previewDefaults.precision,
          });
          const bisector = cand.startAngleRad + cand.sweepRad / 2;
          const labelDist = previewR + previewDefaults.fontSize * 0.95 + 10;
          const lx = cand.vx + labelDist * Math.cos(bisector);
          const ly = cand.vy + labelDist * Math.sin(bisector);
          const previewColor = adaptColorForBoard(previewDefaults.color, isDarkBoard);

          inkCtx.save();
          inkCtx.fillStyle = 'rgba(21, 93, 252, 0.14)';
          inkCtx.beginPath();
          inkCtx.moveTo(cand.vx, cand.vy);
          inkCtx.arc(
            cand.vx,
            cand.vy,
            previewR + 4,
            cand.startAngleRad,
            cand.startAngleRad + cand.sweepRad,
            false,
          );
          inkCtx.closePath();
          inkCtx.fill();

          if (previewDefaults.showArc) {
            inkCtx.strokeStyle = previewColor;
            inkCtx.lineWidth = 2.2;
            inkCtx.setLineDash([5 / viewport.scale, 4 / viewport.scale]);
            inkCtx.beginPath();
            inkCtx.arc(
              cand.vx,
              cand.vy,
              previewR,
              cand.startAngleRad,
              cand.startAngleRad + cand.sweepRad,
              false,
            );
            inkCtx.stroke();
          }

          inkCtx.setLineDash([]);
          inkCtx.font = `700 ${previewDefaults.fontSize}px 'IBM Plex Mono', monospace`;
          inkCtx.textAlign = 'center';
          inkCtx.textBaseline = 'middle';
          const tw = inkCtx.measureText(previewText).width + 12;
          const th = previewDefaults.fontSize * 1.25 + 6;
          inkCtx.fillStyle = isDarkBoard ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)';
          inkCtx.beginPath();
          inkCtx.roundRect(lx - tw / 2, ly - th / 2, tw, th, 5);
          inkCtx.fill();
          inkCtx.fillStyle = previewColor;
          inkCtx.fillText(previewText, lx, ly);
          inkCtx.restore();
        }
      }

      inkCtx.restore();

      // Crisp page outline
      inkCtx.strokeStyle = isDarkBoard ? 'rgba(255, 255, 255, 0.18)' : '#CBD5E1';
      inkCtx.lineWidth = 1.5 / viewport.scale;
      inkCtx.strokeRect(0, 0, PAGE_WIDTH, pageHeight);

      inkCtx.restore();
    }
  }, [
    effectiveBgColor,
    slide.backgroundType,
    slide.strokes,
    slide.elements,
    pageHeight,
    viewport,
    shapeKind,
    axesDefaultStep,
    axesDefaultShowGrid,
    defaultShowTransversal,
    defaultTransversalAngle,
    defaultAngleMeasure,
    defaultShowAngleMeasure,
    defaultGridRows,
    defaultGridCols,
    defaultFractionNum,
    defaultFractionDen,
    angleLabelDefaults,
    penColor,
    penSize,
    eraserSize,
    toolMode,
    readOnly,
    circleCandidate,
    selectedStrokeIds,
    darkMode,
    isDarkBoard,
  ]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => {
      redrawCanvas();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [redrawCanvas]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (laserStrokesRef.current.length > 0) {
        redrawCanvas();
      }
    }, 50);
    return () => clearInterval(id);
  }, [redrawCanvas]);

  const applyElementDomTransform = useCallback(
    (id: string, dx: number, dy: number, rot: number, attachedAngleIds?: string[]) => {
      const transformValue = rot
        ? `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`
        : `translate3d(${dx}px, ${dy}px, 0)`;
      const dom = elementDomRefs.current.get(id);
      if (dom) {
        dom.style.willChange = 'transform';
        dom.style.transform = transformValue;
      }
      const overlayDom = elementOverlayDomRefs.current.get(id);
      if (overlayDom) {
        overlayDom.style.willChange = 'transform';
        overlayDom.style.transform = transformValue;
      }
      if (attachedAngleIds && attachedAngleIds.length > 0) {
        const angTransform = `translate3d(${dx}px, ${dy}px, 0)`;
        for (const angId of attachedAngleIds) {
          const angDom = elementDomRefs.current.get(angId);
          if (angDom) {
            angDom.style.willChange = 'transform';
            angDom.style.transform = angTransform;
          }
          const angOverlay = elementOverlayDomRefs.current.get(angId);
          if (angOverlay) {
            angOverlay.style.willChange = 'transform';
            angOverlay.style.transform = angTransform;
          }
        }
      }
    },
    [],
  );

  const applyStrokeToolbarTransform = useCallback((dx: number, dy: number) => {
    const bar = strokeToolbarRef.current;
    if (!bar) return;
    bar.style.willChange = 'transform';
    bar.style.transform = `translate3d(calc(-50% + ${dx}px), ${dy}px, 0)`;
  }, []);

  const scheduleInkRedraw = useCallback(() => {
    if (inkRedrawRafRef.current !== null) return;
    inkRedrawRafRef.current = requestAnimationFrame(() => {
      inkRedrawRafRef.current = null;
      redrawCanvas();
    });
  }, [redrawCanvas]);

  const commitElementMove = useCallback(
    (id: string, origX: number, origY: number, dx: number, dy: number) => {
      if (Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5) {
        const el = latestSlideRef.current.elements.find((item) => item.id === id);
        const isLine = el?.kind === 'shape' && isLineShapeKind(el.shapeKind);
        const baseTransform = !isLine && el?.rotation ? `rotate(${el.rotation}deg)` : '';
        const dom = elementDomRefs.current.get(id);
        if (dom) {
          dom.style.transform = baseTransform;
          dom.style.willChange = '';
        }
        const overlayDom = elementOverlayDomRefs.current.get(id);
        if (overlayDom) {
          overlayDom.style.transform = baseTransform;
          overlayDom.style.willChange = '';
        }
        latestSlideRef.current.elements.forEach((item) => {
          if (
            item.kind === 'angle-label' &&
            item.binding &&
            item.binding.ray1.sourceId === id &&
            item.binding.ray2.sourceId === id
          ) {
            const angDom = elementDomRefs.current.get(item.id);
            if (angDom) {
              angDom.style.transform = '';
              angDom.style.willChange = '';
            }
            const angOv = elementOverlayDomRefs.current.get(item.id);
            if (angOv) {
              angOv.style.transform = '';
              angOv.style.willChange = '';
            }
          }
        });
        return;
      }
      const nextX = Math.round((origX + dx) * 10) / 10;
      const nextY = Math.round((origY + dy) * 10) / 10;
      onChangeSlideRef.current(
        (prev) => ({
          ...prev,
          elements: prev.elements.map((el) => {
            if (el.id !== id) return el;
            if (el.kind === 'angle-label') {
              const deltaX = nextX - el.x;
              const deltaY = nextY - el.y;
              return {
                ...el,
                x: nextX,
                y: nextY,
                vx: Math.round((el.vx + deltaX) * 10) / 10,
                vy: Math.round((el.vy + deltaY) * 10) / 10,
                binding: undefined,
              };
            }
            return { ...el, x: nextX, y: nextY };
          }),
        }),
        true,
      );
    },
    [],
  );

  const commitStrokesMove = useCallback(
    (ids: Set<string>, dx: number, dy: number) => {
      if (Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5) {
        if (strokeToolbarRef.current) {
          strokeToolbarRef.current.style.transform = 'translateX(-50%)';
          strokeToolbarRef.current.style.willChange = '';
        }
        redrawCanvas();
        return;
      }
      const roundDx = Math.round(dx * 10) / 10;
      const roundDy = Math.round(dy * 10) / 10;
      committingStrokesOffsetRef.current = { ids, dx: roundDx, dy: roundDy };
      onChangeSlideRef.current(
        (prev) => ({
          ...prev,
          strokes: prev.strokes.map((s) =>
            ids.has(s.id)
              ? {
                  ...s,
                  points: s.points.map((p) => ({
                    ...p,
                    x: p.x + roundDx,
                    y: p.y + roundDy,
                  })),
                }
              : s,
          ),
        }),
        true,
      );
    },
    [redrawCanvas],
  );

  const commitActiveThrow = useCallback(() => {
    if (throwRafRef.current !== null) {
      cancelAnimationFrame(throwRafRef.current);
      throwRafRef.current = null;
    }
    const anim = throwAnimRef.current;
    if (!anim) return;
    throwAnimRef.current = null;
    if (anim.slideId !== latestSlideRef.current.id) return;
    if (anim.kind === 'element') {
      commitElementMove(anim.id, anim.origX, anim.origY, anim.dx, anim.dy);
    } else {
      commitStrokesMove(anim.ids, anim.dx, anim.dy);
    }
  }, [commitElementMove, commitStrokesMove]);

  const startThrowLoop = useCallback(
    (anim: ActiveThrow) => {
      if (throwRafRef.current !== null) {
        cancelAnimationFrame(throwRafRef.current);
        throwRafRef.current = null;
      }
      throwAnimRef.current = anim;

      const step = (now: number) => {
        const cur = throwAnimRef.current;
        if (!cur || cur.slideId !== latestSlideRef.current.id) {
          throwRafRef.current = null;
          throwAnimRef.current = null;
          return;
        }
        const dt = Math.min(0.032, Math.max(0.001, (now - cur.lastTime) / 1000));
        cur.lastTime = now;

        const decay = Math.exp(-THROW_FRICTION * dt);
        const nextVx = cur.vx * decay;
        const nextVy = cur.vy * decay;
        cur.dx += ((cur.vx + nextVx) * 0.5) * dt;
        cur.dy += ((cur.vy + nextVy) * 0.5) * dt;
        cur.vx = nextVx;
        cur.vy = nextVy;

        if (cur.dx < cur.minDx) {
          cur.dx = cur.minDx;
          if (cur.vx < 0) cur.vx = -cur.vx * THROW_RESTITUTION;
        } else if (cur.dx > cur.maxDx) {
          cur.dx = cur.maxDx;
          if (cur.vx > 0) cur.vx = -cur.vx * THROW_RESTITUTION;
        }

        if (cur.dy < cur.minDy) {
          cur.dy = cur.minDy;
          if (cur.vy < 0) cur.vy = -cur.vy * THROW_RESTITUTION;
        } else if (cur.dy > cur.maxDy) {
          cur.dy = cur.maxDy;
          if (cur.vy > 0) cur.vy = -cur.vy * THROW_RESTITUTION;
        }

        if (cur.kind === 'element') {
          applyElementDomTransform(cur.id, cur.dx, cur.dy, cur.origRot, cur.attachedAngleIds);
        } else {
          applyStrokeToolbarTransform(cur.dx, cur.dy);
          redrawCanvas();
        }

        if (Math.hypot(cur.vx, cur.vy) < THROW_STOP_SPEED) {
          throwRafRef.current = null;
          throwAnimRef.current = null;
          if (cur.kind === 'element') {
            commitElementMove(cur.id, cur.origX, cur.origY, cur.dx, cur.dy);
          } else {
            commitStrokesMove(cur.ids, cur.dx, cur.dy);
          }
          return;
        }

        throwRafRef.current = requestAnimationFrame(step);
      };

      throwRafRef.current = requestAnimationFrame(step);
    },
    [
      applyElementDomTransform,
      applyStrokeToolbarTransform,
      commitElementMove,
      commitStrokesMove,
      redrawCanvas,
    ],
  );

  // Synchronously clear GPU drag transform after React commits the new element x/y
  useLayoutEffect(() => {
    const activeDrag = dragElRef.current?.mode === 'move' ? dragElRef.current : null;
    const activeThrow = throwAnimRef.current?.kind === 'element' ? throwAnimRef.current : null;
    const activeIds = new Set<string>();
    if (activeDrag) {
      activeIds.add(activeDrag.id);
      activeDrag.attachedAngleIds?.forEach((angId) => activeIds.add(angId));
    }
    if (activeThrow) {
      activeIds.add(activeThrow.id);
      activeThrow.attachedAngleIds?.forEach((angId) => activeIds.add(angId));
    }
    elementDomRefs.current.forEach((dom, id) => {
      if (activeIds.has(id)) return;
      const el = slide.elements.find((item) => item.id === id);
      if (!el) return;
      const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);
      dom.style.transform = !isLine && el.rotation ? `rotate(${el.rotation}deg)` : '';
      dom.style.willChange = '';
    });
    elementOverlayDomRefs.current.forEach((dom, id) => {
      if (activeIds.has(id)) return;
      const el = slide.elements.find((item) => item.id === id);
      if (!el) return;
      const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);
      dom.style.transform = !isLine && el.rotation ? `rotate(${el.rotation}deg)` : '';
      dom.style.willChange = '';
    });
  }, [slide.elements]);

  // Synchronously clear committing ink offset once React commits updated strokes
  useLayoutEffect(() => {
    if (committingStrokesOffsetRef.current) {
      committingStrokesOffsetRef.current = null;
      if (strokeToolbarRef.current) {
        strokeToolbarRef.current.style.transform = 'translateX(-50%)';
        strokeToolbarRef.current.style.willChange = '';
      }
      redrawCanvas();
    }
  }, [slide.strokes, redrawCanvas]);

  // Cancel transient drags/throws on slide switch or unmount
  useEffect(() => {
    if (throwRafRef.current !== null) {
      cancelAnimationFrame(throwRafRef.current);
      throwRafRef.current = null;
    }
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (inkRedrawRafRef.current !== null) {
      cancelAnimationFrame(inkRedrawRafRef.current);
      inkRedrawRafRef.current = null;
    }
    if (handleRafRef.current !== null) {
      cancelAnimationFrame(handleRafRef.current);
      handleRafRef.current = null;
    }
    throwAnimRef.current = null;
    dragElRef.current = null;
    dragStrokesRef.current = null;
    committingStrokesOffsetRef.current = null;
    pendingHandleUpdateRef.current = null;
    setContextMenu(null);
  }, [slide.id]);

  useEffect(() => {
    if (readOnly) {
      commitActiveThrow();
    }
  }, [readOnly, commitActiveThrow]);

  useEffect(() => {
    return () => {
      if (throwRafRef.current !== null) cancelAnimationFrame(throwRafRef.current);
      if (dragRafRef.current !== null) cancelAnimationFrame(dragRafRef.current);
      if (inkRedrawRafRef.current !== null) cancelAnimationFrame(inkRedrawRafRef.current);
      if (handleRafRef.current !== null) cancelAnimationFrame(handleRafRef.current);
    };
  }, []);

  const findHitStrokeId = useCallback(
    (worldPt: { x: number; y: number }, maxDist: number): string | null => {
      const threshSq = maxDist * maxDist;
      for (let idx = slide.strokes.length - 1; idx >= 0; idx--) {
        const s = slide.strokes[idx];
        const pts = s.points;
        if (pts.length === 0) continue;
        const pad = maxDist + s.width * 0.5;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const p of pts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        if (
          worldPt.x < minX - pad ||
          worldPt.x > maxX + pad ||
          worldPt.y < minY - pad ||
          worldPt.y > maxY + pad
        ) {
          continue;
        }
        const rSq = (maxDist + s.width * 0.5) * (maxDist + s.width * 0.5);
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          const dx = worldPt.x - p.x;
          const dy = worldPt.y - p.y;
          if (dx * dx + dy * dy <= Math.max(threshSq, rSq)) return s.id;
          if (i > 0) {
            const prev = pts[i - 1];
            if (distanceToSegmentSq(worldPt.x, worldPt.y, prev.x, prev.y, p.x, p.y) <= rSq) {
              return s.id;
            }
          }
        }
      }
      return null;
    },
    [slide.strokes],
  );

  // Partial stroke eraser: interpolates along fast drags and removes only segments inside radius
  const eraseAlongWorldSegment = useCallback(
    (ax: number, ay: number, bx: number, by: number, radius: number) => {
      const dist = Math.hypot(bx - ax, by - ay);
      const stepSize = Math.max(4, radius * 0.55);
      const steps = Math.min(28, Math.max(1, Math.ceil(dist / stepSize)));

      let anyChanged = false;
      onChangeSlide((prev) => {
        let workingStrokes = prev.strokes;
        let segmentChanged = false;
        for (let step = 1; step <= steps; step++) {
          const t = steps === 1 ? 1 : step / steps;
          const sx = ax + (bx - ax) * t;
          const sy = ay + (by - ay) * t;
          const nextStrokes: Stroke[] = [];
          let passChanged = false;
          for (const s of workingStrokes) {
            const res = splitStrokeByEraser(s, sx, sy, radius);
            if (res.changed) passChanged = true;
            nextStrokes.push(...res.strokes);
          }
          if (passChanged) {
            workingStrokes = nextStrokes;
            segmentChanged = true;
          }
        }
        if (!segmentChanged) return prev;
        anyChanged = true;
        return { ...prev, strokes: workingStrokes };
      }, !hasPushedEraseUndoRef.current);
      if (anyChanged) {
        hasPushedEraseUndoRef.current = true;
      }
    },
    [onChangeSlide],
  );

  const eraseAtWorldPoint = useCallback(
    (wx: number, wy: number, radius: number) => {
      eraseAlongWorldSegment(wx, wy, wx, wy, radius);
    },
    [eraseAlongWorldSegment],
  );

  const executeCircleErase = useCallback(
    (cand: CircleEraseCandidate) => {
      const strokeSet = new Set(cand.strokeIds);
      const elSet = new Set(cand.elementIds);
      onChangeSlide((prev) => {
        const nextStrokes = prev.strokes.filter((s) => !strokeSet.has(s.id));
        const nextElements = prev.elements.filter((el) => el.locked || !elSet.has(el.id));
        if (
          nextStrokes.length === prev.strokes.length &&
          nextElements.length === prev.elements.length
        ) {
          return prev;
        }
        return {
          ...prev,
          strokes: nextStrokes,
          elements: nextElements,
        };
      }, true);
      setCircleCandidate(null);
    },
    [onChangeSlide],
  );

  const findTopElementAtWorldPoint = useCallback(
    (worldPt: { x: number; y: number }): BoardElement | null => {
      const elements = latestSlideRef.current.elements;
      for (let i = elements.length - 1; i >= 0; i--) {
        if (isPointOnElement(elements[i], worldPt, viewport.scale)) {
          return elements[i];
        }
      }
      return null;
    },
    [viewport.scale],
  );

  const beginElementMoveDrag = useCallback(
    (e: React.PointerEvent, el: BoardElement) => {
      if (el.locked) return;
      const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);
      let caughtDx = 0;
      let caughtDy = 0;
      if (throwAnimRef.current?.kind === 'element' && throwAnimRef.current.id === el.id) {
        if (throwRafRef.current !== null) {
          cancelAnimationFrame(throwRafRef.current);
          throwRafRef.current = null;
        }
        caughtDx = throwAnimRef.current.dx;
        caughtDy = throwAnimRef.current.dy;
        throwAnimRef.current = null;
      } else {
        commitActiveThrow();
      }

      hasPushedDragUndoRef.current = false;
      if (el.kind === 'webframe') {
        setDraggingWebframeId(el.id);
      }
      const wPt = screenToWorld(e.clientX, e.clientY, false);
      const bounds = getElementBoundsDeltaLimits(el, pageHeight);
      const attachedAngleIds = latestSlideRef.current.elements
        .filter(
          (item): item is AngleLabelElement =>
            item.kind === 'angle-label' &&
            Boolean(item.binding) &&
            item.binding!.ray1.sourceId === el.id &&
            item.binding!.ray2.sourceId === el.id,
        )
        .map((item) => item.id);
      dragElRef.current = {
        id: el.id,
        mode: 'move',
        startWorldX: wPt.x - caughtDx,
        startWorldY: wPt.y - caughtDy,
        origX: el.x,
        origY: el.y,
        origRot: !isLine ? el.rotation || 0 : 0,
        minDx: bounds.minDx,
        maxDx: bounds.maxDx,
        minDy: bounds.minDy,
        maxDy: bounds.maxDy,
        currentDx: caughtDx,
        currentDy: caughtDy,
        moved: Math.abs(caughtDx) > 0.5 || Math.abs(caughtDy) > 0.5,
        velSamples: [{ x: wPt.x, y: wPt.y, t: performance.now() }],
        pointerId: e.pointerId,
        captured: false,
        startClientX: e.clientX,
        startClientY: e.clientY,
        attachedAngleIds: attachedAngleIds.length > 0 ? attachedAngleIds : undefined,
      };
    },
    [commitActiveThrow, pageHeight, screenToWorld],
  );

  const handlePointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    onStartCanvasInteraction?.();
    if (e.button === 2) return;
    if (readOnly) {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origVp: { ...viewport } };
      setIsPanning(true);
      return;
    }

    if (e.pointerType === 'touch') {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointsRef.current.size === 2) {
        const pts = Array.from(touchPointsRef.current.values());
        pinchStartRef.current = {
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          cx: (pts[0].x + pts[1].x) / 2,
          cy: (pts[0].y + pts[1].y) / 2,
          vp: { ...viewport },
        };
        activeStrokesRef.current.clear();
        return;
      }
    }

    const worldPt = screenToWorld(e.clientX, e.clientY, true);

    if (
      circleCandidate &&
      (isPointInPolygon(worldPt, circleCandidate.polygon) ||
        pointDistance(worldPt, circleCandidate.centroid) <= Math.max(48 / viewport.scale, 36))
    ) {
      executeCircleErase(circleCandidate);
      return;
    } else if (circleCandidate) {
      setCircleCandidate(null);
    }

    const isBroadPalm =
      gestureSettings.palmEraseEnabled &&
      ((e.width && e.width > 34) || (e.height && e.height > 34));

    const effectiveTool: ToolMode = isBroadPalm
      ? 'eraser'
      : e.pointerType === 'pen' && toolMode === 'select'
        ? 'pen'
        : e.pointerType === 'touch' && gestureSettings.stylusOnlyInk && toolMode === 'pen'
          ? 'select'
          : toolMode;

    if (spacePressed || effectiveTool === 'pan' || e.button === 1) {
      commitActiveThrow();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      panDragRef.current = { startX: e.clientX, startY: e.clientY, origVp: { ...viewport } };
      setIsPanning(true);
      return;
    }

    const exitActiveTextEdit = () => {
      if (!editingTextId) return;
      const targetId = editingTextId;
      const activeEl = latestSlideRef.current.elements.find((item) => item.id === targetId);
      if (
        activeEl &&
        activeEl.kind === 'text' &&
        activeEl.text.trim() === '' &&
        !cleanedEmptyTextIdsRef.current.has(targetId)
      ) {
        cleanedEmptyTextIdsRef.current.add(targetId);
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: prev.elements.filter((item) => item.id !== targetId),
          }),
          false,
        );
      }
      hasPushedTextUndoRef.current = null;
      setEditingTextId(null);
      editingTextareaRef.current?.blur();
    };

    if ((effectiveTool === 'select' || e.altKey) && !isBroadPalm) {
      const hitEl = findTopElementAtWorldPoint(worldPt);
      if (hitEl && editingTextId !== hitEl.id) {
        exitActiveTextEdit();
        onSelectStrokes?.([]);
        onSelectElement(hitEl.id);
        if (!hitEl.locked) {
          beginElementMoveDrag(e, hitEl);
        }
        return;
      }
    }

    if (effectiveTool === 'angle-label') {
      commitActiveThrow();
      exitActiveTextEdit();
      onSelectStrokes?.([]);

      const findMatchingAngleLabel = (cand: AngleSectorCandidate | null): AngleLabelElement | null => {
        const angleEls = latestSlideRef.current.elements.filter(
          (item): item is AngleLabelElement => item.kind === 'angle-label',
        );
        for (let i = angleEls.length - 1; i >= 0; i--) {
          const item = angleEls[i];
          if (isPointOnElement(item, worldPt, viewport.scale)) {
            return item;
          }
          if (
            cand &&
            Math.hypot(item.vx - cand.vx, item.vy - cand.vy) <= 14 &&
            Math.abs(item.measureDeg - cand.measureDeg) <= 2.5
          ) {
            const diffStart = Math.abs(
              ((((item.startAngleRad - cand.startAngleRad) % (Math.PI * 2)) + Math.PI * 3) %
                (Math.PI * 2)) -
                Math.PI,
            );
            if (diffStart < 0.14) return item;
          }
        }
        return null;
      };

      const cand = findAngleSectorAtPoint(worldPt, slideSegments);
      const existing = findMatchingAngleLabel(cand);
      if (existing) {
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: prev.elements.filter((item) => item.id !== existing.id),
          }),
          true,
        );
        if (selectedElementId === existing.id) {
          onSelectElement(null);
        }
        hoverAngleSectorRef.current = null;
        redrawCanvas();
        return;
      }

      if (cand) {
        const cfg = angleLabelDefaults ?? DEFAULT_ANGLE_LABEL_SETTINGS;
        const arcRadius = Math.max(14, Math.min(48, cfg.arcRadius || cand.arcRadius));
        const bounds = computeAngleLabelBounds(
          cand.vx,
          cand.vy,
          cand.startAngleRad,
          cand.sweepRad,
          cand.measureDeg,
          arcRadius,
          cfg.arcStyle,
          cfg.fontSize,
        );
        const newId = createId('ang');
        const newEl: AngleLabelElement = {
          id: newId,
          kind: 'angle-label',
          x: bounds.x,
          y: bounds.y,
          w: bounds.w,
          h: bounds.h,
          vx: cand.vx,
          vy: cand.vy,
          startAngleRad: cand.startAngleRad,
          sweepRad: cand.sweepRad,
          measureDeg: cand.measureDeg,
          displayMode: cfg.displayMode,
          variableText: cfg.variableText,
          showDegreeSymbol: cfg.showDegreeSymbol,
          precision: cfg.precision,
          showArc: cfg.showArc,
          arcRadius,
          arcStyle: cfg.arcStyle,
          color: cfg.color,
          fontSize: cfg.fontSize,
          showHalo: cfg.showHalo,
          binding: cand.binding,
        };
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: [...prev.elements, newEl],
          }),
          true,
        );
        onSelectElement(newId);
        hoverAngleSectorRef.current = null;
        redrawCanvas();
        return;
      }

      if (selectedElementId || selectedStrokeIds.length > 0) {
        onSelectElement(null);
      }
      return;
    }

    if (effectiveTool !== 'select') {
      commitActiveThrow();
      // First click off any selected/edited item only unselects it; next click performs the tool action
      if (editingTextId || selectedElementId || selectedStrokeIds.length > 0) {
        exitActiveTextEdit();
        onSelectElement(null);
        onSelectStrokes?.([]);
        return;
      }
    }

    if (effectiveTool === 'select') {
      setEditingTextId(null);

      // If user clicks inside an active selected-strokes box, drag the ink annotations smoothly!
      if (selectedStrokeIds.length > 0) {
        const selSet = new Set(selectedStrokeIds);
        const selPts = slide.strokes
          .filter((s) => selSet.has(s.id))
          .flatMap((s) => s.points);
        if (selPts.length > 0) {
          const b = getStrokeBounds(selPts);
          const throwOffset =
            throwAnimRef.current?.kind === 'strokes'
              ? { dx: throwAnimRef.current.dx, dy: throwAnimRef.current.dy }
              : { dx: 0, dy: 0 };
          const hitPad = Math.max(16, 16 / viewport.scale);
          if (
            worldPt.x >= b.minX - hitPad + throwOffset.dx &&
            worldPt.x <= b.maxX + hitPad + throwOffset.dx &&
            worldPt.y >= b.minY - hitPad + throwOffset.dy &&
            worldPt.y <= b.maxY + hitPad + throwOffset.dy
          ) {
            let caughtDx = 0;
            let caughtDy = 0;
            if (throwAnimRef.current?.kind === 'strokes') {
              if (throwRafRef.current !== null) {
                cancelAnimationFrame(throwRafRef.current);
                throwRafRef.current = null;
              }
              caughtDx = throwAnimRef.current.dx;
              caughtDy = throwAnimRef.current.dy;
              throwAnimRef.current = null;
            } else {
              commitActiveThrow();
            }

            onSelectElement(null);
            try {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic pointer capture failure
            }
            const rawPt = screenToWorld(e.clientX, e.clientY, false);
            const minDx = Math.min(0, -b.minX);
            const maxDx = Math.max(minDx, PAGE_WIDTH - b.maxX);
            const minDy = Math.min(0, -b.minY);
            const maxDy = Math.max(minDy, pageHeight - b.maxY);
            dragStrokesRef.current = {
              ids: selSet,
              startWorldX: rawPt.x - caughtDx,
              startWorldY: rawPt.y - caughtDy,
              minDx,
              maxDx,
              minDy,
              maxDy,
              currentDx: caughtDx,
              currentDy: caughtDy,
              moved: Math.abs(caughtDx) > 0.5 || Math.abs(caughtDy) > 0.5,
              velSamples: [{ x: rawPt.x, y: rawPt.y, t: performance.now() }],
            };
            return;
          }
        }
      }

      commitActiveThrow();
      const hadActiveSelection = Boolean(
        editingTextId || selectedElementId || selectedStrokeIds.length > 0,
      );
      exitActiveTextEdit();
      onSelectElement(null);
      onSelectStrokes?.([]);
      if (hadActiveSelection) {
        return;
      }
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic pointer capture failure
      }
      marqueeDraftRef.current = { x1: worldPt.x, y1: worldPt.y, x2: worldPt.x, y2: worldPt.y };
      redrawCanvas();
      return;
    }

    if (effectiveTool === 'text') {
      e.preventDefault();
      const newTextId = createId('txt');
      onChangeSlide(
        (prev) => ({
          ...prev,
          elements: [
            ...prev.elements,
            {
              id: newTextId,
              kind: 'text',
              x: Math.max(16, Math.min(PAGE_WIDTH - 260, worldPt.x)),
              y: Math.max(16, Math.min(pageHeight - 76, worldPt.y)),
              w: 240,
              h: 60,
              text: '',
              color: penColor,
              fontSize: 22,
              fontFamily: 'sans',
              align: 'left',
            },
          ],
        }),
        true,
      );
      onSelectElement(newTextId);
      setEditingTextId(newTextId);
      return;
    }

    if (effectiveTool === 'shape') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      shapeDraftRef.current = { x1: worldPt.x, y1: worldPt.y, x2: worldPt.x, y2: worldPt.y };
      redrawCanvas();
      return;
    }

    if (effectiveTool === 'eraser') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      hasPushedEraseUndoRef.current = false;
      const radius = isBroadPalm ? 36 : eraserSize / 2;

      // Always erase ink under the brush tip AND track closed loops for instant circle-to-erase
      eraserPathRef.current.set(e.pointerId, [{ x: worldPt.x, y: worldPt.y, p: 0.5, t: 0 }]);
      activeStrokesRef.current.set(e.pointerId, {
        points: [{ x: worldPt.x, y: worldPt.y, p: 0.5, t: 0 }],
        penType: 'ballpoint',
        color: '#DC2626',
        width: radius,
        opacity: 1,
        isPalmErase: true,
        isCircleLoop: false,
        startedAt: Date.now(),
      });
      eraseAtWorldPoint(worldPt.x, worldPt.y, radius);
      redrawCanvas();
      return;
    }

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const activePenType: PenType | 'laser' = effectiveTool === 'laser' ? 'laser' : penType;
    const width =
      activePenType === 'highlighter'
        ? Math.max(16, penSize * 3.2)
        : activePenType === 'laser'
          ? 5
          : penSize;
    const opacity = activePenType === 'highlighter' ? 0.34 : 1;
    const color = effectiveTool === 'laser' ? '#EF4444' : penColor;

    activeStrokesRef.current.set(e.pointerId, {
      points: [{ x: worldPt.x, y: worldPt.y, p: e.pressure || 0.5, t: 0 }],
      penType: activePenType,
      color,
      width,
      opacity,
      isPalmErase: false,
      isCircleLoop: false,
      startedAt: Date.now(),
    });
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const hoverPt = screenToWorld(e.clientX, e.clientY, true);
    hoverWorldPtRef.current = hoverPt;

    if (dragStrokesRef.current) {
      const ds = dragStrokesRef.current;
      const wPt = screenToWorld(e.clientX, e.clientY, false);
      const nextDx = clampDelta(wPt.x - ds.startWorldX, ds.minDx, ds.maxDx);
      const nextDy = clampDelta(wPt.y - ds.startWorldY, ds.minDy, ds.maxDy);
      ds.currentDx = nextDx;
      ds.currentDy = nextDy;
      if (Math.abs(nextDx) > 1 || Math.abs(nextDy) > 1) ds.moved = true;
      pushVelocitySample(ds.velSamples, wPt.x, wPt.y, performance.now());
      applyStrokeToolbarTransform(nextDx, nextDy);
      scheduleInkRedraw();
      return;
    }

    if (dragElRef.current) {
      const d = dragElRef.current;
      const wPt = screenToWorld(e.clientX, e.clientY, false);

      if (d.mode === 'move') {
        if (
          !d.moved &&
          d.startClientX !== undefined &&
          d.startClientY !== undefined &&
          Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 4
        ) {
          return;
        }
        if (!d.captured && d.pointerId !== undefined) {
          d.captured = true;
          try {
            containerRef.current?.setPointerCapture(d.pointerId);
          } catch {
            // ignore synthetic pointer capture failure
          }
        }
        const movedEl = latestSlideRef.current.elements.find((item) => item.id === d.id);
        const isWebframe = movedEl?.kind === 'webframe';
        const nextDx = isWebframe
          ? wPt.x - d.startWorldX
          : clampDelta(wPt.x - d.startWorldX, d.minDx, d.maxDx);
        const nextDy = isWebframe
          ? wPt.y - d.startWorldY
          : clampDelta(wPt.y - d.startWorldY, d.minDy, d.maxDy);
        d.currentDx = nextDx;
        d.currentDy = nextDy;
        if (Math.abs(nextDx) > 1 || Math.abs(nextDy) > 1) d.moved = true;
        pushVelocitySample(d.velSamples, wPt.x, wPt.y, performance.now());

        if (isWebframe) {
          onWebframeDragMoveRef.current?.(e.clientX);
        }

        if (dragRafRef.current === null) {
          dragRafRef.current = requestAnimationFrame(() => {
            dragRafRef.current = null;
            const cur = dragElRef.current;
            if (cur && cur.mode === 'move') {
              applyElementDomTransform(
                cur.id,
                cur.currentDx,
                cur.currentDy,
                cur.origRot,
                cur.attachedAngleIds,
              );
            }
          });
        }
        return;
      }

      const dx = wPt.x - d.startWorldX;
      const dy = wPt.y - d.startWorldY;
      const shiftHeld = e.shiftKey;
      const shouldPushUndo = !hasPushedDragUndoRef.current && (Math.abs(dx) > 1 || Math.abs(dy) > 1);
      if (shouldPushUndo) hasPushedDragUndoRef.current = true;

      const applyPatch = (prev: Slide): Slide => ({
        ...prev,
        elements: prev.elements.map((el) => {
          if (el.id !== d.id) return el;
          if (d.mode === 'rotate') {
            const cx = d.origX + d.origW / 2;
            const cy = d.origY + d.origH / 2;
            let angleDeg = (Math.atan2(wPt.y - cy, wPt.x - cx) * 180) / Math.PI + 90;
            if (shiftHeld) angleDeg = Math.round(angleDeg / 15) * 15;
            else angleDeg = Math.round(angleDeg);
            return { ...el, rotation: ((angleDeg % 360) + 360) % 360 };
          }
          if (d.mode === 'line-start') {
            const endX = d.origX + d.origW;
            const endY = d.origY + d.origH;
            const newX = Math.max(0, Math.min(PAGE_WIDTH, d.origX + dx));
            const newY = Math.max(0, Math.min(pageHeight, d.origY + dy));
            return { ...el, x: newX, y: newY, w: endX - newX, h: endY - newY };
          }
          if (d.mode === 'line-end') {
            const newEndX = Math.max(0, Math.min(PAGE_WIDTH, d.origX + d.origW + dx));
            const newEndY = Math.max(0, Math.min(pageHeight, d.origY + d.origH + dy));
            return { ...el, w: newEndX - d.origX, h: newEndY - d.origY };
          }
          if (d.mode === 'resize-w') {
            return {
              ...el,
              w: Math.max(60, Math.min(PAGE_WIDTH - el.x, Math.round(d.origW + dx))),
            };
          }
          if (d.mode === 'resize-h') {
            return {
              ...el,
              h: Math.max(36, Math.min(pageHeight - el.y, Math.round(d.origH + dy))),
            };
          }
          if (d.mode === 'text-scale-corner' && el.kind === 'text') {
            const nextW = Math.max(60, Math.min(PAGE_WIDTH - el.x, d.origW + dx));
            const nextH = Math.max(36, Math.min(pageHeight - el.y, d.origH + dy));
            const origDiag = Math.max(40, Math.hypot(d.origW, d.origH));
            const nextDiag = Math.hypot(nextW, nextH);
            const scale = Math.max(0.35, Math.min(4.5, nextDiag / origDiag));
            const nextFont = Math.max(10, Math.min(144, Math.round((d.origFontSize || 22) * scale)));
            return {
              ...el,
              w: Math.round(nextW),
              h: Math.round(nextH),
              fontSize: nextFont,
            };
          }
          if (d.mode === 'shape-vertex' && d.origShapeSnapshot && d.shapeHandle) {
            const clampedX = Math.max(0, Math.min(PAGE_WIDTH, wPt.x));
            const clampedY = Math.max(0, Math.min(pageHeight, wPt.y));
            const patch = applyShapeControlHandleDrag(
              d.origShapeSnapshot,
              d.shapeHandle,
              clampedX,
              clampedY,
            );
            return { ...el, ...patch } as BoardElement;
          }
          if (d.mode === 'angle-label-offset' && el.kind === 'angle-label') {
            const nextOffX = Math.round((d.origOffsetX ?? 0) + dx);
            const nextOffY = Math.round((d.origOffsetY ?? 0) + dy);
            const bounds = computeAngleLabelBounds(
              el.vx,
              el.vy,
              el.startAngleRad,
              el.sweepRad,
              el.measureDeg,
              el.arcRadius,
              el.arcStyle,
              el.fontSize,
              nextOffX,
              nextOffY,
            );
            return {
              ...el,
              ...bounds,
              labelOffsetX: nextOffX,
              labelOffsetY: nextOffY,
            };
          }
          const nextW = Math.max(40, Math.min(PAGE_WIDTH - el.x, d.origW + dx));
          const nextH = Math.max(32, Math.min(pageHeight - el.y, d.origH + dy));
          if (el.kind === 'shape' && el.shapeKind === 'angle-acute' && el.anglePoints) {
            const p0 = { x: el.anglePoints[0].x * nextW, y: el.anglePoints[0].y * nextH };
            const pv = { x: el.anglePoints[1].x * nextW, y: el.anglePoints[1].y * nextH };
            const p2 = { x: el.anglePoints[2].x * nextW, y: el.anglePoints[2].y * nextH };
            const computed = computeAngleFromThreePoints(p0, pv, p2);
            return { ...el, w: nextW, h: nextH, angleMeasure: computed.deg };
          }
          return {
            ...el,
            w: nextW,
            h: nextH,
          };
        }),
      });

      if (shouldPushUndo) {
        if (handleRafRef.current !== null) {
          cancelAnimationFrame(handleRafRef.current);
          handleRafRef.current = null;
        }
        pendingHandleUpdateRef.current = null;
        onChangeSlide(applyPatch, true);
      } else {
        pendingHandleUpdateRef.current = { apply: applyPatch, pushUndo: false };
        if (handleRafRef.current === null) {
          handleRafRef.current = requestAnimationFrame(() => {
            handleRafRef.current = null;
            const pending = pendingHandleUpdateRef.current;
            pendingHandleUpdateRef.current = null;
            if (pending) {
              onChangeSlideRef.current(pending.apply, pending.pushUndo);
            }
          });
        }
      }
      return;
    }

    if (curtainDragRef.current && containerRef.current) {
      const c = curtainDragRef.current;
      const rect = containerRef.current.getBoundingClientRect();
      let nextCov = c.origCoverage;
      if (c.edge === 'top') nextCov = ((e.clientY - rect.top) / rect.height) * 100;
      else if (c.edge === 'bottom') nextCov = ((rect.bottom - e.clientY) / rect.height) * 100;
      else if (c.edge === 'left') nextCov = ((e.clientX - rect.left) / rect.width) * 100;
      else nextCov = ((rect.right - e.clientX) / rect.width) * 100;
      nextCov = Math.max(8, Math.min(96, Math.round(nextCov)));
      onChangeSlide(
        (prev) => ({
          ...prev,
          curtain: { enabled: true, edge: c.edge, coverage: nextCov },
        }),
        false,
      );
      return;
    }

    if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPointsRef.current.size === 2 && pinchStartRef.current) {
        const pts = Array.from(touchPointsRef.current.values());
        const newDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const newCx = (pts[0].x + pts[1].x) / 2;
        const newCy = (pts[0].y + pts[1].y) / 2;
        const ratio = newDist / Math.max(pinchStartRef.current.dist, 1);
        const nextScale = Math.max(0.22, Math.min(3.0, pinchStartRef.current.vp.scale * ratio));
        onViewportChange(
          clampViewport({
            scale: nextScale,
            x: pinchStartRef.current.vp.x + (newCx - pinchStartRef.current.cx),
            y: pinchStartRef.current.vp.y + (newCy - pinchStartRef.current.cy),
          }),
        );
        return;
      }
    }

    if (panDragRef.current) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      onViewportChange(
        clampViewport({
          ...panDragRef.current.origVp,
          x: panDragRef.current.origVp.x + dx,
          y: panDragRef.current.origVp.y + dy,
        }),
      );
      return;
    }

    const worldPt = screenToWorld(e.clientX, e.clientY, true);

    if (marqueeDraftRef.current) {
      marqueeDraftRef.current.x2 = worldPt.x;
      marqueeDraftRef.current.y2 = worldPt.y;
      redrawCanvas();
      return;
    }

    if (shapeDraftRef.current) {
      shapeDraftRef.current.x2 = worldPt.x;
      shapeDraftRef.current.y2 = worldPt.y;
      redrawCanvas();
      return;
    }

    const active = activeStrokesRef.current.get(e.pointerId);
    if (!active) {
      if (toolMode === 'angle-label' && !readOnly) {
        const cand = findAngleSectorAtPoint(worldPt, slideSegments);
        let existingId: string | null = null;
        const angleEls = latestSlideRef.current.elements.filter(
          (item): item is AngleLabelElement => item.kind === 'angle-label',
        );
        for (let i = angleEls.length - 1; i >= 0; i--) {
          const item = angleEls[i];
          if (isPointOnElement(item, worldPt, viewport.scale)) {
            existingId = item.id;
            break;
          }
          if (
            cand &&
            Math.hypot(item.vx - cand.vx, item.vy - cand.vy) <= 14 &&
            Math.abs(item.measureDeg - cand.measureDeg) <= 2.5
          ) {
            const diffStart = Math.abs(
              ((((item.startAngleRad - cand.startAngleRad) % (Math.PI * 2)) + Math.PI * 3) %
                (Math.PI * 2)) -
                Math.PI,
            );
            if (diffStart < 0.14) {
              existingId = item.id;
              break;
            }
          }
        }
        hoverAngleSectorRef.current = cand || existingId ? { candidate: cand, existingId } : null;
        scheduleInkRedraw();
      } else if (toolMode === 'eraser') {
        redrawCanvas();
      }
      return;
    }

    const last = active.points[active.points.length - 1];
    if (last && pointDistance(last, worldPt) < 1.5) return;

    const pt: StrokePoint = {
      x: worldPt.x,
      y: worldPt.y,
      p: e.pressure || 0.5,
      t: Date.now() - active.startedAt,
    };
    active.points.push(pt);

    if (active.isPalmErase) {
      eraserPathRef.current.get(e.pointerId)?.push(pt);
      eraseAlongWorldSegment(
        last?.x ?? worldPt.x,
        last?.y ?? worldPt.y,
        worldPt.x,
        worldPt.y,
        active.width,
      );
    }

    redrawCanvas();
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    if (handleRafRef.current !== null) {
      cancelAnimationFrame(handleRafRef.current);
      handleRafRef.current = null;
    }
    if (pendingHandleUpdateRef.current) {
      const pending = pendingHandleUpdateRef.current;
      pendingHandleUpdateRef.current = null;
      onChangeSlide(pending.apply, pending.pushUndo);
    }

    if (dragStrokesRef.current) {
      const ds = dragStrokesRef.current;
      dragStrokesRef.current = null;
      const now = performance.now();
      const { vx, vy } = e.type === 'pointercancel' ? { vx: 0, vy: 0 } : computeThrowVelocity(ds.velSamples, now);
      if (Math.hypot(vx, vy) >= THROW_MIN_SPEED) {
        startThrowLoop({
          kind: 'strokes',
          slideId: slide.id,
          ids: ds.ids,
          dx: ds.currentDx,
          dy: ds.currentDy,
          minDx: ds.minDx,
          maxDx: ds.maxDx,
          minDy: ds.minDy,
          maxDy: ds.maxDy,
          vx,
          vy,
          lastTime: now,
        });
      } else if (ds.moved || Math.abs(ds.currentDx) > 0.5 || Math.abs(ds.currentDy) > 0.5) {
        commitStrokesMove(ds.ids, ds.currentDx, ds.currentDy);
      }
    }

    if (dragElRef.current) {
      const d = dragElRef.current;
      dragElRef.current = null;
      hasPushedDragUndoRef.current = false;
      setDraggingWebframeId(null);
      onWebframeDragMoveRef.current?.(null);

      if (d.mode === 'move') {
        const tapEl = latestSlideRef.current.elements.find((item) => item.id === d.id);
        if (!d.moved && e.type !== 'pointercancel') {
          applyElementDomTransform(d.id, 0, 0, d.origRot, d.attachedAngleIds);
          const now = performance.now();
          const prevTap = lastElementTapRef.current;
          if (
            prevTap &&
            prevTap.id === d.id &&
            now - prevTap.time < 420 &&
            Math.hypot(e.clientX - prevTap.clientX, e.clientY - prevTap.clientY) < 12 &&
            tapEl?.kind === 'text'
          ) {
            lastElementTapRef.current = null;
            setEditingTextId(d.id);
          } else {
            lastElementTapRef.current = {
              id: d.id,
              time: now,
              clientX: e.clientX,
              clientY: e.clientY,
            };
          }
        } else {
          lastElementTapRef.current = null;
          if (
            tapEl?.kind === 'webframe' &&
            e.type !== 'pointercancel' &&
            onWebframeDropToMarginRef.current?.(tapEl.id, tapEl.url, tapEl.title, e.clientX)
          ) {
            applyElementDomTransform(d.id, 0, 0, d.origRot, d.attachedAngleIds);
          } else {
            const finalDx = clampDelta(d.currentDx, d.minDx, d.maxDx);
            const finalDy = clampDelta(d.currentDy, d.minDy, d.maxDy);
            const now = performance.now();
            const { vx, vy } = e.type === 'pointercancel' ? { vx: 0, vy: 0 } : computeThrowVelocity(d.velSamples, now);
            if (Math.hypot(vx, vy) >= THROW_MIN_SPEED) {
              applyElementDomTransform(d.id, finalDx, finalDy, d.origRot, d.attachedAngleIds);
              startThrowLoop({
                kind: 'element',
                slideId: slide.id,
                id: d.id,
                origX: d.origX,
                origY: d.origY,
                origRot: d.origRot,
                dx: finalDx,
                dy: finalDy,
                minDx: d.minDx,
                maxDx: d.maxDx,
                minDy: d.minDy,
                maxDy: d.maxDy,
                vx,
                vy,
                lastTime: now,
                attachedAngleIds: d.attachedAngleIds,
              });
            } else if (d.moved || Math.abs(finalDx) > 0.5 || Math.abs(finalDy) > 0.5) {
              applyElementDomTransform(d.id, finalDx, finalDy, d.origRot, d.attachedAngleIds);
              commitElementMove(d.id, d.origX, d.origY, finalDx, finalDy);
            }
          }
        }
      }
    }

    hasPushedDragUndoRef.current = false;
    curtainDragRef.current = null;
    touchPointsRef.current.delete(e.pointerId);
    if (touchPointsRef.current.size < 2) pinchStartRef.current = null;
    if (panDragRef.current) {
      panDragRef.current = null;
      setIsPanning(false);
      return;
    }

    if (marqueeDraftRef.current) {
      const m = marqueeDraftRef.current;
      marqueeDraftRef.current = null;
      const minX = Math.min(m.x1, m.x2);
      const maxX = Math.max(m.x1, m.x2);
      const minY = Math.min(m.y1, m.y2);
      const maxY = Math.max(m.y1, m.y2);
      if (maxX - minX > 10 || maxY - minY > 10) {
        const segIntersectsBox = (ax: number, ay: number, bx: number, by: number) => {
          if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX) return false;
          if (Math.max(ay, by) < minY || Math.min(ay, by) > maxY) return false;
          let t0 = 0;
          let t1 = 1;
          const dx = bx - ax;
          const dy = by - ay;
          const checks: [number, number][] = [
            [-dx, ax - minX],
            [dx, maxX - ax],
            [-dy, ay - minY],
            [dy, maxY - ay],
          ];
          for (const [p, q] of checks) {
            if (Math.abs(p) < 1e-9) {
              if (q < 0) return false;
            } else {
              const r = q / p;
              if (p < 0) {
                if (r > t1) return false;
                if (r > t0) t0 = r;
              } else {
                if (r < t0) return false;
                if (r < t1) t1 = r;
              }
            }
          }
          return t0 <= t1;
        };
        const matchedIds = slide.strokes
          .filter((s) => {
            for (let i = 0; i < s.points.length; i++) {
              const p = s.points[i];
              if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) return true;
              if (i > 0) {
                const prev = s.points[i - 1];
                if (segIntersectsBox(prev.x, prev.y, p.x, p.y)) return true;
              }
            }
            return false;
          })
          .map((s) => s.id);
        onSelectStrokes?.(matchedIds);
      } else {
        // Quick tap in Select mode: select the nearest ink stroke for immediate dragging/throwing
        const hitId = findHitStrokeId(
          { x: (m.x1 + m.x2) / 2, y: (m.y1 + m.y2) / 2 },
          Math.max(14, 18 / viewport.scale),
        );
        onSelectStrokes?.(hitId ? [hitId] : []);
      }
      redrawCanvas();
      return;
    }

    if (shapeDraftRef.current) {
      const d = shapeDraftRef.current;
      shapeDraftRef.current = null;
      const isLineLike = isLineShapeKind(shapeKind);
      const x = isLineLike ? d.x1 : Math.min(d.x1, d.x2);
      const y = isLineLike ? d.y1 : Math.min(d.y1, d.y2);
      const w = isLineLike ? d.x2 - d.x1 : Math.abs(d.x2 - d.x1);
      const h = isLineLike ? d.y2 - d.y1 : Math.abs(d.y2 - d.y1);

      if (Math.hypot(w, h) > 10) {
        const newId = createId('shp');
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: [
              ...prev.elements,
              {
                id: newId,
                kind: 'shape',
                shapeKind,
                x,
                y,
                w,
                h,
                strokeColor: penColor,
                fillColor: 'transparent',
                strokeWidth: Math.max(2, penSize),
                dashed: shapeKind === 'dashed-line',
                lineStyle:
                  shapeKind === 'dotted-line'
                    ? 'dotted'
                    : shapeKind === 'dashed-line'
                      ? 'dashed'
                      : 'solid',
                startArrow: shapeKind === 'double-arrow',
                endArrow: shapeKind === 'arrow' || shapeKind === 'double-arrow',
                ...(shapeKind === 'axes' ||
                shapeKind === 'quadrant-1' ||
                shapeKind === 'number-line'
                  ? { axesStep: axesDefaultStep }
                  : {}),
                ...(shapeKind === 'axes' || shapeKind === 'quadrant-1'
                  ? { axesShowGrid: axesDefaultShowGrid }
                  : {}),
                ...(shapeKind === 'parallel-lines'
                  ? {
                      showTransversal: defaultShowTransversal,
                      transversalAngle: defaultTransversalAngle,
                    }
                  : {}),
                ...(shapeKind === 'angle-acute'
                  ? {
                      angleMeasure: defaultAngleMeasure,
                      showAngleMeasure: defaultShowAngleMeasure,
                    }
                  : {}),
                ...(shapeKind === 'grid-box'
                  ? {
                      gridRows: defaultGridRows,
                      gridCols: defaultGridCols,
                    }
                  : {}),
                ...(shapeKind === 'fraction-bar'
                  ? {
                      fractionNum: defaultFractionNum,
                      fractionDen: defaultFractionDen,
                    }
                  : {}),
              },
            ],
          }),
          true,
        );
        onSelectElement(newId);
      }
      redrawCanvas();
      return;
    }

    const active = activeStrokesRef.current.get(e.pointerId);
    const erasePath = eraserPathRef.current.get(e.pointerId);
    eraserPathRef.current.delete(e.pointerId);
    if (!active) return;
    activeStrokesRef.current.delete(e.pointerId);

    // Handle Circle-to-Erase automatically whenever the Eraser draws a closed loop around strokes/objects
    if (active.isCircleLoop || active.isPalmErase) {
      const loopPts = active.isCircleLoop ? active.points : erasePath || [];
      const loopInfo = detectClosedLoop(loopPts);
      if (loopInfo.isClosed && (toolMode === 'eraser' || gestureSettings.circleToEraseEnabled)) {
        const curSlide = latestSlideRef.current;
        const poly = loopInfo.polygon.length >= 3 ? loopInfo.polygon : loopPts;
        const encircledStrokes = curSlide.strokes
          .filter((s) => doesStrokeIntersectPolygon(s.points, poly))
          .map((s) => s.id);
        const encircledElements = curSlide.elements
          .filter(
            (el) =>
              !el.locked &&
              doesBoxOverlapPolygon(el.x, el.y, el.w, el.h, poly, loopInfo.centroid),
          )
          .map((el) => el.id);

        if (encircledStrokes.length + encircledElements.length > 0) {
          setCircleCandidate({
            polygon: poly,
            centroid: loopInfo.centroid,
            strokeIds: encircledStrokes,
            elementIds: encircledElements,
          });
        }
      }
      redrawCanvas();
      return;
    }

    if (active.penType === 'laser') {
      laserStrokesRef.current.push({
        id: createId('lsr'),
        penType: 'laser',
        color: '#EF4444',
        width: 5,
        opacity: 1,
        points: active.points,
        createdAt: Date.now(),
      });
      redrawCanvas();
      return;
    }

    if (active.points.length < 2) {
      redrawCanvas();
      return;
    }

    if (gestureSettings.autoSnapShapes && toolMode === 'pen' && active.penType !== 'highlighter') {
      const snapped = recognizeGeometricShape(active.points);
      if (snapped.matched && snapped.shapeKind) {
        onChangeSlide(
          (prev) => ({
            ...prev,
            elements: [
              ...prev.elements,
              {
                id: createId('shp'),
                kind: 'shape',
                shapeKind: snapped.shapeKind!,
                x: snapped.x,
                y: snapped.y,
                w: snapped.w,
                h: snapped.h,
                strokeColor: active.color,
                fillColor: 'transparent',
                strokeWidth: Math.max(2, active.width),
                lineStyle: 'solid',
              },
            ],
          }),
          true,
        );
        redrawCanvas();
        return;
      }
    }

    const newStroke: Stroke = {
      id: createId('str'),
      penType: active.penType,
      color: active.color,
      width: active.width,
      opacity: active.opacity,
      points: active.points,
      createdAt: active.startedAt,
    };

    onChangeSlide(
      (prev) => ({
        ...prev,
        strokes: [...prev.strokes, newStroke],
      }),
      true,
    );
    redrawCanvas();
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextScale = Math.max(0.22, Math.min(3.0, viewport.scale * factor));
      const worldX = (mouseX - viewport.x) / viewport.scale;
      const worldY = (mouseY - viewport.y) / viewport.scale;
      onViewportChange(
        clampViewport({
          scale: nextScale,
          x: mouseX - worldX * nextScale,
          y: mouseY - worldY * nextScale,
        }),
      );
    } else {
      onViewportChange(
        clampViewport({
          ...viewport,
          x: viewport.x - e.deltaX,
          y: viewport.y - e.deltaY,
        }),
      );
    }
  };

  const updateElement = (id: string, patch: Partial<BoardElement>, pushUndo = true) => {
    onChangeSlide(
      (prev) => ({
        ...prev,
        elements: prev.elements.map((el) =>
          el.id === id ? ({ ...el, ...patch } as BoardElement) : el,
        ),
      }),
      pushUndo,
    );
  };

  const deleteElement = (id: string) => {
    onChangeSlide(
      (prev) => ({
        ...prev,
        elements: prev.elements.filter((el) => el.id !== id),
      }),
      true,
    );
    if (selectedElementId === id) onSelectElement(null);
  };

  const reorderElementLayer = (
    id: string,
    action: 'front' | 'back' | 'forward' | 'backward',
  ) => {
    onChangeSlide((prev) => {
      const idx = prev.elements.findIndex((el) => el.id === id);
      if (idx === -1) return prev;
      const next = [...prev.elements];
      if (action === 'front') {
        if (idx === next.length - 1) return prev;
        const [item] = next.splice(idx, 1);
        next.push(item);
      } else if (action === 'back') {
        if (idx === 0) return prev;
        const [item] = next.splice(idx, 1);
        next.unshift(item);
      } else if (action === 'forward') {
        if (idx >= next.length - 1) return prev;
        const [item] = next.splice(idx, 1);
        next.splice(idx + 1, 0, item);
      } else if (action === 'backward') {
        if (idx <= 0) return prev;
        const [item] = next.splice(idx, 1);
        next.splice(idx - 1, 0, item);
      }
      return { ...prev, elements: next };
    }, true);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (readOnly) return;
    const target = e.target as HTMLElement | null;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable) {
      return;
    }
    e.preventDefault();
    const containerRect = containerRef.current?.getBoundingClientRect();
    if (!containerRect) return;
    const worldPt = screenToWorld(e.clientX, e.clientY, true);
    const hitEl = findTopElementAtWorldPoint(worldPt);
    if (hitEl) {
      onSelectStrokes?.([]);
      onSelectElement(hitEl.id);
    }
    const hasTarget = Boolean(hitEl || selectedElementId);
    const menuW = 204;
    const menuH = hasTarget ? 360 : 120;
    const screenX = Math.max(8, Math.min(containerRect.width - menuW - 8, e.clientX - containerRect.left));
    const screenY = Math.max(8, Math.min(containerRect.height - menuH - 8, e.clientY - containerRect.top));
    setContextMenu({
      screenX,
      screenY,
      worldX: worldPt.x,
      worldY: worldPt.y,
      targetElId: hitEl ? hitEl.id : selectedElementId,
    });
  };

  const curtain = slide.curtain;
  const boardCursor = useMemo(
    () =>
      getBoardToolCursor({
        toolMode,
        penType,
        penColor: adaptColorForBoard(penColor, isDarkBoard),
        isDarkBoard,
        isPanning,
        spacePressed,
        readOnly,
      }),
    [toolMode, penType, penColor, isDarkBoard, isPanning, spacePressed, readOnly],
  );

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onContextMenu={handleContextMenu}
      onPointerLeave={() => {
        hoverWorldPtRef.current = null;
        if (toolMode === 'eraser') redrawCanvas();
      }}
      onWheel={handleWheel}
      style={{ cursor: boardCursor }}
      className="board-surface relative w-full h-full overflow-hidden touch-none select-none"
    >
      {/* Layer 1: Bounded Page Sheet & Math Grid Canvas */}
      <canvas ref={bgCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Layer 2: PDF or Image Background Asset clipped to 1280 x pageHeight */}
      {slide.backgroundAsset && (slide.backgroundType === 'pdf' || slide.backgroundType === 'image') && (
        <div
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: '0 0',
            width: PAGE_WIDTH,
            height: pageHeight,
          }}
          className="pointer-events-none absolute top-0 left-0 overflow-hidden"
        >
          <img
            src={slide.backgroundAsset}
            alt={slide.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain object-top"
          />
        </div>
      )}

      {/* Layer 3: Interactive World Elements */}
      <div
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          transformOrigin: '0 0',
          width: PAGE_WIDTH,
          height: pageHeight,
        }}
        className="pointer-events-none absolute top-0 left-0"
      >
        {slide.elements.map((el) => {
          const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);

          // For line shapes, compute normalized bounding box so negative w/h lines align accurately
          const boxLeft = isLine ? Math.min(el.x, el.x + el.w) : el.x;
          const boxTop = isLine ? Math.min(el.y, el.y + el.h) : el.y;
          const boxW = isLine ? Math.max(Math.abs(el.w), 16) : Math.abs(el.w);
          const boxH = isLine ? Math.max(Math.abs(el.h), 16) : Math.abs(el.h);

          const canInteractFrame = !readOnly && toolMode === 'select';
          const allowPointerEvents =
            toolMode === 'select' ||
            editingTextId === el.id ||
            (toolMode === 'text' && el.kind === 'text') ||
            (readOnly &&
              (el.kind === 'equation' ||
                el.kind === 'sorting' ||
                el.kind === 'reveal' ||
                el.kind === 'model3d' ||
                el.kind === 'graph' ||
                el.kind === 'table' ||
                el.kind === 'video' ||
                el.kind === 'audio' ||
                el.kind === 'webframe'));

          return (
            <div
              key={el.id}
              ref={(node) => {
                if (node) elementDomRefs.current.set(el.id, node);
                else elementDomRefs.current.delete(el.id);
              }}
              style={{
                left: boxLeft,
                top: boxTop,
                width: boxW,
                height: boxH,
                transform: !isLine && el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                transformOrigin: 'center center',
                pointerEvents: allowPointerEvents ? 'auto' : 'none',
              }}
              onPointerDown={(e) => {
                if (e.button === 2) return;
                setContextMenu(null);
                onStartCanvasInteraction?.();
                if (toolMode === 'text' && el.kind === 'text' && !readOnly) {
                  if (editingTextId === el.id) {
                    e.stopPropagation();
                    return;
                  }
                  setEditingTextId(null);
                  e.stopPropagation();
                  e.preventDefault();
                  onSelectStrokes?.([]);
                  onSelectElement(el.id);
                  if (!el.locked) {
                    beginElementMoveDrag(e, el);
                  }
                  return;
                }
                if (toolMode !== 'select' && e.pointerType === 'pen') return;
                if (toolMode === 'select' && !readOnly) {
                  if (editingTextId === el.id) {
                    e.stopPropagation();
                    return;
                  }
                  const targetEl = e.target as HTMLElement | null;
                  if (
                    targetEl?.closest(
                      'button, input, select, textarea, a, audio, video, [data-no-drag]',
                    )
                  ) {
                    e.stopPropagation();
                    onSelectElement(el.id);
                    return;
                  }
                  setEditingTextId(null);
                  e.stopPropagation();
                  onSelectStrokes?.([]);
                  onSelectElement(el.id);

                  if (!el.locked) {
                    beginElementMoveDrag(e, el);
                  }
                }
              }}
              className={`absolute group ${
                (canInteractFrame || (toolMode === 'text' && el.kind === 'text')) &&
                !el.locked &&
                editingTextId !== el.id
                  ? 'cursor-move touch-none select-none'
                  : ''
              }`}
            >
              {el.kind === 'shape' && <ShapeSvg shape={el} isDarkBoard={isDarkBoard} />}
              {el.kind === 'angle-label' && <AngleLabelSvg el={el} isDarkBoard={isDarkBoard} />}

              {el.kind === 'text' && (
                <div
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!readOnly) {
                      onSelectElement(el.id);
                      setEditingTextId(el.id);
                    }
                  }}
                  className="w-full h-full p-1.5"
                >
                  {editingTextId === el.id ? (
                    <textarea
                      ref={editingTextareaRef}
                      value={el.text}
                      placeholder="Type notes or math..."
                      onPointerDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          if (el.text.trim() === '' && !cleanedEmptyTextIdsRef.current.has(el.id)) {
                            cleanedEmptyTextIdsRef.current.add(el.id);
                            deleteElement(el.id);
                          }
                          setEditingTextId(null);
                        }
                      }}
                      onChange={(e) => {
                        const shouldPush = hasPushedTextUndoRef.current !== el.id;
                        if (shouldPush) hasPushedTextUndoRef.current = el.id;
                        updateElement(el.id, { text: e.target.value }, shouldPush);
                      }}
                      onBlur={() => {
                        if (el.text.trim() === '' && !cleanedEmptyTextIdsRef.current.has(el.id)) {
                          cleanedEmptyTextIdsRef.current.add(el.id);
                          deleteElement(el.id);
                        }
                        hasPushedTextUndoRef.current = null;
                        setEditingTextId(null);
                      }}
                      style={{
                        color: adaptColorForBoard(el.color, isDarkBoard),
                        fontSize: el.fontSize,
                        fontFamily: getTextFontCss(el.fontFamily),
                        textDecoration: el.underline ? 'underline' : undefined,
                        textAlign: el.align || 'left',
                      }}
                      className={`w-full h-full bg-white/95 dark:bg-slate-900/95 border-2 border-blue-600 rounded-md p-1.5 resize-none focus:outline-none shadow-sm ${
                        el.bold ? 'font-bold' : ''
                      } ${el.italic ? 'italic' : ''}`}
                    />
                  ) : (
                    <div
                      style={{
                        color: adaptColorForBoard(el.color, isDarkBoard),
                        fontSize: el.fontSize,
                        fontFamily: getTextFontCss(el.fontFamily),
                        textDecoration: el.underline ? 'underline' : undefined,
                        textAlign: el.align || 'left',
                        lineHeight: 1.3,
                      }}
                      className={`w-full h-full whitespace-pre-wrap break-words ${
                        el.bold ? 'font-bold' : ''
                      } ${el.italic ? 'italic' : ''}`}
                    >
                      {el.text || <span className="text-slate-400 italic">Click to edit text</span>}
                    </div>
                  )}
                </div>
              )}

              {el.kind === 'equation' && (
                <div className="w-full h-full bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 rounded-xl shadow-sm p-3.5 flex flex-col justify-between overflow-auto">
                  <div style={{ color: adaptColorForBoard(el.color, Boolean(darkMode)), fontSize: el.fontSize }}>
                    <MathRenderer latex={el.latex || el.plainText} />
                  </div>
                  {el.solution && (
                    <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          const nextShow = !el.showSolution;
                          const stepCount = el.steps?.length ?? 0;
                          const expandedHeight = Math.max(el.h, 155 + stepCount * 46);
                          updateElement(el.id, {
                            showSolution: nextShow,
                            ...(nextShow
                              ? { h: expandedHeight, w: Math.max(el.w, 400) }
                              : {}),
                          });
                        }}
                        className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {el.showSolution ? 'Hide Solution Steps' : 'Show Solution Steps'}
                      </button>
                      {el.showSolution && (
                        <div className="mt-2 text-sm text-slate-800 dark:text-slate-200 space-y-2">
                          <div className="font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1.5">
                            <RichMathText text={el.solution} preferMath />
                          </div>
                          {el.steps && el.steps.length > 0 && (
                            <ol className="space-y-1.5">
                              {el.steps.map((st, idx) => (
                                <li key={idx} className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                                  <span className="mt-1 w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <div className="flex-1 min-w-0">
                                    <RichMathText text={st} />
                                  </div>
                                </li>
                              ))}
                            </ol>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {el.kind === 'graph' && (
                <GraphWidget
                  element={el}
                  onUpdate={(patch) => updateElement(el.id, patch)}
                  interactive={canInteractFrame}
                />
              )}

              {el.kind === 'table' && (
                <DataTableWidget
                  element={el}
                  onUpdate={(patch) => updateElement(el.id, patch)}
                  onPlotPoints={onPlotPointsFromTable}
                  interactive={canInteractFrame}
                />
              )}

              {el.kind === 'model3d' && (
                <Model3DViewer
                  element={el}
                  onUpdate={(patch) => updateElement(el.id, patch)}
                  interactive={canInteractFrame}
                />
              )}

              {el.kind === 'sorting' && (
                <SortingGameWidget
                  element={el}
                  onUpdate={(patch) => updateElement(el.id, patch)}
                />
              )}

              {el.kind === 'reveal' && (
                <RevealCardWidget
                  element={el}
                  onUpdate={(patch) => updateElement(el.id, patch)}
                />
              )}

              {el.kind === 'image' && (
                <div className="w-full h-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm flex flex-col">
                  <img
                    src={el.src}
                    alt={el.caption || 'Slide figure'}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain pointer-events-none select-none"
                  />
                </div>
              )}

              {el.kind === 'video' && (
                <div className="w-full h-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 shadow-sm flex flex-col">
                  <div className="px-3 py-1.5 bg-slate-900 text-slate-100 text-xs font-medium truncate">
                    {el.title}
                  </div>
                  {isEmbeddableVideo(el.url) ? (
                    <iframe
                      src={toEmbedUrl(el.url)}
                      title={el.title}
                      className="flex-1 w-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={el.url}
                      controls
                      onPointerDown={(e) => e.stopPropagation()}
                      className="flex-1 w-full bg-black"
                    />
                  )}
                </div>
              )}

              {el.kind === 'audio' && (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-full h-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-sm p-3 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <span className="truncate">{el.title}</span>
                    {el.durationLabel && (
                      <span className="text-slate-400 font-mono-math">{el.durationLabel}</span>
                    )}
                  </div>
                  <audio src={el.src} controls className="w-full h-9" />
                </div>
              )}

              {el.kind === 'webframe' && (
                <div className="relative w-full h-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-md flex flex-col">
                  <div
                    className="px-2.5 py-1.5 bg-slate-900 text-white border-b border-slate-700 text-xs font-medium flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none"
                    title="Grab and drag to Left or Right margin to dock InkOver as a split window"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <GripHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate font-semibold">{el.title}</span>
                      {!readOnly && (
                        <span className="hidden sm:inline-block text-[10px] text-blue-300 bg-blue-950/80 border border-blue-700/60 rounded px-1.5 py-0.5 shrink-0">
                          Drag to margin
                        </span>
                      )}
                    </div>
                    {!readOnly && (
                      <div className="flex items-center gap-1 shrink-0" data-no-drag>
                        <button
                          type="button"
                          onClick={() =>
                            setInteractiveWebframeId((cur) => (cur === el.id ? null : el.id))
                          }
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                            interactiveWebframeId === el.id
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          }`}
                          title={
                            interactiveWebframeId === el.id
                              ? 'Switch to Grab & Move mode'
                              : 'Interact with embedded site inside slide'
                          }
                        >
                          <MousePointerClick className="w-3 h-3" />
                          <span>{interactiveWebframeId === el.id ? 'Active' : 'Interact'}</span>
                        </button>
                        {onDockWebframeToSide && (
                          <>
                            <button
                              type="button"
                              onClick={() => onDockWebframeToSide(el.id, el.url, el.title, 'left')}
                              className="p-1 bg-slate-800 hover:bg-[#155DFC] text-slate-200 hover:text-white rounded"
                              title="Dock InkOver to Left Margin"
                              aria-label="Dock InkOver to Left Margin"
                            >
                              <PanelLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDockWebframeToSide(el.id, el.url, el.title, 'right')}
                              className="p-1 bg-slate-800 hover:bg-[#155DFC] text-slate-200 hover:text-white rounded"
                              title="Dock InkOver to Right Margin"
                              aria-label="Dock InkOver to Right Margin"
                            >
                              <PanelRight className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="relative flex-1 w-full bg-white">
                    {(draggingWebframeId === el.id ||
                      (!readOnly && interactiveWebframeId !== el.id)) && (
                      <div className="absolute inset-0 z-10 bg-transparent" />
                    )}
                    <iframe
                      src={el.url}
                      title={el.title}
                      className={`w-full h-full border-0 bg-white ${
                        readOnly || (interactiveWebframeId === el.id && draggingWebframeId !== el.id)
                          ? 'pointer-events-auto'
                          : 'pointer-events-none'
                      }`}
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                    />
                  </div>
                </div>
              )}

            </div>
          );
        })}
      </div>

      {/* Layer 4: Top Live Ink Canvas (sits cleanly over images, shapes, graphs & webframes) */}
      <canvas ref={inkCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-10" />

      {/* Layer 5: Floating Page Controls (Element Move Grips, Selection Handles, Selected Ink Actions & Add Space Below) */}
      <div
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          transformOrigin: '0 0',
          width: PAGE_WIDTH,
          height: pageHeight,
        }}
        className="pointer-events-none absolute top-0 left-0 z-20"
      >
        {!readOnly &&
          slide.elements.map((el) => {
            const isSelected = selectedElementId === el.id;
            if (!isSelected) return null;

            const isLine = el.kind === 'shape' && isLineShapeKind(el.shapeKind);
            const boxLeft = isLine ? Math.min(el.x, el.x + el.w) : el.x;
            const boxTop = isLine ? Math.min(el.y, el.y + el.h) : el.y;
            const boxW = isLine ? Math.max(Math.abs(el.w), 16) : Math.abs(el.w);
            const boxH = isLine ? Math.max(Math.abs(el.h), 16) : Math.abs(el.h);

            const startRelX = isLine ? el.x - boxLeft : 0;
            const startRelY = isLine ? el.y - boxTop : 0;
            const endRelX = isLine ? el.x + el.w - boxLeft : 0;
            const endRelY = isLine ? el.y + el.h - boxTop : 0;
            const lineMidX = (startRelX + endRelX) / 2;
            const lineMidY = (startRelY + endRelY) / 2;

            return (
              <div
                key={`overlay_${el.id}`}
                ref={(node) => {
                  if (node) elementOverlayDomRefs.current.set(el.id, node);
                  else elementOverlayDomRefs.current.delete(el.id);
                }}
                style={{
                  left: boxLeft,
                  top: boxTop,
                  width: boxW,
                  height: boxH,
                  transform: !isLine && el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                  transformOrigin: 'center center',
                }}
                className="pointer-events-none absolute"
              >
                {/* Direct Move Grip: shown only when selected so unselected items stay clean */}
                {isSelected && !el.locked && editingTextId !== el.id && (
                  <button
                    type="button"
                    aria-label={`Move ${getElementKindLabel(el)}`}
                    style={
                      isLine
                        ? { left: lineMidX, top: lineMidY, transform: 'translate(-50%, -50%)' }
                        : { left: -12, top: -12 }
                    }
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      e.preventDefault();
                      setContextMenu(null);
                      onStartCanvasInteraction?.();
                      setEditingTextId(null);
                      onSelectStrokes?.([]);
                      onSelectElement(el.id);
                      beginElementMoveDrag(e, el);
                    }}
                    onDoubleClick={(e) => {
                      if (el.kind === 'text') {
                        e.stopPropagation();
                        onSelectElement(el.id);
                        setEditingTextId(el.id);
                      }
                    }}
                    title={`Drag to move ${getElementKindLabel(el).toLowerCase()}`}
                    className="pointer-events-auto absolute w-6 h-6 rounded-full flex items-center justify-center bg-blue-600 text-white border border-white shadow-md z-30 transition-transform hover:scale-105 cursor-move touch-none"
                  >
                    <Move className="w-3.5 h-3.5" />
                  </button>
                )}

                {isSelected && (
                  <>
                    {/* Selection Ring (omitted for line shapes so only endpoint circles appear) */}
                    {!isLine && (
                      <div className="pointer-events-none absolute inset-0 ring-2 ring-blue-600 rounded-lg" />
                    )}

                    {/* Perimeter Edge Drag Strips (leaves box interior open for drawing ink) */}
                    {!el.locked && !isLine && editingTextId !== el.id && (
                      <>
                        <div
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            setContextMenu(null);
                            onStartCanvasInteraction?.();
                            beginElementMoveDrag(e, el);
                          }}
                          title="Drag border to move"
                          className="pointer-events-auto absolute -top-1.5 left-3 right-3 h-3 cursor-move touch-none"
                        />
                        <div
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            setContextMenu(null);
                            onStartCanvasInteraction?.();
                            beginElementMoveDrag(e, el);
                          }}
                          title="Drag border to move"
                          className="pointer-events-auto absolute -bottom-1.5 left-3 right-3 h-3 cursor-move touch-none"
                        />
                        <div
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            setContextMenu(null);
                            onStartCanvasInteraction?.();
                            beginElementMoveDrag(e, el);
                          }}
                          title="Drag border to move"
                          className="pointer-events-auto absolute top-3 bottom-3 -left-1.5 w-3 cursor-move touch-none"
                        />
                        <div
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            setContextMenu(null);
                            onStartCanvasInteraction?.();
                            beginElementMoveDrag(e, el);
                          }}
                          title="Drag border to move"
                          className="pointer-events-auto absolute top-3 bottom-3 -right-1.5 w-3 cursor-move touch-none"
                        />
                      </>
                    )}

                    {/* Floating Selection Action Bar */}
                    <div
                      onPointerDown={(e) => e.stopPropagation()}
                      className="pointer-events-auto absolute -top-11 right-0 flex items-center gap-1 bg-slate-900 text-white rounded-xl px-2 py-1 shadow-md text-xs z-30 border border-slate-700/80 whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => copyElementById(el.id)}
                        className="px-2 py-1 hover:bg-slate-700 rounded-lg inline-flex items-center gap-1 font-medium"
                        title="Copy (Ctrl+C)"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateElementById(el.id)}
                        className="p-1.5 hover:bg-slate-700 rounded-lg"
                        title="Duplicate (Ctrl+D)"
                      >
                        <CopyPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateElement(el.id, { locked: !el.locked })}
                        className="p-1.5 hover:bg-slate-700 rounded-lg"
                        title={el.locked ? 'Unlock' : 'Lock position'}
                      >
                        {el.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteElement(el.id)}
                        className="p-1.5 hover:bg-red-600 rounded-lg"
                        title="Delete element"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTextId(null);
                          onSelectElement(null);
                        }}
                        className="p-1.5 hover:bg-slate-700 rounded-lg text-slate-300"
                        title="Done (Esc)"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Line-Specific Start & End Endpoint Handles */}
                    {!el.locked && isLine && (
                      <>
                        <button
                          type="button"
                          aria-label="Drag line start point"
                          style={{ left: startRelX, top: startRelY, transform: 'translate(-50%, -50%)' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                            const wPt = screenToWorld(e.clientX, e.clientY, false);
                            dragElRef.current = {
                              id: el.id,
                              mode: 'line-start',
                              startWorldX: wPt.x,
                              startWorldY: wPt.y,
                              origX: el.x,
                              origY: el.y,
                              origW: el.w,
                              origH: el.h,
                              origRot: 0,
                            };
                          }}
                          className="pointer-events-auto absolute w-6 h-6 rounded-full bg-white border-2 border-blue-700 shadow-md cursor-crosshair z-30"
                          title="Drag to adjust start endpoint & orientation"
                        />
                        <button
                          type="button"
                          aria-label="Drag line end point"
                          style={{ left: endRelX, top: endRelY, transform: 'translate(-50%, -50%)' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                            const wPt = screenToWorld(e.clientX, e.clientY, false);
                            dragElRef.current = {
                              id: el.id,
                              mode: 'line-end',
                              startWorldX: wPt.x,
                              startWorldY: wPt.y,
                              origX: el.x,
                              origY: el.y,
                              origW: el.w,
                              origH: el.h,
                              origRot: 0,
                            };
                          }}
                          className="pointer-events-auto absolute w-6 h-6 rounded-full bg-blue-700 border-2 border-white shadow-md cursor-crosshair z-30"
                          title="Drag to adjust end length & orientation"
                        />
                      </>
                    )}

                    {/* Independent Vertex / Control-Point Handles for Shapes */}
                    {!el.locked && el.kind === 'shape' && !isLine && (() => {
                      const controlHandles = getShapeControlHandles(el);
                      if (controlHandles.length === 0) return null;
                      const boxCx = boxLeft + boxW / 2;
                      const boxCy = boxTop + boxH / 2;
                      return controlHandles.map((ch) => {
                        const unrot = rotatePointAround(
                          ch.x,
                          ch.y,
                          boxCx,
                          boxCy,
                          el.rotation ? -el.rotation : 0,
                        );
                        const relX = unrot.x - boxLeft;
                        const relY = unrot.y - boxTop;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            aria-label={ch.label || `Drag vertex ${ch.index + 1}`}
                            style={{
                              left: relX,
                              top: relY,
                              transform: 'translate(-50%, -50%)',
                            }}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              hasPushedDragUndoRef.current = false;
                              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                              const wPt = screenToWorld(e.clientX, e.clientY, false);
                              dragElRef.current = {
                                id: el.id,
                                mode: 'shape-vertex',
                                startWorldX: wPt.x,
                                startWorldY: wPt.y,
                                origX: el.x,
                                origY: el.y,
                                origW: el.w,
                                origH: el.h,
                                origRot: el.rotation || 0,
                                shapeHandle: ch,
                                origShapeSnapshot: JSON.parse(JSON.stringify(el)) as ShapeElement,
                              };
                            }}
                            title={ch.label ? `Drag ${ch.label.toLowerCase()}` : 'Drag vertex independently'}
                            className="pointer-events-auto absolute w-4.5 h-4.5 rounded-full bg-amber-400 border-2 border-slate-900 shadow-md cursor-grab active:cursor-grabbing hover:scale-125 transition-transform z-30 touch-none"
                          />
                        );
                      });
                    })()}

                    {/* Angle Label Badge Offset Nudge Handle */}
                    {!el.locked && el.kind === 'angle-label' && (() => {
                      const vis = computeAngleLabelVisual(el);
                      return (
                        <button
                          type="button"
                          aria-label="Reposition angle label text"
                          style={{
                            left: vis.labelX - boxLeft,
                            top: vis.labelY - boxTop,
                            transform: 'translate(-50%, -50%)',
                          }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            hasPushedDragUndoRef.current = false;
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                            const wPt = screenToWorld(e.clientX, e.clientY, false);
                            dragElRef.current = {
                              id: el.id,
                              mode: 'angle-label-offset',
                              startWorldX: wPt.x,
                              startWorldY: wPt.y,
                              origX: el.x,
                              origY: el.y,
                              origW: el.w,
                              origH: el.h,
                              origRot: 0,
                              origOffsetX: el.labelOffsetX ?? 0,
                              origOffsetY: el.labelOffsetY ?? 0,
                            };
                          }}
                          title="Drag to nudge label position"
                          className="pointer-events-auto absolute w-7 h-7 rounded-full border-2 border-dashed border-blue-500 bg-blue-500/10 hover:bg-blue-500/20 cursor-move z-30 touch-none"
                        />
                      );
                    })()}

                    {/* 2D Shape Rotation Handle + Text Width/Height Handles + Corner Handle */}
                    {!el.locked && !isLine && el.kind !== 'angle-label' && editingTextId !== el.id && (
                      <>
                        {el.kind === 'shape' && (
                          <div className="pointer-events-auto absolute -top-11 left-1/2 -translate-x-1/2 flex flex-col items-center z-30">
                            <button
                              type="button"
                              aria-label="Rotate shape"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                hasPushedDragUndoRef.current = false;
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                const wPt = screenToWorld(e.clientX, e.clientY, false);
                                dragElRef.current = {
                                  id: el.id,
                                  mode: 'rotate',
                                  startWorldX: wPt.x,
                                  startWorldY: wPt.y,
                                  origX: el.x,
                                  origY: el.y,
                                  origW: el.w,
                                  origH: el.h,
                                  origRot: el.rotation || 0,
                                };
                              }}
                              className="w-8 h-8 rounded-full bg-white border-2 border-blue-700 text-blue-700 shadow-md flex items-center justify-center cursor-grab active:cursor-grabbing"
                              title="Drag to rotate (hold Shift for 15° snap)"
                            >
                              <RotateCw className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {el.kind === 'text' && (
                          <>
                            <button
                              type="button"
                              aria-label="Resize text box width"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                hasPushedDragUndoRef.current = false;
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                const wPt = screenToWorld(e.clientX, e.clientY, false);
                                dragElRef.current = {
                                  id: el.id,
                                  mode: 'resize-w',
                                  startWorldX: wPt.x,
                                  startWorldY: wPt.y,
                                  origX: el.x,
                                  origY: el.y,
                                  origW: el.w,
                                  origH: el.h,
                                  origRot: el.rotation || 0,
                                  origFontSize: el.fontSize,
                                };
                              }}
                              className="pointer-events-auto absolute top-1/2 right-0 translate-x-1/2 -translate-y-1/2 w-5 h-8 flex items-center justify-center cursor-ew-resize z-30 group"
                              title="Drag right edge to resize text box width"
                            >
                              <span className="w-[3px] h-4 rounded-full bg-white border border-blue-600 shadow-xs group-hover:w-1 group-hover:h-5 group-hover:bg-blue-600 transition-all" />
                            </button>
                            <button
                              type="button"
                              aria-label="Resize text box height"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                hasPushedDragUndoRef.current = false;
                                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                                const wPt = screenToWorld(e.clientX, e.clientY, false);
                                dragElRef.current = {
                                  id: el.id,
                                  mode: 'resize-h',
                                  startWorldX: wPt.x,
                                  startWorldY: wPt.y,
                                  origX: el.x,
                                  origY: el.y,
                                  origW: el.w,
                                  origH: el.h,
                                  origRot: el.rotation || 0,
                                  origFontSize: el.fontSize,
                                };
                              }}
                              className="pointer-events-auto absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-8 h-5 flex items-center justify-center cursor-ns-resize z-30 group"
                              title="Drag bottom edge to resize text box height"
                            >
                              <span className="h-[3px] w-4 rounded-full bg-white border border-blue-600 shadow-xs group-hover:h-1 group-hover:w-5 group-hover:bg-blue-600 transition-all" />
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          aria-label={el.kind === 'text' ? 'Drag corner to scale text' : 'Drag corner to scale'}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            hasPushedDragUndoRef.current = false;
                            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                            const wPt = screenToWorld(e.clientX, e.clientY, false);
                            dragElRef.current = {
                              id: el.id,
                              mode: el.kind === 'text' ? 'text-scale-corner' : 'resize',
                              startWorldX: wPt.x,
                              startWorldY: wPt.y,
                              origX: el.x,
                              origY: el.y,
                              origW: el.w,
                              origH: el.h,
                              origRot: el.rotation || 0,
                              origFontSize: el.kind === 'text' ? el.fontSize : undefined,
                            };
                          }}
                          title={
                            el.kind === 'text'
                              ? 'Drag corner to scale text'
                              : 'Drag corner to scale'
                          }
                          className="pointer-events-auto absolute bottom-0 right-0 translate-x-1/2 translate-y-1/2 w-6 h-6 flex items-center justify-center cursor-nwse-resize z-30 group"
                        >
                          <span className="w-3 h-3 rounded-[3px] bg-white border-2 border-blue-600 shadow-sm group-hover:scale-115 group-hover:bg-blue-600 transition-all" />
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
        {(() => {
          if (selectedStrokeIds.length === 0) return null;
          const pts = slide.strokes
            .filter((s) => selectedStrokeIds.includes(s.id))
            .flatMap((s) => s.points);
          if (pts.length === 0) return null;
          const b = getStrokeBounds(pts);
          return (
            <div
              ref={strokeToolbarRef}
              style={{
                left: b.cx,
                top: Math.max(12, b.minY - 58),
                transform: 'translateX(-50%)',
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute z-30 flex items-center gap-2 bg-slate-900 text-white rounded-xl shadow-xl px-2.5 py-1.5 border border-slate-700 whitespace-nowrap"
            >
              <span className="text-xs font-medium text-slate-300 px-1">
                {selectedStrokeIds.length} stroke{selectedStrokeIds.length === 1 ? '' : 's'} · Drag box to move
              </span>
              <button
                type="button"
                onClick={() => {
                  const idSet = new Set(selectedStrokeIds);
                  onChangeSlide(
                    (prev) => ({
                      ...prev,
                      strokes: prev.strokes.filter((s) => !idSet.has(s.id)),
                    }),
                    true,
                  );
                  onSelectStrokes?.([]);
                }}
                className="p-1.5 hover:bg-red-600 rounded-lg text-slate-200"
                title="Delete selected ink"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onSelectStrokes?.([])}
                className="p-1.5 hover:bg-slate-700 rounded-lg text-slate-300"
                title="Clear selection"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })()}
        {circleCandidate && (
          <div
            style={{
              left: circleCandidate.centroid.x,
              top: circleCandidate.centroid.y,
              transform: 'translate(-50%, -50%)',
            }}
            className="pointer-events-auto absolute z-30 flex items-center gap-1.5"
          >
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                executeCircleErase(circleCandidate);
              }}
              onClick={(e) => {
                if (e.detail === 0) executeCircleErase(circleCandidate);
              }}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold rounded-xl shadow-lg inline-flex items-center gap-2 whitespace-nowrap transition-transform active:scale-95"
            >
              <Eraser className="w-4 h-4" />
              Tap to Erase ({circleCandidate.strokeIds.length + circleCandidate.elementIds.length})
            </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setCircleCandidate(null);
                }}
                onClick={(e) => {
                  if (e.detail === 0) setCircleCandidate(null);
                }}
                className="p-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 rounded-xl shadow hover:bg-slate-50 dark:hover:bg-slate-700 text-sm"
                title="Keep items"
              >
                <Check className="w-4 h-4" />
              </button>
            </div>
          )}

        {!readOnly && (
          <div
            style={{
              top: pageHeight + 16,
              left: PAGE_WIDTH / 2,
              transform: 'translateX(-50%)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute flex items-center gap-2.5 whitespace-nowrap"
          >
            <button
              type="button"
              onClick={() => {
                const nextH = Math.min(5000, pageHeight + 360);
                onChangeSlide((prev) => ({ ...prev, canvasHeight: nextH }), true);
                const container = containerRef.current;
                if (container) {
                  const ch = container.clientHeight;
                  const targetY = Math.min(viewport.y, ch - nextH * viewport.scale - 72);
                  onViewportChange(clampViewport({ ...viewport, y: targetY }));
                }
              }}
              className="px-5 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-blue-600 dark:hover:border-blue-500 hover:text-blue-700 dark:hover:text-blue-400 text-slate-800 dark:text-slate-200 text-sm font-semibold rounded-xl shadow-sm inline-flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Space Below (+360px)
            </button>
            {pageHeight > DEFAULT_PAGE_HEIGHT && (
              <button
                type="button"
                onClick={() =>
                  onChangeSlide(
                    (prev) => ({
                      ...prev,
                      canvasHeight: Math.max(DEFAULT_PAGE_HEIGHT, pageHeight - 360),
                    }),
                    true,
                  )
                }
                className="px-4 py-2.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-sm font-medium rounded-xl shadow-sm"
              >
                Trim Bottom ({PAGE_WIDTH} × {pageHeight})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Layer 6: Hidden-Reveal Screen Shade Curtain */}
      {curtain?.enabled && (
        <div
          style={{
            ...(curtain.edge === 'top' && { top: 0, left: 0, right: 0, height: `${curtain.coverage}%` }),
            ...(curtain.edge === 'bottom' && { bottom: 0, left: 0, right: 0, height: `${curtain.coverage}%` }),
            ...(curtain.edge === 'left' && { top: 0, bottom: 0, left: 0, width: `${curtain.coverage}%` }),
            ...(curtain.edge === 'right' && { top: 0, bottom: 0, right: 0, width: `${curtain.coverage}%` }),
          }}
          className="absolute z-30 bg-slate-900/95 border-slate-700 flex items-center justify-center shadow-lg"
        >
          <div className="text-center px-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Screen Shade Active
            </p>
            <p className="text-sm text-slate-200 mt-1">
              Drag the handle to reveal the solution step by step
            </p>
            {!readOnly && (
              <div className="mt-3 flex items-center justify-center gap-2">
                {(['top', 'bottom', 'left', 'right'] as const).map((edge) => (
                  <button
                    key={edge}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() =>
                      onChangeSlide((prev) => ({
                        ...prev,
                        curtain: { enabled: true, edge, coverage: curtain.coverage },
                      }))
                    }
                    className={`px-2 py-1 text-[11px] rounded capitalize ${
                      curtain.edge === edge
                        ? 'bg-sky-600 text-white'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {edge}
                  </button>
                ))}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() =>
                    onChangeSlide((prev) => ({
                      ...prev,
                      curtain: { ...curtain, enabled: false },
                    }))
                  }
                  className="px-2.5 py-1 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white rounded font-medium"
                >
                  Reveal All
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Drag screen shade"
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              curtainDragRef.current = {
                edge: curtain.edge,
                startPos: curtain.edge === 'top' || curtain.edge === 'bottom' ? e.clientY : e.clientX,
                origCoverage: curtain.coverage,
              };
            }}
            className={`absolute bg-sky-500 hover:bg-sky-400 text-white rounded-lg shadow flex items-center justify-center ${
              curtain.edge === 'top'
                ? '-bottom-4 left-1/2 -translate-x-1/2 w-20 h-9 cursor-ns-resize'
                : curtain.edge === 'bottom'
                  ? '-top-4 left-1/2 -translate-x-1/2 w-20 h-9 cursor-ns-resize'
                  : curtain.edge === 'left'
                    ? '-right-4 top-1/2 -translate-y-1/2 w-9 h-20 cursor-ew-resize'
                    : '-left-4 top-1/2 -translate-y-1/2 w-9 h-20 cursor-ew-resize'
            }`}
          >
            <GripHorizontal
              className={`w-5 h-5 ${
                curtain.edge === 'left' || curtain.edge === 'right' ? 'rotate-90' : ''
              }`}
            />
          </button>
        </div>
      )}

      {/* Floating Clipboard Paste Pill (supports mouse/touch paste across slides) */}
      {!readOnly && copiedEntry && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5 bg-slate-900/95 text-white border border-slate-700/80 rounded-xl shadow-lg px-2 py-1.5 text-xs backdrop-blur-sm"
        >
          {justCopiedFeedback && (
            <span className="px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white font-semibold inline-flex items-center gap-1">
              <Check className="w-3 h-3" />
              Copied
            </span>
          )}
          <button
            type="button"
            onClick={() => pasteCopiedElement()}
            className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
            title={`Paste ${getElementKindLabel(copiedEntry.element)} (Ctrl+V)`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Paste {getElementKindLabel(copiedEntry.element)}
          </button>
          <button
            type="button"
            onClick={clearCopiedElement}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title="Clear clipboard"
            aria-label="Clear clipboard"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Right-Click Canvas Context Menu */}
      {!readOnly && contextMenu && (() => {
        const targetEl = contextMenu.targetElId
          ? slide.elements.find((item) => item.id === contextMenu.targetElId) ?? null
          : null;
        const targetIdx = targetEl
          ? slide.elements.findIndex((item) => item.id === targetEl.id)
          : -1;
        const canMoveUp = targetIdx !== -1 && targetIdx < slide.elements.length - 1;
        const canMoveDown = targetIdx > 0;
        return (
          <div
            style={{ left: contextMenu.screenX, top: contextMenu.screenY }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-40 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 text-xs text-slate-700 dark:text-slate-200"
          >
            {targetEl && (
              <>
                {targetEl.kind === 'text' && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectElement(targetEl.id);
                      setEditingTextId(targetEl.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-500" />
                    Edit Text
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    copyElementById(targetEl.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 font-medium"
                >
                  <span className="inline-flex items-center gap-2">
                    <Copy className="w-3.5 h-3.5 text-slate-500" />
                    Copy {getElementKindLabel(targetEl)}
                  </span>
                  <span className="text-[10px] text-slate-400">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    duplicateElementById(targetEl.id);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 font-medium"
                >
                  <span className="inline-flex items-center gap-2">
                    <CopyPlus className="w-3.5 h-3.5 text-slate-500" />
                    Duplicate
                  </span>
                  <span className="text-[10px] text-slate-400">Ctrl+D</span>
                </button>

                <div className="my-1 border-t border-slate-200 dark:border-slate-700" />
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={() => {
                    reorderElementLayer(targetEl.id, 'front');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ArrowUpToLine className="w-3.5 h-3.5 text-slate-500" />
                  Bring to Front
                </button>
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={() => {
                    reorderElementLayer(targetEl.id, 'forward');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ArrowUp className="w-3.5 h-3.5 text-slate-500" />
                  Move Up
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => {
                    reorderElementLayer(targetEl.id, 'backward');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ArrowDown className="w-3.5 h-3.5 text-slate-500" />
                  Move Down
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => {
                    reorderElementLayer(targetEl.id, 'back');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium disabled:opacity-40 disabled:pointer-events-none"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5 text-slate-500" />
                  Send to Back
                </button>
                <div className="my-1 border-t border-slate-200 dark:border-slate-700" />

                <button
                  type="button"
                  onClick={() => {
                    updateElement(targetEl.id, { locked: !targetEl.locked });
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 font-medium"
                >
                  {targetEl.locked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-slate-500" />
                      Unlock
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                      Lock Position
                    </>
                  )}
                </button>
                {!targetEl.locked && (
                  <button
                    type="button"
                    onClick={() => {
                      deleteElement(targetEl.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-red-50 dark:hover:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center gap-2 font-medium"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </>
            )}
            {copiedEntry && (
              <>
                {targetEl && <div className="my-1 border-t border-slate-200 dark:border-slate-700" />}
                <button
                  type="button"
                  onClick={() => {
                    pasteCopiedElement({ x: contextMenu.worldX, y: contextMenu.worldY });
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-blue-50 dark:hover:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-between gap-2 font-semibold"
                >
                  <span className="inline-flex items-center gap-2">
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste {getElementKindLabel(copiedEntry.element)} Here
                  </span>
                  <span className="text-[10px] opacity-70">Ctrl+V</span>
                </button>
              </>
            )}
            {!targetEl && !copiedEntry && (
              <div className="px-3 py-1.5 text-slate-400 italic">
                Select an object or text box to copy
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

function ShapeSvg({
  shape,
  isDarkBoard = false,
}: {
  shape: Extract<BoardElement, { kind: 'shape' }>;
  isDarkBoard?: boolean;
}) {
  const strokeCol = adaptColorForBoard(shape.strokeColor, isDarkBoard);
  const resolvedFill = resolveShapeFill(shape.fillColor, shape.fillOpacity, isDarkBoard);
  const fillCol = resolvedFill.color;
  const fillOp = resolvedFill.opacity;
  const isLine = isLineShapeKind(shape.shapeKind);
  const dash =
    shape.lineStyle === 'dotted'
      ? '2 6'
      : shape.lineStyle === 'dashed' || shape.dashed || shape.shapeKind === 'dashed-line'
        ? '8 6'
        : undefined;

  if (isLine) {
    const w = Math.max(Math.abs(shape.w), 16);
    const h = Math.max(Math.abs(shape.h), 16);
    const boxLeft = Math.min(shape.x, shape.x + shape.w);
    const boxTop = Math.min(shape.y, shape.y + shape.h);
    const x1 = shape.x - boxLeft;
    const y1 = shape.y - boxTop;
    const x2 = shape.x + shape.w - boxLeft;
    const y2 = shape.y + shape.h - boxTop;
    const showStart = shape.startArrow ?? shape.shapeKind === 'double-arrow';
    const showEnd = shape.endArrow ?? (shape.shapeKind === 'arrow' || shape.shapeKind === 'double-arrow');
    const startMarkerId = `arrow_s_${shape.id}`;
    const endMarkerId = `arrow_e_${shape.id}`;

    return (
      <svg width={w} height={h} style={{ overflow: 'visible' }}>
        <defs>
          <marker
            id={endMarkerId}
            markerWidth="10"
            markerHeight="10"
            refX="7"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L0,6 L8,3 z" fill={strokeCol} />
          </marker>
          <marker
            id={startMarkerId}
            markerWidth="10"
            markerHeight="10"
            refX="7"
            refY="3"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L0,6 L8,3 z" fill={strokeCol} />
          </marker>
        </defs>
        <line
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={strokeCol}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={dash}
          strokeLinecap="round"
          markerEnd={showEnd ? `url(#${endMarkerId})` : undefined}
          markerStart={showStart ? `url(#${startMarkerId})` : undefined}
        />
      </svg>
    );
  }

  const w = Math.max(Math.abs(shape.w), 2);
  const h = Math.max(Math.abs(shape.h), 2);

  return (
    <svg width={w} height={h} className="overflow-visible">
      {shape.shapeKind === 'rect' && (
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          rx={4}
          fill={fillCol}
          fillOpacity={fillOp}
          stroke={strokeCol}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={dash}
        />
      )}
      {shape.shapeKind === 'rounded-rect' && (
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          rx={Math.min(24, Math.min(w, h) * 0.28)}
          fill={fillCol}
          fillOpacity={fillOp}
          stroke={strokeCol}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={dash}
        />
      )}
      {shape.shapeKind === 'circle' && (
        <ellipse
          cx={w / 2}
          cy={h / 2}
          rx={w / 2}
          ry={h / 2}
          fill={fillCol}
          fillOpacity={fillOp}
          stroke={strokeCol}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={dash}
        />
      )}
      {shape.shapeKind === 'semicircle' && (
        <path
          d={`M 0,${h} A ${w / 2} ${h} 0 0 1 ${w},${h} Z`}
          fill={fillCol}
          fillOpacity={fillOp}
          stroke={strokeCol}
          strokeWidth={shape.strokeWidth}
          strokeDasharray={dash}
          strokeLinejoin="round"
        />
      )}
      {shape.shapeKind === 'triangle' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 3
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : `${w / 2},0 0,${h} ${w},${h}`;
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'right-triangle' && (() => {
        const verts = getShapeVerticesLocal('right-triangle', w, h, shape.vertices) || [
          { x: 0, y: 0 },
          { x: 0, y: h },
          { x: w, y: h },
        ];
        const ptsStr = verts.map((p) => `${p.x},${p.y}`).join(' ');
        const u1x = verts[0].x - verts[1].x;
        const u1y = verts[0].y - verts[1].y;
        const u2x = verts[2].x - verts[1].x;
        const u2y = verts[2].y - verts[1].y;
        const l1 = Math.hypot(u1x, u1y);
        const l2 = Math.hypot(u2x, u2y);
        const isRight =
          l1 > 6 && l2 > 6 && Math.abs((u1x * u2x + u1y * u2y) / (l1 * l2)) < 0.025;
        const m = isRight ? Math.min(14, l1 * 0.25, l2 * 0.25) : 0;
        const n1x = l1 > 0 ? (u1x / l1) * m : 0;
        const n1y = l1 > 0 ? (u1y / l1) * m : 0;
        const n2x = l2 > 0 ? (u2x / l2) * m : 0;
        const n2y = l2 > 0 ? (u2y / l2) * m : 0;
        return (
          <g>
            <polygon
              points={ptsStr}
              fill={fillCol}
              fillOpacity={fillOp}
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
              strokeLinejoin="round"
            />
            {isRight && (
              <polyline
                points={`${verts[1].x + n1x},${verts[1].y + n1y} ${verts[1].x + n1x + n2x},${verts[1].y + n1y + n2y} ${verts[1].x + n2x},${verts[1].y + n2y}`}
                fill="none"
                stroke={strokeCol}
                strokeWidth={Math.max(1.5, shape.strokeWidth * 0.7)}
              />
            )}
          </g>
        );
      })()}
      {shape.shapeKind === 'diamond' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 4
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : `${w / 2},0 ${w},${h / 2} ${w / 2},${h} 0,${h / 2}`;
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'parallelogram' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 4
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : `${w * 0.22},0 ${w},0 ${w * 0.78},${h} 0,${h}`;
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'trapezoid' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 4
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : `${w * 0.2},0 ${w * 0.8},0 ${w},${h} 0,${h}`;
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'pentagon' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 5
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : getRegularPolygonVertices(5, w, h).map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'hexagon' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 6
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : getRegularPolygonVertices(6, w, h).map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'octagon' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 8
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : getRegularPolygonVertices(8, w, h, Math.PI / 8).map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'star' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 10
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : getStarVertices(5, w, h, 0.42).map((p) => `${p.x},${p.y}`).join(' ');
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'cross-plus' && (() => {
        const a = w / 3;
        const b = h / 3;
        const pts = `${a},0 ${2 * a},0 ${2 * a},${b} ${w},${b} ${w},${2 * b} ${2 * a},${2 * b} ${2 * a},${h} ${a},${h} ${a},${2 * b} 0,${2 * b} 0,${b} ${a},${b}`;
        return (
          <polygon
            points={pts}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'speech-bubble' && (() => {
        const tipX = shape.tailTip ? shape.tailTip.x * w : w * 0.18;
        const tipY = shape.tailTip ? shape.tailTip.y * h : h;
        const bodyH = h * 0.78;
        const r = Math.min(14, Math.min(w, bodyH) * 0.25);
        const attachCenter = Math.max(r + 14, Math.min(w - r - 14, tipX + w * 0.08));
        const tailRight = Math.min(w - r - 2, attachCenter + Math.max(10, w * 0.09));
        const tailLeft = Math.max(r + 2, attachCenter - Math.max(10, w * 0.07));
        const d = [
          `M ${r},0`,
          `L ${w - r},0`,
          `Q ${w},0 ${w},${r}`,
          `L ${w},${bodyH - r}`,
          `Q ${w},${bodyH} ${w - r},${bodyH}`,
          `L ${tailRight},${bodyH}`,
          `L ${tipX},${tipY}`,
          `L ${tailLeft},${bodyH}`,
          `L ${r},${bodyH}`,
          `Q 0,${bodyH} 0,${bodyH - r}`,
          `L 0,${r}`,
          `Q 0,0 ${r},0`,
          'Z',
        ].join(' ');
        return (
          <path
            d={d}
            fill={fillCol}
            fillOpacity={fillOp}
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'brace-left' && (() => {
        const mx = w * 0.55;
        const r = Math.min(14, w * 0.35, h * 0.18);
        const d = [
          `M ${w},2`,
          `Q ${mx},2 ${mx},${r + 2}`,
          `L ${mx},${h / 2 - r}`,
          `Q ${mx},${h / 2} 2,${h / 2}`,
          `Q ${mx},${h / 2} ${mx},${h / 2 + r}`,
          `L ${mx},${h - r - 2}`,
          `Q ${mx},${h - 2} ${w},${h - 2}`,
        ].join(' ');
        return (
          <path
            d={d}
            fill="none"
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'grid-box' && (() => {
        const rows = Math.max(1, Math.min(12, Math.round(shape.gridRows ?? 3)));
        const cols = Math.max(1, Math.min(12, Math.round(shape.gridCols ?? 3)));
        return (
          <g
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
          >
            <rect
              x={0}
              y={0}
              width={w}
              height={h}
              fill={fillCol}
              fillOpacity={fillOp}
            />
            {Array.from({ length: cols - 1 }, (_, idx) => {
              const xPos = (w * (idx + 1)) / cols;
              return <line key={`gc-${idx}`} x1={xPos} y1={0} x2={xPos} y2={h} />;
            })}
            {Array.from({ length: rows - 1 }, (_, idx) => {
              const yPos = (h * (idx + 1)) / rows;
              return <line key={`gr-${idx}`} x1={0} y1={yPos} x2={w} y2={yPos} />;
            })}
          </g>
        );
      })()}
      {shape.shapeKind === 'fraction-bar' && (() => {
        const den = Math.max(1, Math.min(16, Math.round(shape.fractionDen ?? 4)));
        const num = Math.max(0, Math.min(den, Math.round(shape.fractionNum ?? 1)));
        const hasCustomFill = fillOp > 0 && fillCol !== 'transparent';
        const shadedFill = hasCustomFill ? fillCol : strokeCol;
        const shadedOpacity = hasCustomFill ? fillOp : 0.26;
        return (
          <g
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
          >
            {num > 0 && (
              <rect
                x={0}
                y={0}
                width={(w * num) / den}
                height={h}
                fill={shadedFill}
                fillOpacity={shadedOpacity}
                stroke="none"
              />
            )}
            <rect x={0} y={0} width={w} height={h} fill="none" />
            {Array.from({ length: den - 1 }, (_, idx) => {
              const xPos = (w * (idx + 1)) / den;
              return <line key={`fb-${idx}`} x1={xPos} y1={0} x2={xPos} y2={h} />;
            })}
          </g>
        );
      })()}
      {shape.shapeKind === 'perpendicular' && (() => {
        const verts = shape.vertices && shape.vertices.length >= 4
          ? shape.vertices.map((p) => ({ x: p.x * w, y: p.y * h }))
          : null;
        if (verts) {
          const [p0, p1, p2, p3] = verts;
          const bdx = p2.x - p1.x;
          const bdy = p2.y - p1.y;
          const sdx = p3.x - p1.x;
          const sdy = p3.y - p1.y;
          const bl = Math.hypot(bdx, bdy);
          const sl = Math.hypot(sdx, sdy);
          const isPerp =
            bl > 6 && sl > 6 && Math.abs((bdx * sdx + bdy * sdy) / (bl * sl)) < 0.05;
          const sq = isPerp ? Math.min(14, bl * 0.35, sl * 0.35) : 0;
          const u1x = bl > 0 ? (bdx / bl) * sq : 0;
          const u1y = bl > 0 ? (bdy / bl) * sq : 0;
          const u2x = sl > 0 ? (sdx / sl) * sq : 0;
          const u2y = sl > 0 ? (sdy / sl) * sq : 0;
          return (
            <g fill="none" stroke={strokeCol} strokeLinecap="round" strokeLinejoin="round">
              <polyline
                points={`${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`}
                strokeWidth={shape.strokeWidth}
                strokeDasharray={dash}
              />
              <line
                x1={p1.x}
                y1={p1.y}
                x2={p3.x}
                y2={p3.y}
                strokeWidth={shape.strokeWidth}
                strokeDasharray={dash}
              />
              {isPerp && (
                <polyline
                  points={`${p1.x + u2x},${p1.y + u2y} ${p1.x + u1x + u2x},${p1.y + u1y + u2y} ${p1.x + u1x},${p1.y + u1y}`}
                  strokeWidth={Math.max(1.5, shape.strokeWidth * 0.7)}
                />
              )}
            </g>
          );
        }
        const baseY = h - 4;
        const cx = w / 2;
        const sq = Math.min(14, w * 0.2, h * 0.25);
        return (
          <g fill="none" stroke={strokeCol} strokeLinecap="round">
            <line
              x1={0}
              y1={baseY}
              x2={w}
              y2={baseY}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <line
              x1={cx}
              y1={4}
              x2={cx}
              y2={baseY}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <polyline
              points={`${cx},${baseY - sq} ${cx + sq},${baseY - sq} ${cx + sq},${baseY}`}
              strokeWidth={Math.max(1.5, shape.strokeWidth * 0.7)}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'parallel-lines' && (() => {
        const y1 = h * 0.28;
        const y2 = h * 0.72;
        const showTrans = shape.showTransversal ?? false;
        const transAngle = shape.transversalAngle ?? 65;
        const mx = showTrans ? w * 0.16 : w / 2;
        const seg = showTrans ? computeTransversalSegment(w, h, transAngle) : null;
        const headLen = Math.max(7, Math.min(11, shape.strokeWidth * 2.4 + 2));
        const ang = seg ? Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1) : 0;
        const rev = ang + Math.PI;
        return (
          <g fill="none" stroke={strokeCol} strokeLinecap="round">
            <line
              x1={0}
              y1={y1}
              x2={w}
              y2={y1}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <line
              x1={0}
              y1={y2}
              x2={w}
              y2={y2}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <polyline
              points={`${mx - 6},${y1 - 5} ${mx + 2},${y1} ${mx - 6},${y1 + 5}`}
              strokeWidth={Math.max(1.5, shape.strokeWidth * 0.75)}
              strokeLinejoin="round"
            />
            <polyline
              points={`${mx - 6},${y2 - 5} ${mx + 2},${y2} ${mx - 6},${y2 + 5}`}
              strokeWidth={Math.max(1.5, shape.strokeWidth * 0.75)}
              strokeLinejoin="round"
            />
            {seg && (
              <g>
                <line
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  strokeWidth={shape.strokeWidth}
                  strokeDasharray={dash}
                />
                <polygon
                  points={`${seg.x2},${seg.y2} ${seg.x2 - headLen * Math.cos(ang - Math.PI / 6)},${seg.y2 - headLen * Math.sin(ang - Math.PI / 6)} ${seg.x2 - headLen * Math.cos(ang + Math.PI / 6)},${seg.y2 - headLen * Math.sin(ang + Math.PI / 6)}`}
                  fill={strokeCol}
                  stroke="none"
                />
                <polygon
                  points={`${seg.x1},${seg.y1} ${seg.x1 - headLen * Math.cos(rev - Math.PI / 6)},${seg.y1 - headLen * Math.sin(rev - Math.PI / 6)} ${seg.x1 - headLen * Math.cos(rev + Math.PI / 6)},${seg.y1 - headLen * Math.sin(rev + Math.PI / 6)}`}
                  fill={strokeCol}
                  stroke="none"
                />
              </g>
            )}
          </g>
        );
      })()}
      {shape.shapeKind === 'angle-acute' && (() => {
        const showLabel = shape.showAngleMeasure ?? true;
        const labelColor = isDarkBoard ? '#E2E8F0' : '#1E293B';
        if (shape.anglePoints) {
          const g = computeAngleFromThreePoints(
            { x: shape.anglePoints[0].x * w, y: shape.anglePoints[0].y * h },
            { x: shape.anglePoints[1].x * w, y: shape.anglePoints[1].y * h },
            { x: shape.anglePoints[2].x * w, y: shape.anglePoints[2].y * h },
          );
          return (
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeLinecap="round">
              <polyline
                points={`${g.p2x},${g.p2y} ${g.vx},${g.vy} ${g.p1x},${g.p1y}`}
                strokeDasharray={dash}
                strokeLinejoin="round"
              />
              {g.isRightAngle ? (
                <polyline
                  points={`${g.sqP1.x},${g.sqP1.y} ${g.sqCorner.x},${g.sqCorner.y} ${g.sqP2.x},${g.sqP2.y}`}
                  strokeWidth={Math.max(1.5, shape.strokeWidth * 0.75)}
                />
              ) : (
                <path
                  d={`M ${g.arcStartX},${g.arcStartY} A ${g.arcR} ${g.arcR} 0 ${g.largeArc ? 1 : 0} 1 ${g.arcEndX},${g.arcEndY}`}
                />
              )}
              {showLabel && w >= 32 && h >= 32 && (
                <text
                  x={g.labelX}
                  y={g.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  fontWeight={600}
                  fill={labelColor}
                  stroke="none"
                  className="font-mono-math select-none"
                >
                  {g.labelText}
                </text>
              )}
            </g>
          );
        }
        const g = computeAngleGeometry(w, h, shape.angleMeasure ?? 45);
        const sq = Math.min(16, g.arcR);
        return (
          <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeLinecap="round">
            <polyline
              points={`${g.p2x},${g.p2y} ${g.vx},${g.vy} ${g.p1x},${g.p1y}`}
              strokeDasharray={dash}
              strokeLinejoin="round"
            />
            {g.isRightAngle ? (
              <polyline
                points={`${g.vx},${g.vy - sq} ${g.vx + sq},${g.vy - sq} ${g.vx + sq},${g.vy}`}
                strokeWidth={Math.max(1.5, shape.strokeWidth * 0.75)}
              />
            ) : (
              <path
                d={`M ${g.arcStartX},${g.arcStartY} A ${g.arcR} ${g.arcR} 0 ${g.largeArc ? 1 : 0} 0 ${g.arcEndX},${g.arcEndY}`}
              />
            )}
            {showLabel && w >= 48 && h >= 40 && (
              <text
                x={g.labelX}
                y={g.labelY}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={12}
                fontWeight={600}
                fill={labelColor}
                stroke="none"
                className="font-mono-math select-none"
              >
                {g.labelText}
              </text>
            )}
          </g>
        );
      })()}
      {shape.shapeKind === 'venn-2' && (() => {
        const r = Math.min(w * 0.33, h * 0.48);
        const ry = Math.min(r, h / 2);
        const cy = h / 2;
        return (
          <g>
            <ellipse
              cx={w * 0.35}
              cy={cy}
              rx={r}
              ry={ry}
              fill={fillCol}
              fillOpacity={fillOp}
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <ellipse
              cx={w * 0.65}
              cy={cy}
              rx={r}
              ry={ry}
              fill={fillCol}
              fillOpacity={fillOp}
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'parabola' && (() => {
        if (shape.vertices && shape.vertices.length >= 3) {
          const p0 = { x: shape.vertices[0].x * w, y: shape.vertices[0].y * h };
          const v = { x: shape.vertices[1].x * w, y: shape.vertices[1].y * h };
          const p2 = { x: shape.vertices[2].x * w, y: shape.vertices[2].y * h };
          const ctrlX = 2 * v.x - 0.5 * (p0.x + p2.x);
          const ctrlY = 2 * v.y - 0.5 * (p0.y + p2.y);
          return (
            <g fill="none" stroke={strokeCol} strokeLinecap="round">
              <line
                x1={v.x}
                y1={0}
                x2={v.x}
                y2={h}
                strokeWidth={Math.max(1.2, shape.strokeWidth * 0.6)}
                strokeDasharray="4 4"
                opacity={0.55}
              />
              <path
                d={`M ${p0.x},${p0.y} Q ${ctrlX},${ctrlY} ${p2.x},${p2.y}`}
                strokeWidth={shape.strokeWidth}
                strokeDasharray={dash}
              />
            </g>
          );
        }
        return (
          <g fill="none" stroke={strokeCol} strokeLinecap="round">
            <line
              x1={w / 2}
              y1={0}
              x2={w / 2}
              y2={h}
              strokeWidth={Math.max(1.2, shape.strokeWidth * 0.6)}
              strokeDasharray="4 4"
              opacity={0.55}
            />
            <path
              d={`M 4,4 Q ${w / 2},${h * 1.92} ${w - 4},4`}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'abs-v' && (() => {
        const pts = shape.vertices && shape.vertices.length >= 3
          ? shape.vertices.map((p) => `${p.x * w},${p.y * h}`).join(' ')
          : `4,4 ${w / 2},${h - 4} ${w - 4},4`;
        return (
          <polyline
            points={pts}
            fill="none"
            stroke={strokeCol}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })()}
      {shape.shapeKind === 'sine-wave' && (() => {
        const cy = h / 2;
        const amp = h * 0.42;
        const steps = 40;
        const pts: string[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push(`${t * w},${cy - Math.sin(t * Math.PI * 2) * amp}`);
        }
        return (
          <g fill="none" stroke={strokeCol} strokeLinecap="round">
            <line
              x1={0}
              y1={cy}
              x2={w}
              y2={cy}
              strokeWidth={Math.max(1.2, shape.strokeWidth * 0.6)}
              strokeDasharray="4 4"
              opacity={0.45}
            />
            <polyline
              points={pts.join(' ')}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
              strokeLinejoin="round"
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'cos-wave' && (() => {
        const cy = h / 2;
        const amp = h * 0.42;
        const steps = 40;
        const pts: string[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push(`${t * w},${cy - Math.cos(t * Math.PI * 2) * amp}`);
        }
        return (
          <g fill="none" stroke={strokeCol} strokeLinecap="round">
            <line
              x1={0}
              y1={cy}
              x2={w}
              y2={cy}
              strokeWidth={Math.max(1.2, shape.strokeWidth * 0.6)}
              strokeDasharray="4 4"
              opacity={0.45}
            />
            <polyline
              points={pts.join(' ')}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
              strokeLinejoin="round"
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'cube' && (() => {
        const dx = w * 0.24;
        const dy = h * 0.24;
        const fw = w - dx;
        const fh = h - dy;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            {fillOp > 0 && fillCol !== 'transparent' && (
              <polygon
                points={`0,${dy} ${dx},0 ${w},0 ${w},${fh} ${fw},${h} 0,${h}`}
                fill={fillCol}
                fillOpacity={fillOp}
                stroke="none"
              />
            )}
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <rect x={0} y={dy} width={fw} height={fh} />
              <polyline points={`0,${dy} ${dx},0 ${w},0 ${w},${fh} ${fw},${h}`} />
              <line x1={fw} y1={dy} x2={w} y2={0} />
            </g>
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray="4 4" opacity={0.55}>
              <polyline points={`${dx},0 ${dx},${fh} 0,${h}`} />
              <line x1={dx} y1={fh} x2={w} y2={fh} />
            </g>
          </g>
        );
      })()}
      {shape.shapeKind === 'cylinder' && (() => {
        const erx = w / 2;
        const ery = Math.min(20, h * 0.16);
        const topCy = ery;
        const botCy = h - ery;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            {fillOp > 0 && fillCol !== 'transparent' && (
              <path
                d={`M 0,${topCy} A ${erx} ${ery} 0 0 1 ${w},${topCy} L ${w},${botCy} A ${erx} ${ery} 0 0 1 0,${botCy} Z`}
                fill={fillCol}
                fillOpacity={fillOp}
                stroke="none"
              />
            )}
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <ellipse cx={erx} cy={topCy} rx={erx} ry={ery} />
              <line x1={0} y1={topCy} x2={0} y2={botCy} />
              <line x1={w} y1={topCy} x2={w} y2={botCy} />
              <path d={`M 0,${botCy} A ${erx} ${ery} 0 0 0 ${w},${botCy}`} />
            </g>
            <path
              d={`M 0,${botCy} A ${erx} ${ery} 0 0 1 ${w},${botCy}`}
              fill="none"
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray="4 4"
              opacity={0.55}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'cone' && (() => {
        const erx = w / 2;
        const ery = Math.min(20, h * 0.16);
        const botCy = h - ery;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            {fillOp > 0 && fillCol !== 'transparent' && (
              <path
                d={`M ${erx},0 L ${w},${botCy} A ${erx} ${ery} 0 0 1 0,${botCy} Z`}
                fill={fillCol}
                fillOpacity={fillOp}
                stroke="none"
              />
            )}
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <line x1={erx} y1={0} x2={0} y2={botCy} />
              <line x1={erx} y1={0} x2={w} y2={botCy} />
              <path d={`M 0,${botCy} A ${erx} ${ery} 0 0 0 ${w},${botCy}`} />
            </g>
            <path
              d={`M 0,${botCy} A ${erx} ${ery} 0 0 1 ${w},${botCy}`}
              fill="none"
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray="4 4"
              opacity={0.55}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'sphere' && (() => {
        const erx = w / 2;
        const ery = h / 2;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            <ellipse
              cx={erx}
              cy={ery}
              rx={erx}
              ry={ery}
              fill={fillCol}
              fillOpacity={fillOp}
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <path
              d={`M 0,${ery} A ${erx} ${ery * 0.3} 0 0 0 ${w},${ery}`}
              fill="none"
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
            />
            <path
              d={`M 0,${ery} A ${erx} ${ery * 0.3} 0 0 1 ${w},${ery}`}
              fill="none"
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray="4 4"
              opacity={0.55}
            />
          </g>
        );
      })()}
      {shape.shapeKind === 'pyramid' && (() => {
        const ax = w * 0.5;
        const ay = 0;
        const p1 = `${0},${h * 0.84}`;
        const p2 = `${w * 0.68},${h}`;
        const p3 = `${w},${h * 0.72}`;
        const p4x = w * 0.32;
        const p4y = h * 0.58;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            {fillOp > 0 && fillCol !== 'transparent' && (
              <polygon
                points={`${ax},${ay} ${p1} ${p2} ${p3}`}
                fill={fillCol}
                fillOpacity={fillOp}
                stroke="none"
              />
            )}
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <polygon points={`${ax},${ay} ${p1} ${p2} ${p3}`} />
              <line x1={ax} y1={ay} x2={w * 0.68} y2={h} />
            </g>
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray="4 4" opacity={0.55}>
              <line x1={ax} y1={ay} x2={p4x} y2={p4y} />
              <polyline points={`${p1} ${p4x},${p4y} ${p3}`} />
            </g>
          </g>
        );
      })()}
      {shape.shapeKind === 'triangular-prism' && (() => {
        const fTop = `${w * 0.28},${h * 0.24}`;
        const fLeft = `0,${h}`;
        const fRight = `${w * 0.58},${h}`;
        const bTop = `${w * 0.7},0`;
        const bLeftX = w * 0.42;
        const bLeftY = h * 0.76;
        const bRight = `${w},${h * 0.76}`;
        return (
          <g strokeLinejoin="round" strokeLinecap="round">
            {fillOp > 0 && fillCol !== 'transparent' && (
              <polygon
                points={`${fLeft} ${fTop} ${bTop} ${bRight} ${fRight}`}
                fill={fillCol}
                fillOpacity={fillOp}
                stroke="none"
              />
            )}
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <polygon points={`${fTop} ${fLeft} ${fRight}`} />
              <polyline points={`${fTop} ${bTop} ${bRight} ${fRight}`} />
            </g>
            <g fill="none" stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray="4 4" opacity={0.55}>
              <polyline points={`${bTop} ${bLeftX},${bLeftY} ${bRight}`} />
              <line x1={0} y1={h} x2={bLeftX} y2={bLeftY} />
            </g>
          </g>
        );
      })()}
      {shape.shapeKind === 'axes' && (() => {
        const axes = computeAxesGeometry(w, h, shape.axesStep ?? 1);
        const showGrid = shape.axesShowGrid ?? true;
        const labelColor = isDarkBoard ? '#E2E8F0' : '#1E293B';
        const gridStroke = isDarkBoard ? 'rgba(226, 232, 240, 0.16)' : 'rgba(15, 23, 42, 0.13)';
        const arrowLen = Math.max(7, Math.min(12, shape.strokeWidth * 2.5 + 3));
        const arrowHalf = arrowLen * 0.45;
        return (
          <g>
            {showGrid && axes.tickSpacing > 0 && (
              <g stroke={gridStroke} strokeWidth={1} pointerEvents="none">
                {axes.xTicks.map((t) => (
                  <line key={`gx-${t.index}`} x1={t.pos} y1={0} x2={t.pos} y2={h} />
                ))}
                {axes.yTicks.map((t) => (
                  <line key={`gy-${t.index}`} x1={0} y1={t.pos} x2={w} y2={t.pos} />
                ))}
              </g>
            )}
            <g stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <line x1={0} y1={axes.cy} x2={w} y2={axes.cy} />
              <line x1={axes.cx} y1={0} x2={axes.cx} y2={h} />
            </g>
            <g fill={strokeCol}>
              <polygon points={`${w},${axes.cy} ${w - arrowLen},${axes.cy - arrowHalf} ${w - arrowLen},${axes.cy + arrowHalf}`} />
              <polygon points={`0,${axes.cy} ${arrowLen},${axes.cy - arrowHalf} ${arrowLen},${axes.cy + arrowHalf}`} />
              <polygon points={`${axes.cx},0 ${axes.cx - arrowHalf},${arrowLen} ${axes.cx + arrowHalf},${arrowLen}`} />
              <polygon points={`${axes.cx},${h} ${axes.cx - arrowHalf},${h - arrowLen} ${axes.cx + arrowHalf},${h - arrowLen}`} />
            </g>
            {axes.tickSpacing > 0 && (
              <g>
                {axes.xTicks.map((t) => (
                  <g key={`xt-${t.index}`}>
                    <line
                      x1={t.pos}
                      y1={axes.cy - 4}
                      x2={t.pos}
                      y2={axes.cy + 4}
                      stroke={strokeCol}
                      strokeWidth={Math.max(1.2, shape.strokeWidth * 0.65)}
                    />
                    {t.showLabel && (
                      <text
                        x={t.pos}
                        y={axes.cy + 14}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={600}
                        fill={labelColor}
                        className="font-mono-math select-none"
                      >
                        {t.label}
                      </text>
                    )}
                  </g>
                ))}
                {axes.yTicks.map((t) => (
                  <g key={`yt-${t.index}`}>
                    <line
                      x1={axes.cx - 4}
                      y1={t.pos}
                      x2={axes.cx + 4}
                      y2={t.pos}
                      stroke={strokeCol}
                      strokeWidth={Math.max(1.2, shape.strokeWidth * 0.65)}
                    />
                    {t.showLabel && (
                      <text
                        x={axes.cx - 7}
                        y={t.pos}
                        textAnchor="end"
                        dominantBaseline="central"
                        fontSize={10}
                        fontWeight={600}
                        fill={labelColor}
                        className="font-mono-math select-none"
                      >
                        {t.label}
                      </text>
                    )}
                  </g>
                ))}
              </g>
            )}
            {w >= 48 && h >= 48 && (
              <g fill={labelColor} className="select-none">
                <text
                  x={w - 8}
                  y={axes.cy - 9}
                  textAnchor="end"
                  fontSize={13}
                  fontWeight={700}
                  fontStyle="italic"
                  fontFamily="'Fraunces', Georgia, serif"
                >
                  x
                </text>
                <text
                  x={axes.cx + 10}
                  y={13}
                  textAnchor="start"
                  fontSize={13}
                  fontWeight={700}
                  fontStyle="italic"
                  fontFamily="'Fraunces', Georgia, serif"
                >
                  y
                </text>
              </g>
            )}
          </g>
        );
      })()}
      {shape.shapeKind === 'quadrant-1' && (() => {
        const q = computeQuadrant1Geometry(w, h, shape.axesStep ?? 1);
        const showGrid = shape.axesShowGrid ?? true;
        const labelColor = isDarkBoard ? '#E2E8F0' : '#1E293B';
        const gridStroke = isDarkBoard ? 'rgba(226, 232, 240, 0.16)' : 'rgba(15, 23, 42, 0.13)';
        const arrowLen = Math.max(7, Math.min(12, shape.strokeWidth * 2.5 + 3));
        const arrowHalf = arrowLen * 0.45;
        return (
          <g>
            {showGrid && q.tickSpacing > 0 && (
              <g stroke={gridStroke} strokeWidth={1} pointerEvents="none">
                {q.xTicks.map((t) => (
                  <line key={`qgx-${t.index}`} x1={t.pos} y1={0} x2={t.pos} y2={q.oy} />
                ))}
                {q.yTicks.map((t) => (
                  <line key={`qgy-${t.index}`} x1={q.ox} y1={t.pos} x2={w} y2={t.pos} />
                ))}
              </g>
            )}
            <g stroke={strokeCol} strokeWidth={shape.strokeWidth} strokeDasharray={dash}>
              <line x1={q.ox} y1={q.oy} x2={w} y2={q.oy} />
              <line x1={q.ox} y1={q.oy} x2={q.ox} y2={0} />
            </g>
            <g fill={strokeCol}>
              <polygon points={`${w},${q.oy} ${w - arrowLen},${q.oy - arrowHalf} ${w - arrowLen},${q.oy + arrowHalf}`} />
              <polygon points={`${q.ox},0 ${q.ox - arrowHalf},${arrowLen} ${q.ox + arrowHalf},${arrowLen}`} />
            </g>
            {q.tickSpacing > 0 && (
              <g>
                {q.xTicks.map((t) => (
                  <g key={`qxt-${t.index}`}>
                    <line
                      x1={t.pos}
                      y1={q.oy - 4}
                      x2={t.pos}
                      y2={q.oy + 4}
                      stroke={strokeCol}
                      strokeWidth={Math.max(1.2, shape.strokeWidth * 0.65)}
                    />
                    {t.showLabel && (
                      <text
                        x={t.pos}
                        y={q.oy + 14}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={600}
                        fill={labelColor}
                        className="font-mono-math select-none"
                      >
                        {t.label}
                      </text>
                    )}
                  </g>
                ))}
                {q.yTicks.map((t) => (
                  <g key={`qyt-${t.index}`}>
                    <line
                      x1={q.ox - 4}
                      y1={t.pos}
                      x2={q.ox + 4}
                      y2={t.pos}
                      stroke={strokeCol}
                      strokeWidth={Math.max(1.2, shape.strokeWidth * 0.65)}
                    />
                    {t.showLabel && (
                      <text
                        x={q.ox - 7}
                        y={t.pos}
                        textAnchor="end"
                        dominantBaseline="central"
                        fontSize={10}
                        fontWeight={600}
                        fill={labelColor}
                        className="font-mono-math select-none"
                      >
                        {t.label}
                      </text>
                    )}
                  </g>
                ))}
                <text
                  x={q.ox - 6}
                  y={q.oy + 12}
                  textAnchor="end"
                  fontSize={10}
                  fontWeight={600}
                  fill={labelColor}
                  className="font-mono-math select-none"
                >
                  0
                </text>
              </g>
            )}
            {w >= 54 && h >= 54 && (
              <g fill={labelColor} className="select-none">
                <text
                  x={w - 8}
                  y={q.oy - 9}
                  textAnchor="end"
                  fontSize={13}
                  fontWeight={700}
                  fontStyle="italic"
                  fontFamily="'Fraunces', Georgia, serif"
                >
                  x
                </text>
                <text
                  x={q.ox + 10}
                  y={13}
                  textAnchor="start"
                  fontSize={13}
                  fontWeight={700}
                  fontStyle="italic"
                  fontFamily="'Fraunces', Georgia, serif"
                >
                  y
                </text>
              </g>
            )}
          </g>
        );
      })()}
      {shape.shapeKind === 'number-line' && (() => {
        const nl = computeNumberLineGeometry(w, h, shape.axesStep ?? 1);
        const labelColor = isDarkBoard ? '#E2E8F0' : '#1E293B';
        const arrowLen = Math.max(7, Math.min(12, shape.strokeWidth * 2.5 + 3));
        const arrowHalf = arrowLen * 0.45;
        return (
          <g>
            <line
              x1={0}
              y1={nl.cy}
              x2={w}
              y2={nl.cy}
              stroke={strokeCol}
              strokeWidth={shape.strokeWidth}
              strokeDasharray={dash}
            />
            <g fill={strokeCol}>
              <polygon points={`${w},${nl.cy} ${w - arrowLen},${nl.cy - arrowHalf} ${w - arrowLen},${nl.cy + arrowHalf}`} />
              <polygon points={`0,${nl.cy} ${arrowLen},${nl.cy - arrowHalf} ${arrowLen},${nl.cy + arrowHalf}`} />
            </g>
            {nl.tickSpacing > 0 && (
              <g>
                {nl.ticks.map((t) => {
                  const tickH = t.index === 0 ? 7 : 4.5;
                  return (
                    <g key={`nl-${t.index}`}>
                      <line
                        x1={t.pos}
                        y1={nl.cy - tickH}
                        x2={t.pos}
                        y2={nl.cy + tickH}
                        stroke={strokeCol}
                        strokeWidth={Math.max(1.2, shape.strokeWidth * 0.65)}
                      />
                      {t.showLabel && (
                        <text
                          x={t.pos}
                          y={nl.cy + 18}
                          textAnchor="middle"
                          fontSize={10}
                          fontWeight={600}
                          fill={labelColor}
                          className="font-mono-math select-none"
                        >
                          {t.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        );
      })()}
    </svg>
  );
}

function AngleLabelSvg({
  el,
  isDarkBoard = false,
}: {
  el: AngleLabelElement;
  isDarkBoard?: boolean;
}) {
  const drawColor = adaptColorForBoard(el.color || '#155DFC', isDarkBoard);
  const visual = computeAngleLabelVisual(el);
  const w = Math.max(24, Math.abs(el.w));
  const h = Math.max(24, Math.abs(el.h));
  const lvx = el.vx - el.x;
  const lvy = el.vy - el.y;
  const llx = visual.labelX - el.x;
  const lly = visual.labelY - el.y;
  const estCharW = el.fontSize * 0.64;
  const bw = Math.max(22, visual.labelText.length * estCharW + 12);
  const bh = el.fontSize * 1.25 + 6;

  return (
    <svg width={w} height={h} style={{ overflow: 'visible' }}>
      {el.showArc &&
        (visual.isRightAngle ? (
          <polyline
            points={`${visual.sqP1.x - el.x},${visual.sqP1.y - el.y} ${visual.sqCorner.x - el.x},${visual.sqCorner.y - el.y} ${visual.sqP2.x - el.x},${visual.sqP2.y - el.y}`}
            fill="none"
            stroke={drawColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          visual.arcRadii.map((r, idx) => (
            <path
              key={idx}
              d={buildAngleLabelSvgArcPath(lvx, lvy, r, el.startAngleRad, el.sweepRad)}
              fill="none"
              stroke={drawColor}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          ))
        ))}
      {el.showHalo !== false && (
        <rect
          x={llx - bw / 2}
          y={lly - bh / 2}
          width={bw}
          height={bh}
          rx={5}
          fill={isDarkBoard ? 'rgba(15, 23, 42, 0.86)' : 'rgba(255, 255, 255, 0.88)'}
        />
      )}
      <text
        x={llx}
        y={lly}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={el.fontSize}
        fontWeight={700}
        fill={drawColor}
        className="font-mono-math select-none"
      >
        {visual.labelText}
      </text>
    </svg>
  );
}

function drawPageGrid(
  ctx: CanvasRenderingContext2D,
  type: Slide['backgroundType'],
  pageW: number,
  pageH: number,
  scale: number,
  isDarkBoard = false,
) {
  if (type === 'blank' || type === 'pdf' || type === 'image') return;

  ctx.save();
  if (type === 'grid' || type === 'coordinate') {
    const step = 40;
    ctx.strokeStyle = isDarkBoard ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)';
    ctx.lineWidth = 1 / scale;

    ctx.beginPath();
    for (let x = step; x < pageW; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, pageH);
    }
    for (let y = step; y < pageH; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(pageW, y);
    }
    ctx.stroke();

    if (type === 'coordinate') {
      const originX = pageW / 2;
      const originY = 360;
      ctx.strokeStyle = isDarkBoard ? 'rgba(226, 232, 240, 0.65)' : 'rgba(71, 85, 105, 0.72)';
      ctx.lineWidth = 2 / scale;
      ctx.beginPath();
      ctx.moveTo(0, originY);
      ctx.lineTo(pageW, originY);
      ctx.moveTo(originX, 0);
      ctx.lineTo(originX, pageH);
      ctx.stroke();
    }
  } else if (type === 'lined') {
    const step = 36;
    ctx.strokeStyle = isDarkBoard ? 'rgba(147, 197, 253, 0.24)' : 'rgba(59, 130, 246, 0.20)';
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let y = step; y < pageH; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(pageW, y);
    }
    ctx.stroke();
  } else if (type === 'isometric') {
    const step = 36;
    ctx.fillStyle = isDarkBoard ? 'rgba(255, 255, 255, 0.28)' : 'rgba(100, 116, 139, 0.35)';
    for (let y = 24; y < pageH; y += step) {
      const offset = (Math.round(y / step) % 2) * (step / 2);
      for (let x = 24 + offset; x < pageW; x += step) {
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
  } else if (type === 'polar') {
    const cx = pageW / 2;
    const cy = 360;
    ctx.strokeStyle = isDarkBoard ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)';
    ctx.lineWidth = 1 / scale;
    for (let r = 48; r <= 820; r += 48) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < 12; a++) {
      const rad = (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * 900, cy + Math.sin(rad) * 900);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawShapePreview(
  ctx: CanvasRenderingContext2D,
  kind: ShapeKind,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  size: number,
  isDarkBoard = false,
  axesStep = 1,
  axesShowGrid = true,
  extra?: {
    showTransversal?: boolean;
    transversalAngle?: number;
    angleMeasure?: number;
    showAngleMeasure?: boolean;
    gridRows?: number;
    gridCols?: number;
    fractionNum?: number;
    fractionDen?: number;
  },
) {
  drawShapeOnCanvas2D(ctx, {
    kind,
    x,
    y,
    w,
    h,
    strokeColor: color,
    strokeWidth: Math.max(2, size),
    lineStyle: kind === 'dotted-line' ? 'dotted' : kind === 'dashed-line' ? 'dashed' : 'solid',
    dashed: kind === 'dashed-line',
    startArrow: kind === 'double-arrow',
    endArrow: kind === 'arrow' || kind === 'double-arrow',
    isDarkBoard,
    axesStep,
    axesShowGrid,
    showTransversal: extra?.showTransversal,
    transversalAngle: extra?.transversalAngle,
    angleMeasure: extra?.angleMeasure,
    showAngleMeasure: extra?.showAngleMeasure,
    gridRows: extra?.gridRows,
    gridCols: extra?.gridCols,
    fractionNum: extra?.fractionNum,
    fractionDen: extra?.fractionDen,
  });
}

function isEmbeddableVideo(url: string): boolean {
  return /youtube\.com|youtu\.be|vimeo\.com/i.test(url);
}

function toEmbedUrl(url: string): string {
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  const vmMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vmMatch) return `https://player.vimeo.com/video/${vmMatch[1]}`;
  return url;
}
