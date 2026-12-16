import type { FontFamilyOption, ShapeKind, StrokePoint } from '../types/board';

export const TEXT_FONT_OPTIONS: {
  value: FontFamilyOption;
  label: string;
  cssFamily: string;
}[] = [
  { value: 'sans', label: 'Clean Sans', cssFamily: "'Plus Jakarta Sans', sans-serif" },
  { value: 'serif', label: 'Math Serif', cssFamily: "'Fraunces', Georgia, serif" },
  { value: 'mono', label: 'Monospace', cssFamily: "'IBM Plex Mono', monospace" },
  { value: 'hand', label: 'Handwriting', cssFamily: "'Caveat', cursive" },
  { value: 'print', label: 'Neat Print', cssFamily: "'Patrick Hand', cursive" },
  { value: 'rounded', label: 'Soft Rounded', cssFamily: "'Nunito', sans-serif" },
  { value: 'geometric', label: 'Geometric Sans', cssFamily: "'Space Grotesk', sans-serif" },
  { value: 'slab', label: 'Bold Slab', cssFamily: "'Roboto Slab', serif" },
  { value: 'classic', label: 'Classic Book', cssFamily: "'Merriweather', Georgia, serif" },
  { value: 'display', label: 'Poster Display', cssFamily: "'Oswald', sans-serif" },
  { value: 'typewriter', label: 'Typewriter', cssFamily: "'Courier Prime', monospace" },
  { value: 'marker', label: 'Board Marker', cssFamily: "'Permanent Marker', cursive" },
];

export function getTextFontCss(fontFamily?: FontFamilyOption): string {
  return (
    TEXT_FONT_OPTIONS.find((opt) => opt.value === fontFamily)?.cssFamily ||
    "'Plus Jakarta Sans', sans-serif"
  );
}

export const MATH_SYMBOL_GROUPS: { group: string; items: { label: string; insert: string }[] }[] = [
  {
    group: 'Variables & Constants',
    items: [
      { label: 'π', insert: 'π' },
      { label: 'θ', insert: 'θ' },
      { label: 'α', insert: 'α' },
      { label: 'β', insert: 'β' },
      { label: 'γ', insert: 'γ' },
      { label: 'Δ', insert: 'Δ' },
      { label: 'λ', insert: 'λ' },
      { label: '∞', insert: '∞' },
    ],
  },
  {
    group: 'Algebra & Calculus',
    items: [
      { label: '√', insert: '√(' },
      { label: 'x²', insert: '²' },
      { label: 'x³', insert: '³' },
      { label: 'xⁿ', insert: '^' },
      { label: '±', insert: '±' },
      { label: '≠', insert: '≠' },
      { label: '≤', insert: '≤' },
      { label: '≥', insert: '≥' },
      { label: '≈', insert: '≈' },
      { label: '∑', insert: '∑' },
      { label: '∫', insert: '∫' },
      { label: '∂', insert: '∂' },
    ],
  },
  {
    group: 'Geometry & Sets',
    items: [
      { label: '°', insert: '°' },
      { label: '∠', insert: '∠' },
      { label: '△', insert: '△' },
      { label: '⊥', insert: '⊥' },
      { label: '∥', insert: '∥' },
      { label: '≅', insert: '≅' },
      { label: '∼', insert: '∼' },
      { label: '∈', insert: '∈' },
      { label: '∪', insert: '∪' },
      { label: '∩', insert: '∩' },
      { label: 'ℝ', insert: 'ℝ' },
      { label: '→', insert: '→' },
    ],
  },
];

/**
 * Safe recursive-descent math expression evaluator (supports classroom notation like 2x^2 - 3x + 1, sin(x), |x|).
 */
