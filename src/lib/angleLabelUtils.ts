import type {
  AngleLabelBinding,
  AngleLabelElement,
  BoardElement,
  Slide,
} from '../types/board';
import {
  computeAngleGeometry,
  computeAxesGeometry,
  computeQuadrant1Geometry,
  computeTransversalSegment,
  getShapeVerticesLocal,
  localToWorldPoint,
  type Point2D,
} from './mathUtils';

export interface WorldSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  sourceId: string;
  segmentKey: string;
  allowReflex?: boolean;
}

export interface AngleSectorCandidate {
  vx: number;
  vy: number;
  startAngleRad: number;
  sweepRad: number;
  measureDeg: number;
  arcRadius: number;
  score: number;
  binding: AngleLabelBinding;
}

function isLineShape(kind: string): boolean {
  return (
    kind === 'line' ||
    kind === 'arrow' ||
    kind === 'double-arrow' ||
    kind === 'dashed-line' ||
    kind === 'dotted-line'
  );
}

function rdpSimplify(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const lenSq = dx * dx + dy * dy;

  let maxDist = 0;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    let dist: number;
    if (lenSq < 1e-6) {
      dist = Math.hypot(p.x - first.x, p.y - first.y);
    } else {
      const t = ((p.x - first.x) * dx + (p.y - first.y) * dy) / lenSq;
      const projX = first.x + t * dx;
      const projY = first.y + t * dy;
      dist = Math.hypot(p.x - projX, p.y - projY);
    }
    if (dist > maxDist) {
      maxDist = dist;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(pts.slice(0, maxIdx + 1), epsilon);
    const right = rdpSimplify(pts.slice(maxIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export function extractSlideSegments(slide: Slide, minLen = 8): WorldSegment[] {
  const segments: WorldSegment[] = [];

  const pushSeg = (
    a: Point2D,
    b: Point2D,
    sourceId: string,
    segmentKey: string,
    allowReflex = false,
  ) => {
    if (Math.hypot(b.x - a.x, b.y - a.y) < minLen) return;
    segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, sourceId, segmentKey, allowReflex });
  };

  for (const el of slide.elements) {
    if (el.kind !== 'shape') continue;

    if (isLineShape(el.shapeKind)) {
      pushSeg({ x: el.x, y: el.y }, { x: el.x + el.w, y: el.y + el.h }, el.id, `${el.id}:line`);
      continue;
    }

    const rx = Math.min(el.x, el.x + el.w);
    const ry = Math.min(el.y, el.y + el.h);
    const rw = Math.max(2, Math.abs(el.w));
    const rh = Math.max(2, Math.abs(el.h));
    const box = { x: rx, y: ry, w: rw, h: rh, rotation: el.rotation };
    const toW = (lx: number, ly: number) => localToWorldPoint(box, lx, ly);

    if (el.shapeKind === 'parallel-lines') {
      const y1 = rh * 0.28;
      const y2 = rh * 0.72;
      pushSeg(toW(0, y1), toW(rw, y1), el.id, `${el.id}:par-top`);
      pushSeg(toW(0, y2), toW(rw, y2), el.id, `${el.id}:par-bot`);
      if (el.showTransversal) {
        const seg = computeTransversalSegment(rw, rh, el.transversalAngle ?? 65);
        pushSeg(toW(seg.x1, seg.y1), toW(seg.x2, seg.y2), el.id, `${el.id}:par-trans`);
      }
      continue;
    }

    if (el.shapeKind === 'perpendicular') {
      const verts = getShapeVerticesLocal('perpendicular', rw, rh, el.vertices);
      if (verts && verts.length >= 4) {
        const p0 = toW(verts[0].x, verts[0].y);
        const p1 = toW(verts[1].x, verts[1].y);
        const p2 = toW(verts[2].x, verts[2].y);
        const p3 = toW(verts[3].x, verts[3].y);
        pushSeg(p0, p1, el.id, `${el.id}:perp-0`);
        pushSeg(p1, p2, el.id, `${el.id}:perp-1`);
        pushSeg(p1, p3, el.id, `${el.id}:perp-2`);
      }
      continue;
    }

    if (el.shapeKind === 'angle-acute') {
      const allowReflex = (el.angleMeasure ?? 45) > 180;
      if (el.anglePoints) {
        const p0 = toW(el.anglePoints[0].x * rw, el.anglePoints[0].y * rh);
        const pv = toW(el.anglePoints[1].x * rw, el.anglePoints[1].y * rh);
        const p2 = toW(el.anglePoints[2].x * rw, el.anglePoints[2].y * rh);
        pushSeg(pv, p0, el.id, `${el.id}:ang-arm1`, allowReflex);
        pushSeg(pv, p2, el.id, `${el.id}:ang-arm2`, allowReflex);
      } else {
        const g = computeAngleGeometry(rw, rh, el.angleMeasure ?? 45);
        const pv = toW(g.vx, g.vy);
        pushSeg(pv, toW(g.p1x, g.p1y), el.id, `${el.id}:ang-arm1`, allowReflex);
        pushSeg(pv, toW(g.p2x, g.p2y), el.id, `${el.id}:ang-arm2`, allowReflex);
      }
      continue;
    }

    if (el.shapeKind === 'abs-v') {
      const verts = getShapeVerticesLocal('abs-v', rw, rh, el.vertices);
      if (verts && verts.length >= 3) {
        const p0 = toW(verts[0].x, verts[0].y);
        const p1 = toW(verts[1].x, verts[1].y);
        const p2 = toW(verts[2].x, verts[2].y);
        pushSeg(p0, p1, el.id, `${el.id}:abs-0`);
        pushSeg(p1, p2, el.id, `${el.id}:abs-1`);
      }
      continue;
    }

    const polyVerts = getShapeVerticesLocal(el.shapeKind, rw, rh, el.vertices);
    if (polyVerts && polyVerts.length >= 3) {
      const worldVerts = polyVerts.map((v) => toW(v.x, v.y));
      for (let i = 0; i < worldVerts.length; i++) {
        pushSeg(worldVerts[i], worldVerts[(i + 1) % worldVerts.length], el.id, `${el.id}:edge-${i}`);
      }
      continue;
    }

    if (el.shapeKind === 'rect' || el.shapeKind === 'rounded-rect' || el.shapeKind === 'grid-box' || el.shapeKind === 'fraction-bar') {
      const tl = toW(0, 0);
      const tr = toW(rw, 0);
      const br = toW(rw, rh);
      const bl = toW(0, rh);
      pushSeg(tl, tr, el.id, `${el.id}:edge-0`);
      pushSeg(tr, br, el.id, `${el.id}:edge-1`);
      pushSeg(br, bl, el.id, `${el.id}:edge-2`);
      pushSeg(bl, tl, el.id, `${el.id}:edge-3`);
      continue;
    }

    if (el.shapeKind === 'axes') {
      const axes = computeAxesGeometry(rw, rh, el.axesStep ?? 1);
      pushSeg(toW(0, axes.cy), toW(rw, axes.cy), el.id, `${el.id}:x-axis`);
      pushSeg(toW(axes.cx, 0), toW(axes.cx, rh), el.id, `${el.id}:y-axis`);
      continue;
    }

    if (el.shapeKind === 'quadrant-1') {
      const q = computeQuadrant1Geometry(rw, rh, el.axesStep ?? 1);
      pushSeg(toW(q.ox, q.oy), toW(rw, q.oy), el.id, `${el.id}:x-axis`);
      pushSeg(toW(q.ox, q.oy), toW(q.ox, 0), el.id, `${el.id}:y-axis`);
      continue;
    }
  }

  // Extract straight or polyline segments from pen strokes
  for (const stroke of slide.strokes) {
    if (stroke.penType === 'laser' || stroke.points.length < 2) continue;
    const rawPts: Point2D[] = stroke.points.map((p) => ({ x: p.x, y: p.y }));
    const simplified = rdpSimplify(rawPts, 5.5);
    for (let i = 0; i < simplified.length - 1; i++) {
      const a = simplified[i];
      const b = simplified[i + 1];
      if (Math.hypot(b.x - a.x, b.y - a.y) >= 26) {
        pushSeg(a, b, stroke.id, `${stroke.id}:seg-${i}`);
      }
    }
  }

  return segments;
}

interface OutwardRay {
  angle: number;
  reach: number;
  allowReflex: boolean;
  sourceId: string;
  segmentKey: string;
  dirSign: 1 | -1;
}

interface VertexCluster {
  x: number;
  y: number;
  count: number;
  rays: OutwardRay[];
}

const TWO_PI = Math.PI * 2;

function normAngle(a: number): number {
  const r = a % TWO_PI;
  return r <= -Math.PI ? r + TWO_PI : r > Math.PI ? r - TWO_PI : r;
}

function normPos(a: number): number {
  return ((a % TWO_PI) + TWO_PI) % TWO_PI;
}

function angleDiffAbs(a: number, b: number): number {
  const d = Math.abs(normPos(a) - normPos(b));
  return Math.min(d, TWO_PI - d);
}

export function findAngleSectorAtPoint(
  worldPt: Point2D,
  segments: WorldSegment[],
): AngleSectorCandidate | null {
  if (segments.length < 2) return null;

  const clusters: VertexCluster[] = [];
  const addVertexWithRays = (vx: number, vy: number, newRays: OutwardRay[]) => {
    if (newRays.length === 0) return;
    let target: VertexCluster | null = null;
    for (const c of clusters) {
      if (Math.hypot(c.x - vx, c.y - vy) <= 10) {
        target = c;
        break;
      }
    }
    if (!target) {
      target = { x: vx, y: vy, count: 1, rays: [] };
      clusters.push(target);
    } else {
      target.x = (target.x * target.count + vx) / (target.count + 1);
      target.y = (target.y * target.count + vy) / (target.count + 1);
      target.count += 1;
    }

    for (const r of newRays) {
      const existing = target.rays.find((er) => angleDiffAbs(er.angle, r.angle) < 0.045);
      if (existing) {
        if (r.reach > existing.reach) existing.reach = r.reach;
        if (r.allowReflex) existing.allowReflex = true;
      } else {
        target.rays.push(r);
      }
    }
  };

  const extPx = 18;
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    const dAx = a.x2 - a.x1;
    const dAy = a.y2 - a.y1;
    const lenA = Math.hypot(dAx, dAy);
    if (lenA < 6) continue;

    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j];
      const dBx = b.x2 - b.x1;
      const dBy = b.y2 - b.y1;
      const lenB = Math.hypot(dBx, dBy);
      if (lenB < 6) continue;

      const denom = dAx * dBy - dAy * dBx;
      if (Math.abs(denom) / (lenA * lenB) < 0.015) continue; // parallel or collinear

      const qpx = b.x1 - a.x1;
      const qpy = b.y1 - a.y1;
      const t = (qpx * dBy - qpy * dBx) / denom;
      const u = (qpx * dAy - qpy * dAx) / denom;

      const tTol = extPx / lenA;
      const uTol = extPx / lenB;
      if (t < -tTol || t > 1 + tTol || u < -uTol || u > 1 + uTol) continue;

      const vx = a.x1 + t * dAx;
      const vy = a.y1 + t * dAy;

      const rays: OutwardRay[] = [];
      const distA1 = Math.hypot(a.x1 - vx, a.y1 - vy);
      const distA2 = Math.hypot(a.x2 - vx, a.y2 - vy);
      if (t > -0.01 && distA1 > 10) {
        rays.push({
          angle: Math.atan2(a.y1 - vy, a.x1 - vx),
          reach: distA1,
          allowReflex: Boolean(a.allowReflex),
          sourceId: a.sourceId,
          segmentKey: a.segmentKey,
          dirSign: -1,
        });
      }
      if (t < 1.01 && distA2 > 10) {
        rays.push({
          angle: Math.atan2(a.y2 - vy, a.x2 - vx),
          reach: distA2,
          allowReflex: Boolean(a.allowReflex),
          sourceId: a.sourceId,
          segmentKey: a.segmentKey,
          dirSign: 1,
        });
      }

      const distB1 = Math.hypot(b.x1 - vx, b.y1 - vy);
      const distB2 = Math.hypot(b.x2 - vx, b.y2 - vy);
      if (u > -0.01 && distB1 > 10) {
        rays.push({
          angle: Math.atan2(b.y1 - vy, b.x1 - vx),
          reach: distB1,
          allowReflex: Boolean(b.allowReflex),
          sourceId: b.sourceId,
          segmentKey: b.segmentKey,
          dirSign: -1,
        });
      }
      if (u < 1.01 && distB2 > 10) {
        rays.push({
          angle: Math.atan2(b.y2 - vy, b.x2 - vx),
          reach: distB2,
          allowReflex: Boolean(b.allowReflex),
          sourceId: b.sourceId,
          segmentKey: b.segmentKey,
          dirSign: 1,
        });
      }

      if (rays.length >= 2) {
        addVertexWithRays(vx, vy, rays);
      }
    }
  }

  let best: AngleSectorCandidate | null = null;

  for (const cluster of clusters) {
    if (cluster.rays.length < 2) continue;
    const rays = [...cluster.rays].sort((r1, r2) => r1.angle - r2.angle);

    const dx = worldPt.x - cluster.x;
    const dy = worldPt.y - cluster.y;
    const clickDist = Math.hypot(dx, dy);
    if (clickDist < 3) continue;
    const clickAngle = Math.atan2(dy, dx);

    for (let i = 0; i < rays.length; i++) {
      const r1 = rays[i];
      const r2 = rays[(i + 1) % rays.length];
      const sweepRad = normPos(r2.angle - r1.angle);
      if (sweepRad <= 0.03) continue;

      const isReflex = sweepRad > Math.PI + 0.02;
      const isFlat = Math.abs(sweepRad - Math.PI) <= 0.02;
      if (isFlat) continue;
      if (isReflex) {
        const reflexAllowed =
          rays.length === 2 &&
          r1.allowReflex &&
          r2.allowReflex &&
          r1.sourceId === r2.sourceId;
        if (!reflexAllowed) continue;
      }

      const relClick = normPos(clickAngle - r1.angle);
      if (relClick > sweepRad) continue;

      const minReach = Math.min(r1.reach, r2.reach);
      const maxReach = Math.max(r1.reach, r2.reach);
      const maxAllowDist = Math.max(maxReach * 1.2 + 40, 110);
      if (clickDist > maxAllowDist) continue;

      const arcRadius = Math.round(Math.max(14, Math.min(38, minReach * 0.42, Math.max(18, clickDist * 0.6))));
      const measureDeg = Number(((sweepRad * 180) / Math.PI).toFixed(1));
      const bisectorAngle = r1.angle + sweepRad / 2;
      const angularCenterBias = Math.abs(normAngle(clickAngle - bisectorAngle)) * 18;
      const score = clickDist + angularCenterBias;

      if (!best || score < best.score) {
        best = {
          vx: cluster.x,
          vy: cluster.y,
          startAngleRad: r1.angle,
          sweepRad,
          measureDeg,
          arcRadius,
          score,
          binding: {
            ray1: {
              sourceId: r1.sourceId,
              segmentKey: r1.segmentKey,
              dirSign: r1.dirSign,
            },
            ray2: {
              sourceId: r2.sourceId,
              segmentKey: r2.segmentKey,
              dirSign: r2.dirSign,
            },
            allowReflex: isReflex,
          },
        };
      }
    }
  }

  return best;
}

