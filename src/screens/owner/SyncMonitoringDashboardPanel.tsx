import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  HardDrive,
  Image as ImageIcon,
  Layers,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trash2,
  UploadCloud,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  PaginationBar,
  ReShoesCard,
  ResponsiveSvgChart,
  StatusBadge,
  type BadgeTone,
  type SvgChartDatum,
} from '../../components/SharedComponents';
import { useReShoes } from '../../store/ReShoesContext';
import {
  buildGoogleDriveConnectUrl,
  isNativeApkWebView,
  openGoogleDriveConnectInBrowser,
} from '../../services/googleWorkspace';
import { shareAllReshoesMediaWithAnyone } from '../../services/googleDriveMedia';
import {
  getFirebaseStorageDiagnostic,
  probeFirebaseStorageBucketHealth,
  type FirebaseStorageDiagnostic,
} from '../../services/firebaseStorageMedia';
import type { MediaUploadStatus, SyncDashboardSummary, SyncHealthColor } from '../../types/models';
import { formatDateTime } from '../../utils/formatters';
import { MediaControlCenterPanel } from './MediaControlCenterPanel';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getHealthTone(color: SyncHealthColor): BadgeTone {
  if (color === 'GREEN') return 'success';
  if (color === 'YELLOW') return 'warning';
  return 'error';
}

function getUploadStatusTone(status: MediaUploadStatus): BadgeTone {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'UPLOADING':
    case 'WAITING_UPLOAD':
    case 'SERVER_RECEIVED':
    case 'STORAGE_VERIFIED':
    case 'METADATA_COMMITTED':
      return 'info';
    case 'RETRYING':
    case 'LOCAL_PENDING':
      return 'warning';
    case 'FAILED':
      return 'error';
    case 'CANCELLED':
    default:
      return 'neutral';
  }
}

