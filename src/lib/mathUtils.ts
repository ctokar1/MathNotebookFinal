import type { FontFamilyOption, ShapeElement, ShapeKind, StrokePoint } from '../types/board';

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

export function resolveShapeFill(
  fillColor: string,
  fillOpacity: number | undefined,
  isDarkBoard = false,
): { color: string; opacity: number; hex: string } {
  if (!fillColor || fillColor === 'transparent') {
    return { color: 'transparent', opacity: 0, hex: '#155DFC' };
  }
  const rgbaMatch = fillColor.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i,
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbaMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbaMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbaMatch[3])));
    const baseAlpha = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    const toHex = (n: number) => n.toString(16).padStart(2, '0');
    const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
    const opacity =
      fillOpacity !== undefined
        ? Math.max(0, Math.min(1, fillOpacity))
        : Math.max(0, Math.min(1, baseAlpha));
    return { color: `rgb(${r}, ${g}, ${b})`, opacity, hex };
  }
  const adapted =
    isDarkBoard && fillColor.toUpperCase() === '#FFFFFF' ? '#1E293B' : fillColor;
  const opacity = fillOpacity !== undefined ? Math.max(0, Math.min(1, fillOpacity)) : 1;
  return {
    color: adapted,
    opacity,
    hex: fillColor.startsWith('#') ? fillColor.toUpperCase() : '#155DFC',
  };
}

export interface AxisTick {
  index: number;
  pos: number;
  value: number;
  label: string;
  showLabel: boolean;
}

export interface AxesGeometry {
  cx: number;
  cy: number;
  tickSpacing: number;
  validStep: number;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
}

export function formatAxisTick(val: number): string {
  if (Math.abs(val) < 1e-9) return '0';
  const rounded = Number(val.toPrecision(6));
  return String(rounded);
}

export function computeAxesGeometry(
  w: number,
  h: number,
  step = 1,
): AxesGeometry {
  const cx = w / 2;
  const cy = h / 2;
  const validStep =
    typeof step === 'number' && Number.isFinite(step) && step > 0 ? step : 1;

  if (w < 48 || h < 48) {
    return { cx, cy, tickSpacing: 0, validStep, xTicks: [], yTicks: [] };
  }

  const tickSpacing = Math.min(34, Math.max(22, Math.min(w, h) / 8));
  const maxCountX = Math.max(1, Math.floor((cx - 16) / tickSpacing));
  const maxCountY = Math.max(1, Math.floor((cy - 16) / tickSpacing));

  const sampleLen = formatAxisTick(-maxCountX * validStep).length;
  const labelEveryX = sampleLen >= 4 && tickSpacing < 34 ? 2 : sampleLen >= 6 ? 2 : 1;

  const xTicks: AxisTick[] = [];
  for (let i = -maxCountX; i <= maxCountX; i++) {
    if (i === 0) continue;
    const value = i * validStep;
    xTicks.push({
      index: i,
      pos: cx + i * tickSpacing,
      value,
      label: formatAxisTick(value),
      showLabel: Math.abs(i) % labelEveryX === 0,
    });
  }

  const yTicks: AxisTick[] = [];
  for (let j = -maxCountY; j <= maxCountY; j++) {
    if (j === 0) continue;
    const value = j * validStep;
    yTicks.push({
      index: j,
      pos: cy - j * tickSpacing,
      value,
      label: formatAxisTick(value),
      showLabel: true,
    });
  }

  return { cx, cy, tickSpacing, validStep, xTicks, yTicks };
}

