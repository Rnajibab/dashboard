import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { CheckCircle2, AlertTriangle, X, CloudUpload } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { TopHeader } from './components/TopHeader';
import { KpiSummaryRow } from './components/KpiSummaryRow';
import { WeekTrendChart } from './components/WeekTrendChart';
import { RevenueMixChart } from './components/RevenueMixChart';
import { ExpenseComparisonChart } from './components/ExpenseComparisonChart';
import { DataEditorPanel } from './components/DataEditorPanel';
import { AiAnalystPanel } from './components/AiAnalystPanel';
import { ReceiptScannerModal } from './components/ReceiptScannerModal';
import {
  auth,
  getAuthBearerHeader,
  isFirebaseConfigured,
  saveWeeklyReportToFirestore,
  signInWithGoogle,
  signOutFromGoogle,
  subscribeToUserWeeklyReports,
} from './lib/firebase';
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
  formatCurrency,
  normalizePeriodKey,
  parsePeriodStartTimestamp,
  sortWeeksChronologically,
  toWeekDocumentId,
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

function loadInitialLocalHistory(): StoredHistoryState {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredHistoryState>;
      if (Array.isArray(parsed.weeks) && parsed.weeks.length > 0) {
        const sanitizedWeeks: SavedWeekSnapshot[] = parsed.weeks.map((w, idx) => {
          const period =
            typeof w.period === 'string' && w.period.trim() ? w.period : `Week ${idx + 1}`;
          return {
            id: typeof w.id === 'string' ? w.id : toWeekDocumentId(period),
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
    activeWeekId: seeded[1].id,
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
  const [initialHistory] = useState<StoredHistoryState>(() => loadInitialLocalHistory());
  const [localWeeks, setLocalWeeks] = useState<SavedWeekSnapshot[]>(initialHistory.weeks);
  const [cloudWeeks, setCloudWeeks] = useState<SavedWeekSnapshot[]>([]);
  const [cloudSnapshotLoaded, setCloudSnapshotLoaded] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [isCloudSyncing, setIsCloudSyncing] = useState(false);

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
  const [scannerOpen, setScannerOpen] = useState(false);

  // Track whether active edits need a debounced cloud write
  const pendingCloudSaveRef = useRef(false);
  const activeWeekIdRef = useRef(activeWeekId);
  activeWeekIdRef.current = activeWeekId;

  const isSignedInCloud = Boolean(user);
  const hasZeroCloudWeeks = Boolean(user && cloudSnapshotLoaded && cloudWeeks.length === 0);
  const effectiveWeeks = useMemo(() => {
    if (user && cloudWeeks.length > 0) {
      return cloudWeeks;
    }
    if (user && hasZeroCloudWeeks) {
      return [];
    }
    return localWeeks;
  }, [user, cloudWeeks, hasZeroCloudWeeks, localWeeks]);

  const serializedData = useMemo(() => JSON.stringify(data), [data]);
  const isBriefingStale = briefingSnapshot !== null && briefingSnapshot !== serializedData;
  const requiresSignInForAi = false;

  const loadWeekIntoEditor = useCallback((week: SavedWeekSnapshot) => {
    const nextData: DashboardData = {
      period: week.period,
      revenues: week.revenues.map((r) => ({ ...r })),
      expenses: week.expenses.map((e) => ({ ...e })),
      notes: week.notes,
    };
    pendingCloudSaveRef.current = false;
    setActiveWeekId(week.id);
    setData(nextData);
    setAiBriefing(week.aiBriefing);
    setBriefingSnapshot(week.aiBriefing ? JSON.stringify(nextData) : null);
    setAiError(null);
  }, []);

  // Listen to Firebase Auth state
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setCloudWeeks([]);
        setCloudSnapshotLoaded(false);
      }
    });

    return unsubscribe;
  }, []);

  // Live Firestore onSnapshot subscription for signed-in user
  useEffect(() => {
    if (!authReady || !user?.uid) return;

    setCloudSnapshotLoaded(false);
    const unsubscribe = subscribeToUserWeeklyReports(
      user.uid,
      (weeks) => {
        setCloudWeeks(weeks);
        setCloudSnapshotLoaded(true);

        if (weeks.length > 0 && !pendingCloudSaveRef.current) {
          const currentId = activeWeekIdRef.current;
          const matching =
            weeks.find((w) => w.id === currentId) ??
            weeks[weeks.length - 1];
          if (matching) {
            loadWeekIntoEditor(matching);
          }
        }
      },
      (err) => {
        setStatusBanner({
          type: 'error',
          message: 'Cloud sync encountered a Firestore permissions error.',
          detail: err.message,
        });
      },
    );

    return unsubscribe;
  }, [authReady, user?.uid, loadWeekIntoEditor]);

  // Persist local mode snapshots to localStorage
  useEffect(() => {
    if (user) return;
    setLocalWeeks((prev) => {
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
  }, [user, activeWeekId, data, aiBriefing]);

  useEffect(() => {
    if (user) return;
    try {
      const payload: StoredHistoryState = {
        activeWeekId,
        weeks: localWeeks,
      };
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [user, activeWeekId, localWeeks]);

  // Debounced auto-save to Firestore when user edits an existing cloud-backed week
  useEffect(() => {
    if (!user?.uid || !cloudSnapshotLoaded || !pendingCloudSaveRef.current) return;
    if (cloudWeeks.length === 0) return;

    const timer = window.setTimeout(async () => {
      if (!pendingCloudSaveRef.current) return;
      pendingCloudSaveRef.current = false;
      const snapshot: SavedWeekSnapshot = {
        id: toWeekDocumentId(data.period),
        period: data.period,
        startDateMs: parsePeriodStartTimestamp(data.period),
        revenues: data.revenues,
        expenses: data.expenses,
        notes: data.notes,
        aiBriefing,
        updatedAt: new Date().toISOString(),
      };
      setIsCloudSyncing(true);
      try {
        const savedId = await saveWeeklyReportToFirestore(user.uid, snapshot);
        setActiveWeekId(savedId);
      } catch (err: unknown) {
        setStatusBanner({
          type: 'error',
          message: 'Failed to sync changes to Cloud Firestore.',
          detail: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setIsCloudSyncing(false);
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [user?.uid, cloudSnapshotLoaded, cloudWeeks.length, data, aiBriefing]);

  const metrics = useMemo(() => computeMetrics(data), [data]);

  const markDraftEdited = useCallback(() => {
    if (user) {
      pendingCloudSaveRef.current = true;
    }
  }, [user]);

  const persistSnapshotNow = useCallback(
    async (snapshot: SavedWeekSnapshot) => {
      if (user?.uid) {
        setIsCloudSyncing(true);
        pendingCloudSaveRef.current = false;
        try {
          const savedId = await saveWeeklyReportToFirestore(user.uid, snapshot);
          setActiveWeekId(savedId);
          return savedId;
        } finally {
          setIsCloudSyncing(false);
        }
      }

      const targetKey = normalizePeriodKey(snapshot.period);
      setLocalWeeks((prev) =>
        sortWeeksChronologically([
          ...prev.filter(
            (w) => w.id !== snapshot.id && normalizePeriodKey(w.period) !== targetKey,
          ),
          snapshot,
        ]),
      );
      setActiveWeekId(snapshot.id);
      return snapshot.id;
    },
    [user?.uid],
  );

  const handleSignIn = useCallback(async () => {
    try {
      await signInWithGoogle();
      setStatusBanner(null);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In.';
      setStatusBanner({
        type: 'error',
        message: 'Google Sign-In failed',
        detail: message,
      });
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutFromGoogle();
      pendingCloudSaveRef.current = false;
      const localSeed = loadInitialLocalHistory();
      setLocalWeeks(localSeed.weeks);
      const fallbackWeek =
        localSeed.weeks.find((w) => w.id === localSeed.activeWeekId) ??
        localSeed.weeks[localSeed.weeks.length - 1];
      loadWeekIntoEditor(fallbackWeek);
      setStatusBanner({
        type: 'success',
        message: 'Signed out. Switched back to local browser preview.',
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        message: 'Sign out failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }, [loadWeekIntoEditor]);

  const handleImportSampleWeeksToCloud = useCallback(async () => {
    if (!user?.uid) return;
    setIsCloudSyncing(true);
    try {
      const seeded = createSeededWeeks();
      for (const week of seeded) {
        await saveWeeklyReportToFirestore(user.uid, {
          ...week,
          id: toWeekDocumentId(week.period),
        });
      }
      setActiveWeekId(toWeekDocumentId(seeded[1].period));
      setStatusBanner({
        type: 'success',
        message: 'Imported sample weeks (Dec 1–7 and Dec 8–14, 2026) to your Cloud account.',
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        message: 'Failed to import sample weeks to Cloud Firestore.',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsCloudSyncing(false);
    }
  }, [user?.uid]);

  const handleSelectSavedWeek = useCallback(
    (weekId: string) => {
      const target = effectiveWeeks.find((w) => w.id === weekId);
      if (!target) return;
      loadWeekIntoEditor(target);
      setStatusBanner(null);
    },
    [effectiveWeeks, loadWeekIntoEditor],
  );

  const handleSaveCurrentWeek = useCallback(async () => {
    const targetPeriod = data.period.trim() || 'Untitled Week';
    const docId = user ? toWeekDocumentId(targetPeriod) : activeWeekId || toWeekDocumentId(targetPeriod);
    const snapshot: SavedWeekSnapshot = {
      id: docId,
      period: targetPeriod,
      startDateMs: parsePeriodStartTimestamp(targetPeriod),
      revenues: data.revenues.map((r) => ({ ...r })),
      expenses: data.expenses.map((e) => ({ ...e })),
      notes: data.notes,
      aiBriefing,
      updatedAt: new Date().toISOString(),
    };

    try {
      await persistSnapshotNow(snapshot);
      setStatusBanner({
        type: 'success',
        message: user
          ? `Saved "${targetPeriod}" to Cloud Firestore.`
          : `Saved "${targetPeriod}" to weekly history.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        message: `Could not save "${targetPeriod}".`,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }, [data, aiBriefing, user, activeWeekId, persistSnapshotNow]);

  const handleCreateNewWeek = useCallback(async () => {
    const pool = effectiveWeeks.length > 0 ? effectiveWeeks : localWeeks;
    const sorted = sortWeeksChronologically(pool);
    const latestWeek = sorted[sorted.length - 1];
    let nextPeriod = computeNextWeekPeriod(latestWeek ? latestWeek.period : data.period);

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
        prior: exp.current,
      }),
    );

    const newWeekId = user ? toWeekDocumentId(nextPeriod) : `week-${stamp}`;
    const newWeek: SavedWeekSnapshot = {
      id: newWeekId,
      period: nextPeriod,
      startDateMs: parsePeriodStartTimestamp(nextPeriod),
      revenues: revenueTemplate,
      expenses: expenseTemplate,
      notes: '',
      aiBriefing: null,
      updatedAt: new Date().toISOString(),
    };

    try {
      await persistSnapshotNow(newWeek);
      loadWeekIntoEditor(newWeek);
      setStatusBanner({
        type: 'success',
        message: `Created ${nextPeriod}`,
        detail: preceding
          ? `Prior expense averages linked automatically from ${preceding.period}.`
          : undefined,
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        message: 'Failed to create new week.',
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }, [effectiveWeeks, localWeeks, data, user, persistSnapshotNow, loadWeekIntoEditor]);

  const handleResetSampleData = useCallback(async () => {
    const seeded = createSeededWeeks();
    if (user?.uid) {
      setIsCloudSyncing(true);
      try {
        for (const week of seeded) {
          await saveWeeklyReportToFirestore(user.uid, {
            ...week,
            id: toWeekDocumentId(week.period),
          });
        }
        const week2 = { ...seeded[1], id: toWeekDocumentId(seeded[1].period) };
        loadWeekIntoEditor(week2);
        setStatusBanner({
          type: 'success',
          message: 'Restored sample 2-week dataset to Cloud Firestore.',
        });
      } catch (err: unknown) {
        setStatusBanner({
          type: 'error',
          message: 'Failed to restore sample data to cloud.',
          detail: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setIsCloudSyncing(false);
      }
      return;
    }

    setLocalWeeks(seeded);
    loadWeekIntoEditor(seeded[1]);
    setStatusBanner({
      type: 'success',
      message: 'Restored sample 2-week history (Dec 1 – Dec 14, 2026).',
    });
  }, [user?.uid, loadWeekIntoEditor]);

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
        const pool = effectiveWeeks.length > 0 ? effectiveWeeks : localWeeks;
        const preceding = findPrecedingWeek(pool, targetPeriod);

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
        const existingTarget = pool.find((w) => normalizePeriodKey(w.period) === targetKey);
        const isSameAsActive = existingTarget?.id === activeWeekId;

        const mergedNotes = isSameAsActive
          ? mergeUniqueNotes(data.notes, parsed.notes)
          : existingTarget
            ? mergeUniqueNotes(existingTarget.notes, parsed.notes)
            : parsed.notes.join('\n');

        const nextWeekId = user
          ? toWeekDocumentId(targetPeriod)
          : existingTarget?.id ?? toWeekDocumentId(targetPeriod);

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

        await persistSnapshotNow(importedSnapshot);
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
    [
      data.period,
      data.notes,
      effectiveWeeks,
      localWeeks,
      activeWeekId,
      user,
      persistSnapshotNow,
      loadWeekIntoEditor,
    ],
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

  const handleUpdateRevenue = useCallback(
    (id: string, patch: Partial<RevenueItem>) => {
      markDraftEdited();
      setData((prev) => ({
        ...prev,
        revenues: prev.revenues.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    },
    [markDraftEdited],
  );

  const handleAddRevenue = useCallback(() => {
    markDraftEdited();
    const newId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setData((prev) => ({
      ...prev,
      revenues: [...prev.revenues, { id: newId, name: 'New Revenue Stream', amount: 0 }],
    }));
  }, [markDraftEdited]);

  const handleRemoveRevenue = useCallback(
    (id: string) => {
      markDraftEdited();
      setData((prev) => ({
        ...prev,
        revenues: prev.revenues.filter((item) => item.id !== id),
      }));
    },
    [markDraftEdited],
  );

  const handleUpdateExpense = useCallback(
    (id: string, patch: Partial<ExpenseItem>) => {
      markDraftEdited();
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }));
    },
    [markDraftEdited],
  );

  const handleAddExpense = useCallback(() => {
    markDraftEdited();
    const newId = `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setData((prev) => ({
      ...prev,
      expenses: [...prev.expenses, { id: newId, name: 'New Expense Item', current: 0, prior: 0 }],
    }));
  }, [markDraftEdited]);

  const handleRemoveExpense = useCallback(
    (id: string) => {
      markDraftEdited();
      setData((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((item) => item.id !== id),
      }));
    },
    [markDraftEdited],
  );

  const handleAddReceiptToExistingCategory = useCallback(
    async (targetId: string, amountToAdd: number, noteToAppend: string) => {
      const targetItem = data.expenses.find((e) => e.id === targetId);
      const nextExpenses = data.expenses.map((item) =>
        item.id === targetId ? { ...item, current: item.current + amountToAdd } : item,
      );
      const nextNotes = noteToAppend
        ? mergeUniqueNotes(data.notes, [noteToAppend])
        : data.notes;

      const nextData: DashboardData = {
        ...data,
        expenses: nextExpenses,
        notes: nextNotes,
      };
      setData(nextData);

      const snapshot: SavedWeekSnapshot = {
        id: user ? toWeekDocumentId(nextData.period) : activeWeekId,
        period: nextData.period,
        startDateMs: parsePeriodStartTimestamp(nextData.period),
        revenues: nextData.revenues,
        expenses: nextData.expenses,
        notes: nextData.notes,
        aiBriefing,
        updatedAt: new Date().toISOString(),
      };

      try {
        await persistSnapshotNow(snapshot);
      } catch {
        markDraftEdited();
      }

      setStatusBanner({
        type: 'success',
        message: `Added ${formatCurrency(amountToAdd)} receipt to "${targetItem?.name || 'Expense Category'}".`,
        detail: noteToAppend ? `Appended note: ${noteToAppend}` : undefined,
      });
    },
    [data, user, activeWeekId, aiBriefing, persistSnapshotNow, markDraftEdited],
  );

  const handleAddReceiptAsNewLineItem = useCallback(
    async (categoryName: string, amount: number, noteToAppend: string) => {
      const newId = `exp-scan-${Date.now()}`;
      const nextExpenses: ExpenseItem[] = [
        ...data.expenses,
        {
          id: newId,
          name: categoryName,
          current: amount,
          prior: 0,
        },
      ];
      const nextNotes = noteToAppend
        ? mergeUniqueNotes(data.notes, [noteToAppend])
        : data.notes;

      const nextData: DashboardData = {
        ...data,
        expenses: nextExpenses,
        notes: nextNotes,
      };
      setData(nextData);

      const snapshot: SavedWeekSnapshot = {
        id: user ? toWeekDocumentId(nextData.period) : activeWeekId,
        period: nextData.period,
        startDateMs: parsePeriodStartTimestamp(nextData.period),
        revenues: nextData.revenues,
        expenses: nextData.expenses,
        notes: nextData.notes,
        aiBriefing,
        updatedAt: new Date().toISOString(),
      };

      try {
        await persistSnapshotNow(snapshot);
      } catch {
        markDraftEdited();
      }

      setStatusBanner({
        type: 'success',
        message: `Added "${categoryName}" (${formatCurrency(amount)}) as a new expense line item.`,
        detail: noteToAppend ? `Appended note: ${noteToAppend}` : undefined,
      });
    },
    [data, user, activeWeekId, aiBriefing, persistSnapshotNow, markDraftEdited],
  );

  const handleGenerateBriefing = useCallback(async () => {
    if (requiresSignInForAi) {
      setAiError('Sign in with Google to generate AI briefings and sync your reports to the cloud.');
      return;
    }

    setIsGenerating(true);
    setAiError(null);
    const snapshotAtRequest = JSON.stringify(data);

    try {
      const authHeaders = await getAuthBearerHeader();
      const response = await fetch('/api/analyze-operations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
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

      if (user?.uid) {
        await persistSnapshotNow({
          id: toWeekDocumentId(data.period),
          period: data.period,
          startDateMs: parsePeriodStartTimestamp(data.period),
          revenues: data.revenues,
          expenses: data.expenses,
          notes: data.notes,
          aiBriefing: payload.briefing,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while generating the briefing.';
      setAiError(message);
    } finally {
      setIsGenerating(false);
    }
  }, [requiresSignInForAi, data, user?.uid, persistSnapshotNow]);

  const weeksForTrendChart = isSignedInCloud && hasZeroCloudWeeks ? [] : effectiveWeeks;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <TopHeader
        period={data.period}
        savedWeeks={effectiveWeeks}
        activeWeekId={activeWeekId}
        user={user}
        authReady={authReady}
        isFirebaseConfigured={isFirebaseConfigured}
        isCloudSyncing={isCloudSyncing}
        hasZeroCloudWeeks={hasZeroCloudWeeks}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onImportSampleWeeksToCloud={handleImportSampleWeeksToCloud}
        onPeriodChange={(period) => {
          markDraftEdited();
          setData((prev) => ({ ...prev, period }));
        }}
        onSelectSavedWeek={handleSelectSavedWeek}
        onSaveCurrentWeek={handleSaveCurrentWeek}
        onCreateNewWeek={handleCreateNewWeek}
        onResetSampleData={handleResetSampleData}
        onExportMarkdown={handleExportMarkdown}
        onUploadCsvFile={handleUploadCsvFile}
        onDownloadSampleCsv={handleDownloadSampleCsv}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {hasZeroCloudWeeks && (
          <div className="px-4 py-3.5 rounded-xl border border-blue-200 bg-blue-50 flex flex-wrap items-center justify-between gap-3 text-sm text-blue-950">
            <div className="flex items-start gap-2.5">
              <CloudUpload className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Your Cloud Firestore workspace is empty</p>
                <p className="text-xs text-blue-800 mt-0.5">
                  Import the sample Dec 1–7 and Dec 8–14 datasets into your account, or click
                  &ldquo;Save Current Week&rdquo; to sync your active dashboard.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleImportSampleWeeksToCloud}
              disabled={isCloudSyncing}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Import Sample Weeks to Cloud</span>
            </button>
          </div>
        )}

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
          weeks={weeksForTrendChart}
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
              onNotesChange={(notes) => {
                markDraftEdited();
                setData((prev) => ({ ...prev, notes }));
              }}
              onOpenReceiptScanner={() => setScannerOpen(true)}
            />
          </div>
          <div className="lg:col-span-5">
            <AiAnalystPanel
              briefing={aiBriefing}
              isLoading={isGenerating}
              error={aiError}
              isStale={isBriefingStale}
              requiresSignIn={requiresSignInForAi}
              onSignIn={handleSignIn}
              onGenerate={handleGenerateBriefing}
            />
          </div>
        </div>
      </main>

      <ReceiptScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        existingExpenses={data.expenses}
        requiresSignIn={requiresSignInForAi}
        onSignIn={handleSignIn}
        onAddToExistingCategory={handleAddReceiptToExistingCategory}
        onAddAsNewLineItem={handleAddReceiptAsNewLineItem}
      />
    </div>
  );
}
