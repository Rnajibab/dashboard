import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_INSTRUCTION =
  'You are a sharp business operations analyst. Given a clean summary of weekly sales and expenses, highlight: (1) total profit/loss, (2) the biggest cost driver, (3) any suspicious or unusual expense spikes, and (4) three concrete actions the owner should take next week. Keep it concise and practical.';

interface RevenuePayloadItem {
  name: string;
  amount: number;
}

interface ExpensePayloadItem {
  name: string;
  current: number;
  prior: number;
}

interface AnalyzeRequestBody {
  period?: string;
  revenues?: RevenuePayloadItem[];
  expenses?: ExpensePayloadItem[];
  notes?: string;
}

interface ScanReceiptRequestBody {
  imageBase64?: string;
  mimeType?: string;
  existingCategories?: string[];
}

interface ExtractedReceiptData {
  category: string;
  amount: number;
  date: string | null;
  merchantOrNote: string;
  confidence: 'High' | 'Medium' | 'Low';
}

const ALLOWED_RECEIPT_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function getFirebaseApiKey(): string | null {
  if (process.env.VITE_FIREBASE_API_KEY?.trim()) {
    return process.env.VITE_FIREBASE_API_KEY.trim();
  }
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { apiKey?: string };
      if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
        return parsed.apiKey.trim();
      }
    }
  } catch {
    // Ignore malformed config file
  }
  return null;
}

async function verifyFirebaseBearerToken(req: express.Request): Promise<{ ok: true; uid: string } | { ok: false; status: number; error: string }> {
  const firebaseApiKey = getFirebaseApiKey();
  if (!firebaseApiKey) {
    // Local fallback mode when Firebase is intentionally unconfigured
    return { ok: true, uid: 'local-demo' };
  }

  const authHeader = req.headers.authorization;
  if (!authHeader) {
    // Allow local/demo usage when the user skips Firebase sign-in
    return { ok: true, uid: 'local-mode' };
  }

  if (!authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid authorization header format.',
    };
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication token is missing. Please sign in again.',
    };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );

    if (!verifyRes.ok) {
      return {
        ok: false,
        status: 401,
        error: 'Session expired or invalid. Please sign in with Google again.',
      };
    }

    const data = (await verifyRes.json()) as { users?: Array<{ localId?: string }> };
    const uid = data.users?.[0]?.localId;
    if (!uid) {
      return {
        ok: false,
        status: 401,
        error: 'Unable to verify user identity. Please sign in again.',
      };
    }

    return { ok: true, uid };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Unable to verify authentication status right now. Please try again.',
    };
  }
}

function formatNaira(value: number): string {
  const safe = Math.round(value);
  if (safe < 0) return `-₦${Math.abs(safe).toLocaleString('en-US')}`;
  return `₦${safe.toLocaleString('en-US')}`;
}

function formatSignedNaira(value: number): string {
  const safe = Math.round(value);
  if (safe > 0) return `+₦${safe.toLocaleString('en-US')}`;
  if (safe < 0) return `-₦${Math.abs(safe).toLocaleString('en-US')}`;
  return '₦0';
}

