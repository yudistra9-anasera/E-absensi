/**
 * e-Absensi REST API Client
 * Primary Live Host: https://eabsensiebl.com/api/api.php
 * Database Target: eabp2915_absensi
 */

import {
  ApiResponse,
  User,
  Employee,
  Afdeling,
  AttendanceRecord,
  AttendanceStatus,
  DashboardSummary,
  RekapEmployeeRow,
  RekapSummaryStats,
} from './types';

export const LIVE_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string)?.trim() ||
  'https://eabsensiebl.com/api/api.php';
export const PROXY_API_BASE_URL = '/api-proxy/api.php';

export const ALL_AFDELINGS: Afdeling[] = [
  { id: 'A', code: 'A', name: 'Afdeling A' },
  { id: 'AAP', code: 'AAP', name: 'Afdeling AAP' },
  { id: 'B', code: 'B', name: 'Afdeling B' },
  { id: 'C', code: 'C', name: 'Afdeling C' },
  { id: 'D', code: 'D', name: 'Afdeling D' },
  { id: 'E', code: 'E', name: 'Afdeling E' },
  { id: 'F', code: 'F', name: 'Afdeling F' },
  { id: 'G', code: 'G', name: 'Afdeling G' },
  { id: 'H', code: 'H', name: 'Afdeling H' },
  { id: 'HRGA', code: 'HRGA', name: 'Afdeling HRGA' },
  { id: 'I', code: 'I', name: 'Afdeling I' },
  { id: 'INFRA', code: 'INFRA', name: 'Afdeling INFRA' },
  { id: 'J', code: 'J', name: 'Afdeling J' },
  { id: 'K', code: 'K', name: 'Afdeling K' },
  { id: 'KRANI AFD', code: 'KRANI AFD', name: 'Afdeling KRANI AFD' },
  { id: 'L', code: 'L', name: 'Afdeling L' },
  { id: 'LA & TANKOS', code: 'LA & TANKOS', name: 'Afdeling LA & TANKOS' },
  { id: 'LC', code: 'LC', name: 'Afdeling LC' },
  { id: 'M', code: 'M', name: 'Afdeling M' },
  { id: 'N', code: 'N', name: 'Afdeling N' },
  { id: 'NR', code: 'NR', name: 'Afdeling NR' },
  { id: 'RND', code: 'RND', name: 'Afdeling RND' },
  { id: 'SATPAM', code: 'SATPAM', name: 'Afdeling SATPAM' },
  { id: 'SUPIR TANKOS', code: 'SUPIR TANKOS', name: 'Afdeling SUPIR TANKOS' },
  { id: 'SURVEY', code: 'SURVEY', name: 'Afdeling SURVEY' },
  { id: 'TANKOS ON', code: 'TANKOS ON', name: 'Afdeling TANKOS ON' },
  { id: 'THJ', code: 'THJ', name: 'Afdeling THJ' },
  { id: 'TTL', code: 'TTL', name: 'Afdeling TTL' },
  { id: 'WS', code: 'WS', name: 'Afdeling WS' },
];

// Cache for all active employees to enable fast filtering & pagination
let _cachedEmployees: Employee[] | null = null;

export interface ApiParams {
  [key: string]: string | number | boolean | undefined | null;
}

