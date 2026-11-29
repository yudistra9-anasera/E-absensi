import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import dns from 'node:dns';
import https from 'node:https';
import path from 'path';
import { defineConfig, Plugin } from 'vite';

const EBL_HOST = 'eabsensiebl.com';
const EBL_ORIGIN_IP = '203.175.9.140';

const eblHttpsAgent = new https.Agent({
  keepAlive: true,
  rejectUnauthorized: false,
  lookup: (hostname, options, callback) => {
    const opts = typeof options === 'function' ? {} : options || {};
    const cb = typeof options === 'function' ? options : callback;
    dns.lookup(hostname, opts, (err, address, family) => {
      if (!err && address) {
        return (cb as any)(null, address, family);
      }
      if (hostname === EBL_HOST) {
        if ((opts as dns.LookupAllOptions).all) {
          return (cb as any)(null, [{ address: EBL_ORIGIN_IP, family: 4 }]);
        }
        return (cb as any)(null, EBL_ORIGIN_IP, 4);
      }
      return (cb as any)(err, address, family);
    });
  },
});

function fetchLiveJson(urlStr: string): Promise<any> {
  return new Promise((resolve, reject) => {
    https
      .get(urlStr, { agent: eblHttpsAgent, timeout: 10000 }, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on('error', reject);
  });
}

function rekapServerPlugin(): Plugin {
  let cachedEmps: any[] | null = null;

  return {
    name: 'rekap-server-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          const url = new URL(req.url || '', 'http://localhost:3000');
          if (
            (url.pathname === '/api-proxy/api.php' || url.pathname === '/api/rekap') &&
            url.searchParams.get('action') === 'rekap'
          ) {
            const userId = Number(url.searchParams.get('user_id') || 0);
            const afdelingId = (url.searchParams.get('afdeling_id') || '').trim();
            const startDate = url.searchParams.get('start_date') || '2026-10-08';
            const endDate = url.searchParams.get('end_date') || startDate;
            const search = (url.searchParams.get('search') || '').trim().toLowerCase();
            const jobCode = (url.searchParams.get('job_code') || '').trim();
            const page = Math.max(1, Number(url.searchParams.get('page') || 1));
            const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get('page_size') || 25)));

            // 1. Authorization check for KRANI users (e.g. User 2 INEXS has AFD A and L)
            const KRANI_ASSIGNMENTS: Record<number, string[]> = {
              2: ['A', 'L'],
              3: ['B', 'E'],
              4: ['C', 'N', 'LC'],
              5: ['D', 'F'],
              6: ['G', 'H'],
              7: ['I', 'K'],
              8: ['J', 'M'],
              9: ['TTL', 'THJ', 'AAP'],
              10: ['NR', 'LA & TANKOS', 'TANKOS ON'],
              11: ['RND', 'HRGA', 'SURVEY', 'KRANI AFD'],
              12: ['INFRA', 'SUPIR TANKOS'],
              13: ['SATPAM'],
              14: ['WS'],
            };

            let allowedAfds: string[] | null = null; // null means all
            if (userId > 1 && KRANI_ASSIGNMENTS[userId]) {
              const myAfds = KRANI_ASSIGNMENTS[userId];
              if (afdelingId && !myAfds.includes(afdelingId)) {
                res.statusCode = 403;
                res.setHeader('Content-Type', 'application/json');
                res.end(
                  JSON.stringify({
                    status: 'error',
                    code: 403,
                    message: '403 Akses Ditolak: Anda tidak memiliki wewenang untuk Afdeling ini.',
                  })
                );
                return;
              }
              allowedAfds = afdelingId ? [afdelingId] : myAfds;
            } else if (afdelingId) {
              allowedAfds = [afdelingId];
            }

            // 2. Fetch master employees if not cached
            if (!cachedEmps) {
              const empJson = await fetchLiveJson('https://eabsensiebl.com/api/api.php?action=get_employees');
              cachedEmps = empJson.data || [];
            }

            let filteredEmps = cachedEmps || [];
            if (allowedAfds) {
              filteredEmps = filteredEmps.filter((e) => allowedAfds!.includes(e.afdeling_id));
            }
            if (jobCode) {
              filteredEmps = filteredEmps.filter((e) => e.job_code === jobCode);
            }
            if (search) {
              filteredEmps = filteredEmps.filter(
                (e) =>
                  (e.employee_name && e.employee_name.toLowerCase().includes(search)) ||
                  (e.employee_code && e.employee_code.toLowerCase().includes(search)) ||
                  (e.job_code && e.job_code.toLowerCase().includes(search))
              );
            }

            // 3. Fetch attendance in date range
            const dStart = new Date(startDate);
            const dEnd = new Date(endDate);
            const dayDiff = Math.max(1, Math.round((dEnd.getTime() - dStart.getTime()) / (1000 * 60 * 60 * 24)) + 1);

            const attendanceMap = new Map<string, any[]>();
            const curDate = new Date(dStart);
            while (curDate <= dEnd) {
              const dStr = curDate.toISOString().split('T')[0];
              try {
                const attJson = await fetchLiveJson(
                  `https://eabsensiebl.com/api/api.php?action=get_attendance&date=${dStr}`
                );
                if (attJson.status === 'success' && attJson.data) {
                  for (const r of attJson.data) {
                    const list = attendanceMap.get(r.employee_id) || [];
                    list.push(r);
                    attendanceMap.set(r.employee_id, list);
                  }
                }
              } catch {}
              curDate.setDate(curDate.getDate() + 1);
            }

            // 4. Calculate K, S1, S2, C, M, P1, P2, H2, CM using Rule K
            let globalTotalK = 0;
            let globalTotalSakit = 0;
            let globalTotalCuti = 0;
            let globalTotalIzin = 0;
            let globalTotalMangkir = 0;

            const allRows = filteredEmps.map((e) => {
              const records = attendanceMap.get(e.employee_code) || [];
              let explicitK = 0;
              let S1 = 0, S2 = 0, C = 0, M = 0, P1 = 0, P2 = 0, H2 = 0, CM = 0;

              for (const r of records) {
                if (r.status === 'K') explicitK++;
                else if (r.status === 'S1') S1++;
                else if (r.status === 'S2') S2++;
                else if (r.status === 'C') C++;
                else if (r.status === 'M') M++;
                else if (r.status === 'P1') P1++;
                else if (r.status === 'P2') P2++;
                else if (r.status === 'H2') H2++;
                else if (r.status === 'CM') CM++;
              }

              const nonK = S1 + S2 + C + M + P1 + P2 + H2 + CM;
              const unrecorded = Math.max(0, dayDiff - (nonK + explicitK));
              const totalK = explicitK + unrecorded;

              const totalSakit = S1 + S2;
              const totalCuti = C + CM;
              const totalIzin = P1 + P2 + H2;
              const totalMangkir = M;
              const achievement = dayDiff > 0 ? Number(((totalK / dayDiff) * 100).toFixed(1)) : 100;

              globalTotalK += totalK;
              globalTotalSakit += totalSakit;
              globalTotalCuti += totalCuti;
              globalTotalIzin += totalIzin;
              globalTotalMangkir += totalMangkir;

              return {
                employee_code: e.employee_code,
                employee_name: e.employee_name,
                job_code: e.job_code || '-',
                afdeling_id: e.afdeling_id,
                status: e.status,
                K: totalK,
                S1, S2, C, M, P1, P2, H2, CM,
                total_sakit: totalSakit,
                total_cuti: totalCuti,
                total_izin: totalIzin,
                total_mangkir: totalMangkir,
                total_days: dayDiff,
                total_input: records.length,
                achievement,
              };
            });

            // 5. Server-Side Pagination Slice
            const totalRows = allRows.length;
            const totalPages = Math.ceil(totalRows / pageSize);
            const offset = (page - 1) * pageSize;
            const paginatedRows = allRows.slice(offset, offset + pageSize);

            const totalDaysAll = filteredEmps.length * dayDiff;
            const achievementPct = totalDaysAll > 0 ? Number(((globalTotalK / totalDaysAll) * 100).toFixed(1)) : 100;

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                status: 'success',
                total: totalRows,
                page,
                page_size: pageSize,
                total_pages: totalPages,
                start_date: startDate,
                end_date: endDate,
                data: paginatedRows,
                summary: {
                  totalEmployees: filteredEmps.length,
                  totalK: globalTotalK,
                  totalSakit: globalTotalSakit,
                  totalCuti: globalTotalCuti,
                  totalIzin: globalTotalIzin,
                  totalMangkir: globalTotalMangkir,
                  achievementPercentage: achievementPct,
                },
              })
            );
            return;
          }
        } catch (e: any) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ status: 'error', message: e?.message || 'Server error' }));
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    base: '/',
    plugins: [react(), tailwindcss(), rekapServerPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api-proxy': {
          target: 'https://eabsensiebl.com/api',
          changeOrigin: true,
          secure: false,
          agent: eblHttpsAgent,
          rewrite: (path) => path.replace(/^\/api-proxy/, ''),
        },
      },
    },
  };
});