export function recomputeSlideAngleLabels(slide: Slide): Slide {
  const hasBoundLabels = slide.elements.some(
    (el) => el.kind === 'angle-label' && Boolean(el.binding),
  );
  if (!hasBoundLabels) return slide;

  const elementById = new Map<string, BoardElement>();
  for (const el of slide.elements) {
    elementById.set(el.id, el);
  }
  const strokeIds = new Set(slide.strokes.map((s) => s.id));
  const segments = extractSlideSegments(slide, 2);
  const segByKey = new Map<string, WorldSegment>();
  for (const seg of segments) {
    segByKey.set(seg.segmentKey, seg);
  }

  let changed = false;
  const nextElements: BoardElement[] = [];

  for (const el of slide.elements) {
    if (el.kind !== 'angle-label' || !el.binding) {
      nextElements.push(el);
      continue;
    }

    const { ray1, ray2, allowReflex } = el.binding;
    const exists1 = elementById.has(ray1.sourceId) || strokeIds.has(ray1.sourceId);
    const exists2 = elementById.has(ray2.sourceId) || strokeIds.has(ray2.sourceId);
    if (!exists1 || !exists2) {
      changed = true;
      continue;
    }

    const checkTransversalOff = (ref: { sourceId: string; segmentKey: string }) => {
      if (!ref.segmentKey.endsWith(':par-trans')) return false;
      const src = elementById.get(ref.sourceId);
      return src?.kind === 'shape' && src.shapeKind === 'parallel-lines' && !src.showTransversal;
    };
    if (checkTransversalOff(ray1) || checkTransversalOff(ray2)) {
      changed = true;
      continue;
    }

    const seg1 = segByKey.get(ray1.segmentKey);
    const seg2 = segByKey.get(ray2.segmentKey);
    if (!seg1 || !seg2) {
      nextElements.push(el);
      continue;
    }

    const d1x = seg1.x2 - seg1.x1;
    const d1y = seg1.y2 - seg1.y1;
    const d2x = seg2.x2 - seg2.x1;
    const d2y = seg2.y2 - seg2.y1;
    const len1 = Math.hypot(d1x, d1y);
    const len2 = Math.hypot(d2x, d2y);
    if (len1 < 2 || len2 < 2) {
      nextElements.push(el);
      continue;
    }

    const denom = d1x * d2y - d1y * d2x;
    if (Math.abs(denom) / (len1 * len2) < 0.008) {
      nextElements.push(el);
      continue;
    }

    const qpx = seg2.x1 - seg1.x1;
    const qpy = seg2.y1 - seg1.y1;
    const t = (qpx * d2y - qpy * d2x) / denom;
    const u = (qpx * d1y - qpy * d1x) / denom;

    if (ray1.sourceId !== ray2.sourceId && (t < -0.45 || t > 1.45 || u < -0.45 || u > 1.45)) {
      nextElements.push(el);
      continue;
    }

    const vx = seg1.x1 + t * d1x;
    const vy = seg1.y1 + t * d1y;
    const a1 = Math.atan2(ray1.dirSign * d1y, ray1.dirSign * d1x);
    const a2 = Math.atan2(ray2.dirSign * d2y, ray2.dirSign * d2x);

    let startAngleRad = a1;
    let sweepRad = normPos(a2 - a1);
    if (!allowReflex && sweepRad > Math.PI + 0.02) {
      startAngleRad = a2;
      sweepRad = normPos(a1 - a2);
    }
    if (sweepRad < 0.005) {
      nextElements.push(el);
      continue;
    }

    const measureDeg = Number(((sweepRad * 180) / Math.PI).toFixed(1));
    const bounds = computeAngleLabelBounds(
      vx,
      vy,
      startAngleRad,
      sweepRad,
      measureDeg,
      el.arcRadius,
      el.arcStyle,
      el.fontSize,
      el.labelOffsetX ?? 0,
      el.labelOffsetY ?? 0,
    );

    const sameGeometry =
      Math.abs(el.vx - vx) < 0.05 &&
      Math.abs(el.vy - vy) < 0.05 &&
      Math.abs(el.startAngleRad - startAngleRad) < 0.001 &&
      Math.abs(el.sweepRad - sweepRad) < 0.001 &&
      Math.abs(el.measureDeg - measureDeg) < 0.05 &&
      Math.abs(el.x - bounds.x) < 0.05 &&
      Math.abs(el.y - bounds.y) < 0.05 &&
      Math.abs(el.w - bounds.w) < 0.05 &&
      Math.abs(el.h - bounds.h) < 0.05;

    if (sameGeometry) {
      nextElements.push(el);
    } else {
      changed = true;
      nextElements.push({
        ...el,
        ...bounds,
        vx,
        vy,
        startAngleRad,
        sweepRad,
        measureDeg,
      });
    }
  }

  return changed ? { ...slide, elements: nextElements } : slide;
}

