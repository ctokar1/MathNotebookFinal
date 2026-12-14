import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGemini: Boolean(getGeminiClient()) });
  });

  app.post('/api/recognize-math', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mode = 'auto' } = req.body as {
        imageBase64?: string;
        mode?: 'auto' | 'fast' | 'equation' | 'text' | 'geometry';
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const mimeMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
      const cleanedBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
      if (!cleanedBase64 || cleanedBase64.length < 16) {
        res.status(400).json({ error: 'Handwriting image was empty. Please write before recognizing.' });
        return;
      }

      const isFast = mode === 'fast';
      const prompt = isFast
        ? 'Transcribe the handwritten math or text in this image into JSON: recognizedText (plain text with ^ and sqrt()), latex (KaTeX without $), category (equation|expression|geometry|text), isSolvable (boolean), solution (concise final answer or ""), steps ([]), graphExpression (RHS in x if y=f(x) else ""). Be concise and exact.'
        : [
            'You are a high school mathematics handwriting recognizer.',
            `Mode hint: ${mode}.`,
            'Transcribe the handwritten ink accurately and concisely into JSON:',
            '- recognizedText: clean plain text (^ for exponents, sqrt() for roots).',
            '- latex: KaTeX-compatible LaTeX without $ signs.',
            '- category: equation, expression, geometry, or text.',
            '- isSolvable: true if solvable/simplifiable.',
            '- solution: concise final answer or empty string.',
            '- steps: 1-3 short high school steps if solvable, else [].',
            '- graphExpression: RHS in x if graphable as y=f(x), else "".',
          ].join('\n');

      const buildRequest = (model: string, thinkingLevel: ThinkingLevel) => ({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recognizedText: { type: Type.STRING },
              latex: { type: Type.STRING },
              category: { type: Type.STRING },
              isSolvable: { type: Type.BOOLEAN },
              solution: { type: Type.STRING },
              steps: { type: Type.ARRAY, items: { type: Type.STRING } },
              graphExpression: { type: Type.STRING },
            },
            required: ['recognizedText', 'latex', 'category', 'isSolvable', 'solution', 'steps', 'graphExpression'],
          },
        },
      });

      const candidates: Array<{ model: string; level: ThinkingLevel }> = [
        { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.MINIMAL },
        { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW },
      ];

      let response;
      let lastErr: unknown = null;
      for (const candidate of candidates) {
        let modelFailedNonTransient = false;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            response = await ai.models.generateContent(buildRequest(candidate.model, candidate.level));
            break;
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            const isTransient = /429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
            if (!isTransient) {
              modelFailedNonTransient = true;
              break;
            }
            if (attempt === 0) {
              await new Promise((r) => setTimeout(r, 400));
            }
          }
        }
        if (response) break;
        if (!modelFailedNonTransient && candidate === candidates[candidates.length - 1]) {
          break;
        }
      }

      if (!response) {
        throw lastErr instanceof Error ? lastErr : new Error('No response from recognition service.');
      }

      const raw = (response.text ?? '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '');

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(raw || '{}');
      } catch {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            parsed = JSON.parse(jsonMatch[0]);
          } catch {
            parsed = null;
          }
        }
      }

      if (!parsed || typeof parsed !== 'object') {
        parsed = {
          recognizedText: raw || 'Unable to parse math expression.',
          latex: raw || '',
          category: 'text',
          isSolvable: false,
          solution: '',
          steps: [],
          graphExpression: '',
        };
      }

      res.json({
        recognizedText: String(parsed.recognizedText ?? ''),
        latex: String(parsed.latex ?? parsed.recognizedText ?? ''),
        category:
          parsed.category === 'equation' ||
          parsed.category === 'expression' ||
          parsed.category === 'geometry' ||
          parsed.category === 'text'
            ? parsed.category
            : 'equation',
        isSolvable: Boolean(parsed.isSolvable),
        solution: String(parsed.solution ?? ''),
        steps: Array.isArray(parsed.steps) ? parsed.steps.map(String) : [],
        graphExpression: String(parsed.graphExpression ?? ''),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Recognition failed.';
      console.error('Recognize math error:', error);
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AxiomBoard server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
