import { ExpenseItem, RevenueItem } from '../types/operations';

export interface ParsedCsvExpenseItem extends ExpenseItem {
  priorProvided: boolean;
}

export interface CsvParseResult {
  importedRowCount: number;
  skippedRowCount: number;
  skippedReasons: string[];
  revenues: RevenueItem[];
  expenses: ParsedCsvExpenseItem[];
  detectedPeriod: string | null;
  notes: string[];
}

export const SAMPLE_CSV_FILENAME = 'weekly_operations_sample_dec_8_14_2026.csv';

export const SAMPLE_CSV_CONTENT = [
  'Date,Category,Type,Amount,Prior_Average,Notes',
  '2026-12-08,WiFi Vouchers,Revenue,360000,0,Weekly hotspot voucher sales',
  '2026-12-09,Printing & Scanning,Revenue,105000,0,Document printing and scanning services',
  '2026-12-10,Device Accessories,Revenue,75000,0,Cables chargers and adapters',
  '2026-12-11,Fuel / Diesel,Expense,168000,75000,Heavy generator use due to prolonged power outages',
  '2026-12-12,Starlink Subscription,Expense,38000,38000,Monthly satellite internet renewal',
  '2026-12-13,Staff Allowance,Expense,86000,86000,Weekly attendant allowances',
  '2026-12-14,Router & Cable Repairs,Expense,100000,20000,Two surge-damaged ports replaced',
  '',
].join('\n');

/**
 * RFC-4180 compliant CSV parser supporting quoted commas, escaped quotes (""),
 * UTF-8 BOM, and CRLF/LF line endings.
 */
