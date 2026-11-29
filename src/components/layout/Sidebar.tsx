import React, { useState } from 'react';
import {
  LayoutDashboard,
  CalendarCheck,
  ClipboardCheck,
  FileText,
  UserX,
  Database,
  Settings,
  Smartphone,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Logo } from '../ui/Logo';

export type NavItem =
  | 'dashboard'
  | 'absensi_harian'
  | 'rekap'
  | 'mangkir'
  | 'surat'
  | 'karyawan'
  | 'laporan'
  | 'download_apk';

interface SidebarProps {
  currentTab: NavItem;
  onSelectTab: (tab: NavItem) => void;
  collapsed?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  collapsed = false,
}) => {
  const { user, isAdmin, logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const menuItems = [
    {
      id: 'dashboard' as NavItem,
      label: 'Dashboard',
      icon: LayoutDashboard,
      enabled: true,
    },
    {
      id: 'absensi_harian' as NavItem,
      label: 'Absensi Harian',
      icon: ClipboardCheck,
      enabled: true,
      badge: undefined,
    },
    {
      id: 'rekap' as NavItem,
      label: 'Rekap Absensi',
      icon: CalendarCheck,
      enabled: true,
    },
    {
      id: 'mangkir' as NavItem,
      label: 'Monitoring Mangkir',
      icon: UserX,
      enabled: true,
      badge: undefined,
    },
    {
      id: 'surat' as NavItem,
      label: 'Surat',
      icon: FileText,
      enabled: true,
    },
    {
      id: 'karyawan' as NavItem,
      label: 'Master Data',
      icon: Database,
      enabled: true,
    },
    {
      id: 'laporan' as NavItem,
      label: 'Pengaturan',
      icon: Settings,
      enabled: true,
    },
    {
      id: 'download_apk' as NavItem,
      label: 'Download Aplikasi Android',
      icon: Smartphone,
      enabled: true,
    },
  ];

  const userInitial = user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'U';

  return (
    <>
      <aside
        className={`h-screen bg-[#183B2A] text-slate-200 flex flex-col justify-between select-none z-30 transition-all duration-200 border-r border-[#122e20] ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        {/* Top: Logo & Nav items */}
        <div className="flex flex-col flex-1 overflow-hidden">
          {/* Header Logo */}
          <div className="h-16 px-4 flex items-center border-b border-[#133022]">
            {!collapsed ? (
              <Logo size="sm" variant="light" showSubtitle={false} />
            ) : (
              <div className="w-9 h-9 rounded bg-[#133022]/80 flex items-center justify-center mx-auto p-1">
                <img src="/e-Absensi_logo.png" alt="e-Absensi" className="w-7 h-7 object-contain" />
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
            {!collapsed && (
              <div className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-emerald-300/60 uppercase">
                Menu Utama
              </div>
            )}

            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              const isDisabled = !item.enabled;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (!isDisabled) {
                      onSelectTab(item.id);
                    }
                  }}
                  disabled={isDisabled}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors text-left relative ${
                    isActive
                      ? 'bg-[#224f39] text-white font-semibold'
                      : isDisabled
                      ? 'text-emerald-300/30 cursor-not-allowed'
                      : 'text-slate-300 hover:bg-[#1e4632] hover:text-white cursor-pointer'
                  }`}
                >
                  {/* Subtle Gold indicator line on active */}
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-amber-400 rounded-r-xs"></span>
                  )}

                  <Icon className={`w-4 h-4 flex-shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-300'}`} />

                  {!collapsed && (
                    <span className="truncate flex-1 flex items-center justify-between">
                      <span>{item.label}</span>
                      {item.badge && (
                        <span className="text-[9px] font-semibold text-emerald-400/60 uppercase">
                          {item.badge}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom User Area */}
        <div className="p-3 border-t border-[#133022]">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded bg-[#24523b] text-emerald-200 font-bold flex items-center justify-center text-xs flex-shrink-0">
                  {userInitial}
                </div>
                <div className="truncate">
                  <p className="text-xs font-semibold text-white truncate leading-tight">
                    {user?.full_name || 'Pengguna'}
                  </p>
                  <p className="text-[10px] text-emerald-300/70 truncate">
                    {isAdmin ? 'Administrator' : 'Petugas Krani'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                title="Keluar"
                className="p-1.5 text-slate-300 hover:text-rose-400 hover:bg-[#204a35] rounded transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                title="Keluar"
                className="p-2 text-slate-300 hover:text-rose-400 rounded transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Logout Modal */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg p-5 max-w-xs w-full shadow-lg border border-slate-200 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Konfirmasi Keluar</h4>
              <p className="text-xs text-slate-500 mt-1">
                Apakah Anda yakin ingin keluar dari sesi e-Absensi?
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded cursor-pointer"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
