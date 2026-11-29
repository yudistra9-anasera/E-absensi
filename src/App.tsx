import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { MainLayout } from './components/layout/MainLayout';
import { NavItem } from './components/layout/Sidebar';
import { DashboardOverview } from './pages/DashboardOverview';
import { RekapAbsensiView } from './pages/RekapAbsensiView';
import { InputAbsensiHarianView } from './pages/InputAbsensiHarianView';
import { MonitoringMangkirView } from './pages/MonitoringMangkirView';
import { SuratView } from './pages/SuratView';
import { PengaturanView } from './pages/PengaturanView';
import { DownloadApkView } from './pages/DownloadApkView';
import { DataKaryawanView } from './pages/ModulePlaceholders';
import { authDiagnostics } from './utils/authDiagnostics';

const AppContent: React.FC = () => {
  const { user, loading } = useAuth();
  const [currentTab, setCurrentTab] = useState<NavItem>('dashboard');
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });

  // Ensure authenticated session always lands on Dashboard menu upon login
  useEffect(() => {
    setCurrentTab('dashboard');
  }, [user?.id]);

  // Forensic route guard tracking
  useEffect(() => {
    if (!loading) {
      if (user) {
        authDiagnostics.record(
          'ROUTE_GUARD_DECISION',
          true,
          `Pengguna terautentikasi (ID: ${user.id}, Role: ${user.role}) -> Navigasi ke MainLayout (${currentTab})`
        );
      } else {
        authDiagnostics.record(
          'ROUTE_GUARD_DECISION',
          false,
          'State user kosong (null) -> Menampilkan <LoginPage />'
        );
      }
    }
  }, [user, loading, currentTab]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white gap-3 font-sans">
        <div className="w-8 h-8 border-3 border-emerald-500/30 border-t-emerald-400 rounded-full animate-spin"></div>
        <p className="text-xs text-slate-400 font-medium">Memeriksa sesi e-Absensi...</p>
      </div>
    );
  }

  // Phase 1: Unauthenticated -> Login Screen
  if (!user) {
    return <LoginPage />;
  }

  // Phase 2: Authenticated -> Main Layout & Sub-modules
  return (
    <MainLayout
      currentTab={currentTab}
      onSelectTab={setCurrentTab}
      selectedDate={selectedDate}
      onChangeDate={setSelectedDate}
    >
      {currentTab === 'dashboard' && <DashboardOverview selectedDate={selectedDate} />}
      {currentTab === 'absensi_harian' && (
        <InputAbsensiHarianView selectedDate={selectedDate} onChangeDate={setSelectedDate} />
      )}
      {currentTab === 'rekap' && <RekapAbsensiView selectedDate={selectedDate} />}
      {currentTab === 'mangkir' && <MonitoringMangkirView />}
      {currentTab === 'surat' && <SuratView />}
      {currentTab === 'karyawan' && <DataKaryawanView />}
      {currentTab === 'laporan' && <PengaturanView />}
      {currentTab === 'download_apk' && <DownloadApkView />}
    </MainLayout>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
