export type ToolMode =
  | 'select'
  | 'pan'
  | 'pen'
  | 'eraser'
  | 'shape'
  | 'text'
  | 'laser'
  | 'angle-label';

export type PenType = 'ballpoint' | 'calligraphy' | 'highlighter' | 'chalk';

export type ShapeKind =
  | 'line'
  | 'arrow'
  | 'double-arrow'
  | 'dashed-line'
  | 'dotted-line'
  | 'perpendicular'
  | 'parallel-lines'
  | 'angle-acute'
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'semicircle'
  | 'right-triangle'
  | 'triangle'
  | 'diamond'
  | 'parallelogram'
  | 'trapezoid'
  | 'pentagon'
  | 'hexagon'
  | 'octagon'
  | 'cube'
  | 'cylinder'
  | 'cone'
  | 'sphere'
  | 'pyramid'
  | 'triangular-prism'
  | 'axes'
  | 'quadrant-1'
  | 'number-line'
  | 'parabola'
  | 'abs-v'
  | 'sine-wave'
  | 'cos-wave'
  | 'venn-2'
  | 'star'
  | 'speech-bubble'
  | 'brace-left'
  | 'cross-plus'
  | 'grid-box'
  | 'fraction-bar';

export type BackgroundType =
  | 'blank'
  | 'grid'
  | 'coordinate'
  | 'isometric'
  | 'polar'
  | 'lined'
  | 'image'
  | 'pdf';

export type FontFamilyOption =
  | 'sans'
  | 'serif'
  | 'mono'
  | 'hand'
  | 'print'
  | 'slab'
  | 'display'
  | 'rounded'
  | 'geometric'
  | 'classic'
  | 'typewriter'
  | 'marker';

export type Model3DKind =
  | 'conic-sections'
  | 'tetrahedron'
  | 'cube'
  | 'octahedron'
  | 'dodecahedron'
  | 'icosahedron'
  | 'cylinder-cone-sphere'
  | 'surface-wave';

export interface StrokePoint {
  x: number;
  y: number;
  p: number; // pressure 0..1
  t: number; // timestamp delta
}

export interface Stroke {
  id: string;
  penType: PenType | 'laser';
  color: string;
  width: number;
  opacity: number;
  points: StrokePoint[];
  createdAt: number;
}

export interface BaseElement {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  locked?: boolean;
}

export interface ShapeElement extends BaseElement {
  kind: 'shape';
  shapeKind: ShapeKind;
  strokeColor: string;
  fillColor: string;
  fillOpacity?: number;
  strokeWidth: number;
  dashed?: boolean;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  startArrow?: boolean;
  endArrow?: boolean;
  axesStep?: number;
  axesShowGrid?: boolean;
  showTransversal?: boolean;
  transversalAngle?: number;
  angleMeasure?: number;
  showAngleMeasure?: boolean;
  gridRows?: number;
  gridCols?: number;
  fractionNum?: number;
  fractionDen?: number;
  vertices?: { x: number; y: number }[];
  anglePoints?: [
    { x: number; y: number },
    { x: number; y: number },
    { x: number; y: number },
  ];
  tailTip?: { x: number; y: number };
}

