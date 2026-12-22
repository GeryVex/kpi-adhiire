import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useState } from 'react';
import type {
  DivisionTemplate,
  EmployeeRecord,
  PortalRole,
  UserAccountPublic,
} from '../types/kpi';
import { getRoleDisplayLabel } from '../utils/kpiEngine';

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
      setResetError(err instanceof Error ? err.message : 'Gagal mereset data.');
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
      setCreateError('Password minimal 6 karakter.');
      return;
    }
    if (newRole === 'manager' && newDivisionIds.length === 0) {
      setCreateError('Pilih minimal 1 divisi binaan untuk Atasan Divisi.');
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
      setCreateError(err instanceof Error ? err.message : 'Gagal membuat akun.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditUser = (u: UserAccountPublic) => {
    setEditingUser(u);
    setEditPassword('');
    setEditDivisionIds(u.assignedDivisionIds);
    setEditEmployeeId(u.assignedEmployeeId ?? '');
    setEditError(null);
  };

  const handleSaveEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    if (editPassword.length > 0 && editPassword.length < 6) {
      setEditError('Password baru minimal 6 karakter.');
      return;
    }
    if (!editingUser.hasPassword && editPassword.length < 6) {
      setEditError('Masukkan password aktivasi minimal 6 karakter.');
      return;
    }
    if (editingUser.role === 'manager' && editDivisionIds.length === 0) {
      setEditError('Atasan Divisi wajib memiliki minimal 1 divisi.');
      return;
    }

    setIsSavingEdit(true);
    try {
      await onUpdateUser(editingUser.id, {
        assignedDivisionIds:
          editingUser.role === 'manager' ? editDivisionIds : undefined,
        assignedEmployeeId:
          editingUser.role === 'manager' ? editEmployeeId || null : undefined,
        newPassword: editPassword || undefined,
      });
      setEditingUser(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal memperbarui akun.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-sm font-mono font-semibold text-blue-700">
            PANEL HR (MASTER) · MANAJEMEN AKUN & HAK AKSES
          </div>
          <h1 className="text-xl font-bold text-slate-900 mt-1">
            Kelola Login Direktur, Atasan Divisi, & Karyawan
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl">
            Atur password aktivasi dan ruang lingkup akses setiap pengguna. Atasan hanya dapat melihat divisi binaannya, Direktur hanya melihat ringkasan, dan Karyawan hanya melihat KPI dirinya sendiri.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{showCreateForm ? 'Tutup Form' : 'Buat Akun Baru'}</span>
        </button>
      </div>

      {showCreateForm && (
        <section className="bg-white border border-blue-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Tambah Akun Login Baru
          </h2>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label
                  htmlFor="new-user-name"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Nama Tampilan
                </label>
                <input
                  id="new-user-name"
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Contoh: Bagas Wicaksono"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-username"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Username Login
                </label>
                <input
                  id="new-user-username"
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Contoh: bagas"
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-user-role"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Peran Akses
                </label>
                <select
                  id="new-user-role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as PortalRole)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="manager">Atasan Divisi</option>
                  <option value="employee">Karyawan</option>
                  <option value="director">Direktur (Ringkasan)</option>
                  <option value="hr">HR (Master)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-user-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Password Awal (min. 6)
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
                  Divisi yang Dikelola Atasan Ini:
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
                    ? 'Profil KPI Pribadi (Opsional jika Atasan ikut dinilai KPI)'
                    : 'Kaitkan ke Profil Karyawan'}
                </label>
                <select
                  id="new-user-emp"
                  value={newEmployeeId}
                  onChange={(e) => setNewEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {newRole === 'manager' && (
                    <option value="">Tidak dinilai sebagai karyawan</option>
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
                Batal
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
              >
                {isCreating ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter peran akun" className="flex flex-wrap gap-1">
          {(
            [
              { id: 'all', label: 'Semua Akun' },
              { id: 'hr', label: 'HR (Master)' },
              { id: 'director', label: 'Direktur' },
              { id: 'manager', label: 'Atasan Divisi' },
              { id: 'employee', label: 'Karyawan' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRoleFilter(item.id)}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                roleFilter === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="text-sm font-mono text-slate-500">
          {filteredUsers.length} akun terdaftar
        </span>
      </div>

      {/* Users Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-3 px-4">Nama & Username</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Ruang Lingkup Akses</th>
                <th className="py-3 px-4">Status Login</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsers.map((u) => {
                const scopeLabel =
                  u.role === 'hr'
                    ? 'Master — Semua Divisi & Panel'
                    : u.role === 'director'
                      ? 'Ringkasan Eksekutif Semua Divisi'
                      : u.role === 'manager'
                        ? `${u.assignedDivisionIds
                            .map((id) => divMap.get(id) ?? id)
                            .join(', ')}${
                            u.assignedEmployeeId
                              ? ` · KPI Pribadi: ${
                                  empMap.get(u.assignedEmployeeId)?.name ?? u.assignedEmployeeId
                                }`
                              : ''
                          }`
                        : u.assignedEmployeeId
                          ? `Karyawan: ${
                              empMap.get(u.assignedEmployeeId)?.name ?? u.assignedEmployeeId
                            }`
                          : 'Belum dikaitkan';

                const isEnvManagedMaster =
                  u.id === 'usr_hr_master' && hrPasswordManagedByEnv;

                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{u.displayName}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        @{u.username}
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
                          <span>Dinonaktifkan</span>
                        </span>
                      ) : isEnvManagedMaster ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Aktif (Secrets Env)</span>
                        </span>
                      ) : u.hasPassword ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Aktif</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Belum Ada Password</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEnvManagedMaster ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono font-medium text-slate-600 bg-slate-100 border border-slate-200 rounded-md">
                          <Shield className="w-3 h-3 text-blue-700" aria-hidden="true" />
                          <span>Dikelola via Secrets (HR_MASTER_PASSWORD)</span>
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditUser(u)}
                            aria-label={`Atur password dan akses ${u.displayName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                          >
                            <KeyRound className="w-3 h-3" aria-hidden="true" />
                            <span>{u.hasPassword ? 'Ubah Akses / Password' : 'Aktifkan Password'}</span>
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
                              <span>{u.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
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
                Atur Password & Akses: {editingUser.displayName}
              </h3>
              <p className="text-sm text-slate-500 mt-0.5 font-mono">
                @{editingUser.username} · {getRoleDisplayLabel(editingUser.role)}
              </p>
            </div>

            <form onSubmit={handleSaveEditSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="edit-user-password"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  {editingUser.hasPassword
                    ? 'Password Baru (kosongkan jika tidak mengubah)'
                    : 'Tetapkan Password Aktivasi (min. 6 karakter)'}
                </label>
                <input
                  id="edit-user-password"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {editingUser.role === 'manager' && (
                <>
                  <div>
                    <div className="text-sm font-medium text-slate-700 mb-2">
                      Divisi Binaan Atasan Ini:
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
                      Profil KPI Pribadi (Opsional)
                    </label>
                    <select
                      id="edit-user-emp"
                      value={editEmployeeId}
                      onChange={(e) => setEditEmployeeId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      <option value="">Tidak dinilai sebagai karyawan</option>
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
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {isSavingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {onResetDraftData && (
        <div className="rounded-xl border border-red-200 bg-red-50/60 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1">
              <h2 className="text-sm font-bold text-red-800">
                Zona Berbahaya · Reset Data ke Kosong
              </h2>
              <p className="text-sm text-red-700/90 mt-1 max-w-2xl">
                Mengosongkan seluruh data draft: penilaian dikembalikan ke skor 0
                (status Draft), serta semua bukti kerja, deal placement, dan data
                renewal dihapus. Kerangka KPI (indikator &amp; bobot), daftar
                karyawan, dan akun login tetap dipertahankan. Tindakan ini tidak
                dapat dibatalkan.
              </p>

              {resetDone ? (
                <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Data draft berhasil dikosongkan.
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
                      Reset Data Draft
                    </button>
                  ) : (
                    <>
                      <span className="text-sm font-semibold text-red-800">
                        Yakin? Ini tidak bisa dibatalkan.
                      </span>
                      <button
                        type="button"
                        onClick={handleResetDraft}
                        disabled={isResetting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {isResetting ? 'Mereset...' : 'Ya, kosongkan sekarang'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setResetArmed(false)}
                        disabled={isResetting}
                        className="px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60"
                      >
                        Batal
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
  );
}
