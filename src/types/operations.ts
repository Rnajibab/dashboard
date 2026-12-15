export interface RevenueItem {
  id: string;
  name: string;
  amount: number;
}

export interface ExpenseItem {
  id: string;
  name: string;
  current: number;
  prior: number;
}

export interface DashboardData {
  period: string;
  revenues: RevenueItem[];
  expenses: ExpenseItem[];
  notes: string;
}

export interface SavedWeekSnapshot extends DashboardData {
  id: string;
  startDateMs: number;
  aiBriefing: string | null;
  updatedAt: string;
}

export interface ComputedMetrics {
  totalRevenue: number;
  totalExpenses: number;
  totalPriorExpenses: number;
  expenseVarianceAmount: number;
  expenseVariancePercent: number | null;
  netProfit: number;
  profitMarginPercent: number;
  spikeCount: number;
}

export const PRESET_PERIODS = [
  'Dec 15 – Dec 21, 2026',
  'Dec 8 – Dec 14, 2026',
  'Dec 1 – Dec 7, 2026',
  'Nov 24 – Nov 30, 2026',
];

export const WEEK_1_SAMPLE_DATA: DashboardData = {
  period: 'Dec 1 – Dec 7, 2026',
  revenues: [
    { id: 'w1-rev-wifi', name: 'WiFi Vouchers', amount: 410000 },
    { id: 'w1-rev-print', name: 'Printing & Scanning', amount: 95000 },
    { id: 'w1-rev-accessories', name: 'Device Accessories', amount: 65000 },
  ],
  expenses: [
    { id: 'w1-exp-fuel', name: 'Fuel / Diesel', current: 75000, prior: 75000 },
    { id: 'w1-exp-starlink', name: 'Starlink Subscription', current: 38000, prior: 38000 },
    { id: 'w1-exp-staff', name: 'Staff Allowance', current: 86000, prior: 86000 },
    { id: 'w1-exp-repairs', name: 'Router & Cable Repairs', current: 20000, prior: 20000 },
  ],
  notes: 'Steady grid power availability and strong weekend voucher sales across all terminals.',
};

export const DEFAULT_DASHBOARD_DATA: DashboardData = {
  period: 'Dec 8 – Dec 14, 2026',
  revenues: [
    { id: 'rev-wifi', name: 'WiFi Vouchers', amount: 360000 },
    { id: 'rev-print', name: 'Printing & Scanning', amount: 105000 },
    { id: 'rev-accessories', name: 'Device Accessories', amount: 75000 },
  ],
  expenses: [
    { id: 'exp-fuel', name: 'Fuel / Diesel', current: 168000, prior: 75000 },
    { id: 'exp-starlink', name: 'Starlink Subscription', current: 38000, prior: 38000 },
    { id: 'exp-staff', name: 'Staff Allowance', current: 86000, prior: 86000 },
    { id: 'exp-repairs', name: 'Router & Cable Repairs', current: 100000, prior: 20000 },
  ],
  notes: 'Heavy generator use due to prolonged power outages; two surge-damaged ports replaced.',
};

export function normalizePeriodKey(period: string): string {
  return period
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ');
}

export function parsePeriodDateRange(period: string): { start: Date; end: Date } | null {
  const cleaned = period.trim().replace(/[—]/g, '–');
  // Match e.g. "Dec 1 – Dec 7, 2026" or "Dec 28, 2026 – Jan 3, 2027" or "Dec 8 - 14, 2026"
  const parts = cleaned.split(/\s*[–-]\s*/);

  if (parts.length === 2) {
    const endRaw = parts[1].trim();
    const endParsed = new Date(endRaw);
    if (!Number.isNaN(endParsed.getTime())) {
      const endYear = endParsed.getFullYear();
      let startRaw = parts[0].trim();
      if (!/\d{4}/.test(startRaw)) {
        // Check if startRaw is just a day number like "8" -> inherit end month
        if (/^\d{1,2}$/.test(startRaw)) {
          const monthNames = [
            'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
            'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
          ];
          startRaw = `${monthNames[endParsed.getMonth()]} ${startRaw}, ${endYear}`;
        } else {
          startRaw = `${startRaw}, ${endYear}`;
        }
      }
      const startParsed = new Date(startRaw);
      if (!Number.isNaN(startParsed.getTime())) {
        return {
          start: new Date(startParsed.getFullYear(), startParsed.getMonth(), startParsed.getDate()),
          end: new Date(endParsed.getFullYear(), endParsed.getMonth(), endParsed.getDate()),
        };
      }
    }
  }

  const single = new Date(cleaned);
  if (!Number.isNaN(single.getTime())) {
    const d = new Date(single.getFullYear(), single.getMonth(), single.getDate());
    return { start: d, end: d };
  }

  return null;
}

export function formatIsoStartDate(period: string): string {
  const range = parsePeriodDateRange(period);
  const d = range ? range.start : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toWeekDocumentId(period: string): string {
  const range = parsePeriodDateRange(period);
  if (range) {
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return `${fmt(range.start)}_to_${fmt(range.end)}`;
  }
  const slug = period
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 100);
  return slug || `week_${Date.now()}`;
}

