import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileCode2,
  Gauge,
  History,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Wifi,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  AuditDimensionId,
  AuditEnvironment,
  AuditExecutionLog,
  AuditExecutionStatus,
  AuditFinding,
  AuditHistorySummary,
  AuditReport,
  DimensionWeightConfig,
  RiskCategory,
} from '../../audit-engine/types';
import { PaginationBar } from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';

type DashboardTab =
  | 'overview'
  | 'live_latency'
  | 'modules'
  | 'execution'
  | 'findings'
  | 'performance'
  | 'compatibility'
  | 'intelligence'
  | 'history';

interface LatencyProbeSample {
  id: number;
  timestamp: number;
  healthRttMs: number;
  apiRttMs: number;
  dbQueryMs: number;
  wsClients: number;
  ordersCount: number;
  stateVersion: number;
  heapUsedMb: number;
  rssMb: number;
  uptimeSeconds: number;
  ok: boolean;
  httpStatus: number;
  error?: string;
}

interface ActiveJobSnapshot {
  jobId: string | null;
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'STOPPED' | 'COMPLETED' | 'ERROR';
  progressPercent: number;
  currentPhase: string;
  logs: AuditExecutionLog[];
  latestReportId: string | null;
  error?: string;
}

const STATUS_STYLE: Record<AuditExecutionStatus, { label: string; cls: string }> = {
  PASS: { label: 'PASS', cls: 'text-emerald-400 border-emerald-500/30 bg-emerald-950/50' },
  FAIL: { label: 'FAIL', cls: 'text-rose-400 border-rose-500/30 bg-rose-950/50' },
  WARNING: { label: 'WARNING', cls: 'text-amber-300 border-amber-500/30 bg-amber-950/50' },
  BLOCKED: { label: 'BLOCKED', cls: 'text-orange-300 border-orange-500/30 bg-orange-950/50' },
  NOT_TESTED: { label: 'NOT TESTED', cls: 'text-slate-300 border-slate-600/50 bg-slate-800/70' },
  NOT_APPLICABLE: { label: 'N/A', cls: 'text-slate-400 border-slate-700 bg-slate-900' },
};

const RISK_STYLE: Record<RiskCategory, string> = {
  CRITICAL: 'text-rose-300 border-rose-500/40 bg-rose-950/70',
  HIGH: 'text-orange-300 border-orange-500/40 bg-orange-950/60',
  MEDIUM: 'text-amber-300 border-amber-500/40 bg-amber-950/50',
  LOW: 'text-sky-300 border-sky-500/40 bg-sky-950/50',
};

const TAB_ITEMS: { id: DashboardTab; label: string }[] = [
  { id: 'overview', label: 'Executive Overview' },
  { id: 'live_latency', label: 'Live & Cek Latency' },
  { id: 'modules', label: 'Module Explorer' },
  { id: 'execution', label: 'Execution Center' },
  { id: 'findings', label: 'Findings & Risks' },
  { id: 'performance', label: 'Performance' },
  { id: 'compatibility', label: 'A11y & Compatibility' },
  { id: 'intelligence', label: 'Intelligence & 18-Report' },
  { id: 'history', label: 'Audit History' },
];

