import { CalendarRange } from 'lucide-react';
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

  return (
    <section
      aria-label="Rekap KPI tahunan (YTD)"
      className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-blue-700" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">Rekap Tahunan (YTD)</h2>
        </div>
        <span className="text-[11px] text-slate-500">{scopeLabel}</span>
      </div>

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
                Tahun {item.year}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${scoreTone(item.annualAvg)}`}
              >
                {item.annualAvg.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500">
                {item.assessedQuarters > 0
                  ? `${item.assessedQuarters}/4 triwulan dinilai`
                  : 'Belum ada data'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Rincian per-triwulan untuk tahun terpilih */}
      {current && (
        <div>
          <div className="text-[11px] font-semibold text-slate-600 mb-2">
            Rincian Triwulan {selectedYear}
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
                      ? `${point.assessedCount} dinilai`
                      : 'Belum dinilai'}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2">
            <span className="text-xs font-medium text-slate-200">
              Rata-rata Tahunan {selectedYear} (YTD)
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-white">
              {current.annualAvg.toFixed(2)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
