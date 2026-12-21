import {
  BarChart3,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useState } from 'react';
import type { AuthSession, AuthStatusResponse } from '../types/kpi';
import { claimHrMaster, loginWithCredentials } from '../services/apiClient';

interface LoginViewProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (session: AuthSession) => void;
  onRefreshAuthStatus?: () => Promise<void>;
}

const FEATURES = [
  {
    icon: ShieldCheck,
    title: 'Akses Berjenjang',
    subtitle: 'Per Jabatan & Divisi',
  },
  {
    icon: BarChart3,
    title: 'Penilaian KPI',
    subtitle: 'Triwulanan',
  },
  {
    icon: Layers,
    title: 'Data Terpusat',
    subtitle: 'Aman & Permanen',
  },
];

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
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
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
    setInfoMsg(null);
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

  const inputBase =
    'w-full rounded-lg border border-slate-200 bg-white pl-10 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition';

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-2">
      {/* Left: Brand / gradient panel */}
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10">
        {/* subtle grid overlay */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.15]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-violet-400/20 blur-3xl"
        />

        {/* Brand */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <BarChart3 className="h-6 w-6 text-white" aria-hidden="true" />
          </div>
          <div className="leading-tight">
            <div className="text-lg font-bold tracking-tight text-white">KPI Pulse</div>
            <div className="text-[11px] font-medium text-indigo-200">
              PT Adhilintas Reinsurance Brokers
            </div>
          </div>
        </div>

        {/* Headline */}
        <div className="relative z-10 max-w-md">
          <h1 className="text-3xl font-bold leading-tight text-white">
            Evaluasi KPI Lebih Terstruktur dan Terintegrasi
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-indigo-100">
            Sistem penilaian kinerja triwulanan dengan akses berjenjang untuk HR Master,
            Direktur, Atasan Divisi, dan Karyawan, dalam satu platform yang aman.
          </p>

          {/* Feature cards */}
          <div className="mt-8 grid grid-cols-3 gap-3">
            {FEATURES.map(({ icon: Icon, title, subtitle }) => (
              <div
                key={title}
                className="rounded-xl border border-white/15 bg-white/10 p-3 backdrop-blur"
              >
                <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                <div className="mt-2 text-xs font-semibold text-white">{title}</div>
                <div className="mt-0.5 text-[10px] text-indigo-200">{subtitle}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-indigo-200">
          © {new Date().getFullYear()} KPI Pulse · Hak cipta dilindungi.
        </div>
      </aside>

      {/* Right: Form panel */}
      <main className="flex min-h-screen flex-col justify-center px-6 py-10 sm:px-10 lg:min-h-0 lg:px-12">
        <div className="mx-auto w-full max-w-sm">
          {/* Mobile brand */}
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600">
              <BarChart3 className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <div className="text-base font-bold text-slate-900">KPI Pulse</div>
              <div className="text-[11px] text-slate-500">
                PT Adhilintas Reinsurance Brokers
              </div>
            </div>
          </div>

          {needsMasterClaim ? (
            <form onSubmit={handleClaimSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Aktivasi Pertama Kali</span>
                </div>
                <h2 className="text-2xl font-bold text-slate-900">Buat Password HR (Master)</h2>
                <p className="text-xs leading-relaxed text-slate-500">
                  Belum ada password HR Master. Tentukan password awal untuk membuka sistem,
                  mengelola absensi, dan mengaktifkan login Direktur, Atasan Divisi, serta
                  Karyawan.
                </p>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label
                    htmlFor="claim-display-name"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Nama Tampilan HR
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="claim-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      className={inputBase}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="claim-username"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Username HR Master
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="claim-username"
                      type="text"
                      value={claimUsername}
                      onChange={(e) => setClaimUsername(e.target.value)}
                      autoComplete="username"
                      required
                      className={`${inputBase} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="claim-password"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Password Baru (min. 6 karakter)
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="claim-password"
                      type="password"
                      value={claimPassword}
                      onChange={(e) => setClaimPassword(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      className={inputBase}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="claim-confirm"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Konfirmasi Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="claim-confirm"
                      type="password"
                      value={claimConfirm}
                      onChange={(e) => setClaimConfirm(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={6}
                      className={inputBase}
                    />
                  </div>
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
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSubmitting ? 'Menyimpan...' : 'Aktifkan HR Master & Masuk'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div className="space-y-1">
                <h2 className="text-2xl font-bold text-slate-900">Selamat Datang</h2>
                <p className="text-sm text-slate-500">Masuk ke akun KPI Pulse Anda</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="login-username"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Contoh: hr, direktur, erica"
                      autoComplete="username"
                      required
                      className={inputBase}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password"
                      autoComplete="current-password"
                      required
                      className={`${inputBase} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-600"
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/30"
                  />
                  Ingat saya
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setInfoMsg(
                      'Hubungi HR Master untuk mengatur ulang password akun Anda di tab Akun & Akses.',
                    )
                  }
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Lupa kata sandi?
                </button>
              </div>

              {errorMsg && (
                <p role="alert" className="text-xs font-medium text-red-600">
                  {errorMsg}
                </p>
              )}
              {infoMsg && !errorMsg && (
                <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
                  {infoMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSubmitting ? 'Memverifikasi...' : 'Masuk'}
              </button>

              {authStatus.envOverrideActive && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-[11px] leading-relaxed text-indigo-900">
                  <strong>HR (Master):</strong> Masuk dengan username{' '}
                  <code className="rounded border border-indigo-200 bg-white px-1 py-0.5 font-mono font-semibold">
                    hr
                  </code>{' '}
                  dan password dari Secrets environment (
                  <code className="font-mono font-semibold">HR_MASTER_PASSWORD</code>).
                </div>
              )}

              <p className="pt-1 text-center text-xs text-slate-500">
                Belum punya akun?{' '}
                <span className="font-medium text-slate-700">Hubungi HR Master</span>
              </p>

              <p className="text-center text-[11px] text-slate-400">
                © {new Date().getFullYear()} KPI Pulse · PT Adhilintas Reinsurance Brokers.
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
