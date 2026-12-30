import { CalendarRange, ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { Quarter, QuarterTrendPoint } from '../types/kpi';

export interface YearBreakdownItem {
  year: number;
  quarters: QuarterTrendPoint[];
  annualAvg: number;
  assessedQuarters: number;
}

interface YearBreakdownPanelProps {
  breakdown: YearBreakdownItem[];
  selectedYear: number;
  selectedQuarter: Quarter;
  onSelectYear: (year: number) => void;
  scopeLabel: string;
}

function scoreTone(score: number): string {
  if (score >= 81) return 'text-emerald-700';
  if (score >= 71) return 'text-blue-700';
  if (score >= 61) return 'text-amber-700';
  if (score > 0) return 'text-rose-700';
  return 'text-slate-400';
}

/**
 * Panel "Rekap Tahunan (YTD)" — menampilkan rata-rata KPI tahunan untuk setiap
 * tahun yang tersedia (perbandingan antar-tahun) dan rincian per-triwulan untuk
 * tahun yang sedang dipilih. Rata-rata tahunan dihitung dari triwulan yang sudah
 * dinilai (assessedCount > 0) pada lingkup divisi yang aktif.
 */
export function YearBreakdownPanel({
  breakdown,
  selectedYear,
  selectedQuarter,
  onSelectYear,
  scopeLabel,
}: YearBreakdownPanelProps) {
  const current = breakdown.find((b) => b.year === selectedYear);
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="Annual KPI recap (YTD)"
      className="bg-white border border-slate-200 rounded-xl"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 transition-colors rounded-xl focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <div className="flex items-center gap-2 min-w-0">
          <CalendarRange className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Annual Recap (YTD)</h2>
          <span className="hidden sm:inline text-[11px] text-slate-500 truncate">
            · {scopeLabel}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-sm text-slate-500">
            {selectedYear} avg{' '}
            <span
              className={`font-mono tabular-nums font-semibold ${scoreTone(
                current?.annualAvg ?? 0
              )}`}
            >
              {(current?.annualAvg ?? 0).toFixed(2)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-sm font-medium text-blue-700">
            <span className="hidden sm:inline">{open ? 'Hide' : 'Show'}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform motion-reduce:transition-none ${
                open ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </div>
      </button>

      {open && (
      <div className="px-4 pb-4 pt-1 space-y-4 border-t border-slate-200">
      {/* Perbandingan rata-rata KPI antar-tahun */}
      <div className="flex flex-wrap gap-2">
        {breakdown.map((item) => {
          const active = item.year === selectedYear;
          return (
            <button
              key={item.year}
              type="button"
              onClick={() => onSelectYear(item.year)}
              aria-pressed={active}
              className={`text-left px-3 py-2 rounded-lg border transition-colors min-w-[120px] ${
                active
                  ? 'border-blue-300 bg-blue-50'
                  : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
              }`}
            >
              <div className="text-[11px] font-mono font-semibold text-slate-500">
                Year {item.year}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${scoreTone(item.annualAvg)}`}
              >
                {item.annualAvg.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500">
                {item.assessedQuarters > 0
                  ? `${item.assessedQuarters}/4 quarters assessed`
                  : 'No data yet'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Rincian per-triwulan untuk tahun terpilih */}
      {current && (
        <div>
          <div className="text-[11px] font-semibold text-slate-600 mb-2">
            Quarterly Breakdown {selectedYear}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {current.quarters.map((point) => {
              const isActiveQuarter = point.quarter === selectedQuarter;
              return (
                <div
                  key={point.quarter}
                  className={`rounded-lg border p-2.5 ${
                    isActiveQuarter
                      ? 'border-blue-300 bg-blue-50/60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="text-[11px] font-mono font-semibold text-slate-500">
                    {point.quarter}
                  </div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${scoreTone(
                      point.averageScore
                    )}`}
                  >
                    {point.averageScore.toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {point.assessedCount > 0
                      ? `${point.assessedCount} assessed`
                      : 'Not assessed'}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2">
            <span className="text-sm font-medium text-slate-200">
              Annual Average {selectedYear} (YTD)
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-white">
              {current.annualAvg.toFixed(2)}
            </span>
          </div>
        </div>
      )}
      </div>
      )}
    </section>
  );
}