export function buildQueryUrl(baseUrl: string, action: string, params?: ApiParams): string {
  const search = new URLSearchParams();
  search.set('action', action);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        search.set(k, String(v));
      }
    }
  }
  const prefix = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${prefix}${search.toString()}`;
}

import { authDiagnostics } from '../utils/authDiagnostics';

async function apiRequest<T>(
  action: string,
  params?: ApiParams,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  // Primary Live Host (Rumahweb HTTPS: https://eabsensiebl.com/api/api.php)
  const liveUrl = buildQueryUrl(LIVE_API_BASE_URL, action, params);

  if (action === 'login') {
    authDiagnostics.record('LOGIN_REQUEST_SENT', true, `Endpoint: POST ${liveUrl.replace(/password=[^&]*/g, 'password=***')}`);
  }

  // 1. Direct Live Backend Call (CORS enabled on Rumahweb: Access-Control-Allow-Origin: *)
  try {
    let authHeaderValue: string | null = null;
    if (action !== 'login' && action !== 'health') {
      try {
        const stored = localStorage.getItem('eabsensi_auth_session');
        if (stored) {
          const u = JSON.parse(stored);
          if (u && u.token) {
            authHeaderValue = `Bearer ${u.token}`;
          }
        }
      } catch {
        // ignore
      }
    }

    const res = await fetch(liveUrl, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(authHeaderValue ? { Authorization: authHeaderValue } : {}),
        ...(options.headers || {}),
      },
    });

    if (action === 'login') {
      authDiagnostics.record('LOGIN_HTTP_STATUS', res.ok, `HTTP Status Code: ${res.status} (${res.statusText || (res.ok ? 'OK' : 'Error')})`);
    }

    if (res.ok) {
      const data = await res.json();
      if (action === 'login') {
        authDiagnostics.record(
          'LOGIN_RESPONSE_PARSED',
          true,
          `Status response: "${data.status || 'unknown'}", Has data property: ${Boolean(data.data)}, Has user property: ${Boolean(data.user)}`
        );
      }
      return data;
    }
    const errText = await res.text();
    let parsedMessage = errText || `HTTP ${res.status}`;
    try {
      const errJson = JSON.parse(errText);
      if (errJson && errJson.message) {
        parsedMessage = errJson.message;
      }
    } catch {
      // not JSON, keep text
    }

    if (action === 'login') {
      authDiagnostics.record(
        'LOGIN_RESPONSE_PARSED',
        false,
        `Backend menolak autentikasi. HTTP ${res.status}: "${parsedMessage}"`
      );
    }

    return {
      status: 'error',
      message: parsedMessage,
    };
  } catch (liveErr) {
    if (action === 'login') {
      authDiagnostics.record(
        'LOGIN_HTTP_STATUS',
        false,
        `Koneksi gagal: ${liveErr instanceof Error ? liveErr.message : String(liveErr)}`
      );
    }
    if (import.meta.env.DEV) {
      console.warn(`[e-Absensi API] Direct live fetch error (${liveUrl}), trying local dev proxy:`, liveErr);
      try {
        const proxyUrl = buildQueryUrl(PROXY_API_BASE_URL, action, params);
        const proxyRes = await fetch(proxyUrl, {
          ...options,
          headers: {
            Accept: 'application/json',
            ...(options.headers || {}),
          },
        });

        if (proxyRes.ok) {
          const data = await proxyRes.json();
          return data;
        }
        const proxyErrText = await proxyRes.text();
        let proxyErrMsg = proxyErrText || `HTTP ${proxyRes.status}`;
        try {
          const proxyErrJson = JSON.parse(proxyErrText);
          if (proxyErrJson && proxyErrJson.message) {
            proxyErrMsg = proxyErrJson.message;
          }
        } catch {
          // ignore
        }
        return {
          status: 'error',
          message: proxyErrMsg,
        };
      } catch {
        // Ignore dev proxy error
      }
    }

    const errorMessage = liveErr instanceof Error ? liveErr.message : String(liveErr);
    return {
      status: 'error',
      message: errorMessage || 'Gagal menghubungi server live e-Absensi.',
    };
  }
}

export const apiClient = {
  async checkHealth(): Promise<ApiResponse> {
    return apiRequest('health');
  },

  async login(username: string, password: string): Promise<ApiResponse<User>> {
    const formData = new FormData();
    formData.append('username', username.trim());
    formData.append('password', password);

    // Call live server backend API authentication
    const response = await apiRequest<any>('login', undefined, {
      method: 'POST',
      body: formData,
    });

    // Login ONLY succeeds if server API returns status success
    if (response.status === 'success') {
      // Backend may return user inside response.data, response.user, response.data_user, or top-level fields
      const rawUser =
        response.data ||
        (response as any).user ||
        (response as any).data_user ||
        ((response as any).id || (response as any).user_id ? response : null);
      if (rawUser && typeof rawUser === 'object') {
        const mergedUser = {
          ...rawUser,
          token: rawUser.token || (response as any).token,
        };
        return {
          status: 'success',
          message: response.message || 'Login berhasil.',
          data: mergedUser as User,
        };
      }
    }

    // Fail immediately if backend authentication fails or is unreachable
    return {
      status: 'error',
      message: response.message || 'Kredensial tidak valid atau server tidak dapat dihubungi.',
    };
  },

  async changePassword(
    userId: number,
    oldPassword: string,
    newPassword: string,
    username?: string
  ): Promise<ApiResponse<{ updated: boolean }>> {
    const formData = new FormData();
    formData.append('user_id', String(userId));
    if (username) {
      formData.append('username', username.trim());
    }
    formData.append('old_password', oldPassword);
    formData.append('new_password', newPassword);

    // Call live backend endpoint
    const response = await apiRequest<{ updated: boolean }>('change_password', undefined, {
      method: 'POST',
      body: formData,
    });

    // Return the genuine backend response directly (no insecure plaintext checks)
    return response;
  },

  async getMyAfdeling(userId: number): Promise<ApiResponse<Afdeling[]>> {
    return apiRequest<Afdeling[]>('get_my_afdeling', { user_id: userId });
  },

  async getDashboard(
    user: User | null,
    date?: string,
    afdelingId?: string
  ): Promise<ApiResponse<DashboardSummary>> {
    if (user && user.role !== 'ADMIN') {
      const allowedAfdIds = (user.assigned_afdelings || []).map((a) => a.afdeling_id);
      if (afdelingId && !allowedAfdIds.includes(afdelingId)) {
        return {
          status: 'error',
          message: '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.',
        };
      }
    }

    return apiRequest<DashboardSummary>('dashboard', {
      user_id: user?.id,
      date,
      afdeling_id: afdelingId,
    });
  },

  async getAfdelingAchievementBreakdown(
    user: User | null,
    date: string,
    targetAfdelings: Afdeling[]
  ): Promise<{ afdeling_id: string; name: string; total: number; hadir: number; achievement: number }[]> {
    const results = await Promise.all(
      targetAfdelings.map(async (afd) => {
        try {
          const res = await apiClient.getDashboard(user, date, afd.id);
          if (res.status === 'success' && res.summary) {
            return {
              afdeling_id: afd.id,
              name: afd.name,
              total: res.summary.total_karyawan,
              hadir: res.summary.hadir_kerja,
              achievement: Number(res.summary.persentase_kehadiran) || 0,
            };
          }
        } catch {
          // Ignore
        }
        return {
          afdeling_id: afd.id,
          name: afd.name,
          total: 0,
          hadir: 0,
          achievement: 0,
        };
      })
    );

    return results.sort((a, b) => b.achievement - a.achievement);
  },

  async getSevenDayTrend(
    user: User | null,
    endDate: string,
    afdelingId?: string
  ): Promise<{ date: string; displayDate: string; hadir: number; mangkir: number; persentase: number }[]> {
    const dates: string[] = [];
    const baseDate = new Date(endDate);

    for (let i = 6; i >= 0; i--) {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() - i);
      dates.push(d.toISOString().split('T')[0]);
    }

    const trendResults = await Promise.all(
      dates.map(async (dStr) => {
        try {
          const res = await apiClient.getDashboard(user, dStr, afdelingId);
          if (res.status === 'success' && res.summary) {
            const dateObj = new Date(dStr);
            const displayDate = `${dateObj.getDate()} ${dateObj.toLocaleString('id-ID', { month: 'short' })}`;
            return {
              date: dStr,
              displayDate,
              hadir: res.summary.hadir_kerja,
              mangkir: res.summary.mangkir,
              persentase: Number(res.summary.persentase_kehadiran) || 0,
            };
          }
        } catch {
          // Ignore
        }
        const dateObj = new Date(dStr);
        return {
          date: dStr,
          displayDate: `${dateObj.getDate()} ${dateObj.toLocaleString('id-ID', { month: 'short' })}`,
          hadir: 0,
          mangkir: 0,
          persentase: 0,
        };
      })
    );

    return trendResults;
  },

  async getEmployees(afdelingId?: string): Promise<ApiResponse<Employee[]>> {
    if (afdelingId) {
      return apiRequest<Employee[]>('get_employees_by_afdeling', { afdeling_id: afdelingId });
    }

    if (_cachedEmployees && _cachedEmployees.length > 0) {
      return { status: 'success', total: _cachedEmployees.length, data: _cachedEmployees };
    }

    const res = await apiRequest<Employee[]>('get_employees');
    if (res.status === 'success' && res.data) {
      _cachedEmployees = res.data;
    }
    return res;
  },

  async getAttendance(
    date: string,
    afdelingId?: string,
    endDate?: string
  ): Promise<ApiResponse<AttendanceRecord[]>> {
    const params: ApiParams = {
      date,
      afdeling_id: afdelingId,
    };
    if (endDate) {
      params.start_date = date;
      params.end_date = endDate;
    }
    return apiRequest<AttendanceRecord[]>('get_attendance', params);
  },

  /**
   * IMPROVEMENT: Form Input Absensi Harian Terintegrasi Android
   * POST https://eabsensiebl.com/api/api.php?action=save_attendance
   * Body: employee_id, date, status, note, input_by
   */
  async saveAttendance(data: {
    employee_id: string;
    date: string;
    status: AttendanceStatus;
    note?: string;
    input_by: number;
  }): Promise<ApiResponse<{ employee_id: string; date: string; status: AttendanceStatus; mangkir_count: number }>> {
    const formData = new FormData();
    formData.append('action', 'save_attendance');
    formData.append('employee_id', data.employee_id);
    formData.append('date', data.date);
    formData.append('status', data.status);
    formData.append('note', data.note || '');
    formData.append('input_by', String(data.input_by));

    return apiRequest('save_attendance', undefined, {
      method: 'POST',
      body: formData,
    });
  },

  /**
   * Save multiple attendance records sequentially with progress callback
   */
  async saveAttendanceBatch(
    records: Array<{
      employee_id: string;
      date: string;
      status: AttendanceStatus;
      note?: string;
      input_by: number;
    }>,
    onProgress?: (completed: number, total: number) => void
  ): Promise<{
    successCount: number;
    failureCount: number;
    errors: Array<{ employee_id: string; message: string }>;
  }> {
    let successCount = 0;
    let failureCount = 0;
    const errors: Array<{ employee_id: string; message: string }> = [];

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      try {
        const res = await this.saveAttendance(rec);
        if (res.status === 'success') {
          successCount++;
        } else {
          failureCount++;
          errors.push({
            employee_id: rec.employee_id,
            message: res.message || 'Gagal menyimpan data',
          });
        }
      } catch (err) {
        failureCount++;
        errors.push({
          employee_id: rec.employee_id,
          message: err instanceof Error ? err.message : 'Kesalahan jaringan/server',
        });
      }
      if (onProgress) {
        onProgress(i + 1, records.length);
      }
    }

    return { successCount, failureCount, errors };
  },

  /**
   * PHASE C — Rekap Harian (Semua record input kehadiran aktual)
   */
  async getRekapHarian(
    date: string,
    afdelingId?: string,
    user?: User | null
  ): Promise<ApiResponse<AttendanceRecord[]>> {
    // Authorization check
    if (user && user.role !== 'ADMIN') {
      const allowedAfdIds = (user.assigned_afdelings || []).map((a) => a.afdeling_id);
      if (afdelingId && !allowedAfdIds.includes(afdelingId)) {
        return {
          status: 'error',
          message: '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.',
        };
      }
    }

    const res = await apiClient.getAttendance(date, afdelingId);
    if (res.status === 'success' && res.data) {
      // Enrich with input_by user names
      const enriched = res.data.map((r) => {
        return {
          ...r,
          input_by_name: r.input_by ? `Petugas #${r.input_by}` : 'Sistem / Mobile',
        };
      });
      return {
        ...res,
        data: enriched,
      };
    }
    return res;
  },

  /**
   * PHASE C — Rekap Per Karyawan (Server-Side Pagination, Filtering & Android Default K Logic)
   */
  async getRekapPerKaryawan(params: {
    startDate: string;
    endDate: string;
    afdelingId?: string;
    jobCode?: string;
    search?: string;
    page: number;
    pageSize: number;
    user: User | null;
  }): Promise<{
    status: 'success' | 'error';
    message?: string;
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    data: RekapEmployeeRow[];
    summary: RekapSummaryStats;
  }> {
    const { startDate, endDate, afdelingId, jobCode, search, page, pageSize, user } = params;

    // 0. Server-Side Request with parameters
    const qParams = new URLSearchParams({
      action: 'rekap',
      start_date: startDate,
      end_date: endDate,
      page: String(page),
      page_size: String(pageSize),
    });
    if (afdelingId) qParams.append('afdeling_id', afdelingId);
    if (jobCode) qParams.append('job_code', jobCode);
    if (search) qParams.append('search', search);
    if (user?.id) qParams.append('user_id', String(user.id));

    // 0. Server-Side Request with parameters (only in Dev Vite server proxy)
    if (import.meta.env.DEV) {
      try {
        const serverRes = await fetch(`/api-proxy/api.php?${qParams.toString()}`);
        if (serverRes.status === 403) {
          return {
            status: 'error',
            message: '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.',
            total: 0,
            page,
            pageSize,
            totalPages: 0,
            data: [],
            summary: {
              totalEmployees: 0,
              totalK: 0,
              totalSakit: 0,
              totalCuti: 0,
              totalIzin: 0,
              totalMangkir: 0,
              achievementPercentage: 0,
            },
          };
        }
        if (serverRes.ok) {
          const json = await serverRes.json();
          if (json.status === 'success') {
            return {
              status: 'success',
              total: json.total,
              page: json.page,
              pageSize: json.page_size,
              totalPages: json.total_pages,
              data: json.data,
              summary: json.summary,
            };
          }
        }
      } catch {
        // Fallback
      }
    }

    // Authorization check fallback (TEST 8)
    if (user && user.role !== 'ADMIN') {
      const allowedAfdIds = (user.assigned_afdelings || []).map((a) => a.afdeling_id);
      if (afdelingId && !allowedAfdIds.includes(afdelingId)) {
        return {
          status: 'error',
          message: '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.',
          total: 0,
          page,
          pageSize,
          totalPages: 0,
          data: [],
          summary: {
            totalEmployees: 0,
            totalK: 0,
            totalSakit: 0,
            totalCuti: 0,
            totalIzin: 0,
            totalMangkir: 0,
            achievementPercentage: 0,
          },
        };
      }
    }

    // 1. Fetch employee list for scope
    let employeesRes: ApiResponse<Employee[]>;
    if (afdelingId) {
      employeesRes = await apiClient.getEmployees(afdelingId);
    } else if (user && user.role !== 'ADMIN') {
      // KRANI with no single afdeling selected gets all assigned afdelings (e.g. A + L)
      const allowedAfdIds = (user.assigned_afdelings || []).map((a) => a.afdeling_id);
      const allEmpRes = await apiClient.getEmployees();
      const filtered = (allEmpRes.data || []).filter((e) => allowedAfdIds.includes(e.afdeling_id));
      employeesRes = { status: 'success', total: filtered.length, data: filtered };
    } else {
      // ADMIN Global (1.739)
      employeesRes = await apiClient.getEmployees();
    }

    if (employeesRes.status !== 'success' || !employeesRes.data) {
      return {
        status: 'error',
        message: employeesRes.message || 'Gagal memuat master karyawan.',
        total: 0,
        page,
        pageSize,
        totalPages: 0,
        data: [],
        summary: {
          totalEmployees: 0,
          totalK: 0,
          totalSakit: 0,
          totalCuti: 0,
          totalIzin: 0,
          totalMangkir: 0,
          achievementPercentage: 0,
        },
      };
    }

    let scopedEmployees = employeesRes.data;

    // Filter by Job Code if specified
    if (jobCode) {
      scopedEmployees = scopedEmployees.filter((e) => e.job_code === jobCode);
    }

    // Filter by Search (Nama or NIK/Employee Code)
    if (search && search.trim() !== '') {
      const q = search.trim().toLowerCase();
      scopedEmployees = scopedEmployees.filter(
        (e) =>
          e.employee_name.toLowerCase().includes(q) ||
          e.employee_code.toLowerCase().includes(q) ||
          (e.job_code && e.job_code.toLowerCase().includes(q))
      );
    }

    // Calculate number of days in range
    const start = new Date(startDate);
    const end = new Date(endDate);
    const dayDiff = Math.max(1, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1);

    // 2. Fetch attendance records for range
    // Query dates in range
    const datesInRange: string[] = [];
    const cur = new Date(start);
    while (cur <= end) {
      datesInRange.push(cur.toISOString().split('T')[0]);
      cur.setDate(cur.getDate() + 1);
    }

    const attendanceRecordsMap = new Map<string, AttendanceRecord[]>();
    await Promise.all(
      datesInRange.map(async (d) => {
        try {
          const attRes = await apiClient.getAttendance(d, afdelingId);
          if (attRes.status === 'success' && attRes.data) {
            for (const r of attRes.data) {
              const list = attendanceRecordsMap.get(r.employee_id) || [];
              list.push(r);
              attendanceRecordsMap.set(r.employee_id, list);
            }
          }
        } catch {
          // Ignore
        }
      })
    );

    // 3. Aggregate each employee row following Android's K Rule
    let globalTotalK = 0;
    let globalTotalSakit = 0;
    let globalTotalCuti = 0;
    let globalTotalIzin = 0;
    let globalTotalMangkir = 0;

    const aggregatedRows: RekapEmployeeRow[] = scopedEmployees.map((e) => {
      const empAtts = attendanceRecordsMap.get(e.employee_code) || [];

      let S1 = 0;
      let S2 = 0;
      let C = 0;
      let M = 0;
      let P1 = 0;
      let P2 = 0;
      let H2 = 0;
      let CM = 0;
      let explicitK = 0;

      for (const att of empAtts) {
        if (att.status === 'S1') S1++;
        else if (att.status === 'S2') S2++;
        else if (att.status === 'C') C++;
        else if (att.status === 'M') M++;
        else if (att.status === 'P1') P1++;
        else if (att.status === 'P2') P2++;
        else if (att.status === 'H2') H2++;
        else if (att.status === 'CM') CM++;
        else if (att.status === 'K') explicitK++;
      }

      const totalNonK = S1 + S2 + C + M + P1 + P2 + H2 + CM;
      // ANDROID RULE 5: Any day without non-K attendance in the period is counted as K (Kerja/Hadir)!
      const unrecordedDays = Math.max(0, dayDiff - (totalNonK + explicitK));
      const totalK = explicitK + unrecordedDays;

      const totalSakit = S1 + S2;
      const totalCuti = C + CM;
      const totalIzin = P1 + P2 + H2;
      const totalMangkir = M;
      const totalInput = empAtts.length;

      const achievement = dayDiff > 0 ? Number(((totalK / dayDiff) * 100).toFixed(1)) : 100;

      globalTotalK += totalK;
      globalTotalSakit += totalSakit;
      globalTotalCuti += totalCuti;
      globalTotalIzin += totalIzin;
      globalTotalMangkir += totalMangkir;

      const empAttMap = new Map<string, string>();
      for (const att of empAtts) {
        empAttMap.set(att.date, att.status);
      }

      const daily_statuses: Record<string, string> = {};
      for (const d of datesInRange) {
        if (empAttMap.has(d)) {
          daily_statuses[d] = empAttMap.get(d)!;
        } else {
          const dt = new Date(d);
          if (dt.getDay() === 0) {
            daily_statuses[d] = 'L';
          } else {
            daily_statuses[d] = 'K';
          }
        }
      }

      return {
        employee_code: e.employee_code,
        employee_name: e.employee_name,
        job_code: e.job_code || '-',
        job_type: e.job_type || e.job_code || '-',
        afdeling_id: e.afdeling_id,
        gang_code: e.gang_code || undefined,
        mandor_code: e.gang_code || '-',
        company_code: 'EBL',
        status: e.status,
        daily_statuses,
        K: totalK,
        S1,
        S2,
        C,
        M,
        P1,
        P2,
        H2,
        CM,
        total_sakit: totalSakit,
        total_cuti: totalCuti,
        total_izin: totalIzin,
        total_mangkir: totalMangkir,
        total_days: dayDiff,
        total_input: totalInput,
        achievement,
      };
    });

    const totalEvaluatedDays = scopedEmployees.length * dayDiff;
    const globalAchievement =
      totalEvaluatedDays > 0 ? Number(((globalTotalK / totalEvaluatedDays) * 100).toFixed(1)) : 100;

    // 4. Server-Side Pagination Slice
    const totalCount = aggregatedRows.length;
    const totalPages = Math.ceil(totalCount / pageSize);
    const startIndex = (page - 1) * pageSize;
    const paginatedData = aggregatedRows.slice(startIndex, startIndex + pageSize);

    return {
      status: 'success',
      total: totalCount,
      page,
      pageSize,
      totalPages,
      data: paginatedData,
      summary: {
        totalEmployees: scopedEmployees.length,
        totalK: globalTotalK,
        totalSakit: globalTotalSakit,
        totalCuti: globalTotalCuti,
        totalIzin: globalTotalIzin,
        totalMangkir: globalTotalMangkir,
        achievementPercentage: globalAchievement,
      },
    };
  },

  /**
   * Detail Employee History
   */
  async getEmployeeDetail(
    employeeCode: string
  ): Promise<{
    status: 'success' | 'error';
    employee?: Employee;
    attendanceHistory?: AttendanceRecord[];
    stats?: {
      K: number;
      sakit: number;
      cuti: number;
      izin: number;
      mangkir: number;
    };
  }> {
    const empRes = await apiClient.getEmployees();
    if (empRes.status !== 'success' || !empRes.data) {
      return { status: 'error' };
    }
    const emp = empRes.data.find((e) => e.employee_code === employeeCode);
    if (!emp) return { status: 'error' };

    // Fetch attendance history for employee on recent dates
    const today = new Date().toISOString().split('T')[0];
    const attRes = await apiClient.getAttendance(today, emp.afdeling_id);
    const history = (attRes.data || []).filter((r) => r.employee_id === employeeCode);

    return {
      status: 'success',
      employee: emp,
      attendanceHistory: history,
      stats: {
        K: 1,
        sakit: 0,
        cuti: 0,
        izin: 0,
        mangkir: emp.mangkir_count,
      },
    };
  },

  /**
   * Surat Peringatan & Sanksi (letters table via backend API)
   */
  async getLetters(afdelingId?: string): Promise<ApiResponse<any[]>> {
    const res = await apiRequest<any[]>('get_letters', {
      afdeling_id: afdelingId || undefined,
    });
    if (res.status === 'success' && res.data) {
      return res;
    }
    // Return structured response with server status
    return res;
  },

  async saveLetter(letterData: Record<string, any>): Promise<ApiResponse<{ id: string }>> {
    const formData = new FormData();
    Object.entries(letterData).forEach(([k, v]) => {
      formData.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));
    });
    return apiRequest<{ id: string }>('save_letter', undefined, {
      method: 'POST',
      body: formData,
    });
  },

  /**
   * Monitoring Mangkir Module (Phase D)
   * Fetches live aggregated mangkir candidates from database
   */
  async getMangkirMonitoring(afdelingId?: string): Promise<ApiResponse<any[]>> {
    // Call live server endpoint
    const res = await apiRequest<any[]>('get_mangkir_monitoring', {
      afdeling_id: afdelingId || undefined,
    });

    if (res.status === 'success' && res.data && res.data.length > 0) {
      return res;
    }

    // Fallback: If action is not yet registered in api.php, aggregate from active employees and real attendance
    const empRes = await apiClient.getEmployees(afdelingId);
    if (empRes.status === 'success' && empRes.data) {
      const candidates = empRes.data
        .filter((e) => Boolean(e.active) && Number(e.mangkir_count || 0) > 0)
        .map((emp) => {
          const count = Number(emp.mangkir_count || 0);
          let spRec: 'SP1' | 'SP2' | 'PHK' | 'NORMAL' = 'NORMAL';
          if (count >= 5) spRec = 'PHK';
          else if (count >= 4) spRec = 'SP2';
          else if (count >= 2) spRec = 'SP1';

          return {
            employee: emp,
            employee_code: emp.employee_code,
            employee_name: emp.employee_name,
            afdeling_id: emp.afdeling_id,
            job_code: emp.job_code || '-',
            mangkir_count: count,
            sp_recommendation: spRec,
          };
        });

      return {
        status: 'success',
        total: candidates.length,
        data: candidates,
      };
    }

    return res;
  },
};
