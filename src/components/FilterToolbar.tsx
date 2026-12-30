import { CalendarPlus, Search, Trash2, UserPlus } from 'lucide-react';
import type { DivisionTemplate, Quarter } from '../types/kpi';
import { QUARTERS } from '../utils/kpiEngine';

interface FilterToolbarProps {
  divisions: DivisionTemplate[];
  selectedDivisionId: string | 'all';
  onSelectDivision: (divisionId: string | 'all') => void;
  selectedQuarter: Quarter;
  onSelectQuarter: (quarter: Quarter) => void;
  selectedYear: number;
  availableYears: number[];
  onSelectYear: (year: number) => void;
  allowOpenYear?: boolean;
  onOpenNextYear?: () => void;
  canDeleteSelectedYear?: boolean;
  onDeleteSelectedYear?: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAddEmployee: () => void;
  allowAddEmployee?: boolean;
  allowSearch?: boolean;
  showDivisionFilter?: boolean;
  allDivisionsLabel?: string;
}

export function FilterToolbar({
  divisions,
  selectedDivisionId,
  onSelectDivision,
  selectedQuarter,
  onSelectQuarter,
  selectedYear,
  availableYears,
  onSelectYear,
  allowOpenYear = false,
  onOpenNextYear,
  canDeleteSelectedYear = false,
  onDeleteSelectedYear,
  searchQuery,
  onSearchChange,
  onOpenAddEmployee,
  allowAddEmployee = true,
  allowSearch = true,
  showDivisionFilter = true,
  allDivisionsLabel = 'All Divisions',
}: FilterToolbarProps) {
  const nextYear = (availableYears.length ? Math.max(...availableYears) : selectedYear) + 1;
  const hasMultipleDivisions = divisions.length > 1;
  const showSecondRow = allowSearch || allowAddEmployee;

  return (
    <section
      aria-label="Workspace filters and controls"
      className="no-print bg-white border-b border-slate-200"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {showDivisionFilter && (hasMultipleDivisions ? (
            <>
              {/* Mobile Division Select */}
              <div className="md:hidden w-full">
                <label htmlFor="mobile-division-filter" className="sr-only">
                  Division Filter
                </label>
                <select
                  id="mobile-division-filter"
                  value={selectedDivisionId}
                  onChange={(e) => onSelectDivision(e.target.value)}
                  className="w-full px-3 py-2 min-h-11 text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">{allDivisionsLabel}</option>
                  {divisions.map((div) => (
                    <option key={div.id} value={div.id}>
                      {div.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Desktop Segmented Division Tabs */}
              <div
                role="group"
                aria-label="Division Filter"
                className="hidden md:flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => onSelectDivision('all')}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedDivisionId === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {allDivisionsLabel}
                </button>
                {divisions.map((div) => (
                  <button
                    key={div.id}
                    type="button"
                    onClick={() => onSelectDivision(div.id)}
                    className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selectedDivisionId === div.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {div.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="text-sm font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
              Assigned Division: {divisions[0]?.name ?? '—'}
            </div>
          ))}

          {/* Year + Quarter Switchers */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Year selector (fitur lihat KPI per-tahun) */}
            <div className="flex items-center gap-1.5">
              <label htmlFor="year-filter" className="sr-only">
                Select Year
              </label>
              <select
                id="year-filter"
                value={selectedYear}
                onChange={(e) => onSelectYear(Number(e.target.value))}
                className="px-2.5 py-1.5 text-sm font-mono font-semibold bg-slate-100 border border-transparent rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                aria-label="Assessment year"
              >
                {availableYears.map((year) => (
                  <option key={year} value={year}>
                    Year {year}
                  </option>
                ))}
              </select>
              {allowOpenYear && onOpenNextYear && (
                <button
                  type="button"
                  onClick={onOpenNextYear}
                  title={`Open assessment year ${nextYear}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open {nextYear}</span>
                </button>
              )}
              {canDeleteSelectedYear && onDeleteSelectedYear && (
                <button
                  type="button"
                  onClick={onDeleteSelectedYear}
                  title={`Delete assessment year ${selectedYear}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete {selectedYear}</span>
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Select Quarter"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {QUARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSelectQuarter(q)}
                  className={`px-3 py-1.5 min-h-[40px] sm:min-h-0 inline-flex items-center text-sm font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedQuarter === q
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {q} {selectedYear}
                </button>
              ))}
            </div>
          </div>
        </div>

        {showSecondRow && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {allowSearch ? (
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <label htmlFor="employee-search" className="sr-only">
                  Search employee name or job title
                </label>
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="employee-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search employee or job title..."
                  className="w-full pl-9 pr-3 py-2 min-h-11 sm:min-h-0 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
            ) : (
              <div />
            )}

            <div className="flex flex-wrap items-center gap-3">
              {allowAddEmployee && (
                <button
                  type="button"
                  onClick={onOpenAddEmployee}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Employee</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
