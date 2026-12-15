import React, { useState } from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import {
  SavedWeekSnapshot,
  computeMetrics,
  formatCompactCurrency,
  formatCurrency,
  formatSignedCurrency,
  normalizePeriodKey,
  sortWeeksChronologically,
} from '../types/operations';

interface WeekTrendChartProps {
  weeks: SavedWeekSnapshot[];
  activePeriod: string;
  onSelectWeek: (weekId: string) => void;
}

export const WeekTrendChart: React.FC<WeekTrendChartProps> = ({
  weeks,
  activePeriod,
  onSelectWeek,
}) => {
  const [chartType, setChartType] = useState<'line' | 'bars'>('line');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const orderedWeeks = sortWeeksChronologically(weeks).map((w) => {
    const m = computeMetrics(w);
    return {
      id: w.id,
      period: w.period,
      revenue: m.totalRevenue,
      expenses: m.totalExpenses,
      netProfit: m.netProfit,
      isActive: normalizePeriodKey(w.period) === normalizePeriodKey(activePeriod),
    };
  });

  // Compute latest week-over-week Net Profit change
  const hasComparison = orderedWeeks.length >= 2;
  const latestWeek = orderedWeeks[orderedWeeks.length - 1] ?? null;
  const prevWeek = hasComparison ? orderedWeeks[orderedWeeks.length - 2] : null;
  const wowDelta = latestWeek && prevWeek ? latestWeek.netProfit - prevWeek.netProfit : 0;
  const wowPct =
    prevWeek && prevWeek.netProfit !== 0
      ? (wowDelta / Math.abs(prevWeek.netProfit)) * 100
      : null;

  // Compute chart domain
  const allValues = orderedWeeks.flatMap((w) => [w.revenue, w.expenses, w.netProfit]);
  const rawMax = Math.max(100000, ...allValues);
  const rawMin = Math.min(0, ...allValues);

  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawMax))));
  const step = Math.max(10000, mag / 2);
  const yMax = Math.ceil(rawMax / step) * step;
  const yMin = rawMin < 0 ? Math.floor(rawMin / step) * step : 0;
  const ySpan = Math.max(1, yMax - yMin);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMin + ySpan * t));

  // SVG coordinate space
  const svgW = 860;
  const svgH = 220;
  const padL = 16;
  const padR = 16;
  const padT = 18;
  const padB = 14;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const getX = (index: number) => {
    if (orderedWeeks.length <= 1) return padL + plotW / 2;
    const inset = Math.min(72, plotW / Math.max(4, orderedWeeks.length * 1.4));
    const usableW = plotW - inset * 2;
    return padL + inset + (index / (orderedWeeks.length - 1)) * usableW;
  };

  const getY = (val: number) => {
    const ratio = (val - yMin) / ySpan;
    return padT + plotH - ratio * plotH;
  };

  const zeroY = getY(0);

  const buildPolylinePoints = (getter: (item: (typeof orderedWeeks)[number]) => number) =>
    orderedWeeks.map((item, i) => `${getX(i).toFixed(1)},${getY(getter(item)).toFixed(1)}`).join(' ');

  const activeHover =
    hoveredIdx !== null && orderedWeeks[hoveredIdx]
      ? orderedWeeks[hoveredIdx]
      : latestWeek;

  return (
    <section
      aria-label="Week-over-Week Performance Trend"
      className="bg-white border border-slate-200 rounded-xl p-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Week-over-Week Performance Trend
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chronological Revenue, Expenses, and Net Profit across saved weeks (click a week to load)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {hasComparison ? (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium font-mono tabular-nums ${
                wowDelta > 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : wowDelta < 0
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {wowDelta > 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              ) : wowDelta < 0 ? (
                <TrendingDown className="w-3.5 h-3.5 text-red-600 shrink-0" aria-hidden="true" />
              ) : (
                <Minus className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              )}
              <span>
                {formatSignedCurrency(wowDelta)}
                {wowPct !== null ? ` (${wowPct >= 0 ? '+' : ''}${wowPct.toFixed(1)}%)` : ''} WoW Net Profit
              </span>
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              Save 2+ weeks to compare Net Profit change
            </div>
          )}

          <div
            role="group"
            aria-label="Trend chart style"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setChartType('line')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartType === 'line'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Line Trend
            </button>
            <button
              type="button"
              onClick={() => setChartType('bars')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                chartType === 'bars'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Grouped Bars
            </button>
          </div>
        </div>
      </div>

      {/* Legend + Interactive Hover Tooltip Bar */}
      <div className="mb-3 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" aria-hidden="true" />
            Total Revenue
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" aria-hidden="true" />
            Total Expenses
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" aria-hidden="true" />
            Net Profit
          </span>
        </div>

        {activeHover && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="font-sans font-semibold text-slate-800">
              {activeHover.period}
              {activeHover.isActive ? ' (Active)' : ''}
            </span>
            <span className="text-emerald-700 font-medium">
              Rev: {formatCurrency(activeHover.revenue)}
            </span>
            <span className="text-amber-700 font-medium">
              Exp: {formatCurrency(activeHover.expenses)}
            </span>
            <span
              className={`font-semibold ${
                activeHover.netProfit >= 0 ? 'text-blue-700' : 'text-red-600'
              }`}
            >
              Net: {formatSignedCurrency(activeHover.netProfit)}
            </span>
          </div>
        )}
      </div>

      {orderedWeeks.length === 0 ? (
        <div className="h-52 flex items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/50 text-xs text-slate-500">
          No saved weeks available. Click &ldquo;Save Current Week&rdquo; to start tracking history.
        </div>
      ) : (
        <div className="flex gap-2 items-stretch">
          {/* Y-Axis Labels */}
          <div className="hidden sm:flex flex-col-reverse justify-between py-2.5 text-[11px] font-mono tabular-nums text-slate-400 text-right pr-1 select-none w-16 shrink-0 h-[220px]">
            {ticks.map((tick, idx) => (
              <span key={idx} className="leading-none">
                {formatCompactCurrency(tick)}
              </span>
            ))}
          </div>

          {/* Chart Canvas */}
          <div className="flex-1 min-w-0">
            <div className="relative">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-[220px] overflow-visible"
                role="img"
                aria-label="Multi-series trend chart of weekly revenue, expenses, and net profit"
              >
                {/* Horizontal gridlines */}
                {ticks.map((tick, idx) => {
                  const y = getY(tick);
                  const isZero = tick === 0;
                  return (
                    <line
                      key={idx}
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke={isZero ? '#CBD5E1' : '#F1F5F9'}
                      strokeWidth={isZero ? 1.5 : 1}
                    />
                  );
                })}

                {chartType === 'line' ? (
                  <>
                    {/* Vertical hover guide */}
                    {hoveredIdx !== null && orderedWeeks[hoveredIdx] && (
                      <line
                        x1={getX(hoveredIdx)}
                        x2={getX(hoveredIdx)}
                        y1={padT}
                        y2={svgH - padB}
                        stroke="#CBD5E1"
                        strokeDasharray="4 4"
                        strokeWidth={1.2}
                      />
                    )}

                    {/* Multi-series polylines */}
                    {orderedWeeks.length > 1 && (
                      <>
                        <polyline
                          fill="none"
                          stroke="#059669"
                          strokeWidth={2.75}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={buildPolylinePoints((w) => w.revenue)}
                        />
                        <polyline
                          fill="none"
                          stroke="#D97706"
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={buildPolylinePoints((w) => w.expenses)}
                        />
                        <polyline
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth={2.75}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          points={buildPolylinePoints((w) => w.netProfit)}
                        />
                      </>
                    )}

                    {/* Data Points & Hit Areas */}
                    {orderedWeeks.map((week, idx) => {
                      const cx = getX(idx);
                      const isHovered = hoveredIdx === idx;
                      const hitWidth =
                        orderedWeeks.length <= 1
                          ? plotW
                          : plotW / Math.max(orderedWeeks.length, 2);

                      return (
                        <g
                          key={week.id}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                          onClick={() => onSelectWeek(week.id)}
                        >
                          <rect
                            x={cx - hitWidth / 2}
                            y={padT}
                            width={hitWidth}
                            height={plotH}
                            fill="transparent"
                          />

                          {/* Revenue dot */}
                          <circle
                            cx={cx}
                            cy={getY(week.revenue)}
                            r={isHovered ? 6.5 : week.isActive ? 5 : 4}
                            fill="#059669"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />

                          {/* Expense dot */}
                          <circle
                            cx={cx}
                            cy={getY(week.expenses)}
                            r={isHovered ? 6.5 : week.isActive ? 5 : 4}
                            fill="#D97706"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />

                          {/* Net Profit dot */}
                          <circle
                            cx={cx}
                            cy={getY(week.netProfit)}
                            r={isHovered ? 6.5 : week.isActive ? 5 : 4}
                            fill={week.netProfit >= 0 ? '#2563EB' : '#DC2626'}
                            stroke="#FFFFFF"
                            strokeWidth={2}
                          />
                        </g>
                      );
                    })}
                  </>
                ) : (
                  /* Grouped Bars Mode */
                  orderedWeeks.map((week, idx) => {
                    const cx = getX(idx);
                    const isHovered = hoveredIdx === idx;
                    const barW = Math.min(22, Math.max(10, plotW / (orderedWeeks.length * 6)));
                    const gap = 4;
                    const totalGroupW = barW * 3 + gap * 2;
                    const startX = cx - totalGroupW / 2;

                    const revY = getY(Math.max(0, week.revenue));
                    const revH = Math.max(2, zeroY - revY);
                    const expY = getY(Math.max(0, week.expenses));
                    const expH = Math.max(2, zeroY - expY);
                    const netVal = week.netProfit;
                    const netY = netVal >= 0 ? getY(netVal) : zeroY;
                    const netH = Math.max(2, Math.abs(getY(netVal) - zeroY));

                    return (
                      <g
                        key={week.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => onSelectWeek(week.id)}
                      >
                        {isHovered && (
                          <rect
                            x={startX - 8}
                            y={padT}
                            width={totalGroupW + 16}
                            height={plotH}
                            rx={6}
                            fill="#F8FAFC"
                          />
                        )}
                        <rect
                          x={startX}
                          y={revY}
                          width={barW}
                          height={revH}
                          rx={3}
                          fill="#059669"
                          opacity={hoveredIdx !== null && !isHovered ? 0.5 : 1}
                        />
                        <rect
                          x={startX + barW + gap}
                          y={expY}
                          width={barW}
                          height={expH}
                          rx={3}
                          fill="#D97706"
                          opacity={hoveredIdx !== null && !isHovered ? 0.5 : 1}
                        />
                        <rect
                          x={startX + (barW + gap) * 2}
                          y={netY}
                          width={barW}
                          height={netH}
                          rx={3}
                          fill={netVal >= 0 ? '#2563EB' : '#DC2626'}
                          opacity={hoveredIdx !== null && !isHovered ? 0.5 : 1}
                        />
                      </g>
                    );
                  })
                )}
              </svg>
            </div>

            {/* X-Axis Period Labels */}
            <div className="grid gap-2 pt-2 border-t border-slate-100" style={{ gridTemplateColumns: `repeat(${orderedWeeks.length}, minmax(0, 1fr))` }}>
              {orderedWeeks.map((week, idx) => (
                <button
                  key={week.id}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => onSelectWeek(week.id)}
                  className={`px-2 py-1 rounded-md text-center transition-colors ${
                    week.isActive
                      ? 'bg-emerald-50 text-emerald-800 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="text-xs truncate tabular-nums">{week.period}</div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                    Net {formatSignedCurrency(week.netProfit)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
