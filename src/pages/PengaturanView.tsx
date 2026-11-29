import React, { useState } from 'react';
import {
  Settings as SettingsIcon,
  User,
  Shield,
  Building2,
  Database,
  Globe,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Key,
  Server,
  Download,
  Eye,
  EyeOff,
  Lock,
  FileCode,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiClient, LIVE_API_BASE_URL } from '../api/client';
import { downloadDeploymentZip } from '../utils/downloadZip';

export const PengaturanView: React.FC = () => {
  const { user, isAdmin, permittedAfdelings, logout } = useAuth();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Form state for Change Password
  const [oldPassword, setOldPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showOldPass, setShowOldPass] = useState<boolean>(false);
  const [showNewPass, setShowNewPass] = useState<boolean>(false);
  const [showConfirmPass, setShowConfirmPass] = useState<boolean>(false);
  const [changingPass, setChangingPass] = useState<boolean>(false);
  const [passError, setPassError] = useState<string>('');
  const [passSuccess, setPassSuccess] = useState<string>('');

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (!user) {
      setPassError('Sesi login telah berakhir.');
      return;
    }

    if (!oldPassword) {
      setPassError('Kata sandi lama wajib diisi.');
      return;
    }

    if (!newPassword) {
      setPassError('Kata sandi baru wajib diisi.');
      return;
    }

    if (newPassword.length < 6) {
      setPassError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPassError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    if (newPassword === oldPassword) {
      setPassError('Kata sandi baru tidak boleh sama dengan kata sandi lama.');
      return;
    }

    try {
      setChangingPass(true);
      // Calls apiClient.changePassword with verified user id & username from active authenticated session
      const res = await apiClient.changePassword(user.id, oldPassword, newPassword, user.username);
      if (res.status === 'success') {
        setPassSuccess('Kata sandi berhasil diperbarui. Silakan gunakan kata sandi baru untuk login selanjutnya.');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        if (res.message?.includes('Action API tidak dikenal') || res.message?.includes('tidak dikenal')) {
          setPassError(
            'Action API tidak dikenal: Router backend pada cPanel (/home/eabp2915/public_html/api/api.php) belum memiliki blok "case \'change_password\':". Silakan salin potongan dari PATCH_CHANGE_PASSWORD.php atau unggah berkas api.php final.'
          );
        } else {
          setPassError(res.message || 'Gagal mengubah kata sandi.');
        }
      }
    } catch (err: unknown) {
      setPassError(err instanceof Error ? err.message : 'Terjadi kesalahan sistem.');
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-800 tracking-tight">
                Pengaturan Sistem & Akun
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <SettingsIcon className="w-3 h-3" />
                Parameter Live
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Informasi akun yang sedang aktif, keamanan kata sandi, dan cakupan afdeling wewenang.
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar Sesi
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-md text-xs flex items-center gap-2.5 shadow-2xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Grid Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Card 1: Informasi Akun */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="w-4 h-4 text-emerald-700" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Profil Pengguna Aktif
            </h2>
          </div>

          <div className="space-y-3">
            <div>
              <span className="text-[11px] text-slate-400 block">Nama Lengkap</span>
              <span className="font-semibold text-slate-800 text-sm">{user?.full_name || '-'}</span>
            </div>

            <div>
              <span className="text-[11px] text-slate-400 block">Username</span>
              <span className="font-mono font-medium text-slate-700">{user?.username || '-'}</span>
            </div>

            <div>
              <span className="text-[11px] text-slate-400 block">Peran Sistem (Role)</span>
              <span
                className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                  isAdmin
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                }`}
              >
                {user?.role}
              </span>
            </div>

            <div>
              <span className="text-[11px] text-slate-400 block">Email Terdaftar</span>
              <span className="text-slate-600">{user?.email || 'Tidak diset'}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Keamanan Akun / Ganti Password */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Key className="w-4 h-4 text-emerald-700" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Ganti Kata Sandi Akun
            </h2>
          </div>

          {passError && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{passError}</span>
            </div>
          )}

          {passSuccess && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{passSuccess}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Kata Sandi Lama
              </label>
              <div className="relative">
                <input
                  type={showOldPass ? 'text' : 'password'}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Masukkan kata sandi lama"
                  required
                  className="w-full pl-8 pr-8 py-1.5 border border-slate-200 rounded bg-white text-slate-800 text-xs focus:outline-hidden focus:border-[#183B2A]"
                />
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowOldPass(!showOldPass)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showOldPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Kata Sandi Baru
              </label>
              <div className="relative">
                <input
                  type={showNewPass ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  required
                  className="w-full pl-8 pr-8 py-1.5 border border-slate-200 rounded bg-white text-slate-800 text-xs focus:outline-hidden focus:border-[#183B2A]"
                />
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowNewPass(!showNewPass)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Konfirmasi Kata Sandi Baru
              </label>
              <div className="relative">
                <input
                  type={showConfirmPass ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  required
                  className="w-full pl-8 pr-8 py-1.5 border border-slate-200 rounded bg-white text-slate-800 text-xs focus:outline-hidden focus:border-[#183B2A]"
                />
                <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <button
                  type="button"
                  onClick={() => setShowConfirmPass(!showConfirmPass)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showConfirmPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={changingPass}
              className="w-full py-2 px-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              {changingPass ? 'Memproses Perubahan...' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>
        </div>

        {/* Card 3: Hak Akses Afdeling */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Shield className="w-4 h-4 text-emerald-700" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Cakupan Otorisasi Afdeling
            </h2>
          </div>

          <div className="space-y-3">
            <div>
              <span className="text-[11px] text-slate-400 block">Wewenang Input Absensi</span>
              <p className="text-slate-700 font-medium mt-0.5">
                {isAdmin
                  ? 'Akses Penuh Seluruh 29 Afdeling (Administrator)'
                  : `Terbatas pada ${permittedAfdelings.length} Afdeling yang ditugaskan (PIC Afdeling)`}
              </p>
            </div>

            <div>
              <span className="text-[11px] text-slate-400 block mb-1">Daftar Afdeling Diizinkan:</span>
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto p-1 bg-slate-50 border border-slate-200 rounded">
                {permittedAfdelings.map((afd) => (
                  <span
                    key={afd.id}
                    className="px-2 py-0.5 bg-white border border-slate-200 rounded text-[11px] text-slate-700 font-medium"
                  >
                    {afd.name}
                  </span>
                ))}
              </div>
            </div>

            <p className="text-[10px] text-slate-400">
              * Validasi hak akses ditegakkan langsung oleh backend PHP melalui tabel <code className="font-mono text-slate-600">pic_afdeling</code>.
            </p>
          </div>
        </div>

        {/* Card 4: Konfigurasi Server & Database */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Server className="w-4 h-4 text-emerald-700" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Koneksi Server & Database
            </h2>
          </div>

          <div className="space-y-2.5">
            <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
              <span className="text-[11px] text-slate-400 block">Backend REST API</span>
              <span className="font-mono text-[11px] font-semibold text-emerald-800 break-all">
                {LIVE_API_BASE_URL}
              </span>
            </div>

            <div className="bg-slate-50 p-2.5 rounded border border-slate-200">
              <span className="text-[11px] text-slate-400 block">Database Server</span>
              <span className="font-mono text-[11px] font-semibold text-slate-800">
                MySQL Enterprise Production
              </span>
            </div>

            {isAdmin && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <span className="text-slate-700 font-semibold text-[11px] block">
                  Pembaruan Backend & Paket cPanel:
                </span>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <a
                    href="/downloads/api.php"
                    download="api.php"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors"
                  >
                    <FileCode className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Unduh api.php Final</span>
                  </a>

                  <a
                    href="/downloads/PATCH_CHANGE_PASSWORD.php"
                    download="PATCH_CHANGE_PASSWORD.php"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    <span>Patch change_password</span>
                  </a>

                  <a
                    href="/downloads/config.php.example"
                    download="config.php.example"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded transition-colors"
                  >
                    <FileCode className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span>config.php Template</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => downloadDeploymentZip()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded transition-colors cursor-pointer text-left"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Unduh ZIP Dashboard</span>
                  </button>
                </div>

                <p className="text-[10px] text-slate-400 mt-1">
                  * Untuk mengaktifkan Ganti Password pada backend produksi, salin isi <code className="font-mono text-slate-600">PATCH_CHANGE_PASSWORD.php</code> ke dalam blok <code className="font-mono text-slate-600">switch ($action)</code> pada <code className="font-mono text-slate-600">/home/eabp2915/public_html/api/api.php</code> di cPanel, atau ganti dengan <code className="font-mono text-slate-600">api.php</code> final.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