export function computeQuadrant1Geometry(
  w: number,
  h: number,
  step = 1,
): {
  ox: number;
  oy: number;
  tickSpacing: number;
  validStep: number;
  xTicks: AxisTick[];
  yTicks: AxisTick[];
} {
  const ox = Math.min(28, w * 0.22);
  const oy = h - Math.min(26, h * 0.2);
  const validStep =
    typeof step === 'number' && Number.isFinite(step) && step > 0 ? step : 1;

  if (w < 54 || h < 54) {
    return { ox, oy, tickSpacing: 0, validStep, xTicks: [], yTicks: [] };
  }

  const availX = Math.max(1, w - ox - 16);
  const availY = Math.max(1, oy - 16);
  const tickSpacing = Math.min(36, Math.max(22, Math.min(availX, availY) / 6));
  const maxCountX = Math.max(1, Math.floor(availX / tickSpacing));
  const maxCountY = Math.max(1, Math.floor(availY / tickSpacing));

  const sampleLen = formatAxisTick(maxCountX * validStep).length;
  const labelEveryX = sampleLen >= 4 && tickSpacing < 34 ? 2 : 1;

  const xTicks: AxisTick[] = [];
  for (let i = 1; i <= maxCountX; i++) {
    const value = i * validStep;
    xTicks.push({
      index: i,
      pos: ox + i * tickSpacing,
      value,
      label: formatAxisTick(value),
      showLabel: i % labelEveryX === 0,
    });
  }

  const yTicks: AxisTick[] = [];
  for (let j = 1; j <= maxCountY; j++) {
    const value = j * validStep;
    yTicks.push({
      index: j,
      pos: oy - j * tickSpacing,
      value,
      label: formatAxisTick(value),
      showLabel: true,
    });
  }

  return { ox, oy, tickSpacing, validStep, xTicks, yTicks };
}

export function computeNumberLineGeometry(
  w: number,
  h: number,
  step = 1,
): {
  cy: number;
  cx: number;
  tickSpacing: number;
  validStep: number;
  ticks: AxisTick[];
} {
  const cx = w / 2;
  const cy = h / 2;
  const validStep =
    typeof step === 'number' && Number.isFinite(step) && step > 0 ? step : 1;

  if (w < 56) {
    return { cy, cx, tickSpacing: 0, validStep, ticks: [] };
  }

  const tickSpacing = Math.min(38, Math.max(22, w / 11));
  const maxCount = Math.max(1, Math.floor((cx - 18) / tickSpacing));
  const sampleLen = formatAxisTick(-maxCount * validStep).length;
  const labelEvery = sampleLen >= 4 && tickSpacing < 34 ? 2 : 1;

  const ticks: AxisTick[] = [];
  for (let i = -maxCount; i <= maxCount; i++) {
    const value = i * validStep;
    ticks.push({
      index: i,
      pos: cx + i * tickSpacing,
      value,
      label: formatAxisTick(value),
      showLabel: i === 0 || Math.abs(i) % labelEvery === 0,
    });
  }

  return { cy, cx, tickSpacing, validStep, ticks };
}

export function getRegularPolygonVertices(
  sides: number,
  w: number,
  h: number,
  startAngleRad = -Math.PI / 2,
): { x: number; y: number }[] {
  const rx = w / 2;
  const ry = h / 2;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = startAngleRad + (i * 2 * Math.PI) / sides;
    pts.push({
      x: rx + rx * Math.cos(angle),
      y: ry + ry * Math.sin(angle),
    });
  }
  return pts;
}

export function getStarVertices(
  pointsCount: number,
  w: number,
  h: number,
  innerRatio = 0.42,
): { x: number; y: number }[] {
  const rx = w / 2;
  const ry = h / 2;
  const pts: { x: number; y: number }[] = [];
  const total = pointsCount * 2;
  for (let i = 0; i < total; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / pointsCount;
    const r = i % 2 === 0 ? 1 : innerRatio;
    pts.push({
      x: rx + rx * r * Math.cos(angle),
      y: ry + ry * r * Math.sin(angle),
    });
  }
  return pts;
}

