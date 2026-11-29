import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Afdeling, UserRole } from '../api/types';
import { apiClient, ALL_AFDELINGS } from '../api/client';
import { authDiagnostics } from '../utils/authDiagnostics';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  selectedAfdeling: string; // '' means 'Semua' (All)
  permittedAfdelings: Afdeling[];
  setSelectedAfdeling: (afdId: string) => void;
  login: (username: string, password: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  isAdmin: boolean;
  canAccessAfdeling: (afdelingId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STORAGE_KEY = 'eabsensi_auth_session';

/**
 * Normalizes user object from backend response (handling loose types e.g. id as string or number,
 * role case-insensitivity, assigned_afdelings format, etc.)
 */
function normalizeUser(raw: any): { user: User | null; reason?: string } {
  if (!raw || typeof raw !== 'object') {
    return { user: null, reason: 'Payload bukan objek' };
  }

  const rawId = raw.id ?? raw.user_id;
  const numId = typeof rawId === 'number' ? rawId : parseInt(String(rawId), 10);
  if (isNaN(numId) || numId <= 0) {
    return { user: null, reason: `Field id/user_id hilang atau tidak valid (nilai: ${JSON.stringify(rawId)})` };
  }

  const rawUsername = String(raw.username || '').trim();
  if (!rawUsername) {
    return { user: null, reason: 'Field username kosong' };
  }

  const rawRole = String(raw.role || 'KRANI').trim().toUpperCase();
  const validRoles: UserRole[] = ['ADMIN', 'KRANI', 'MANDOR', 'ASISTEN', 'KRANI_PGA', 'PAYROLL', 'KTU'];
  const role: UserRole = (validRoles.includes(rawRole as UserRole) ? rawRole : 'KRANI') as UserRole;

  let assigned: { afdeling_id: string; name: string }[] = [];
  if (Array.isArray(raw.assigned_afdelings)) {
    assigned = raw.assigned_afdelings.map((a: any) => ({
      afdeling_id: String(a.afdeling_id || a.id || a.code || ''),
      name: String(a.name || `Afdeling ${a.afdeling_id || a.id || ''}`),
    })).filter((a: any) => a.afdeling_id !== '');
  }

  return {
    user: {
      id: numId,
      username: rawUsername,
      full_name: String(raw.full_name || raw.name || rawUsername),
      email: raw.email ? String(raw.email) : null,
      role,
      is_active: raw.is_active !== undefined ? (raw.is_active === 1 || raw.is_active === true || raw.is_active === '1') : 1,
      assigned_afdelings: assigned,
      token: raw.token ? String(raw.token) : undefined,
    },
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedAfdeling, setSelectedAfdeling] = useState<string>('');

  // Hydrate session on mount with structure validation
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const { user: normalized, reason } = normalizeUser(parsed);
        if (normalized) {
          setUser(normalized);
          authDiagnostics.record(
            'SESSION_REHYDRATED',
            true,
            `Sesi dipulihkan dari localStorage [ID: ${normalized.id}, Role: ${normalized.role}]`
          );

          if (normalized.role === 'ADMIN') {
            setSelectedAfdeling('');
          } else if (normalized.assigned_afdelings && normalized.assigned_afdelings.length > 0) {
            setSelectedAfdeling(normalized.assigned_afdelings[0].afdeling_id);
          }
        } else {
          authDiagnostics.record(
            'SESSION_REHYDRATED',
            false,
            `Sesi localStorage dibersihkan: ${reason}`
          );
          localStorage.removeItem(STORAGE_KEY);
          setUser(null);
        }
      } else {
        authDiagnostics.record(
          'SESSION_REHYDRATED',
          true,
          'Tidak ada sesi tersimpan sebelumnya (kondisi awal)'
        );
        setUser(null);
      }
    } catch (e) {
      authDiagnostics.record(
        'SESSION_REHYDRATED',
        false,
        `Gagal parse localStorage: ${e instanceof Error ? e.message : String(e)}`
      );
      localStorage.removeItem(STORAGE_KEY);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const isAdmin = user?.role === 'ADMIN';

  // Calculate permitted afdelings based on role
  const permittedAfdelings: Afdeling[] = React.useMemo(() => {
    if (!user) return [];
    if (isAdmin) {
      return ALL_AFDELINGS;
    }
    if (user.assigned_afdelings && user.assigned_afdelings.length > 0) {
      const assignedIds = new Set(user.assigned_afdelings.map((a) => a.afdeling_id));
      return ALL_AFDELINGS.filter((a) => assignedIds.has(a.id));
    }
    return [];
  }, [user, isAdmin]);

  const canAccessAfdeling = (afdelingId: string): boolean => {
    if (isAdmin) return true;
    if (!afdelingId) return false;
    return permittedAfdelings.some((a) => a.id === afdelingId);
  };

  const login = async (username: string, password: string): Promise<{ success: boolean; message: string }> => {
    try {
      const res = await apiClient.login(username.trim(), password);

      if (res.status === 'success' && res.data) {
        const { user: loggedUser, reason } = normalizeUser(res.data);
        if (!loggedUser) {
          authDiagnostics.record(
            'USER_NORMALIZATION_RESULT',
            false,
            `Gagal normalisasi: ${reason}`
          );
          return {
            success: false,
            message: 'Format data profil pengguna dari server tidak dapat dikenali.',
          };
        }

        authDiagnostics.record(
          'USER_NORMALIZATION_RESULT',
          true,
          `Objek User valid: [ID: ${loggedUser.id}, Role: ${loggedUser.role}, AFD: ${loggedUser.assigned_afdelings?.length || 0} unit]`
        );

        if (loggedUser.role === 'ADMIN') {
          setSelectedAfdeling('');
        } else if (loggedUser.assigned_afdelings && loggedUser.assigned_afdelings.length > 0) {
          setSelectedAfdeling(loggedUser.assigned_afdelings[0].afdeling_id);
        }

        // Simpan sesi ke state dan localStorage
        localStorage.setItem(STORAGE_KEY, JSON.stringify(loggedUser));
        setUser(loggedUser);

        authDiagnostics.record(
          'AUTH_STATE_UPDATED',
          true,
          `State user diset dan disimpan ke key "${STORAGE_KEY}"`
        );

        return { success: true, message: res.message || 'Login berhasil.' };
      }

      authDiagnostics.record(
        'USER_NORMALIZATION_RESULT',
        false,
        `Backend menolak kredensial: ${res.message || 'Username atau password salah'}`
      );
      return { success: false, message: res.message || 'Username atau password salah.' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi server API.';
      authDiagnostics.record('AUTH_STATE_UPDATED', false, `Terjadi exception: ${msg}`);
      return { success: false, message: msg };
    }
  };

  const logout = () => {
    authDiagnostics.record('AUTH_STATE_UPDATED', true, 'Pengguna melakukan logout manual');
    setUser(null);
    setSelectedAfdeling('');
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        selectedAfdeling,
        permittedAfdelings,
        setSelectedAfdeling,
        login,
        logout,
        isAdmin,
        canAccessAfdeling,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
