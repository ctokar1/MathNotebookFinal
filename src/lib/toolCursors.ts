import type { PenType, ToolMode } from '../types/board';

function isHexLight(color: string): boolean {
  const clean = color.replace('#', '').trim();
  let r = 0;
  let g = 0;
  let b = 0;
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
  return 0.299 * r + 0.587 * g + 0.114 * b > 195;
}

function encodeSvgCursor(svg: string, hotX: number, hotY: number, fallback: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim();
  return `url("data:image/svg+xml,${encodeURIComponent(compact)}") ${hotX} ${hotY}, ${fallback}`;
}

const cursorCache = new Map<string, string>();

export function getBoardToolCursor(opts: {
  toolMode: ToolMode;
  penType: PenType;
  penColor: string;
  isDarkBoard: boolean;
  isPanning?: boolean;
  spacePressed?: boolean;
  readOnly?: boolean;
}): string {
  const {
    toolMode,
    penType,
    penColor,
    isDarkBoard,
    isPanning = false,
    spacePressed = false,
    readOnly = false,
  } = opts;

  const effectiveMode: ToolMode =
    readOnly || spacePressed || toolMode === 'pan' ? 'pan' : toolMode;

  const key = [
    effectiveMode,
    effectiveMode === 'pen' ? penType : '',
    effectiveMode === 'pen' ? penColor : '',
    isDarkBoard ? 'd' : 'l',
    effectiveMode === 'pan' && isPanning ? 'grab' : '',
  ].join('|');

  const cached = cursorCache.get(key);
  if (cached) return cached;

  const fgStroke = isDarkBoard ? '#F8FAFC' : '#0F172A';
  const bgHalo = isDarkBoard ? '#0F172A' : '#FFFFFF';
  const bodyFill = isDarkBoard ? '#1E293B' : '#FFFFFF';

  let result = 'default';

  if (effectiveMode === 'pan') {
    if (isPanning) {
      // Grabbing / closed hand matching toolbar Hand icon
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <g stroke="${bgHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11.5V9.5a2 2 0 0 0-4 0v2"/>
            <path d="M14 11V8.5a2 2 0 0 0-4 0V11"/>
            <path d="M10 11.5V9.5a2 2 0 0 0-4 0V15"/>
            <path d="M18 10.5a2 2 0 1 1 4 0V15a7.5 7.5 0 0 1-7.5 7.5h-2.5c-2.6 0-4.2-.8-5.6-2.2l-2.9-3a2 2 0 0 1 2.8-2.8L7 15.5"/>
          </g>
          <path d="M6 15.5V9.5a2 2 0 0 1 4 0V8.5a2 2 0 0 1 4 0V9.5a2 2 0 0 1 4 0v1a2 2 0 1 1 4 0V15a7.5 7.5 0 0 1-7.5 7.5h-2.5c-2.6 0-4.2-.8-5.6-2.2l-2.9-3a2 2 0 0 1 2.8-2.8L7 15.5Z" fill="${bodyFill}" stroke="none"/>
          <g stroke="${fgStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11.5V9.5a2 2 0 0 0-4 0v2"/>
            <path d="M14 11V8.5a2 2 0 0 0-4 0V11"/>
            <path d="M10 11.5V9.5a2 2 0 0 0-4 0V15"/>
            <path d="M18 10.5a2 2 0 1 1 4 0V15a7.5 7.5 0 0 1-7.5 7.5h-2.5c-2.6 0-4.2-.8-5.6-2.2l-2.9-3a2 2 0 0 1 2.8-2.8L7 15.5"/>
          </g>
        </svg>`;
      result = encodeSvgCursor(svg, 12, 12, 'grabbing');
    } else {
      // Open Hand matching toolbar Hand icon
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <g stroke="${bgHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/>
            <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/>
            <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/>
            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>
          </g>
          <path d="M6 14V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v2a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15Z" fill="${bodyFill}" stroke="none"/>
          <g stroke="${fgStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/>
            <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/>
            <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/>
            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>
          </g>
        </svg>`;
      result = encodeSvgCursor(svg, 12, 12, 'grab');
    }
  } else if (effectiveMode === 'select') {
    const pointerFill = isDarkBoard ? '#FFFFFF' : '#0F172A';
    const pointerStroke = isDarkBoard ? '#0F172A' : '#FFFFFF';
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z" fill="${pointerFill}" stroke="${pointerStroke}" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    result = encodeSvgCursor(svg, 4, 4, 'default');
  } else if (effectiveMode === 'eraser') {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" fill="${bodyFill}" stroke="${bgHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M5.082 11.09 2.586 13.586a2 2 0 0 0 0 2.828l3.994 3.999A2 2 0 0 0 8 21h4.834l1.076-1.082z" fill="#FDA4AF"/>
        <path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21" stroke="${fgStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="m5.082 11.09 8.828 8.828" stroke="${fgStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    result = encodeSvgCursor(svg, 6, 20, 'crosshair');
  } else if (effectiveMode === 'pen') {
    const lightInk = isHexLight(penColor);
    const outerHalo = lightInk ? '#0F172A' : isDarkBoard ? '#0F172A' : '#FFFFFF';
    const innerStroke = lightInk ? '#0F172A' : isDarkBoard ? '#F8FAFC' : '#0F172A';

    if (penType === 'calligraphy') {
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <g stroke="${outerHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/>
            <path d="M16 8 2 22"/>
            <path d="M17.5 15H9"/>
          </g>
          <path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z" fill="${penColor}" fill-opacity="0.9"/>
          <g stroke="${innerStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/>
            <path d="M16 8 2 22"/>
            <path d="M17.5 15H9"/>
          </g>
        </svg>`;
      result = encodeSvgCursor(svg, 2, 22, 'crosshair');
    } else if (penType === 'highlighter') {
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <g stroke="${outerHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
            <path d="m9 11-6 6v3h9l3-3"/>
            <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>
          </g>
          <path d="m9 11-6 6v3h9l3-3z" fill="${penColor}"/>
          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" fill="${bodyFill}"/>
          <g stroke="${innerStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="m9 11-6 6v3h9l3-3"/>
            <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>
          </g>
        </svg>`;
      result = encodeSvgCursor(svg, 3, 20, 'crosshair');
    } else if (penType === 'chalk') {
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <g stroke="${outerHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>
            <path d="m15 5 4 4"/>
          </g>
          <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" fill="${penColor}" fill-opacity="0.92"/>
          <g stroke="${innerStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>
            <path d="m15 5 4 4"/>
          </g>
        </svg>`;
      result = encodeSvgCursor(svg, 2, 22, 'crosshair');
    } else {
      // Standard Ballpoint Pen matching toolbar Pen icon
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" fill="${penColor}" stroke="${outerHalo}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" fill="${penColor}" stroke="${innerStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
      result = encodeSvgCursor(svg, 2, 22, 'crosshair');
    }
  } else if (effectiveMode === 'laser') {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="7" fill="#EF4444" fill-opacity="0.28"/>
        <circle cx="12" cy="12" r="4" fill="#EF4444" stroke="#FFFFFF" stroke-width="1.6"/>
      </svg>`;
    result = encodeSvgCursor(svg, 12, 12, 'crosshair');
  } else if (effectiveMode === 'angle-label') {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="9" fill="${bodyFill}" fill-opacity="0.88" stroke="${bgHalo}" stroke-width="3"/>
        <path d="M20 18H7L17 7" stroke="${fgStroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M12.5 18a5.5 5.5 0 0 0-1.9-4.1" stroke="#155DFC" stroke-width="2" stroke-linecap="round"/>
        <circle cx="12" cy="12" r="1.5" fill="#155DFC"/>
      </svg>`;
    result = encodeSvgCursor(svg, 12, 12, 'crosshair');
  } else if (effectiveMode === 'text') {
    result = 'text';
  } else if (effectiveMode === 'shape') {
    result = 'crosshair';
  }

  cursorCache.set(key, result);
  return result;
}
