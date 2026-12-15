import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  ExpenseItem,
  formatCurrency,
  formatSignedCurrency,
  getExpenseChangePercent,
  isExpenseSpike,
} from '../types/operations';

interface ExpenseComparisonChartProps {
  expenses: ExpenseItem[];
}

export const ExpenseComparisonChart: React.FC<ExpenseComparisonChartProps> = ({ expenses }) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const items = expenses.map((item) => {
    const current = Math.max(0, Number(item.current) || 0);
    const prior = Math.max(0, Number(item.prior) || 0);
    const spike = isExpenseSpike({ current, prior });
    const changePct = getExpenseChangePercent({ current, prior });
    return {
      ...item,
      current,
      prior,
      spike,
      changePct,
      diff: current - prior,
    };
  });

  const maxRaw = Math.max(
    1,
    ...items.flatMap((item) => [item.current, item.prior]),
  );
  // Nice rounded upper axis ceiling
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxRaw)));
  const axisMax = Math.ceil(maxRaw / (magnitude / 2)) * (magnitude / 2);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(axisMax * t));
  const hoveredItem = items.find((i) => i.id === hoveredId) ?? null;
  const spikeCount = items.filter((i) => i.spike).length;

  return (
    <section
      aria-label="Expense spikes compared to prior baseline"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Expense Spikes vs. Prior Baseline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Categories exceeding prior week average by &gt;25% are flagged
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" aria-hidden="true" />
            Prior Avg
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-slate-700" aria-hidden="true" />
            Current (Normal)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-red-700">
            <span className="w-2.5 h-2.5 rounded-xs bg-red-600" aria-hidden="true" />
            Current (Spike &gt;25%)
          </span>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-4 py-8 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
          <p className="text-sm font-medium text-slate-700">No expense items recorded</p>
          <p className="text-xs text-slate-500 mt-1">
            Add expense line items in the editor below to compare against prior week averages.
          </p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between">
          {/* Interactive readout strip */}
          <div className="min-h-[30px] mb-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            {hoveredItem ? (
              <>
                <div className="flex items-center gap-2 font-medium text-slate-800">
                  <span>{hoveredItem.name || 'Unnamed Expense'}</span>
                  {hoveredItem.spike && (
                    <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      Spike Alert
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums text-slate-700">
                  <span>Prior: {formatCurrency(hoveredItem.prior)}</span>
                  <span>Current: {formatCurrency(hoveredItem.current)}</span>
                  <span
                    className={`font-semibold ${
                      hoveredItem.spike
                        ? 'text-red-600'
                        : hoveredItem.diff > 0
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                    }`}
                  >
                    {formatSignedCurrency(hoveredItem.diff)}
                    {hoveredItem.changePct !== null
                      ? ` (${hoveredItem.changePct >= 0 ? '+' : ''}${hoveredItem.changePct.toFixed(0)}%)`
                      : ''}
                  </span>
                </div>
              </>
            ) : (
              <>
                <span className="text-slate-500">
                  Hover any category bar to inspect exact week-over-week delta
                </span>
                <span className="font-medium text-slate-700 font-mono tabular-nums">
                  {spikeCount > 0 ? (
                    <span className="text-red-700">
                      {spikeCount} {spikeCount === 1 ? 'category' : 'categories'} &gt;25% above
                      baseline
                    </span>
                  ) : (
                    <span className="text-emerald-700">All categories within +25% threshold</span>
                  )}
                </span>
              </>
            )}
          </div>

          {/* Grouped Bar Chart Area */}
          <div className="relative pt-5 pb-1">
            <div className="flex gap-3">
              {/* Y-Axis labels */}
              <div className="hidden sm:flex flex-col-reverse justify-between h-44 text-[11px] font-mono tabular-nums text-slate-400 text-right pr-1 select-none w-16 shrink-0">
                {ticks.map((tick, idx) => (
                  <span key={idx} className="leading-none">
                    {tick >= 1000 ? `₦${Math.round(tick / 1000)}k` : `₦${tick}`}
                  </span>
                ))}
              </div>

              {/* Plot Grid + Bars */}
              <div className="flex-1 relative">
                {/* Horizontal Gridlines */}
                <div className="absolute inset-0 h-44 flex flex-col-reverse justify-between pointer-events-none">
                  {ticks.map((_, idx) => (
                    <div
                      key={idx}
                      className={`w-full border-t ${
                        idx === 0 ? 'border-slate-300' : 'border-slate-100'
                      }`}
                    />
                  ))}
                </div>

                {/* Columns */}
                <div
                  className="relative h-44 grid gap-3 sm:gap-5 items-end px-1 sm:px-3"
                  style={{
                    gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
                  }}
                >
                  {items.map((item) => {
                    const priorH = Math.max(
                      item.prior > 0 ? 4 : 0,
                      (item.prior / axisMax) * 100,
                    );
                    const currentH = Math.max(
                      item.current > 0 ? 4 : 0,
                      (item.current / axisMax) * 100,
                    );
                    const isHovered = hoveredId === item.id;
                    const dimmed = hoveredId !== null && !isHovered;

                    return (
                      <div
                        key={item.id}
                        onMouseEnter={() => setHoveredId(item.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        className={`h-full flex flex-col justify-end items-center group cursor-pointer transition-opacity duration-150 ${
                          dimmed ? 'opacity-45' : 'opacity-100'
                        }`}
                      >
                        <div className="w-full h-full flex items-end justify-center gap-1.5 sm:gap-2 relative">
                          {/* Prior Bar */}
                          <div className="w-4 sm:w-6 lg:w-7 h-full flex items-end">
                            <div
                              className="w-full bg-slate-300 rounded-t-sm transition-all duration-200"
                              style={{ height: `${Math.min(100, priorH)}%` }}
                              title={`Prior Avg: ${formatCurrency(item.prior)}`}
                            />
                          </div>

                          {/* Current Bar + Spike Indicator */}
                          <div className="w-4 sm:w-6 lg:w-7 h-full flex flex-col items-center justify-end relative">
                            {item.spike && item.changePct !== null && (
                              <span className="mb-1 px-1 py-0.5 text-[10px] leading-none font-semibold font-mono tabular-nums text-red-700 bg-red-50 border border-red-200 rounded whitespace-nowrap">
                                +{Math.round(item.changePct)}%
                              </span>
                            )}
                            <div
                              className={`w-full rounded-t-sm transition-all duration-200 ${
                                item.spike
                                  ? 'bg-red-600 group-hover:bg-red-700'
                                  : 'bg-slate-700 group-hover:bg-slate-900'
                              }`}
                              style={{ height: `${Math.min(100, currentH)}%` }}
                              title={`Current Week: ${formatCurrency(item.current)}`}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* X-Axis Category Labels */}
                <div
                  className="grid gap-3 sm:gap-5 px-1 sm:px-3 pt-2.5"
                  style={{
                    gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
                  }}
                >
                  {items.map((item) => (
                    <div
                      key={item.id}
                      onMouseEnter={() => setHoveredId(item.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      className="text-center min-w-0 cursor-pointer"
                    >
                      <div
                        className={`text-xs font-medium truncate ${
                          item.spike ? 'text-red-700' : 'text-slate-700'
                        }`}
                        title={item.name}
                      >
                        {item.name || 'Unnamed'}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                        {formatCurrency(item.current)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
