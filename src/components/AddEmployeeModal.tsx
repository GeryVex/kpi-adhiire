import { useState } from 'react';
import type { DivisionTemplate } from '../types/kpi';

interface AddEmployeeModalProps {
  divisions: DivisionTemplate[];
  onClose: () => void;
  onCreateEmployee: (payload: {
    name: string;
    roleTitle: string;
    divisionId: string;
  }) => void;
}

export function AddEmployeeModal({
  divisions,
  onClose,
  onCreateEmployee,
}: AddEmployeeModalProps) {
  const [name, setName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [divisionId, setDivisionId] = useState(divisions[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanRole = roleTitle.trim();
    if (cleanName.length < 2) {
      setError('Nama karyawan minimal 2 karakter.');
      return;
    }
    if (cleanRole.length < 2) {
      setError('Jabatan karyawan minimal 2 karakter.');
      return;
    }
    if (!divisionId) {
      setError('Pilih divisi terlebih dahulu.');
      return;
    }

    onCreateEmployee({
      name: cleanName,
      roleTitle: cleanRole,
      divisionId,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-emp-title"
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
        <div>
          <h2 id="add-emp-title" className="text-base font-semibold text-slate-900">
            Tambah Karyawan Baru
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Bobot indikator KPI Q1–Q4 akan otomatis dibuat sesuai template divisi yang dipilih.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="emp-name-input" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Lengkap
            </label>
            <input
              id="emp-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Andi Wijaya"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label htmlFor="emp-role-input" className="block text-xs font-medium text-slate-700 mb-1">
              Jabatan
            </label>
            <input
              id="emp-role-input"
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="Contoh: Junior Reinsurance Broker"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label htmlFor="emp-div-select" className="block text-xs font-medium text-slate-700 mb-1">
              Divisi
            </label>
            <select
              id="emp-div-select"
              value={divisionId}
              onChange={(e) => setDivisionId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            >
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.indicators.length} indikator · 100%)
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 font-medium">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
            >
              Tambahkan Karyawan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
