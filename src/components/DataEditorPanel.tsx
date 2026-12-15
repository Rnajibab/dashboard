import React, { useState, useEffect } from 'react';
import { Plus, Trash2, AlertTriangle, Camera } from 'lucide-react';
import {
  DashboardData,
  ExpenseItem,
  RevenueItem,
  formatCurrency,
  formatNumber,
  getExpenseChangePercent,
  isExpenseSpike,
} from '../types/operations';

interface NumericCellInputProps {
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  highlightSpike?: boolean;
}

const NumericCellInput: React.FC<NumericCellInputProps> = ({
  value,
  onChange,
  ariaLabel,
  highlightSpike = false,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    setDraft(value === 0 ? '' : String(value));
    window.requestAnimationFrame(() => e.target.select());
  };

  const handleBlur = () => {
    setFocused(false);
    const cleaned = draft.replace(/,/g, '').trim();
    const parsed = cleaned === '' ? 0 : Number(cleaned);
    const safe = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
    onChange(safe);
    setDraft(String(safe));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow digits only while typing
    if (!/^[0-9,]*$/.test(raw)) return;
    setDraft(raw);
    const cleaned = raw.replace(/,/g, '').trim();
    if (cleaned === '') {
      onChange(0);
      return;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onChange(Math.round(parsed));
    }
  };

  return (
    <div
      className={`flex items-center rounded-lg border transition-colors ${
        highlightSpike
          ? focused
            ? 'bg-white border-red-500'
            : 'bg-red-50/50 border-red-200'
          : focused
            ? 'bg-white border-emerald-600'
            : 'bg-slate-50 border-slate-200'
      }`}
    >
      <span
        aria-hidden="true"
        className={`pl-2.5 pr-1 text-xs font-mono select-none ${
          highlightSpike ? 'text-red-500' : 'text-slate-400'
        }`}
      >
        ₦
      </span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={focused ? draft : formatNumber(value)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleChange}
        className={`w-full pr-2.5 py-1.5 text-right text-sm font-mono tabular-nums bg-transparent focus:outline-none ${
          highlightSpike ? 'text-red-900' : 'text-slate-900'
        }`}
      />
    </div>
  );
};

interface DataEditorPanelProps {
  data: DashboardData;
  totalRevenue: number;
  totalExpenses: number;
  totalPriorExpenses: number;
  onUpdateRevenue: (id: string, patch: Partial<RevenueItem>) => void;
  onAddRevenue: () => void;
  onRemoveRevenue: (id: string) => void;
  onUpdateExpense: (id: string, patch: Partial<ExpenseItem>) => void;
  onAddExpense: () => void;
  onRemoveExpense: (id: string) => void;
  onNotesChange: (notes: string) => void;
  onOpenReceiptScanner: () => void;
}

