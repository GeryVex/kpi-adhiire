import { useState } from 'react';
import type { DivisionTemplate } from '../types/kpi';
import { Modal } from './Modal';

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
      setError('Employee name must be at least 2 characters.');
      return;
    }
    if (cleanRole.length < 2) {
      setError('Job title must be at least 2 characters.');
      return;
    }
    if (!divisionId) {
      setError('Please select a division first.');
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
    <Modal titleId="add-emp-title" onClose={onClose} panelClassName="max-w-md">
      <div className="p-6 space-y-4">
        <div>
          <h2 id="add-emp-title" className="text-base font-semibold text-slate-900">
            Add New Employee
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Q1–Q4 KPI indicator weights will be created automatically from the selected division template.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="emp-name-input" className="block text-sm font-medium text-slate-700 mb-1">
              Full Name
            </label>
            <input
              id="emp-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Andi Wijaya"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label htmlFor="emp-role-input" className="block text-sm font-medium text-slate-700 mb-1">
              Job Title
            </label>
            <input
              id="emp-role-input"
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="e.g. Junior Reinsurance Broker"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          <div>
            <label htmlFor="emp-div-select" className="block text-sm font-medium text-slate-700 mb-1">
              Division
            </label>
            <select
              id="emp-div-select"
              value={divisionId}
              onChange={(e) => setDivisionId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            >
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.indicators.length} indicators · 100%)
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-600 font-medium">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 min-h-11 sm:min-h-0 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 min-h-11 sm:min-h-0 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800"
            >
              Add Employee
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
