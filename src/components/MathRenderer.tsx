import { Fragment, useMemo } from 'react';
import katex from 'katex';

interface MathRendererProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

function findMatchingDelimiter(str: string, openIdx: number, openChar: string, closeChar: string): number {
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === openChar) depth++;
    else if (str[i] === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function replaceBalancedCall(input: string, fnName: string, latexCommand: string): string {
  let out = input;
  let searchFrom = 0;
  while (searchFrom < out.length) {
    const idx = out.indexOf(`${fnName}(`, searchFrom);
    if (idx === -1) break;
    // Skip if already preceded by a backslash (e.g., \sqrt) or alphanumeric identifier
    const prev = idx > 0 ? out[idx - 1] : '';
    if (prev === '\\' || /[a-zA-Z0-9_]/.test(prev)) {
      searchFrom = idx + fnName.length + 1;
      continue;
    }
    const openParen = idx + fnName.length;
    const closeParen = findMatchingDelimiter(out, openParen, '(', ')');
    if (closeParen === -1) {
      searchFrom = openParen + 1;
      continue;
    }
    const inner = out.slice(openParen + 1, closeParen).trim();
    const replacement = `${latexCommand}{${inner}}`;
    out = out.slice(0, idx) + replacement + out.slice(closeParen + 1);
    searchFrom = idx + replacement.length;
  }
  return out;
}

function extractFractionSideLeft(str: string, slashIdx: number): { start: number; content: string } | null {
  let i = slashIdx - 1;
  while (i >= 0 && str[i] === ' ') i--;
  if (i < 0) return null;

  if (str[i] === ')') {
    let depth = 0;
    for (let j = i; j >= 0; j--) {
      if (str[j] === ')') depth++;
      else if (str[j] === '(') {
        depth--;
        if (depth === 0) {
          // Include leading unary minus if right at start or preceded by operator/space
          let start = j;
          const inner = str.slice(j + 1, i).trim();
          if (start > 0 && str[start - 1] === '-') {
            const beforeMinus = start - 2 >= 0 ? str[start - 2] : '';
            if (!beforeMinus || /[\s=+(,\[{]/.test(beforeMinus)) {
              start--;
              return { start, content: `-(${inner})` };
            }
          }
          return { start, content: inner };
        }
      }
    }
    return null;
  }

  if (str[i] === '}') {
    // e.g. x^{2}/2 or \sqrt{3}/2
    let depth = 0;
    let j = i;
    for (; j >= 0; j--) {
      if (str[j] === '}') depth++;
      else if (str[j] === '{') {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) return null;
    // Include preceding command/base like x^ or \sqrt
    let k = j - 1;
    if (k >= 0 && str[k] === '^') {
      k--;
      while (k >= 0 && /[a-zA-Z0-9_.]/.test(str[k])) k--;
      return { start: k + 1, content: str.slice(k + 1, i + 1) };
    }
    while (k >= 0 && /[a-zA-Z\\]/.test(str[k])) k--;
    return { start: k + 1, content: str.slice(k + 1, i + 1) };
  }

  // Simple token like 3, 2x, x, dy, 12.5
  let j = i;
  while (j >= 0 && /[a-zA-Z0-9_.']/.test(str[j])) j--;
  // Stop if preceded by backslash (LaTeX command itself shouldn't be fraction numerator unless standalone)
  if (j >= 0 && str[j] === '\\') return null;
  const start = j + 1;
  if (start > i) return null;
  return { start, content: str.slice(start, i + 1) };
}

function extractFractionSideRight(str: string, slashIdx: number): { end: number; content: string } | null {
  let i = slashIdx + 1;
  while (i < str.length && str[i] === ' ') i++;
  if (i >= str.length) return null;

  if (str[i] === '(') {
    const close = findMatchingDelimiter(str, i, '(', ')');
    if (close === -1) return null;
    return { end: close + 1, content: str.slice(i + 1, close).trim() };
  }

  if (str[i] === '\\') {
    // e.g. \sqrt{2} or \pi
    let j = i + 1;
    while (j < str.length && /[a-zA-Z]/.test(str[j])) j++;
    while (j < str.length && str[j] === '{') {
      const close = findMatchingDelimiter(str, j, '{', '}');
      if (close === -1) break;
      j = close + 1;
    }
    // Check if followed by exponent like ^{2}
    if (j < str.length && str[j] === '^') {
      j++;
      if (str[j] === '{') {
        const close = findMatchingDelimiter(str, j, '{', '}');
        if (close !== -1) j = close + 1;
      } else {
        while (j < str.length && /[a-zA-Z0-9]/.test(str[j])) j++;
      }
    }
    return { end: j, content: str.slice(i, j) };
  }

  let j = i;
  while (j < str.length && /[a-zA-Z0-9_.']/.test(str[j])) j++;
  if (j < str.length && str[j] === '^') {
    j++;
    if (str[j] === '{') {
      const close = findMatchingDelimiter(str, j, '{', '}');
      if (close !== -1) j = close + 1;
    } else {
      while (j < str.length && /[a-zA-Z0-9]/.test(str[j])) j++;
    }
  }
  if (j === i) return null;
  return { end: j, content: str.slice(i, j) };
}

function convertSlashFractionsToLatex(input: string): string {
  let out = input;
  let searchFrom = 0;
  let guard = 0;
  while (searchFrom < out.length && guard++ < 40) {
    const slashIdx = out.indexOf('/', searchFrom);
    if (slashIdx === -1) break;
    // Skip // or inside \text{...}
    if (out[slashIdx + 1] === '/' || (slashIdx > 0 && out[slashIdx - 1] === '\\')) {
      searchFrom = slashIdx + 1;
      continue;
    }
    const left = extractFractionSideLeft(out, slashIdx);
    const right = extractFractionSideRight(out, slashIdx);
    if (!left || !right || !left.content || !right.content) {
      searchFrom = slashIdx + 1;
      continue;
    }
    const replacement = `\\frac{${left.content}}{${right.content}}`;
    out = out.slice(0, left.start) + replacement + out.slice(right.end);
    searchFrom = left.start + replacement.length;
  }
  return out;
}

export function sanitizeMathExpression(raw: string, useDisplayFractions = false): string {
  let expr = (raw || '').trim();
  if (!expr) return '';

  // Strip accidental outer delimiters
  if (expr.startsWith('$$') && expr.endsWith('$$') && expr.length > 4) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith('$') && expr.endsWith('$') && expr.length > 2) {
    expr = expr.slice(1, -1).trim();
  } else if (expr.startsWith('\\(') && expr.endsWith('\\)') && expr.length > 4) {
    expr = expr.slice(2, -2).trim();
  } else if (expr.startsWith('\\[') && expr.endsWith('\\]') && expr.length > 4) {
    expr = expr.slice(2, -2).trim();
  }

  // Convert programming power & function syntax
  expr = expr.replace(/\*\*/g, '^');
  expr = replaceBalancedCall(expr, 'sqrt', '\\sqrt');
  expr = expr.replace(/√\(/g, 'sqrt(');
  expr = replaceBalancedCall(expr, 'sqrt', '\\sqrt');
  expr = expr.replace(/√([a-zA-Z0-9]+)/g, '\\sqrt{$1}');

  // Replace Unicode math symbols with crisp LaTeX
  expr = expr
    .replace(/⁰/g, '^{0}')
    .replace(/¹/g, '^{1}')
    .replace(/²/g, '^{2}')
    .replace(/³/g, '^{3}')
    .replace(/⁴/g, '^{4}')
    .replace(/⁵/g, '^{5}')
    .replace(/⁶/g, '^{6}')
    .replace(/⁷/g, '^{7}')
    .replace(/⁸/g, '^{8}')
    .replace(/⁹/g, '^{9}')
    .replace(/±/g, ' \\pm ')
    .replace(/×/g, ' \\times ')
    .replace(/÷/g, ' \\div ')
    .replace(/·/g, ' \\cdot ')
    .replace(/≤/g, ' \\le ')
    .replace(/≥/g, ' \\ge ')
    .replace(/≠/g, ' \\neq ')
    .replace(/≈/g, ' \\approx ')
    .replace(/∞/g, ' \\infty ')
    .replace(/π/g, ' \\pi ')
    .replace(/θ/g, ' \\theta ')
    .replace(/°/g, '^{\\circ}');

  // Replace ASCII comparison/arrow operators
  expr = expr
    .replace(/<\s*=/g, ' \\le ')
    .replace(/>\s*=/g, ' \\ge ')
    .replace(/!\s*=/g, ' \\neq ')
    .replace(/\+\s*\/\s*-/g, ' \\pm ')
    .replace(/->/g, ' \\to ');

  // Normalize parenthesized exponents: x^(n+1) -> x^{n+1}
  let expFrom = 0;
  let expGuard = 0;
  while (expFrom < expr.length && expGuard++ < 30) {
    const caretParen = expr.indexOf('^(', expFrom);
    if (caretParen === -1) break;
    const close = findMatchingDelimiter(expr, caretParen + 1, '(', ')');
    if (close === -1) {
      expFrom = caretParen + 2;
      continue;
    }
    const inner = expr.slice(caretParen + 2, close).trim();
    const rep = `^{${inner}}`;
    expr = expr.slice(0, caretParen) + rep + expr.slice(close + 1);
    expFrom = caretParen + rep.length;
  }

  // Normalize bare exponents like x^2 or x^-1 -> x^{2}, x^{-1}
  expr = expr.replace(/\^(-?\d+|[a-zA-Z])(?![a-zA-Z0-9{])/g, '^{$1}');

  // Convert slash fractions to stacked \frac{}{}
  expr = convertSlashFractionsToLatex(expr);

  // Clean programming multiplication '*'
  expr = expr
    .replace(/(\d)\s*\*\s*(\d)/g, '$1 \\cdot $2')
    .replace(/([a-zA-Z0-9)}])\s*\*\s*([a-zA-Z(\\])/g, '$1$2')
    .replace(/\s*\*\s*/g, ' \\cdot ');

  if (useDisplayFractions) {
    expr = expr.replace(/\\frac(?![a-zA-Z])/g, '\\dfrac');
  }

  return expr;
}

export function MathRenderer({ latex, displayMode = false, className = '' }: MathRendererProps) {
  const normalizedLatex = useMemo(() => sanitizeMathExpression(latex || '', !displayMode), [latex, displayMode]);

  const html = useMemo(() => {
    try {
      return katex.renderToString(normalizedLatex, {
        displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return '';
    }
  }, [normalizedLatex, displayMode]);

  if (!html) {
    return <span className={className}>{latex}</span>;
  }

  return (
    <span
      className={`inline-block max-w-full overflow-x-auto align-middle ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

type MathTextSegment =
  | { kind: 'text'; content: string }
  | { kind: 'inline'; content: string }
  | { kind: 'display'; content: string };

function tokenizeDelimitedMath(input: string): MathTextSegment[] {
  const segments: MathTextSegment[] = [];
  const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(input)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ kind: 'text', content: input.slice(lastIdx, match.index) });
    }
    const token = match[0];
    if (token.startsWith('$$') || token.startsWith('\\[')) {
      segments.push({ kind: 'display', content: token.slice(2, -2).trim() });
    } else if (token.startsWith('\\(')) {
      segments.push({ kind: 'inline', content: token.slice(2, -2).trim() });
    } else {
      segments.push({ kind: 'inline', content: token.slice(1, -1).trim() });
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < input.length) {
    segments.push({ kind: 'text', content: input.slice(lastIdx) });
  }
  return segments;
}

function autoWrapUnformattedText(text: string): MathTextSegment[] {
  if (!text.trim()) return [{ kind: 'text', content: text }];

  // Match LaTeX commands, sqrt(...), exponentiated terms, numeric fractions, or multi-term math expressions
  // without swallowing trailing multi-letter English prose words.
  const mathTerm =
    '(?:\\\\(?:d?frac|dfrac|sqrt|lim|pm|cdot|times|le|ge|neq|approx|to|pi|theta)(?:\\s*\\{[^{}]*\\})*|sqrt\\([^()\\n]+\\)|\\([^()\\n]+\\)|\\d+(?:\\.\\d+)?(?:[a-zA-Z](?![a-zA-Z]))?|[a-zA-Z]\'?(?:\\([^()\\n]+\\))(?![a-zA-Z])|[a-zA-Z]\'?(?![a-zA-Z]))(?:\\^(?:\\{[^{}]+\\}|\\([^()]+\\)|-?\\d+|[a-zA-Z])|[⁰¹²³⁴⁵⁶⁷⁸⁹])?';
  const mathOp = '(?:\\s*(?:<=|>=|!=|\\+/-|->|\\\\(?:pm|cdot|times|le|ge|neq|approx|to)|[=+\\-*/<>±×÷≤≥≠])\\s*)';
  const mathSnippetRegex = new RegExp(
    `(${mathTerm}(?:${mathOp}${mathTerm})+)`,
    'g',
  );
  const singleMathTokenRegex =
    /((?:\\(?:d?frac|sqrt|lim)\s*(?:\{[^{}]*\})+)|(?:sqrt\([^()\n]+\))|(?:[a-zA-Z0-9')]+(?:\^(?:\{[^{}]+\}|\([^()]+\)|-?\d+|[a-zA-Z])|[⁰¹²³⁴⁵⁶⁷⁸⁹]))|(?:-?\d+\/\d+))/g;

  const combinedRegex = new RegExp(
    `(?:${mathSnippetRegex.source}|${singleMathTokenRegex.source})`,
    'g',
  );

  const segments: MathTextSegment[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = combinedRegex.exec(text)) !== null) {
    const candidate = m[0];
    const trimmed = candidate.trim();
    // Avoid wrapping hyphenated English words like "x-axis" or plain numbers
    const looksLikeMath =
      /\\(?:frac|dfrac|sqrt|pm|le|ge|neq|approx|lim|cdot|times|to|pi|theta)/.test(trimmed) ||
      /sqrt\(|\^|\*\*|[=<>⁰¹²³⁴⁵⁶⁷⁸⁹±×÷≤≥≠]|\d+\/\d+/.test(trimmed) ||
      /[a-zA-Z]'\([^)]*\)/.test(trimmed) ||
      (/[+\-*/]/.test(trimmed) && /\d|[()]/.test(trimmed) && !/^[a-zA-Z]+-[a-zA-Z]+$/.test(trimmed));

    if (!looksLikeMath || trimmed.length < 2) {
      continue;
    }

    const leadingSpaces = candidate.length - candidate.trimStart().length;
    const trailingSpaces = candidate.length - candidate.trimEnd().length;
    const matchStart = m.index + leadingSpaces;
    const matchEnd = m.index + candidate.length - trailingSpaces;

    if (matchStart > lastIdx) {
      segments.push({ kind: 'text', content: text.slice(lastIdx, matchStart) });
    }
    segments.push({ kind: 'inline', content: trimmed });
    lastIdx = matchEnd;
  }

  if (lastIdx < text.length) {
    segments.push({ kind: 'text', content: text.slice(lastIdx) });
  }

  return segments.length > 0 ? segments : [{ kind: 'text', content: text }];
}

function isPureMathCandidate(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/\$|\\\(|\\\[/.test(trimmed)) return false;
  // If it contains 2+ consecutive multi-letter English prose words (excluding short math terms like sin, cos, log, or), treat as mixed prose
  const words = trimmed
    .replace(/\\[a-zA-Z]+/g, ' ')
    .match(/\b[a-zA-Z]{2,}\b/g) || [];
  const proseWords = words.filter(
    (w) => !/^(sin|cos|tan|csc|sec|cot|log|ln|lim|dx|dy|dt|du|or|and|if|no)$/i.test(w),
  );
  if (proseWords.length >= 2) return false;
  return /[=^/*]|\\frac|\\sqrt|\\pm|\\approx|\\le|\\ge|\\neq|sqrt\(|[²³±√]/.test(trimmed);
}

interface RichMathTextProps {
  text: string;
  className?: string;
  preferMath?: boolean;
}

export function RichMathText({ text, className = '', preferMath = false }: RichMathTextProps) {
  const segments = useMemo(() => {
    const raw = (text || '').trim();
    if (!raw) return [];

    if (preferMath && isPureMathCandidate(raw)) {
      return [{ kind: 'inline' as const, content: raw }];
    }

    const hasExplicitDelimiters = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/.test(raw);
    if (hasExplicitDelimiters) {
      const initial = tokenizeDelimitedMath(raw);
      return initial.flatMap((seg) =>
        seg.kind === 'text' ? autoWrapUnformattedText(seg.content) : [seg],
      );
    }

    return autoWrapUnformattedText(raw);
  }, [text, preferMath]);

  if (!text) return null;

  return (
    <span className={`leading-[1.85] break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'display') {
          return (
            <span key={idx} className="block my-1.5">
              <MathRenderer latex={seg.content} displayMode />
            </span>
          );
        }
        if (seg.kind === 'inline') {
          return (
            <Fragment key={idx}>
              <MathRenderer latex={seg.content} className="mx-0.5" />
            </Fragment>
          );
        }
        return <Fragment key={idx}>{seg.content}</Fragment>;
      })}
    </span>
  );
}