export function evaluateMathExpr(rawExpr: string, xVal: number): number {
  let expr = rawExpr
    .trim()
    .replace(/^y\s*=\s*/i, '')
    .replace(/^f\s*\(\s*x\s*\)\s*=\s*/i, '')
    .replace(/−/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/√\(/g, 'sqrt(');

  // Support |expr| absolute value bars
  let pipeGuard = 0;
  while (expr.includes('|') && pipeGuard < 10) {
    pipeGuard++;
    expr = expr.replace(/\|([^|]+)\|/g, 'abs($1)');
  }

  // Insert implicit multiplication: 2x -> 2*x, 2sqrt(x) -> 2*sqrt(x), 2(x+1) -> 2*(x+1), )x -> )*x, )( -> )*(, x( -> x*(
  expr = expr
    .replace(/(\d)(x|pi|e|sin|cos|tan|abs|sqrt|ln|log|exp|floor|ceil|\()/gi, '$1*$2')
    .replace(/(x|\))(\d)/gi, '$1*$2')
    .replace(/\)(x|pi|e|sin|cos|tan|abs|sqrt|ln|log|exp|floor|ceil|\()/gi, ')*$1')
    .replace(/(\b[x]\b)(\()/gi, '$1*$2');

  let pos = 0;
  const len = expr.length;

  const skipWs = () => {
    while (pos < len && /\s/.test(expr[pos])) pos++;
  };

  const parseExpression = (): number => {
    let val = parseTerm();
    skipWs();
    while (pos < len && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
      skipWs();
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    skipWs();
    while (pos < len && (expr[pos] === '*' || expr[pos] === '/')) {
      const op = expr[pos++];
      const rhs = parsePower();
      val = op === '*' ? val * rhs : val / rhs;
      skipWs();
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (pos < len && expr[pos] === '^') {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    if (expr[pos] === '+') {
      pos++;
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === '(') {
      pos++;
      const inner = parseExpression();
      skipWs();
      if (expr[pos] === ')') pos++;
      return inner;
    }

    // Number
    const numMatch = expr.slice(pos).match(/^(?:\d+\.?\d*|\.\d+)/);
    if (numMatch) {
      pos += numMatch[0].length;
      return parseFloat(numMatch[0]);
    }

    // Identifier or function
    const idMatch = expr.slice(pos).match(/^[a-zA-Z_]+/);
    if (idMatch) {
      const ident = idMatch[0].toLowerCase();
      pos += ident.length;
      skipWs();

      if (expr[pos] === '(') {
        pos++;
        const arg = parseExpression();
        skipWs();
        if (expr[pos] === ')') pos++;
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'abs':
            return Math.abs(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'ln':
            return Math.log(arg);
          case 'log':
            return Math.log10(arg);
          case 'exp':
            return Math.exp(arg);
          case 'floor':
            return Math.floor(arg);
          case 'ceil':
            return Math.ceil(arg);
          default:
            return NaN;
        }
      }

      if (ident === 'x') return xVal;
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;
      return NaN;
    }

    return NaN;
  };

  if (!expr) return NaN;
  const result = parseExpression();
  return Number.isFinite(result) ? result : NaN;
}

export function pointDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function getStrokeBounds(points: { x: number; y: number }[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
}

function segmentIntersectionPt(
  a1: { x: number; y: number },
  a2: { x: number; y: number },
  b1: { x: number; y: number },
  b2: { x: number; y: number },
): { x: number; y: number } | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-6) return null;
  const dx = b1.x - a1.x;
  const dy = b1.y - a1.y;
  const t = (dx * dby - dy * dbx) / denom;
  const u = (dx * day - dy * dax) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a1.x + t * dax, y: a1.y + t * day };
  }
  return null;
}

/**
 * Detects whether a freehand stroke forms a closed or self-intersecting lasso/circle loop suitable for Circle-to-Erase.
 */
export function detectClosedLoop(points: { x: number; y: number }[]): {
  isClosed: boolean;
  polygon: { x: number; y: number }[];
  centroid: { x: number; y: number };
  radius: number;
} {
  if (points.length < 5) {
    return { isClosed: false, polygon: [], centroid: { x: 0, y: 0 }, radius: 0 };
  }

  // Subsample evenly when very dense so self-intersection search stays instant (<0.2ms)
  let pts = points;
  if (pts.length > 90) {
    const step = Math.ceil(pts.length / 90);
    const sampled: { x: number; y: number }[] = [];
    for (let i = 0; i < pts.length; i += step) sampled.push(pts[i]);
    if (sampled[sampled.length - 1] !== pts[pts.length - 1]) {
      sampled.push(pts[pts.length - 1]);
    }
    pts = sampled;
  }

  // 1. Check for self-intersecting closed sub-loop (catches overshot circles / tails cleanly)
  let bestLoop: { x: number; y: number }[] | null = null;
  let bestDiag = 0;
  for (let i = 1; i < pts.length - 3; i++) {
    for (let j = i + 3; j < pts.length; j++) {
      const hit = segmentIntersectionPt(pts[i - 1], pts[i], pts[j - 1], pts[j]);
      if (hit) {
        const sub = [hit, ...pts.slice(i, j)];
        if (sub.length >= 4) {
          const b = getStrokeBounds(sub);
          const d = Math.hypot(b.width, b.height);
          if (d >= 26 && Math.min(b.width, b.height) >= 12 && d > bestDiag) {
            bestDiag = d;
            bestLoop = sub;
          }
        }
      }
    }
  }

  if (bestLoop) {
    const b = getStrokeBounds(bestLoop);
    return {
      isClosed: true,
      polygon: bestLoop,
      centroid: { x: b.cx, y: b.cy },
      radius: Math.max(b.width, b.height) / 2,
    };
  }

  // 2. Fallback: near-closed / O-shaped / oval loop without crossing
  const bounds = getStrokeBounds(pts);
  const diag = Math.hypot(bounds.width, bounds.height);
  if (diag < 26 || Math.min(bounds.width, bounds.height) < 12) {
    return { isClosed: false, polygon: [], centroid: { x: bounds.cx, y: bounds.cy }, radius: 0 };
  }

  let totalPath = 0;
  for (let i = 1; i < pts.length; i++) {
    totalPath += pointDistance(pts[i - 1], pts[i]);
  }
  const startEndDist = pointDistance(pts[0], pts[pts.length - 1]);

  const isClosed = startEndDist <= Math.max(88, diag * 0.58) && totalPath >= diag * 1.42;
  return {
    isClosed,
    polygon: isClosed ? pts : [],
    centroid: { x: bounds.cx, y: bounds.cy },
    radius: Math.max(bounds.width, bounds.height) / 2,
  };
}

export function isPointInPolygon(
  pt: { x: number; y: number },
  polygon: { x: number; y: number }[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function doesStrokeIntersectPolygon(
  strokePts: { x: number; y: number }[],
  polygon: { x: number; y: number }[],
): boolean {
  if (strokePts.length === 0 || polygon.length < 3) return false;
  const polyBounds = getStrokeBounds(polygon);
  const strokeBounds = getStrokeBounds(strokePts);
  if (
    strokeBounds.maxX < polyBounds.minX ||
    strokeBounds.minX > polyBounds.maxX ||
    strokeBounds.maxY < polyBounds.minY ||
    strokeBounds.minY > polyBounds.maxY
  ) {
    return false;
  }

  for (let i = 0; i < strokePts.length; i++) {
    const curr = strokePts[i];
    if (isPointInPolygon(curr, polygon)) return true;
    if (i > 0) {
      const prev = strokePts[i - 1];
      const segLen = pointDistance(prev, curr);
      if (segLen > 14) {
        const steps = Math.min(24, Math.ceil(segLen / 14));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          if (
            isPointInPolygon(
              { x: prev.x + (curr.x - prev.x) * t, y: prev.y + (curr.y - prev.y) * t },
              polygon,
            )
          ) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

export function doesBoxOverlapPolygon(
  x: number,
  y: number,
  w: number,
  h: number,
  polygon: { x: number; y: number }[],
  centroid: { x: number; y: number },
): boolean {
  if (polygon.length < 3) return false;
  const minX = Math.min(x, x + w);
  const maxX = Math.max(x, x + w);
  const minY = Math.min(y, y + h);
  const maxY = Math.max(y, y + h);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  if (
    isPointInPolygon({ x: cx, y: cy }, polygon) ||
    isPointInPolygon({ x: minX, y: minY }, polygon) ||
    isPointInPolygon({ x: maxX, y: minY }, polygon) ||
    isPointInPolygon({ x: minX, y: maxY }, polygon) ||
    isPointInPolygon({ x: maxX, y: maxY }, polygon)
  ) {
    return true;
  }

  // Also catch circling the interior of a large shape/box
  if (
    centroid.x >= minX &&
    centroid.x <= maxX &&
    centroid.y >= minY &&
    centroid.y <= maxY
  ) {
    return true;
  }
  return false;
}

/**
 * Client-side geometric shape recognizer: snaps clean freehand sketches to Line, Circle, Rect, or Triangle.
 */
export function recognizeGeometricShape(points: StrokePoint[]): {
  matched: boolean;
  shapeKind?: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
} {
  if (points.length < 6) return { matched: false, x: 0, y: 0, w: 0, h: 0 };
  const bounds = getStrokeBounds(points);
  const diag = Math.hypot(bounds.width, bounds.height);
  if (diag < 30) return { matched: false, x: 0, y: 0, w: 0, h: 0 };

  let pathLen = 0;
  for (let i = 1; i < points.length; i++) {
    pathLen += pointDistance(points[i - 1], points[i]);
  }
  const startEnd = pointDistance(points[0], points[points.length - 1]);

  // 1. Straight line check
  if (startEnd > diag * 0.85 && pathLen <= startEnd * 1.15) {
    return {
      matched: true,
      shapeKind: 'line',
      x: points[0].x,
      y: points[0].y,
      w: points[points.length - 1].x - points[0].x,
      h: points[points.length - 1].y - points[0].y,
    };
  }

  // Must be nearly closed for 2D polygons / circles
  if (startEnd > Math.max(45, diag * 0.35)) {
    return { matched: false, x: 0, y: 0, w: 0, h: 0 };
  }

  // 2. Circle / Ellipse check: low radial variance from bounding center
  const rx = Math.max(bounds.width / 2, 1);
  const ry = Math.max(bounds.height / 2, 1);
  let radialErrorSum = 0;
  for (const p of points) {
    const nx = (p.x - bounds.cx) / rx;
    const ny = (p.y - bounds.cy) / ry;
    const r = Math.hypot(nx, ny);
    radialErrorSum += Math.abs(r - 1);
  }
  const avgRadialError = radialErrorSum / points.length;

  if (avgRadialError < 0.17) {
    const aspect = Math.min(rx, ry) / Math.max(rx, ry);
    const size = aspect > 0.82 ? Math.max(bounds.width, bounds.height) : undefined;
    return {
      matched: true,
      shapeKind: 'circle',
      x: size ? bounds.cx - size / 2 : bounds.minX,
      y: size ? bounds.cy - size / 2 : bounds.minY,
      w: size ?? bounds.width,
      h: size ?? bounds.height,
    };
  }

  // 3. Simplify corners via Ramer-Douglas-Peucker to distinguish Triangle vs Rectangle
  const simplified = rdpSimplify(points, Math.max(10, diag * 0.07));
  const corners = simplified.length - 1; // closing point repeats start

  if (corners === 3) {
    return {
      matched: true,
      shapeKind: 'triangle',
      x: bounds.minX,
      y: bounds.minY,
      w: bounds.width,
      h: bounds.height,
    };
  }

  if (corners === 4 || corners === 5) {
    // Check alignment with bounding box edges
    let edgeHits = 0;
    const tol = Math.max(14, Math.min(bounds.width, bounds.height) * 0.16);
    for (const p of points) {
      const nearEdge =
        Math.abs(p.x - bounds.minX) < tol ||
        Math.abs(p.x - bounds.maxX) < tol ||
        Math.abs(p.y - bounds.minY) < tol ||
        Math.abs(p.y - bounds.maxY) < tol;
      if (nearEdge) edgeHits++;
    }
    if (edgeHits / points.length > 0.72) {
      return {
        matched: true,
        shapeKind: 'rect',
        x: bounds.minX,
        y: bounds.minY,
        w: bounds.width,
        h: bounds.height,
      };
    }
  }

  return { matched: false, x: 0, y: 0, w: 0, h: 0 };
}

function rdpSimplify(points: StrokePoint[], epsilon: number): StrokePoint[] {
  if (points.length < 3) return points;
  let maxDist = 0;
  let index = 0;
  const start = points[0];
  const end = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpendicularDist(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }
  if (maxDist > epsilon) {
    const left = rdpSimplify(points.slice(0, index + 1), epsilon);
    const right = rdpSimplify(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

function perpendicularDist(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return pointDistance(p, a);
  const num = Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x);
  return num / Math.sqrt(lenSq);
}

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`;
}

/**
 * Splits a stroke around a circular eraser tip at (cx, cy) with given radius,
 * returning only the surviving sub-segments so small erases do not delete entire strokes.
 */
export function splitStrokeByEraser(
  stroke: {
    id: string;
    penType: 'ballpoint' | 'calligraphy' | 'highlighter' | 'chalk' | 'laser';
    color: string;
    width: number;
    opacity: number;
    points: StrokePoint[];
    createdAt: number;
  },
  cx: number,
  cy: number,
  radius: number,
) {
  const pts = stroke.points;
  if (pts.length < 2) return { changed: false, strokes: [stroke] };

  const effectiveR = radius + Math.min(8, stroke.width * 0.35);

  // Fast bounding-box reject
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
    cx + effectiveR < minX ||
    cx - effectiveR > maxX ||
    cy + effectiveR < minY ||
    cy - effectiveR > maxY
  ) {
    return { changed: false, strokes: [stroke] };
  }

  // Densify segments near the eraser so fast/straight strokes can be nicked cleanly in the middle
  const maxStep = Math.max(4, effectiveR * 0.45);
  const dense: StrokePoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > maxStep) {
      const steps = Math.min(60, Math.ceil(d / maxStep));
      for (let s = 1; s < steps; s++) {
        const k = s / steps;
        dense.push({
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
          p: a.p + (b.p - a.p) * k,
          t: a.t + (b.t - a.t) * k,
        });
      }
    }
    dense.push(b);
  }

  const segments: StrokePoint[][] = [];
  let current: StrokePoint[] = [];
  let erasedAny = false;

  for (const pt of dense) {
    const inside = Math.hypot(pt.x - cx, pt.y - cy) <= effectiveR;
    if (inside) {
      erasedAny = true;
      if (current.length >= 2) {
        segments.push(current);
      }
      current = [];
    } else {
      current.push(pt);
    }
  }
  if (current.length >= 2) {
    segments.push(current);
  }

  if (!erasedAny) {
    return { changed: false, strokes: [stroke] };
  }

  const out = segments.map((segPts, idx) => ({
    ...stroke,
    id: idx === 0 ? stroke.id : createId('str'),
    points: segPts,
  }));
  return { changed: true, strokes: out };
}

