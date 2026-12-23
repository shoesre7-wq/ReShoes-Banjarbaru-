import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSearch,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  CompactTabBar,
  KpiMetricCard,
  ModalDialog,
  PaginationBar,
  ReShoesCard,
  ResponsiveSvgChart,
  StatusBadge,
  type BadgeTone,
  type SvgChartDatum,
} from '../../components/SharedComponents';
import { normalizeServerBaseUrl, useReShoes } from '../../store/ReShoesContext';
import { retrySelectedMediaUploads } from '../../services/offlineSyncEngine';
import type {
  MediaControlCenterSummary,
  MediaMigrationReport,
  MediaReconciliationReport,
  MediaUploadStatus,
} from '../../types/models';
import { formatDateTime } from '../../utils/formatters';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusTone(status: MediaUploadStatus): BadgeTone {
  if (status === 'COMPLETED') return 'success';
  if (status === 'FAILED') return 'error';
  if (status === 'RETRYING' || status === 'LOCAL_PENDING') return 'warning';
  if (status === 'CANCELLED') return 'neutral';
  return 'info';
}

export const MediaControlCenterPanel: React.FC = () => {
  const { authToken, serverUrl, retryMediaUploads, showToast } = useReShoes();

  const [data, setData] = useState<MediaControlCenterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedFailedIds, setSelectedFailedIds] = useState<string[]>([]);
  const [reconModalOpen, setReconModalOpen] = useState(false);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [confirmMigrateOpen, setConfirmMigrateOpen] = useState(false);
  const [latestRecon, setLatestRecon] = useState<MediaReconciliationReport | null>(null);
  const [latestMigration, setLatestMigration] = useState<MediaMigrationReport | null>(null);
  const [innerTab, setInnerTab] = useState<'CHARTS' | 'FAILURES'>('CHARTS');
  const [failedPage, setFailedPage] = useState(1);
  const [failedPageSize, setFailedPageSize] = useState(6);
  const [reconPage, setReconPage] = useState(1);
  const [migrationPage, setMigrationPage] = useState(1);

  const apiUrl = useCallback(
    (path: string) => {
      const base = normalizeServerBaseUrl(serverUrl);
      return base ? `${base}${path}` : path;
    },
    [serverUrl]
  );

  const fetchControlCenter = useCallback(
    async (silent = false) => {
      if (!authToken) return;
      if (!silent) setLoading(true);
      try {
        const res = await fetch(apiUrl('/api/media/control-center'), {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as MediaControlCenterSummary;
        setData(json);
        if (json.lastReconciliation) setLatestRecon(json.lastReconciliation);
        if (json.lastMigration) setLatestMigration(json.lastMigration);
        setErrorMsg(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pusat kontrol media.');
      } finally {
        setLoading(false);
      }
    },
    [apiUrl, authToken]
  );

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    fetch(apiUrl('/api/media/control-center'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        return (await res.json()) as MediaControlCenterSummary;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        if (json.lastReconciliation) setLatestRecon(json.lastReconciliation);
        if (json.lastMigration) setLatestMigration(json.lastMigration);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pusat kontrol media.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiUrl, authToken]);

  const handleAction = async (
    actionKey: string,
    endpoint: string,
    body?: Record<string, unknown>,
    onSuccess?: (json: Record<string, unknown>) => void
  ) => {
    if (!authToken) return;
    setBusyAction(actionKey);
    try {
      const res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        throw new Error(String(json.error || `HTTP ${res.status}`));
      }
      onSuccess?.(json);
      await fetchControlCenter(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Operasi media gagal.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetryAllFailed = async () => {
    setBusyAction('retry_all');
    try {
      const count = await retryMediaUploads();
      showToast(
        count > 0 ? `${count} unggahan gagal diantrekan ulang.` : 'Tidak ada antrean lokal gagal.',
        count > 0 ? 'info' : 'success'
      );
      await fetchControlCenter(true);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRetrySelected = async () => {
    if (selectedFailedIds.length === 0) return;
    setBusyAction('retry_selected');
    try {
      const localCount = await retrySelectedMediaUploads(selectedFailedIds);
      await handleAction(
        'retry_selected',
        '/api/media/verify',
        { photoIds: selectedFailedIds },
        () => {
          showToast(
            `${selectedFailedIds.length} foto diperiksa ulang (${localCount} antrean lokal di-reset).`,
            'success'
          );
          setSelectedFailedIds([]);
        }
      );
    } finally {
      setBusyAction(null);
    }
  };

  const toggleSelectFailed = (photoId: string) => {
    setSelectedFailedIds((prev) =>
      prev.includes(photoId) ? prev.filter((id) => id !== photoId) : [...prev, photoId]
    );
  };

  const dailyChartData = useMemo<SvgChartDatum[]>(
    () =>
      (data?.dailyUploadSeries ?? []).map((d) => ({
        label: d.label,
        value: d.count,
        secondaryValue: d.failed,
      })),
    [data]
  );

  const sizeChartData = useMemo<SvgChartDatum[]>(
    () => (data?.sizeDistribution ?? []).map((s) => ({ label: s.label, value: s.count })),
    [data]
  );

  const platformChartData = useMemo<SvgChartDatum[]>(
    () => (data?.platformBreakdown ?? []).map((p) => ({ label: p.platform, value: p.count })),
    [data]
  );

  const statusChartData = useMemo<SvgChartDatum[]>(
    () => (data?.statusBreakdown ?? []).map((s) => ({ label: s.status, value: s.count })),
    [data]
  );

  if (loading && !data) {
    return (
      <ReShoesCard className="p-4 text-xs text-[var(--text-muted)]">
        Memuat Media Synchronization Control Center...
      </ReShoesCard>
    );
  }

  if (errorMsg && !data) {
    return (
      <ReShoesCard className="space-y-2 p-4 text-xs">
        <div className="flex items-center gap-2 font-bold text-[var(--error)]">
          <AlertTriangle className="h-4 w-4" />
          {errorMsg}
        </div>
        <button
          type="button"
          onClick={() => void fetchControlCenter(false)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Coba Lagi
        </button>
      </ReShoesCard>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4">
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-[var(--text-primary)]">
              Media Synchronization Control Center
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Audit terpusat penyimpanan gambar Android APK ↔ Web ↔ Server Durable ↔ Firebase Storage ↔ Google Drive.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              label={`Sukses ${data.uploadSuccessRatePct}%`}
              tone={data.uploadSuccessRatePct >= 95 ? 'success' : data.uploadSuccessRatePct >= 80 ? 'warning' : 'error'}
            />
            <StatusBadge
              label={`${data.activeDevicesCount} Perangkat Aktif`}
              tone="info"
            />
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void fetchControlCenter(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busyAction === 'refresh' ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleRetryAllFailed()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--warning)] px-2.5 py-1.5 text-xs font-bold text-black disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry Semua Gagal
          </button>
          {selectedFailedIds.length > 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleRetrySelected()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Terpilih ({selectedFailedIds.length})
            </button>
          )}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void handleAction('verify', '/api/media/verify', undefined, (json) => {
                const list = (json.results as Array<{ thumbnail: boolean; medium: boolean; original: boolean }>) ?? [];
                const okCount = list.filter((r) => r.thumbnail && r.medium && r.original).length;
                showToast(`Verifikasi selesai: ${okCount}/${list.length} aset memiliki 3 varian lengkap.`, 'success');
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Verifikasi Media
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void handleAction('repair', '/api/media/repair-metadata', undefined, (json) => {
                showToast(
                  `Perbaikan metadata selesai: ${Number(json.repairedAssets ?? 0)} aset, ${Number(json.repairedWorkPhotos ?? 0)} foto kerja, ${Number(json.repairedOrderPhotos ?? 0)} foto order.`,
                  'success'
                );
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60"
          >
            <Wrench className="h-3.5 w-3.5" />
            Perbaiki Metadata
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void handleAction('reconcile', '/api/media/reconcile', undefined, (json) => {
                const report = json.report as MediaReconciliationReport | undefined;
                if (report) {
                  setLatestRecon(report);
                  setReconModalOpen(true);
                }
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] disabled:opacity-60"
          >
            <FileSearch className="h-3.5 w-3.5" />
            Deteksi Orphan & Broken Ref
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void handleAction('migrate_dry', '/api/media/migrate-legacy', { dryRun: true }, (json) => {
                const report = json.report as MediaMigrationReport | undefined;
                if (report) {
                  setLatestMigration(report);
                  setMigrationModalOpen(true);
                }
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-2.5 py-1.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-60"
          >
            <Database className="h-3.5 w-3.5" />
            Laporan Migrasi Media
          </button>
        </div>

        {/* Core 12+ Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <KpiMetricCard title="Total Foto" value={String(data.totalImages)} subtitle={`Selesai: ${data.totalCompleted}`} />
          <KpiMetricCard title="Antre / Stuck" value={`${data.totalPending} / ${data.totalStuck}`} subtitle={`Retrying: ${data.totalRetrying}`} />
          <KpiMetricCard title="Gagal / Rusak" value={`${data.totalFailed} / ${data.totalCorrupt}`} subtitle={`Rate gagal: ${data.failureRatePct}%`} />
          <KpiMetricCard title="Meta Hilang / Broken" value={`${data.totalMissingMetadata} / ${data.totalBrokenReferences}`} subtitle={`Hilang cloud: ${data.totalMissingFromCloud}`} />
          <KpiMetricCard title="Orphan / Duplikat" value={`${data.totalOrphanFiles} / ${data.totalDuplicateChecksums}`} subtitle={`Blobs: ${formatBytes(data.storageUsageBytes.mediaBlobsTableBytes)}`} />
          <KpiMetricCard title="Total Storage" value={formatBytes(data.storageUsageBytes.total)} subtitle={`Avg upload: ${data.averageUploadDurationMs} ms`} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--divider-subtle)] bg-[var(--surface-secondary)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="h-3.5 w-3.5 text-[var(--primary)]" />
            Original: <strong>{formatBytes(data.storageUsageBytes.original)}</strong> · Medium:{' '}
            <strong>{formatBytes(data.storageUsageBytes.medium)}</strong> · Thumb:{' '}
            <strong>{formatBytes(data.storageUsageBytes.thumbnail)}</strong>
          </span>
          <span>
            Sync berhasil terakhir:{' '}
            <strong className="text-[var(--text-primary)]">
              {data.lastSuccessfulSyncAt ? formatDateTime(data.lastSuccessfulSyncAt) : 'Belum ada'}
            </strong>
          </span>
        </div>
      </ReShoesCard>

      <CompactTabBar
        ariaLabel="Tab pusat kontrol media"
        activeTab={innerTab}
        onChange={setInnerTab}
        tabs={[
          { id: 'CHARTS', label: 'Grafik Analitik' },
          { id: 'FAILURES', label: 'Gagal & Integritas', count: data.recentFailures.length },
        ]}
      />

      {/* Analytics Charts */}
      {innerTab === 'CHARTS' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard className="space-y-2 p-3">
            <ResponsiveSvgChart title="Upload Harian (7 Hari)" data={dailyChartData} type="bar" />
          </ReShoesCard>
          <ReShoesCard className="space-y-2 p-3">
            <ResponsiveSvgChart title="Distribusi Ukuran File" data={sizeChartData} type="bar" />
          </ReShoesCard>
          <ReShoesCard className="space-y-2 p-3">
            <ResponsiveSvgChart title="Status Upload" data={statusChartData} type="bar" />
          </ReShoesCard>
          <ReShoesCard className="space-y-2 p-3">
            <ResponsiveSvgChart title="Sumber Upload (Android APK vs Web)" data={platformChartData} type="bar" />
          </ReShoesCard>
        </div>
      )}

      {/* Failed Uploads with Selective Retry & Pagination */}
      {innerTab === 'FAILURES' && (
        <ReShoesCard className="space-y-2.5 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Daftar Upload Gagal ({data.recentFailures.length})
            </h4>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {latestRecon && (
                <button
                  type="button"
                  onClick={() => setReconModalOpen(true)}
                  className="font-semibold text-[var(--primary)] hover:underline"
                >
                  Lihat Hasil Rekonsiliasi ({latestRecon.issues.length})
                </button>
              )}
              {latestMigration && (
                <button
                  type="button"
                  onClick={() => setMigrationModalOpen(true)}
                  className="font-semibold text-[var(--primary)] hover:underline"
                >
                  Lihat Laporan Migrasi
                </button>
              )}
            </div>
          </div>
          {data.recentFailures.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-default)] py-6 text-xs text-[var(--success)]">
              <CheckCircle2 className="h-4 w-4" />
              Tidak ada upload foto yang gagal saat ini.
            </div>
          ) : (() => {
            const safeTotalPages = Math.max(1, Math.ceil(data.recentFailures.length / failedPageSize));
            const safePage = Math.min(Math.max(1, failedPage), safeTotalPages);
            const start = (safePage - 1) * failedPageSize;
            const visibleFailures = data.recentFailures.slice(start, start + failedPageSize);
            return (
              <div className="space-y-2">
                <div className="space-y-1.5 text-xs">
                  {visibleFailures.map((f) => (
                    <label
                      key={f.photoId}
                      className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--error)]/30 bg-[var(--error-bg)]/40 px-3 py-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedFailedIds.includes(f.photoId)}
                          onChange={() => toggleSelectFailed(f.photoId)}
                        />
                        <div>
                          <div className="font-mono-num font-bold text-[var(--text-primary)]">
                            {f.photoId} · {f.stageType} ({f.sourcePlatform})
                          </div>
                          <div className="text-[11px] text-[var(--error)]">{f.lastError || 'Gagal tanpa pesan'}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={f.status} tone={statusTone(f.status)} />
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">Retry {f.retryCount}x</span>
                      </div>
                    </label>
                  ))}
                </div>
                <PaginationBar
                  currentPage={safePage}
                  totalItems={data.recentFailures.length}
                  pageSize={failedPageSize}
                  onPageChange={setFailedPage}
                  onPageSizeChange={setFailedPageSize}
                  pageSizeOptions={[6, 10, 20]}
                  itemLabel="gagal"
                />
              </div>
            );
          })()}
        </ReShoesCard>
      )}

      {/* Reconciliation Modal */}
      <ModalDialog
        open={reconModalOpen}
        onClose={() => setReconModalOpen(false)}
        title="Hasil Rekonsiliasi Media"
        subtitle="Perbandingan referensi database, metadata media_assets, dan file fisik"
        maxWidthClass="max-w-2xl"
      >
        {latestRecon && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Referensi Dicek</div>
                <div className="font-mono-num text-sm font-bold">{latestRecon.totalReferencesChecked}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">File Hilang</div>
                <div className="font-mono-num text-sm font-bold text-[var(--error)]">{latestRecon.missingFilesCount}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Metadata Hilang</div>
                <div className="font-mono-num text-sm font-bold text-[var(--warning)]">{latestRecon.missingMetadataCount}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Orphan Blobs</div>
                <div className="font-mono-num text-sm font-bold">{latestRecon.orphanFilesCount}</div>
              </div>
            </div>
            {latestRecon.issues.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-[var(--success-bg)] p-3 text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" />
                Tidak ada masalah integritas media ditemukan.
              </div>
            ) : (
              (() => {
                const pageSize = 6;
                const safeReconPage = Math.min(Math.max(1, reconPage), Math.max(1, Math.ceil(latestRecon.issues.length / pageSize)));
                const visibleIssues = latestRecon.issues.slice((safeReconPage - 1) * pageSize, safeReconPage * pageSize);
                return (
                  <div className="space-y-2">
                    <div className="space-y-1.5">
                      {visibleIssues.map((issue, idx) => (
                        <div
                          key={`${issue.issueType}_${issue.photoId}_${idx}`}
                          className="rounded-lg border border-[var(--divider-subtle)] p-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num font-bold text-[var(--text-primary)]">{issue.photoId}</span>
                            <StatusBadge
                              label={issue.issueType}
                              tone={issue.severity === 'HIGH' ? 'error' : issue.severity === 'MEDIUM' ? 'warning' : 'neutral'}
                            />
                          </div>
                          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{issue.detail}</p>
                          <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">Saran: {issue.recommendedAction}</p>
                        </div>
                      ))}
                    </div>
                    {latestRecon.issues.length > pageSize && (
                      <PaginationBar
                        currentPage={safeReconPage}
                        totalItems={latestRecon.issues.length}
                        pageSize={pageSize}
                        onPageChange={setReconPage}
                        itemLabel="temuan"
                      />
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}
      </ModalDialog>

      {/* Migration Report Modal */}
      <ModalDialog
        open={migrationModalOpen}
        onClose={() => setMigrationModalOpen(false)}
        title="Laporan Migrasi Media Lama"
        subtitle={latestMigration?.dryRun ? 'Mode Pratinjau (Dry-Run — belum mengubah data)' : 'Hasil Eksekusi Migrasi'}
        maxWidthClass="max-w-2xl"
      >
        {latestMigration && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Dipindai</div>
                <div className="font-mono-num text-sm font-bold">{latestMigration.totalScanned}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Dimigrasikan</div>
                <div className="font-mono-num text-sm font-bold text-[var(--success)]">{latestMigration.migratedCount}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Menunggu</div>
                <div className="font-mono-num text-sm font-bold text-[var(--warning)]">{latestMigration.pendingCount}</div>
              </div>
              <div className="rounded-lg border border-[var(--border-default)] p-2">
                <div className="text-[10px] text-[var(--text-muted)]">Sumber Hilang</div>
                <div className="font-mono-num text-sm font-bold text-[var(--error)]">{latestMigration.missingSourceCount}</div>
              </div>
            </div>
            {(() => {
              const pageSize = 6;
              const safeMigPage = Math.min(Math.max(1, migrationPage), Math.max(1, Math.ceil(latestMigration.items.length / pageSize)));
              const visibleItems = latestMigration.items.slice((safeMigPage - 1) * pageSize, safeMigPage * pageSize);
              return (
                <div className="space-y-2">
                  <div className="space-y-1">
                    {visibleItems.map((item) => (
                      <div
                        key={`${item.entityKind}_${item.photoId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--divider-subtle)] px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="font-mono-num truncate font-semibold text-[var(--text-primary)]">{item.photoId}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{item.reason}</div>
                        </div>
                        <StatusBadge
                          label={item.status}
                          tone={
                            item.status === 'MIGRATED'
                              ? 'success'
                              : item.status === 'MISSING_SOURCE' || item.status === 'FAILED'
                                ? 'error'
                                : 'warning'
                          }
                        />
                      </div>
                    ))}
                  </div>
                  {latestMigration.items.length > pageSize && (
                    <PaginationBar
                      currentPage={safeMigPage}
                      totalItems={latestMigration.items.length}
                      pageSize={pageSize}
                      onPageChange={setMigrationPage}
                      itemLabel="aset"
                    />
                  )}
                </div>
              );
            })()}
            {latestMigration.dryRun && latestMigration.pendingCount > 0 && (
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmMigrateOpen(true)}
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  Jalankan Migrasi Sekarang
                </button>
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={confirmMigrateOpen}
        onClose={() => setConfirmMigrateOpen(false)}
        title="Konfirmasi Migrasi Media"
        subtitle="Non-destruktif — referensi lama & photoId tetap dipertahankan"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            Sistem akan memigrasikan seluruh gambar valid dari format inline Base64 lama ke tabel terpusat{' '}
            <strong>media_assets</strong> + <strong>media_blobs</strong> dengan deduplikasi SHA-256 tanpa menghapus referensi lama.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmMigrateOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmMigrateOpen(false);
                void handleAction('migrate_run', '/api/media/migrate-legacy', { dryRun: false }, (json) => {
                  const report = json.report as MediaMigrationReport | undefined;
                  if (report) {
                    setLatestMigration(report);
                    setMigrationModalOpen(true);
                    showToast(`Migrasi selesai: ${report.migratedCount} berhasil, ${report.missingSourceCount} tanpa sumber.`, 'success');
                  }
                });
              }}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              Ya, Migrasikan
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