export function parsePeriodStartTimestamp(period: string): number {
  const range = parsePeriodDateRange(period);
  return range ? range.start.getTime() : Date.now();
}

export function formatPeriodRange(start: Date, end: Date): string {
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const sMonth = monthNames[start.getMonth()];
  const sDay = start.getDate();
  const sYear = start.getFullYear();
  const eMonth = monthNames[end.getMonth()];
  const eDay = end.getDate();
  const eYear = end.getFullYear();

  if (start.getTime() === end.getTime()) {
    return `${sMonth} ${sDay}, ${sYear}`;
  }
  if (sYear === eYear) {
    return `${sMonth} ${sDay} – ${eMonth} ${eDay}, ${sYear}`;
  }
  return `${sMonth} ${sDay}, ${sYear} – ${eMonth} ${eDay}, ${eYear}`;
}

export function computeNextWeekPeriod(latestPeriod: string): string {
  const range = parsePeriodDateRange(latestPeriod);
  if (!range) {
    return 'Dec 15 – Dec 21, 2026';
  }
  const nextStart = new Date(range.end);
  nextStart.setDate(nextStart.getDate() + 1);
  const nextEnd = new Date(nextStart);
  nextEnd.setDate(nextEnd.getDate() + 6);
  return formatPeriodRange(nextStart, nextEnd);
}

export function sortWeeksChronologically(weeks: SavedWeekSnapshot[]): SavedWeekSnapshot[] {
  return [...weeks].sort((a, b) => {
    if (a.startDateMs !== b.startDateMs) return a.startDateMs - b.startDateMs;
    return a.period.localeCompare(b.period);
  });
}

export function findPrecedingWeek(
  weeks: SavedWeekSnapshot[],
  targetPeriod: string,
): SavedWeekSnapshot | null {
  const sorted = sortWeeksChronologically(weeks);
  if (sorted.length === 0) return null;

  const targetStart = parsePeriodStartTimestamp(targetPeriod);
  const targetKey = normalizePeriodKey(targetPeriod);

  // Latest saved week strictly earlier than targetPeriod
  const earlier = sorted.filter(
    (w) => w.startDateMs < targetStart && normalizePeriodKey(w.period) !== targetKey,
  );
  if (earlier.length > 0) {
    return earlier[earlier.length - 1];
  }

  // Fallback: if target is same/earliest or unparseable, pick most recent other week
  const others = sorted.filter((w) => normalizePeriodKey(w.period) !== targetKey);
  return others.length > 0 ? others[others.length - 1] : null;
}

export function createSeededWeeks(): SavedWeekSnapshot[] {
  const nowIso = new Date().toISOString();
  const week1: SavedWeekSnapshot = {
    id: 'week-dec-1-dec-7-2026',
    period: WEEK_1_SAMPLE_DATA.period,
    startDateMs: parsePeriodStartTimestamp(WEEK_1_SAMPLE_DATA.period),
    revenues: WEEK_1_SAMPLE_DATA.revenues.map((r) => ({ ...r })),
    expenses: WEEK_1_SAMPLE_DATA.expenses.map((e) => ({ ...e })),
    notes: WEEK_1_SAMPLE_DATA.notes,
    aiBriefing: null,
    updatedAt: nowIso,
  };
  const week2: SavedWeekSnapshot = {
    id: 'week-dec-8-dec-14-2026',
    period: DEFAULT_DASHBOARD_DATA.period,
    startDateMs: parsePeriodStartTimestamp(DEFAULT_DASHBOARD_DATA.period),
    revenues: DEFAULT_DASHBOARD_DATA.revenues.map((r) => ({ ...r })),
    expenses: DEFAULT_DASHBOARD_DATA.expenses.map((e) => ({ ...e })),
    notes: DEFAULT_DASHBOARD_DATA.notes,
    aiBriefing: null,
    updatedAt: nowIso,
  };
  return [week1, week2];
}

export function cloneDefaultData(): DashboardData {
  return {
    period: DEFAULT_DASHBOARD_DATA.period,
    revenues: DEFAULT_DASHBOARD_DATA.revenues.map((item) => ({ ...item })),
    expenses: DEFAULT_DASHBOARD_DATA.expenses.map((item) => ({ ...item })),
    notes: DEFAULT_DASHBOARD_DATA.notes,
  };
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe).toLocaleString('en-US');
}

export function formatCurrency(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (safe < 0) return `-₦${Math.abs(safe).toLocaleString('en-US')}`;
  return `₦${safe.toLocaleString('en-US')}`;
}

export function formatSignedCurrency(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  if (safe > 0) return `+₦${safe.toLocaleString('en-US')}`;
  if (safe < 0) return `-₦${Math.abs(safe).toLocaleString('en-US')}`;
  return '₦0';
}