function parseCsvRows(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = text[i + 1];
        if (next === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeaderKey(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

function parseNumericAmount(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₦$€£,\s]/g, '').replace(/^ngn/i, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

function normalizeTransactionType(raw: string | undefined): 'Revenue' | 'Expense' | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (
    key === 'revenue' ||
    key === 'rev' ||
    key === 'income' ||
    key === 'sale' ||
    key === 'sales' ||
    key === 'inflow'
  ) {
    return 'Revenue';
  }
  if (
    key === 'expense' ||
    key === 'expenses' ||
    key === 'exp' ||
    key === 'cost' ||
    key === 'costs' ||
    key === 'spend' ||
    key === 'outflow'
  ) {
    return 'Expense';
  }
  return null;
}

function parseDateValue(raw: string | undefined): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle ISO YYYY-MM-DD cleanly in local calendar time to avoid timezone day-shift
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const date = new Date(year, month, day);
    if (
      date.getFullYear() === year &&
      date.getMonth() === month &&
      date.getDate() === day
    ) {
      return date;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

function formatDateRange(minDate: Date, maxDate: Date): string {
  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  const minMonth = monthNames[minDate.getMonth()];
  const minDay = minDate.getDate();
  const minYear = minDate.getFullYear();

  const maxMonth = monthNames[maxDate.getMonth()];
  const maxDay = maxDate.getDate();
  const maxYear = maxDate.getFullYear();

  if (minDate.getTime() === maxDate.getTime()) {
    return `${minMonth} ${minDay}, ${minYear}`;
  }

  if (minYear === maxYear) {
    return `${minMonth} ${minDay} – ${maxMonth} ${maxDay}, ${maxYear}`;
  }

  return `${minMonth} ${minDay}, ${minYear} – ${maxMonth} ${maxDay}, ${maxYear}`;
}

export function parseOperationsCsv(rawText: string): CsvParseResult {
  const rows = parseCsvRows(rawText);
  if (rows.length < 2) {
    throw new Error(
      'The CSV file appears empty or has no data rows. Expected columns: Date, Category, Type, Amount, Prior_Average, Notes.',
    );
  }

  const headerRow = rows[0].map(normalizeHeaderKey);
  const dateIdx = headerRow.findIndex((h) => h === 'date');
  const categoryIdx = headerRow.findIndex((h) => h === 'category' || h === 'item' || h === 'name');
  const typeIdx = headerRow.findIndex((h) => h === 'type' || h === 'transactiontype');
  const amountIdx = headerRow.findIndex((h) => h === 'amount' || h === 'current' || h === 'value');
  const priorIdx = headerRow.findIndex(
    (h) => h === 'prioraverage' || h === 'prioravg' || h === 'prior' || h === 'baseline',
  );
  const notesIdx = headerRow.findIndex((h) => h === 'notes' || h === 'note' || h === 'comment');

  if (categoryIdx === -1 || typeIdx === -1 || amountIdx === -1) {
    throw new Error(
      'Missing required CSV columns. Expected at least Category, Type, and Amount (optional: Date, Prior_Average, Notes).',
    );
  }

  const revenueMap = new Map<string, { name: string; amount: number }>();
  const expenseMap = new Map<
    string,
    { name: string; current: number; prior: number; priorProvided: boolean }
  >();
  const collectedNotes: string[] = [];
  const seenNotes = new Set<string>();
  const validDates: Date[] = [];
  const skippedReasons: string[] = [];

  let importedRowCount = 0;
  let skippedRowCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rowNumber = r + 1;

    const rawCategory = (row[categoryIdx] ?? '').replace(/\s+/g, ' ').trim();
    const rawType = row[typeIdx] ?? '';
    const rawAmount = row[amountIdx] ?? '';
    const rawPrior = priorIdx !== -1 ? row[priorIdx] : undefined;
    const rawDate = dateIdx !== -1 ? row[dateIdx] : undefined;
    const rawNote = notesIdx !== -1 ? (row[notesIdx] ?? '').replace(/\s+/g, ' ').trim() : '';

    if (!rawCategory) {
      skippedRowCount++;
      skippedReasons.push(`Row ${rowNumber}: missing Category`);
      continue;
    }

    const txType = normalizeTransactionType(rawType);
    if (!txType) {
      skippedRowCount++;
      skippedReasons.push(`Row ${rowNumber}: unrecognized Type "${rawType}"`);
      continue;
    }

    const amount = parseNumericAmount(rawAmount);
    if (amount === null) {
      skippedRowCount++;
      skippedReasons.push(`Row ${rowNumber}: invalid Amount "${rawAmount}"`);
      continue;
    }

    const parsedPrior = rawPrior ? parseNumericAmount(rawPrior) : null;
    const priorProvided = priorIdx !== -1 && parsedPrior !== null;
    const priorAmount = parsedPrior ?? 0;

    const parsedDate = parseDateValue(rawDate);
    if (parsedDate) {
      validDates.push(parsedDate);
    }

    const categoryKey = rawCategory.toLowerCase();

    if (txType === 'Revenue') {
      const existing = revenueMap.get(categoryKey);
      if (existing) {
        existing.amount += amount;
      } else {
        revenueMap.set(categoryKey, { name: rawCategory, amount });
      }
    } else {
      const existing = expenseMap.get(categoryKey);
      if (existing) {
        existing.current += amount;
        // Preserve non-zero weekly prior baseline without double-counting repeated daily rows
        if (!existing.priorProvided && priorProvided) {
          existing.prior = priorAmount;
          existing.priorProvided = true;
        } else if (existing.prior === 0 && priorAmount > 0) {
          existing.prior = priorAmount;
        }
      } else {
        expenseMap.set(categoryKey, {
          name: rawCategory,
          current: amount,
          prior: priorAmount,
          priorProvided,
        });
      }
    }

    if (rawNote) {
      const noteKey = rawNote.toLowerCase();
      if (!seenNotes.has(noteKey)) {
        seenNotes.add(noteKey);
        collectedNotes.push(rawNote);
      }
    }

    importedRowCount++;
  }

  if (importedRowCount === 0) {
    throw new Error(
      skippedReasons[0]
        ? `No valid rows could be imported (${skippedReasons[0]}).`
        : 'No valid rows could be imported from the CSV file.',
    );
  }

  let detectedPeriod: string | null = null;
  if (validDates.length > 0) {
    let minDate = validDates[0];
    let maxDate = validDates[0];
    for (const d of validDates) {
      if (d.getTime() < minDate.getTime()) minDate = d;
      if (d.getTime() > maxDate.getTime()) maxDate = d;
    }
    detectedPeriod = formatDateRange(minDate, maxDate);
  }

  const stamp = Date.now();
  const revenues: RevenueItem[] = Array.from(revenueMap.values()).map((item, idx) => ({
    id: `csv-rev-${stamp}-${idx}`,
    name: item.name,
    amount: item.amount,
  }));

  const expenses: ParsedCsvExpenseItem[] = Array.from(expenseMap.values()).map((item, idx) => ({
    id: `csv-exp-${stamp}-${idx}`,
    name: item.name,
    current: item.current,
    prior: item.prior,
    priorProvided: item.priorProvided,
  }));

  return {
    importedRowCount,
    skippedRowCount,
    skippedReasons,
    revenues,
    expenses,
    detectedPeriod,
    notes: collectedNotes,
  };
}
