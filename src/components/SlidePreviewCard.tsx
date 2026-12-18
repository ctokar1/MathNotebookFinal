import { useEffect, useRef } from 'react';
import type { Slide } from '../types/board';
import { getTextFontCss, resolveShapeFill } from '../lib/mathUtils';
import { drawAngleLabelOnCanvas2D, drawShapeOnCanvas2D } from '../lib/shapeCanvasRenderer';
import { renderStrokesSeamless } from '../lib/strokeRenderer';

const PREVIEW_LOGICAL_W = 1280;
const PREVIEW_LOGICAL_H = 720;
const CANVAS_W = 320;
const CANVAS_H = 180;

const previewImageCache = new Map<string, HTMLImageElement>();

function loadCachedImage(src: string, onLoad: () => void): HTMLImageElement | null {
  if (!src) return null;
  const cached = previewImageCache.get(src);
  if (cached) {
    if (cached.complete && cached.naturalWidth > 0) return cached;
    cached.addEventListener('load', onLoad, { once: true });
    return null;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  previewImageCache.set(src, img);
  img.addEventListener('load', onLoad, { once: true });
  img.src = src;
  return null;
}

function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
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

function adaptColor(color: string, darkBg: boolean): string {
  const up = color.trim().toUpperCase();
  if (darkBg && (up === '#0F172A' || up === '#142033' || up === '#000000' || up === '#111827')) {
    return '#F1F5F9';
  }
  if (!darkBg && (up === '#F8FAFC' || up === '#FFFFFF')) {
    return '#0F172A';
  }
  return color;
}

export function SlidePreviewCanvas({
  slide,
  theme,
}: {
  slide: Slide;
  theme: 'light' | 'dark';
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    const draw = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const usesDefaultBg =
        !slide.backgroundColor || slide.backgroundColor.trim().toUpperCase() === '#FFFFFF';
      const effectiveBg =
        usesDefaultBg &&
        theme === 'dark' &&
        slide.backgroundType !== 'pdf' &&
        slide.backgroundType !== 'image'
          ? '#182234'
          : slide.backgroundColor || '#FFFFFF';
      const darkBg =
        slide.backgroundType !== 'pdf' &&
        slide.backgroundType !== 'image' &&
        isHexDark(effectiveBg);

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = effectiveBg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const scale = CANVAS_W / PREVIEW_LOGICAL_W;
      ctx.save();
      ctx.scale(scale, scale);

      // Subtle paper pattern preview
      ctx.strokeStyle = darkBg ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 2;
      if (slide.backgroundType === 'grid' || slide.backgroundType === 'coordinate') {
        for (let x = 0; x <= PREVIEW_LOGICAL_W; x += 80) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, PREVIEW_LOGICAL_H);
          ctx.stroke();
        }
        for (let y = 0; y <= PREVIEW_LOGICAL_H; y += 80) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(PREVIEW_LOGICAL_W, y);
          ctx.stroke();
        }
        if (slide.backgroundType === 'coordinate') {
          ctx.strokeStyle = darkBg ? '#94A3B8' : '#334155';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(PREVIEW_LOGICAL_W / 2, 0);
          ctx.lineTo(PREVIEW_LOGICAL_W / 2, PREVIEW_LOGICAL_H);
          ctx.moveTo(0, PREVIEW_LOGICAL_H / 2);
          ctx.lineTo(PREVIEW_LOGICAL_W, PREVIEW_LOGICAL_H / 2);
          ctx.stroke();
        }
      } else if (slide.backgroundType === 'lined') {
        for (let y = 80; y < PREVIEW_LOGICAL_H; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(PREVIEW_LOGICAL_W, y);
          ctx.stroke();
        }
      } else if (slide.backgroundType === 'polar') {
        const cx = PREVIEW_LOGICAL_W / 2;
        const cy = PREVIEW_LOGICAL_H / 2;
        for (let r = 80; r <= 360; r += 80) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // PDF or Image background
      if (
        slide.backgroundAsset &&
        (slide.backgroundType === 'pdf' || slide.backgroundType === 'image')
      ) {
        const bgImg = loadCachedImage(slide.backgroundAsset, draw);
        if (bgImg) {
          const ratio = Math.min(
            PREVIEW_LOGICAL_W / Math.max(1, bgImg.naturalWidth),
            PREVIEW_LOGICAL_H / Math.max(1, bgImg.naturalHeight),
          );
          const dw = bgImg.naturalWidth * ratio;
          const dh = bgImg.naturalHeight * ratio;
          ctx.drawImage(bgImg, (PREVIEW_LOGICAL_W - dw) / 2, 0, dw, dh);
        }
      }

      // Elements preview
      for (const el of slide.elements) {
        ctx.save();
        if (el.kind === 'image') {
          const img = loadCachedImage(el.src, draw);
          if (img) {
            ctx.drawImage(img, el.x, el.y, el.w, el.h);
          } else {
            ctx.fillStyle = darkBg ? '#334155' : '#E2E8F0';
            ctx.fillRect(el.x, el.y, el.w, el.h);
          }
        } else if (el.kind === 'shape') {
          const isLine =
            el.shapeKind === 'line' ||
            el.shapeKind === 'arrow' ||
            el.shapeKind === 'double-arrow' ||
            el.shapeKind === 'dashed-line' ||
            el.shapeKind === 'dotted-line';
          if (el.rotation && !isLine) {
            const cx = el.x + el.w / 2;
            const cy = el.y + el.h / 2;
            ctx.translate(cx, cy);
            ctx.rotate((el.rotation * Math.PI) / 180);
            ctx.translate(-cx, -cy);
          }
          const resolvedFill = resolveShapeFill(el.fillColor, el.fillOpacity, darkBg);
          drawShapeOnCanvas2D(ctx, {
            kind: el.shapeKind,
            x: el.x,
            y: el.y,
            w: el.w,
            h: el.h,
            strokeColor: adaptColor(el.strokeColor, darkBg),
            fillColor: resolvedFill.color,
            fillOpacity: resolvedFill.opacity,
            strokeWidth: Math.max(3, el.strokeWidth),
            lineStyle: el.lineStyle,
            dashed: el.dashed,
            startArrow: el.startArrow,
            endArrow: el.endArrow,
            isDarkBoard: darkBg,
            axesStep: el.axesStep ?? 1,
            axesShowGrid: el.axesShowGrid ?? true,
            showTransversal: el.showTransversal ?? false,
            transversalAngle: el.transversalAngle ?? 65,
            angleMeasure: el.angleMeasure ?? 45,
            showAngleMeasure: el.showAngleMeasure ?? true,
            gridRows: el.gridRows ?? 3,
            gridCols: el.gridCols ?? 3,
            fractionNum: el.fractionNum ?? 1,
            fractionDen: el.fractionDen ?? 4,
            vertices: el.vertices,
            anglePoints: el.anglePoints,
            tailTip: el.tailTip,
          });
        } else if (el.kind === 'angle-label') {
          drawAngleLabelOnCanvas2D(ctx, el, darkBg, adaptColor(el.color, darkBg));
        } else if (el.kind === 'text') {
          ctx.fillStyle = adaptColor(el.color, darkBg);
          ctx.font = `${el.bold ? 'bold ' : ''}${Math.max(20, el.fontSize)}px ${getTextFontCss(el.fontFamily)}`;
          ctx.textBaseline = 'top';
          const lines = (el.text || '').split('\n').slice(0, 4);
          lines.forEach((line, idx) => {
            ctx.fillText(line.slice(0, 42), el.x, el.y + idx * Math.max(24, el.fontSize * 1.25));
          });
        } else {
          // Cards/widgets (graph, equation, table, webframe, model3d, reveal, sorting)
          ctx.fillStyle = darkBg ? 'rgba(30, 41, 59, 0.9)' : 'rgba(241, 245, 249, 0.95)';
          ctx.strokeStyle = darkBg ? '#475569' : '#CBD5E1';
          ctx.lineWidth = 3;
          ctx.fillRect(el.x, el.y, el.w, el.h);
          ctx.strokeRect(el.x, el.y, el.w, el.h);
          ctx.fillStyle = darkBg ? '#E2E8F0' : '#334155';
          ctx.font = 'bold 26px sans-serif';
          ctx.textBaseline = 'top';
          const tag =
            el.kind === 'equation'
              ? el.plainText || el.latex || 'Equation'
              : 'title' in el && el.title
                ? el.title
                : el.kind.toUpperCase();
          ctx.fillText(String(tag).slice(0, 24), el.x + 14, el.y + 14);
        }
        ctx.restore();
      }

      // Strokes preview (adapting dark/light ink automatically + seamless highlighter)
      if (slide.strokes.length > 0) {
        if (!scratchRef.current) {
          scratchRef.current = document.createElement('canvas');
        }
        const adaptedItems = slide.strokes.map((st) => ({
          stroke: {
            ...st,
            color: adaptColor(st.color, darkBg),
            width: Math.max(3, st.width),
          },
        }));
        renderStrokesSeamless(ctx, adaptedItems, scratchRef.current);
      }

      ctx.restore();
    };

    draw();
    return () => {
      cancelled = true;
    };
  }, [slide, theme]);

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_W}
      height={CANVAS_H}
      className="w-full h-full block object-cover pointer-events-none select-none"
    />
  );
}
