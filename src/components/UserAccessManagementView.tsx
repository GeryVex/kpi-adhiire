import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Shield,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useState } from 'react';
import { PanelSectionNav } from './PanelSectionNav';
import type {
  DivisionTemplate,
  EmployeeRecord,
  PortalRole,
  UserAccountPublic,
} from '../types/kpi';
import { getRoleDisplayLabel } from '../utils/kpiEngine';

// Email-style usernames already contain "@", so don't prepend the handle marker.
function formatHandle(username: string): string {
  return username.includes('@') ? username : `@${username}`;
}

interface UserAccessManagementViewProps {
  users: UserAccountPublic[];
  divisions: DivisionTemplate[];
  employees: EmployeeRecord[];
  hrPasswordManagedByEnv?: boolean;
  onResetDraftData?: () => Promise<void>;
  onCreateUser: (payload: {
    username: string;
    displayName: string;
    role: PortalRole;
    assignedDivisionIds: string[];
    assignedEmployeeId: string | null;
    password: string;
  }) => Promise<void>;
  onUpdateUser: (
    userId: string,
    payload: {
      username?: string;
      displayName?: string;
      role?: PortalRole;
      assignedDivisionIds?: string[];
      assignedEmployeeId?: string | null;
      isActive?: boolean;
      newPassword?: string;
    }
  ) => Promise<void>;
}