export const DataEditorPanel: React.FC<DataEditorPanelProps> = ({
  data,
  totalRevenue,
  totalExpenses,
  totalPriorExpenses,
  onUpdateRevenue,
  onAddRevenue,
  onRemoveRevenue,
  onUpdateExpense,
  onAddExpense,
  onRemoveExpense,
  onNotesChange,
  onOpenReceiptScanner,
}) => {
  return (
    <section
      aria-label="Live data editor and operational notes"
      className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
    >
      {/* Panel Header */}
      <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Live Data Editor &amp; Operational Notes
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changes recalculate KPI cards, charts, and spike alerts immediately
          </p>
        </div>
      </div>

      {/* Revenue Streams Editor */}
      <div className="p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Revenue Streams</h3>
            <p className="text-xs text-slate-500">
              Total:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatCurrency(totalRevenue)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onAddRevenue}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>+ Add Line Item</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2 pr-3 font-medium">Stream Category</th>
                <th className="py-2 px-2 font-medium text-right w-36">Amount</th>
                <th className="py-2 px-2 font-medium text-right w-20">Share</th>
                <th className="py-2 pl-2 w-9">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.revenues.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-5 text-center text-xs text-slate-500">
                    No revenue streams yet. Click &ldquo;+ Add Line Item&rdquo; above to add one.
                  </td>
                </tr>
              ) : (
                data.revenues.map((item) => {
                  const share = totalRevenue > 0 ? (item.amount / totalRevenue) * 100 : 0;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-2 pr-3">
                        <input
                          type="text"
                          aria-label={`Revenue category name for ${item.name || 'stream'}`}
                          value={item.name}
                          onChange={(e) => onUpdateRevenue(item.id, { name: e.target.value })}
                          placeholder="Category name"
                          className="w-full px-2.5 py-1.5 text-sm text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-emerald-600 rounded-lg focus:outline-none transition-colors"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <NumericCellInput
                          value={item.amount}
                          onChange={(val) => onUpdateRevenue(item.id, { amount: val })}
                          ariaLabel={`${item.name || 'Revenue'} amount`}
                        />
                      </td>
                      <td className="py-2 px-2 text-right text-xs font-mono tabular-nums text-slate-600">
                        {share.toFixed(1)}%
                      </td>
                      <td className="py-2 pl-1 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveRevenue(item.id)}
                          aria-label={`Remove ${item.name || 'revenue stream'}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Expense Line Items Editor */}
      <div className="p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Expense Items (Current vs. Prior Baseline)
            </h3>
            <p className="text-xs text-slate-500">
              Current:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {formatCurrency(totalExpenses)}
              </span>{' '}
              <span aria-hidden="true">·</span> Prior Avg:{' '}
              <span className="font-mono tabular-nums font-medium text-slate-700">
                {formatCurrency(totalPriorExpenses)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenReceiptScanner}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>Scan Receipt</span>
            </button>
            <button
              type="button"
              onClick={onAddExpense}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>+ Add Line Item</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2 pr-3 font-medium">Expense Category</th>
                <th className="py-2 px-2 font-medium text-right w-32">Current Week</th>
                <th className="py-2 px-2 font-medium text-right w-32">Prior Avg</th>
                <th className="py-2 px-2 font-medium text-right w-24">Variance</th>
                <th className="py-2 pl-2 w-9">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.expenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-xs text-slate-500">
                    No expense items yet. Click &ldquo;+ Add Line Item&rdquo; above to add one.
                  </td>
                </tr>
              ) : (
                data.expenses.map((item) => {
                  const spike = isExpenseSpike(item);
                  const changePct = getExpenseChangePercent(item);
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        spike ? 'bg-red-50/30 hover:bg-red-50/50' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-col gap-1">
                          <input
                            type="text"
                            aria-label={`Expense category name for ${item.name || 'item'}`}
                            value={item.name}
                            onChange={(e) => onUpdateExpense(item.id, { name: e.target.value })}
                            placeholder="Expense category"
                            className="w-full px-2.5 py-1 text-sm text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-white border border-transparent focus:border-emerald-600 rounded-lg focus:outline-none transition-colors"
                          />
                          {spike && (
                            <div className="px-2.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md whitespace-nowrap">
                                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                <span>Spike Alert</span>
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 align-top">
                        <NumericCellInput
                          value={item.current}
                          onChange={(val) => onUpdateExpense(item.id, { current: val })}
                          ariaLabel={`${item.name || 'Expense'} current week amount`}
                          highlightSpike={spike}
                        />
                      </td>
                      <td className="py-2.5 px-2 align-top">
                        <NumericCellInput
                          value={item.prior}
                          onChange={(val) => onUpdateExpense(item.id, { prior: val })}
                          ariaLabel={`${item.name || 'Expense'} prior week average`}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right align-top pt-3.5 text-xs font-mono tabular-nums">
                        {changePct !== null ? (
                          <span
                            className={`font-medium ${
                              spike
                                ? 'text-red-700 font-semibold'
                                : changePct > 0
                                  ? 'text-amber-700'
                                  : changePct < 0
                                    ? 'text-emerald-700'
                                    : 'text-slate-500'
                            }`}
                          >
                            {changePct >= 0 ? '+' : ''}
                            {changePct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {item.current > 0 ? 'New' : '0.0%'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-1 text-right align-top pt-2.5">
                        <button
                          type="button"
                          onClick={() => onRemoveExpense(item.id)}
                          aria-label={`Remove ${item.name || 'expense item'}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Operational Notes */}
      <div className="p-5">
        <label
          htmlFor="operational-notes"
          className="block text-sm font-semibold text-slate-900 mb-1.5"
        >
          Operational Notes
        </label>
        <p className="text-xs text-slate-500 mb-2.5">
          Context on outages, equipment repairs, promotions, or staffing sent to the AI analyst
        </p>
        <textarea
          id="operational-notes"
          rows={3}
          value={data.notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Add weekly operational context (outages, repairs, inventory restocks, events)..."
          className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-600 rounded-lg focus:outline-none transition-colors resize-y leading-relaxed"
        />
      </div>
    </section>
  );
};