export function formatAngleLabelText(el: Pick<
  AngleLabelElement,
  'measureDeg' | 'displayMode' | 'variableText' | 'showDegreeSymbol' | 'precision'
>): string {
  if (el.displayMode === 'variable') {
    const raw = (el.variableText || 'x').trim() || 'x';
    return el.showDegreeSymbol && !raw.endsWith('°') ? `${raw}°` : raw;
  }
  const rounded =
    el.precision === 'tenth'
      ? Math.round(el.measureDeg * 10) / 10
      : Math.round(el.measureDeg);
  const numStr =
    el.precision === 'tenth' && !Number.isInteger(rounded)
      ? rounded.toFixed(1)
      : String(Math.round(rounded));
  return el.showDegreeSymbol ? `${numStr}°` : numStr;
}

export interface ComputedAngleLabelVisual {
  labelText: string;
  labelX: number;
  labelY: number;
  arcStartX: number;
  arcStartY: number;
  arcEndX: number;
  arcEndY: number;
  largeArc: boolean;
  isRightAngle: boolean;
  sqP1: Point2D;
  sqCorner: Point2D;
  sqP2: Point2D;
  arcRadii: number[];
}

export function computeAngleLabelVisual(el: AngleLabelElement): ComputedAngleLabelVisual {
  const { vx, vy, startAngleRad, sweepRad, measureDeg, arcRadius, arcStyle, fontSize } = el;
  const r = Math.max(10, Math.min(80, arcRadius || 26));
  const endAngle = startAngleRad + sweepRad;
  const arcStartX = vx + r * Math.cos(startAngleRad);
  const arcStartY = vy + r * Math.sin(startAngleRad);
  const arcEndX = vx + r * Math.cos(endAngle);
  const arcEndY = vy + r * Math.sin(endAngle);

  const isRightAngle = arcStyle === 'auto' && Math.abs(measureDeg - 90) <= 0.65;
  const sq = Math.min(18, Math.max(10, r * 0.62));
  const u1x = Math.cos(startAngleRad);
  const u1y = Math.sin(startAngleRad);
  const u2x = Math.cos(endAngle);
  const u2y = Math.sin(endAngle);
  const sqP1 = { x: vx + sq * u1x, y: vy + sq * u1y };
  const sqCorner = { x: vx + sq * (u1x + u2x), y: vy + sq * (u1y + u2y) };
  const sqP2 = { x: vx + sq * u2x, y: vy + sq * u2y };

  const bisector = startAngleRad + sweepRad / 2;
  const labelText = formatAngleLabelText(el);
  const narrowBoost = measureDeg < 28 ? 14 : measureDeg < 45 ? 6 : 0;
  const baseDist = isRightAngle
    ? sq * 1.45 + fontSize * 0.9
    : r + fontSize * 0.95 + 10 + narrowBoost;

  const labelX = vx + baseDist * Math.cos(bisector) + (el.labelOffsetX ?? 0);
  const labelY = vy + baseDist * Math.sin(bisector) + (el.labelOffsetY ?? 0);

  const arcRadii =
    arcStyle === 'triple'
      ? [Math.max(8, r - 8), Math.max(12, r - 4), r]
      : arcStyle === 'double'
        ? [Math.max(8, r - 4.5), r]
        : [r];

  return {
    labelText,
    labelX,
    labelY,
    arcStartX,
    arcStartY,
    arcEndX,
    arcEndY,
    largeArc: sweepRad > Math.PI,
    isRightAngle,
    sqP1,
    sqCorner,
    sqP2,
    arcRadii,
  };
}

