import React, { useState } from 'react';
import {
  Building2,
  Calendar,
  Menu,
  ChevronDown,
  LogOut,
  Bell,
  Download,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NavItem } from './Sidebar';
import { downloadDeploymentZip } from '../../utils/downloadZip';

interface HeaderProps {
  currentTab: NavItem;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  selectedDate: string;
  onChangeDate: (date: string) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  sidebarCollapsed,
  onToggleSidebar,
  selectedDate,
  onChangeDate,
}) => {
  const { user, isAdmin, permittedAfdelings, selectedAfdeling, setSelectedAfdeling, logout } =
    useAuth();
  const [showProfileMenu, setShowProfileMenu] = useState<boolean>(false);

  const getPageTitle = (tab: NavItem) => {
    switch (tab) {
      case 'dashboard':
        return 'Dashboard';
      case 'absensi_harian':
        return 'Absensi Harian';
      case 'rekap':
        return 'Rekap Absensi';
      case 'surat':
        return 'Surat Peringatan';
      case 'karyawan':
        return 'Master Data Karyawan';
      case 'mangkir':
        return 'Monitoring Mangkir';
      case 'laporan':
        return 'Pengaturan Sistem';
      case 'download_apk':
        return 'Download Aplikasi Android';
      default:
        return 'Dashboard';
    }
  };

  const userInitial = user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'U';

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between sticky top-0 z-20">
      {/* Left: Sidebar toggle + Clean page title */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-1.5 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Toggle Sidebar"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="text-base font-semibold text-slate-800 tracking-tight">
          {getPageTitle(currentTab)}
        </span>
      </div>

      {/* Right: Controls in compact flat styling */}
      <div className="flex items-center gap-3">
        {/* Afdeling Scope Selector */}
        <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50/50 text-xs">
          <Building2 className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-500 font-normal">Afdeling:</span>
          <select
            value={selectedAfdeling}
            onChange={(e) => setSelectedAfdeling(e.target.value)}
            className="bg-transparent font-medium text-slate-800 focus:outline-hidden cursor-pointer text-xs"
          >
            {isAdmin && <option value="">Semua (29 AFD)</option>}
            {permittedAfdelings.map((afd) => (
              <option key={afd.id} value={afd.id}>
                {afd.name} ({afd.code})
              </option>
            ))}
          </select>
        </div>

        {/* Date Selector */}
        <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2.5 py-1.5 bg-slate-50/50 text-xs">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onChangeDate(e.target.value)}
            className="bg-transparent font-medium text-slate-800 focus:outline-hidden cursor-pointer text-xs"
          />
        </div>

        {/* Download Deployment ZIP */}
        <button
          type="button"
          onClick={() => downloadDeploymentZip()}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium transition-colors shadow-xs cursor-pointer"
          title="Unduh paket ZIP deployment production untuk Rumahweb cPanel"
        >
          <Download className="w-3.5 h-3.5 text-emerald-200" />
          <span className="hidden md:inline">Unduh ZIP</span>
        </button>

        {/* Notification Icon */}
        <button
          type="button"
          className="p-1.5 text-slate-400 hover:text-slate-600 rounded transition-colors cursor-pointer relative"
          title="Notifikasi"
        >
          <Bell className="w-4 h-4" />
        </button>

        {/* User Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            className="flex items-center gap-2 pl-2 pr-1 py-1 rounded hover:bg-slate-50 text-xs text-slate-700 transition-colors cursor-pointer"
          >
            <div className="w-6 h-6 rounded bg-[#183B2A] text-white font-bold flex items-center justify-center text-[10px]">
              {userInitial}
            </div>
            <span className="font-medium text-slate-800 max-w-[120px] truncate hidden sm:inline">
              {user?.full_name || 'User'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-md shadow-sm py-1 z-30">
              <div className="px-3 py-1.5 border-b border-slate-100">
                <p className="text-xs font-semibold text-slate-800 truncate">{user?.full_name}</p>
                <p className="text-[10px] text-slate-400 uppercase tracking-wider">{user?.role}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu(false);
                  logout();
                }}
                className="w-full px-3 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
