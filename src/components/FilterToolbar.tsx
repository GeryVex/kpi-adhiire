import { CheckCircle2, Cloud, LogOut, Search, UserPlus } from 'lucide-react';
import type { DivisionTemplate, Quarter } from '../types/kpi';
import { QUARTERS } from '../utils/kpiEngine';

interface FilterToolbarProps {
  divisions: DivisionTemplate[];
  selectedDivisionId: string | 'all';
  onSelectDivision: (divisionId: string | 'all') => void;
  selectedQuarter: Quarter;
  onSelectQuarter: (quarter: Quarter) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenAddEmployee: () => void;
  allowAddEmployee?: boolean;
  allowSearch?: boolean;
  allowCloudSync?: boolean;
  allDivisionsLabel?: string;
  userEmail: string | null;
  isSyncing: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function FilterToolbar({
  divisions,
  selectedDivisionId,
  onSelectDivision,
  selectedQuarter,
  onSelectQuarter,
  searchQuery,
  onSearchChange,
  onOpenAddEmployee,
  allowAddEmployee = true,
  allowSearch = true,
  allowCloudSync = true,
  allDivisionsLabel = 'Semua Divisi',
  userEmail,
  isSyncing,
  onSignIn,
  onSignOut,
}: FilterToolbarProps) {
  const hasMultipleDivisions = divisions.length > 1;
  const showSecondRow = allowSearch || allowAddEmployee || allowCloudSync;

  return (
    <section
      aria-label="Filter dan kontrol workspace"
      className="no-print bg-white border-b border-slate-200"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {hasMultipleDivisions ? (
            <>
              {/* Mobile Division Select */}
              <div className="md:hidden w-full">
                <label htmlFor="mobile-division-filter" className="sr-only">
                  Filter Divisi
                </label>
                <select
                  id="mobile-division-filter"
                  value={selectedDivisionId}
                  onChange={(e) => onSelectDivision(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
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
                aria-label="Filter Divisi"
                className="hidden md:flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => onSelectDivision('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
            <div className="text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
              Divisi Binaan: {divisions[0]?.name ?? '—'}
            </div>
          )}

          {/* Quarter Segmented Switcher */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Pilih Triwulan"
              className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {QUARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSelectQuarter(q)}
                  className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedQuarter === q
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {q} 2026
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
                  Cari nama atau jabatan karyawan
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
                  placeholder="Cari karyawan atau jabatan..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-blue-600"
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
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tambah Karyawan</span>
                </button>
              )}

              {allowCloudSync &&
                (userEmail ? (
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isSyncing ? 'Menyinkronkan...' : 'Cloud Real-Time Aktif'}</span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="truncate max-w-[160px]" title={userEmail}>
                      {userEmail}
                    </span>
                    <button
                      type="button"
                      onClick={onSignOut}
                      aria-label="Keluar dari akun Google"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Keluar Cloud</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Masuk Google (Sync Real-Time)</span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
