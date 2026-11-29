import React, { useState, useEffect } from 'react';
import {
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  Terminal,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EAbsensiFullLogo } from '../components/ui/EAbsensiLogo';
import { authDiagnostics, DiagnosticLog } from '../utils/authDiagnostics';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [diagnosticLogs, setDiagnosticLogs] = useState<DiagnosticLog[]>(() => authDiagnostics.getLogs());
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);

  useEffect(() => {
    return authDiagnostics.subscribe((logs) => {
      setDiagnosticLogs(logs);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setErrorMessage('Username wajib diisi.');
      return;
    }
    if (!password) {
      setErrorMessage('Kata sandi wajib diisi.');
      return;
    }

    try {
      setIsSubmitting(true);
      const result = await login(cleanUsername, password);

      if (!result.success) {
        setErrorMessage(result.message || 'Kredensial tidak valid atau server tidak dapat dihubungi.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kegagalan jaringan saat menghubungi server API.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F6] flex flex-col justify-center items-center p-4">
      <div className="max-w-md w-full space-y-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <EAbsensiFullLogo />
          <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200/80 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
            <span className="text-[10px] font-bold text-emerald-900 tracking-wider uppercase">
              PT ETAM BERSAMA LESTARI
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Sistem Monitoring & Rekap Absensi Tenaga Kerja
          </p>
        </div>

        {/* Card Form */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 shadow-2xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h1 className="text-sm font-bold text-slate-900">Masuk Akun</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Gunakan kredensial terdaftar untuk melanjutkan
            </p>
          </div>

          {/* Alert Message */}
          {errorMessage && (
            <div
              role="alert"
              aria-live="assertive"
              className="p-3 bg-red-50 border border-red-200 rounded text-red-800 text-xs flex items-start gap-2.5 shadow-2xs animate-in fade-in duration-200"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{errorMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Username
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  placeholder="Username akun"
                  required
                  disabled={isSubmitting}
                  className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded bg-white text-slate-800 text-xs focus:outline-hidden focus:border-[#183B2A] disabled:bg-slate-50 disabled:text-slate-400"
                />
                <UserIcon className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  placeholder="Kata sandi"
                  required
                  disabled={isSubmitting}
                  className="w-full pl-8 pr-8 py-2 border border-slate-200 rounded bg-white text-slate-800 text-xs focus:outline-hidden focus:border-[#183B2A] disabled:bg-slate-50 disabled:text-slate-400"
                />
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={isSubmitting}
                  tabIndex={-1}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer disabled:cursor-not-allowed"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-2 px-4 bg-[#183B2A] hover:bg-[#122e20] text-white rounded font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-2xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <span>Masuk Sistem</span>
              )}
            </button>
          </form>

          {errorMessage && (
            <div className="pt-2 border-t border-slate-100 text-[11px] text-red-600 font-medium text-center">
              Periksa kembali kredensial Anda atau hubungi Administrator.
            </div>
          )}
        </div>

        {/* Panel Forensic Debugging Lifecycle Login */}
        <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden shadow-xs text-xs font-mono">
          <button
            type="button"
            onClick={() => setShowDiagnostics(!showDiagnostics)}
            className="w-full px-3 py-2 bg-slate-800/80 hover:bg-slate-800 flex items-center justify-between text-slate-300 font-medium cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-[11px]">Forensic Auth Diagnostics ({diagnosticLogs.length} event)</span>
            </div>
            {showDiagnostics ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {showDiagnostics && (
            <div className="p-3 space-y-2 max-h-60 overflow-y-auto bg-slate-950/70 border-t border-slate-800">
              {diagnosticLogs.length === 0 ? (
                <p className="text-[11px] text-slate-500 italic">
                  Belum ada event tercatat. Lakukan login untuk melihat alur autentikasi.
                </p>
              ) : (
                diagnosticLogs.map((log, idx) => (
                  <div
                    key={idx}
                    className={`p-2 rounded border text-[11px] ${
                      log.success
                        ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
                        : 'bg-rose-950/30 border-rose-800/60 text-rose-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="font-bold tracking-wider">{log.stage}</span>
                      <span className="text-[10px] text-slate-400">{log.timestamp}</span>
                    </div>
                    <p className="text-[11px] text-slate-200 break-words">{log.details}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <p className="text-[11px] text-center text-slate-400">
          PT. ETAM BERSAMA LESTARI
        </p>
      </div>
    </div>
  );
};
