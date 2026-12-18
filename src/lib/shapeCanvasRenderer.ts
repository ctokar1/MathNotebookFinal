import type { ShapeKind } from '../types/board';
import {
  computeAngleGeometry,
  computeAxesGeometry,
  computeNumberLineGeometry,
  computeQuadrant1Geometry,
  computeTransversalSegment,
  getRegularPolygonVertices,
  getStarVertices,
} from './mathUtils';

export interface CanvasShapeRenderOptions {
  kind: ShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  strokeColor: string;
  fillColor?: string;
  fillOpacity?: number;
  strokeWidth: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  dashed?: boolean;
  startArrow?: boolean;
  endArrow?: boolean;
  isDarkBoard?: boolean;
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
}

export function drawShapeOnCanvas2D(
  ctx: CanvasRenderingContext2D,
  opts: CanvasShapeRenderOptions,
) {
  const {
    kind,
    x,
    y,
    w,
    h,
    strokeColor,
    fillColor = 'transparent',
    fillOpacity = 0,
    strokeWidth,
    lineStyle,
    dashed,
    startArrow,
    endArrow,
    isDarkBoard = false,
    axesStep = 1,
    axesShowGrid = true,
    showTransversal = false,
    transversalAngle = 65,
    angleMeasure = 45,
    showAngleMeasure = true,
    gridRows = 3,
    gridCols = 3,
    fractionNum = 1,
    fractionDen = 4,
  } = opts;

  const isLine =
    kind === 'line' ||
    kind === 'arrow' ||
    kind === 'double-arrow' ||
    kind === 'dashed-line' ||
    kind === 'dotted-line';

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.5, strokeWidth);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (lineStyle === 'dotted' || kind === 'dotted-line') {
    ctx.setLineDash([2, 6]);
  } else if (lineStyle === 'dashed' || dashed || kind === 'dashed-line') {
    ctx.setLineDash([8, 6]);
  }

  const hasFill = Boolean(fillColor && fillColor !== 'transparent' && fillOpacity > 0);
  const fillPath = () => {
    if (!hasFill) return;
    ctx.save();
    ctx.globalAlpha = fillOpacity;
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.restore();
  };

  if (isLine) {
    const x1 = x;
    const y1 = y;
    const x2 = x + w;
    const y2 = y + h;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const showStart = startArrow ?? kind === 'double-arrow';
    const showEnd = endArrow ?? (kind === 'arrow' || kind === 'double-arrow');
    if (showStart || showEnd) {
      ctx.setLineDash([]);
      ctx.fillStyle = strokeColor;
      const headLen = Math.max(10, strokeWidth * 3);
      const angle = Math.atan2(y2 - y1, x2 - x1);
      if (showEnd) {
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle - Math.PI / 6),
          y2 - headLen * Math.sin(angle - Math.PI / 6),
        );
        ctx.lineTo(
          x2 - headLen * Math.cos(angle + Math.PI / 6),
          y2 - headLen * Math.sin(angle + Math.PI / 6),
        );
        ctx.closePath();
        ctx.fill();
      }
      if (showStart) {
        const rev = angle + Math.PI;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(
          x1 - headLen * Math.cos(rev - Math.PI / 6),
          y1 - headLen * Math.sin(rev - Math.PI / 6),
        );
        ctx.lineTo(
          x1 - headLen * Math.cos(rev + Math.PI / 6),
          y1 - headLen * Math.sin(rev + Math.PI / 6),
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  const rx = Math.min(x, x + w);
  const ry = Math.min(y, y + h);
  const rw = Math.max(2, Math.abs(w));
  const rh = Math.max(2, Math.abs(h));

  const drawPolygon = (pts: { x: number; y: number }[]) => {
    if (pts.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(rx + pts[0].x, ry + pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(rx + pts[i].x, ry + pts[i].y);
    }
    ctx.closePath();
    fillPath();
    ctx.stroke();
  };

  const drawArrowTri = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  };

  const labelColor = isDarkBoard ? '#E2E8F0' : '#1E293B';

  switch (kind) {
    case 'rect': {
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 4);
      fillPath();
      ctx.stroke();
      break;
    }
    case 'rounded-rect': {
      const r = Math.min(24, Math.min(rw, rh) * 0.28);
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, r);
      fillPath();
      ctx.stroke();
      break;
    }
    case 'circle': {
      ctx.beginPath();
      ctx.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      fillPath();
      ctx.stroke();
      break;
    }
    case 'semicircle': {
      ctx.beginPath();
      ctx.ellipse(rx + rw / 2, ry + rh, rw / 2, rh, 0, Math.PI, 0, false);
      ctx.closePath();
      fillPath();
      ctx.stroke();
      break;
    }
    case 'triangle': {
      drawPolygon([
        { x: rw / 2, y: 0 },
        { x: 0, y: rh },
        { x: rw, y: rh },
      ]);
      break;
    }
    case 'right-triangle': {
      drawPolygon([
        { x: 0, y: 0 },
        { x: 0, y: rh },
        { x: rw, y: rh },
      ]);
      const m = Math.min(14, rw * 0.25, rh * 0.25);
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.5, strokeWidth * 0.7);
      ctx.beginPath();
      ctx.moveTo(rx, ry + rh - m);
      ctx.lineTo(rx + m, ry + rh - m);
      ctx.lineTo(rx + m, ry + rh);
      ctx.stroke();
      break;
    }
    case 'diamond': {
      drawPolygon([
        { x: rw / 2, y: 0 },
        { x: rw, y: rh / 2 },
        { x: rw / 2, y: rh },
        { x: 0, y: rh / 2 },
      ]);
      break;
    }
    case 'parallelogram': {
      drawPolygon([
        { x: rw * 0.22, y: 0 },
        { x: rw, y: 0 },
        { x: rw * 0.78, y: rh },
        { x: 0, y: rh },
      ]);
      break;
    }
    case 'trapezoid': {
      drawPolygon([
        { x: rw * 0.2, y: 0 },
        { x: rw * 0.8, y: 0 },
        { x: rw, y: rh },
        { x: 0, y: rh },
      ]);
      break;
    }
    case 'pentagon': {
      drawPolygon(getRegularPolygonVertices(5, rw, rh));
      break;
    }
    case 'hexagon': {
      drawPolygon(getRegularPolygonVertices(6, rw, rh));
      break;
    }
    case 'octagon': {
      drawPolygon(getRegularPolygonVertices(8, rw, rh, Math.PI / 8));
      break;
    }
    case 'star': {
      drawPolygon(getStarVertices(5, rw, rh, 0.42));
      break;
    }
    case 'cross-plus': {
      const a = rw / 3;
      const b = rh / 3;
      drawPolygon([
        { x: a, y: 0 },
        { x: 2 * a, y: 0 },
        { x: 2 * a, y: b },
        { x: rw, y: b },
        { x: rw, y: 2 * b },
        { x: 2 * a, y: 2 * b },
        { x: 2 * a, y: rh },
        { x: a, y: rh },
        { x: a, y: 2 * b },
        { x: 0, y: 2 * b },
        { x: 0, y: b },
        { x: a, y: b },
      ]);
      break;
    }
    case 'speech-bubble': {
      const bodyH = rh * 0.78;
      const r = Math.min(14, Math.min(rw, bodyH) * 0.25);
      ctx.beginPath();
      ctx.moveTo(rx + r, ry);
      ctx.lineTo(rx + rw - r, ry);
      ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + r);
      ctx.lineTo(rx + rw, ry + bodyH - r);
      ctx.quadraticCurveTo(rx + rw, ry + bodyH, rx + rw - r, ry + bodyH);
      ctx.lineTo(rx + rw * 0.36, ry + bodyH);
      ctx.lineTo(rx + rw * 0.18, ry + rh);
      ctx.lineTo(rx + rw * 0.22, ry + bodyH);
      ctx.lineTo(rx + r, ry + bodyH);
      ctx.quadraticCurveTo(rx, ry + bodyH, rx, ry + bodyH - r);
      ctx.lineTo(rx, ry + r);
      ctx.quadraticCurveTo(rx, ry, rx + r, ry);
      ctx.closePath();
      fillPath();
      ctx.stroke();
      break;
    }
    case 'brace-left': {
      const mx = rx + rw * 0.55;
      const r = Math.min(14, rw * 0.35, rh * 0.18);
      ctx.beginPath();
      ctx.moveTo(rx + rw, ry + 2);
      ctx.quadraticCurveTo(mx, ry + 2, mx, ry + r + 2);
      ctx.lineTo(mx, ry + rh / 2 - r);
      ctx.quadraticCurveTo(mx, ry + rh / 2, rx + 2, ry + rh / 2);
      ctx.quadraticCurveTo(mx, ry + rh / 2, mx, ry + rh / 2 + r);
      ctx.lineTo(mx, ry + rh - r - 2);
      ctx.quadraticCurveTo(mx, ry + rh - 2, rx + rw, ry + rh - 2);
      ctx.stroke();
      break;
    }
    case 'grid-box': {
      const rows = Math.max(1, Math.min(12, Math.round(gridRows)));
      const cols = Math.max(1, Math.min(12, Math.round(gridCols)));
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      fillPath();
      ctx.stroke();
      ctx.beginPath();
      for (let c = 1; c < cols; c++) {
        ctx.moveTo(rx + (rw * c) / cols, ry);
        ctx.lineTo(rx + (rw * c) / cols, ry + rh);
      }
      for (let r = 1; r < rows; r++) {
        ctx.moveTo(rx, ry + (rh * r) / rows);
        ctx.lineTo(rx + rw, ry + (rh * r) / rows);
      }
      ctx.stroke();
      break;
    }
    case 'fraction-bar': {
      const den = Math.max(1, Math.min(16, Math.round(fractionDen)));
      const num = Math.max(0, Math.min(den, Math.round(fractionNum)));
      if (num > 0) {
        ctx.save();
        ctx.fillStyle = hasFill ? fillColor : strokeColor;
        ctx.globalAlpha = hasFill ? fillOpacity : 0.26;
        ctx.fillRect(rx, ry, (rw * num) / den, rh);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.rect(rx, ry, rw, rh);
      ctx.stroke();
      if (den > 1) {
        ctx.beginPath();
        for (let i = 1; i < den; i++) {
          ctx.moveTo(rx + (rw * i) / den, ry);
          ctx.lineTo(rx + (rw * i) / den, ry + rh);
        }
        ctx.stroke();
      }
      break;
    }
    case 'perpendicular': {
      const baseY = ry + rh - 4;
      const cx = rx + rw / 2;
      ctx.beginPath();
      ctx.moveTo(rx, baseY);
      ctx.lineTo(rx + rw, baseY);
      ctx.moveTo(cx, ry + 4);
      ctx.lineTo(cx, baseY);
      ctx.stroke();
      const sq = Math.min(14, rw * 0.2, rh * 0.25);
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.5, strokeWidth * 0.7);
      ctx.beginPath();
      ctx.moveTo(cx, baseY - sq);
      ctx.lineTo(cx + sq, baseY - sq);
      ctx.lineTo(cx + sq, baseY);
      ctx.stroke();
      break;
    }
    case 'parallel-lines': {
      const y1 = ry + rh * 0.28;
      const y2 = ry + rh * 0.72;
      ctx.beginPath();
      ctx.moveTo(rx, y1);
      ctx.lineTo(rx + rw, y1);
      ctx.moveTo(rx, y2);
      ctx.lineTo(rx + rw, y2);
      ctx.stroke();
      const mx = rx + (showTransversal ? rw * 0.16 : rw / 2);
      ctx.save();
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.5, strokeWidth * 0.75);
      ctx.beginPath();
      ctx.moveTo(mx - 6, y1 - 5);
      ctx.lineTo(mx + 2, y1);
      ctx.lineTo(mx - 6, y1 + 5);
      ctx.moveTo(mx - 6, y2 - 5);
      ctx.lineTo(mx + 2, y2);
      ctx.lineTo(mx - 6, y2 + 5);
      ctx.stroke();
      ctx.restore();
      if (showTransversal) {
        const seg = computeTransversalSegment(rw, rh, transversalAngle);
        const tx1 = rx + seg.x1;
        const ty1 = ry + seg.y1;
        const tx2 = rx + seg.x2;
        const ty2 = ry + seg.y2;
        ctx.beginPath();
        ctx.moveTo(tx1, ty1);
        ctx.lineTo(tx2, ty2);
        ctx.stroke();
        const headLen = Math.max(7, Math.min(11, strokeWidth * 2.4 + 2));
        const ang = Math.atan2(ty2 - ty1, tx2 - tx1);
        ctx.setLineDash([]);
        ctx.fillStyle = strokeColor;
        drawArrowTri(
          tx2,
          ty2,
          tx2 - headLen * Math.cos(ang - Math.PI / 6),
          ty2 - headLen * Math.sin(ang - Math.PI / 6),
          tx2 - headLen * Math.cos(ang + Math.PI / 6),
          ty2 - headLen * Math.sin(ang + Math.PI / 6),
        );
        const rev = ang + Math.PI;
        drawArrowTri(
          tx1,
          ty1,
          tx1 - headLen * Math.cos(rev - Math.PI / 6),
          ty1 - headLen * Math.sin(rev - Math.PI / 6),
          tx1 - headLen * Math.cos(rev + Math.PI / 6),
          ty1 - headLen * Math.sin(rev + Math.PI / 6),
        );
      }
      break;
    }
    case 'angle-acute': {
      const g = computeAngleGeometry(rw, rh, angleMeasure);
      const vx = rx + g.vx;
      const vy = ry + g.vy;
      ctx.beginPath();
      ctx.moveTo(rx + g.p2x, ry + g.p2y);
      ctx.lineTo(vx, vy);
      ctx.lineTo(rx + g.p1x, ry + g.p1y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (g.isRightAngle) {
        const sq = Math.min(16, g.arcR);
        ctx.lineWidth = Math.max(1.5, strokeWidth * 0.75);
        ctx.beginPath();
        ctx.moveTo(vx, vy - sq);
        ctx.lineTo(vx + sq, vy - sq);
        ctx.lineTo(vx + sq, vy);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(vx, vy, g.arcR, 0, -g.rad, true);
        ctx.stroke();
      }
      if (showAngleMeasure && rw >= 48 && rh >= 40) {
        ctx.fillStyle = labelColor;
        ctx.font = "600 12px 'IBM Plex Mono', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.labelText, rx + g.labelX, ry + g.labelY);
      }
      break;
    }
    case 'venn-2': {
      const r = Math.min(rw * 0.33, rh * 0.48);
      const cy = ry + rh / 2;
      ctx.beginPath();
      ctx.ellipse(rx + rw * 0.35, cy, r, Math.min(r, rh / 2), 0, 0, Math.PI * 2);
      fillPath();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(rx + rw * 0.65, cy, r, Math.min(r, rh / 2), 0, 0, Math.PI * 2);
      fillPath();
      ctx.stroke();
      break;
    }
    case 'parabola': {
      ctx.beginPath();
      ctx.moveTo(rx + 4, ry + 4);
      ctx.quadraticCurveTo(rx + rw / 2, ry + rh * 1.92, rx + rw - 4, ry + 4);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1.2, strokeWidth * 0.6);
      ctx.beginPath();
      ctx.moveTo(rx + rw / 2, ry);
      ctx.lineTo(rx + rw / 2, ry + rh);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'abs-v': {
      ctx.beginPath();
      ctx.moveTo(rx + 4, ry + 4);
      ctx.lineTo(rx + rw / 2, ry + rh - 4);
      ctx.lineTo(rx + rw - 4, ry + 4);
      ctx.stroke();
      break;
    }
    case 'sine-wave': {
      const cy = ry + rh / 2;
      const amp = rh * 0.42;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = Math.max(1.2, strokeWidth * 0.6);
      ctx.beginPath();
      ctx.moveTo(rx, cy);
      ctx.lineTo(rx + rw, cy);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = rx + t * rw;
        const py = cy - Math.sin(t * Math.PI * 2) * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      break;
    }
    case 'cos-wave': {
      const cy = ry + rh / 2;
      const amp = rh * 0.42;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = Math.max(1.2, strokeWidth * 0.6);
      ctx.beginPath();
      ctx.moveTo(rx, cy);
      ctx.lineTo(rx + rw, cy);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = rx + t * rw;
        const py = cy - Math.cos(t * Math.PI * 2) * amp;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      break;
    }
    case 'cube': {
      const dx = rw * 0.24;
      const dy = rh * 0.24;
      const fw = rw - dx;
      const fh = rh - dy;
      if (hasFill) {
        ctx.save();
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(rx, ry + dy);
        ctx.lineTo(rx + dx, ry);
        ctx.lineTo(rx + rw, ry);
        ctx.lineTo(rx + rw, ry + fh);
        ctx.lineTo(rx + fw, ry + rh);
        ctx.lineTo(rx, ry + rh);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.rect(rx, ry + dy, fw, fh);
      ctx.moveTo(rx, ry + dy);
      ctx.lineTo(rx + dx, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.lineTo(rx + rw, ry + fh);
      ctx.lineTo(rx + fw, ry + rh);
      ctx.moveTo(rx + fw, ry + dy);
      ctx.lineTo(rx + rw, ry);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(rx + dx, ry);
      ctx.lineTo(rx + dx, ry + fh);
      ctx.lineTo(rx, ry + rh);
      ctx.moveTo(rx + dx, ry + fh);
      ctx.lineTo(rx + rw, ry + fh);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cylinder': {
      const erx = rw / 2;
      const ery = Math.min(20, rh * 0.16);
      const topCy = ry + ery;
      const botCy = ry + rh - ery;
      if (hasFill) {
        ctx.save();
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.ellipse(rx + erx, topCy, erx, ery, 0, Math.PI, 0, false);
        ctx.lineTo(rx + rw, botCy);
        ctx.ellipse(rx + erx, botCy, erx, ery, 0, 0, Math.PI, false);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.ellipse(rx + erx, topCy, erx, ery, 0, 0, Math.PI * 2);
      ctx.moveTo(rx, topCy);
      ctx.lineTo(rx, botCy);
      ctx.moveTo(rx + rw, topCy);
      ctx.lineTo(rx + rw, botCy);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(rx + erx, botCy, erx, ery, 0, 0, Math.PI, false);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(rx + erx, botCy, erx, ery, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'cone': {
      const erx = rw / 2;
      const ery = Math.min(20, rh * 0.16);
      const botCy = ry + rh - ery;
      if (hasFill) {
        ctx.save();
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(rx + erx, ry);
        ctx.lineTo(rx + rw, botCy);
        ctx.ellipse(rx + erx, botCy, erx, ery, 0, 0, Math.PI, false);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(rx + erx, ry);
      ctx.lineTo(rx, botCy);
      ctx.moveTo(rx + erx, ry);
      ctx.lineTo(rx + rw, botCy);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(rx + erx, botCy, erx, ery, 0, 0, Math.PI, false);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(rx + erx, botCy, erx, ery, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'sphere': {
      const erx = rw / 2;
      const ery = rh / 2;
      const cx = rx + erx;
      const cy = ry + ery;
      ctx.beginPath();
      ctx.ellipse(cx, cy, erx, ery, 0, 0, Math.PI * 2);
      fillPath();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, erx, ery * 0.3, 0, 0, Math.PI, false);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(cx, cy, erx, ery * 0.3, 0, Math.PI, Math.PI * 2, false);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'pyramid': {
      const apex = { x: rx + rw * 0.5, y: ry };
      const p1 = { x: rx, y: ry + rh * 0.84 };
      const p2 = { x: rx + rw * 0.68, y: ry + rh };
      const p3 = { x: rx + rw, y: ry + rh * 0.72 };
      const p4 = { x: rx + rw * 0.32, y: ry + rh * 0.58 };
      if (hasFill) {
        ctx.save();
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(apex.x, apex.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.moveTo(apex.x, apex.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(apex.x, apex.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'triangular-prism': {
      const fTop = { x: rx + rw * 0.28, y: ry + rh * 0.24 };
      const fLeft = { x: rx, y: ry + rh };
      const fRight = { x: rx + rw * 0.58, y: ry + rh };
      const bTop = { x: rx + rw * 0.7, y: ry };
      const bLeft = { x: rx + rw * 0.42, y: ry + rh * 0.76 };
      const bRight = { x: rx + rw, y: ry + rh * 0.76 };
      if (hasFill) {
        ctx.save();
        ctx.globalAlpha = fillOpacity;
        ctx.fillStyle = fillColor;
        ctx.beginPath();
        ctx.moveTo(fLeft.x, fLeft.y);
        ctx.lineTo(fTop.x, fTop.y);
        ctx.lineTo(bTop.x, bTop.y);
        ctx.lineTo(bRight.x, bRight.y);
        ctx.lineTo(fRight.x, fRight.y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(fTop.x, fTop.y);
      ctx.lineTo(fLeft.x, fLeft.y);
      ctx.lineTo(fRight.x, fRight.y);
      ctx.closePath();
      ctx.moveTo(fTop.x, fTop.y);
      ctx.lineTo(bTop.x, bTop.y);
      ctx.lineTo(bRight.x, bRight.y);
      ctx.lineTo(fRight.x, fRight.y);
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.moveTo(bTop.x, bTop.y);
      ctx.lineTo(bLeft.x, bLeft.y);
      ctx.lineTo(bRight.x, bRight.y);
      ctx.moveTo(fLeft.x, fLeft.y);
      ctx.lineTo(bLeft.x, bLeft.y);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'axes': {
      const axes = computeAxesGeometry(rw, rh, axesStep);
      const acx = rx + axes.cx;
      const acy = ry + axes.cy;
      if (axesShowGrid && axes.tickSpacing > 0) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.strokeStyle = isDarkBoard ? 'rgba(226, 232, 240, 0.16)' : 'rgba(15, 23, 42, 0.13)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const t of axes.xTicks) {
          ctx.moveTo(rx + t.pos, ry);
          ctx.lineTo(rx + t.pos, ry + rh);
        }
        for (const t of axes.yTicks) {
          ctx.moveTo(rx, ry + t.pos);
          ctx.lineTo(rx + rw, ry + t.pos);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(rx, acy);
      ctx.lineTo(rx + rw, acy);
      ctx.moveTo(acx, ry);
      ctx.lineTo(acx, ry + rh);
      ctx.stroke();

      ctx.setLineDash([]);
      const arrowLen = Math.max(7, Math.min(12, strokeWidth * 2.5 + 3));
      const arrowHalf = arrowLen * 0.45;
      ctx.fillStyle = strokeColor;
      drawArrowTri(rx + rw, acy, rx + rw - arrowLen, acy - arrowHalf, rx + rw - arrowLen, acy + arrowHalf);
      drawArrowTri(rx, acy, rx + arrowLen, acy - arrowHalf, rx + arrowLen, acy + arrowHalf);
      drawArrowTri(acx, ry, acx - arrowHalf, ry + arrowLen, acx + arrowHalf, ry + arrowLen);
      drawArrowTri(acx, ry + rh, acx - arrowHalf, ry + rh - arrowLen, acx + arrowHalf, ry + rh - arrowLen);

      if (axes.tickSpacing > 0) {
        ctx.lineWidth = Math.max(1.2, strokeWidth * 0.65);
        ctx.beginPath();
        for (const t of axes.xTicks) {
          ctx.moveTo(rx + t.pos, acy - 4);
          ctx.lineTo(rx + t.pos, acy + 4);
        }
        for (const t of axes.yTicks) {
          ctx.moveTo(acx - 4, ry + t.pos);
          ctx.lineTo(acx + 4, ry + t.pos);
        }
        ctx.stroke();
        ctx.fillStyle = labelColor;
        ctx.font = "600 10px 'IBM Plex Mono', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const t of axes.xTicks) {
          if (t.showLabel) ctx.fillText(t.label, rx + t.pos, acy + 6);
        }
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const t of axes.yTicks) {
          if (t.showLabel) ctx.fillText(t.label, acx - 7, ry + t.pos);
        }
      }
      if (rw >= 48 && rh >= 48) {
        ctx.fillStyle = labelColor;
        ctx.font = "italic 700 13px 'Fraunces', Georgia, serif";
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('x', rx + rw - 8, acy - 6);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('y', acx + 10, ry + 4);
      }
      break;
    }
    case 'quadrant-1': {
      const q = computeQuadrant1Geometry(rw, rh, axesStep);
      const ox = rx + q.ox;
      const oy = ry + q.oy;
      if (axesShowGrid && q.tickSpacing > 0) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.strokeStyle = isDarkBoard ? 'rgba(226, 232, 240, 0.16)' : 'rgba(15, 23, 42, 0.13)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const t of q.xTicks) {
          ctx.moveTo(rx + t.pos, ry);
          ctx.lineTo(rx + t.pos, oy);
        }
        for (const t of q.yTicks) {
          ctx.moveTo(ox, ry + t.pos);
          ctx.lineTo(rx + rw, ry + t.pos);
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(rx + rw, oy);
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox, ry);
      ctx.stroke();

      ctx.setLineDash([]);
      const arrowLen = Math.max(7, Math.min(12, strokeWidth * 2.5 + 3));
      const arrowHalf = arrowLen * 0.45;
      ctx.fillStyle = strokeColor;
      drawArrowTri(rx + rw, oy, rx + rw - arrowLen, oy - arrowHalf, rx + rw - arrowLen, oy + arrowHalf);
      drawArrowTri(ox, ry, ox - arrowHalf, ry + arrowLen, ox + arrowHalf, ry + arrowLen);

      if (q.tickSpacing > 0) {
        ctx.lineWidth = Math.max(1.2, strokeWidth * 0.65);
        ctx.beginPath();
        for (const t of q.xTicks) {
          ctx.moveTo(rx + t.pos, oy - 4);
          ctx.lineTo(rx + t.pos, oy + 4);
        }
        for (const t of q.yTicks) {
          ctx.moveTo(ox - 4, ry + t.pos);
          ctx.lineTo(ox + 4, ry + t.pos);
        }
        ctx.stroke();

        ctx.fillStyle = labelColor;
        ctx.font = "600 10px 'IBM Plex Mono', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const t of q.xTicks) {
          if (t.showLabel) ctx.fillText(t.label, rx + t.pos, oy + 6);
        }
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (const t of q.yTicks) {
          if (t.showLabel) ctx.fillText(t.label, ox - 7, ry + t.pos);
        }
        ctx.fillText('0', ox - 6, oy + 8);
      }
      if (rw >= 54 && rh >= 54) {
        ctx.fillStyle = labelColor;
        ctx.font = "italic 700 13px 'Fraunces', Georgia, serif";
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('x', rx + rw - 8, oy - 6);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('y', ox + 10, ry + 4);
      }
      break;
    }
    case 'number-line': {
      const nl = computeNumberLineGeometry(rw, rh, axesStep);
      const acy = ry + nl.cy;
      ctx.beginPath();
      ctx.moveTo(rx, acy);
      ctx.lineTo(rx + rw, acy);
      ctx.stroke();
      ctx.setLineDash([]);
      const arrowLen = Math.max(7, Math.min(12, strokeWidth * 2.5 + 3));
      const arrowHalf = arrowLen * 0.45;
      ctx.fillStyle = strokeColor;
      drawArrowTri(rx + rw, acy, rx + rw - arrowLen, acy - arrowHalf, rx + rw - arrowLen, acy + arrowHalf);
      drawArrowTri(rx, acy, rx + arrowLen, acy - arrowHalf, rx + arrowLen, acy + arrowHalf);

      if (nl.tickSpacing > 0) {
        ctx.lineWidth = Math.max(1.2, strokeWidth * 0.65);
        ctx.beginPath();
        for (const t of nl.ticks) {
          const tickH = t.index === 0 ? 7 : 4.5;
          ctx.moveTo(rx + t.pos, acy - tickH);
          ctx.lineTo(rx + t.pos, acy + tickH);
        }
        ctx.stroke();
        ctx.fillStyle = labelColor;
        ctx.font = "600 10px 'IBM Plex Mono', monospace";
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const t of nl.ticks) {
          if (t.showLabel) ctx.fillText(t.label, rx + t.pos, acy + 9);
        }
      }
      break;
    }
  }

  ctx.restore();
}