export const SyncMonitoringDashboardPanel: React.FC = () => {
  const {
    fetchSyncDashboard,
    offlineSyncStatus,
    driveStagingStatus,
    connectGoogleDriveForSync,
    triggerDeltaSync,
    retryMediaUploads,
    cancelQueuedMediaUpload,
    clearLocalMediaCache,
    serverUrl,
    showToast,
  } = useReShoes();

  const [summary, setSummary] = useState<SyncDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);
  const [retryingNow, setRetryingNow] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmShareOpen, setConfirmShareOpen] = useState(false);
  const [sharingDrive, setSharingDrive] = useState(false);
  const [activeTab, setActiveTab] = useState<'OVERVIEW' | 'MEDIA' | 'DEVICES_LOGS' | 'CONTROL_CENTER'>('OVERVIEW');
  const [localQueuePage, setLocalQueuePage] = useState(1);
  const [devicesPage, setDevicesPage] = useState(1);
  const [conflictsPage, setConflictsPage] = useState(1);
  const [mediaAssetsPage, setMediaAssetsPage] = useState(1);
  const [syncLogsPage, setSyncLogsPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);
  const [storageDiag, setStorageDiag] = useState<FirebaseStorageDiagnostic>(() => getFirebaseStorageDiagnostic());
  const [probingBucket, setProbingBucket] = useState(false);

  const loadDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetchSyncDashboard();
        if (res.ok && res.summary) {
          setSummary(res.summary);
          setErrorMsg(null);
        } else {
          setErrorMsg(res.error || 'Gagal memuat metrik sync & media.');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik sync & media.');
      } finally {
        setLoading(false);
      }
    },
    [fetchSyncDashboard]
  );

  useEffect(() => {
    let active = true;
    fetchSyncDashboard()
      .then((res) => {
        if (!active) return;
        if (res.ok && res.summary) {
          setSummary(res.summary);
          setErrorMsg(null);
        } else {
          setErrorMsg(res.error || 'Gagal memuat metrik sync & media.');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat metrik sync & media.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchSyncDashboard]);

  const handleManualDeltaSync = async () => {
    setSyncingNow(true);
    try {
      const res = await triggerDeltaSync(true, 'MANUAL');
      if (res.ok) {
        showToast(
          `Delta sync selesai: ${res.changesApplied} perubahan diterapkan (cursor #${res.latestCursor}).`,
          'success'
        );
      }
      await loadDashboard(true);
    } finally {
      setSyncingNow(false);
    }
  };

  const handleRetryUploads = async () => {
    setRetryingNow(true);
    try {
      await retryMediaUploads();
      setStorageDiag(getFirebaseStorageDiagnostic());
      await loadDashboard(true);
    } finally {
      setRetryingNow(false);
    }
  };

  const handleProbeStorageBucket = async () => {
    setProbingBucket(true);
    try {
      const probe = await probeFirebaseStorageBucketHealth(true);
      setStorageDiag(getFirebaseStorageDiagnostic());
      if (probe.available) {
        showToast('Bucket Firebase Storage merespons aktif. Antrean akan menggunakan Firebase Storage.', 'success');
        await retryMediaUploads();
      } else {
        showToast(
          probe.reason || 'Bucket Firebase Storage belum aktif (404). Foto otomatis memakai Server Durable Failover.',
          'warning'
        );
      }
      await loadDashboard(true);
    } finally {
      setProbingBucket(false);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      await clearLocalMediaCache();
      await loadDashboard(true);
    } finally {
      setClearingCache(false);
    }
  };

  const handleCancelQueueItem = async (photoId: string) => {
    setCancellingId(photoId);
    try {
      await cancelQueuedMediaUpload(photoId);
      await loadDashboard(true);
    } finally {
      setCancellingId(null);
    }
  };

  const hourlyChartData: SvgChartDatum[] = useMemo(() => {
    if (!summary) return [];
    return summary.hourlyTransferSeries.map((pt) => ({
      label: pt.label,
      value: pt.changes,
      secondaryValue: Math.round(pt.bytesKb),
    }));
  }, [summary]);

  const uploadQueueChartData: SvgChartDatum[] = useMemo(() => {
    if (!summary) return [];
    const ms = summary.mediaStats;
    return [
      { label: 'COMPLETED', value: ms.completedCount, color: '#22C55E' },
      { label: 'WAITING / LOCAL', value: ms.waitingUploadCount + ms.localPendingCount, color: '#38BDF8' },
      { label: 'UPLOADING / RETRY', value: ms.uploadingCount + ms.retryingCount, color: '#F59E0B' },
      { label: 'FAILED', value: ms.failedCount, color: '#EF4444' },
      { label: 'CANCELLED', value: ms.cancelledCount, color: '#94A3B8' },
    ];
  }, [summary]);

  if (loading && !summary) {
    return (
      <ReShoesCard className="flex items-center justify-center py-12 text-xs text-[var(--text-secondary)]">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        Memuat telemetri Delta Sync &amp; Media Storage...
      </ReShoesCard>
    );
  }

  if (!summary && errorMsg) {
    return (
      <EmptyStateCard
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Telemetri Sync Belum Tersedia"
        subtitle={errorMsg}
        action={
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Coba Muat Ulang
          </button>
        }
      />
    );
  }

  if (!summary) return null;

  const activeQueueCount =
    summary.mediaStats.waitingUploadCount +
    summary.mediaStats.localPendingCount +
    summary.mediaStats.uploadingCount +
    summary.mediaStats.retryingCount;

  const localQueueItems = offlineSyncStatus?.queueItems ?? [];
  const localOutboxItems = offlineSyncStatus?.outboxItems ?? [];

  const paginate = <T,>(items: T[], page: number, size: number) => {
    const safeTotalPages = Math.max(1, Math.ceil(items.length / Math.max(1, size)));
    const safePage = Math.min(Math.max(1, page), safeTotalPages);
    const start = (safePage - 1) * size;
    return { safePage, slice: items.slice(start, start + size) };
  };

  const localQueuePaged = paginate(localQueueItems, localQueuePage, Math.min(pageSize, 6));
  const devicesPaged = paginate(summary.devices, devicesPage, pageSize);
  const conflictsPaged = paginate(summary.recentConflicts, conflictsPage, Math.min(pageSize, 6));
  const mediaAssetsPaged = paginate(summary.recentMediaAssets, mediaAssetsPage, pageSize);
  const syncLogsPaged = paginate(summary.recentSyncLogs, syncLogsPage, pageSize);

  return (
    <div className="space-y-3">
      {/* Compact Health Banner + Action Controls */}
      <ReShoesCard className="space-y-2.5 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={summary.healthStatus} tone={getHealthTone(summary.healthStatus)} />
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">{summary.healthLabel}</h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">{summary.healthReason}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <Database className="h-3.5 w-3.5" />
                {summary.databaseStats.engine} ({summary.databaseStats.walMode ? 'WAL aktif' : 'Journal standar'})
              </span>
              <span className="font-mono-num tabular-nums">
                {summary.databaseStats.indexesCount} indeks aktif
              </span>
              <span className="font-mono-num tabular-nums">
                Ukuran DB: {formatBytes(summary.databaseStats.dbSizeBytes)}
              </span>
              <span className="font-mono-num tabular-nums">
                Base64 inline tersisa: {summary.databaseStats.inlineBase64PhotosRemaining}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingNow}
              onClick={() => void handleManualDeltaSync()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingNow ? 'animate-spin' : ''}`} />
              Jalankan Delta Sync
            </button>
            <button
              type="button"
              disabled={retryingNow}
              onClick={() => void handleRetryUploads()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-bold hover:border-[var(--border-strong)] disabled:opacity-60"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[var(--warning)]" />
              Retry Upload Gagal
            </button>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-bold hover:border-[var(--border-strong)]"
            >
              <Activity className="h-3.5 w-3.5 text-[var(--info)]" />
              Muat Ulang Metrik
            </button>
            <button
              type="button"
              disabled={clearingCache}
              onClick={() => void handleClearCache()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-bold hover:border-[var(--border-strong)] disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--error)]" />
              Bersihkan Cache Media (LRU)
            </button>
          </div>
        </div>
      </ReShoesCard>

      <CompactTabBar
        ariaLabel="Tab monitoring sinkronisasi"
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'OVERVIEW', label: 'Ringkasan', icon: <Activity className="h-3.5 w-3.5" /> },
          {
            id: 'MEDIA',
            label: 'Media & Storage',
            count: summary.recentMediaAssets.length + localQueueItems.length,
            icon: <Cloud className="h-3.5 w-3.5" />,
          },
          {
            id: 'DEVICES_LOGS',
            label: 'Perangkat & Log',
            count: summary.devices.length,
            icon: <Layers className="h-3.5 w-3.5" />,
          },
          { id: 'CONTROL_CENTER', label: 'Kontrol Media', icon: <Database className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* TAB 1: RINGKASAN */}
      {activeTab === 'OVERVIEW' && (
        <div className="space-y-3">
      {/* 2. 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiMetricCard
          title="Cursor Sinkronisasi"
          value={`#${summary.latestCursor.toLocaleString('id-ID')}`}
          subtitle={`${summary.last24hChangesCount.toLocaleString('id-ID')} delta (24 jam) · ${summary.totalChangesLogged.toLocaleString('id-ID')} total`}
          accent="info"
          icon={<Layers className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Efisiensi Bandwidth Media"
          value={`${summary.mediaStats.bandwidthSavedPct.toFixed(1)}%`}
          subtitle={`Thumb ${formatBytes(summary.mediaStats.totalThumbnailBytes)} + Med ${formatBytes(summary.mediaStats.totalMediumBytes)} vs Orig ${formatBytes(summary.mediaStats.totalOriginalBytes)}`}
          accent="success"
          icon={<ImageIcon className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Latensi Sync (Avg / P95)"
          value={`${Math.round(summary.avgSyncDurationMs)} ms`}
          subtitle={`P95: ${Math.round(summary.p95SyncDurationMs)} ms · Transfer 24j: ${formatBytes(summary.totalBytesTransferred24h)}`}
          accent="gold"
          icon={<Wifi className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Antrean Upload Foto"
          value={`${summary.mediaStats.completedCount} / ${summary.mediaStats.totalAssets}`}
          subtitle={`Firebase Storage aktif · Aktif: ${activeQueueCount} · Gagal: ${summary.mediaStats.failedCount}`}
          accent={summary.mediaStats.failedCount > 0 ? 'error' : 'success'}
          icon={<UploadCloud className="h-4 w-4" />}
        />
      </div>

      {/* 3. Visual Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ResponsiveSvgChart
          title="Volume Perubahan & Transfer 24 Jam"
          subtitle="Jumlah delta record per jam vs payload transfer (KB)"
          type="bar"
          data={hourlyChartData}
          primaryLabel="Perubahan (records)"
          secondaryLabel="Payload (KB)"
          primaryColor="#FACC15"
          secondaryColor="#38BDF8"
          isCurrency={false}
        />
        <ResponsiveSvgChart
          title="Distribusi Status Antrean Media"
          subtitle={`Deduplikasi SHA-256 hemat ${summary.mediaStats.deduplicatedCount} upload identik`}
          type="horizontal_bar"
          data={uploadQueueChartData}
          isCurrency={false}
        />
      </div>

      {/* 4. Pipeline Flow Diagram */}
      <ReShoesCard className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Alur Sync &amp; Media Enterprise (6 Pengguna)
            </h4>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Transaksi terpisah dari upload foto sehingga kasir &amp; teknisi tidak menunggu file besar selesai diunggah.
            </p>
          </div>
          <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
            Device Lokal: {offlineSyncStatus?.deviceId ?? '-'} (Cursor #{offlineSyncStatus?.lastAppliedCursor ?? 0})
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          {[
            {
              step: '1. Client 3-Tier & Outbox',
              detail: 'Kompres JPEG (Thumb 20-50 KB, Med 100-300 KB, Orig) + SHA-256 hash',
            },
            {
              step: '2. IndexedDB Queue',
              detail: `${localQueueItems.length} antrean media · ${offlineSyncStatus?.pendingMutationsCount ?? 0} mutasi offline`,
            },
            {
              step: '3. Delta & OCC Guard',
              detail: `Cursor #${summary.latestCursor} + optimistic version lock`,
            },
            {
              step: '4. Cloud Storage + Firestore',
              detail: `${summary.databaseStats.ordersCount} order · ${summary.mediaStats.totalAssets} metadata foto (URL unduhan Firebase Storage)`,
            },
            {
              step: '5. Broadcast 6 Perangkat',
              detail: 'WebSocket push delta cursor real-time ke Owner, Admin & 4 Teknisi',
            },
          ].map((node) => (
            <div
              key={node.step}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs"
            >
              <div className="font-bold text-[var(--text-primary)]">{node.step}</div>
              <div className="mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">{node.detail}</div>
            </div>
          ))}
        </div>
      </ReShoesCard>
        </div>
      )}

      {/* TAB 2: MEDIA & STORAGE */}
      {activeTab === 'MEDIA' && (
        <div className="space-y-3">
      {/* 5. Firebase Storage Status, Optional Drive Archive & Local IndexedDB Queue */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <ReShoesCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[var(--info)]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Google Drive Media Engine
              </h4>
            </div>
            <StatusBadge
              label={driveStagingStatus.driveConnected ? 'Drive Sesi Terhubung' : 'Mode Server Private Store'}
              tone={driveStagingStatus.driveConnected ? 'success' : 'warning'}
            />
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Hierarki Folder Drive</span>
              <span className="font-mono-num text-right font-semibold text-[var(--text-primary)]">
                {summary.googleDriveStatus.folderHierarchy}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Mekanisme Autentikasi</span>
              <span className="text-right font-semibold text-[var(--text-primary)]">
                {summary.googleDriveStatus.authMode}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Aset Tersinkron ke Drive</span>
              <span className="font-mono-num font-bold text-[var(--success)]">
                {summary.googleDriveStatus.driveSyncedAssets}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-secondary)]">Menunggu Mirror Drive</span>
              <span className="font-mono-num font-bold text-[var(--warning)]">
                {summary.googleDriveStatus.pendingDriveMirrorAssets}
              </span>
            </div>
          </div>

          {!driveStagingStatus.driveConnected ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] p-2.5 text-xs">
              <span className="text-[var(--text-secondary)]">
                <strong>Arsitektur aktif:</strong> File foto diunggah <strong>hanya ke Cloud Storage for Firebase</strong>, lalu URL unduhan &amp; metadatanya disimpan bersama data operasional di <strong>Cloud Firestore</strong>. Google Drive hanya digunakan sebagai <em>backup arsip manual opsional</em>.
              </span>
              <button
                type="button"
                onClick={async () => {
                  if (isNativeApkWebView()) {
                    const targetUrl = buildGoogleDriveConnectUrl(serverUrl);
                    const opened = openGoogleDriveConnectInBrowser(serverUrl);
                    if (opened) {
                      showToast('Membuka Chrome untuk menghubungkan Google Drive...', 'info');
                    } else {
                      try {
                        await navigator.clipboard.writeText(targetUrl);
                        showToast(`Link disalin. Buka di Chrome: ${targetUrl}`, 'warning');
                      } catch {
                        showToast(`Buka di Chrome: ${targetUrl}`, 'warning');
                      }
                    }
                    return;
                  }
                  void connectGoogleDriveForSync();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {isNativeApkWebView() ? 'Buka di Chrome (Hubungkan Drive)' : 'Hubungkan Google Drive'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)]/50 p-2.5 text-xs">
              <span className="text-[var(--text-secondary)]">
                Setiap foto baru yang diunggah ke Google Drive otomatis diberikan akses lihat (baca saja) untuk seluruh tim di aplikasi ini.
              </span>
              <button
                type="button"
                disabled={sharingDrive}
                onClick={() => setConfirmShareOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)] hover:opacity-95 disabled:opacity-60"
              >
                <Share2 className="h-3.5 w-3.5" />
                {sharingDrive ? 'Membagikan...' : 'Bagikan Semua Foto Lama'}
              </button>
            </div>
          )}

          <ModalDialog
            open={confirmShareOpen}
            onClose={() => {
              if (!sharingDrive) setConfirmShareOpen(false);
            }}
            title="Bagikan Akses Foto Google Drive"
            subtitle="Izin baca saja (Siapa saja yang memiliki tautan) untuk semua file foto ReShoes"
            maxWidthClass="max-w-md"
          >
            <div className="space-y-4 text-xs">
              <p className="text-[var(--text-secondary)]">
                Tindakan ini akan memperbarui izin seluruh folder dan file foto sepatu di{' '}
                <strong className="text-[var(--text-primary)]">RESHOES_STORAGE</strong> pada Google Drive Anda
                menjadi <strong>hanya lihat (reader)</strong> agar Admin, QC, Teknisi, dan semua anggota tim dapat
                melihat pratinjau foto di dalam aplikasi tanpa harus login akun Google Owner.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={sharingDrive}
                  onClick={() => setConfirmShareOpen(false)}
                  className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={sharingDrive}
                  onClick={async () => {
                    setSharingDrive(true);
                    try {
                      const res = await shareAllReshoesMediaWithAnyone();
                      if (res.ok) {
                        showToast(
                          `Akses lihat aktif untuk ${res.sharedCount} foto Drive${res.failedCount > 0 ? ` (${res.failedCount} gagal)` : ''}.`,
                          res.failedCount > 0 ? 'warning' : 'success'
                        );
                        setConfirmShareOpen(false);
                      } else {
                        showToast(res.reason || 'Gagal memperbarui izin Google Drive.', 'error');
                      }
                    } finally {
                      setSharingDrive(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {sharingDrive ? 'Memproses...' : 'Ya, Bagikan Akses Lihat'}
                </button>
              </div>
            </div>
          </ModalDialog>
        </ReShoesCard>

        <ReShoesCard className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Antrean Upload Perangkat Ini (IndexedDB)
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={probingBucket}
                onClick={() => void handleProbeStorageBucket()}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-primary)] disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${probingBucket ? 'animate-spin' : ''}`} />
                {probingBucket ? 'Mengecek Bucket...' : 'Tes Bucket Firebase'}
              </button>
              <span className="font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]">
                {localQueueItems.length} item · {localOutboxItems.length} mutasi outbox
              </span>
            </div>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
              storageDiag.blocked
                ? 'border-[var(--warning)]/40 bg-[var(--warning-bg)]/40 text-[var(--text-primary)]'
                : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
            }`}
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-semibold">
                {storageDiag.blocked
                  ? 'Mode Failover Server Durable Aktif (Firebase Storage Bucket Belum Aktif)'
                  : `Target Utama: Cloud Storage for Firebase (${storageDiag.bucket || 'belum diset'})`}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {storageDiag.blocked
                  ? `${storageDiag.reason || 'Bucket 404.'} Foto tetap diunggah cepat ke Server Durable & disinkronkan ke Firestore tanpa antre error retry 5.`
                  : 'Jika bucket Firebase Storage mengembalikan HTTP 404 / CORS (storage/unknown), antrean otomatis berpindah ke Server Durable agar upload tidak macet.'}
              </div>
            </div>
            <StatusBadge
              label={storageDiag.blocked ? `Failover (${storageDiag.lastHttpStatus ?? '404'})` : 'Siap'}
              tone={storageDiag.blocked ? 'warning' : 'success'}
            />
          </div>

          {localQueueItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] py-6 text-center text-xs text-[var(--text-muted)]">
              Tidak ada antrean upload foto lokal saat ini.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1.5">
                {localQueuePaged.slice.map((item) => {
                  const canCancel =
                    item.status !== 'COMPLETED' && item.status !== 'CANCELLED';
                  return (
                    <div
                      key={item.photoId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <StatusBadge label={item.status} tone={getUploadStatusTone(item.status)} />
                          <span className="truncate font-semibold text-[var(--text-primary)]">{item.fileName}</span>
                        </div>
                        <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {item.stageType} · {formatBytes(item.fileSize)} · retry {item.retryCount}
                          {item.lastError ? ` · ${item.lastError}` : ''}
                        </div>
                      </div>
                      {canCancel && (
                        <button
                          type="button"
                          disabled={cancellingId === item.photoId}
                          onClick={() => void handleCancelQueueItem(item.photoId)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 py-1 text-[11px] font-bold text-[var(--error)] hover:bg-[var(--error-bg)] disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Batal
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <PaginationBar
                currentPage={localQueuePaged.safePage}
                totalItems={localQueueItems.length}
                pageSize={Math.min(pageSize, 6)}
                onPageChange={setLocalQueuePage}
                itemLabel="antrean"
              />
            </div>
          )}
        </ReShoesCard>
      </div>

      {/* Recent Media Assets (paginated) */}
      <ReShoesCard className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Aset Media Terbaru ({summary.recentMediaAssets.length})
          </h4>
        </div>
        {summary.recentMediaAssets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-default)] py-5 text-center text-xs text-[var(--text-muted)]">
            Belum ada aset media terpisah yang tersimpan di tabel media_assets.
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
              {mediaAssetsPaged.slice.map((m) => (
                <div
                  key={m.photoId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge label={m.uploadStatus} tone={getUploadStatusTone(m.uploadStatus)} />
                      <span className="truncate font-semibold text-[var(--text-primary)]">{m.fileName}</span>
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {m.stageType} · Thumb {formatBytes(m.thumbnailSize)} · Med {formatBytes(m.mediumSize)} · Orig{' '}
                      {formatBytes(m.fileSize)}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold text-[var(--text-secondary)]">
                    {m.storageProvider === 'FIREBASE_STORAGE'
                      ? 'Firebase Storage'
                      : m.driveWebViewLink
                        ? 'Drive Arsip (Lama)'
                        : 'Server Store'}
                  </span>
                </div>
              ))}
            </div>
            <PaginationBar
              currentPage={mediaAssetsPaged.safePage}
              totalItems={summary.recentMediaAssets.length}
              pageSize={pageSize}
              onPageChange={setMediaAssetsPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[6, 8, 12, 20]}
              itemLabel="aset"
            />
          </div>
        )}
      </ReShoesCard>
        </div>
      )}

      {/* TAB 3: PERANGKAT & LOG */}
      {activeTab === 'DEVICES_LOGS' && (
        <div className="space-y-3">
      {/* 6. Device Cursors Table */}
      <ReShoesCard className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Status Cursor Perangkat &amp; Pengguna ({summary.devices.length} perangkat tercatat)
          </h4>
          <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
            Target Cursor Global: #{summary.latestCursor}
          </span>
        </div>

        {summary.devices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-default)] py-6 text-center text-xs text-[var(--text-muted)]">
            Belum ada perangkat yang melakukan Delta Sync cursor.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-bold">Pengguna &amp; Role</th>
                  <th className="py-2 pr-3 font-bold">Device ID</th>
                  <th className="py-2 pr-3 font-bold">Cursor / Lag</th>
                  <th className="py-2 pr-3 font-bold">Durasi &amp; Transfer</th>
                  <th className="py-2 pr-3 font-bold">Antrean Lokal</th>
                  <th className="py-2 font-bold">Status &amp; Sync Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--divider-subtle)]">
                {devicesPaged.slice.map((dev) => {
                  const lag = Math.max(0, summary.latestCursor - dev.lastCursor);
                  const connTone: BadgeTone =
                    dev.connectionStatus === 'ONLINE'
                      ? 'success'
                      : dev.connectionStatus === 'SYNCING'
                        ? 'info'
                        : dev.connectionStatus === 'ERROR'
                          ? 'error'
                          : 'warning';
                  return (
                    <tr key={dev.deviceId}>
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-[var(--text-primary)]">{dev.memberName || 'Sistem'}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{dev.role || '-'}</div>
                      </td>
                      <td className="font-mono-num py-2.5 pr-3 text-[11px] text-[var(--text-secondary)]">
                        {dev.deviceId}
                      </td>
                      <td className="font-mono-num py-2.5 pr-3 tabular-nums">
                        <span className="font-bold text-[var(--text-primary)]">#{dev.lastCursor}</span>{' '}
                        <span className={lag > 0 ? 'text-[var(--warning)]' : 'text-[var(--success)]'}>
                          ({lag === 0 ? 'Up-to-date' : `-${lag} lag`})
                        </span>
                      </td>
                      <td className="font-mono-num py-2.5 pr-3 tabular-nums text-[var(--text-secondary)]">
                        {Math.round(dev.lastDurationMs)} ms · {formatBytes(dev.bytesTransferred)}
                      </td>
                      <td className="font-mono-num py-2.5 pr-3 tabular-nums text-[var(--text-secondary)]">
                        {dev.pendingLocalChanges} mutasi · {dev.pendingMediaUploads} foto ({dev.failedMediaUploads} gagal)
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge label={dev.connectionStatus} tone={connTone} />
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {dev.lastSyncAt ? formatDateTime(dev.lastSyncAt) : '-'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <PaginationBar
              className="mt-2.5"
              currentPage={devicesPaged.safePage}
              totalItems={summary.devices.length}
              pageSize={pageSize}
              onPageChange={setDevicesPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[6, 8, 12, 20]}
              itemLabel="perangkat"
            />
          </div>
        )}
      </ReShoesCard>

      {/* Conflicts + Sync Logs (Paginated side-by-side) */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <ReShoesCard className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Log Konflik OCC ({summary.recentConflicts.length})
            </h4>
            {summary.recentConflicts.length === 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Nol konflik tertolak
              </span>
            )}
          </div>
          {summary.recentConflicts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] py-5 text-center text-xs text-[var(--text-muted)]">
              Belum ada konflik versi antar-perangkat yang terdeteksi.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1.5">
                {conflictsPaged.slice.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-[var(--text-primary)]">
                        {c.entityType} · {c.recordId}
                      </span>
                      <StatusBadge label={c.resolution} tone="warning" />
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      Oleh {c.actorName} · v{c.expectedVersion} vs server v{c.serverVersion} · Field:{' '}
                      {c.conflictFields.join(', ') || '-'}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{formatDateTime(c.createdAt)}</div>
                  </div>
                ))}
              </div>
              <PaginationBar
                currentPage={conflictsPaged.safePage}
                totalItems={summary.recentConflicts.length}
                pageSize={Math.min(pageSize, 6)}
                onPageChange={setConflictsPage}
                itemLabel="konflik"
              />
            </div>
          )}
        </ReShoesCard>

        <ReShoesCard className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Riwayat Eksekusi Sinkronisasi ({summary.recentSyncLogs.length})
          </h4>
          {summary.recentSyncLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] py-5 text-center text-xs text-[var(--text-muted)]">
              Belum ada log sinkronisasi tercatat.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1 text-xs">
                {syncLogsPaged.slice.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--divider-subtle)] px-2.5 py-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge
                        label={log.status}
                        tone={log.status === 'SUCCESS' ? 'success' : log.status === 'FAILED' ? 'error' : 'warning'}
                      />
                      <span className="font-bold text-[var(--text-primary)]">{log.syncType}</span>
                      <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                        {log.deviceId} · #{log.cursorFrom}→#{log.cursorTo} ({log.changesCount})
                      </span>
                    </div>
                    <div className="font-mono-num flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>{Math.round(log.durationMs)} ms</span>
                      <span>{formatBytes(log.bytesTransferred)}</span>
                    </div>
                    {log.errorMessage && (
                      <div className="flex w-full items-center gap-1 text-[11px] text-[var(--error)]">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        {log.errorMessage}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <PaginationBar
                currentPage={syncLogsPaged.safePage}
                totalItems={summary.recentSyncLogs.length}
                pageSize={pageSize}
                onPageChange={setSyncLogsPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[6, 8, 12, 20]}
                itemLabel="log"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
        </div>
      )}

      {/* TAB 4: KONTROL MEDIA */}
      {activeTab === 'CONTROL_CENTER' && <MediaControlCenterPanel />}
    </div>
  );
};
