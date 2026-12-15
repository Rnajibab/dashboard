import React, { useState } from 'react';
import { RevenueItem, formatCurrency } from '../types/operations';

interface RevenueMixChartProps {
  revenues: RevenueItem[];
  totalRevenue: number;
}

const SLICE_COLORS = [
  '#059669', // emerald-600
  '#0284c7', // sky-600
  '#475569', // slate-600
  '#0d9488', // teal-600
  '#2563eb', // blue-600
  '#64748b', // slate-500
];

export const RevenueMixChart: React.FC<RevenueMixChartProps> = ({ revenues, totalRevenue }) => {
  const [viewMode, setViewMode] = useState<'bars' | 'doughnut'>('doughnut');
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const items = revenues.map((item, idx) => {
    const amount = Math.max(0, Number(item.amount) || 0);
    const share = totalRevenue > 0 ? (amount / totalRevenue) * 100 : 0;
    return {
      ...item,
      amount,
      share,
      color: SLICE_COLORS[idx % SLICE_COLORS.length],
    };
  });

  const activeItem = items.find((i) => i.id === hoveredId) ?? null;

  // Doughnut geometry
  const size = 188;
  const strokeWidth = 26;
  const center = size / 2;
  const radius = center - strokeWidth / 2 - 4;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const segments = items.map((item) => {
    const fraction = totalRevenue > 0 ? item.amount / totalRevenue : 0;
    const dashLength = fraction * circumference;
    const dashOffset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;
    return {
      ...item,
      dashLength,
      dashOffset,
    };
  });

  return (
    <section
      aria-label="Revenue mix breakdown"
      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Revenue Mix</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Share by active service &amp; retail stream
          </p>
        </div>

        <div
          role="group"
          aria-label="Revenue chart view"
          className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => setViewMode('doughnut')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'doughnut'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Doughnut
          </button>
          <button
            type="button"
            onClick={() => setViewMode('bars')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              viewMode === 'bars'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Horizontal Bars
          </button>
        </div>
      </div>

      {items.length === 0 || totalRevenue === 0 ? (
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center px-4 py-8 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
          <p className="text-sm font-medium text-slate-700">No revenue amounts recorded</p>
          <p className="text-xs text-slate-500 mt-1">
            Add a revenue stream or enter positive figures in the editor below.
          </p>
        </div>
      ) : viewMode === 'doughnut' ? (
        <div className="flex-1 flex flex-col sm:flex-row items-center gap-6 my-auto">
          <div className="relative shrink-0 flex items-center justify-center">
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="-rotate-90"
              role="img"
              aria-label="Revenue mix doughnut chart"
            >
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth={strokeWidth}
              />
              {segments.map((seg) => {
                const isHovered = hoveredId === seg.id;
                const dimmed = hoveredId !== null && !isHovered;
                return (
                  <circle
                    key={seg.id}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${Math.max(0, seg.dashLength - 1.5)} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={dimmed ? 0.35 : 1}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-[11px] font-medium text-slate-500 truncate max-w-[110px]">
                {activeItem ? activeItem.name || 'Unnamed' : 'Total Revenue'}
              </span>
              <span className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                {formatCurrency(activeItem ? activeItem.amount : totalRevenue)}
              </span>
              <span className="text-[11px] font-medium text-emerald-700 font-mono tabular-nums">
                {activeItem ? `${activeItem.share.toFixed(1)}%` : '100.0%'}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full divide-y divide-slate-100">
            {items.map((item) => {
              const isHovered = hoveredId === item.id;
              return (
                <div
                  key={item.id}
                  onMouseEnter={() => setHoveredId(item.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  className={`py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-default ${
                    isHovered ? 'bg-slate-50' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-medium text-slate-800 truncate">
                      {item.name || 'Unnamed Stream'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    <span className="text-sm font-semibold text-slate-900">
                      {formatCurrency(item.amount)}
                    </span>
                    <span className="text-xs font-medium text-slate-500 w-12 text-right">
                      {item.share.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-center space-y-4 py-1">
          {items.map((item) => {
            const isHovered = hoveredId === item.id;
            return (
              <div
                key={item.id}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId(null)}
                className="space-y-1.5"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium text-slate-800 truncate">
                    {item.name || 'Unnamed Stream'}
                  </span>
                  <div className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums">
                    <span className="text-sm font-semibold text-slate-900">
                      {formatCurrency(item.amount)}
                    </span>
                    <span className="text-xs text-slate-500 w-12 text-right">
                      {item.share.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div className="h-3 w-full bg-slate-100 rounded-md overflow-hidden">
                  <div
                    className="h-full rounded-md transition-all duration-200"
                    style={{
                      width: `${Math.max(item.share, item.amount > 0 ? 2 : 0)}%`,
                      backgroundColor: item.color,
                      opacity: hoveredId !== null && !isHovered ? 0.45 : 1,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
