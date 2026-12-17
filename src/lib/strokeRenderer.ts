import type { Stroke } from '../types/board';

function hashUint(x: number): number {
  let h = x | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function smoothInteriorPoints(
  points: Stroke['points'],
  passes = 2,
): { x: number; y: number; p: number }[] {
  let curr = points.map((pt) => ({ x: pt.x, y: pt.y, p: pt.p ?? 0.5 }));
  if (curr.length < 3) return curr;

  for (let pass = 0; pass < passes; pass++) {
    const next: { x: number; y: number; p: number }[] = [curr[0]];
    for (let i = 1; i < curr.length - 1; i++) {
      const a = curr[i - 1];
      const b = curr[i];
      const c = curr[i + 1];
      next.push({
        x: a.x * 0.22 + b.x * 0.56 + c.x * 0.22,
        y: a.y * 0.22 + b.y * 0.56 + c.y * 0.22,
        p: a.p * 0.22 + b.p * 0.56 + c.p * 0.22,
      });
    }
    next.push(curr[curr.length - 1]);
    curr = next;
  }
  return curr;
}

/**
 * Samples smooth curve points along a freehand stroke so angled calligraphy nibs
 * and crayon/chalk grain distribute evenly regardless of pointer sampling speed.
 */
function sampleSmoothPoints(
  points: { x: number; y: number; p?: number }[],
  maxStepPx: number,
  maxTotalSamples = 600,
): { x: number; y: number; p: number }[] {
  if (points.length < 2) return points.map((pt) => ({ x: pt.x, y: pt.y, p: pt.p ?? 0.5 }));

  const out: { x: number; y: number; p: number }[] = [
    { x: points[0].x, y: points[0].y, p: points[0].p ?? 0.5 },
  ];

  // Build quadratic spline segments (same curve geometry as standard ballpoint)
  for (let i = 0; i < points.length - 1; i++) {
    const p0 =
      i === 0
        ? points[0]
        : {
            x: (points[i - 1].x + points[i].x) / 2,
            y: (points[i - 1].y + points[i].y) / 2,
            p: ((points[i - 1].p ?? 0.5) + (points[i].p ?? 0.5)) / 2,
          };
    const ctrl = points[i];
    const p2 =
      i === points.length - 2
        ? points[i + 1]
        : {
            x: (points[i].x + points[i + 1].x) / 2,
            y: (points[i].y + points[i + 1].y) / 2,
            p: ((points[i].p ?? 0.5) + (points[i + 1].p ?? 0.5)) / 2,
          };

    const approxLen =
      Math.hypot(ctrl.x - p0.x, ctrl.y - p0.y) + Math.hypot(p2.x - ctrl.x, p2.y - ctrl.y);
    const steps = Math.max(1, Math.min(20, Math.ceil(approxLen / maxStepPx)));

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      const x = mt * mt * p0.x + 2 * mt * t * ctrl.x + t * t * p2.x;
      const y = mt * mt * p0.y + 2 * mt * t * ctrl.y + t * t * p2.y;
      const p = (p0.p ?? 0.5) * (1 - t) + (p2.p ?? 0.5) * t;
      const lastOut = out[out.length - 1];
      if (Math.hypot(x - lastOut.x, y - lastOut.y) >= 0.6 || (i === points.length - 2 && s === steps)) {
        out.push({ x, y, p });
      }
      if (out.length >= maxTotalSamples) return out;
    }
  }

  return out;
}

function drawCalligraphyRibbonSlice(
  ctx: CanvasRenderingContext2D,
  samples: { x: number; y: number; p: number }[],
  halfWidths: number[],
) {
  if (samples.length < 2) return;

  const leftPts: { x: number; y: number }[] = [];
  const rightPts: { x: number; y: number }[] = [];
  const angles: number[] = [];

  for (let i = 0; i < samples.length; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const hw = halfWidths[i];

    angles.push(Math.atan2(dy, dx));
    leftPts.push({ x: samples[i].x + nx * hw, y: samples[i].y + ny * hw });
    rightPts.push({ x: samples[i].x - nx * hw, y: samples[i].y - ny * hw });
  }

  const first = samples[0];
  const last = samples[samples.length - 1];
  const hw0 = halfWidths[0];
  const hwEnd = halfWidths[samples.length - 1];
  const a0 = angles[0];
  const aEnd = angles[samples.length - 1];

  ctx.beginPath();
  // Start rounded cap from R[0] -> L[0]
  ctx.arc(first.x, first.y, hw0, a0 - Math.PI / 2, a0 + Math.PI / 2, true);

  // Smooth Bezier left edge forward
  for (let i = 1; i < leftPts.length - 1; i++) {
    const mx = (leftPts[i].x + leftPts[i + 1].x) / 2;
    const my = (leftPts[i].y + leftPts[i + 1].y) / 2;
    ctx.quadraticCurveTo(leftPts[i].x, leftPts[i].y, mx, my);
  }
  ctx.lineTo(leftPts[leftPts.length - 1].x, leftPts[leftPts.length - 1].y);

  // End rounded cap from L[end] -> R[end]
  ctx.arc(last.x, last.y, hwEnd, aEnd + Math.PI / 2, aEnd - Math.PI / 2, true);

  // Smooth Bezier right edge backward
  for (let i = rightPts.length - 2; i >= 1; i--) {
    const mx = (rightPts[i].x + rightPts[i - 1].x) / 2;
    const my = (rightPts[i].y + rightPts[i - 1].y) / 2;
    ctx.quadraticCurveTo(rightPts[i].x, rightPts[i].y, mx, my);
  }
  ctx.lineTo(rightPts[0].x, rightPts[0].y);

  ctx.closePath();
  ctx.fill();
}

function drawCalligraphyStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const preSmoothed = smoothInteriorPoints(stroke.points, 2);
  const samples = sampleSmoothPoints(preSmoothed, Math.max(1.8, stroke.width * 0.4), 750);
  if (samples.length < 2) return;

  // Classic 38° angled broad nib: up-right diagonals stay thin, downward/cross turns swell bold
  const nibAngle = -38 * (Math.PI / 180);
  const nibEx = Math.cos(nibAngle);
  const nibEy = Math.sin(nibAngle);

  const minHalf = Math.max(0.75, stroke.width * 0.2);
  const maxExtraHalf = Math.max(1.1, stroke.width * 0.78);

  const halfWidths: number[] = new Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[Math.max(0, i - 3)];
    const next = samples[Math.min(samples.length - 1, i + 3)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    const cross = len > 0.001 ? Math.abs((dx / len) * nibEy - (dy / len) * nibEx) : 0.7;
    const pressureBoost = 0.85 + 0.3 * (samples[i].p || 0.5);
    halfWidths[i] = (minHalf + maxExtraHalf * Math.pow(cross, 0.85)) * pressureBoost;
  }

  // Smooth half-width transitions so thickness swells like fluid ink
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < halfWidths.length - 1; i++) {
      halfWidths[i] = (halfWidths[i - 1] + halfWidths[i] * 2 + halfWidths[i + 1]) / 4;
    }
  }

  ctx.fillStyle = stroke.color;

  // Split at sharp direction reversals (cusps) so each sub-ribbon is a clean, non-self-intersecting contour
  let sliceStart = 0;
  for (let i = 1; i < samples.length - 1; i++) {
    const d1x = samples[i].x - samples[i - 1].x;
    const d1y = samples[i].y - samples[i - 1].y;
    const d2x = samples[i + 1].x - samples[i].x;
    const d2y = samples[i + 1].y - samples[i].y;
    const l1 = Math.hypot(d1x, d1y);
    const l2 = Math.hypot(d2x, d2y);
    if (l1 > 0.05 && l2 > 0.05) {
      const dot = (d1x * d2x + d1y * d2y) / (l1 * l2);
      if (dot < 0.1) {
        drawCalligraphyRibbonSlice(
          ctx,
          samples.slice(sliceStart, i + 1),
          halfWidths.slice(sliceStart, i + 1),
        );
        sliceStart = i;
      }
    }
  }

  drawCalligraphyRibbonSlice(ctx, samples.slice(sliceStart), halfWidths.slice(sliceStart));
}

function drawCrayonChalkStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const stepDist = Math.max(2.0, stroke.width * 0.42);
  const samples = sampleSmoothPoints(stroke.points, stepDist, 520);
  if (samples.length < 2) return;

  const baseSeed =
    hashString(stroke.id || 'chalk') ^
    hashUint(Math.round((stroke.points[0]?.x || 0) * 13) ^ Math.round((stroke.points[0]?.y || 0) * 31));
  const spread = Math.max(2.6, stroke.width * 0.92);
  const grainsPerStep = Math.min(9, Math.max(4, Math.round(stroke.width * 0.65) + 3));
  const minGrain = Math.max(0.95, stroke.width * 0.16);
  const maxGrain = Math.max(1.5, stroke.width * 0.36);

  // Faint broken under-tint so the crayon path reads cohesively while keeping paper grain visible
  ctx.save();
  ctx.globalAlpha = stroke.opacity * 0.14;
  ctx.lineWidth = Math.max(1.5, stroke.width * 0.68);
  ctx.setLineDash([Math.max(2, stroke.width * 0.5), Math.max(2.5, stroke.width * 0.7)]);
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) {
    ctx.lineTo(samples[i].x, samples[i].y);
  }
  ctx.stroke();
  ctx.restore();

  // Batch deterministic grain flecks into 3 opacity buckets for zero-flicker 60fps rendering
  const buckets: number[][] = [[], [], []];
  for (let i = 0; i < samples.length; i++) {
    const pt = samples[i];
    for (let g = 0; g < grainsPerStep; g++) {
      const h1 = hashUint(baseSeed ^ Math.imul(i + 1, 73856093) ^ Math.imul(g + 1, 19349663));
      const h2 = hashUint(h1 ^ 0x9e3779b9);

      const uDist = (h1 & 0xffff) / 65535;
      const uAngle = ((h1 >>> 16) & 0xffff) / 65535;
      const uSize = (h2 & 0xff) / 255;
      const uAlpha = ((h2 >>> 8) & 0xff) / 255;

      // Concentrate core wax slightly while feathering outer edges naturally
      const radial = spread * Math.pow(uDist, 0.72);
      const angle = uAngle * Math.PI * 2;
      const gx = pt.x + Math.cos(angle) * radial;
      const gy = pt.y + Math.sin(angle) * radial;
      const size = minGrain + (maxGrain - minGrain) * uSize;

      const bucketIdx = uAlpha < 0.34 ? 0 : uAlpha < 0.72 ? 1 : 2;
      buckets[bucketIdx].push(gx - size * 0.5, gy - size * 0.5, size);
    }
  }

  const bucketAlphas = [0.36, 0.64, 0.92];
  ctx.fillStyle = stroke.color;
  for (let b = 0; b < 3; b++) {
    const arr = buckets[b];
    if (arr.length === 0) continue;
    ctx.globalAlpha = stroke.opacity * bucketAlphas[b];
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 3) {
      ctx.rect(arr[k], arr[k + 1], arr[k + 2], arr[k + 2]);
    }
    ctx.fill();
  }
}