export interface TextElement extends BaseElement {
  kind: 'text';
  text: string;
  color: string;
  fontSize: number;
  fontFamily: FontFamilyOption;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface EquationElement extends BaseElement {
  kind: 'equation';
  latex: string;
  plainText: string;
  color: string;
  fontSize: number;
  solution?: string;
  steps?: string[];
  showSolution?: boolean;
}

export interface GraphFunctionItem {
  id: string;
  expr: string;
  color: string;
  visible: boolean;
  label?: string;
}

export interface PlottedPoint {
  x: number;
  y: number;
  label?: string;
}

export interface GraphElement extends BaseElement {
  kind: 'graph';
  title: string;
  functions: GraphFunctionItem[];
  points: PlottedPoint[];
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  showTangentAt?: number | null;
}

export interface DataTableElement extends BaseElement {
  kind: 'table';
  title: string;
  headers: string[];
  rows: string[][];
  linkedFormula?: string;
}

export interface VideoElement extends BaseElement {
  kind: 'video';
  title: string;
  url: string;
}

export interface AudioElement extends BaseElement {
  kind: 'audio';
  title: string;
  src: string;
  durationLabel?: string;
}

export interface Model3DElement extends BaseElement {
  kind: 'model3d';
  title: string;
  modelKind: Model3DKind;
  conicAngle?: number; // degrees for conic section plane
  wireframe?: boolean;
}

export interface SortingItem {
  id: string;
  label: string;
  correctCategory: string;
  placedCategory?: string;
}

export interface SortingGameElement extends BaseElement {
  kind: 'sorting';
  title: string;
  categories: string[];
  items: SortingItem[];
  checked?: boolean;
}

export interface RevealCardElement extends BaseElement {
  kind: 'reveal';
  prompt: string;
  answerLatex: string;
  answerText: string;
  revealed: boolean;
  accentColor: string;
}

export interface ImageElement extends BaseElement {
  kind: 'image';
  src: string;
  caption?: string;
}

export interface WebFrameElement extends BaseElement {
  kind: 'webframe';
  title: string;
  url: string;
}

export interface AngleRayRef {
  sourceId: string;
  segmentKey: string;
  dirSign: 1 | -1;
}

export interface AngleLabelBinding {
  ray1: AngleRayRef;
  ray2: AngleRayRef;
  allowReflex?: boolean;
}

export interface AngleLabelElement extends BaseElement {
  kind: 'angle-label';
  vx: number;
  vy: number;
  startAngleRad: number;
  sweepRad: number;
  measureDeg: number;
  displayMode: 'measure' | 'variable';
  variableText: string;
  showDegreeSymbol: boolean;
  precision: 'int' | 'tenth';
  showArc: boolean;
  arcRadius: number;
  arcStyle: 'auto' | 'single' | 'double' | 'triple';
  color: string;
  fontSize: number;
  showHalo?: boolean;
  labelOffsetX?: number;
  labelOffsetY?: number;
  binding?: AngleLabelBinding;
}

export type BoardElement =
  | ShapeElement
  | TextElement
  | EquationElement
  | GraphElement
  | DataTableElement
  | VideoElement
  | AudioElement
  | Model3DElement
  | SortingGameElement
  | RevealCardElement
  | ImageElement
  | WebFrameElement
  | AngleLabelElement;

export interface CurtainState {
  enabled: boolean;
  edge: 'top' | 'bottom' | 'left' | 'right';
  coverage: number; // 0 to 100 percentage covering the board
}

export interface Slide {
  id: string;
  order: number;
  title: string;
  backgroundType: BackgroundType;
  backgroundColor: string;
  backgroundAsset?: string;
  canvasHeight?: number;
  strokes: Stroke[];
  elements: BoardElement[];
  curtain?: CurtainState;
}

export interface Deck {
  id: string;
  title: string;
  subject: string;
  gradeLevel: string;
  tags: string[];
  slides: Slide[];
  origin: 'local' | 'shared' | 'personal' | 'cloud-link';
  sourceSharedDeckId?: string;
  sourceAuthorName?: string;
  authorUid?: string;
  authorName?: string;
  ownerUid?: string;
  updatedAtMs: number;
}

export interface TeacherProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: 'teacher';
  classCode?: string;
}

export interface LiveClassSession {
  classCode: string;
  hostUid: string;
  hostName: string;
  deckId: string;
  deckTitle: string;
  isActive: boolean;
  pacingMode: 'teacher';
  activeSlideIndex: number;
  activeSlideId: string;
  slideCount: number;
  updatedAtMs: number;
}

export interface LiveParticipant {
  id: string;
  displayName: string;
  authType: 'google' | 'guest';
  uid?: string;
  joinedAtMs: number;
  lastSeenAtMs: number;
}

export interface SavedJoinedClass {
  classCode: string;
  hostName: string;
  lastDeckTitle: string;
  studentName: string;
  authType: 'google' | 'guest';
  lastJoinedAtMs: number;
}

export interface LibraryDeckMeta {
  id: string;
  title: string;
  subject: string;
  gradeLevel: string;
  slideCount: number;
  tags: string[];
  authorUid?: string;
  authorName?: string;
  ownerUid?: string;
  sourceSharedDeckId?: string;
  sourceAuthorName?: string;
  updatedAtMs: number;
}

export interface InputGestureSettings {
  stylusOnlyInk: boolean; // when true, stylus writes & finger selects/drags; when false, finger also writes (multi-touch!)
  palmEraseEnabled: boolean; // broad contact automatically erases
  autoSnapShapes: boolean; // snap closed/straight strokes to clean shapes
  circleToEraseEnabled: boolean; // draw closed circle & tap center to erase inside
}