export function computeTransversalSegment(
  w: number,
  h: number,
  angleDeg = 65,
): { x1: number; y1: number; x2: number; y2: number } {
  const deg = Math.max(15, Math.min(165, Number.isFinite(angleDeg) ? angleDeg : 65));
  const rad = (deg * Math.PI) / 180;
  const cx = w / 2;
  const cy = h / 2;
  const dx = Math.cos(rad);
  const dy = -Math.sin(rad);

  const minX = 4;
  const maxX = Math.max(minX + 1, w - 4);
  const minY = 4;
  const maxY = Math.max(minY + 1, h - 4);

  let tMin = -Infinity;
  let tMax = Infinity;

  if (Math.abs(dx) > 1e-6) {
    const tx1 = (minX - cx) / dx;
    const tx2 = (maxX - cx) / dx;
    tMin = Math.max(tMin, Math.min(tx1, tx2));
    tMax = Math.min(tMax, Math.max(tx1, tx2));
  }
  if (Math.abs(dy) > 1e-6) {
    const ty1 = (minY - cy) / dy;
    const ty2 = (maxY - cy) / dy;
    tMin = Math.max(tMin, Math.min(ty1, ty2));
    tMax = Math.min(tMax, Math.max(ty1, ty2));
  }

  if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || tMin >= tMax) {
    return { x1: cx, y1: maxY, x2: cx, y2: minY };
  }

  return {
    x1: cx + tMin * dx,
    y1: cy + tMin * dy,
    x2: cx + tMax * dx,
    y2: cy + tMax * dy,
  };
}

export function computeAngleGeometry(
  w: number,
  h: number,
  angleDeg = 45,
): {
  deg: number;
  rad: number;
  vx: number;
  vy: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  arcR: number;
  arcStartX: number;
  arcStartY: number;
  arcEndX: number;
  arcEndY: number;
  largeArc: boolean;
  isRightAngle: boolean;
  labelX: number;
  labelY: number;
  labelText: string;
} {
  const deg = Math.max(1, Math.min(355, Number.isFinite(angleDeg) ? angleDeg : 45));
  const rad = (deg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);

  const minX = Math.min(0, 1, ux);
  const maxX = Math.max(0, 1, ux);
  const minY = Math.min(0, uy);
  const maxY = Math.max(0, uy);

  const padX = Math.min(18, w * 0.14);
  const padY = Math.min(18, h * 0.16);
  const spanX = Math.max(0.25, maxX - minX);
  const spanY = Math.max(0.25, maxY - minY);
  const L = Math.max(
    16,
    Math.min((w - padX * 2) / spanX, (h - padY * 2) / spanY),
  );

  const vx = (w - (minX + maxX) * L) / 2;
  const vy = (h - (minY + maxY) * L) / 2;

  const p1x = vx + L;
  const p1y = vy;
  const p2x = vx + L * ux;
  const p2y = vy + L * uy;

  const arcR = Math.max(12, Math.min(L * 0.36, 36));
  const arcStartX = vx + arcR;
  const arcStartY = vy;
  const arcEndX = vx + arcR * ux;
  const arcEndY = vy + arcR * uy;

  const isRightAngle = Math.abs(deg - 90) < 0.01;
  const bisector = rad / 2;
  const labelDist = isRightAngle ? arcR * 1.45 + 12 : deg < 28 ? arcR + 22 : arcR + 16;
  const labelX = vx + labelDist * Math.cos(bisector);
  const labelY = vy - labelDist * Math.sin(bisector);
  const labelText = `${Number.isInteger(deg) ? deg : Number(deg.toFixed(1))}°`;

  return {
    deg,
    rad,
    vx,
    vy,
    p1x,
    p1y,
    p2x,
    p2y,
    arcR,
    arcStartX,
    arcStartY,
    arcEndX,
    arcEndY,
    largeArc: deg > 180,
    isRightAngle,
    labelX,
    labelY,
    labelText,
  };
}

export interface Point2D {
  x: number;
  y: number;
}