export function drawSingleStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length < 2) return;
  ctx.save();
  ctx.globalAlpha = stroke.opacity;
  ctx.strokeStyle = stroke.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.penType === 'chalk') {
    drawCrayonChalkStroke(ctx, stroke);
    ctx.restore();
    return;
  }

  if (stroke.penType === 'calligraphy') {
    drawCalligraphyStroke(ctx, stroke);
    ctx.restore();
    return;
  }

  // Standard Ballpoint, Highlighter, and Laser
  ctx.lineWidth = stroke.width;
  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
  for (let i = 1; i < stroke.points.length - 1; i++) {
    const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
    const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(stroke.points[i].x, stroke.points[i].y, midX, midY);
  }
  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export interface RenderableStrokeItem {
  stroke: Stroke;
  dx?: number;
  dy?: number;
}

/**
 * Renders a list of strokes where overlapping highlighter strokes of the same color
 * blend seamlessly at uniform opacity instead of darkening at intersections.
 */
export function renderStrokesSeamless(
  ctx: CanvasRenderingContext2D,
  items: RenderableStrokeItem[],
  scratchCanvas?: HTMLCanvasElement | null,
) {
  if (items.length === 0) return;

  const highlighterGroups = new Map<
    string,
    { opacity: number; items: RenderableStrokeItem[] }
  >();
  const regularItems: RenderableStrokeItem[] = [];

  for (const item of items) {
    if (item.stroke.points.length < 2) continue;
    if (item.stroke.penType === 'highlighter') {
      const key = `${item.stroke.color.trim().toUpperCase()}`;
      const existing = highlighterGroups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        highlighterGroups.set(key, {
          opacity: item.stroke.opacity,
          items: [item],
        });
      }
    } else {
      regularItems.push(item);
    }
  }

  // Composite each same-color highlighter group via an offscreen canvas at alpha=1.0
  if (highlighterGroups.size > 0) {
    const targetW = ctx.canvas.width;
    const targetH = ctx.canvas.height;
    const offCanvas =
      scratchCanvas ||
      (typeof document !== 'undefined' ? document.createElement('canvas') : null);

    if (offCanvas && targetW > 0 && targetH > 0) {
      if (offCanvas.width !== targetW || offCanvas.height !== targetH) {
        offCanvas.width = targetW;
        offCanvas.height = targetH;
      }
      const offCtx = offCanvas.getContext('2d');
      if (offCtx) {
        const currentTransform = ctx.getTransform();
        highlighterGroups.forEach((group) => {
          offCtx.setTransform(1, 0, 0, 1, 0, 0);
          offCtx.clearRect(0, 0, targetW, targetH);
          offCtx.setTransform(currentTransform);

          for (const item of group.items) {
            const dx = item.dx || 0;
            const dy = item.dy || 0;
            if (dx !== 0 || dy !== 0) {
              offCtx.save();
              offCtx.translate(dx, dy);
              drawSingleStroke(offCtx, { ...item.stroke, opacity: 1 });
              offCtx.restore();
            } else {
              drawSingleStroke(offCtx, { ...item.stroke, opacity: 1 });
            }
          }

          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = group.opacity;
          ctx.drawImage(offCanvas, 0, 0);
          ctx.restore();
        });
      }
    } else {
      highlighterGroups.forEach((group) => {
        for (const item of group.items) {
          const dx = item.dx || 0;
          const dy = item.dy || 0;
          if (dx !== 0 || dy !== 0) {
            ctx.save();
            ctx.translate(dx, dy);
            drawSingleStroke(ctx, item.stroke);
            ctx.restore();
          } else {
            drawSingleStroke(ctx, item.stroke);
          }
        }
      });
    }
  }

  for (const item of regularItems) {
    const dx = item.dx || 0;
    const dy = item.dy || 0;
    if (dx !== 0 || dy !== 0) {
      ctx.save();
      ctx.translate(dx, dy);
      drawSingleStroke(ctx, item.stroke);
      ctx.restore();
    } else {
      drawSingleStroke(ctx, item.stroke);
    }
  }
}
