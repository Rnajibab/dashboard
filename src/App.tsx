import { useState, useMemo, useEffect, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { TopHeader } from './components/TopHeader';
import { KpiSummaryRow } from './components/KpiSummaryRow';
import { WeekTrendChart } from './components/WeekTrendChart';
import { RevenueMixChart } from './components/RevenueMixChart';
import { ExpenseComparisonChart } from './components/ExpenseComparisonChart';
import { DataEditorPanel } from './components/DataEditorPanel';
import { AiAnalystPanel } from './components/AiAnalystPanel';
import {
  DashboardData,
  ExpenseItem,
  RevenueItem,
  SavedWeekSnapshot,
  buildExportMarkdown,
  computeMetrics,
  computeNextWeekPeriod,
  createSeededWeeks,
  findPrecedingWeek,
  normalizePeriodKey,
  parsePeriodStartTimestamp,
  sortWeeksChronologically,
} from './types/operations';
import {
  SAMPLE_CSV_CONTENT,
  SAMPLE_CSV_FILENAME,
  parseOperationsCsv,
} from './utils/csvParser';

const HISTORY_STORAGE_KEY = 'weekly_ops_history_v1';

interface StoredHistoryState {
  activeWeekId: string;
  weeks: SavedWeekSnapshot[];
}

interface StatusBanner {
  type: 'success' | 'warning' | 'error';
  message: string;
  detail?: string;
}

function loadInitialHistory(): StoredHistoryState {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredHistoryState>;
      if (Array.isArray(parsed.weeks) && parsed.weeks.length > 0) {
        const sanitizedWeeks: SavedWeekSnapshot[] = parsed.weeks.map((w, idx) => {
          const period = typeof w.period === 'string' && w.period.trim() ? w.period : `Week ${idx + 1}`;
          return {
            id: typeof w.id === 'string' ? w.id : `week-${idx}-${Date.now()}`,
            period,
            startDateMs:
              typeof w.startDateMs === 'number' && Number.isFinite(w.startDateMs)
                ? w.startDateMs
                : parsePeriodStartTimestamp(period),
            revenues: Array.isArray(w.revenues)
              ? w.revenues.map((r, rIdx) => ({
                  id: typeof r.id === 'string' ? r.id : `rev-${rIdx}-${Date.now()}`,
                  name: typeof r.name === 'string' ? r.name : '',
                  amount: Number(r.amount) || 0,
                }))
              : [],
            expenses: Array.isArray(w.expenses)
              ? w.expenses.map((e, eIdx) => ({
                  id: typeof e.id === 'string' ? e.id : `exp-${eIdx}-${Date.now()}`,
                  name: typeof e.name === 'string' ? e.name : '',
                  current: Number(e.current) || 0,
                  prior: Number(e.prior) || 0,
                }))
              : [],
            notes: typeof w.notes === 'string' ? w.notes : '',
            aiBriefing: typeof w.aiBriefing === 'string' ? w.aiBriefing : null,
            updatedAt: typeof w.updatedAt === 'string' ? w.updatedAt : new Date().toISOString(),
          };
        });

        const sorted = sortWeeksChronologically(sanitizedWeeks);
        const activeMatch =
          sorted.find((w) => w.id === parsed.activeWeekId) ?? sorted[sorted.length - 1];
        return {
          activeWeekId: activeMatch.id,
          weeks: sorted,
        };
      }
    }
  } catch {
    // Fallback cleanly to seeded 2-week history
  }

  const seeded = createSeededWeeks();
  return {
    activeWeekId: seeded[1].id, // Dec 8 – Dec 14, 2026 active by default
    weeks: seeded,
  };
}

function mergeUniqueNotes(existingNotes: string, importedNotes: string[]): string {
  if (importedNotes.length === 0) return existingNotes;

  const existingTrimmed = existingNotes.trim();
  const existingLines = existingTrimmed
    ? existingTrimmed.split(/\n+/).map((line) => line.trim())
    : [];
  const existingLowerSet = new Set(existingLines.map((line) => line.toLowerCase()));

  const additions = importedNotes.filter((note) => {
    const normalized = note.trim().toLowerCase();
    return normalized && !existingLowerSet.has(normalized);
  });

  if (additions.length === 0) return existingNotes;
  return [...existingLines, ...additions].join('\n');
}