export function rotatePointAround(
  px: number,
  py: number,
  cx: number,
  cy: number,
  deg: number,
): Point2D {
  if (!deg) return { x: px, y: py };
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

export function localToWorldPoint(
  el: { x: number; y: number; w: number; h: number; rotation?: number },
  lx: number,
  ly: number,
): Point2D {
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  return rotatePointAround(el.x + lx, el.y + ly, cx, cy, el.rotation ?? 0);
}

export function getDefaultShapeVerticesNormalized(
  kind: ShapeKind,
  w: number,
  h: number,
): Point2D[] | null {
  switch (kind) {
    case 'triangle':
      return [
        { x: 0.5, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ];
    case 'right-triangle':
      return [
        { x: 0, y: 0 },
        { x: 0, y: 1 },
        { x: 1, y: 1 },
      ];
    case 'diamond':
      return [
        { x: 0.5, y: 0 },
        { x: 1, y: 0.5 },
        { x: 0.5, y: 1 },
        { x: 0, y: 0.5 },
      ];
    case 'parallelogram':
      return [
        { x: 0.22, y: 0 },
        { x: 1, y: 0 },
        { x: 0.78, y: 1 },
        { x: 0, y: 1 },
      ];
    case 'trapezoid':
      return [
        { x: 0.2, y: 0 },
        { x: 0.8, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ];
    case 'pentagon':
      return getRegularPolygonVertices(5, 1, 1);
    case 'hexagon':
      return getRegularPolygonVertices(6, 1, 1);
    case 'octagon':
      return getRegularPolygonVertices(8, 1, 1, Math.PI / 8);
    case 'star':
      return getStarVertices(5, 1, 1, 0.42);
    case 'abs-v':
      return [
        { x: 0.03, y: 0.04 },
        { x: 0.5, y: 0.96 },
        { x: 0.97, y: 0.04 },
      ];
    case 'parabola':
      return [
        { x: 0.03, y: 0.04 },
        { x: 0.5, y: 0.96 },
        { x: 0.97, y: 0.04 },
      ];
    case 'perpendicular': {
      const safeH = Math.max(20, Math.abs(h));
      const baseY = (safeH - 4) / safeH;
      const topY = 4 / safeH;
      return [
        { x: 0, y: baseY },
        { x: 0.5, y: baseY },
        { x: 1, y: baseY },
        { x: 0.5, y: topY },
      ];
    }
    default:
      return null;
  }
}

export function getShapeVerticesLocal(
  kind: ShapeKind,
  w: number,
  h: number,
  customVertices?: Point2D[],
): Point2D[] | null {
  const norm =
    customVertices && customVertices.length >= 2
      ? customVertices
      : getDefaultShapeVerticesNormalized(kind, w, h);
  if (!norm) return null;
  return norm.map((p) => ({ x: p.x * w, y: p.y * h }));
}

export function getDefaultAnglePointsNormalized(
  w: number,
  h: number,
  angleMeasure = 45,
): [Point2D, Point2D, Point2D] {
  const rw = Math.max(4, Math.abs(w));
  const rh = Math.max(4, Math.abs(h));
  const g = computeAngleGeometry(rw, rh, angleMeasure);
  return [
    { x: g.p1x / rw, y: g.p1y / rh },
    { x: g.vx / rw, y: g.vy / rh },
    { x: g.p2x / rw, y: g.p2y / rh },
  ];
}

export function computeAngleFromThreePoints(
  p1: Point2D,
  v: Point2D,
  p2: Point2D,
): {
  deg: number;
  startAngleRad: number;
  sweepRad: number;
  vx: number;
  vy: number;
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
  arcR: number;
  arcStartX: number;
  arcStartY: number;
  arcEndX: number;
  arcEndY: number;
  largeArc: boolean;
  isRightAngle: boolean;
  sqP1: Point2D;
  sqCorner: Point2D;
  sqP2: Point2D;
  labelX: number;
  labelY: number;
  labelText: string;
} {
  const a1 = Math.atan2(p1.y - v.y, p1.x - v.x);
  const a2 = Math.atan2(p2.y - v.y, p2.x - v.x);
  const twoPi = Math.PI * 2;
  const cwFrom1To2 = (((a2 - a1) % twoPi) + twoPi) % twoPi;

  let startAngleRad = a1;
  let sweepRad = cwFrom1To2;
  if (cwFrom1To2 > Math.PI) {
    startAngleRad = a2;
    sweepRad = twoPi - cwFrom1To2;
  }

  const deg = Math.max(0.1, Math.min(180, (sweepRad * 180) / Math.PI));
  const len1 = Math.max(1, Math.hypot(p1.x - v.x, p1.y - v.y));
  const len2 = Math.max(1, Math.hypot(p2.x - v.x, p2.y - v.y));
  const arcR = Math.max(10, Math.min(36, Math.min(len1, len2) * 0.36));

  const endAngleRad = startAngleRad + sweepRad;
  const arcStartX = v.x + arcR * Math.cos(startAngleRad);
  const arcStartY = v.y + arcR * Math.sin(startAngleRad);
  const arcEndX = v.x + arcR * Math.cos(endAngleRad);
  const arcEndY = v.y + arcR * Math.sin(endAngleRad);

  const isRightAngle = Math.abs(deg - 90) < 0.8;
  const sq = Math.min(16, arcR);
  const u1x = Math.cos(startAngleRad);
  const u1y = Math.sin(startAngleRad);
  const u2x = Math.cos(endAngleRad);
  const u2y = Math.sin(endAngleRad);
  const sqP1 = { x: v.x + sq * u1x, y: v.y + sq * u1y };
  const sqCorner = { x: v.x + sq * (u1x + u2x), y: v.y + sq * (u1y + u2y) };
  const sqP2 = { x: v.x + sq * u2x, y: v.y + sq * u2y };

  const bisector = startAngleRad + sweepRad / 2;
  const labelDist = isRightAngle ? arcR * 1.45 + 12 : deg < 28 ? arcR + 22 : arcR + 16;
  const labelX = v.x + labelDist * Math.cos(bisector);
  const labelY = v.y + labelDist * Math.sin(bisector);
  const rounded = Math.round(deg * 10) / 10;
  const displayDeg = Math.abs(rounded - Math.round(rounded)) < 0.15 ? Math.round(rounded) : rounded;
  const labelText = `${displayDeg}°`;

  return {
    deg: displayDeg,
    startAngleRad,
    sweepRad,
    vx: v.x,
    vy: v.y,
    p1x: p1.x,
    p1y: p1.y,
    p2x: p2.x,
    p2y: p2.y,
    arcR,
    arcStartX,
    arcStartY,
    arcEndX,
    arcEndY,
    largeArc: sweepRad > Math.PI,
    isRightAngle,
    sqP1,
    sqCorner,
    sqP2,
    labelX,
    labelY,
    labelText,
  };
}

export interface ShapeControlHandle {
  id: string;
  x: number;
  y: number;
  kind: 'vertex' | 'angle-point' | 'transversal-end' | 'tail-tip';
  index: number;
  label?: string;
}

export function getShapeControlHandles(shape: ShapeElement): ShapeControlHandle[] {
  const handles: ShapeControlHandle[] = [];
  if (shape.shapeKind === 'angle-acute') {
    const pts =
      shape.anglePoints ??
      getDefaultAnglePointsNormalized(shape.w, shape.h, shape.angleMeasure ?? 45);
    pts.forEach((p, idx) => {
      const world = localToWorldPoint(shape, p.x * shape.w, p.y * shape.h);
      handles.push({
        id: `angle-pt-${idx}`,
        x: world.x,
        y: world.y,
        kind: 'angle-point',
        index: idx,
        label: idx === 1 ? 'Vertex' : `Ray ${idx === 0 ? '1' : '2'}`,
      });
    });
    return handles;
  }

  if (shape.shapeKind === 'parallel-lines' && shape.showTransversal) {
    const seg = computeTransversalSegment(
      shape.w,
      shape.h,
      shape.transversalAngle ?? 65,
    );
    const p1 = localToWorldPoint(shape, seg.x1, seg.y1);
    const p2 = localToWorldPoint(shape, seg.x2, seg.y2);
    handles.push(
      { id: 'trans-0', x: p1.x, y: p1.y, kind: 'transversal-end', index: 0, label: 'Transversal angle' },
      { id: 'trans-1', x: p2.x, y: p2.y, kind: 'transversal-end', index: 1, label: 'Transversal angle' },
    );
    return handles;
  }

  if (shape.shapeKind === 'speech-bubble') {
    const tip = shape.tailTip ?? { x: 0.18, y: 1 };
    const world = localToWorldPoint(shape, tip.x * shape.w, tip.y * shape.h);
    handles.push({
      id: 'tail-tip',
      x: world.x,
      y: world.y,
      kind: 'tail-tip',
      index: 0,
      label: 'Tail pointer',
    });
    return handles;
  }

  const verts = getShapeVerticesLocal(shape.shapeKind, shape.w, shape.h, shape.vertices);
  if (verts) {
    verts.forEach((v, idx) => {
      const world = localToWorldPoint(shape, v.x, v.y);
      handles.push({
        id: `vertex-${idx}`,
        x: world.x,
        y: world.y,
        kind: 'vertex',
        index: idx,
      });
    });
  }
  return handles;
}

export function applyShapeControlHandleDrag(
  shape: ShapeElement,
  handle: ShapeControlHandle,
  newWorldX: number,
  newWorldY: number,
): Partial<ShapeElement> {
  if (handle.kind === 'vertex') {
    const localVerts = getShapeVerticesLocal(
      shape.shapeKind,
      shape.w,
      shape.h,
      shape.vertices,
    );
    if (!localVerts) return {};
    const worldPts = localVerts.map((v) => localToWorldPoint(shape, v.x, v.y));
    worldPts[handle.index] = { x: newWorldX, y: newWorldY };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of worldPts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const nextW = Math.max(4, spanX);
    const nextH = Math.max(4, spanY);
    const nextX = spanX < 4 ? (minX + maxX) / 2 - nextW / 2 : minX;
    const nextY = spanY < 4 ? (minY + maxY) / 2 - nextH / 2 : minY;

    const normalized = worldPts.map((p) => ({
      x: (p.x - nextX) / nextW,
      y: (p.y - nextY) / nextH,
    }));

    return {
      x: nextX,
      y: nextY,
      w: nextW,
      h: nextH,
      rotation: 0,
      vertices: normalized,
    };
  }

  if (handle.kind === 'angle-point') {
    const normPts =
      shape.anglePoints ??
      getDefaultAnglePointsNormalized(shape.w, shape.h, shape.angleMeasure ?? 45);
    const worldPts: [Point2D, Point2D, Point2D] = [
      localToWorldPoint(shape, normPts[0].x * shape.w, normPts[0].y * shape.h),
      localToWorldPoint(shape, normPts[1].x * shape.w, normPts[1].y * shape.h),
      localToWorldPoint(shape, normPts[2].x * shape.w, normPts[2].y * shape.h),
    ];
    worldPts[handle.index] = { x: newWorldX, y: newWorldY };

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of worldPts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const nextW = Math.max(12, spanX);
    const nextH = Math.max(12, spanY);
    const nextX = spanX < 12 ? (minX + maxX) / 2 - nextW / 2 : minX;
    const nextY = spanY < 12 ? (minY + maxY) / 2 - nextH / 2 : minY;

    const nextAnglePts: [Point2D, Point2D, Point2D] = [
      { x: (worldPts[0].x - nextX) / nextW, y: (worldPts[0].y - nextY) / nextH },
      { x: (worldPts[1].x - nextX) / nextW, y: (worldPts[1].y - nextY) / nextH },
      { x: (worldPts[2].x - nextX) / nextW, y: (worldPts[2].y - nextY) / nextH },
    ];

    const computed = computeAngleFromThreePoints(worldPts[0], worldPts[1], worldPts[2]);
    return {
      x: nextX,
      y: nextY,
      w: nextW,
      h: nextH,
      rotation: 0,
      anglePoints: nextAnglePts,
      angleMeasure: computed.deg,
    };
  }

  if (handle.kind === 'transversal-end') {
    const cx = shape.x + shape.w / 2;
    const cy = shape.y + shape.h / 2;
    const unrot = rotatePointAround(newWorldX, newWorldY, cx, cy, -(shape.rotation ?? 0));
    let dx = unrot.x - cx;
    let dy = cy - unrot.y; // y up
    if (dy < 0) {
      dx = -dx;
      dy = -dy;
    }
    const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    const clampedDeg = Math.round(Math.max(15, Math.min(165, rawDeg)));
    return { transversalAngle: clampedDeg };
  }

  if (handle.kind === 'tail-tip') {
    const cx = shape.x + shape.w / 2;
    const cy = shape.y + shape.h / 2;
    const unrot = rotatePointAround(newWorldX, newWorldY, cx, cy, -(shape.rotation ?? 0));
    const normX = Math.max(0.06, Math.min(0.94, (unrot.x - shape.x) / Math.max(20, shape.w)));
    const normY = Math.max(0.84, Math.min(1.5, (unrot.y - shape.y) / Math.max(20, shape.h)));
    return { tailTip: { x: normX, y: normY } };
  }

  return {};
}



