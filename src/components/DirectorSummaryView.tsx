import type { DivisionSummary, Quarter } from '../types/kpi';
import { getRatingCategory } from '../utils/kpiEngine';
import { RatingLabel } from './RatingLabel';

interface DirectorSummaryViewProps {
  divisionSummaries: DivisionSummary[];
  selectedDivisionId: string | 'all';
  selectedQuarter: Quarter;
  year: number;
}

export function DirectorSummaryView({
  divisionSummaries,
  selectedDivisionId,
  selectedQuarter,
  year,
}: DirectorSummaryViewProps) {
  const rows =
    selectedDivisionId === 'all'
      ? divisionSummaries
      : divisionSummaries.filter((d) => d.divisionId === selectedDivisionId);

  return (
    <section
      aria-label="Executive performance summary by division"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Cross-Division Performance Summary ({selectedQuarter} {year})
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Director-only view — division-level achievement summary without individual detail
          </p>
        </div>
        <span className="text-sm font-mono tabular-nums text-slate-500">
          {rows.length} divisions shown
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-600">
              <th className="py-3 px-4">Division</th>
              <th className="py-3 px-4 text-right">Employees</th>
              <th className="py-3 px-4 text-right">Average Score</th>
              <th className="py-3 px-4">Division Category</th>
              <th className="py-3 px-4 text-center">Good</th>
              <th className="py-3 px-4 text-center">Fair</th>
              <th className="py-3 px-4 text-center">Needs Impr.</th>
              <th className="py-3 px-4 text-center">Poor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {rows.map((div) => {
              const cat = getRatingCategory(div.averageScore);
              return (
                <tr key={div.divisionId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{div.divisionName}</div>
                    <div className="text-sm font-mono text-slate-500">{div.divisionCode}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sm text-slate-700">
                    {div.employeeCount} staff
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                    {div.averageScore.toFixed(2)}
                  </td>
                  <td className="py-3 px-4">
                    <RatingLabel category={cat} />
                  </td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums text-sm font-semibold text-emerald-700">
                    {div.baikCount}
                  </td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums text-sm font-semibold text-blue-700">
                    {div.cukupCount}
                  </td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums text-sm font-semibold text-amber-700">
                    {div.kurangCount}
                  </td>
                  <td className="py-3 px-4 text-center font-mono tabular-nums text-sm font-semibold text-rose-700">
                    {div.poorCount}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
