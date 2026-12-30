import { useState } from 'react';
import type { DivisionSummary, Quarter, QuarterTrendPoint } from '../types/kpi';

interface ChartsSectionProps {
  divisionSummaries: DivisionSummary[];
  quarterTrend: QuarterTrendPoint[];
  selectedDivisionId: string | 'all';
  selectedQuarter: Quarter;
  year: number;
  onSelectDivision: (divisionId: string | 'all') => void;
  onSelectQuarter: (quarter: Quarter) => void;
}

export function ChartsSection({
  divisionSummaries,
  quarterTrend,
  selectedDivisionId,
  selectedQuarter,
  year,
  onSelectDivision,
  onSelectQuarter,
}: ChartsSectionProps) {
  const [hoveredDivId, setHoveredDivId] = useState<string | null>(null);
  const [hoveredQuarter, setHoveredQuarter] = useState<Quarter | null>(null);
  const [focusedQuarter, setFocusedQuarter] = useState<Quarter | null>(null);

  const activeDivSummaries =
    selectedDivisionId === 'all'
      ? divisionSummaries
      : divisionSummaries.filter((d) => d.divisionId === selectedDivisionId);

  const totalBaik = activeDivSummaries.reduce((s, d) => s + d.baikCount, 0);
  const totalCukup = activeDivSummaries.reduce((s, d) => s + d.cukupCount, 0);
  const totalKurang = activeDivSummaries.reduce((s, d) => s + d.kurangCount, 0);
  const totalPoor = activeDivSummaries.reduce((s, d) => s + d.poorCount, 0);
  const totalRated = totalBaik + totalCukup + totalKurang + totalPoor;

  const hoveredDiv = divisionSummaries.find((d) => d.divisionId === hoveredDivId) ?? null;
  const hoveredTrend = quarterTrend.find((t) => t.quarter === hoveredQuarter) ?? null;

  // Donut geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { label: 'Good (81–90)', count: totalBaik, color: '#16a34a' },
    { label: 'Fair (71–80)', count: totalCukup, color: '#1d4ed8' },
    { label: 'Needs Improvement (61–70)', count: totalKurang, color: '#d97706' },
    { label: 'Poor (≤60)', count: totalPoor, color: '#dc2626' },
  ];

  let offsetAcc = 0;
  const donutArcs = segments.map((seg) => {
    const frac = totalRated > 0 ? seg.count / totalRated : 0;
    const dashLen = frac * circumference;
    const dashOffset = -offsetAcc;
    offsetAcc += dashLen;
    return { ...seg, dashLen, dashOffset, pct: totalRated > 0 ? Math.round(frac * 100) : 0 };
  });

  // Trend SVG geometry (width 360, height 180)
  const chartW = 360;
  const chartH = 170;
  const padL = 34;
  const padR = 18;
  const padT = 18;
  const padB = 28;
  const minScore = 50;
  const maxScore = 95;

  const trendCoords = quarterTrend.map((pt, i) => {
    const x =
      padL + (i / Math.max(1, quarterTrend.length - 1)) * (chartW - padL - padR);
    const clamped = Math.max(minScore, Math.min(maxScore, pt.averageScore || minScore));
    const y =
      padT + ((maxScore - clamped) / (maxScore - minScore)) * (chartH - padT - padB);
    return { ...pt, x, y };
  });

  const linePath = trendCoords
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    trendCoords.length > 0
      ? `${linePath} L ${trendCoords[trendCoords.length - 1].x.toFixed(1)} ${(
          chartH - padB
        ).toFixed(1)} L ${trendCoords[0].x.toFixed(1)} ${(chartH - padB).toFixed(1)} Z`
      : '';

  return (
    <section
      aria-label="KPI performance visualization"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5"
    >
      {/* 1. Division Average Bar Chart */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Average KPI Score by Division
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Click a division bar to filter the table · Good target ≥ 81.0
            </p>
          </div>
          {hoveredDiv ? (
            <div className="text-right text-sm tabular-nums">
              <div className="font-semibold text-slate-900">{hoveredDiv.divisionCode}</div>
              <div className="text-blue-700 font-mono font-semibold">
                {hoveredDiv.averageScore.toFixed(2)} ({hoveredDiv.employeeCount} staff)
              </div>
            </div>
          ) : (
            <div className="text-right text-sm text-slate-500 font-mono">
              {selectedQuarter} {year}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {divisionSummaries.map((div) => {
            const isSelected =
              selectedDivisionId === 'all' || selectedDivisionId === div.divisionId;
            const widthPct = Math.min(100, Math.max(4, (div.averageScore / 90) * 100));
            const barColor =
              div.averageScore >= 81
                ? 'bg-emerald-600'
                : div.averageScore >= 71
                  ? 'bg-blue-600'
                  : div.averageScore >= 61
                    ? 'bg-amber-500'
                    : 'bg-red-600';

            return (
              <button
                key={div.divisionId}
                type="button"
                onClick={() =>
                  onSelectDivision(
                    selectedDivisionId === div.divisionId ? 'all' : div.divisionId
                  )
                }
                onMouseEnter={() => setHoveredDivId(div.divisionId)}
                onMouseLeave={() => setHoveredDivId(null)}
                className={`w-full text-left group transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-45 hover:opacity-80'
                }`}
              >
                <div className="flex items-center justify-between text-sm mb-1 gap-2">
                  <span className="font-medium text-slate-800 truncate group-hover:text-blue-700">
                    {div.divisionName}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                    {div.averageScore.toFixed(2)}
                  </span>
                </div>
                <div className="relative h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                  {/* Benchmark 81 marker (81/90 = 90%) */}
                  <div
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-px bg-slate-400 z-10"
                    style={{ left: '90%' }}
                  />
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Quarterly Performance Trend Chart */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Quarterly Score Trend (Q1–Q4)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Dashed green line: Good standard (81)
            </p>
          </div>
          {hoveredTrend && (
            <div className="text-right text-sm font-mono tabular-nums shrink-0">
              <span className="font-semibold text-blue-700">
                {hoveredTrend.quarter}: {hoveredTrend.averageScore.toFixed(2)}
              </span>
            </div>
          )}
        </div>

        <div className="w-full">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-44 overflow-visible"
            role="img"
            aria-label="Trend chart of average KPI score per quarter Q1 to Q4"
          >
            {/* Gridlines */}
            {[60, 70, 81, 90].map((val) => {
              const gy =
                padT + ((maxScore - val) / (maxScore - minScore)) * (chartH - padT - padB);
              const isBenchmark = val === 81;
              return (
                <g key={val}>
                  <line
                    x1={padL}
                    y1={gy}
                    x2={chartW - padR}
                    y2={gy}
                    stroke={isBenchmark ? '#16a34a' : '#e2e8f0'}
                    strokeDasharray={isBenchmark ? '4 3' : undefined}
                    strokeWidth={1}
                  />
                  <text
                    x={padL - 6}
                    y={gy + 3}
                    textAnchor="end"
                    className={
                      isBenchmark
                        ? 'fill-emerald-700 text-[11px] font-mono font-semibold'
                        : 'fill-slate-400 text-[11px] font-mono'
                    }
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Area fill */}
            {areaPath && <path d={areaPath} fill="#1d4ed8" fillOpacity={0.08} />}

            {/* Trend Line */}
            {linePath && (
              <path
                d={linePath}
                fill="none"
                stroke="#1d4ed8"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Interactive Quarter Nodes — dapat difokus & dioperasikan via keyboard */}
            {trendCoords.map((pt) => {
              const isCurrent = pt.quarter === selectedQuarter;
              const isFocusTarget = pt.quarter === focusedQuarter;
              return (
                <g
                  key={pt.quarter}
                  role="button"
                  tabIndex={0}
                  aria-label={`Select quarter ${pt.quarter}, average score ${pt.averageScore.toFixed(1)}`}
                  aria-pressed={isCurrent}
                  className="cursor-pointer focus:outline-none"
                  onClick={() => onSelectQuarter(pt.quarter)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectQuarter(pt.quarter);
                    }
                  }}
                  onMouseEnter={() => setHoveredQuarter(pt.quarter)}
                  onMouseLeave={() => setHoveredQuarter(null)}
                  onFocus={() => {
                    setHoveredQuarter(pt.quarter);
                    setFocusedQuarter(pt.quarter);
                  }}
                  onBlur={() => {
                    setHoveredQuarter(null);
                    setFocusedQuarter(null);
                  }}
                >
                  {isFocusTarget && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={10}
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth={2}
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isCurrent ? 6 : 4.5}
                    fill={isCurrent ? '#1d4ed8' : '#ffffff'}
                    stroke="#1d4ed8"
                    strokeWidth={2.5}
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 11}
                    textAnchor="middle"
                    className="fill-slate-800 text-[11px] font-mono font-semibold"
                  >
                    {pt.averageScore.toFixed(1)}
                  </text>
                  <text
                    x={pt.x}
                    y={chartH - 6}
                    textAnchor="middle"
                    className={`text-[11px] font-mono ${
                      isCurrent ? 'fill-blue-700 font-bold' : 'fill-slate-500'
                    }`}
                  >
                    {pt.quarter}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* 3. Rating Scale Distribution Donut */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Rating Category Distribution
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Based on the Excel rating scale ({selectedQuarter})
          </p>
        </div>

        <div className="flex items-center gap-4 my-3">
          <svg
            viewBox="0 0 132 132"
            className="w-24 h-24 shrink-0"
            role="img"
            aria-label="Donut chart of KPI rating category distribution"
          >
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="16"
            />
            {donutArcs.map(
              (arc) =>
                arc.dashLen > 0 && (
                  <circle
                    key={arc.label}
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke={arc.color}
                    strokeWidth="16"
                    strokeDasharray={`${arc.dashLen} ${circumference}`}
                    strokeDashoffset={arc.dashOffset}
                    transform="rotate(-90 66 66)"
                  />
                )
            )}
            <text
              x="66"
              y="63"
              textAnchor="middle"
              className="fill-slate-900 text-lg font-mono font-bold"
            >
              {totalRated}
            </text>
            <text
              x="66"
              y="78"
              textAnchor="middle"
              className="fill-slate-500 text-[11px]"
            >
              Employees
            </text>
          </svg>

          <div className="flex-1 min-w-0 space-y-2 text-sm">
            {donutArcs.map((seg) => (
              <div key={seg.label} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-slate-700 truncate">{seg.label}</span>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                  {seg.count} ({seg.pct}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
