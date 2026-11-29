/**
 * Diagnostic Tracker for e-Absensi Authentication Lifecycle
 * Safe, zero-leak (no password, token, or full sensitive payload)
 */

export interface DiagnosticLog {
  timestamp: string;
  stage:
    | 'LOGIN_REQUEST_SENT'
    | 'LOGIN_HTTP_STATUS'
    | 'LOGIN_RESPONSE_PARSED'
    | 'USER_NORMALIZATION_RESULT'
    | 'AUTH_STATE_UPDATED'
    | 'SESSION_REHYDRATED'
    | 'ROUTE_GUARD_DECISION';
  success: boolean;
  details: string;
}

const DIAGNOSTIC_KEY = 'eabsensi_auth_diagnostics';
const listeners = new Set<(logs: DiagnosticLog[]) => void>();

export const authDiagnostics = {
  getLogs(): DiagnosticLog[] {
    try {
      const data = sessionStorage.getItem(DIAGNOSTIC_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  record(stage: DiagnosticLog['stage'], success: boolean, details: string): void {
    const log: DiagnosticLog = {
      timestamp: new Date().toLocaleTimeString(),
      stage,
      success,
      details,
    };
    try {
      const current = this.getLogs();
      const updated = [...current.slice(-15), log];
      sessionStorage.setItem(DIAGNOSTIC_KEY, JSON.stringify(updated));
      listeners.forEach((fn) => fn(updated));
    } catch {
      // ignore
    }
    // Safe console logging for browser devtools
    console.log(`[AUTH-DIAGNOSTIC] [${log.timestamp}] [${stage}] ${success ? 'OK' : 'FAIL'} - ${details}`);
  },

  subscribe(fn: (logs: DiagnosticLog[]) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  clear(): void {
    try {
      sessionStorage.removeItem(DIAGNOSTIC_KEY);
      listeners.forEach((fn) => fn([]));
    } catch {
      // ignore
    }
  },
};