export function computeAngleLabelBounds(
  vx: number,
  vy: number,
  startAngleRad: number,
  sweepRad: number,
  measureDeg: number,
  arcRadius: number,
  arcStyle: AngleLabelElement['arcStyle'],
  fontSize: number,
  labelOffsetX = 0,
  labelOffsetY = 0,
): { x: number; y: number; w: number; h: number } {
  const bisector = startAngleRad + sweepRad / 2;
  const r = Math.max(10, Math.min(80, arcRadius || 26));
  const isRightAngle = arcStyle === 'auto' && Math.abs(measureDeg - 90) <= 0.65;
  const sq = Math.min(18, Math.max(10, r * 0.62));
  const narrowBoost = measureDeg < 28 ? 14 : measureDeg < 45 ? 6 : 0;
  const baseDist = isRightAngle
    ? sq * 1.45 + fontSize * 0.9
    : r + fontSize * 0.95 + 10 + narrowBoost;

  const lx = vx + baseDist * Math.cos(bisector) + labelOffsetX;
  const ly = vy + baseDist * Math.sin(bisector) + labelOffsetY;

  const pts: Point2D[] = [
    { x: vx, y: vy },
    { x: vx + r * Math.cos(startAngleRad), y: vy + r * Math.sin(startAngleRad) },
    { x: vx + r * Math.cos(startAngleRad + sweepRad), y: vy + r * Math.sin(startAngleRad + sweepRad) },
    { x: vx + r * Math.cos(bisector), y: vy + r * Math.sin(bisector) },
    { x: lx - 26, y: ly - fontSize },
    { x: lx + 26, y: ly + fontSize },
  ];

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
  const pad = 10;
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(44, maxX - minX + pad * 2),
    h: Math.max(44, maxY - minY + pad * 2),
  };
}

export function buildAngleLabelSvgArcPath(
  vx: number,
  vy: number,
  radius: number,
  startAngleRad: number,
  sweepRad: number,
): string {
  const sx = vx + radius * Math.cos(startAngleRad);
  const sy = vy + radius * Math.sin(startAngleRad);
  const ex = vx + radius * Math.cos(startAngleRad + sweepRad);
  const ey = vy + radius * Math.sin(startAngleRad + sweepRad);
  const largeArc = sweepRad > Math.PI ? 1 : 0;
  return `M ${sx} ${sy} A ${radius} ${radius} 0 ${largeArc} 1 ${ex} ${ey}`;
}