export function UserAccessManagementView({
  users,
  divisions,
  employees,
  hrPasswordManagedByEnv = false,
  onResetDraftData,
  onCreateUser,
  onUpdateUser,
}: UserAccessManagementViewProps) {
  const [roleFilter, setRoleFilter] = useState<PortalRole | 'all'>('all');

  // Danger zone: reset data draft
  const [showReset, setShowReset] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const handleResetDraft = async () => {
    if (!onResetDraftData) return;
    setIsResetting(true);
    setResetError(null);
    try {
      await onResetDraftData();
      setResetDone(true);
      setResetArmed(false);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Failed to reset data.');
    } finally {
      setIsResetting(false);
    }
  };

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<PortalRole>('manager');
  const [newDivisionIds, setNewDivisionIds] = useState<string[]>([
    divisions[0]?.id ?? '',
  ]);
  const [newEmployeeId, setNewEmployeeId] = useState<string>(
    employees[0]?.id ?? ''
  );
  const [newPassword, setNewPassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Per-row password setup / edit modal state
  const [editingUser, setEditingUser] = useState<UserAccountPublic | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editDivisionIds, setEditDivisionIds] = useState<string[]>([]);
  const [editEmployeeId, setEditEmployeeId] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const divMap = new Map(divisions.map((d) => [d.id, d.name]));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const filteredUsers = users.filter((u) =>
    roleFilter === 'all' ? true : u.role === roleFilter
  );

  const toggleNewDiv = (divId: string) => {
    setNewDivisionIds((prev) =>
      prev.includes(divId) ? prev.filter((id) => id !== divId) : [...prev, divId]
    );
  };

  const toggleEditDiv = (divId: string) => {
    setEditDivisionIds((prev) =>
      prev.includes(divId) ? prev.filter((id) => id !== divId) : [...prev, divId]
    );
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (newPassword.length < 6) {
      setCreateError('Password must be at least 6 characters.');
      return;
    }
    if (newRole === 'manager' && newDivisionIds.length === 0) {
      setCreateError('Select at least 1 managed division for a Division Manager.');
      return;
    }
    setIsCreating(true);
    try {
      await onCreateUser({
        username: newUsername,
        displayName: newDisplayName,
        role: newRole,
        assignedDivisionIds: newRole === 'manager' ? newDivisionIds : [],
        assignedEmployeeId:
          newRole === 'employee' || newRole === 'manager'
            ? newEmployeeId || null
            : null,
        password: newPassword,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setShowCreateForm(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditUser = (u: UserAccountPublic) => {
    setEditingUser(u);
    setEditUsername(u.username);
    setEditPassword('');
    setEditDivisionIds(u.assignedDivisionIds);
    setEditEmployeeId(u.assignedEmployeeId ?? '');
    setEditError(null);
  };

  const handleSaveEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const trimmedUsername = editUsername.trim();
    if (trimmedUsername.length < 2) {
      setEditError('The username must be at least 2 alphanumeric characters.');
      return;
    }
    if (editPassword.length > 0 && editPassword.length < 6) {
      setEditError('The new password must be at least 6 characters.');
      return;
    }
    if (!editingUser.hasPassword && editPassword.length < 6) {
      setEditError('Enter an activation password of at least 6 characters.');
      return;
    }
    if (editingUser.role === 'manager' && editDivisionIds.length === 0) {
      setEditError('A Division Manager must have at least 1 division.');
      return;
    }

    setIsSavingEdit(true);
    try {
      await onUpdateUser(editingUser.id, {
        username:
          trimmedUsername !== editingUser.username ? trimmedUsername : undefined,
        assignedDivisionIds:
          editingUser.role === 'manager' ? editDivisionIds : undefined,
        assignedEmployeeId:
          editingUser.role === 'manager' ? editEmployeeId || null : undefined,
        newPassword: editPassword || undefined,
      });
      setEditingUser(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update account.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-sm font-mono font-semibold text-blue-700">
            HR PANEL (MASTER) · ACCOUNT & ACCESS MANAGEMENT
          </div>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            Manage Director, Division Manager, & Employee Logins
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Set each user's activation password and access scope. Managers can only see their assigned divisions, Directors only see the summary, and Employees only see their own KPI.
          </p>
        </div>
      </div>

      {/* Master-detail: kelompok akun di kiri, isinya di kanan */}
      <div className="grid gap-5 lg:grid-cols-[auto_minmax(0,1fr)]">
        <PanelSectionNav
          ariaLabel="Account sections"
          activeId={showCreateForm ? 'create' : showReset ? 'reset' : roleFilter}
          onSelect={(id) => {
            setShowCreateForm(id === 'create');
            setShowReset(id === 'reset');
            setResetArmed(false);
            if (id !== 'create' && id !== 'reset') setRoleFilter(id as PortalRole | 'all');
          }}
          items={[
            ...(
              [
                { id: 'all', label: 'All Accounts' },
                { id: 'hr', label: 'HR (Master)' },
                { id: 'director', label: 'Director' },
                { id: 'manager', label: 'Division Manager' },
                { id: 'employee', label: 'Employee' },
              ] as const
            ).map((item) => ({
              ...item,
              badge: String(
                item.id === 'all'
                  ? users.length
                  : users.filter((u) => u.role === item.id).length
              ),
            })),
            { id: 'create', label: 'Create New Account', hint: 'Add a login' },
            ...(onResetDraftData
              ? [{ id: 'reset', label: 'Reset Data', hint: 'Danger zone' }]
              : []),
          ]}
        />
        <div className="min-w-0 space-y-5">
      {showCreateForm && (
        <section className="bg-white border border-blue-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Add New Login Account
          </h2>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label
                  htmlFor="new-user-name"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Display Name
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="e.g. Bagas Wicaksono"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-username"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Login Username
                </label>
                <input
                  id="new-user-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="e.g. bagas"
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-sm text-slate-500">
                  Letters, numbers, and . _ - @ + only, so an email address works too. Saved in lowercase.
                </p>
              </div>

              <div>
                <label
                  htmlFor="new-user-role"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Access Role
                </label>
                <select
                  id="new-user-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as PortalRole)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="manager">Division Manager</option>
                  <option value="employee">Employee</option>
                  <option value="director">Director (Summary)</option>
                  <option value="hr">HR (Master)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-user-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Initial Password (min. 6)
                </label>
                <input
                  id="new-user-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={6}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {newRole === 'manager' && (
              <div>
                <div className="text-sm font-medium text-slate-700 mb-2">
                  Divisions Managed by This Manager:
                </div>
                <div className="flex flex-wrap gap-2">
                  {divisions.map((div) => {
                    const checked = newDivisionIds.includes(div.id);
                    return (
                      <label
                        key={div.id}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleNewDiv(div.id)}
                          className="rounded border-slate-300 text-blue-700"
                        />
                        <span>{div.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {(newRole === 'employee' || newRole === 'manager') && (
              <div className="max-w-md">
                <label
                  htmlFor="new-user-emp"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  {newRole === 'manager'
                    ? 'Personal KPI Profile (Optional, if the Manager is also KPI-assessed)'
                    : 'Link to Employee Profile'}
                </label>
                <select
                  id="new-user-emp"
                  value={newEmployeeId}
                  onChange={(e) => setNewEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {newRole === 'manager' && (
                    <option value="">Not assessed as an employee</option>
                  )}
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} — {emp.divisionName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {createError && (
              <p role="alert" className="text-sm font-medium text-red-600">
                {createError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
              >
                {isCreating ? 'Saving...' : 'Save Account'}
              </button>
            </div>
          </form>
        </section>
      )}

      {!showCreateForm && !showReset && (
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Name & Username</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Access Scope</th>
                <th className="py-3 px-4">Login Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => {
                const scopeLabel =
                  u.role === 'hr'
                    ? 'Master — All Divisions & Panels'
                    : u.role === 'director'
                      ? 'Executive Summary of All Divisions'
                      : u.role === 'manager'
                        ? `${u.assignedDivisionIds
                            .map((id) => divMap.get(id) ?? id)
                            .join(', ')}${
                            u.assignedEmployeeId
                              ? ` · Personal KPI: ${
                                  empMap.get(u.assignedEmployeeId)?.name ?? u.assignedEmployeeId
                                }`
                              : ''
                          }`
                        : u.assignedEmployeeId
                          ? `Employee: ${
                              empMap.get(u.assignedEmployeeId)?.name ?? u.assignedEmployeeId
                            }`
                          : 'Not linked yet';

                const isEnvManagedMaster =
                  u.id === 'usr_hr_master' && hrPasswordManagedByEnv;

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{u.displayName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {formatHandle(u.username)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {getRoleDisplayLabel(u.role)}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{scopeLabel}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {!u.isActive ? (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                          <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Deactivated</span>
                        </span>
                      ) : isEnvManagedMaster ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Active (Env Secrets)</span>
                        </span>
                      ) : u.hasPassword ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>No Password Yet</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEnvManagedMaster ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                          <Shield className="w-3 h-3 text-blue-700" aria-hidden="true" />
                          <span>Managed via Secrets (HR_MASTER_PASSWORD)</span>
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            aria-label={`Set password and access for ${u.displayName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                          >
                            <KeyRound className="w-3 h-3" aria-hidden="true" />
                            <span>{u.hasPassword ? 'Edit Access / Password' : 'Activate Password'}</span>
                          </button>
                          {u.id !== 'usr_hr_master' && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateUser(u.id, { isActive: !u.isActive })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                            >
                              <UserCheck className="w-3 h-3" aria-hidden="true" />
                              <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Edit Password / Scope Modal */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-modal-title"
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div>
              <h3 id="edit-user-modal-title" className="text-base font-semibold text-slate-900">
                Edit Account: {editingUser.displayName}
              </h3>
              <p className="text-sm text-slate-500 mt-0.5 font-mono">
                {formatHandle(editingUser.username)} · {getRoleDisplayLabel(editingUser.role)}
              </p>
            </div>

            <form onSubmit={handleSaveEditSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-user-username"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Login Username
                </label>
                <input
                  id="edit-user-username"
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="At least 2 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <p className="mt-1 text-sm text-slate-500">
                  Letters, numbers, and . _ - @ + only, so an email address works too. Saved in lowercase. The user signs in with this.
                </p>
              </div>

              <div>
                <label
                  htmlFor="edit-user-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  {editingUser.hasPassword
                    ? 'New Password (leave blank to keep current)'
                    : 'Set Activation Password (min. 6 characters)'}
                </label>
                <input
                  id="edit-user-password"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {editingUser.role === 'manager' && (
                <>
                  <div>
                    <div className="text-sm font-medium text-slate-700 mb-2">
                      Divisions Managed by This Manager:
                    </div>
                    <div className="space-y-1.5">
                      {divisions.map((div) => {
                        const checked = editDivisionIds.includes(div.id);
                        return (
                          <label
                            key={div.id}
                            className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleEditDiv(div.id)}
                              className="rounded border-slate-300 text-blue-700"
                            />
                            <span>{div.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="edit-user-emp"
                      className="block text-sm font-medium text-slate-700 mb-1"
                    >
                      Personal KPI Profile (Optional)
                    </label>
                    <select
                      id="edit-user-emp"
                      value={editEmployeeId}
                      onChange={(e) => setEditEmployeeId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      <option value="">Not assessed as an employee</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} — {emp.divisionName}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {editError && (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showReset && onResetDraftData && (
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1">
              <h2 className="text-sm font-bold text-red-800">
                Danger Zone · Reset Data to Empty
              </h2>
              <p className="text-sm text-red-700/90 mt-1 max-w-2xl">
                Clears all draft data: assessments are reset to score 0
                (Draft status), and all work evidence, placement deals, and renewal
                data are deleted. The KPI framework (indicators &amp; weights), the
                employee list, and login accounts are kept. This action cannot be
                undone.
              </p>

              {resetDone ? (
                <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Draft data cleared successfully.
                </p>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {!resetArmed ? (
                    <button
                      type="button"
                      onClick={() => {
                        setResetArmed(true);
                        setResetError(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-100 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Reset Draft Data
                    </button>
                  ) : (
                    <>
                      <span className="text-sm font-semibold text-red-800">
                        Are you sure? This cannot be undone.
                      </span>
                      <button
                        type="button"
                        onClick={handleResetDraft}
                        disabled={isResetting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {isResetting ? 'Resetting...' : 'Yes, clear it now'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetArmed(false)}
                        disabled={isResetting}
                        className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              )}

              {resetError && (
                <p className="mt-2 text-sm text-red-700">{resetError}</p>
              )}
            </div>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
}
