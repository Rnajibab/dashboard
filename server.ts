import 'dotenv/config';
import express from 'express';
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
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/analyze-operations', async (req, res) => {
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
