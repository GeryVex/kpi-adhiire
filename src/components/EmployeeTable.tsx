import { ArrowUpDown, ClipboardCheck, FileDown, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import type {
  EmployeeRecord,
  Quarter,
  QuarterlyAssessment,
} from '../types/kpi';
import { RatingLabel } from './RatingLabel';

export interface EmployeePerformanceRow {
  employee: EmployeeRecord;
  assessment: QuarterlyAssessment | undefined;
  workLogCount: number;
}

interface EmployeeTableProps {
  rows: EmployeePerformanceRow[];
  selectedQuarter: Quarter;
  year: number;
  onInspectEmployee: (employeeId: string) => void;
  onExportEmployeePdf: (employeeId: string) => void;
  onResetFilters: () => void;
  showPlacementExcelButton?: boolean;
  onDownloadPlacementTeamExcel?: () => void;
}

type SortField = 'name' | 'division' | 'score' | 'logs';

export function EmployeeTable({
  rows,
  selectedQuarter,
  year,
  onInspectEmployee,
  onExportEmployeePdf,
  onResetFilters,
  showPlacementExcelButton = false,
  onDownloadPlacementTeamExcel,
}: EmployeeTableProps) {
  const [sortField, setSortField] = useState<SortField>('score');
  const [sortAsc, setSortAsc] = useState(false);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'name' || field === 'division');
    }
  };

  const sortedRows = [...rows].sort((a, b) => {
    const dir = sortAsc ? 1 : -1;
    if (sortField === 'name') return a.employee.name.localeCompare(b.employee.name) * dir;
    if (sortField === 'division')
      return a.employee.divisionName.localeCompare(b.employee.divisionName) * dir;
    if (sortField === 'logs') return (a.workLogCount - b.workLogCount) * dir;
    const scoreA = a.assessment?.totalScore ?? 0;
    const scoreB = b.assessment?.totalScore ?? 0;
    return (scoreA - scoreB) * dir;
  });

  if (rows.length === 0) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Tidak ada karyawan yang sesuai filter
        </h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Coba ubah filter divisi atau kata kunci pencarian untuk melihat data penilaian KPI.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
        >
          Tampilkan Semua Karyawan
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Tabel performa karyawan real-time"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Performa Karyawan Real-Time ({selectedQuarter} {year})
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Klik &ldquo;Tracking & Nilai&rdquo; untuk melihat rincian bobot otomatis dan bukti kerja triwulan
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {showPlacementExcelButton && onDownloadPlacementTeamExcel && (
            <button
              type="button"
              onClick={onDownloadPlacementTeamExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Excel Mingguan Placement (.xlsx)</span>
            </button>
          )}
          <span className="text-sm text-slate-500 font-mono tabular-nums">
            {rows.length} karyawan ditampilkan
          </span>
        </div>
      </div>

      {/* Tampilan tabel — sembunyi di layar kecil, diganti kartu */}
      <div className="hidden sm:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-sm font-semibold text-slate-600">
              <th className="py-3 px-4">
                <button
                  type="button"
                  onClick={() => toggleSort('name')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  <span>Karyawan & Jabatan</span>
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-3 px-4">
                <button
                  type="button"
                  onClick={() => toggleSort('division')}
                  className="inline-flex items-center gap-1 hover:text-slate-900"
                >
                  <span>Divisi</span>
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-3 px-4 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('logs')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                >
                  <span>Bukti Kerja</span>
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-3 px-4 text-right">
                <button
                  type="button"
                  onClick={() => toggleSort('score')}
                  className="inline-flex items-center gap-1 hover:text-slate-900 ml-auto"
                >
                  <span>Skor Total</span>
                  <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                </button>
              </th>
              <th className="py-3 px-4">Kategori Penilaian</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {sortedRows.map(({ employee, assessment, workLogCount }) => {
              const score = assessment?.totalScore ?? 0;
              const category = assessment?.ratingCategory ?? 'Tidak Memuaskan (Poor)';
              const statusLabel =
                assessment?.status === 'approved'
                  ? 'Disetujui Atasan'
                  : assessment?.status === 'submitted'
                    ? 'Menunggu Review'
                    : 'Draft Triwulan';

              return (
                <tr key={employee.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{employee.name}</div>
                    <div className="text-sm text-slate-500">{employee.roleTitle}</div>
                  </td>
                  <td className="py-3 px-4 text-sm font-medium text-slate-700 whitespace-nowrap">
                    {employee.divisionName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sm text-slate-700">
                    {workLogCount} item
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {score.toFixed(2)}
                  </td>
                  <td className="py-3 px-4">
                    <RatingLabel category={category} />
                  </td>
                  <td className="py-3 px-4 text-sm text-slate-600 whitespace-nowrap">
                    {statusLabel}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectEmployee(employee.id)}
                        aria-label={`Tracking dan nilai KPI ${employee.name}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tracking & Nilai</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportEmployeePdf(employee.id)}
                        aria-label={`Export PDF KPI ${employee.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>PDF</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tampilan kartu — hanya di layar kecil (pengganti tabel yang perlu scroll) */}
      <ul className="sm:hidden divide-y divide-slate-100">
        {sortedRows.map(({ employee, assessment, workLogCount }) => {
          const score = assessment?.totalScore ?? 0;
          const category = assessment?.ratingCategory ?? 'Tidak Memuaskan (Poor)';
          const statusLabel =
            assessment?.status === 'approved'
              ? 'Disetujui Atasan'
              : assessment?.status === 'submitted'
                ? 'Menunggu Review'
                : 'Draft Triwulan';

          return (
            <li key={employee.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">{employee.name}</div>
                  <div className="text-sm text-slate-500">{employee.roleTitle}</div>
                  <div className="text-sm font-medium text-slate-700 mt-0.5">
                    {employee.divisionName}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                    {score.toFixed(2)}
                  </div>
                  <div className="text-sm text-slate-500 font-mono tabular-nums">
                    {workLogCount} bukti
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <RatingLabel category={category} />
                <span className="text-sm text-slate-600">{statusLabel}</span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onInspectEmployee(employee.id)}
                  aria-label={`Tracking dan nilai KPI ${employee.name}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-11 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tracking & Nilai</span>
                </button>
                <button
                  type="button"
                  onClick={() => onExportEmployeePdf(employee.id)}
                  aria-label={`Export PDF KPI ${employee.name}`}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 min-h-11 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>PDF</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
