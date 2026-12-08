import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { uwsaeRunner } from '../audit-engine/auditRunner.ts';
import { listAuditHistory, loadAuditReport, saveAuditReport } from '../audit-engine/historyStore.ts';
import {
  exportAuditAsCsv,
  exportAuditAsHtml,
  exportAuditAsJson,
  exportAuditAsPdfBuffer,
} from '../audit-engine/reportExporter.ts';
import { type AuditDimensionId, type AuditEnvironment, UWSAE_DIMENSION_WEIGHTS } from '../audit-engine/types.ts';

interface AuthSessionReq extends Request {
  authSession?: {
    memberId: string;
    role: string;
    isOwnerSession?: boolean;
  };
}

export interface UwsaeRuntimeProbe {
  ok: boolean;
  queryMs: number;
  ordersCount: number;
  stateVersion: number;
  wsClients: number;
}

export function createUwsaeRouter(options: {
  repoRoot: string;
  defaultPort: number;
  getRuntimeProbe?: () => UwsaeRuntimeProbe;
}) {
  const router = express.Router();
  const repoRoot = path.resolve(options.repoRoot);

  const requireManagerOrOwner = (req: Request, res: Response): boolean => {
    const sess = (req as AuthSessionReq).authSession;
    if (!sess) {
      res.status(401).json({ error: 'Sesi login diperlukan untuk mengakses UWSAE.', code: 'UNAUTHORIZED' });
      return false;
    }
    if (sess.role !== 'OWNER' && sess.role !== 'ADMIN' && !sess.isOwnerSession) {
      res.status(403).json({
        error: 'Akses UWSAE Enterprise Audit Engine hanya untuk Owner dan Admin.',
        code: 'FORBIDDEN',
      });
      return false;
    }
    return true;
  };

  router.get('/status', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    res.json(uwsaeRunner.getJobState());
  });

  router.get('/latency-check', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    const mem = process.memoryUsage();
    const probe = options.getRuntimeProbe?.() ?? {
      ok: true,
      queryMs: 0,
      ordersCount: 0,
      stateVersion: 0,
      wsClients: 0,
    };
    res.json({
      ok: probe.ok,
      timestamp: Date.now(),
      dbQueryMs: probe.queryMs,
      ordersCount: probe.ordersCount,
      stateVersion: probe.stateVersion,
      wsClients: probe.wsClients,
      uptimeSeconds: Math.round(process.uptime()),
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
    });
  });

  router.get('/history', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    res.json({
      history: listAuditHistory(repoRoot),
      dimensions: UWSAE_DIMENSION_WEIGHTS,
      defaultTargetPath: repoRoot,
      defaultTargetUrl: `http://127.0.0.1:${options.defaultPort}`,
    });
  });

  router.get('/reports/:auditId', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    const requested = req.params.auditId;
    if (requested === 'latest') {
      const history = listAuditHistory(repoRoot);
      if (history.length === 0) {
        res.json({ report: null });
        return;
      }
      const report = loadAuditReport(repoRoot, history[0].auditId);
      res.json({ report });
      return;
    }
    const report = loadAuditReport(repoRoot, requested);
    if (!report) {
      res.status(404).json({ error: 'Laporan audit tidak ditemukan.', code: 'NOT_FOUND' });
      return;
    }
    res.json({ report });
  });

  router.get('/reports/:auditId/export', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    const format = String(req.query.format ?? 'json').toLowerCase();
    const report = loadAuditReport(repoRoot, req.params.auditId);
    if (!report) {
      res.status(404).json({ error: 'Laporan audit tidak ditemukan.', code: 'NOT_FOUND' });
      return;
    }

    const baseName = `uwsae-report-${report.auditId}`;
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.csv"`);
      res.send(exportAuditAsCsv(report));
      return;
    }
    if (format === 'html') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.html"`);
      res.send(exportAuditAsHtml(report));
      return;
    }
    if (format === 'pdf') {
      const pdfBuf = exportAuditAsPdfBuffer(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
      res.send(pdfBuf);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.json"`);
    res.send(exportAuditAsJson(report));
  });

  router.post('/run', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    const current = uwsaeRunner.getJobState();
    if (current.status === 'RUNNING' || current.status === 'PAUSED') {
      res.status(409).json({
        error: 'Audit sedang berjalan. Gunakan kontrol Pause, Resume, atau Stop.',
        job: current,
      });
      return;
    }

    const body = (req.body as {
      targetPath?: string;
      targetUrl?: string;
      environment?: AuditEnvironment;
      modules?: AuditDimensionId[];
      captureScreenshots?: boolean;
      allowLoadTestOnProduction?: boolean;
      retestOfAuditId?: string;
      skipSubprocessTest?: boolean;
      skipSubprocessLint?: boolean;
    }) ?? {};

    const candidatePath = body.targetPath ? path.resolve(body.targetPath) : repoRoot;
    if (!fs.existsSync(candidatePath)) {
      res.status(400).json({ error: `Path repositori tidak ditemukan: ${candidatePath}` });
      return;
    }

    const environment: AuditEnvironment =
      body.environment === 'staging' || body.environment === 'production' ? body.environment : 'local';
    const targetUrl =
      typeof body.targetUrl === 'string' && body.targetUrl.trim()
        ? body.targetUrl.trim()
        : `http://127.0.0.1:${options.defaultPort}`;

    const actorId = (req as AuthSessionReq).authSession?.memberId ?? 'OWNER';

    // Start asynchronously so client receives immediate 202 and polls /status
    void uwsaeRunner
      .executeAudit(
        {
          targetPath: candidatePath,
          targetUrl,
          environment,
          modules: body.modules,
          captureScreenshots: body.captureScreenshots ?? false,
          allowLoadTestOnProduction: Boolean(body.allowLoadTestOnProduction),
          retestOfAuditId: body.retestOfAuditId,
          triggeredBy: actorId,
        },
        {
          persistHistory: true,
          historyRoot: repoRoot,
          skipSubprocessTest: body.skipSubprocessTest ?? false,
          skipSubprocessLint: body.skipSubprocessLint ?? false,
        }
      )
      .catch(() => undefined);

    res.status(202).json({
      ok: true,
      job: uwsaeRunner.getJobState(),
    });
  });

  router.post('/pause', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    res.json(uwsaeRunner.pause());
  });

  router.post('/resume', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    res.json(uwsaeRunner.resume());
  });

  router.post('/stop', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    res.json(uwsaeRunner.stop());
  });

  router.post('/findings/:auditId/:findingId/resolve', (req, res) => {
    if (!requireManagerOrOwner(req, res)) return;
    const report = loadAuditReport(repoRoot, req.params.auditId);
    if (!report) {
      res.status(404).json({ error: 'Laporan audit tidak ditemukan.' });
      return;
    }
    const target = report.findings.find((f) => f.findingId === req.params.findingId);
    if (!target) {
      res.status(404).json({ error: 'Temuan audit tidak ditemukan.' });
      return;
    }
    const { resolved } = (req.body as { resolved?: boolean }) ?? {};
    target.remediationStatus = resolved === false ? 'UNRESOLVED' : 'RESOLVED';
    saveAuditReport(repoRoot, report);
    res.json({ ok: true, report });
  });

  return router;
}
