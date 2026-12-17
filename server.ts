import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  HttpError,
  KpiServerStore,
  type StoredUserRecord,
  toPublicUser,
  verifySessionToken,
} from './server/authStore.ts';
import type { Quarter } from './src/types/kpi.ts';

interface AuthenticatedRequest extends Request {
  authUser?: StoredUserRecord;
}

function resolveServerPort(): number {
  const envPort = Number(process.env.PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  return 3000;
}

const PORT = resolveServerPort();
const store = new KpiServerStore({ persistToDisk: !process.env.KPI_TEST_NO_LISTEN });

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Sesi login diperlukan.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk ulang.' });
    return;
  }
  const user = store.getUserById(payload.uid);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak ditemukan atau sudah dinonaktifkan.' });
    return;
  }
  req.authUser = user;
  next();
}

function handleRouteError(err: unknown, res: Response): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/status', (_req, res) => {
    res.json(store.getAuthStatus());
  });

  app.post('/api/auth/claim-master', (req, res) => {
    try {
      const body = req.body ?? {};
      const result = store.claimHrMaster({
        displayName: String(body.displayName || 'HR Master'),
        username: String(body.username || 'hr'),
        password: String(body.password || ''),
      });
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const body = req.body ?? {};
      const result = store.login(
        String(body.username || ''),
        String(body.password || '')
      );
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: toPublicUser(req.authUser!) });
  });

  app.get('/api/kpi/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      res.json(store.getScopedBootstrap(req.authUser!));
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.put('/api/kpi/assessments/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const updated = store.saveAssessment(
        req.authUser!,
        String(req.params.id || ''),
        req.body ?? {}
      );
      res.json({ assessment: updated });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/kpi/company-achievement', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body ?? {};
      const quarter = String(body.quarter || 'Q4') as Quarter;
      const pct = Number(body.companyActualPct);
      if (!['Q1', 'Q2', 'Q3', 'Q4'].includes(quarter) || !Number.isFinite(pct)) {
        throw new HttpError(400, 'Parameter kuartal atau persentase tidak valid.');
      }
      const assessments = store.syncCompanyAchievement(req.authUser!, quarter, pct);
      res.json({ assessments });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/kpi/worklogs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.addWorkLog(req.authUser!, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.patch(
    '/api/kpi/worklogs/:id/verification',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body ?? {};
        const workLog = store.verifyWorkLog(
          req.authUser!,
          String(req.params.id || ''),
          body.verificationStatus
        );
        res.json({ workLog });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.delete('/api/kpi/worklogs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.deleteWorkLog(req.authUser!, String(req.params.id || ''));
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/kpi/placement-deals', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.addPlacementDeal(req.authUser!, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.put('/api/kpi/placement-deals/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.updatePlacementDeal(
        req.authUser!,
        String(req.params.id || ''),
        req.body ?? {}
      );
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.patch(
    '/api/kpi/placement-deals/:id/verification',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body ?? {};
        const placementDeal = store.verifyPlacementDeal(
          req.authUser!,
          String(req.params.id || ''),
          body.verificationStatus
        );
        res.json({ placementDeal });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.delete('/api/kpi/placement-deals/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.deletePlacementDeal(
        req.authUser!,
        String(req.params.id || '')
      );
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get(
    '/api/kpi/placement-deals/export-xlsx',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const quarterRaw = String(req.query.quarter || 'Q4') as Quarter;
        if (!['Q1', 'Q2', 'Q3', 'Q4'].includes(quarterRaw)) {
          throw new HttpError(400, 'Parameter kuartal tidak valid.');
        }
        const employeeId =
          typeof req.query.employeeId === 'string' && req.query.employeeId.trim()
            ? req.query.employeeId.trim()
            : undefined;
        const { filename, buffer } = await store.exportPlacementExcel(req.authUser!, {
          quarter: quarterRaw,
          employeeId,
        });
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename.replace(/"/g, '')}"`
        );
        res.send(buffer);
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.post(
    '/api/kpi/placement-prior-renewals',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = store.addPriorYearRenewal(req.authUser!, req.body ?? {});
        res.status(201).json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.delete(
    '/api/kpi/placement-prior-renewals/:id',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = store.deletePriorYearRenewal(
          req.authUser!,
          String(req.params.id || '')
        );
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.put(
    '/api/kpi/placement-prior-renewals/baseline',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = store.setPriorYearBaselineOverride(req.authUser!, req.body ?? {});
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.put(
    '/api/kpi/attendance/:employeeId',
    requireAuth,
    (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body ?? {};
        const quarter = String(body.quarter || 'Q4') as Quarter;
        if (!['Q1', 'Q2', 'Q3', 'Q4'].includes(quarter) || !body.detail) {
          throw new HttpError(400, 'Data kehadiran kuartalan tidak lengkap.');
        }
        const assessment = store.updateHrAttendanceDetail(
          req.authUser!,
          String(req.params.employeeId || ''),
          quarter,
          body.detail
        );
        res.json({ assessment });
      } catch (err) {
        handleRouteError(err, res);
      }
    }
  );

  app.post('/api/kpi/attendance/policy', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body ?? {};
      const quarter = String(body.quarter || 'Q4') as Quarter;
      const policyMode = body.policyMode;
      if (
        !['Q1', 'Q2', 'Q3', 'Q4'].includes(quarter) ||
        (policyMode !== 'fair_excused' && policyMode !== 'physical_strict')
      ) {
        throw new HttpError(400, 'Mode kebijakan absensi tidak valid.');
      }
      const assessments = store.updateQuarterPolicyMode(
        req.authUser!,
        quarter,
        policyMode
      );
      res.json({ assessments });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/kpi/employees', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const result = store.createEmployee(req.authUser!, req.body ?? {});
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.put('/api/kpi/divisions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const divBody = req.body ?? {};
      const result = store.saveDivisionTemplate(req.authUser!, {
        ...divBody,
        id: String(req.params.id || ''),
      });
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  // HR Master Account & Access Management
  app.get('/api/admin/users', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const users = store.listUsers(req.authUser!);
      res.json({ users });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/admin/users', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const user = store.createUserAccount(req.authUser!, req.body ?? {});
      res.status(201).json({ user });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.patch('/api/admin/users/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const user = store.updateUserAccount(
        req.authUser!,
        String(req.params.id || ''),
        req.body ?? {}
      );
      res.json({ user });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        },
        appType: 'spa',
      })
    );
    app.use((req, res, next) => {
      vitePromise
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KPI Pulse server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VITEST === undefined && !process.env.KPI_TEST_NO_LISTEN) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