export function formatCompactCurrency(value: number): string {
  const abs = Math.abs(Math.round(value));
  const prefix = value < 0 ? '-₦' : '₦';
  if (abs >= 1_000_000) {
    return `${prefix}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1000) {
    return `${prefix}${Math.round(abs / 1000)}k`;
  }
  return `${prefix}${abs}`;
}

export function isExpenseSpike(item: Pick<ExpenseItem, 'current' | 'prior'>): boolean {
  const current = Number(item.current) || 0;
  const prior = Number(item.prior) || 0;
  if (prior <= 0) return false;
  return (current - prior) / prior > 0.25;
}

export function getExpenseChangePercent(item: Pick<ExpenseItem, 'current' | 'prior'>): number | null {
  const current = Number(item.current) || 0;
  const prior = Number(item.prior) || 0;
  if (prior <= 0) return null;
  return ((current - prior) / prior) * 100;
}

export function computeMetrics(
  data: Pick<DashboardData, 'revenues' | 'expenses'>,
): ComputedMetrics {
  const totalRevenue = data.revenues.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const totalExpenses = data.expenses.reduce((sum, item) => sum + (Number(item.current) || 0), 0);
  const totalPriorExpenses = data.expenses.reduce((sum, item) => sum + (Number(item.prior) || 0), 0);
  const expenseVarianceAmount = totalExpenses - totalPriorExpenses;
  const expenseVariancePercent =
    totalPriorExpenses > 0 ? (expenseVarianceAmount / totalPriorExpenses) * 100 : null;
  const netProfit = totalRevenue - totalExpenses;
  const profitMarginPercent = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;
  const spikeCount = data.expenses.filter((item) => isExpenseSpike(item)).length;

  return {
    totalRevenue,
    totalExpenses,
    totalPriorExpenses,
    expenseVarianceAmount,
    expenseVariancePercent,
    netProfit,
    profitMarginPercent,
    spikeCount,
  };
}

export function buildExportMarkdown(
  data: DashboardData,
  metrics: ComputedMetrics,
  aiBriefing: string | null,
): string {
  const varianceText =
    metrics.expenseVariancePercent !== null
      ? `${formatSignedCurrency(metrics.expenseVarianceAmount)} (${metrics.expenseVariancePercent >= 0 ? '+' : ''}${metrics.expenseVariancePercent.toFixed(1)}%)`
      : formatSignedCurrency(metrics.expenseVarianceAmount);

  const revenueRows =
    data.revenues.length > 0
      ? data.revenues
          .map((item) => {
            const share =
              metrics.totalRevenue > 0
                ? ((item.amount / metrics.totalRevenue) * 100).toFixed(1)
                : '0.0';
            return `| ${item.name || 'Unnamed Stream'} | ${formatCurrency(item.amount)} | ${share}% |`;
          })
          .join('\n')
      : '| _No revenue streams recorded_ | ₦0 | 0.0% |';

  const expenseRows =
    data.expenses.length > 0
      ? data.expenses
          .map((item) => {
            const pct = getExpenseChangePercent(item);
            const pctLabel =
              pct !== null
                ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
                : item.current > 0
                  ? 'New'
                  : '0.0%';
            const status = isExpenseSpike(item) ? 'Spike Alert (>25%)' : 'Normal';
            return `| ${item.name || 'Unnamed Expense'} | ${formatCurrency(item.current)} | ${formatCurrency(item.prior)} | ${pctLabel} | ${status} |`;
          })
          .join('\n')
      : '| _No expense items recorded_ | ₦0 | ₦0 | 0.0% | Normal |';

  const briefingSection = aiBriefing?.trim()
    ? aiBriefing.trim()
    : '_No AI briefing generated for this snapshot yet. Click "Generate AI Briefing" in the dashboard before exporting to include AI recommendations._';

  return [
    '# Weekly Operations & Expense Briefing',
    '',
    `**Reporting Period:** ${data.period}`,
    `**Generated:** ${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
    '',
    '## KPI Summary',
    '',
    '| Metric | Value | Notes |',
    '| --- | ---: | --- |',
    `| Total Revenue | ${formatCurrency(metrics.totalRevenue)} | ${data.revenues.length} revenue streams |`,
    `| Total Expenses | ${formatCurrency(metrics.totalExpenses)} | Prior baseline: ${formatCurrency(metrics.totalPriorExpenses)} (${varianceText}) |`,
    `| Net Profit / Loss | ${formatSignedCurrency(metrics.netProfit)} | ${metrics.netProfit >= 0 ? 'Profitable' : 'Net Loss'} |`,
    `| Net Profit Margin | ${metrics.profitMarginPercent.toFixed(1)}% | ${metrics.spikeCount} expense spike alert(s) |`,
    '',
    '## Revenue Streams',
    '',
    '| Category | Amount | Share |',
    '| --- | ---: | ---: |',
    revenueRows,
    '',
    '## Expense Breakdown (Current vs. Prior Baseline)',
    '',
    '| Category | Current Week | Prior Average | Variance | Status |',
    '| --- | ---: | ---: | ---: | --- |',
    expenseRows,
    '',
    '## Operational Notes',
    '',
    data.notes.trim() || '_No operational notes recorded._',
    '',
    '## AI Operations Analyst Briefing',
    '',
    briefingSection,
    '',
  ].join('\n');
}
