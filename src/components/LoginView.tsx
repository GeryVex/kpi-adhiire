import { KeyRound, Lock, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { useState } from 'react';
import type { AuthSession, AuthStatusResponse } from '../types/kpi';
import { claimHrMaster, loginWithCredentials } from '../services/apiClient';

interface LoginViewProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (session: AuthSession) => void;
  onRefreshAuthStatus?: () => Promise<void>;
}

export function LoginView({
  authStatus,
  onAuthenticated,
  onRefreshAuthStatus,
}: LoginViewProps) {
  const needsMasterClaim = !authStatus.masterClaimed && !authStatus.envOverrideActive;

  const [displayName, setDisplayName] = useState('HR Master');
  const [claimUsername, setClaimUsername] = useState('hr');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirm, setClaimConfirm] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (claimPassword.length < 6) {
      setErrorMsg('Password HR Master minimal 6 karakter.');
      return;
    }
    if (claimPassword !== claimConfirm) {
      setErrorMsg('Konfirmasi password tidak cocok.');
      return;
    }
    setIsSubmitting(true);
    try {
      const session = await claimHrMaster({
        displayName: displayName.trim() || 'HR Master',
        username: claimUsername.trim() || 'hr',
        password: claimPassword,
      });
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengklaim akses HR Master.');
      await onRefreshAuthStatus?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!username.trim() || !password) {
      setErrorMsg('Masukkan username dan password Anda.');
      return;
    }
    setIsSubmitting(true);
    try {
      const session = await loginWithCredentials({
        username: username.trim(),
        password,
      });
      onAuthenticated(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Role Access Architecture Summary */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <div className="text-xs font-mono font-semibold text-blue-700">
              KPI PULSE · PT ADHILINTAS REINSURANCE BROKERS
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Portal Login Terpisah per Jabatan & Divisi
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setiap akun hanya menerima data sesuai wewenangnya langsung dari server untuk menjaga kerahasiaan penilaian antar divisi dan antar karyawan.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-slate-900">HR (Master)</div>
                <div className="text-slate-600 mt-0.5">
                  Akses penuh seluruh divisi, input absensi manual (#1), kelola akun, serta akses Panel Atasan & Karyawan.
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
              <Users className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-slate-900">Atasan Divisi</div>
                <div className="text-slate-600 mt-0.5">
                  Terkunci hanya pada divisi binaannya (mis. Placement & Placement Admin) dan tidak dapat melihat divisi lain.
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-slate-900">Direktur</div>
                <div className="text-slate-600 mt-0.5">
                  Khusus tampilan ringkasan eksekutif & grafik perbandingan performa antar divisi.
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-slate-900">Karyawan</div>
                <div className="text-slate-600 mt-0.5">
                  Hanya melihat skor KPI pribadinya dan meng-upload bukti kerja Indikator #2.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right: First-Run HR Claim OR Login Form */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-center">
          {needsMasterClaim ? (
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Aktivasi Pertama Kali</span>
                </div>
                <h2 className="text-xl font-bold text-slate-900">
                  Buat Password HR (Master)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Belum ada password HR Master yang diatur. Tentukan password awal HR Master untuk membuka sistem, mengelola absensi, dan mengaktifkan login Direktur, Atasan Divisi, serta Karyawan.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="claim-display-name"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nama Tampilan HR
                  </label>
                  <input
                    id="claim-display-name"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="claim-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Username HR Master
                  </label>
                  <input
                    id="claim-username"
                    type="text"
                    value={claimUsername}
                    onChange={(e) => setClaimUsername(e.target.value)}
                    autoComplete="username"
                    required
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="claim-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Password Baru (min. 6 karakter)
                  </label>
                  <input
                    id="claim-password"
                    type="password"
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="claim-confirm"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Konfirmasi Password
                  </label>
                  <input
                    id="claim-confirm"
                    type="password"
                    value={claimConfirm}
                    onChange={(e) => setClaimConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Menyimpan...' : 'Aktifkan HR Master & Masuk'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-slate-900">Masuk ke KPI Pulse</h2>
                <p className="text-xs text-slate-600">
                  Gunakan username dan password yang telah diaktifkan oleh HR Master.
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: hr, direktur, erica, syah, relic"
                  autoComplete="username"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {errorMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Memverifikasi...' : 'Masuk'}
              </button>

              {authStatus.envOverrideActive && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 leading-relaxed">
                  <strong>HR (Master):</strong> Masuk dengan username{' '}
                  <code className="font-mono font-semibold bg-white px-1 py-0.5 rounded border border-blue-200">
                    hr
                  </code>{' '}
                  dan password dari Secrets environment (
                  <code className="font-mono font-semibold">HR_MASTER_PASSWORD</code>).
                </div>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                Akun Direktur, Atasan Divisi, dan Karyawan hanya bisa masuk setelah HR Master menetapkan password aksesnya di tab <strong>Akun & Akses</strong>.
              </p>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
