import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
import type { Deck, Slide } from '../types/board';
import { createId, evaluateMathExpr, getTextFontCss } from './mathUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Renders every page of an uploaded PDF file into slide-ready compressed JPEG backgrounds
 * so teachers can ink and layer math tools directly over their PDF handouts or slides.
 */
export async function importPdfAsSlides(file: File): Promise<Slide[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const slides: Slide[] = [];
  const maxPages = Math.min(pdf.numPages, 30);

  for (let i = 1; i <= maxPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.4 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    canvas.width = viewport.width;
    canvas.height = viewport.height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    // Compress to JPEG so each slide fits comfortably within Firestore 1MB limit
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);

    const aspectHeight = Math.max(
      720,
      Math.min(1800, Math.round(1280 * (viewport.height / Math.max(viewport.width, 1)))),
    );

    slides.push({
      id: createId('slide'),
      order: i - 1,
      title: `${file.name.replace(/\.pdf$/i, '')} · Page ${i}`,
      backgroundType: 'pdf',
      backgroundColor: '#FFFFFF',
      backgroundAsset: dataUrl,
      canvasHeight: aspectHeight,
      strokes: [],
      elements: [],
    });
  }

  return slides;
}

function isExportColorDark(color: string): boolean {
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

function adaptExportColor(color: string, isDarkBg: boolean): string {
  const up = color.trim().toUpperCase();
  if (isDarkBg) {
    if (up === '#0F172A' || up === '#000000' || up === '#000' || up === '#111827' || up === '#1E293B') {
      return '#F1F5F9';
    }
    if (up === '#1D4ED8') return '#60A5FA';
  }
  return color;
}

/**
 * Renders a single slide onto an offscreen 1280x720 canvas for PNG or PDF export.
 */
export async function renderSlideToCanvas(slide: Slide, width = 1280, height = 720): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const bgColor = slide.backgroundColor || '#FFFFFF';
  const isDarkBg =
    slide.backgroundType !== 'pdf' &&
    slide.backgroundType !== 'image' &&
    isExportColorDark(bgColor);

  // 1. Background fill
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  // 2. Background grid / math paper
  drawBackgroundPattern(ctx, slide.backgroundType, width, height, isDarkBg);

  // 3. Background PDF or image asset (aligned top-left just like WhiteboardCanvas object-contain object-top)
  if (slide.backgroundAsset && (slide.backgroundType === 'pdf' || slide.backgroundType === 'image')) {
    await drawImageContained(ctx, slide.backgroundAsset, 0, 0, width, height, 'top');
  }

  // 4. Board elements (images, shapes, text, equations, graphs, tables, reveal summaries)
  for (const el of slide.elements) {
    ctx.save();
    if (el.kind === 'image') {
      await drawImageContained(ctx, el.src, el.x, el.y, el.w, el.h);
    } else if (el.kind === 'shape') {
      const cx = el.x + el.w / 2;
      const cy = el.y + el.h / 2;
      if (el.rotation && el.shapeKind !== 'line' && el.shapeKind !== 'arrow' && el.shapeKind !== 'double-arrow' && el.shapeKind !== 'dashed-line') {
        ctx.translate(cx, cy);
        ctx.rotate((el.rotation * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      const strokeColor = adaptExportColor(el.strokeColor, isDarkBg);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = el.strokeWidth;
      ctx.fillStyle = el.fillColor || 'transparent';
      if (el.lineStyle === 'dotted') ctx.setLineDash([2, 6]);
      else if (el.lineStyle === 'dashed' || el.dashed || el.shapeKind === 'dashed-line') ctx.setLineDash([8, 6]);

      if (el.shapeKind === 'rect') {
        if (el.fillColor && el.fillColor !== 'transparent') ctx.fillRect(el.x, el.y, el.w, el.h);
        ctx.strokeRect(el.x, el.y, el.w, el.h);
      } else if (el.shapeKind === 'circle') {
        ctx.beginPath();
        ctx.ellipse(el.x + el.w / 2, el.y + el.h / 2, Math.abs(el.w / 2), Math.abs(el.h / 2), 0, 0, Math.PI * 2);
        if (el.fillColor && el.fillColor !== 'transparent') ctx.fill();
        ctx.stroke();
      } else if (el.shapeKind === 'triangle' || el.shapeKind === 'right-triangle' || el.shapeKind === 'parallelogram' || el.shapeKind === 'trapezoid') {
        ctx.beginPath();
        if (el.shapeKind === 'right-triangle') {
          ctx.moveTo(el.x, el.y);
          ctx.lineTo(el.x, el.y + el.h);
          ctx.lineTo(el.x + el.w, el.y + el.h);
        } else if (el.shapeKind === 'parallelogram') {
          const skew = el.w * 0.22;
          ctx.moveTo(el.x + skew, el.y);
          ctx.lineTo(el.x + el.w, el.y);
          ctx.lineTo(el.x + el.w - skew, el.y + el.h);
          ctx.lineTo(el.x, el.y + el.h);
        } else if (el.shapeKind === 'trapezoid') {
          const inset = el.w * 0.2;
          ctx.moveTo(el.x + inset, el.y);
          ctx.lineTo(el.x + el.w - inset, el.y);
          ctx.lineTo(el.x + el.w, el.y + el.h);
          ctx.lineTo(el.x, el.y + el.h);
        } else {
          ctx.moveTo(el.x + el.w / 2, el.y);
          ctx.lineTo(el.x, el.y + el.h);
          ctx.lineTo(el.x + el.w, el.y + el.h);
        }
        ctx.closePath();
        if (el.fillColor && el.fillColor !== 'transparent') ctx.fill();
        ctx.stroke();
      } else if (el.shapeKind === 'axes') {
        ctx.beginPath();
        ctx.moveTo(el.x, cy);
        ctx.lineTo(el.x + el.w, cy);
        ctx.moveTo(cx, el.y);
        ctx.lineTo(cx, el.y + el.h);
        ctx.stroke();
      } else {
        const x1 = el.x;
        const y1 = el.y;
        const x2 = el.x + el.w;
        const y2 = el.y + el.h;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const showStart = el.startArrow ?? el.shapeKind === 'double-arrow';
        const showEnd = el.endArrow ?? (el.shapeKind === 'arrow' || el.shapeKind === 'double-arrow');
        ctx.setLineDash([]);
        ctx.fillStyle = strokeColor;
        const headLen = Math.max(10, el.strokeWidth * 3);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        if (showEnd) {
          ctx.beginPath();
          ctx.moveTo(x2, y2);
          ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
          ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
        if (showStart) {
          const rev = angle + Math.PI;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 - headLen * Math.cos(rev - Math.PI / 6), y1 - headLen * Math.sin(rev - Math.PI / 6));
          ctx.lineTo(x1 - headLen * Math.cos(rev + Math.PI / 6), y1 - headLen * Math.sin(rev + Math.PI / 6));
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (el.kind === 'text') {
      const textCol = adaptExportColor(el.color, isDarkBg);
      ctx.fillStyle = textCol;
      const family = getTextFontCss(el.fontFamily);
      ctx.font = `${el.bold ? 'bold ' : ''}${el.italic ? 'italic ' : ''}${el.fontSize}px ${family}`;
      ctx.textBaseline = 'top';
      const lines = el.text.split('\n');
      lines.forEach((line, idx) => {
        const ly = el.y + 8 + idx * (el.fontSize * 1.3);
        ctx.fillText(line, el.x + 8, ly, el.w - 16);
        if (el.underline && line.length > 0) {
          const lineW = Math.min(el.w - 16, ctx.measureText(line).width);
          ctx.strokeStyle = textCol;
          ctx.lineWidth = Math.max(1, el.fontSize * 0.06);
          ctx.beginPath();
          ctx.moveTo(el.x + 8, ly + el.fontSize * 1.05);
          ctx.lineTo(el.x + 8 + lineW, ly + el.fontSize * 1.05);
          ctx.stroke();
        }
      });
    } else if (el.kind === 'equation') {
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.fillRect(el.x, el.y, el.w, el.h);
      ctx.strokeRect(el.x, el.y, el.w, el.h);
      ctx.fillStyle = el.color;
      ctx.font = `600 ${Math.min(el.fontSize, 22)}px sans-serif`;
      ctx.textBaseline = 'top';
      ctx.fillText(el.plainText, el.x + 14, el.y + 14, el.w - 28);
      if (el.showSolution && el.solution) {
        const cleanSolution = el.solution
          .replace(/\$/g, '')
          .replace(/\\d?frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
          .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
          .replace(/\\pm/g, '±')
          .replace(/\\cdot/g, '·')
          .replace(/\\times/g, '×')
          .replace(/\\le/g, '≤')
          .replace(/\\ge/g, '≥')
          .replace(/\\neq/g, '≠')
          .replace(/\\approx/g, '≈')
          .replace(/\\text\{([^}]*)\}/g, '$1')
          .replace(/[{}]/g, '')
          .trim();
        ctx.fillStyle = '#059669';
        ctx.font = '500 14px sans-serif';
        ctx.fillText(`Answer: ${cleanSolution}`, el.x + 14, el.y + 50, el.w - 28);
      }
    } else if (el.kind === 'graph') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.fillRect(el.x, el.y, el.w, el.h);
      ctx.strokeRect(el.x, el.y, el.w, el.h);

      const pad = 28;
      const gx = el.x + pad;
      const gy = el.y + pad + 18;
      const gw = el.w - pad * 2;
      const gh = el.h - pad * 2 - 18;

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px sans-serif';
      ctx.fillText(el.title, el.x + 12, el.y + 18);

      const mapX = (vx: number) => gx + ((vx - el.xMin) / (el.xMax - el.xMin)) * gw;
      const mapY = (vy: number) => gy + gh - ((vy - el.yMin) / (el.yMax - el.yMin)) * gh;

      // Axes
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      if (el.yMin <= 0 && el.yMax >= 0) {
        const y0 = mapY(0);
        ctx.beginPath();
        ctx.moveTo(gx, y0);
        ctx.lineTo(gx + gw, y0);
        ctx.stroke();
      }
      if (el.xMin <= 0 && el.xMax >= 0) {
        const x0 = mapX(0);
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        ctx.lineTo(x0, gy + gh);
        ctx.stroke();
      }

      // Functions
      ctx.save();
      ctx.beginPath();
      ctx.rect(gx, gy, gw, gh);
      ctx.clip();
      const ySpan = Math.max(1e-6, el.yMax - el.yMin);
      const clipMargin = Math.max(10, ySpan * 2.5);
      for (const fn of el.functions) {
        if (!fn.visible) continue;
        ctx.strokeStyle = fn.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        let started = false;
        let prevVy: number | null = null;
        const steps = 180;
        for (let i = 0; i <= steps; i++) {
          const vx = el.xMin + ((el.xMax - el.xMin) * i) / steps;
          const vy = evaluateMathExpr(fn.expr, vx);
          if (!Number.isFinite(vy) || vy < el.yMin - clipMargin || vy > el.yMax + clipMargin) {
            started = false;
            prevVy = null;
            continue;
          }
          if (prevVy !== null && Math.abs(vy - prevVy) > ySpan * 1.5) {
            started = false;
          }
          const px = mapX(vx);
          const py = mapY(vy);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
          prevVy = vy;
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (el.kind === 'table') {
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.fillRect(el.x, el.y, el.w, el.h);
      ctx.strokeRect(el.x, el.y, el.w, el.h);
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px sans-serif';
      ctx.fillText(el.title, el.x + 12, el.y + 18);
      const colW = (el.w - 24) / Math.max(el.headers.length, 1);
      el.headers.forEach((h, c) => {
        ctx.fillStyle = '#334155';
        ctx.font = '600 12px monospace';
        ctx.fillText(h, el.x + 12 + c * colW, el.y + 42, colW - 8);
      });
      el.rows.slice(0, 6).forEach((row, r) => {
        row.forEach((cell, c) => {
          ctx.fillStyle = '#0F172A';
          ctx.font = '400 12px monospace';
          ctx.fillText(cell, el.x + 12 + c * colW, el.y + 66 + r * 20, colW - 8);
        });
      });
    } else {
      // Card summary for interactive widgets (3D, sorting, reveal, media)
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.fillRect(el.x, el.y, el.w, el.h);
      ctx.strokeRect(el.x, el.y, el.w, el.h);
      ctx.fillStyle = '#0F172A';
      ctx.font = '600 14px sans-serif';
      const cleanText = (s: string) =>
        s
          .replace(/\$/g, '')
          .replace(/\\d?frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)')
          .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
          .replace(/\\text\{([^}]*)\}/g, '$1')
          .replace(/[{}]/g, '')
          .trim();
      const label =
        el.kind === 'reveal'
          ? el.revealed
            ? `${cleanText(el.prompt)} → ${cleanText(el.answerText)}`
            : `[Hidden Reveal] ${cleanText(el.prompt)}`
          : el.title;
      ctx.fillText(label, el.x + 14, el.y + 24, el.w - 28);
    }
    ctx.restore();
  }

  // 5. Ink Strokes
  for (const s of slide.strokes) {
    if (s.points.length < 2) continue;
    ctx.save();
    ctx.globalAlpha = s.opacity;
    ctx.strokeStyle = s.penType === 'laser' ? s.color : adaptExportColor(s.color, isDarkBg);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.penType === 'chalk') {
      ctx.setLineDash([1, 2]);
    }
    ctx.lineWidth = s.width;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  return canvas;
}

function drawBackgroundPattern(
  ctx: CanvasRenderingContext2D,
  type: Slide['backgroundType'],
  width: number,
  height: number,
  isDarkBg = false,
) {
  ctx.save();
  if (type === 'grid' || type === 'coordinate') {
    const step = 32;
    ctx.strokeStyle = isDarkBg ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    if (type === 'coordinate') {
      const originY = height >= 720 ? 360 : height / 2;
      ctx.strokeStyle = isDarkBg ? 'rgba(226, 232, 240, 0.65)' : 'rgba(71, 85, 105, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(width / 2, 0);
      ctx.lineTo(width / 2, height);
      ctx.moveTo(0, originY);
      ctx.lineTo(width, originY);
      ctx.stroke();
    }
  } else if (type === 'lined') {
    ctx.strokeStyle = isDarkBg ? 'rgba(147, 197, 253, 0.24)' : 'rgba(59, 130, 246, 0.20)';
    ctx.lineWidth = 1;
    for (let y = 48; y <= height; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (type === 'isometric') {
    ctx.fillStyle = isDarkBg ? 'rgba(255, 255, 255, 0.28)' : 'rgba(100, 116, 139, 0.35)';
    for (let y = 24; y < height; y += 28) {
      const offset = (Math.round(y / 28) % 2) * 16;
      for (let x = 24 + offset; x < width; x += 32) {
        ctx.fillRect(x, y, 2, 2);
      }
    }
  } else if (type === 'polar') {
    const cx = width / 2;
    const cy = height >= 720 ? 360 : height / 2;
    ctx.strokeStyle = isDarkBg ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.10)';
    ctx.lineWidth = 1;
    for (let r = 48; r < Math.max(width, height); r += 48) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < 12; a++) {
      const rad = (a * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(rad) * 800, cy + Math.sin(rad) * 800);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawImageContained(
  ctx: CanvasRenderingContext2D,
  src: string,
  x: number,
  y: number,
  w: number,
  h: number,
  verticalAlign: 'center' | 'top' = 'center',
): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const scale = Math.min(w / img.width, h / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = x + (w - dw) / 2;
      const dy = verticalAlign === 'top' ? y : y + (h - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      resolve();
    };
    img.onerror = () => resolve();
    img.src = src;
  });
}

export async function exportDeckToPdf(deck: Deck): Promise<void> {
  const firstH = deck.slides[0]?.canvasHeight || 720;
  const pdf = new jsPDF({
    orientation: firstH > 1280 ? 'portrait' : 'landscape',
    unit: 'px',
    format: [1280, firstH],
  });

  for (let i = 0; i < deck.slides.length; i++) {
    const slideH = deck.slides[i].canvasHeight || 720;
    const canvas = await renderSlideToCanvas(deck.slides[i], 1280, slideH);
    const imgData = canvas.toDataURL('image/jpeg', 0.9);
    if (i > 0) pdf.addPage([1280, slideH], slideH > 1280 ? 'portrait' : 'landscape');
    pdf.addImage(imgData, 'JPEG', 0, 0, 1280, slideH);
  }

  const safeName = deck.title.replace(/[^a-z0-9\-_]+/gi, '_').slice(0, 60) || 'InkOver_Lesson';
  pdf.save(`${safeName}.pdf`);
}

export async function exportSlideToPng(slide: Slide): Promise<void> {
  const slideH = slide.canvasHeight || 720;
  const canvas = await renderSlideToCanvas(slide, 1280, slideH);
  const url = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slide.title.replace(/[^a-z0-9\-_]+/gi, '_') || 'slide'}.png`;
  a.click();
}

export function exportDeckAsEditableJson(deck: Deck): void {
  const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${deck.title.replace(/[^a-z0-9\-_]+/gi, '_').slice(0, 60) || 'lesson'}.inkover.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importDeckFromJsonFile(file: File): Promise<Deck> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Deck;
  if (!parsed || !Array.isArray(parsed.slides) || parsed.slides.length === 0) {
    throw new Error('Invalid InkOver board (.inkover.json) file.');
  }
  return {
    ...parsed,
    id: createId('deck'),
    origin: 'local',
    updatedAtMs: Date.now(),
  };
}