export default function App() {
  const [initialHistory] = useState<StoredHistoryState>(() => loadInitialHistory());
  const [savedWeeks, setSavedWeeks] = useState<SavedWeekSnapshot[]>(initialHistory.weeks);
  const [activeWeekId, setActiveWeekId] = useState<string>(initialHistory.activeWeekId);

  const initialWeek =
    initialHistory.weeks.find((w) => w.id === initialHistory.activeWeekId) ??
    initialHistory.weeks[initialHistory.weeks.length - 1];

  const [data, setData] = useState<DashboardData>(() => ({
    period: initialWeek.period,
    revenues: initialWeek.revenues.map((r) => ({ ...r })),
    expenses: initialWeek.expenses.map((e) => ({ ...e })),
    notes: initialWeek.notes,
  }));

  const [aiBriefing, setAiBriefing] = useState<string | null>(initialWeek.aiBriefing);
  const [briefingSnapshot, setBriefingSnapshot] = useState<string | null>(() =>
    initialWeek.aiBriefing
      ? JSON.stringify({
          period: initialWeek.period,
          revenues: initialWeek.revenues,
          expenses: initialWeek.expenses,
          notes: initialWeek.notes,
        })
      : null,
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);

  const serializedData = useMemo(() => JSON.stringify(data), [data]);
  const isBriefingStale = briefingSnapshot !== null && briefingSnapshot !== serializedData;

  // Automatically sync active edits into the active week snapshot and persist to localStorage
  useEffect(() => {
    setSavedWeeks((prev) => {
      const idx = prev.findIndex((w) => w.id === activeWeekId);
      if (idx === -1) return prev;
      const updated = [...prev];
      updated[idx] = {
        ...updated[idx],
        period: data.period,
        startDateMs: parsePeriodStartTimestamp(data.period),
        revenues: data.revenues.map((r) => ({ ...r })),
        expenses: data.expenses.map((e) => ({ ...e })),
        notes: data.notes,
        aiBriefing,
        updatedAt: new Date().toISOString(),
      };
      return sortWeeksChronologically(updated);
    });
  }, [activeWeekId, data, aiBriefing]);

  useEffect(() => {
    try {
      const payload: StoredHistoryState = {
        activeWeekId,
        weeks: savedWeeks,
      };
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [activeWeekId, savedWeeks]);

  const metrics = useMemo(() => computeMetrics(data), [data]);

  const loadWeekIntoEditor = useCallback((week: SavedWeekSnapshot) => {
    const nextData: DashboardData = {
      period: week.period,
      revenues: week.revenues.map((r) => ({ ...r })),
      expenses: week.expenses.map((e) => ({ ...e })),
      notes: week.notes,
    };
    setActiveWeekId(week.id);
    setData(nextData);
    setAiBriefing(week.aiBriefing);
    setBriefingSnapshot(week.aiBriefing ? JSON.stringify(nextData) : null);
    setAiError(null);
  }, []);

  const handleSelectSavedWeek = useCallback(
    (weekId: string) => {
      const target = savedWeeks.find((w) => w.id === weekId);
      if (!target) return;
      loadWeekIntoEditor(target);
      setStatusBanner(null);
    },
    [savedWeeks, loadWeekIntoEditor],
  );

  const handleSaveCurrentWeek = useCallback(() => {
    const targetPeriod = data.period.trim() || 'Untitled Week';
    const targetKey = normalizePeriodKey(targetPeriod);
    const nowIso = new Date().toISOString();

    const existingByPeriod = savedWeeks.find((w) => normalizePeriodKey(w.period) === targetKey);
    const targetId = existingByPeriod?.id ?? activeWeekId ?? `week-${Date.now()}`;

    const snapshot: SavedWeekSnapshot = {
      id: targetId,
      period: targetPeriod,
      startDateMs: parsePeriodStartTimestamp(targetPeriod),
      revenues: data.revenues.map((r) => ({ ...r })),
      expenses: data.expenses.map((e) => ({ ...e })),
      notes: data.notes,
      aiBriefing,
      updatedAt: nowIso,
    };

    const nextWeeks = sortWeeksChronologically([
      ...savedWeeks.filter((w) => w.id !== targetId && normalizePeriodKey(w.period) !== targetKey),
      snapshot,
    ]);

    setSavedWeeks(nextWeeks);
    setActiveWeekId(targetId);

    try {
      localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify({ activeWeekId: targetId, weeks: nextWeeks }),
      );
    } catch {
      // Ignore storage quota errors
    }

    setStatusBanner({
      type: 'success',
      message: `Saved "${targetPeriod}" to weekly history.`,
    });
  }, [data, aiBriefing, savedWeeks, activeWeekId]);

  const handleCreateNewWeek = useCallback(() => {
    const sorted = sortWeeksChronologically(savedWeeks);
    const latestWeek = sorted[sorted.length - 1];
    let nextPeriod = computeNextWeekPeriod(latestWeek ? latestWeek.period : data.period);

    // Ensure unique reporting period if next week already exists
    const existingKeys = new Set(sorted.map((w) => normalizePeriodKey(w.period)));
    let guard = 0;
    while (existingKeys.has(normalizePeriodKey(nextPeriod)) && guard < 20) {
      nextPeriod = computeNextWeekPeriod(nextPeriod);
      guard++;
    }

    const preceding = findPrecedingWeek(sorted, nextPeriod) ?? latestWeek ?? null;
    const stamp = Date.now();

    const revenueTemplate = (preceding?.revenues.length ? preceding.revenues : data.revenues).map(
      (rev, idx) => ({
        id: `rev-${stamp}-${idx}`,
        name: rev.name,
        amount: 0,
      }),
    );

    const expenseTemplate = (preceding?.expenses.length ? preceding.expenses : data.expenses).map(
      (exp, idx) => ({
        id: `exp-${stamp}-${idx}`,
        name: exp.name,
        current: 0,
        prior: exp.current, // Automatic prior-week baseline linking
      }),
    );

    const newWeek: SavedWeekSnapshot = {
      id: `week-${stamp}`,
      period: nextPeriod,
      startDateMs: parsePeriodStartTimestamp(nextPeriod),
      revenues: revenueTemplate,
      expenses: expenseTemplate,
      notes: '',
      aiBriefing: null,
      updatedAt: new Date().toISOString(),
    };

    setSavedWeeks((prev) => sortWeeksChronologically([...prev, newWeek]));
    loadWeekIntoEditor(newWeek);

    setStatusBanner({
      type: 'success',
      message: `Created ${nextPeriod}`,
      detail: preceding
        ? `Prior expense averages linked automatically from ${preceding.period}.`
        : undefined,
    });
  }, [savedWeeks, data, loadWeekIntoEditor]);

  const handleResetSampleData = useCallback(() => {
    const seeded = createSeededWeeks();
    setSavedWeeks(seeded);
    loadWeekIntoEditor(seeded[1]); // Dec 8 – Dec 14, 2026
    setStatusBanner({
      type: 'success',
      message: 'Restored sample 2-week history (Dec 1 – Dec 14, 2026).',
    });
  }, [loadWeekIntoEditor]);

  const handleDownloadSampleCsv = useCallback(() => {
    const blob = new Blob([SAMPLE_CSV_CONTENT], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = SAMPLE_CSV_FILENAME;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const handleUploadCsvFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseOperationsCsv(text);
        const targetPeriod = parsed.detectedPeriod ?? data.period;
        const preceding = findPrecedingWeek(savedWeeks, targetPeriod);

        // Link omitted Prior_Average values automatically from the immediately preceding saved week
        let linkedCount = 0;
        const precedingExpenseLookup = new Map<string, number>();
        if (preceding) {
          for (const exp of preceding.expenses) {
            const key = exp.name.trim().toLowerCase();
            if (key) precedingExpenseLookup.set(key, exp.current);
          }
        }

        const linkedExpenses: ExpenseItem[] = parsed.expenses.map((item) => {
          if (!item.priorProvided && preceding) {
            const matchedPrior = precedingExpenseLookup.get(item.name.trim().toLowerCase());
            if (matchedPrior !== undefined) {
              linkedCount++;
              return {
                id: item.id,
                name: item.name,
                current: item.current,
                prior: matchedPrior,
              };
            }
          }
          return {
            id: item.id,
            name: item.name,
            current: item.current,
            prior: item.prior,
          };
        });

        const targetKey = normalizePeriodKey(targetPeriod);
        const existingTarget = savedWeeks.find((w) => normalizePeriodKey(w.period) === targetKey);
        const isSameAsActive = existingTarget?.id === activeWeekId;

        const mergedNotes = isSameAsActive
          ? mergeUniqueNotes(data.notes, parsed.notes)
          : existingTarget
            ? mergeUniqueNotes(existingTarget.notes, parsed.notes)
            : parsed.notes.join('\n');

        const nextWeekId = existingTarget?.id ?? `week-${Date.now()}`;
        const importedSnapshot: SavedWeekSnapshot = {
          id: nextWeekId,
          period: targetPeriod,
          startDateMs: parsePeriodStartTimestamp(targetPeriod),
          revenues: parsed.revenues,
          expenses: linkedExpenses,
          notes: mergedNotes,
          aiBriefing: null,
          updatedAt: new Date().toISOString(),
        };

        setSavedWeeks((prev) =>
          sortWeeksChronologically([
            ...prev.filter(
              (w) => w.id !== nextWeekId && normalizePeriodKey(w.period) !== targetKey,
            ),
            importedSnapshot,
          ]),
        );

        loadWeekIntoEditor(importedSnapshot);

        const rowWord = parsed.importedRowCount === 1 ? 'row' : 'rows';
        const periodNote = parsed.detectedPeriod ? ` · Period: ${parsed.detectedPeriod}` : '';
        const detailParts: string[] = [];

        if (linkedCount > 0 && preceding) {
          detailParts.push(
            `Linked ${linkedCount} prior ${linkedCount === 1 ? 'baseline' : 'baselines'} from ${preceding.period}.`,
          );
        }
        if (parsed.skippedRowCount > 0) {
          const skippedWord = parsed.skippedRowCount === 1 ? 'row' : 'rows';
          detailParts.push(
            `${parsed.skippedRowCount} invalid/blank ${skippedWord} skipped (${parsed.skippedReasons.slice(0, 2).join('; ')}).`,
          );
        }

        setStatusBanner({
          type: parsed.skippedRowCount > 0 ? 'warning' : 'success',
          message: `Imported ${parsed.importedRowCount} ${rowWord} from ${file.name}${periodNote}`,
          detail: detailParts.length > 0 ? detailParts.join(' ') : undefined,
        });
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Unable to parse the selected CSV file.';
        setStatusBanner({
          type: 'error',
          message: `Could not import ${file.name}`,
          detail: message,
        });
      }
    },
    [data.period, data.notes, savedWeeks, activeWeekId, loadWeekIntoEditor],
  );

  const handleExportMarkdown = useCallback(() => {
    const markdown = buildExportMarkdown(data, metrics, aiBriefing);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug = data.period
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const link = document.createElement('a');
    link.href = url;
    link.download = `weekly-operations-briefing-${slug || 'report'}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [data, metrics, aiBriefing]);

  const handleUpdateRevenue = useCallback((id: string, patch: Partial<RevenueItem>) => {
    setData((prev) => ({
      ...prev,
      revenues: prev.revenues.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }, []);

  const handleAddRevenue = useCallback(() => {
    const newId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setData((prev) => ({
      ...prev,
      revenues: [...prev.revenues, { id: newId, name: 'New Revenue Stream', amount: 0 }],
    }));
  }, []);

  const handleRemoveRevenue = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      revenues: prev.revenues.filter((item) => item.id !== id),
    }));
  }, []);

  const handleUpdateExpense = useCallback((id: string, patch: Partial<ExpenseItem>) => {
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }, []);

  const handleAddExpense = useCallback(() => {
    const newId = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setData((prev) => ({
      ...prev,
      expenses: [...prev.expenses, { id: newId, name: 'New Expense Item', current: 0, prior: 0 }],
    }));
  }, []);

  const handleRemoveExpense = useCallback((id: string) => {
    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((item) => item.id !== id),
    }));
  }, []);

  const handleGenerateBriefing = useCallback(async () => {
    setIsGenerating(true);
    setAiError(null);
    const snapshotAtRequest = JSON.stringify(data);

    try {
      const response = await fetch('/api/analyze-operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period: data.period,
          revenues: data.revenues.map(({ name, amount }) => ({ name, amount })),
          expenses: data.expenses.map(({ name, current, prior }) => ({ name, current, prior })),
          notes: data.notes,
        }),
      });

      const payload = (await response.json()) as { briefing?: string; error?: string };

      if (!response.ok) {
        throw new Error(payload.error || `Request failed with status ${response.status}`);
      }

      if (!payload.briefing) {
        throw new Error('No briefing text was returned by the server.');
      }

      setAiBriefing(payload.briefing);
      setBriefingSnapshot(snapshotAtRequest);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while generating the briefing.';
      setAiError(message);
    } finally {
      setIsGenerating(false);
    }
  }, [data]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <TopHeader
        period={data.period}
        savedWeeks={savedWeeks}
        activeWeekId={activeWeekId}
        onPeriodChange={(period) => setData((prev) => ({ ...prev, period }))}
        onSelectSavedWeek={handleSelectSavedWeek}
        onSaveCurrentWeek={handleSaveCurrentWeek}
        onCreateNewWeek={handleCreateNewWeek}
        onResetSampleData={handleResetSampleData}
        onExportMarkdown={handleExportMarkdown}
        onUploadCsvFile={handleUploadCsvFile}
        onDownloadSampleCsv={handleDownloadSampleCsv}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {statusBanner && (
          <div
            role={statusBanner.type === 'error' ? 'alert' : 'status'}
            className={`px-4 py-3 rounded-xl border flex items-start justify-between gap-3 text-sm ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusBanner.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {statusBanner.type === 'success' ? (
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    statusBanner.type === 'warning' ? 'text-amber-600' : 'text-red-600'
                  }`}
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-medium">{statusBanner.message}</p>
                {statusBanner.detail && (
                  <p className="text-xs opacity-90 mt-0.5">{statusBanner.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-md hover:bg-black/5 transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <KpiSummaryRow
          metrics={metrics}
          revenueStreamCount={data.revenues.length}
          expenseItemCount={data.expenses.length}
        />

        <WeekTrendChart
          weeks={savedWeeks}
          activePeriod={data.period}
          onSelectWeek={handleSelectSavedWeek}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <RevenueMixChart revenues={data.revenues} totalRevenue={metrics.totalRevenue} />
          <ExpenseComparisonChart expenses={data.expenses} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7">
            <DataEditorPanel
              key={activeWeekId}
              data={data}
              totalRevenue={metrics.totalRevenue}
              totalExpenses={metrics.totalExpenses}
              totalPriorExpenses={metrics.totalPriorExpenses}
              onUpdateRevenue={handleUpdateRevenue}
              onAddRevenue={handleAddRevenue}
              onRemoveRevenue={handleRemoveRevenue}
              onUpdateExpense={handleUpdateExpense}
              onAddExpense={handleAddExpense}
              onRemoveExpense={handleRemoveExpense}
              onNotesChange={(notes) => setData((prev) => ({ ...prev, notes }))}
            />
          </div>
          <div className="lg:col-span-5">
            <AiAnalystPanel
              briefing={aiBriefing}
              isLoading={isGenerating}
              error={aiError}
              isStale={isBriefingStale}
              onGenerate={handleGenerateBriefing}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
