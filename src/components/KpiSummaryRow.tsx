import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Wallet,
  Receipt,
  Percent,
} from 'lucide-react';
import { ComputedMetrics, formatCurrency, formatSignedCurrency } from '../types/operations';

interface KpiSummaryRowProps {
  metrics: ComputedMetrics;
  revenueStreamCount: number;
  expenseItemCount: number;
}

export const KpiSummaryRow: React.FC<KpiSummaryRowProps> = ({
  metrics,
  revenueStreamCount,
  expenseItemCount,
}) => {
  const isProfit = metrics.netProfit >= 0;
  const expenseUp = metrics.expenseVarianceAmount > 0;
  const expenseDown = metrics.expenseVarianceAmount < 0;

  const variancePercentText =
    metrics.expenseVariancePercent !== null
      ? `${metrics.expenseVariancePercent >= 0 ? '+' : ''}${metrics.expenseVariancePercent.toFixed(1)}%`
      : '—';

  return (
    <section aria-label="Key financial metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* Card 1: Total Revenue */}
      <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-600">Total Revenue</span>
          <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 inline-flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
            {formatCurrency(metrics.totalRevenue)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>
              Sum across <strong className="font-medium text-slate-700">{revenueStreamCount}</strong>{' '}
              {revenueStreamCount === 1 ? 'stream' : 'streams'}
            </span>
          </div>
        </div>
      </article>

      {/* Card 2: Total Expenses */}
      <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-600">Total Expenses</span>
          <span
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
              metrics.spikeCount > 0
                ? 'bg-amber-50 text-amber-700'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Receipt className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
            {formatCurrency(metrics.totalExpenses)}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span
              className={`inline-flex items-center gap-1 font-medium font-mono tabular-nums ${
                expenseUp
                  ? 'text-red-600'
                  : expenseDown
                    ? 'text-emerald-700'
                    : 'text-slate-600'
              }`}
            >
              {expenseUp && <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              {expenseDown && <TrendingDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>
                {formatSignedCurrency(metrics.expenseVarianceAmount)} ({variancePercentText})
              </span>
            </span>
            <span className="text-slate-500">
              vs. prior {formatCurrency(metrics.totalPriorExpenses)} ({expenseItemCount} items)
            </span>
          </div>
        </div>
      </article>

      {/* Card 3: Net Profit / Loss */}
      <article
        className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-3 ${
          isProfit ? 'border-emerald-200' : 'border-red-200'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-600">Net Profit / Loss</span>
          <span
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
              isProfit ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {isProfit ? (
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
        </div>
        <div>
          <div
            className={`text-2xl sm:text-3xl font-semibold tracking-tight font-mono tabular-nums ${
              isProfit ? 'text-emerald-700' : 'text-red-600'
            }`}
          >
            {formatSignedCurrency(metrics.netProfit)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span
              className={`font-medium ${isProfit ? 'text-emerald-700' : 'text-red-600'}`}
            >
              {isProfit ? 'Net Profit' : 'Net Loss'}
            </span>
            <span className="text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-500">Revenue minus expenses</span>
          </div>
        </div>
      </article>

      {/* Card 4: Net Profit Margin (%) */}
      <article className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-600">Net Profit Margin</span>
          <span
            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
              metrics.profitMarginPercent >= 15
                ? 'bg-emerald-50 text-emerald-700'
                : metrics.profitMarginPercent >= 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-red-50 text-red-700'
            }`}
          >
            <Percent className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>
        <div>
          <div
            className={`text-2xl sm:text-3xl font-semibold tracking-tight font-mono tabular-nums ${
              metrics.profitMarginPercent >= 0 ? 'text-slate-900' : 'text-red-600'
            }`}
          >
            {metrics.profitMarginPercent.toFixed(1)}%
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span
              className={`font-medium ${
                metrics.profitMarginPercent >= 20
                  ? 'text-emerald-700'
                  : metrics.profitMarginPercent >= 0
                    ? 'text-amber-700'
                    : 'text-red-600'
              }`}
            >
              {metrics.totalRevenue === 0
                ? 'No revenue recorded'
                : metrics.profitMarginPercent >= 20
                  ? 'Healthy margin'
                  : metrics.profitMarginPercent >= 0
                    ? 'Tight margin'
                    : 'Negative margin'}
            </span>
            {metrics.spikeCount > 0 && (
              <>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-amber-700 font-medium">
                  {metrics.spikeCount} spike {metrics.spikeCount === 1 ? 'alert' : 'alerts'}
                </span>
              </>
            )}
          </div>
        </div>
      </article>
    </section>
  );
};