function buildOperationsPrompt(body: AnalyzeRequestBody): string {
  const period = (body.period ?? 'Current Period').trim();
  const revenues = Array.isArray(body.revenues) ? body.revenues : [];
  const expenses = Array.isArray(body.expenses) ? body.expenses : [];
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  const totalRevenue = revenues.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const totalExpenses = expenses.reduce((sum, item) => sum + (Number(item.current) || 0), 0);
  const totalPriorExpenses = expenses.reduce((sum, item) => sum + (Number(item.prior) || 0), 0);
  const netProfit = totalRevenue - totalExpenses;
  const marginPct = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
  const totalExpenseDeltaPct =
    totalPriorExpenses > 0 ? ((totalExpenses - totalPriorExpenses) / totalPriorExpenses) * 100 : 0;

  const revenueLines = revenues
    .map((item) => {
      const amt = Number(item.amount) || 0;
      const share = totalRevenue > 0 ? ((amt / totalRevenue) * 100).toFixed(1) : '0.0';
      return `- ${item.name || 'Unnamed Revenue'}: ${formatNaira(amt)} (${share}% of revenue)`;
    })
    .join('\n');

  const expenseLines = expenses
    .map((item) => {
      const cur = Number(item.current) || 0;
      const pri = Number(item.prior) || 0;
      const diff = cur - pri;
      const pct = pri > 0 ? ((diff / pri) * 100).toFixed(1) : cur > 0 ? 'N/A (new)' : '0.0';
      const isSpike = pri > 0 && cur > pri * 1.25;
      return `- ${item.name || 'Unnamed Expense'}: Current = ${formatNaira(cur)}, Prior Average = ${formatNaira(pri)}, Change = ${formatSignedNaira(diff)} (${pri > 0 ? `${Number(pct) >= 0 ? '+' : ''}${pct}%` : pct})${isSpike ? ' [SPIKE ALERT >25%]' : ''}`;
    })
    .join('\n');

  return [
    `Reporting Period: ${period}`,
    'Currency: Nigerian Naira (₦)',
    '',
    'Financial Summary:',
    `- Total Revenue: ${formatNaira(totalRevenue)}`,
    `- Total Current Expenses: ${formatNaira(totalExpenses)}`,
    `- Prior Week Expense Baseline: ${formatNaira(totalPriorExpenses)} (${totalExpenseDeltaPct >= 0 ? '+' : ''}${totalExpenseDeltaPct.toFixed(1)}% vs prior week)`,
    `- Net Profit / Loss: ${formatSignedNaira(netProfit)}`,
    `- Net Profit Margin: ${marginPct.toFixed(1)}%`,
    '',
    'Revenue Streams:',
    revenueLines || '- None recorded',
    '',
    'Expense Line Items (Current Week vs. Prior Week Average):',
    expenseLines || '- None recorded',
    '',
    'Owner Operational Notes:',
    notes || 'No additional operational notes provided.',
  ].join('\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.post('/api/analyze-operations', async (req, res) => {
    const authCheck = await verifyFirebaseBearerToken(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Please add your key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as AnalyzeRequestBody;
    if (!Array.isArray(body.revenues) || !Array.isArray(body.expenses)) {
      res.status(400).json({ error: 'Invalid request payload: revenues and expenses are required.' });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = buildOperationsPrompt(body);

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
      });

      const briefing = interaction.output_text?.trim();
      if (!briefing) {
        res.status(502).json({ error: 'Gemini returned an empty briefing. Please try again.' });
        return;
      }

      res.json({ briefing });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate AI operations briefing.';
      console.error('Gemini API error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/scan-receipt', async (req, res) => {
    const authCheck = await verifyFirebaseBearerToken(req);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Please add your key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as ScanReceiptRequestBody;
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    if (!ALLOWED_RECEIPT_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported image type. Please upload a JPEG, PNG, or WebP receipt image.',
      });
      return;
    }

    // Strip data URL prefix if accidentally included
    const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, '');
    if (!cleanBase64 || cleanBase64.length > 8_500_000) {
      res.status(400).json({
        error: 'Receipt image is empty or exceeds the 6MB upload limit.',
      });
      return;
    }

    const existingCategories = Array.isArray(body.existingCategories)
      ? body.existingCategories
          .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
          .slice(0, 30)
      : [];

    const categoryHint =
      existingCategories.length > 0
        ? `Match to the closest existing expense category if applicable: ${existingCategories.join(', ')}. Otherwise propose a clean, concise category name.`
        : 'Propose a clean, concise expense category name (e.g., "Fuel / Diesel", "Router & Cable Repairs", "Starlink Subscription", "Staff Allowance").';

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are an accurate accounting receipt & invoice extractor for a small business operating in Nigerian Naira (₦). Extract structured expense details cleanly from the image.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: [
              'Extract the receipt or invoice details from this image.',
              categoryHint,
              'For amount, return only the clean numeric total paid in Naira (no ₦ symbol, no NGN, no commas).',
              'For date, return YYYY-MM-DD if clearly visible, otherwise null.',
              'For merchantOrNote, write a concise 1-line summary of the vendor or purchased items.',
              'For confidence, return "High", "Medium", or "Low" based on image legibility.',
            ].join(' '),
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              category: {
                type: 'string',
                description: 'Matched or concise proposed expense category name.',
              },
              amount: {
                type: 'number',
                description: 'Numeric total amount paid in Naira.',
              },
              date: {
                type: ['string', 'null'],
                description: 'Receipt date in YYYY-MM-DD format if visible, or null.',
              },
              merchantOrNote: {
                type: 'string',
                description: 'Short 1-line summary of vendor or items purchased.',
              },
              confidence: {
                type: 'string',
                enum: ['High', 'Medium', 'Low'],
                description: 'Extraction confidence level based on legibility.',
              },
            },
            required: ['category', 'amount', 'date', 'merchantOrNote', 'confidence'],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'Gemini returned an empty response for this receipt.' });
        return;
      }

      const parsed = JSON.parse(rawJson) as Partial<ExtractedReceiptData>;
      const sanitizedAmount =
        typeof parsed.amount === 'number' && Number.isFinite(parsed.amount) && parsed.amount >= 0
          ? Math.round(parsed.amount)
          : 0;

      const sanitizedConfidence: 'High' | 'Medium' | 'Low' =
        parsed.confidence === 'High' || parsed.confidence === 'Medium' || parsed.confidence === 'Low'
          ? parsed.confidence
          : 'Medium';

      const sanitizedDate =
        typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
          ? parsed.date.trim()
          : null;

      const extraction: ExtractedReceiptData = {
        category:
          typeof parsed.category === 'string' && parsed.category.trim()
            ? parsed.category.trim().slice(0, 80)
            : 'Miscellaneous Expense',
        amount: sanitizedAmount,
        date: sanitizedDate,
        merchantOrNote:
          typeof parsed.merchantOrNote === 'string' && parsed.merchantOrNote.trim()
            ? parsed.merchantOrNote.trim().slice(0, 240)
            : 'Scanned expense receipt',
        confidence: sanitizedConfidence,
      };

      res.json({ extraction });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to scan receipt image.';
      console.error('Receipt scan error:', message);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