export const SystemAuditEngineScreen: React.FC = () => {
  const { authToken, connectionStatus, firestoreSyncStatus, isManager, lastSyncedAt, serverUrl, showToast } = useReShoes();

  const rootApiBase = useMemo(() => (serverUrl || '').trim().replace(/\/+$/, ''), [serverUrl]);

  const apiBase = useMemo(() => {
    return rootApiBase ? `${rootApiBase}/api/uwsae` : '/api/uwsae';
  }, [rootApiBase]);

  const authHeaders = useMemo(
    (): Record<string, string> => (authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    [authToken]
  );

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<ActiveJobSnapshot>({
    jobId: null,
    status: 'IDLE',
    progressPercent: 0,
    currentPhase: 'Idle',
    logs: [],
    latestReportId: null,
  });
  const [history, setHistory] = useState<AuditHistorySummary[]>([]);
  const [dimensionsMeta, setDimensionsMeta] = useState<DimensionWeightConfig[]>([]);
  const [report, setReport] = useState<AuditReport | null>(null);

  // Run Config
  const [targetPath, setTargetPath] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [environment, setEnvironment] = useState<AuditEnvironment>('local');
  const [captureScreenshots, setCaptureScreenshots] = useState(true);

  // Filters & expand state
  const [findingFilter, setFindingFilter] = useState<'ALL' | 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'RESOLVED' | 'UNRESOLVED'>('ALL');
  const [expandedFindingIds, setExpandedFindingIds] = useState<Record<string, boolean>>({});
  const [selectedIntelDim, setSelectedIntelDim] = useState<AuditDimensionId>('functional_integrity');
  const [intelSubTab, setIntelSubTab] = useState<'AI_DIM' | 'REPORT_18'>('AI_DIM');
  const [execSubTab, setExecSubTab] = useState<'CONFIG_LOGS' | 'TESTS'>('CONFIG_LOGS');
  const [latencyPage, setLatencyPage] = useState(1);
  const [modulePage, setModulePage] = useState(1);
  const [logPage, setLogPage] = useState(1);
  const [testPage, setTestPage] = useState(1);
  const [findingPage, setFindingPage] = useState(1);
  const [reportSecPage, setReportSecPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [testDimFilter, setTestDimFilter] = useState<'ALL' | AuditDimensionId>('ALL');
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  // Live & Latency Checker State
  const [latencySamples, setLatencySamples] = useState<LatencyProbeSample[]>([]);
  const [isProbingLatency, setIsProbingLatency] = useState(false);
  const [isLiveMonitorOn, setIsLiveMonitorOn] = useState(false);
  const [liveIntervalMs, setLiveIntervalMs] = useState<3000 | 5000 | 10000>(3000);

  const runLatencyProbe = useCallback(async () => {
    if (!authToken) return;
    setIsProbingLatency(true);
    const id = Date.now();
    try {
      const healthStart = performance.now();
      const healthRes = await fetch(`${rootApiBase}/api/health`, { cache: 'no-store' });
      const healthRttMs = Math.round((performance.now() - healthStart) * 10) / 10;

      const probeStart = performance.now();
      const probeRes = await fetch(`${apiBase}/latency-check`, {
        headers: authHeaders,
        cache: 'no-store',
      });
      const apiRttMs = Math.round((performance.now() - probeStart) * 10) / 10;

      if (!probeRes.ok) {
        setLatencySamples((prev) => [
          ...prev.slice(-29),
          {
            id,
            timestamp: id,
            healthRttMs,
            apiRttMs,
            dbQueryMs: 0,
            wsClients: 0,
            ordersCount: 0,
            stateVersion: 0,
            heapUsedMb: 0,
            rssMb: 0,
            uptimeSeconds: 0,
            ok: false,
            httpStatus: probeRes.status,
            error: `HTTP ${probeRes.status}`,
          },
        ]);
        return;
      }

      const data = (await probeRes.json()) as {
        ok: boolean;
        dbQueryMs: number;
        ordersCount: number;
        stateVersion: number;
        wsClients: number;
        uptimeSeconds: number;
        heapUsedMb: number;
        rssMb: number;
      };

      setLatencySamples((prev) => [
        ...prev.slice(-29),
        {
          id,
          timestamp: id,
          healthRttMs,
          apiRttMs,
          dbQueryMs: data.dbQueryMs ?? 0,
          wsClients: data.wsClients ?? 0,
          ordersCount: data.ordersCount ?? 0,
          stateVersion: data.stateVersion ?? 0,
          heapUsedMb: data.heapUsedMb ?? 0,
          rssMb: data.rssMb ?? 0,
          uptimeSeconds: data.uptimeSeconds ?? 0,
          ok: Boolean(healthRes.ok && data.ok),
          httpStatus: probeRes.status,
        },
      ]);
    } catch (err: unknown) {
      setLatencySamples((prev) => [
        ...prev.slice(-29),
        {
          id,
          timestamp: id,
          healthRttMs: 0,
          apiRttMs: 0,
          dbQueryMs: 0,
          wsClients: 0,
          ordersCount: 0,
          stateVersion: 0,
          heapUsedMb: 0,
          rssMb: 0,
          uptimeSeconds: 0,
          ok: false,
          httpStatus: 0,
          error: err instanceof Error ? err.message : 'Koneksi gagal',
        },
      ]);
    } finally {
      setIsProbingLatency(false);
    }
  }, [apiBase, authHeaders, authToken, rootApiBase]);

  useEffect(() => {
    if (!isLiveMonitorOn || activeTab !== 'live_latency') return;
    void runLatencyProbe();
    const timer = setInterval(() => {
      void runLatencyProbe();
    }, liveIntervalMs);
    return () => clearInterval(timer);
  }, [activeTab, isLiveMonitorOn, liveIntervalMs, runLatencyProbe]);

  const loadHistoryAndLatest = useCallback(async () => {
    if (!authToken) return;
    try {
      const [histRes, latestRes, statusRes] = await Promise.all([
        fetch(`${apiBase}/history`, { headers: authHeaders }),
        fetch(`${apiBase}/reports/latest`, { headers: authHeaders }),
        fetch(`${apiBase}/status`, { headers: authHeaders }),
      ]);
      if (histRes.ok) {
        const histJson = (await histRes.json()) as {
          history: AuditHistorySummary[];
          dimensions: DimensionWeightConfig[];
          defaultTargetPath: string;
          defaultTargetUrl: string;
        };
        setHistory(histJson.history ?? []);
        setDimensionsMeta(histJson.dimensions ?? []);
        setTargetPath((prev) => prev || histJson.defaultTargetPath || '.');
        setTargetUrl((prev) => prev || histJson.defaultTargetUrl || '');
      }
      if (latestRes.ok) {
        const latestJson = (await latestRes.json()) as { report: AuditReport | null };
        if (latestJson.report) {
          setReport(latestJson.report);
        }
      }
      if (statusRes.ok) {
        const st = (await statusRes.json()) as ActiveJobSnapshot;
        setJob(st);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [apiBase, authHeaders, authToken]);

  useEffect(() => {
    if (!authToken) return;
    let cancelled = false;
    const run = async () => {
      await loadHistoryAndLatest();
      if (cancelled) return;
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [authToken, loadHistoryAndLatest]);

  // Poll execution status while RUNNING or PAUSED
  useEffect(() => {
    if (job.status !== 'RUNNING' && job.status !== 'PAUSED') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${apiBase}/status`, { headers: authHeaders });
        if (!res.ok) return;
        const nextJob = (await res.json()) as ActiveJobSnapshot;
        setJob(nextJob);
        if (nextJob.status === 'COMPLETED' && nextJob.latestReportId) {
          await loadHistoryAndLatest();
          showToast('Audit UWSAE selesai dijalankan.', 'success');
        } else if (nextJob.status === 'ERROR') {
          showToast(nextJob.error ?? 'Audit gagal dijalankan.', 'error');
        }
      } catch {
        // Ignore poll blip
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [apiBase, authHeaders, job.status, loadHistoryAndLatest, showToast]);

  const startAudit = async (opts?: { modules?: AuditDimensionId[]; retestOfAuditId?: string }) => {
    try {
      const res = await fetch(`${apiBase}/run`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetPath: targetPath.trim() || undefined,
          targetUrl: targetUrl.trim() || undefined,
          environment,
          captureScreenshots,
          modules: opts?.modules,
          retestOfAuditId: opts?.retestOfAuditId ?? report?.auditId,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; job?: ActiveJobSnapshot; error?: string };
      if (!res.ok) {
        showToast(json.error ?? 'Gagal memulai audit UWSAE.', 'error');
        return;
      }
      if (json.job) setJob(json.job);
      setActiveTab('execution');
      showToast('Audit UWSAE dimulai.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Gagal menghubungi endpoint UWSAE.', 'error');
    }
  };

  const controlJob = async (action: 'pause' | 'resume' | 'stop') => {
    const res = await fetch(`${apiBase}/${action}`, { method: 'POST', headers: authHeaders });
    if (res.ok) {
      const statusRes = await fetch(`${apiBase}/status`, { headers: authHeaders });
      if (statusRes.ok) setJob((await statusRes.json()) as ActiveJobSnapshot);
    }
  };

  const selectHistoricalReport = async (auditId: string) => {
    const res = await fetch(`${apiBase}/reports/${encodeURIComponent(auditId)}`, { headers: authHeaders });
    if (res.ok) {
      const json = (await res.json()) as { report: AuditReport | null };
      if (json.report) {
        setReport(json.report);
        setActiveTab('overview');
      }
    }
  };

  const toggleFindingResolved = async (finding: AuditFinding) => {
    if (!report) return;
    const nextResolved = finding.remediationStatus !== 'RESOLVED';
    const res = await fetch(
      `${apiBase}/findings/${encodeURIComponent(report.auditId)}/${encodeURIComponent(finding.findingId)}/resolve`,
      {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolved: nextResolved }),
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { report: AuditReport };
      setReport(json.report);
      showToast(nextResolved ? `${finding.findingId} ditandai RESOLVED.` : `${finding.findingId} dibuka kembali.`, 'success');
    }
  };

  const exportReport = async (format: 'pdf' | 'html' | 'json' | 'csv') => {
    if (!report) return;
    setExportingFormat(format);
    try {
      const res = await fetch(`${apiBase}/reports/${encodeURIComponent(report.auditId)}/export?format=${format}`, {
        headers: authHeaders,
      });
      if (!res.ok) {
        showToast('Gagal mengekspor laporan audit.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uwsae-report-${report.auditId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Laporan ${format.toUpperCase()} berhasil diunduh.`, 'success');
    } finally {
      setExportingFormat(null);
    }
  };

  const filteredFindings = useMemo(() => {
    if (!report) return [];
    return report.findings.filter((f) => {
      if (findingFilter === 'ALL') return true;
      if (findingFilter === 'RESOLVED') return f.remediationStatus === 'RESOLVED';
      if (findingFilter === 'UNRESOLVED') return f.remediationStatus === 'UNRESOLVED';
      return f.severity === findingFilter;
    });
  }, [findingFilter, report]);

  const filteredTests = useMemo(() => {
    if (!report) return [];
    if (testDimFilter === 'ALL') return report.tests;
    return report.tests.filter((t) => t.dimension === testDimFilter);
  }, [report, testDimFilter]);

  const activeIntel = useMemo(() => {
    if (!report) return null;
    return report.intelligence.find((i) => i.dimension === selectedIntelDim) ?? report.intelligence[0] ?? null;
  }, [report, selectedIntelDim]);

  const failedDimensions = useMemo(() => {
    if (!report) return [];
    return report.dimensions.filter((d) => d.status === 'FAIL' || d.status === 'WARNING').map((d) => d.dimension);
  }, [report]);

  const latencySummary = useMemo(() => {
    const valid = latencySamples.filter((s) => s.ok);
    const latest = latencySamples[latencySamples.length - 1] ?? null;
    if (valid.length === 0) {
      return {
        latest,
        count: latencySamples.length,
        okRate: latencySamples.length > 0 ? 0 : null,
        avgMs: null,
        minMs: null,
        maxMs: null,
        p95Ms: null,
        jitterMs: null,
      };
    }
    const rtts = valid.map((s) => s.apiRttMs).sort((a, b) => a - b);
    const sum = rtts.reduce((acc, v) => acc + v, 0);
    const avgMs = Math.round((sum / rtts.length) * 10) / 10;
    const minMs = rtts[0];
    const maxMs = rtts[rtts.length - 1];
    const p95Idx = Math.min(rtts.length - 1, Math.max(0, Math.ceil(0.95 * rtts.length) - 1));
    const p95Ms = rtts[p95Idx];
    const jitterMs = Math.round((maxMs - minMs) * 10) / 10;
    const okRate = Math.round((valid.length / latencySamples.length) * 100);
    return {
      latest,
      count: latencySamples.length,
      okRate,
      avgMs,
      minMs,
      maxMs,
      p95Ms,
      jitterMs,
    };
  }, [latencySamples]);

  const reversedLatency = useMemo(() => [...latencySamples].reverse(), [latencySamples]);

  if (!isManager) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0B1220] p-6 text-slate-200">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <ShieldAlert className="h-4 w-4" />
          Akses Terbatas
        </div>
        <p className="mt-2 text-xs text-slate-400">
          Universal Web System Audit Engine (UWSAE) hanya dapat diakses oleh Owner dan Admin workshop.
        </p>
      </div>
    );
  }

  const latencyPageSize = 5;
  const latencyTotalPages = Math.max(1, Math.ceil(reversedLatency.length / latencyPageSize));
  const safeLatencyPage = Math.min(Math.max(1, latencyPage), latencyTotalPages);
  const pagedLatency = reversedLatency.slice(
    (safeLatencyPage - 1) * latencyPageSize,
    safeLatencyPage * latencyPageSize
  );

  const dims = report?.dimensions ?? [];
  const modulePageSize = 4;
  const moduleTotalPages = Math.max(1, Math.ceil(dims.length / modulePageSize));
  const safeModulePage = Math.min(Math.max(1, modulePage), moduleTotalPages);
  const pagedModules = dims.slice(
    (safeModulePage - 1) * modulePageSize,
    safeModulePage * modulePageSize
  );

  const activeExecLogs = job.logs.length > 0 ? job.logs : (report?.logs ?? []);
  const logPageSize = 8;
  const logTotalPages = Math.max(1, Math.ceil(activeExecLogs.length / logPageSize));
  const safeLogPage = Math.min(Math.max(1, logPage), logTotalPages);
  const pagedExecLogs = activeExecLogs.slice(
    (safeLogPage - 1) * logPageSize,
    safeLogPage * logPageSize
  );

  const testPageSize = 6;
  const testTotalPages = Math.max(1, Math.ceil(filteredTests.length / testPageSize));
  const safeTestPage = Math.min(Math.max(1, testPage), testTotalPages);
  const pagedTests = filteredTests.slice(
    (safeTestPage - 1) * testPageSize,
    safeTestPage * testPageSize
  );

  const findingPageSize = 5;
  const findingTotalPages = Math.max(1, Math.ceil(filteredFindings.length / findingPageSize));
  const safeFindingPage = Math.min(Math.max(1, findingPage), findingTotalPages);
  const pagedFindings = filteredFindings.slice(
    (safeFindingPage - 1) * findingPageSize,
    safeFindingPage * findingPageSize
  );

  const reportSections = report?.reportSections ?? [];
  const reportSecPageSize = 4;
  const reportSecTotalPages = Math.max(1, Math.ceil(reportSections.length / reportSecPageSize));
  const safeReportSecPage = Math.min(Math.max(1, reportSecPage), reportSecTotalPages);
  const pagedReportSections = reportSections.slice(
    (safeReportSecPage - 1) * reportSecPageSize,
    safeReportSecPage * reportSecPageSize
  );

  const historyPageSize = 6;
  const historyTotalPages = Math.max(1, Math.ceil(history.length / historyPageSize));
  const safeHistoryPage = Math.min(Math.max(1, historyPage), historyTotalPages);
  const pagedHistory = history.slice(
    (safeHistoryPage - 1) * historyPageSize,
    safeHistoryPage * historyPageSize
  );

  return (
    <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0B1220] p-3.5 text-slate-100 sm:p-4">
      {/* Top Enterprise Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
            <Activity className="h-4 w-4 shrink-0" />
            <span>Independent Software Quality Intelligence</span>
          </div>
          <h1 className="mt-0.5 text-lg font-extrabold tracking-tight text-white sm:text-xl">
            Universal Web System Audit Engine (UWSAE)
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{report ? `Audit ID: ${report.auditId}` : 'Belum ada snapshot audit'}</span>
            <span aria-hidden="true">·</span>
            <span>Status Mesin: {job.status}</span>
            {report && (
              <>
                <span aria-hidden="true">·</span>
                <span>Env: {report.config.environment}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={job.status === 'RUNNING' || job.status === 'PAUSED'}
            onClick={() => void startAudit()}
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F5C744] px-3.5 py-2 text-xs font-extrabold text-[#031827] hover:bg-[#E7B83F] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {job.status === 'RUNNING' ? `Menjalankan (${job.progressPercent}%)` : 'Start Full Audit'}
          </button>

          {failedDimensions.length > 0 && (
            <button
              type="button"
              disabled={job.status === 'RUNNING' || job.status === 'PAUSED'}
              onClick={() => void startAudit({ modules: failedDimensions })}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 bg-[#111A2E] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-amber-300" />
              Rerun Failed ({failedDimensions.length})
            </button>
          )}

          {report && (
            <div className="flex items-center gap-1">
              {(['pdf', 'html', 'json', 'csv'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  disabled={exportingFormat === fmt}
                  onClick={() => void exportReport(fmt)}
                  className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#111A2E] px-2.5 py-1.5 text-[11px] font-bold uppercase text-slate-200 hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50"
                >
                  <Download className="h-3 w-3" />
                  {fmt}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-800 bg-[#0F172A] p-1">
        {TAB_ITEMS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#1E293B] text-[#F5C744]'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Live Progress Bar when executing */}
      {(job.status === 'RUNNING' || job.status === 'PAUSED') && (
        <div className="rounded-xl border border-sky-500/30 bg-[#111A2E] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-sky-300">
              <RefreshCw className={`h-3.5 w-3.5 ${job.status === 'RUNNING' ? 'animate-spin' : ''}`} />
              <span>{job.currentPhase}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-xs font-bold text-white">{job.progressPercent}%</span>
              {job.status === 'RUNNING' ? (
                <button
                  type="button"
                  onClick={() => void controlJob('pause')}
                  className="inline-flex items-center gap-1 rounded border border-amber-500/40 px-2 py-1 text-[11px] font-bold text-amber-300"
                >
                  <Pause className="h-3 w-3" /> Pause
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void controlJob('resume')}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-2 py-1 text-[11px] font-bold text-emerald-300"
                >
                  <Play className="h-3 w-3" /> Resume
                </button>
              )}
              <button
                type="button"
                onClick={() => void controlJob('stop')}
                className="inline-flex items-center gap-1 rounded border border-rose-500/40 px-2 py-1 text-[11px] font-bold text-rose-300"
              >
                <Square className="h-3 w-3" /> Stop
              </button>
            </div>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-sky-400 transition-all duration-300"
              style={{ width: `${job.progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !report && activeTab !== 'execution' && activeTab !== 'live_latency' && (
        <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-8 text-center">
          <ShieldCheck className="mx-auto h-8 w-8 text-sky-400" />
          <h2 className="mt-3 text-base font-bold text-white">Belum Ada Laporan Audit UWSAE</h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-400">
            Jalankan Full Audit untuk memindai struktur repositori, menguji suite fungsional, API, performa konkurensi,
            keamanan OWASP, aksesibilitas WCAG 2.2 AA, dan kompatibilitas multi-viewport secara nyata.
          </p>
          <button
            type="button"
            onClick={() => void startAudit()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#F5C744] px-4 py-2 text-xs font-extrabold text-[#031827]"
          >
            <Play className="h-3.5 w-3.5" />
            Jalankan Audit Pertama
          </button>
        </div>
      )}

      {/* 1. EXECUTIVE OVERVIEW */}
      {activeTab === 'overview' && report && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">Overall Audit Score</div>
              <div className="font-mono-num mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-extrabold text-white">{report.overallScore ?? 'N/A'}</span>
                <span className="text-xs text-slate-400">/100 · {report.classification}</span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">Coverage & Confidence</div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold text-sky-400">{report.coveragePercent}%</div>
              <div className="text-[11px] text-slate-400">Confidence: {report.confidencePercent}%</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">Tests Execution</div>
              <div className="font-mono-num mt-1 text-xl font-extrabold text-emerald-400">
                {report.counts.passed} PASS <span className="text-slate-500">/</span>{' '}
                <span className={report.counts.failed > 0 ? 'text-rose-400' : 'text-slate-300'}>
                  {report.counts.failed} FAIL
                </span>
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                {report.counts.warnings} warn · {report.counts.blocked} blocked · {report.counts.notTested} untested
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">Production Readiness</div>
              <div
                className={`mt-1 text-lg font-extrabold ${
                  report.productionReadiness === 'READY'
                    ? 'text-emerald-400'
                    : report.productionReadiness === 'CONDITIONAL'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                {report.productionReadiness}
              </div>
              <div className="font-mono-num text-[11px] text-slate-400">
                Critical Blockers: {report.criticalBlockersCount} · Untested Dims: {report.counts.untestedModules}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5 text-xs text-slate-300">
            <strong className="text-white">Keputusan Auditor:</strong> {report.productionReadinessReason}
          </div>

          {/* Interactive SVG Weighted Dimension Chart + Stack Summary */}
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4 lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-white">Skor Dimensi Audit (Weighted Scoring)</h2>
                <span className="text-[11px] text-slate-400">Skala 0–100 · Durasi {(report.durationMs / 1000).toFixed(1)}s</span>
              </div>
              <svg viewBox="0 0 640 240" className="w-full" role="img" aria-label="Grafik skor 8 dimensi UWSAE">
                {report.dimensions.map((d, idx) => {
                  const y = 14 + idx * 28;
                  const val = d.score ?? 0;
                  const barW = Math.round((val / 100) * 340);
                  const fill =
                    d.score === null
                      ? '#475569'
                      : val >= 85
                        ? '#22C55E'
                        : val >= 65
                          ? '#F5C744'
                          : '#EF4444';
                  return (
                    <g key={d.dimension}>
                      <text x="4" y={y + 13} fill="#CBD5E1" fontSize="11" fontWeight="600">
                        {d.label} ({Math.round(d.weight * 100)}%)
                      </text>
                      <rect x="210" y={y + 2} width="340" height="14" rx="4" fill="#1E293B" />
                      <rect x="210" y={y + 2} width={barW} height="14" rx="4" fill={fill} />
                      <text x="560" y={y + 13} fill="#F8FAFC" fontSize="11" fontWeight="700">
                        {d.score !== null ? `${d.score}/100` : d.status}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111A2E] p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-sky-400" />
                Repository & Stack Intelligence
              </h2>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Files / Lines</span>
                  <span className="font-mono-num font-bold text-white">
                    {report.repository.totalFiles} / {report.repository.totalLines.toLocaleString('en-US')}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">API Endpoints</span>
                  <span className="font-mono-num font-bold text-white">{report.repository.routes.length}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Module Graph Edges</span>
                  <span className="font-mono-num font-bold text-white">{report.repository.dependencyGraph.edgeCount}</span>
                </div>
                <div className="flex justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-slate-400">Circular / Broken Imports</span>
                  <span className="font-mono-num font-bold text-white">
                    {report.repository.dependencyAnalysis.circularDependencies.length} /{' '}
                    {report.repository.dependencyAnalysis.brokenImports.length}
                  </span>
                </div>
                <div className="pt-1">
                  <div className="text-[11px] font-semibold text-slate-400">Detected Stack</div>
                  <div className="mt-1 text-slate-200">
                    {[
                      ...report.repository.technologyStack.primaryLanguages,
                      ...report.repository.technologyStack.frontendFrameworks,
                      ...report.repository.technologyStack.backendFrameworks,
                      ...report.repository.technologyStack.databases,
                    ].join(' · ')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1B. LIVE & CEK LATENCY */}
      {activeTab === 'live_latency' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Gauge className="h-4 w-4 text-[#F5C744]" />
                <span>Live Monitor &amp; Cek Latency Server</span>
                {isLiveMonitorOn && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    Live Aktif
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Mengukur waktu respons nyata (RTT) HTTP API, query SQLite server, status WebSocket real-time, dan kesiapan cloud.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Interval Live Monitor"
                value={liveIntervalMs}
                onChange={(e) => setLiveIntervalMs(Number(e.target.value) as 3000 | 5000 | 10000)}
                className="min-h-[38px] rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value={3000}>Interval 3 detik</option>
                <option value={5000}>Interval 5 detik</option>
                <option value={10000}>Interval 10 detik</option>
              </select>

              <button
                type="button"
                onClick={() => setIsLiveMonitorOn((v) => !v)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                  isLiveMonitorOn
                    ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300 hover:bg-emerald-950/70'
                    : 'border-slate-700 bg-[#0B1220] text-slate-200 hover:border-sky-500/50'
                }`}
              >
                {isLiveMonitorOn ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
                {isLiveMonitorOn ? 'Jeda Live Monitor' : 'Mulai Live Monitor'}
              </button>

              <button
                type="button"
                disabled={isProbingLatency}
                onClick={() => void runLatencyProbe()}
                className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F5C744] px-3.5 py-1.5 text-xs font-extrabold text-[#031827] hover:bg-[#E7B83F] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isProbingLatency ? 'animate-spin' : ''}`} />
                {isProbingLatency ? 'Mengukur...' : 'Cek Latency Sekarang'}
              </button>

              {latencySamples.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLatencySamples([])}
                  className="inline-flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Reset Sampel
                </button>
              )}
            </div>
          </div>

          {/* 4 Metric Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">API RTT Terbaru</div>
              <div
                className={`font-mono-num mt-1 text-2xl font-extrabold ${
                  !latencySummary.latest
                    ? 'text-slate-400'
                    : !latencySummary.latest.ok
                      ? 'text-rose-400'
                      : latencySummary.latest.apiRttMs <= 100
                        ? 'text-emerald-400'
                        : latencySummary.latest.apiRttMs <= 300
                          ? 'text-[#F5C744]'
                          : 'text-rose-400'
                }`}
              >
                {latencySummary.latest
                  ? latencySummary.latest.ok
                    ? `${latencySummary.latest.apiRttMs} ms`
                    : 'ERROR'
                  : 'Belum Diuji'}
              </div>
              <div className="font-mono-num mt-1 text-[11px] text-slate-400">
                {latencySummary.avgMs !== null
                  ? `Min ${latencySummary.minMs} · Avg ${latencySummary.avgMs} · Max ${latencySummary.maxMs} ms`
                  : 'Tekan Cek Latency Sekarang'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">SQLite Server &amp; Memori</div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold text-sky-300">
                {latencySummary.latest && latencySummary.latest.ok ? `${latencySummary.latest.dbQueryMs} ms` : '-'}
              </div>
              <div className="font-mono-num mt-1 text-[11px] text-slate-400">
                {latencySummary.latest && latencySummary.latest.ok
                  ? `Heap ${latencySummary.latest.heapUsedMb} MB · v${latencySummary.latest.stateVersion} (${latencySummary.latest.ordersCount} order)`
                  : 'Query SELECT COUNT(*) SQLite'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">P95 Latency &amp; Jitter</div>
              <div className="font-mono-num mt-1 text-2xl font-extrabold text-white">
                {latencySummary.p95Ms !== null ? `${latencySummary.p95Ms} ms` : '-'}
              </div>
              <div className="font-mono-num mt-1 text-[11px] text-slate-400">
                {latencySummary.jitterMs !== null
                  ? `Jitter ${latencySummary.jitterMs} ms · Sukses ${latencySummary.okRate}% (${latencySummary.count})`
                  : 'Butuh minimal 1 sampel sukses'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                <span>Koneksi Live &amp; Cloud</span>
                <Wifi className="h-3.5 w-3.5 text-sky-400" />
              </div>
              <div
                className={`mt-1 text-lg font-extrabold ${
                  connectionStatus === 'online'
                    ? 'text-emerald-400'
                    : connectionStatus === 'reconnecting'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              >
                WS: {connectionStatus === 'online' ? 'Terhubung' : connectionStatus === 'reconnecting' ? 'Menyambung' : 'Terputus'}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                <span>
                  {latencySummary.latest && latencySummary.latest.ok
                    ? `${latencySummary.latest.wsClients} klien WS`
                    : 'Sinkron real-time'}
                </span>
                <span aria-hidden="true"> · </span>
                <span>
                  Cloud: {firestoreSyncStatus.status === 'synced' ? 'Tersinkron' : firestoreSyncStatus.status === 'syncing' ? 'Menyinkron' : firestoreSyncStatus.status === 'error' ? 'Perlu Cek' : firestoreSyncStatus.status === 'offline' ? 'Offline' : firestoreSyncStatus.status === 'auth_required' ? 'Perlu Login' : 'Standby'}
                </span>
                {lastSyncedAt && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono-num">{new Date(lastSyncedAt).toLocaleTimeString('id-ID')}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Rolling SVG Latency Chart */}
          <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">Grafik Latency API Real-Time (Maks. 30 Sampel)</h2>
                <p className="text-[11px] text-slate-400">
                  Hijau &le; 100 ms (Cepat) · Emas 101–300 ms (Normal) · Merah &gt; 300 ms (Lambat)
                </p>
              </div>
              {latencySummary.latest && (
                <span className="font-mono-num text-[11px] text-slate-400">
                  Uptime server: {Math.floor((latencySummary.latest.uptimeSeconds ?? 0) / 60)}m {(latencySummary.latest.uptimeSeconds ?? 0) % 60}s
                </span>
              )}
            </div>

            {latencySamples.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-700 bg-[#0B1220] p-6 text-center">
                <Gauge className="mx-auto h-7 w-7 text-sky-400" />
                <div className="mt-2 text-xs font-bold text-white">Belum Ada Data Pengukuran Latency</div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Klik Cek Latency Sekarang untuk uji cepat sekali, atau aktifkan Live Monitor untuk pemantauan berkala.
                </p>
              </div>
            ) : (
              (() => {
                const maxVal = Math.max(150, ...latencySamples.map((s) => (s.ok ? s.apiRttMs : 0)));
                const chartH = 140;
                const chartW = 680;
                const barSlot = chartW / 30;
                const y100 = chartH - Math.min(chartH - 8, (100 / maxVal) * (chartH - 20));
                return (
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH + 20}`}
                    className="w-full"
                    role="img"
                    aria-label="Grafik latency API real-time"
                  >
                    <line x1="0" y1={y100} x2={chartW} y2={y100} stroke="#334155" strokeDasharray="4 4" />
                    <text x="4" y={Math.max(12, y100 - 4)} fill="#64748B" fontSize="10">
                      100 ms
                    </text>
                    {latencySamples.map((s, idx) => {
                      const h = s.ok ? Math.max(6, Math.round((s.apiRttMs / maxVal) * (chartH - 20))) : chartH - 24;
                      const x = Math.round(idx * barSlot + 3);
                      const w = Math.max(8, Math.floor(barSlot - 6));
                      const y = chartH - h;
                      const fill = !s.ok
                        ? '#EF4444'
                        : s.apiRttMs <= 100
                          ? '#22C55E'
                          : s.apiRttMs <= 300
                            ? '#F5C744'
                            : '#EF4444';
                      return (
                        <g key={s.id}>
                          <rect x={x} y={y} width={w} height={h} rx="3" fill={fill}>
                            <title>
                              {`${new Date(s.timestamp).toLocaleTimeString('id-ID')} — API: ${s.apiRttMs}ms, SQLite: ${s.dbQueryMs}ms`}
                            </title>
                          </rect>
                          {(idx === 0 || idx === latencySamples.length - 1 || idx % 5 === 0) && (
                            <text x={x} y={chartH + 14} fill="#64748B" fontSize="9">
                              #{idx + 1}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                );
              })()
            )}
          </div>

          {/* Sample Log Table */}
          {latencySamples.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
              <h2 className="mb-3 text-sm font-bold text-white">Riwayat Pengukuran ({latencySamples.length} Sampel Terakhir)</h2>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-3">Waktu</th>
                      <th className="py-2 pr-3 text-right">Health RTT</th>
                      <th className="py-2 pr-3 text-right">API+DB RTT</th>
                      <th className="py-2 pr-3 text-right">SQLite Query</th>
                      <th className="py-2 pr-3 text-right">Heap</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Evaluasi</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-num divide-y divide-slate-800/70">
                    {pagedLatency.map((s) => {
                      const evalText = !s.ok
                        ? s.error || 'Gagal'
                        : s.apiRttMs <= 100
                          ? 'Cepat'
                          : s.apiRttMs <= 300
                            ? 'Normal'
                            : 'Lambat';
                      const evalCls = !s.ok
                        ? 'text-rose-400'
                        : s.apiRttMs <= 100
                          ? 'text-emerald-400'
                          : s.apiRttMs <= 300
                            ? 'text-[#F5C744]'
                            : 'text-rose-400';
                      return (
                        <tr key={s.id} className="hover:bg-slate-800/30">
                          <td className="py-2 pr-3 text-slate-300">{new Date(s.timestamp).toLocaleTimeString('id-ID')}</td>
                          <td className="py-2 pr-3 text-right text-slate-300">{s.healthRttMs} ms</td>
                          <td className="py-2 pr-3 text-right font-bold text-white">{s.apiRttMs} ms</td>
                          <td className="py-2 pr-3 text-right text-sky-300">{s.dbQueryMs} ms</td>
                          <td className="py-2 pr-3 text-right text-slate-400">{s.heapUsedMb} MB</td>
                          <td className="py-2 pr-3">
                            <span className={s.ok ? 'text-emerald-400' : 'text-rose-400'}>
                              {s.ok ? `OK (${s.httpStatus})` : `ERR (${s.httpStatus || 'NET'})`}
                            </span>
                          </td>
                          <td className={`py-2 text-right font-bold ${evalCls}`}>{evalText}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                className="mt-3"
                currentPage={safeLatencyPage}
                totalItems={reversedLatency.length}
                pageSize={latencyPageSize}
                onPageChange={setLatencyPage}
                itemLabel="sampel"
              />
            </div>
          )}
        </div>
      )}

      {/* 2. AUDIT MODULE EXPLORER */}
      {activeTab === 'modules' && report && (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {pagedModules.map((d) => {
              const st = STATUS_STYLE[d.status];
              return (
                <div key={d.dimension} className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-white">{d.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Bobot {Math.round(d.weight * 100)}% · Coverage {d.coveragePercent}% · {d.findingsCount} findings
                      </div>
                    </div>
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <div className="font-mono-num text-2xl font-extrabold text-white">
                      {d.score !== null ? `${d.score}/100` : 'N/A'}
                    </div>
                    <div className="font-mono-num text-xs text-slate-400">
                      PASS {d.passedChecks} · FAIL {d.failedChecks} · WARN {d.warningChecks} · BLOCKED {d.blockedChecks}
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-slate-300">{d.summary}</p>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2.5 text-[11px] text-slate-400">
                    <span className="font-mono-num">Durasi: {d.durationMs} ms</span>
                    <button
                      type="button"
                      disabled={job.status === 'RUNNING'}
                      onClick={() => void startAudit({ modules: [d.dimension] })}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:border-sky-500/50 disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" /> Run Module
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            currentPage={safeModulePage}
            totalItems={dims.length}
            pageSize={modulePageSize}
            onPageChange={setModulePage}
            itemLabel="modul"
          />
        </div>
      )}

      {/* 3. TEST EXECUTION CENTER */}
      {activeTab === 'execution' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#0F172A] p-1">
            <button
              type="button"
              onClick={() => setExecSubTab('CONFIG_LOGS')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                execSubTab === 'CONFIG_LOGS' ? 'bg-[#1E293B] text-[#F5C744]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Konfigurasi &amp; Live Log ({activeExecLogs.length})
            </button>
            {report && (
              <button
                type="button"
                onClick={() => setExecSubTab('TESTS')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  execSubTab === 'TESTS' ? 'bg-[#1E293B] text-[#F5C744]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Test Case Execution Log ({filteredTests.length})
              </button>
            )}
          </div>

          {execSubTab === 'CONFIG_LOGS' && (
          <>
          <div className="grid gap-3 rounded-xl border border-slate-800 bg-[#111A2E] p-3.5 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Target Repository Path</label>
              <input
                type="text"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                placeholder="/app/applet"
                className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Target Live URL (HTTP/Browser Audit)</label>
              <input
                type="text"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="http://127.0.0.1:3000"
                className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-400">Audit Environment</label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as AuditEnvironment)}
                className="w-full rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-white"
              >
                <option value="local">Local Development (Full Safe Load Test)</option>
                <option value="staging">Staging (Full Safe Load Test)</option>
                <option value="production">Production (Stress Load Safely Blocked)</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2.5 md:col-span-3">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={captureScreenshots}
                  onChange={(e) => setCaptureScreenshots(e.target.checked)}
                />
                Tangkap screenshot viewport 390px & 1440px via Chromium
              </label>
              <div className="flex flex-wrap gap-1.5">
                {dimensionsMeta.map((dim) => (
                  <button
                    key={dim.id}
                    type="button"
                    disabled={job.status === 'RUNNING'}
                    onClick={() => void startAudit({ modules: [dim.id] })}
                    className="rounded border border-slate-700 bg-[#0B1220] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50"
                  >
                    Run {dim.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#070B14] p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-300">
              <span className="flex items-center gap-1.5">
                <Terminal className="h-4 w-4 text-sky-400" />
                Live Execution Logs ({activeExecLogs.length})
              </span>
              <span className="font-mono-num text-[11px] text-slate-400">{job.currentPhase}</span>
            </div>
            <div className="space-y-1 font-mono text-[11px]">
              {pagedExecLogs.map((log, i) => (
                <div key={i} className="flex gap-2">
                  <span className="shrink-0 text-slate-500">{new Date(log.timestamp).toLocaleTimeString('id-ID')}</span>
                  <span
                    className={`shrink-0 font-bold ${
                      log.level === 'ERROR'
                        ? 'text-rose-400'
                        : log.level === 'WARN'
                          ? 'text-amber-300'
                          : log.level === 'SUCCESS'
                            ? 'text-emerald-400'
                            : 'text-sky-400'
                    }`}
                  >
                    [{log.phase}]
                  </span>
                  <span className="text-slate-200">{log.message}</span>
                </div>
              ))}
              {activeExecLogs.length === 0 && (
                <div className="text-slate-500">Belum ada log eksekusi. Tekan Start Full Audit untuk memulai.</div>
              )}
            </div>
            {activeExecLogs.length > 0 && (
              <PaginationBar
                className="mt-2.5"
                currentPage={safeLogPage}
                totalItems={activeExecLogs.length}
                pageSize={logPageSize}
                onPageChange={setLogPage}
                itemLabel="log"
              />
            )}
          </div>
          </>
          )}

          {execSubTab === 'TESTS' && report && (
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">Test Case Execution Log ({filteredTests.length})</h2>
                <select
                  value={testDimFilter}
                  onChange={(e) => {
                    setTestDimFilter(e.target.value as 'ALL' | AuditDimensionId);
                    setTestPage(1);
                  }}
                  className="rounded-lg border border-slate-700 bg-[#0B1220] px-2.5 py-1 text-xs text-slate-200"
                >
                  <option value="ALL">Semua Dimensi</option>
                  {dimensionsMeta.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-3">Test ID</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Scenario</th>
                      <th className="py-2 pr-3">Actual Result</th>
                      <th className="py-2 text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {pagedTests.map((t) => {
                      const st = STATUS_STYLE[t.status];
                      return (
                        <tr key={t.testId} className="hover:bg-slate-800/30">
                          <td className="font-mono-num py-2 pr-3 font-semibold text-sky-300">{t.testId}</td>
                          <td className="py-2 pr-3">
                            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                          </td>
                          <td className="py-2 pr-3 text-slate-200">{t.scenario}</td>
                          <td className="py-2 pr-3 text-slate-400">{t.actualResult}</td>
                          <td className="font-mono-num py-2 text-right text-slate-400">{t.durationMs}ms</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                className="mt-3"
                currentPage={safeTestPage}
                totalItems={filteredTests.length}
                pageSize={testPageSize}
                onPageChange={setTestPage}
                itemLabel="test case"
              />
            </div>
          )}
        </div>
      )}

      {/* 4. FINDINGS & VULNERABILITY CENTER */}
      {activeTab === 'findings' && report && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1 rounded-lg border border-slate-800 bg-[#0F172A] p-1">
              {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNRESOLVED', 'RESOLVED'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFindingFilter(f);
                    setFindingPage(1);
                  }}
                  className={`rounded px-2.5 py-1 text-[11px] font-bold ${
                    findingFilter === f ? 'bg-[#1E293B] text-[#F5C744]' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <span className="font-mono-num text-xs text-slate-400">
              Menampilkan {filteredFindings.length} dari {report.findings.length} temuan
            </span>
          </div>

          {filteredFindings.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-6 text-center text-xs text-slate-400">
              <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald-400" />
              Tidak ada temuan pada filter {findingFilter}.
            </div>
          ) : (
            <div className="space-y-2">
              {pagedFindings.map((f) => {
                const open = Boolean(expandedFindingIds[f.findingId]);
                return (
                  <div key={f.findingId} className="rounded-xl border border-slate-800 bg-[#111A2E]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedFindingIds((prev) => ({ ...prev, [f.findingId]: !prev[f.findingId] }))
                      }
                      className="flex w-full items-center justify-between gap-3 p-3.5 text-left"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono-num font-bold text-sky-300">{f.findingId}</span>
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${RISK_STYLE[f.severity]}`}>
                            {f.severity} · Risk {f.riskScore} (L{f.likelihood}×I{f.impact})
                          </span>
                          <span className="text-slate-400">{f.affectedFile ?? f.module}</span>
                        </div>
                        <div className="mt-1 text-xs font-bold text-white">{f.title}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`text-[11px] font-bold ${
                            f.remediationStatus === 'RESOLVED' ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {f.remediationStatus}
                        </span>
                        {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
                      </div>
                    </button>

                    {open && (
                      <div className="space-y-2.5 border-t border-slate-800 px-3.5 py-3 text-xs text-slate-300">
                        <div>
                          <strong className="text-white">Root Cause:</strong> {f.rootCause}
                        </div>
                        <div>
                          <strong className="text-white">Technical / Business Impact:</strong> {f.technicalImpact} —{' '}
                          {f.businessImpact}
                        </div>
                        <div>
                          <strong className="text-white">Proposed Solution ({f.recommendation.estimatedEffort}):</strong>{' '}
                          {f.recommendation.proposedSolution}
                        </div>
                        {f.evidence[0]?.snippet && (
                          <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-[#070B14] p-2 font-mono text-[11px] text-sky-300">
                            {f.evidence[0].snippet}
                          </pre>
                        )}
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => void toggleFindingResolved(f)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:border-emerald-500/50"
                          >
                            <Wrench className="h-3.5 w-3.5 text-emerald-400" />
                            {f.remediationStatus === 'RESOLVED' ? 'Buka Kembali (Unresolved)' : 'Tandai Sudah Diperbaiki'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <PaginationBar
                currentPage={safeFindingPage}
                totalItems={filteredFindings.length}
                pageSize={findingPageSize}
                onPageChange={setFindingPage}
                itemLabel="temuan"
              />
            </div>
          )}
        </div>
      )}

      {/* 5. PERFORMANCE OBSERVATORY */}
      {activeTab === 'performance' && report && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3">
              <div className="text-[11px] text-slate-400">TTFB</div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-white">
                {report.performance.coreWebVitals.ttfbMs !== null ? `${report.performance.coreWebVitals.ttfbMs} ms` : 'BLOCKED'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3">
              <div className="text-[11px] text-slate-400">FCP</div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-white">
                {report.performance.coreWebVitals.fcpMs !== null ? `${report.performance.coreWebVitals.fcpMs} ms` : 'BLOCKED'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3">
              <div className="text-[11px] text-slate-400">LCP</div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-white">
                {report.performance.coreWebVitals.lcpMs !== null ? `${report.performance.coreWebVitals.lcpMs} ms` : 'BLOCKED'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3">
              <div className="text-[11px] text-slate-400">CLS</div>
              <div className="font-mono-num mt-1 text-lg font-extrabold text-white">
                {report.performance.coreWebVitals.cls !== null ? report.performance.coreWebVitals.cls : 'BLOCKED'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-3">
              <div className="text-[11px] text-slate-400">Node Heap / RSS</div>
              <div className="font-mono-num mt-1 text-sm font-extrabold text-sky-300">
                {report.performance.backendRuntime.heapUsedMb} / {report.performance.backendRuntime.rssMb} MB
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <Cpu className="h-4 w-4 text-sky-400" />
                Concurrency Load Test Percentiles
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-2">Users</th>
                      <th className="py-2 pr-2">RPS</th>
                      <th className="py-2 pr-2">Avg</th>
                      <th className="py-2 pr-2">P95</th>
                      <th className="py-2 pr-2">P99</th>
                      <th className="py-2">Err %</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-num divide-y divide-slate-800/70">
                    {report.performance.loadTests.map((l, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-2 font-bold text-white">{l.concurrency} ({l.scenario})</td>
                        <td className="py-2 pr-2 text-sky-300">{l.requestsPerSecond}</td>
                        <td className="py-2 pr-2">{l.avgLatencyMs}ms</td>
                        <td className="py-2 pr-2">{l.p95LatencyMs}ms</td>
                        <td className="py-2 pr-2">{l.p99LatencyMs}ms</td>
                        <td className="py-2">{l.errorRatePercent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <FileCode2 className="h-4 w-4 text-[#F5C744]" />
                Production Bundle & Assets
              </h2>
              <div className="mb-2 text-xs text-slate-300">
                JS Total:{' '}
                <strong className="font-mono-num text-white">
                  {(report.performance.bundleStats.totalJsBytes / 1024).toFixed(1)} KB
                </strong>{' '}
                · CSS:{' '}
                <strong className="font-mono-num text-white">
                  {(report.performance.bundleStats.totalCssBytes / 1024).toFixed(1)} KB
                </strong>
              </div>
              <div className="space-y-1.5 text-xs">
                {report.performance.bundleStats.largestChunks.map((c) => (
                  <div key={c.file} className="flex justify-between border-b border-slate-800/60 pb-1">
                    <span className="truncate pr-2 text-slate-300">{c.file}</span>
                    <span className="font-mono-num shrink-0 text-slate-400">{(c.bytes / 1024).toFixed(1)} KB</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. ACCESSIBILITY & COMPATIBILITY MATRIX */}
      {activeTab === 'compatibility' && report && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
            <h2 className="text-sm font-bold text-white">
              WCAG 2.2 AA Accessibility Audit ({report.accessibility.automatedScanner})
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-3 text-xs md:grid-cols-4">
              <div>
                <div className="text-slate-400">DOM Img Missing Alt</div>
                <div className="font-mono-num font-bold text-white">
                  {report.accessibility.domAudit.imagesWithoutAlt ?? report.accessibility.staticMetrics.imgMissingAltCount}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Unlabeled Icon Buttons</div>
                <div className="font-mono-num font-bold text-white">
                  {report.accessibility.domAudit.buttonsWithoutAccessibleName ??
                    report.accessibility.staticMetrics.iconButtonsMissingLabelCount}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Focusable Elements</div>
                <div className="font-mono-num font-bold text-white">
                  {report.accessibility.domAudit.focusableCount ?? 'N/A'}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Keyboard Tab Focus</div>
                <div className="font-bold text-white">
                  {report.accessibility.domAudit.executed
                    ? report.accessibility.domAudit.keyboardTabVerified
                      ? 'VERIFIED'
                      : 'WARNING'
                    : 'BLOCKED'}
                </div>
              </div>
            </div>
            <div className="mt-3 border-t border-slate-800 pt-2.5 text-[11px] text-amber-300">
              Manual Audit Required (tidak diklaim otomatis): {report.accessibility.manualChecksRequired.join(' · ')}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
            <h2 className="mb-3 text-sm font-bold text-white">
              Responsive Breakpoint Compatibility Matrix ({report.compatibility.browserEngine})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2 pr-3">Viewport</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Overflow X</th>
                    <th className="py-2 pr-3">Clipped</th>
                    <th className="py-2">Small Touch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {report.compatibility.viewports.map((vp) => {
                    const st = STATUS_STYLE[vp.status];
                    return (
                      <tr key={vp.width}>
                        <td className="py-2 pr-3 font-semibold text-white">{vp.viewportName}</td>
                        <td className="py-2 pr-3 capitalize text-slate-400">{vp.deviceType}</td>
                        <td className="py-2 pr-3">
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                        </td>
                        <td className="font-mono-num py-2 pr-3">
                          {vp.horizontalOverflowPx !== null ? `${vp.horizontalOverflowPx}px` : 'BLOCKED'}
                        </td>
                        <td className="font-mono-num py-2 pr-3">{vp.clippedElementsCount ?? '-'}</td>
                        <td className="font-mono-num py-2">{vp.smallTouchTargetsCount ?? '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 7. INTELLIGENCE & 18-SECTION REPORT */}
      {activeTab === 'intelligence' && report && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-xl border border-slate-800 bg-[#0F172A] p-1">
              <button
                type="button"
                onClick={() => setIntelSubTab('AI_DIM')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  intelSubTab === 'AI_DIM' ? 'bg-[#1E293B] text-[#F5C744]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Intelligence per Dimensi
              </button>
              <button
                type="button"
                onClick={() => setIntelSubTab('REPORT_18')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  intelSubTab === 'REPORT_18' ? 'bg-[#1E293B] text-[#F5C744]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                18-Section Audit Report ({report.reportSections.length})
              </button>
            </div>
          </div>

          {intelSubTab === 'AI_DIM' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-[#0F172A] p-1">
              {report.dimensions.map((d) => (
                <button
                  key={d.dimension}
                  type="button"
                  onClick={() => setSelectedIntelDim(d.dimension)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    selectedIntelDim === d.dimension
                      ? 'bg-[#1E293B] text-[#F5C744]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {activeIntel && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111A2E] p-4 text-xs">
                <h2 className="text-sm font-bold text-white">
                  Automated Audit Intelligence — {activeIntel.dimensionLabel}
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                    <div className="font-bold text-sky-400">A. Descriptive Analysis</div>
                    <p className="mt-1 text-slate-300">{activeIntel.descriptiveAnalysis}</p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                    <div className="font-bold text-amber-300">B. Diagnostic Analysis</div>
                    <p className="mt-1 text-slate-300">{activeIntel.diagnosticAnalysis}</p>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                    <div className="font-bold text-rose-300">C. Impact Analysis</div>
                    <ul className="mt-1 space-y-1 text-slate-300">
                      <li>UX: {activeIntel.impactAnalysis.endUserExperience}</li>
                      <li>Security: {activeIntel.impactAnalysis.security}</li>
                      <li>Data Integrity: {activeIntel.impactAnalysis.dataIntegrity}</li>
                    </ul>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                    <div className="font-bold text-emerald-400">D. Prescriptive Analysis</div>
                    <p className="mt-1 text-slate-300">{activeIntel.prescriptiveAnalysis.summary}</p>
                    <ul className="mt-1 list-disc pl-4 text-slate-400">
                      {activeIntel.prescriptiveAnalysis.executionOrder.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div>
                  <div className="mb-2 font-bold text-white">E. Strategic Recommendations</div>
                  <div className="grid gap-2 md:grid-cols-2">
                    {activeIntel.strategicRecommendations.map((opt) => (
                      <div key={opt.tier} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3">
                        <div className="font-bold text-[#F5C744]">{opt.tier}</div>
                        <div className="mt-0.5 font-semibold text-white">{opt.title}</div>
                        <p className="mt-1 text-slate-400">{opt.description}</p>
                        <div className="mt-1 text-[11px] text-slate-500">Kapan dipakai: {opt.whenToUse}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

          {intelSubTab === 'REPORT_18' && (
          <div className="space-y-3 rounded-xl border border-slate-800 bg-[#111A2E] p-4">
            <h2 className="text-sm font-bold text-white">18-Section Independent Audit Report</h2>
            <div className="grid gap-2.5 md:grid-cols-2">
              {pagedReportSections.map((sec) => (
                <div key={sec.number} className="rounded-lg border border-slate-800 bg-[#0B1220] p-3 text-xs">
                  <div className="font-bold text-white">
                    {sec.number}. {sec.title}
                  </div>
                  <div className="mt-0.5 text-sky-300">{sec.summary}</div>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-slate-400">
                    {sec.details.slice(0, 4).map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <PaginationBar
              currentPage={safeReportSecPage}
              totalItems={reportSections.length}
              pageSize={reportSecPageSize}
              onPageChange={setReportSecPage}
              itemLabel="bagian"
            />
          </div>
          )}
        </div>
      )}

      {/* 8. AUDIT HISTORY & COMPARISON */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          {report?.comparison && (
            <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">
                  Perbandingan Before vs After (vs {report.comparison.previousAuditId})
                </h2>
                <span className="font-mono-num font-bold text-sky-300">
                  Delta Skor: {report.comparison.scoreDelta !== null ? `${report.comparison.scoreDelta >= 0 ? '+' : ''}${report.comparison.scoreDelta}` : 'N/A'}
                </span>
              </div>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
                  <div className="text-slate-400">New Findings</div>
                  <div className="font-mono-num text-lg font-bold text-amber-300">
                    {report.comparison.newFindingTitles.length}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
                  <div className="text-slate-400">Resolved Findings</div>
                  <div className="font-mono-num text-lg font-bold text-emerald-400">
                    {report.comparison.resolvedFindingTitles.length}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0B1220] p-2.5">
                  <div className="text-slate-400">Regression Findings</div>
                  <div className="font-mono-num text-lg font-bold text-rose-400">
                    {report.comparison.regressionFindingTitles.length}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-[#111A2E] p-4">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <History className="h-4 w-4 text-sky-400" />
              Riwayat Audit Tersimpan ({history.length})
            </h2>
            {history.length === 0 ? (
              <p className="text-xs text-slate-400">Belum ada riwayat audit tersimpan.</p>
            ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                      <th className="py-2 pr-3">Audit ID</th>
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Env</th>
                      <th className="py-2 pr-3">Score</th>
                      <th className="py-2 pr-3">Coverage</th>
                      <th className="py-2 pr-3">Readiness</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {pagedHistory.map((h) => (
                      <tr key={h.auditId} className={report?.auditId === h.auditId ? 'bg-slate-800/40' : ''}>
                        <td className="font-mono-num py-2 pr-3 font-semibold text-sky-300">{h.auditId}</td>
                        <td className="py-2 pr-3 text-slate-400">{new Date(h.createdAt).toLocaleString('id-ID')}</td>
                        <td className="py-2 pr-3">{h.environment}</td>
                        <td className="font-mono-num py-2 pr-3 font-bold text-white">
                          {h.overallScore ?? 'N/A'}/100
                        </td>
                        <td className="font-mono-num py-2 pr-3">{h.coveragePercent}%</td>
                        <td className="py-2 pr-3 font-bold text-slate-200">{h.productionReadiness}</td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => void selectHistoricalReport(h.auditId)}
                            className="rounded border border-slate-700 bg-[#0B1220] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-sky-500/50"
                          >
                            Buka Laporan
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                className="mt-3"
                currentPage={safeHistoryPage}
                totalItems={history.length}
                pageSize={historyPageSize}
                onPageChange={setHistoryPage}
                itemLabel="riwayat"
              />
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick warning icons referenced neatly if needed */}
      {report && report.counts.failed > 0 && activeTab === 'overview' && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>
            Terdapat {report.counts.failed} pengujian gagal. Buka tab Findings & Risks atau Execution Center untuk
            inspeksi detail dan bukti teknis.
          </span>
        </div>
      )}
      {report && report.counts.warnings > 0 && report.counts.failed === 0 && activeTab === 'overview' && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            {report.counts.warnings} peringatan dan {report.counts.totalFindings} temuan non-kritikal teridentifikasi.
          </span>
        </div>
      )}
    </div>
  );
};
