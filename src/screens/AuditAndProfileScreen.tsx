import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  Edit3,
  GitBranch,
  History,
  LogOut,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  CompactTabBar,
  FilterChipRow,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
  TableColumn,
} from '../components/SharedComponents';
import { createDefaultBackupSettings, WORKSHOP_CLOUD_CONSTANTS } from '../data/masterData';
import {
  buildGoogleDriveConnectUrl,
  downloadBackupFromGoogleDrive,
  DriveBackupFileEntry,
  hasActiveGoogleWorkspaceToken,
  isNativeApkWebView,
  listDriveBackups,
  openGoogleDriveConnectInBrowser,
  uploadBackupToGoogleDrive,
} from '../services/googleWorkspace';
import {
  DatabasePersistenceInfo,
  SupabaseBackupStatusInfo,
  SupabaseBackupSummary,
  useReShoes,
} from '../store/ReShoesContext';
import {
  APP_ROLE_LABELS,
  AppRole,
  AppearanceMode,
  AuditLog,
  BackupClientPreferences,
  BackupPhotoResolutionMode,
  BackupSettings,
  WAGE_POLICY_METHOD_LABELS,
  WagePolicyMethod,
  WorkshopMember,
} from '../types/models';
import { formatDateTime } from '../utils/formatters';

export const AuditAndProfileScreen: React.FC = () => {
  const {
    state,
    activeMember,
    isOwner,
    isOwnerSession,
    isManager,
    setAppearanceMode,
    logout,
    switchToMember,
    createWorkshopMember,
    createEmailInvite,
    revokeEmailInvite,
    toggleMemberActive,
    deleteMember,
    updateSystemSettings,
    getDatabasePersistenceInfo,
    createDatabaseBackupCheckpoint,
    exportDatabaseBackup,
    restoreDatabaseBackup,
    getSupabaseBackupStatus,
    pushSupabaseBackup,
    restoreFromSupabaseBackup,
    clearAllOperationalData,
    isStandaloneApp,
    serverUrl,
    defaultApkServerUrl,
    setServerUrl,
    resetServerUrlToDefault,
    testServerConnection,
    connectionStatus,
    setCurrentScreen,
    showToast,
    firestoreSyncStatus,
    syncNowToFirestore,
    restoreFromFirestoreCloud,
    refreshFirestoreSummary,
    driveStagingStatus,
    setAutoPushDriveEnabled,
    connectGoogleDriveForSync,
    pushIndexedDbStagingToDrive,
    syncIndexedDbWithDrive,
    refreshDriveStagingStatus,
  } = useReShoes();

  const [serverUrlDraft, setServerUrlDraft] = useState(serverUrl);
  const [testingConn, setTestingConn] = useState(false);
  const [connTestResult, setConnTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'PROFILE' | 'ACCOUNTS' | 'SYNC_BACKUP' | 'AUDIT'>('PROFILE');
  const [syncSubTab, setSyncSubTab] = useState<'BACKUP' | 'CLOUD' | 'PHOTOS' | 'SUPABASE'>('BACKUP');
  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(8);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AppRole>('TECHNICIAN');
  const [inviteSlot, setInviteSlot] = useState('TEK-05');
  const [inviteActivateNow, setInviteActivateNow] = useState(true);
  const [inviteTechId, setInviteTechId] = useState('');

  const [editMemberTarget, setEditMemberTarget] = useState<WorkshopMember | null>(null);
  const [editMemberEmail, setEditMemberEmail] = useState('');
  const [editMemberName, setEditMemberName] = useState('');
  const [editMemberRole, setEditMemberRole] = useState<AppRole>('TECHNICIAN');
  const [editMemberSlot, setEditMemberSlot] = useState('');
  const [editMemberTechId, setEditMemberTechId] = useState('');
  const [savingMemberEdit, setSavingMemberEdit] = useState(false);

  const [dbInfo, setDbInfo] = useState<DatabasePersistenceInfo | null>(null);
  const [loadingDbInfo, setLoadingDbInfo] = useState(false);
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseBackupStatusInfo | null>(null);
  const [loadingSupabase, setLoadingSupabase] = useState(false);
  const [pushingSupabase, setPushingSupabase] = useState(false);
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [supabaseSqlModalOpen, setSupabaseSqlModalOpen] = useState(false);
  const [pendingSupabaseRestore, setPendingSupabaseRestore] = useState<SupabaseBackupSummary | null>(null);
  const [restoringSupabase, setRestoringSupabase] = useState(false);
  const [firestoreRestoreModalOpen, setFirestoreRestoreModalOpen] = useState(false);
  const [firestoreActionPending, setFirestoreActionPending] = useState<'sync' | 'restore' | null>(null);
  const [driveStagingAction, setDriveStagingAction] = useState<'connect' | 'push' | 'sync' | null>(null);
  const [driveConfirmMode, setDriveConfirmMode] = useState<'push_only' | 'push_and_sync' | 'two_way_sync' | null>(null);

  const [pendingRestorePayload, setPendingRestorePayload] = useState<{
    fileName: string;
    ordersCount: number;
    shoesCount: number;
    photosCount?: number;
    mediaPayloadsCount?: number;
    photoResolutionMode?: string;
    hasClientPreferences?: boolean;
    hasSettings?: boolean;
    fileSizeMb?: string;
    raw: unknown;
    clientPreferences?: BackupClientPreferences;
  } | null>(null);
  const [restoringDb, setRestoringDb] = useState(false);
  const [exportingFullBackup, setExportingFullBackup] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [driveBackingUp, setDriveBackingUp] = useState(false);
  const [driveBackupModalOpen, setDriveBackupModalOpen] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFileEntry[]>([]);
  const [loadingDriveBackups, setLoadingDriveBackups] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [settingsDraft, setSettingsDraft] = useState<{
    shopName?: string;
    maxTasks?: number;
    driveWebAppUrl?: string;
    driveRootFolderId?: string;
    googleSheetId?: string;
    slaIncludeHoldTime?: boolean;
    autoBackupSupabase?: boolean;
    autoSyncFirestore?: boolean;
    deadlineWarningDays?: number;
    deadlineNearDays?: number;
    deadlineCriticalDays?: number;
    wagePolicyMethod?: WagePolicyMethod;
    defaultPriceWagePct?: number;
    backupSettings?: BackupSettings;
  }>({});
  const shopName = settingsDraft.shopName ?? state.settings.shopName;
  const maxTasks = settingsDraft.maxTasks ?? state.settings.maxActiveTasksPerTech;
  const driveWebAppUrl = settingsDraft.driveWebAppUrl ?? state.settings.driveWebAppUrl ?? '';
  const driveRootFolderId = settingsDraft.driveRootFolderId ?? state.settings.driveRootFolderId ?? '';
  const googleSheetId = settingsDraft.googleSheetId ?? state.settings.googleSheetId ?? '';
  const slaIncludeHoldTime = settingsDraft.slaIncludeHoldTime ?? state.settings.slaIncludeHoldTime ?? false;
  const autoBackupSupabase = settingsDraft.autoBackupSupabase ?? state.settings.autoBackupSupabase ?? true;
  const autoSyncFirestore = settingsDraft.autoSyncFirestore ?? state.settings.autoSyncFirestore ?? true;
  const deadlineCriticalDays =
    settingsDraft.deadlineCriticalDays ??
    Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24));
  const deadlineNearDays =
    settingsDraft.deadlineNearDays ??
    Math.max(deadlineCriticalDays, Math.round((state.settings.deadlineNearHours ?? 72) / 24));
  const deadlineWarningDays =
    settingsDraft.deadlineWarningDays ??
    Math.max(deadlineNearDays, Math.round((state.settings.deadlineWarningHours ?? 120) / 24));
  const wagePolicyMethod = settingsDraft.wagePolicyMethod ?? state.settings.wagePolicyMethod ?? 'TECHNICIAN_BASED';
  const defaultPriceWagePct = settingsDraft.defaultPriceWagePct ?? state.settings.defaultPriceWagePct ?? 40;
  const backupSettings: BackupSettings = useMemo(() => {
    const defaults = createDefaultBackupSettings();
    return {
      ...defaults,
      ...(state.settings.backupSettings ?? {}),
      ...(settingsDraft.backupSettings ?? {}),
    };
  }, [settingsDraft.backupSettings, state.settings.backupSettings]);

  const updateBackupDraft = (patch: Partial<BackupSettings>) => {
    setSettingsDraft((prev) => ({
      ...prev,
      backupSettings: {
        ...createDefaultBackupSettings(),
        ...(state.settings.backupSettings ?? {}),
        ...(prev.backupSettings ?? {}),
        ...patch,
      },
    }));
  };

  const handleSaveBackupSettingsOnly = () => {
    updateSystemSettings({
      backupSettings: {
        ...backupSettings,
        retentionCheckpointCount: Math.max(2, Math.min(20, Math.round(backupSettings.retentionCheckpointCount || 5))),
        autoBackupIntervalMinutes: Math.max(1, Math.min(1440, Math.round(backupSettings.autoBackupIntervalMinutes || 5))),
        updatedAt: backupSettings.updatedAt,
      },
    });
    setSettingsDraft((prev) => {
      const next = { ...prev };
      delete next.backupSettings;
      return next;
    });
    showToast('Settingan backup & semua foto berhasil disimpan.', 'success');
    void handleRefreshDbInfo();
  };

  const formatBytesLabel = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  };

  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'ALL' | 'ORDER' | 'PRODUCTION' | 'FINANCE' | 'SYSTEM'>('ALL');
  const [auditQuery, setAuditQuery] = useState('');
  const [driveAutoPromptState, setDriveAutoPromptState] = useState<'idle' | 'connecting' | 'needs_tap'>('idle');
  const driveAutoConnectTriedRef = useRef(false);

  const activeAccountCount = state.members.filter((m) => m.active).length;

  useEffect(() => {
    if (!activeMember?.id) return;
    let active = true;
    const load = async () => {
      setLoadingDbInfo(true);
      const res = await getDatabasePersistenceInfo();
      if (active && res.ok && res.info) {
        setDbInfo(res.info);
      }
      if (active) setLoadingDbInfo(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, [activeMember?.id, getDatabasePersistenceInfo, state.orders.length, state.shoes.length]);

  useEffect(() => {
    if (!activeMember?.id) return;
    let active = true;
    const loadSupa = async () => {
      setLoadingSupabase(true);
      const res = await getSupabaseBackupStatus();
      if (active && res.ok && res.status) {
        setSupabaseStatus(res.status);
      }
      if (active) setLoadingSupabase(false);
    };
    void loadSupa();
    return () => {
      active = false;
    };
  }, [activeMember?.id, getSupabaseBackupStatus]);

  useEffect(() => {
    if (!activeMember?.id || isNativeApkWebView() || driveStagingStatus.driveConnected) return;
    if (driveAutoConnectTriedRef.current) return;
    try {
      if (sessionStorage.getItem('reshoes_connect_drive_prompt') !== '1') return;
      sessionStorage.removeItem('reshoes_connect_drive_prompt');
    } catch {
      return;
    }
    driveAutoConnectTriedRef.current = true;
    let active = true;
    const runAutoConnect = async () => {
      setDriveAutoPromptState('connecting');
      const res = await connectGoogleDriveForSync();
      if (!active) return;
      if (res.ok) {
        setDriveAutoPromptState('idle');
      } else {
        setDriveAutoPromptState('needs_tap');
      }
    };
    void runAutoConnect();
    return () => {
      active = false;
    };
  }, [activeMember?.id, connectGoogleDriveForSync, driveStagingStatus.driveConnected]);

  const handleRefreshDbInfo = async () => {
    setLoadingDbInfo(true);
    setLoadingSupabase(true);
    const [res, supaRes] = await Promise.all([
      getDatabasePersistenceInfo(),
      getSupabaseBackupStatus(),
      refreshFirestoreSummary(),
    ]);
    setLoadingDbInfo(false);
    setLoadingSupabase(false);
    if (res.ok && res.info) {
      setDbInfo(res.info);
      showToast('Status ketahanan & sinkronisasi database diperbarui.', 'success');
    } else if (res.error) {
      showToast(res.error, 'error');
    }
    if (supaRes.ok && supaRes.status) {
      setSupabaseStatus(supaRes.status);
    }
  };

  const handlePushSupabaseBackup = async () => {
    setPushingSupabase(true);
    const res = await pushSupabaseBackup('pre_update');
    setPushingSupabase(false);
    if (res.ok && res.status) {
      setSupabaseStatus(res.status);
    } else {
      const statusRes = await getSupabaseBackupStatus();
      if (statusRes.ok && statusRes.status) {
        setSupabaseStatus(statusRes.status);
        if (statusRes.status.needsTableSetup) {
          setSupabaseSqlModalOpen(true);
        }
      }
    }
  };

  const handleOpenSupabaseRestoreModal = async () => {
    setSupabaseModalOpen(true);
    setLoadingSupabase(true);
    const res = await getSupabaseBackupStatus();
    setLoadingSupabase(false);
    if (res.ok && res.status) {
      setSupabaseStatus(res.status);
    }
  };

  const handleCopySupabaseSql = async () => {
    const sql = supabaseStatus?.setupSql;
    if (!sql) return;
    try {
      await navigator.clipboard.writeText(sql);
      showToast('SQL tabel backup Supabase berhasil disalin.', 'success');
    } catch {
      setSupabaseSqlModalOpen(true);
    }
  };

  const handleRefreshSupabaseStatus = async () => {
    setLoadingSupabase(true);
    const res = await getSupabaseBackupStatus();
    setLoadingSupabase(false);
    if (res.ok && res.status) {
      setSupabaseStatus(res.status);
      if (res.status.configured && res.status.reachable && !res.status.needsTableSetup) {
        showToast('Koneksi Supabase aktif & siap digunakan.', 'success');
      } else if (res.status.needsTableSetup) {
        showToast('Koneksi berhasil, tetapi tabel backup belum dibuat.', 'warning');
      } else if (!res.status.configured) {
        showToast('SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terbaca di server.', 'warning');
      } else if (res.status.error) {
        showToast(res.status.error, 'error');
      }
    } else if (res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleCopyEnvKey = async (keyName: string) => {
    try {
      await navigator.clipboard.writeText(keyName);
      showToast(`Nama variabel ${keyName} disalin.`, 'success');
    } catch {
      showToast(`Salin manual nama variabel: ${keyName}`, 'warning');
    }
  };

  const collectClientPreferences = (): BackupClientPreferences => {
    const readJson = <T,>(key: string): T | null => {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    };
    const readStr = (key: string): string | null => {
      try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      } catch {
        return null;
      }
    };
    const focusRaw = readStr('reshoes_nav_focus_mode_v1');
    return {
      appearanceMode: state.appearanceMode,
      uiPrefs: readJson<Record<string, unknown>>('reshoes_ui_prefs_v1'),
      sidebarGroups: readJson<Record<string, boolean>>('reshoes_sidebar_groups_v1'),
      navFocusMode: focusRaw === '1' ? true : focusRaw === '0' ? false : null,
      // Do not bundle serverUrl in backups so restoring never splits Web and APK onto different servers.
      serverUrl: null,
      exportedFrom: isStandaloneApp ? 'ANDROID_APK' : 'WEB',
    };
  };

  const applyClientPreferences = (prefs: BackupClientPreferences | undefined) => {
    if (!prefs || typeof prefs !== 'object') return;
    try {
      if (prefs.appearanceMode === 'light' || prefs.appearanceMode === 'dark' || prefs.appearanceMode === 'system') {
        setAppearanceMode(prefs.appearanceMode);
      }
      if (prefs.uiPrefs && typeof prefs.uiPrefs === 'object') {
        localStorage.setItem('reshoes_ui_prefs_v1', JSON.stringify(prefs.uiPrefs));
      }
      if (prefs.sidebarGroups && typeof prefs.sidebarGroups === 'object') {
        localStorage.setItem('reshoes_sidebar_groups_v1', JSON.stringify(prefs.sidebarGroups));
      }
      if (typeof prefs.navFocusMode === 'boolean') {
        localStorage.setItem('reshoes_nav_focus_mode_v1', prefs.navFocusMode ? '1' : '0');
      }
    } catch {
      // Ignore storage errors on restricted webviews
    }
  };

  const triggerJsonDownload = (payload: unknown, fileName: string) => {
    const jsonText = JSON.stringify(payload);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullCompleteBackup = async () => {
    setExportingFullBackup(true);
    try {
      const res = await exportDatabaseBackup({
        forceAll: true,
        includePhotos: true,
        photoResolutionMode: 'ALL_VARIANTS',
      });
      if (!res.ok || !res.backup) return;
      const base =
        res.backup && typeof res.backup === 'object'
          ? (res.backup as Record<string, unknown>)
          : { data: res.backup };
      const fullPackage = {
        ...base,
        backupKind: 'RESHOES_FULL_COMPLETE_BACKUP',
        clientPreferences: collectClientPreferences(),
      };
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      triggerJsonDownload(fullPackage, `reshoes-backup-SEMUA-${stamp}.json`);
      void handleRefreshDbInfo();
    } finally {
      setExportingFullBackup(false);
    }
  };

  const handleDownloadBackup = async () => {
    setExportingFullBackup(true);
    try {
      const res = await exportDatabaseBackup({
        includePhotos: backupSettings.includeAllPhotos,
        photoResolutionMode: backupSettings.photoResolutionMode,
      });
      if (!res.ok || !res.backup) return;
      const base =
        res.backup && typeof res.backup === 'object'
          ? (res.backup as Record<string, unknown>)
          : { data: res.backup };
      const fullPackage = {
        ...base,
        clientPreferences: collectClientPreferences(),
      };
      const stamp = new Date().toISOString().slice(0, 10);
      const suffix = backupSettings.includeAllPhotos ? 'full-photos' : 'data-only';
      triggerJsonDownload(fullPackage, `reshoes-backup-${suffix}-${stamp}.json`);
      void handleRefreshDbInfo();
    } finally {
      setExportingFullBackup(false);
    }
  };

  const handleCreateCheckpoint = async () => {
    const res = await createDatabaseBackupCheckpoint();
    if (res.ok && res.info) {
      setDbInfo(res.info);
    }
  };

  const handleUploadBackupToDrive = async () => {
    setDriveBackingUp(true);
    try {
      if (!hasActiveGoogleWorkspaceToken()) {
        await handleCreateCheckpoint();
        await syncNowToFirestore(true);
        showToast(
          'Backup web tersimpan ke Server, IndexedDB & Firestore tanpa menampilkan Sign Account.',
          'success'
        );
        return;
      }
      const includeDrivePhotos = backupSettings.includeAllPhotos && backupSettings.includePhotosInDrive;
      const res = await exportDatabaseBackup({
        includePhotos: includeDrivePhotos,
        photoResolutionMode: backupSettings.photoResolutionMode,
      });
      if (!res.ok || !res.backup) return;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      const suffix = includeDrivePhotos ? 'full-photos' : 'data-only';
      const uploaded = await uploadBackupToGoogleDrive(
        res.backup,
        `reshoes-backup-${suffix}-${stamp}.json`,
        { interactive: false }
      );
      showToast(`Backup tersimpan di Google Drive: ${uploaded.name}`, 'success');
      void handleRefreshDbInfo();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mencadangkan ke Google Drive.', 'error');
    } finally {
      setDriveBackingUp(false);
    }
  };

  const handleOpenDriveRestoreModal = async () => {
    if (!hasActiveGoogleWorkspaceToken()) {
      setFirestoreRestoreModalOpen(true);
      return;
    }
    setDriveBackupModalOpen(true);
    setLoadingDriveBackups(true);
    try {
      const files = await listDriveBackups({ interactive: false });
      setDriveBackups(files);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat daftar backup Google Drive.', 'error');
    } finally {
      setLoadingDriveBackups(false);
    }
  };

  const extractBackupEnvelope = (raw: unknown): {
    normalized: {
      snapshot: { orders: unknown[]; shoes: unknown[]; [key: string]: unknown };
      pinRecords?: unknown[];
      mediaPayloads?: unknown[];
      backupManifest?: Record<string, unknown>;
    };
    ordersCount: number;
    shoesCount: number;
    photosCount: number;
    mediaPayloadsCount: number;
    photoResolutionMode?: string;
    hasSettings?: boolean;
    clientPreferences?: BackupClientPreferences;
  } | null => {
    const countSnapshotPhotos = (snap: Record<string, unknown>, mediaList: unknown[]): number => {
      const manifestObj = snap.backupManifest as { photoInventory?: { totalPhotosCount?: number } } | undefined;
      if (manifestObj?.photoInventory?.totalPhotosCount !== undefined) {
        return Number(manifestObj.photoInventory.totalPhotosCount || 0);
      }
      const orderPhotos = Array.isArray(snap.orderPhotos) ? snap.orderPhotos.length : 0;
      const workPhotos = Array.isArray(snap.workPhotos) ? snap.workPhotos.length : 0;
      const payrollReceipts = Array.isArray(snap.payrollPayments)
        ? snap.payrollPayments.filter((p) => Boolean((p as { receiptImageDataUrl?: string | null })?.receiptImageDataUrl)).length
        : 0;
      const opexReceipts = Array.isArray(snap.operatingExpenses)
        ? snap.operatingExpenses.filter((e) => Boolean((e as { receiptImageDataUrl?: string | null })?.receiptImageDataUrl)).length
        : 0;
      const kasAtts = Array.isArray(snap.kasDapurAttachments) ? snap.kasDapurAttachments.length : 0;
      const kasReqAtts = Array.isArray(snap.kasDapurExpenseRequests)
        ? snap.kasDapurExpenseRequests.filter((r) => Boolean((r as { attachmentUrl?: string | null })?.attachmentUrl)).length
        : 0;
      const attSelfies = Array.isArray(snap.attendanceRecords)
        ? snap.attendanceRecords.filter((r) => Boolean((r as { checkInPhotoDataUrl?: string | null })?.checkInPhotoDataUrl)).length
        : 0;
      const attLeaves = Array.isArray(snap.attendanceLeaves)
        ? snap.attendanceLeaves.filter((l) => Boolean((l as { attachmentUrl?: string | null })?.attachmentUrl)).length
        : 0;
      const attCorr = Array.isArray(snap.attendanceCorrections)
        ? snap.attendanceCorrections.filter((c) => Boolean((c as { evidenceUrl?: string | null })?.evidenceUrl)).length
        : 0;
      const refCount = orderPhotos + workPhotos + payrollReceipts + opexReceipts + kasAtts + kasReqAtts + attSelfies + attLeaves + attCorr;
      return Math.max(refCount, mediaList.length);
    };

    let candidate: unknown = raw;
    if (Array.isArray(candidate) && candidate.length > 0) {
      candidate = candidate[0];
    }
    for (let depth = 0; depth < 4 && candidate && typeof candidate === 'object'; depth++) {
      const obj = candidate as Record<string, unknown>;
      if (obj.snapshot && typeof obj.snapshot === 'object' && !Array.isArray(obj.snapshot)) {
        const snap = obj.snapshot as Record<string, unknown>;
        if (Array.isArray(snap.orders)) {
          const shoes = Array.isArray(snap.shoes) ? snap.shoes : [];
          const mediaList = Array.isArray(obj.mediaPayloads)
            ? obj.mediaPayloads
            : Array.isArray(snap.mediaPayloads)
              ? snap.mediaPayloads
              : [];
          const manifest =
            obj.backupManifest && typeof obj.backupManifest === 'object'
              ? (obj.backupManifest as Record<string, unknown>)
              : undefined;
          const clientPrefs =
            obj.clientPreferences && typeof obj.clientPreferences === 'object'
              ? (obj.clientPreferences as BackupClientPreferences)
              : undefined;
          return {
            normalized: {
              ...obj,
              snapshot: { ...snap, orders: snap.orders, shoes },
              pinRecords: Array.isArray(obj.pinRecords) ? obj.pinRecords : undefined,
              ...(mediaList.length > 0 ? { mediaPayloads: mediaList } : {}),
              ...(manifest ? { backupManifest: manifest } : {}),
            },
            ordersCount: snap.orders.length,
            shoesCount: shoes.length,
            photosCount: countSnapshotPhotos(snap, mediaList),
            mediaPayloadsCount: mediaList.length,
            photoResolutionMode: typeof manifest?.photoResolutionMode === 'string' ? manifest.photoResolutionMode : undefined,
            hasSettings: Boolean(snap.settings && typeof snap.settings === 'object'),
            clientPreferences: clientPrefs,
          };
        }
      }
      if (Array.isArray(obj.orders)) {
        const shoes = Array.isArray(obj.shoes) ? obj.shoes : [];
        const mediaList = Array.isArray(obj.mediaPayloads) ? obj.mediaPayloads : [];
        const manifest =
          obj.backupManifest && typeof obj.backupManifest === 'object'
            ? (obj.backupManifest as Record<string, unknown>)
            : undefined;
        return {
          normalized: {
            snapshot: { ...obj, orders: obj.orders, shoes },
            pinRecords: Array.isArray(obj.pinRecords) ? obj.pinRecords : undefined,
            ...(mediaList.length > 0 ? { mediaPayloads: mediaList } : {}),
            ...(manifest ? { backupManifest: manifest } : {}),
          },
          ordersCount: obj.orders.length,
          shoesCount: shoes.length,
          photosCount: countSnapshotPhotos(obj, mediaList),
          mediaPayloadsCount: mediaList.length,
          photoResolutionMode: typeof manifest?.photoResolutionMode === 'string' ? manifest.photoResolutionMode : undefined,
        };
      }
      if (obj.payload_json && typeof obj.payload_json === 'object') {
        candidate = obj.payload_json;
        continue;
      }
      if (obj.backup && typeof obj.backup === 'object') {
        candidate = obj.backup;
        continue;
      }
      if (obj.data && typeof obj.data === 'object') {
        candidate = obj.data;
        continue;
      }
      break;
    }
    return null;
  };

  const handlePickDriveBackup = async (entry: DriveBackupFileEntry) => {
    setLoadingDriveBackups(true);
    try {
      const parsed = await downloadBackupFromGoogleDrive(entry.id);
      const extracted = extractBackupEnvelope(parsed);
      if (!extracted) {
        showToast('File backup Google Drive tidak valid (struktur snapshot/orders tidak ditemukan).', 'error');
        return;
      }
      setDriveBackupModalOpen(false);
      setRestoreError(null);
      setPendingRestorePayload({
        fileName: entry.name,
        ordersCount: extracted.ordersCount,
        shoesCount: extracted.shoesCount,
        photosCount: extracted.photosCount,
        mediaPayloadsCount: extracted.mediaPayloadsCount,
        photoResolutionMode: extracted.photoResolutionMode,
        raw: extracted.normalized,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh backup dari Google Drive.', 'error');
    } finally {
      setLoadingDriveBackups(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawText = await file.text();
      const cleanedText = rawText.replace(/^\uFEFF/, '').trim();
      const parsed = JSON.parse(cleanedText) as unknown;
      const extracted = extractBackupEnvelope(parsed);
      if (!extracted) {
        showToast('File JSON bukan backup ReShoes yang valid (array orders tidak ditemukan).', 'error');
        return;
      }
      setRestoreError(null);
      setPendingRestorePayload({
        fileName: file.name,
        ordersCount: extracted.ordersCount,
        shoesCount: extracted.shoesCount,
        photosCount: extracted.photosCount,
        mediaPayloadsCount: extracted.mediaPayloadsCount,
        photoResolutionMode: extracted.photoResolutionMode,
        hasSettings: extracted.hasSettings,
        hasClientPreferences: Boolean(extracted.clientPreferences),
        clientPreferences: extracted.clientPreferences,
        fileSizeMb: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        raw: extracted.normalized,
      });
    } catch (err) {
      showToast(
        err instanceof SyntaxError
          ? 'File JSON rusak atau bukan format JSON yang valid.'
          : 'Gagal membaca file JSON backup.',
        'error'
      );
    }
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return state.auditLogs.filter((log) => {
      if (auditFilter === 'ORDER' && log.entityType !== 'Order' && log.entityType !== 'Shoe') return false;
      if (auditFilter === 'PRODUCTION' && log.entityType !== 'WorkAssignment' && log.entityType !== 'QcInspection') return false;
      if (
        auditFilter === 'FINANCE' &&
        !['Payroll', 'OperatingExpense', 'OwnerFinancialTarget', 'OtherFinancialEntry', 'FinancialPeriodSnapshot'].includes(
          log.entityType
        )
      ) {
        return false;
      }
      if (auditFilter === 'SYSTEM' && !['WorkshopMember', 'SystemSettings', 'ArchiveBatch', 'System'].includes(log.entityType)) {
        return false;
      }
      if (!q) return true;
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.entityType.toLowerCase().includes(q)
      );
    });
  }, [state.auditLogs, auditFilter, auditQuery]);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateSystemSettings({
      shopName: shopName.trim() || 'ReShoes Banjarbaru',
      maxActiveTasksPerTech: Math.max(1, Math.min(10, Math.round(maxTasks) || 2)),
      driveWebAppUrl: driveWebAppUrl.trim() || null,
      driveRootFolderId: driveRootFolderId.trim() || null,
      googleSheetId: googleSheetId.trim() || null,
      slaIncludeHoldTime,
      autoBackupSupabase,
      autoSyncFirestore,
      deadlineWarningHours:
        Math.max(
          Math.max(
            Math.max(1, Math.round(deadlineCriticalDays || 1)),
            Math.round(deadlineNearDays || 3)
          ),
          Math.round(deadlineWarningDays || 5)
        ) * 24,
      deadlineNearHours:
        Math.max(
          Math.max(1, Math.round(deadlineCriticalDays || 1)),
          Math.round(deadlineNearDays || 3)
        ) * 24,
      deadlineCriticalHours: Math.max(1, Math.round(deadlineCriticalDays || 1)) * 24,
      wagePolicyMethod,
      defaultPriceWagePct: Math.max(0, Math.min(100, defaultPriceWagePct)),
      backupSettings: {
        ...backupSettings,
        retentionCheckpointCount: Math.max(2, Math.min(20, Math.round(backupSettings.retentionCheckpointCount || 5))),
        autoBackupIntervalMinutes: Math.max(1, Math.min(1440, Math.round(backupSettings.autoBackupIntervalMinutes || 5))),
        updatedAt: Date.now(),
      },
    });
    setSettingsDraft({});
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim() || !inviteEmail.trim()) {
      showToast('Nama tampilan dan email wajib diisi.', 'warning');
      return;
    }
    const res = await createEmailInvite({
      email: inviteEmail.trim(),
      displayName: inviteName.trim(),
      role: inviteRole,
      slotCode: inviteSlot || (inviteRole === 'ADMIN' ? 'ADM-01' : 'TEK-05'),
      linkedTechnicianId: inviteTechId || null,
      activateImmediately: inviteActivateNow,
    });
    if (!res.ok) return;
    setInviteOpen(false);
    setInviteEmail('');
    setInviteName('');
    setInviteActivateNow(true);
  };

  const openEditMemberModal = (member: WorkshopMember) => {
    setEditMemberTarget(member);
    setEditMemberEmail(member.email);
    setEditMemberName(member.displayName);
    setEditMemberRole(member.role);
    setEditMemberSlot(member.slotCode);
    setEditMemberTechId(member.linkedTechnicianId ?? '');
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMemberTarget) return;
    const cleanedEmail = editMemberEmail.trim().toLowerCase();
    const cleanedName = editMemberName.trim();
    if (!cleanedEmail || !cleanedEmail.includes('@') || !cleanedName) {
      showToast('Nama tampilan dan alamat email valid wajib diisi.', 'warning');
      return;
    }
    setSavingMemberEdit(true);
    const res = await createWorkshopMember({
      id: editMemberTarget.id,
      email: cleanedEmail,
      displayName: cleanedName,
      role: editMemberRole,
      slotCode: editMemberSlot.trim() || editMemberTarget.slotCode,
      linkedTechnicianId: editMemberTechId || null,
      active: editMemberTarget.active,
    });
    setSavingMemberEdit(false);
    if (res.ok) {
      setEditMemberTarget(null);
    }
  };

  const auditColumns: TableColumn<AuditLog>[] = [
    {
      key: 'time',
      header: 'Waktu',
      render: (r) => <span className="font-mono-num whitespace-nowrap text-[11px] text-[var(--text-muted)]">{formatDateTime(r.createdAt)}</span>,
    },
    {
      key: 'actor',
      header: 'Aktor & Role',
      render: (r) => (
        <div>
          <div className="font-bold">{r.actorName}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{APP_ROLE_LABELS[r.actorRole]}</div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Aksi',
      render: (r) => <StatusBadge label={r.action} tone="info" />,
    },
    {
      key: 'entity',
      header: 'Entitas',
      render: (r) => <span className="font-mono-num text-[11px] font-semibold">{r.entityType}</span>,
    },
    {
      key: 'details',
      header: 'Detail Aktivitas',
      render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.details}</span>,
    },
  ];

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Akun, Tampilan & Jejak Audit"
        subtitle={`Kelola profil sesi aktif, tema ReShoes Banjarbaru, slot akun email (maks. ${WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS}), sinkronisasi, & jejak audit.`}
      />

      <CompactTabBar
        ariaLabel="Tab akun dan audit"
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'PROFILE', label: 'Profil & Tema', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
          ...(isManager
            ? [{ id: 'ACCOUNTS' as const, label: 'Akun & Setelan', count: activeAccountCount, icon: <Settings className="h-3.5 w-3.5" /> }]
            : []),
          { id: 'SYNC_BACKUP', label: 'Server & Backup', icon: <Database className="h-3.5 w-3.5" /> },
          { id: 'AUDIT', label: 'Log Audit', count: filteredAuditLogs.length, icon: <History className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* Profile + Appearance */}
      {activeTab === 'PROFILE' && (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ReShoesCard className="flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-lg font-extrabold text-[var(--text-inverted)]">
                {activeMember?.displayName.slice(0, 2).toUpperCase() ?? 'RS'}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-extrabold">{activeMember?.displayName}</h3>
                  {activeMember && <StatusBadge label={APP_ROLE_LABELS[activeMember.role]} tone="gold" />}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{activeMember?.email}</p>
                <p className="font-mono-num text-[11px] text-[var(--text-muted)]">
                  Slot: {activeMember?.slotCode} • Login Akun Gmail Terhubung
                </p>
              </div>
            </div>
            <ShieldCheck className="h-5 w-5 text-[var(--brand-gold)]" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-3">
            <span className="text-xs text-[var(--text-muted)]">Sesi aktif terverifikasi server (memori aman)</span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] px-3.5 py-2 text-xs font-bold text-[var(--error)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Ganti Akun / Logout
            </button>
          </div>
        </ReShoesCard>

        <ReShoesCard className="space-y-3">
          <h3 className="text-sm font-extrabold">Preferensi Tema ReShoes Banjarbaru</h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Pilih mode tampilan Light Workshop, Dark Bento Glass, atau ikuti preferensi sistem perangkat Anda.
          </p>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {(
              [
                { mode: 'light' as AppearanceMode, label: 'Terang', sub: 'Workshop Bright', icon: <Sun className="h-4 w-4" /> },
                { mode: 'dark' as AppearanceMode, label: 'Gelap', sub: 'Dark Bento', icon: <Moon className="h-4 w-4" /> },
                { mode: 'system' as AppearanceMode, label: 'Sistem', sub: 'Otomatis OS', icon: <Monitor className="h-4 w-4" /> },
              ]
            ).map((opt) => {
              const active = state.appearanceMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => setAppearanceMode(opt.mode)}
                  className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {opt.icon}
                  <div className="text-xs font-extrabold">{opt.label}</div>
                  <div className={`text-[10px] ${active ? 'opacity-80' : 'text-[var(--text-muted)]'}`}>{opt.sub}</div>
                </button>
              );
            })}
          </div>
        </ReShoesCard>
      </div>
      )}

      {/* Owner 6-Slot Workshop Members + Settings */}
      {activeTab === 'ACCOUNTS' && isManager && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ReShoesCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">
                  Akun &amp; Undangan Email ({activeAccountCount}/{WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS} Aktif)
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Login via email tanpa PIN. Owner dapat mengundang user via email &amp; masuk langsung ke semua akun.
                </p>
              </div>
              {(isOwner || isOwnerSession) && (
                <button
                  type="button"
                  disabled={activeAccountCount >= WORKSHOP_CLOUD_CONSTANTS.MAX_ACTIVE_ACCOUNTS}
                  onClick={() => setInviteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Undang via Email
                </button>
              )}
            </div>

            {/* Pending Email Invites */}
            {state.invites.filter((inv) => inv.active && !inv.claimedByUid).length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-[var(--brand-gold)]/30 bg-[var(--primary-tint)]/20 p-2.5 text-xs">
                <div className="text-[11px] font-extrabold text-[var(--brand-gold)]">
                  Undangan Email Menunggu Login Pertama
                </div>
                {state.invites
                  .filter((inv) => inv.active && !inv.claimedByUid)
                  .map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-primary)] px-2.5 py-1.5"
                    >
                      <div>
                        <span className="font-bold">{inv.displayName}</span>{' '}
                        <span className="text-[11px] text-[var(--text-muted)]">({inv.email})</span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <StatusBadge label={APP_ROLE_LABELS[inv.role]} tone="info" />
                          <StatusBadge label={inv.slotCode} tone="neutral" />
                          <StatusBadge label="Diundang" tone="warning" />
                        </div>
                      </div>
                      {(isOwner || isOwnerSession) && (
                        <button
                          type="button"
                          onClick={() => void revokeEmailInvite(inv.id)}
                          className="rounded-lg border border-[var(--error)]/30 bg-[var(--error-bg)] px-2 py-1 text-[11px] font-bold text-[var(--error)]"
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}

            <div className="space-y-2">
              {state.members.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold">{m.displayName}</span>
                      <StatusBadge label={m.slotCode} tone="neutral" />
                      <StatusBadge label={APP_ROLE_LABELS[m.role]} tone={m.role === 'OWNER' ? 'gold' : 'info'} />
                      {m.active ? (
                        <StatusBadge label="Email Aktif" tone="success" />
                      ) : (
                        <StatusBadge label="Nonaktif" tone="error" />
                      )}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">{m.email}</div>
                  </div>
                  {(isOwner || isOwnerSession) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {m.id !== activeMember?.id && (
                        <button
                          type="button"
                          onClick={() => void switchToMember(m.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E5B339] px-2.5 py-1 text-[11px] font-extrabold text-[#101C28] hover:opacity-90"
                        >
                          Masuk Akun Ini
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditMemberModal(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold hover:border-[var(--primary)]"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit Email
                      </button>
                      {m.id !== activeMember?.id && m.role !== 'OWNER' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void toggleMemberActive(m.id)}
                            className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold"
                          >
                            {m.active ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMember(m.id)}
                            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:text-[var(--error)]"
                            title="Hapus akun"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </ReShoesCard>

          <ReShoesCard>
            <form onSubmit={handleSaveSettings} className="space-y-3 text-xs">
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-[var(--brand-gold)]" />
                <h3 className="text-sm font-extrabold">Konfigurasi Workshop & Penyimpanan</h3>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Nama Workshop</label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, shopName: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Batas Maks. Tugas Aktif per Teknisi</label>
                <NumericInput
                  min={1}
                  max={10}
                  emptyFallback={2}
                  value={maxTasks}
                  onChange={(val) => setSettingsDraft((prev) => ({ ...prev, maxTasks: val }))}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">URL Apps Script / Google Drive Foto (Opsional)</label>
                <input
                  type="url"
                  value={driveWebAppUrl}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, driveWebAppUrl: e.target.value }))}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Folder ID Root Google Drive (Opsional)</label>
                <input
                  type="text"
                  value={driveRootFolderId}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, driveRootFolderId: e.target.value }))}
                  placeholder="1AbCdEf..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Google Spreadsheet ID Sinkronisasi Customer</label>
                <input
                  type="text"
                  value={googleSheetId}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, googleSheetId: e.target.value }))}
                  placeholder="Otomatis terisi saat buat Sheet baru atau tempel Sheet ID..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold">Perhatian (Hari)</label>
                  <NumericInput
                    min={1}
                    emptyFallback={5}
                    value={deadlineWarningDays}
                    onChange={(val) => setSettingsDraft((prev) => ({ ...prev, deadlineWarningDays: val }))}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Mendekati Deadline (Hari)</label>
                  <NumericInput
                    min={1}
                    emptyFallback={3}
                    value={deadlineNearDays}
                    onChange={(val) => setSettingsDraft((prev) => ({ ...prev, deadlineNearDays: val }))}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Deadline (Hari)</label>
                  <NumericInput
                    min={1}
                    emptyFallback={1}
                    value={deadlineCriticalDays}
                    onChange={(val) => setSettingsDraft((prev) => ({ ...prev, deadlineCriticalDays: val }))}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Kebijakan Upah Teknisi</label>
                  <select
                    value={wagePolicyMethod}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, wagePolicyMethod: e.target.value as WagePolicyMethod }))
                    }
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                  >
                    {(Object.keys(WAGE_POLICY_METHOD_LABELS) as WagePolicyMethod[]).map((wm) => (
                      <option key={wm} value={wm}>
                        {WAGE_POLICY_METHOD_LABELS[wm]}
                      </option>
                    ))}
                  </select>
                </div>
                {wagePolicyMethod === 'PERCENTAGE_OF_PRICE' && (
                  <div>
                    <label className="mb-1 block font-semibold">Persentase Default Upah Harga (%)</label>
                    <NumericInput
                      allowDecimal
                      min={0}
                      max={100}
                      emptyFallback={40}
                      value={defaultPriceWagePct}
                      onChange={(val) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          defaultPriceWagePct: Math.max(0, Math.min(100, val)),
                        }))
                      }
                      className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                    />
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={slaIncludeHoldTime}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, slaIncludeHoldTime: e.target.checked }))}
                />
                <span>Hitung waktu Hold ke durasi SLA (jika tidak dicentang, waktu Hold dikecualikan dari SLA)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={autoSyncFirestore}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, autoSyncFirestore: e.target.checked }))}
                />
                <span>Backup otomatis langsung tiap 1 menit ke Live Database Google Drive, Cloudflare Edge &amp; Server SQLite WAL (Single Source of Truth)</span>
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold">
                <input
                  type="checkbox"
                  checked={autoBackupSupabase}
                  onChange={(e) => setSettingsDraft((prev) => ({ ...prev, autoBackupSupabase: e.target.checked }))}
                />
                <span>Auto-backup data order &amp; akun ke Supabase secara berkala dan sebelum update aplikasi</span>
              </label>
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          </ReShoesCard>
        </div>
      )}

      {activeTab === 'SYNC_BACKUP' && (
        <div className="space-y-3">
          <CompactTabBar
            ariaLabel="Sub-tab sinkronisasi dan backup"
            activeTab={syncSubTab}
            onChange={setSyncSubTab}
            tabs={[
              { id: 'BACKUP', label: 'Backup & Restore' },
              { id: 'CLOUD', label: 'Cloud, Drive & APK' },
              {
                id: 'PHOTOS',
                label: 'Inventaris Foto',
                count: dbInfo?.photoInventory?.totalPhotosCount,
              },
              { id: 'SUPABASE', label: 'Supabase & Reset' },
            ]}
          />

      {syncSubTab === 'BACKUP' && (
      <ReShoesCard className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <div className="text-sm font-extrabold">Tentang Aplikasi — ReShoes Banjarbaru</div>
          <p className="text-[var(--text-secondary)]">
            Sistem Manajemen Produksi, Antrean FIFO, Quality Control, HPP Persediaan, Mitra B2B, &amp; Keuangan Eksekutif.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setCurrentScreen('system_architecture')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--brand-gold)]"
          >
            <GitBranch className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
            <span>Diagram Workflow &amp; Framework</span>
          </button>
          <div className="text-right">
            <div className="font-mono-num font-bold text-[var(--brand-gold)]">Versi 1.0.0</div>
            <div className="text-[11px] text-[var(--text-muted)]">Created by Rio Pratama</div>
          </div>
        </div>
      </ReShoesCard>
      )}

      {syncSubTab === 'CLOUD' && (() => {
        const canonicalServer = defaultApkServerUrl.replace(/\/+$/, '');
        const activeHost = (
          serverUrl || (typeof window !== 'undefined' ? window.location.origin : '')
        ).replace(/\/+$/, '');
        const isUnified = Boolean(activeHost && canonicalServer && activeHost === canonicalServer);
        const isWebPreview =
          !isStandaloneApp && /^https:\/\/ais-(dev|pre)-[^/]+\.run\.app$/i.test(activeHost);
        return (
          <ReShoesCard className="space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-extrabold">Sumber Penyimpanan Utama (Web &amp; APK)</h3>
                  <StatusBadge
                    label={isUnified ? 'Satu Sumber Aktif' : 'Alamat Server Berbeda'}
                    tone={isUnified ? 'success' : 'warning'}
                  />
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Perangkat ini ({isStandaloneApp ? 'Android APK' : 'Web Browser'}) membaca &amp; menyimpan data ke:{' '}
                  <span className="break-all font-mono-num font-bold text-[var(--text-primary)]">
                    {activeHost || canonicalServer}
                  </span>
                </p>
                {!isUnified && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    {isWebPreview
                      ? `Anda sedang membuka halaman Preview. Agar data selalu sama persis dengan APK, gunakan alamat utama: ${canonicalServer}`
                      : `Supaya Web dan APK selalu memakai 1 database yang sama, arahkan ke server utama: ${canonicalServer}`}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isUnified && isStandaloneApp && (
                  <button
                    type="button"
                    onClick={() => {
                      const resetUrl = resetServerUrlToDefault();
                      setServerUrlDraft(resetUrl);
                    }}
                    className="rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
                  >
                    Samakan ke Server Utama
                  </button>
                )}
                {!isUnified && !isStandaloneApp && serverUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      resetServerUrlToDefault();
                      setServerUrlDraft('');
                    }}
                    className="rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
                  >
                    Reset ke Same-Origin
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(canonicalServer);
                      showToast(`Alamat server utama disalin: ${canonicalServer}`, 'success');
                    } catch {
                      showToast(`Alamat server utama: ${canonicalServer}`, 'info');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin URL Utama
                </button>
              </div>
            </div>
          </ReShoesCard>
        );
      })()}

      {syncSubTab === 'CLOUD' && isStandaloneApp && (
        <ReShoesCard className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold">Koneksi Server Workshop (Android APK)</h3>
              <p className="text-[var(--text-secondary)]">
                Atur alamat server backend ReShoes (Cloud publik atau IP lokal workshop) untuk sinkronisasi antrean real-time.
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                Server bawaan Android: <span className="font-mono-num">{defaultApkServerUrl}</span>
              </p>
            </div>
            <StatusBadge
              label={
                connectionStatus === 'online'
                  ? 'Terhubung'
                  : !serverUrl
                    ? 'Belum Diatur'
                    : connectionStatus === 'offline'
                      ? 'Offline'
                      : 'Menghubungkan'
              }
              tone={connectionStatus === 'online' ? 'success' : 'warning'}
            />
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const saved = setServerUrl(serverUrlDraft);
              setServerUrlDraft(saved);
              setTestingConn(true);
              const res = await testServerConnection(saved);
              setTestingConn(false);
              setConnTestResult(
                res.ok
                  ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                  : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
              );
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={serverUrlDraft}
              onChange={(e) => setServerUrlDraft(e.target.value)}
              placeholder="http://192.168.1.10:3000 atau https://server-anda.com"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={testingConn}
              onClick={async () => {
                const resetUrl = resetServerUrlToDefault();
                setServerUrlDraft(resetUrl);
                setTestingConn(true);
                const res = await testServerConnection(resetUrl);
                setTestingConn(false);
                setConnTestResult(
                  res.ok
                    ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                    : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
                );
              }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2 font-semibold disabled:opacity-50"
            >
              Server Default
            </button>
            <button
              type="button"
              disabled={testingConn}
              onClick={async () => {
                setTestingConn(true);
                const res = await testServerConnection(serverUrlDraft);
                setTestingConn(false);
                if (res.normalizedUrl) {
                  setServerUrlDraft(res.normalizedUrl);
                }
                setConnTestResult(
                  res.ok
                    ? { ok: true, text: `Terhubung ke ${res.normalizedUrl || 'server'} (${res.latencyMs ?? 0} ms)` }
                    : { ok: false, text: res.error ?? 'Gagal terhubung ke server.' }
                );
              }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2 font-semibold disabled:opacity-50"
            >
              {testingConn ? 'Menguji...' : 'Uji Koneksi'}
            </button>
            <button
              type="submit"
              disabled={testingConn}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
            >
              Simpan Server
            </button>
          </form>
          {connTestResult && (
            <div
              className={`text-[11px] font-semibold ${
                connTestResult.ok ? 'text-[var(--success)]' : 'text-[var(--error)]'
              }`}
            >
              {connTestResult.text}
            </div>
          )}
        </ReShoesCard>
      )}

      {/* Database Persistence, Synchronization, Backup & Restore (All Roles) */}
      {(syncSubTab === 'BACKUP' || syncSubTab === 'PHOTOS') && (
      <div className="space-y-3">
        <ReShoesCard className="space-y-3 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--success-bg)] text-[var(--success)]">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-extrabold">Sinkronisasi &amp; Ketahanan Database (Semua Role)</h3>
                  <StatusBadge
                    label={dbInfo ? `Skema v${dbInfo.schemaVersion}` : 'SQLite WAL'}
                    tone="success"
                  />
                </div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">
                    Pembaruan aplikasi berjalan secara aditif (non-destruktif) sehingga order, sepatu, customer, upah teknisi, dan akun email tetap utuh.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleRefreshDbInfo()}
                disabled={loadingDbInfo}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 font-semibold"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingDbInfo ? 'animate-spin' : ''}`} />
                Periksa DB
              </button>
            </div>

            {syncSubTab === 'BACKUP' && dbInfo && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Order Tersimpan</div>
                  <div className="font-mono-num text-sm font-extrabold">{dbInfo.counts.orders}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Sepatu</div>
                  <div className="font-mono-num text-sm font-extrabold">{dbInfo.counts.shoes}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Tahapan WO</div>
                  <div className="font-mono-num text-sm font-extrabold">{dbInfo.counts.assignments}</div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Customer &amp; Upah</div>
                  <div className="font-mono-num text-sm font-extrabold">
                    {dbInfo.counts.customers} / {dbInfo.counts.earnings}
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                  <div className="text-[10px] text-[var(--text-muted)]">Backup Pengaman</div>
                  <div className="font-mono-num text-sm font-extrabold">
                    {dbInfo.backupsCount} db / {dbInfo.mediaBackupsCount ?? 0} foto
                  </div>
                </div>
              </div>
            )}

            {/* 1-Klik Backup Semua Data, Foto, Settingan & Preferensi */}
            {syncSubTab === 'BACKUP' && (
            <div className="space-y-3 rounded-2xl border border-[var(--primary)]/25 bg-[var(--primary-tint)]/35 p-3.5 dark:bg-[var(--surface-secondary)]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-extrabold text-[var(--text-primary)]">
                      Backup Semua Data (Termasuk Foto &amp; Settingan)
                    </h4>
                    <StatusBadge label="1-Klik Lengkap" tone="success" />
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Mencadangkan seluruh data transaksi, semua foto &amp; lampiran kualitas penuh, settingan workshop, printer, template WA, akun &amp; PIN, HRIS, Kas Dapur, SOP, serta tema/preferensi aplikasi dalam 1 file.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">Order &amp; Produksi</div>
                  <div className="font-mono-num text-[var(--text-muted)]">
                    {state.orders.length} order · {state.shoes.length} sepatu · {state.customers.length} pelanggan
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">Keuangan &amp; Tim</div>
                  <div className="font-mono-num text-[var(--text-muted)]">
                    {state.operatingExpenses.length} OPEX · {state.payrollPayments.length} gaji · {state.members.length} akun
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">HRIS, Kas &amp; SOP</div>
                  <div className="font-mono-num text-[var(--text-muted)]">
                    {(state.attendanceRecords || []).length} absen · {(state.sopDocuments || []).length} SOP · {state.whatsappTemplates.length} WA
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">Semua Foto &amp; Bukti</div>
                  <div className="font-mono-num text-[var(--text-muted)]">
                    {dbInfo?.photoInventory
                      ? `${dbInfo.photoInventory.totalPhotosCount} foto (${formatBytesLabel(dbInfo.photoInventory.estimatedTotalBytes)})`
                      : 'Order, kerja, struk, selfie'}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">Settingan &amp; Tarif</div>
                  <div className="text-[var(--text-muted)]">Workshop, printer, target, katalog</div>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2">
                  <div className="font-bold text-[var(--text-primary)]">Preferensi UI &amp; PIN</div>
                  <div className="text-[var(--text-muted)]">Tema, menu, server APK, hash PIN</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-rn-haptic="medium"
                  disabled={exportingFullBackup}
                  onClick={() => void handleDownloadFullCompleteBackup()}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-extrabold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] disabled:opacity-60 sm:flex-initial"
                >
                  <Download className={`h-4 w-4 shrink-0 ${exportingFullBackup ? 'animate-bounce' : ''}`} />
                  <span>{exportingFullBackup ? 'Menyiapkan Backup...' : 'Backup Semua (.json)'}</span>
                </button>
                <button
                  type="button"
                  data-rn-haptic="light"
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Pulihkan Semua (.json)</span>
                </button>
                <button
                  type="button"
                  data-rn-haptic="light"
                  onClick={() => void handleCreateCheckpoint()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                >
                  <Database className="h-4 w-4 shrink-0 text-[var(--success)]" />
                  <span>Simpan Checkpoint Server</span>
                </button>
              </div>
            </div>
            )}

            {/* Settingan Backup & Semua Foto (Tanpa Terkecuali) */}
            {syncSubTab === 'PHOTOS' && (
            <div className="space-y-3 border-t border-[var(--divider-subtle)] pt-3">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-[var(--text-primary)]">
                        Settingan Backup &amp; Semua Foto (Tanpa Terkecuali)
                      </span>
                      <StatusBadge
                        label={backupSettings.includeAllPhotos ? 'Semua Foto Aktif' : 'Data Saja (Tanpa Foto)'}
                        tone={backupSettings.includeAllPhotos ? 'success' : 'warning'}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Mengatur cakupan foto order, foto pengerjaan teknisi, struk gaji/OPEX, lampiran Kas Dapur, serta swafoto absensi &amp; bukti HRIS agar ikut dibackup utuh tanpa pemotongan.
                    </p>
                  </div>
                  {(isOwner || isManager) && (
                    <button
                      type="button"
                      onClick={handleSaveBackupSettingsOnly}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-inverted)]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Simpan Settingan Backup
                    </button>
                  )}
                </div>

                {/* Live Inventaris Foto */}
                {dbInfo?.photoInventory && (
                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[var(--text-primary)]">
                        Inventaris Foto Terinventarisasi (Real-Time)
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[var(--primary)]">
                        {dbInfo.photoInventory.totalPhotosCount} foto · Estimasi{' '}
                        {formatBytesLabel(dbInfo.photoInventory.estimatedTotalBytes)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                        <div className="text-[10px] text-[var(--text-muted)]">Order &amp; Pengerjaan</div>
                        <div className="font-mono-num text-xs font-extrabold">
                          {dbInfo.photoInventory.orderPhotosCount + dbInfo.photoInventory.workPhotosCount} foto
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {dbInfo.photoInventory.orderPhotosCount} order · {dbInfo.photoInventory.workPhotosCount} kerja
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                        <div className="text-[10px] text-[var(--text-muted)]">Struk Gaji &amp; OPEX</div>
                        <div className="font-mono-num text-xs font-extrabold">
                          {dbInfo.photoInventory.payrollReceiptsCount + dbInfo.photoInventory.opexReceiptsCount} struk
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {dbInfo.photoInventory.payrollReceiptsCount} gaji · {dbInfo.photoInventory.opexReceiptsCount} OPEX
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                        <div className="text-[10px] text-[var(--text-muted)]">Lampiran Kas Dapur</div>
                        <div className="font-mono-num text-xs font-extrabold">
                          {dbInfo.photoInventory.kasDapurAttachmentsCount + dbInfo.photoInventory.kasDapurRequestAttachmentsCount} file
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {dbInfo.photoInventory.kasDapurAttachmentsCount} nota · {dbInfo.photoInventory.kasDapurRequestAttachmentsCount} ajuan
                        </div>
                      </div>
                      <div className="rounded-lg bg-[var(--surface-secondary)] p-2">
                        <div className="text-[10px] text-[var(--text-muted)]">Swafoto &amp; Bukti HRIS</div>
                        <div className="font-mono-num text-xs font-extrabold">
                          {dbInfo.photoInventory.hrisSelfiesCount +
                            dbInfo.photoInventory.hrisLeaveAttachmentsCount +
                            dbInfo.photoInventory.hrisCorrectionEvidencesCount}{' '}
                          foto
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {dbInfo.photoInventory.hrisSelfiesCount} selfie · {dbInfo.photoInventory.hrisLeaveAttachmentsCount + dbInfo.photoInventory.hrisCorrectionEvidencesCount} izin/koreksi
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 font-semibold">
                    <input
                      type="checkbox"
                      disabled={!isOwner && !isManager}
                      checked={backupSettings.includeAllPhotos}
                      onChange={(e) => updateBackupDraft({ includeAllPhotos: e.target.checked })}
                    />
                    <span>Sertakan seluruh foto tanpa terkecuali</span>
                  </label>

                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5">
                    <label className="block text-[10px] font-bold text-[var(--text-muted)]">
                      Kualitas &amp; Varian Foto di Backup
                    </label>
                    <select
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      value={backupSettings.photoResolutionMode}
                      onChange={(e) =>
                        updateBackupDraft({ photoResolutionMode: e.target.value as BackupPhotoResolutionMode })
                      }
                      className="mt-0.5 w-full bg-transparent text-xs font-bold outline-none disabled:opacity-50"
                    >
                      <option value="ALL_VARIANTS">Semua Varian (Original + Medium + Thumb)</option>
                      <option value="ORIGINAL_ONLY">Original Saja (Kualitas Penuh)</option>
                      <option value="MEDIUM_COMPACT">Medium Ringkas (Hemat Ukuran)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5">
                      <label className="block text-[10px] font-bold text-[var(--text-muted)]">Retensi Checkpoint</label>
                      <NumericInput
                        min={2}
                        max={20}
                        emptyFallback={5}
                        disabled={!isOwner && !isManager}
                        value={backupSettings.retentionCheckpointCount}
                        onChange={(val) =>
                          updateBackupDraft({ retentionCheckpointCount: Math.max(2, Math.min(20, Math.round(val || 5))) })
                        }
                        className="w-full bg-transparent font-mono-num text-xs font-extrabold outline-none"
                      />
                    </div>
                    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5">
                      <label className="block text-[10px] font-bold text-[var(--text-muted)]">Interval (menit)</label>
                      <NumericInput
                        min={1}
                        max={1440}
                        emptyFallback={5}
                        disabled={!isOwner && !isManager}
                        value={backupSettings.autoBackupIntervalMinutes}
                        onChange={(val) =>
                          updateBackupDraft({
                            autoBackupIntervalMinutes: Math.max(1, Math.min(1440, Math.round(val || 5))),
                          })
                        }
                        className="w-full bg-transparent font-mono-num text-xs font-extrabold outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includeOrderAndWorkPhotos}
                      onChange={(e) => updateBackupDraft({ includeOrderAndWorkPhotos: e.target.checked })}
                    />
                    <span>Foto Order &amp; Kerja</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includeFinanceReceipts}
                      onChange={(e) => updateBackupDraft({ includeFinanceReceipts: e.target.checked })}
                    />
                    <span>Struk Gaji &amp; OPEX</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includeKasDapurAttachments}
                      onChange={(e) => updateBackupDraft({ includeKasDapurAttachments: e.target.checked })}
                    />
                    <span>Lampiran Kas Dapur</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includeHrisAttendancePhotos}
                      onChange={(e) => updateBackupDraft({ includeHrisAttendancePhotos: e.target.checked })}
                    />
                    <span>Swafoto &amp; Bukti HRIS</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includePhotosInCheckpoint}
                      onChange={(e) => updateBackupDraft({ includePhotosInCheckpoint: e.target.checked })}
                    />
                    <span>Salin folder foto pada Checkpoint Server</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includePhotosInDrive}
                      onChange={(e) => updateBackupDraft({ includePhotosInDrive: e.target.checked })}
                    />
                    <span>Sertakan foto saat Simpan ke Google Drive</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-2 text-[11px] font-semibold">
                    <input
                      type="checkbox"
                      disabled={(!isOwner && !isManager) || !backupSettings.includeAllPhotos}
                      checked={backupSettings.includePhotosInSupabase}
                      onChange={(e) => updateBackupDraft({ includePhotosInSupabase: e.target.checked })}
                    />
                    <span>Sertakan foto di Supabase (fallback &gt;24 MB)</span>
                  </label>
                </div>
              </div>
            </div>
            )}

          </ReShoesCard>
      </div>
      )}

      {(syncSubTab === 'CLOUD' || syncSubTab === 'BACKUP' || syncSubTab === 'SUPABASE') && (
        <ReShoesCard className="space-y-3 text-xs">
            {syncSubTab === 'CLOUD' && (
            <div className="space-y-3">
              {/* Local IndexedDB Temporary Staging -> Push to Google Drive -> Sync Pipeline */}
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-[var(--text-primary)]">
                        Penyimpanan Sementara (Local IndexedDB) → Push ke Google Drive → Sinkronkan
                      </span>
                      <StatusBadge
                        label={
                          driveStagingStatus.syncState === 'PUSHING_TO_DRIVE'
                            ? 'Memproses ke Drive...'
                            : driveStagingStatus.syncState === 'PENDING_DRIVE_PUSH'
                              ? `Menunggu Push (${driveStagingStatus.pendingChangesCount})`
                              : driveStagingStatus.syncState === 'PUSHED_TO_DRIVE'
                                ? 'Sudah di-Push ke Drive'
                                : driveStagingStatus.syncState === 'SYNCED'
                                  ? 'Tersinkron dengan Drive'
                                  : 'Belum Ada Data Staging'
                        }
                        tone={
                          driveStagingStatus.syncState === 'SYNCED'
                            ? 'success'
                            : driveStagingStatus.syncState === 'PUSHED_TO_DRIVE'
                              ? 'info'
                              : driveStagingStatus.syncState === 'EMPTY'
                                ? 'neutral'
                                : 'warning'
                        }
                      />
                      <StatusBadge
                        label={driveStagingStatus.autoPushEnabled ? 'Push Otomatis: Aktif' : 'Push Otomatis: Manual'}
                        tone={driveStagingStatus.autoPushEnabled ? 'success' : 'neutral'}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Setiap perubahan disimpan otomatis di IndexedDB browser, Server &amp; Firestore tanpa Sign Account; bila Google Drive tersambung, file{' '}
                      <span className="font-mono-num font-semibold">reshoes-ssot-live-database.json</span> di Drive ikut di-push otomatis.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAutoPushDriveEnabled(!driveStagingStatus.autoPushEnabled)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      {driveStagingStatus.autoPushEnabled ? 'Nonaktifkan Auto-Push' : 'Aktifkan Auto-Push'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void refreshDriveStagingStatus()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Segarkan Status
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      1. Local IndexedDB (Sementara)
                    </div>
                    <div className="mt-1 font-mono-num text-xs font-extrabold text-[var(--text-primary)]">
                      {driveStagingStatus.ordersCount} order · {driveStagingStatus.shoesCount} sepatu
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {driveStagingStatus.stagedAt
                        ? `Revisi #${driveStagingStatus.stagedRevision} · ${formatDateTime(driveStagingStatus.stagedAt)}`
                        : 'Menunggu perubahan lokal pertama'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      2. Backup Cloud &amp; Drive (Opsional)
                    </div>
                    <div className="mt-1 truncate text-xs font-extrabold text-[var(--text-primary)]">
                      {driveStagingStatus.driveConnected
                        ? `Drive Terhubung: ${driveStagingStatus.driveEmail || 'Google Drive'}`
                        : 'Backup Web Aktif (Tanpa Sign Account)'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {driveStagingStatus.lastPushedToDriveAt
                        ? `Terakhir push ${formatDateTime(driveStagingStatus.lastPushedToDriveAt)}`
                        : 'IndexedDB, Server & Firestore aktif'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      3. Sinkronkan (2-Arah)
                    </div>
                    <div className="mt-1 text-xs font-extrabold text-[var(--text-primary)]">
                      {driveStagingStatus.lastSyncedAt
                        ? `Tersinkron ${formatDateTime(driveStagingStatus.lastSyncedAt)}`
                        : 'Belum disinkronkan'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {driveStagingStatus.driveWebViewLink ? (
                        <a
                          href={driveStagingStatus.driveWebViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--primary)] underline underline-offset-2"
                        >
                          Lihat file di Google Drive
                        </a>
                      ) : (
                        'Menyamakan IndexedDB, Drive & server'
                      )}
                    </div>
                  </div>
                </div>

                {driveStagingStatus.lastError && (
                  <div className="rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--error)]">
                    {driveStagingStatus.lastError}
                  </div>
                )}

                {!isNativeApkWebView() && !driveStagingStatus.driveConnected && driveAutoPromptState !== 'idle' && (
                  <div className="rounded-lg border border-[var(--info)]/40 bg-[var(--info-bg)] px-3 py-2 text-[11px] font-semibold text-[var(--info)]">
                    {driveAutoPromptState === 'connecting'
                      ? 'Menghubungkan Google Drive secara otomatis di Chrome...'
                      : 'Browser menahan popup otomatis. Ketuk tombol Hubungkan Google Drive (Opsional) satu kali di bawah untuk menyelesaikan otorisasi Google.'}
                  </div>
                )}

                {isNativeApkWebView() && !driveStagingStatus.driveConnected && (
                  <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--success-bg)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                    <strong className="text-[var(--success)]">Sinkronisasi APK sudah otomatis tanpa klik:</strong> setiap file foto otomatis diunggah ke <strong>Cloud Storage for Firebase</strong>, lalu URL unduhan &amp; metadatanya disimpan di <strong>Cloud Firestore</strong> bersama data order dan sepatu. Otorisasi Google Drive hanya dibutuhkan <em>opsional</em> untuk backup arsip manual.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {!driveStagingStatus.driveConnected && (
                    isNativeApkWebView() ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const targetUrl = buildGoogleDriveConnectUrl(defaultApkServerUrl || serverUrl);
                          const opened = openGoogleDriveConnectInBrowser(defaultApkServerUrl || serverUrl);
                          if (opened) {
                            showToast(
                              'Membuka Chrome untuk menghubungkan Google Drive dengan aman...',
                              'info'
                            );
                          } else {
                            try {
                              await navigator.clipboard.writeText(targetUrl);
                              showToast(
                                `Link disalin. Tempel di Chrome untuk menghubungkan Google Drive: ${targetUrl}`,
                                'warning'
                              );
                            } catch {
                              showToast(
                                `Buka di Chrome (update APK terbaru untuk buka otomatis): ${targetUrl}`,
                                'warning'
                              );
                            }
                          }
                        }}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)]"
                      >
                        <Cloud className="h-3.5 w-3.5" />
                        Buka di Chrome untuk Hubungkan Drive
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={driveStagingAction !== null}
                        onClick={async () => {
                          setDriveStagingAction('connect');
                          try {
                            sessionStorage.removeItem('reshoes_connect_drive_prompt');
                          } catch {
                            // Ignore storage errors
                          }
                          await connectGoogleDriveForSync();
                          setDriveStagingAction(null);
                        }}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-2 font-bold text-[var(--text-primary)] disabled:opacity-60"
                      >
                        <Cloud className="h-3.5 w-3.5 text-[var(--info)]" />
                        {driveStagingAction === 'connect' ? 'Menghubungkan Drive...' : 'Hubungkan Google Drive (Opsional)'}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    disabled={driveStagingAction !== null}
                    onClick={() => setDriveConfirmMode('push_only')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--info)]/40 bg-[var(--info-bg)] px-3 py-2 font-bold text-[var(--info)] disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Push Staging ke Drive
                  </button>
                  <button
                    type="button"
                    disabled={driveStagingAction !== null}
                    onClick={() => setDriveConfirmMode('push_and_sync')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
                  >
                    <Cloud className="h-3.5 w-3.5" />
                    Push ke Drive &amp; Sinkronkan
                  </button>
                  <button
                    type="button"
                    disabled={driveStagingAction !== null}
                    onClick={() => setDriveConfirmMode('two_way_sync')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-2 font-bold disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${driveStagingAction === 'sync' ? 'animate-spin' : ''}`} />
                    Sinkronkan Drive &amp; Lokal
                  </button>
                </div>
              </div>

              {/* Single Source of Truth (SSOT) — Live Database Google Drive (1-Min Auto-Backup) & Cloudflare Edge */}
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[var(--text-primary)]">
                          Single Source of Truth — Live Database Google Drive &amp; Cloudflare Edge (Auto-Backup Tiap 1 Menit)
                        </span>
                        <StatusBadge
                          label={
                            firestoreSyncStatus.status === 'synced'
                              ? 'SSOT Tersinkron (Auto 1 Menit)'
                              : firestoreSyncStatus.status === 'syncing'
                                ? 'Menyinkronkan SSOT...'
                                : firestoreSyncStatus.status === 'offline'
                                  ? 'Offline'
                                  : firestoreSyncStatus.status === 'error'
                                    ? 'Gangguan'
                                    : 'Siap'
                          }
                          tone={
                            firestoreSyncStatus.status === 'synced'
                              ? 'success'
                              : firestoreSyncStatus.status === 'error'
                                ? 'error'
                                : 'warning'
                          }
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Revisi SSOT <span className="font-mono-num font-bold">v{firestoreSyncStatus.cloudRevision}</span> ·{' '}
                        <span className="font-mono-num font-bold">{firestoreSyncStatus.cloudOrdersCount}</span> order /{' '}
                        <span className="font-mono-num font-bold">{firestoreSyncStatus.cloudShoesCount}</span> sepatu tersimpan di{' '}
                        <span className="font-mono-num font-semibold">reshoes-ssot-live-database.json</span> (Google Drive + Server WAL)
                        {firestoreSyncStatus.lastSyncedAt
                          ? ` · Terakhir ${formatDateTime(firestoreSyncStatus.lastSyncedAt)}`
                          : ''}
                        .
                      </p>
                      {firestoreSyncStatus.error && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[var(--error)]">
                          <span>{firestoreSyncStatus.error}</span>
                        </div>
                      )}
                      {firestoreSyncStatus.quotaUrl && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                          <span>
                            Kuota gratis harian Firestore tercapai (reset besok tengah malam waktu Pasifik). Penyimpanan lokal, SQLite, &amp; Google Drive tetap aktif penuh.
                          </span>
                          <a
                            href={firestoreSyncStatus.quotaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold underline decoration-amber-500/70 underline-offset-2 hover:opacity-80"
                          >
                            Tingkatkan kuota Firestore
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={firestoreActionPending !== null}
                        onClick={async () => {
                          setFirestoreActionPending('sync');
                          const res = await syncNowToFirestore(true);
                          setFirestoreActionPending(null);
                          if (res.ok) {
                            showToast(
                              'Seluruh data workshop berhasil disinkronkan ke Firestore, IndexedDB & Server SSOT tanpa Sign Account.',
                              'success'
                            );
                          } else if (res.error) {
                            showToast(res.error, 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-60"
                      >
                        <Cloud className="h-3.5 w-3.5" />
                        {firestoreActionPending === 'sync'
                          ? 'Menyinkronkan...'
                          : 'Sinkronkan Live Database Drive & SSOT'}
                      </button>
                      <button
                        type="button"
                        disabled={firestoreActionPending !== null}
                        onClick={() => setFirestoreRestoreModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-2 font-bold disabled:opacity-60"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Pulihkan dari Live Database Drive / SSOT
                      </button>
                    </div>
                  </div>
                </div>
            </div>
            )}

            {syncSubTab === 'SUPABASE' && (
                <div className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[var(--text-primary)]">Backup Cloud Supabase (Pra-Update)</span>
                        <StatusBadge
                          label={
                            !supabaseStatus?.configured
                              ? 'Belum Disetel'
                              : supabaseStatus.needsTableSetup
                                ? 'Perlu Tabel SQL'
                                : supabaseStatus.reachable
                                  ? 'Terhubung'
                                  : 'Cek Koneksi'
                          }
                          tone={
                            supabaseStatus?.configured && supabaseStatus.reachable && !supabaseStatus.needsTableSetup
                              ? 'success'
                              : 'warning'
                          }
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {supabaseStatus?.configured ? (
                          supabaseStatus.reachable ? (
                            <>
                              Host <span className="font-mono-num font-semibold">{supabaseStatus.maskedUrl}</span> ·{' '}
                              <span className="font-mono-num font-bold">{supabaseStatus.backups.length}</span> snapshot tersimpan
                              {supabaseStatus.backups[0]
                                ? ` · Terakhir ${formatDateTime(Date.parse(supabaseStatus.backups[0].createdAt) || 0)} (${supabaseStatus.backups[0].ordersCount} order)`
                                : ''}
                              .
                            </>
                          ) : (
                            supabaseStatus.error || 'Menghubungkan ke Supabase...'
                          )
                        ) : (
                          'Demi keamanan, URL & Service Role Key Supabase disimpan di Secrets server (atau file .env lokal), bukan di layar aplikasi.'
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={loadingSupabase}
                        onClick={() => void handleRefreshSupabaseStatus()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 font-bold disabled:opacity-60"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${loadingSupabase ? 'animate-spin' : ''}`} />
                        {loadingSupabase ? 'Mengecek...' : 'Cek Koneksi'}
                      </button>
                      {supabaseStatus?.configured && !supabaseStatus.needsTableSetup && (
                        <>
                          <button
                            type="button"
                            disabled={pushingSupabase}
                            onClick={() => void handlePushSupabaseBackup()}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--success)] px-3 py-2 font-bold text-white disabled:opacity-60"
                          >
                            <Cloud className="h-3.5 w-3.5" />
                            {pushingSupabase ? 'Mencadangkan...' : 'Backup ke Supabase'}
                          </button>
                          <button
                            type="button"
                            disabled={loadingSupabase}
                            onClick={() => void handleOpenSupabaseRestoreModal()}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-2 font-bold"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            Pulihkan Supabase
                          </button>
                        </>
                      )}
                      {(!supabaseStatus?.configured || supabaseStatus?.needsTableSetup) && (
                        <button
                          type="button"
                          onClick={() => setSupabaseSqlModalOpen(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3 py-2 font-bold"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Panduan &amp; SQL Supabase
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Safe server-side environment checklist (no raw secrets shown or typed in browser) */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {[
                      {
                        keyName: 'SUPABASE_URL',
                        ok: Boolean(supabaseStatus?.hasUrl && supabaseStatus?.urlValid),
                        statusLabel: !supabaseStatus?.hasUrl
                          ? 'Belum terbaca'
                          : supabaseStatus?.urlValid
                            ? 'Terbaca (HTTPS)'
                            : 'URL tidak valid',
                        hint: 'Isi Project URL (https://...supabase.co)',
                      },
                      {
                        keyName: 'SUPABASE_SERVICE_ROLE_KEY',
                        ok: Boolean(supabaseStatus?.hasServiceKey),
                        statusLabel: supabaseStatus?.hasServiceKey ? 'Terbaca' : 'Belum terbaca',
                        hint: 'Isi service_role key di Secrets server',
                      },
                      {
                        keyName: 'SUPABASE_BACKUP_TABLE',
                        ok: true,
                        statusLabel: supabaseStatus?.tableName || 'reshoes_cloud_backups',
                        hint: 'Opsional (otomatis default)',
                      },
                    ].map((item) => (
                      <div
                        key={item.keyName}
                        className="flex flex-col justify-between gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 text-[11px]"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <code className="break-all font-mono text-[10px] font-bold text-[var(--text-primary)]">
                            {item.keyName}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyEnvKey(item.keyName)}
                            title={`Salin ${item.keyName}`}
                            className="shrink-0 rounded-md border border-[var(--border-default)] p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[10px] text-[var(--text-muted)]">{item.hint}</span>
                          <StatusBadge
                            label={item.statusLabel}
                            tone={item.ok ? 'success' : 'warning'}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
            )}

            {syncSubTab === 'BACKUP' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Opsi cadangan lokal &amp; Google Drive: checkpoint server, unduh `.json`, atau simpan ke Drive.
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCreateCheckpoint()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-bold"
                    >
                      <Database className="h-3.5 w-3.5 text-[var(--success)]" />
                      Checkpoint (.db)
                    </button>
                    <button
                      type="button"
                      disabled={driveBackingUp}
                      onClick={() => void handleUploadBackupToDrive()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--info)]/40 bg-[var(--info-bg)] px-3 py-2 font-bold text-[var(--info)] disabled:opacity-60"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      {driveBackingUp ? 'Mengunggah...' : 'Simpan ke Drive'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenDriveRestoreModal()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold"
                    >
                      <Cloud className="h-3.5 w-3.5" />
                      Pulihkan Drive
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadBackup()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 font-bold text-[var(--text-inverted)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Unduh Backup (.json)
                    </button>
                    <button
                      type="button"
                      onClick={() => restoreInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-secondary)] px-3.5 py-2 font-bold"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Pulihkan File (.json)
                    </button>
                  </div>
                </div>
            )}
        </ReShoesCard>
      )}

      {/* Always-mounted hidden restore file input so both 1-klik Backup and Opsi Lokal work cleanly */}
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        onChange={(e) => void handleSelectRestoreFile(e)}
        className="hidden"
      />

          {syncSubTab === 'SUPABASE' && isOwner && (
            <ReShoesCard className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--error-bg)] text-[var(--error)]">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold">Reset Transaksi Operasional (Khusus Owner)</h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Bersihkan seluruh transaksi order, antrean, dan keuangan untuk memulai periode baru dari nol tanpa menghapus akun staf, PIN, atau katalog layanan.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-2 text-xs font-bold text-[var(--error)]"
                >
                  <Trash2 className="h-4 w-4" />
                  Reset Semua Transaksi
                </button>
              </div>
            </ReShoesCard>
          )}
        </div>
      )}

      {/* Audit Log Feed (Compact + Paginated) */}
      {activeTab === 'AUDIT' && (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--text-muted)]" />
            <h3 className="text-sm font-extrabold">Jejak Audit Sistem ({filteredAuditLogs.length})</h3>
          </div>
          <input
            type="text"
            value={auditQuery}
            onChange={(e) => {
              setAuditQuery(e.target.value);
              setAuditPage(1);
            }}
            placeholder="Cari aktor, aksi, detail..."
            className="w-64 max-w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs"
          />
        </div>

        <FilterChipRow
          options={[
            { value: 'ALL', label: 'Semua', count: state.auditLogs.length },
            { value: 'ORDER', label: 'Order & POS' },
            { value: 'PRODUCTION', label: 'Produksi & QC' },
            { value: 'FINANCE', label: 'Keuangan & Owner' },
            { value: 'SYSTEM', label: 'Akun & Arsip' },
          ]}
          selected={auditFilter}
          onSelect={(val) => {
            setAuditFilter(val);
            setAuditPage(1);
          }}
        />

        {(() => {
          const totalPages = Math.max(1, Math.ceil(filteredAuditLogs.length / auditPageSize));
          const safePage = Math.min(Math.max(1, auditPage), totalPages);
          const start = (safePage - 1) * auditPageSize;
          const pageRows = filteredAuditLogs.slice(start, start + auditPageSize);
          return (
            <div className="space-y-2.5">
              <ResponsiveDataView
                data={pageRows}
                columns={auditColumns}
                paginate={false}
                emptyState={
                  <ReShoesCard>
                    <p className="text-center text-xs text-[var(--text-muted)]">Belum ada aktivitas audit yang tercatat.</p>
                  </ReShoesCard>
                }
                renderMobileCard={(r) => (
                  <ReShoesCard className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge label={r.action} tone="info" />
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{formatDateTime(r.createdAt)}</span>
                    </div>
                    <div className="font-bold">
                      {r.actorName} ({APP_ROLE_LABELS[r.actorRole]})
                    </div>
                    <p className="text-[var(--text-secondary)]">{r.details}</p>
                  </ReShoesCard>
                )}
              />
              <PaginationBar
                currentPage={safePage}
                totalItems={filteredAuditLogs.length}
                pageSize={auditPageSize}
                onPageChange={setAuditPage}
                onPageSizeChange={setAuditPageSize}
                pageSizeOptions={[6, 8, 15, 30]}
                itemLabel="log audit"
              />
            </div>
          );
        })()}
      </div>
      )}

      {/* Invite Member via Email Modal */}
      <ModalDialog
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Undang Pengguna Baru via Email"
        subtitle="Pengguna dapat langsung login menggunakan email ini tanpa perlu PIN."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateMember(e)} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Nama Tampilan</label>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Misal: Teknisi Hendra"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Email Undangan</label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="hendra@gmail.com"
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Peran (Role)</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as AppRole)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                <option value="TECHNICIAN">Teknisi</option>
                <option value="ADMIN">Admin / Kasir</option>
                <option value="QC_INSPECTOR">QC Inspector</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Kode Slot</label>
              <input
                type="text"
                value={inviteSlot}
                onChange={(e) => setInviteSlot(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Tautkan Profil Teknisi (Opsional)</label>
            <select
              value={inviteTechId}
              onChange={(e) => setInviteTechId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
            >
              <option value="">Tidak ditautkan</option>
              {state.technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-semibold">
            <input
              type="checkbox"
              checked={inviteActivateNow}
              onChange={(e) => setInviteActivateNow(e.target.checked)}
            />
            <span>Langsung aktifkan ke daftar akun (jika tidak dicentang, aktif otomatis saat user pertama kali login dengan email)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setInviteOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Kirim Undangan Email
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Registered Email / Member Modal */}
      <ModalDialog
        open={Boolean(editMemberTarget)}
        onClose={() => setEditMemberTarget(null)}
        title={`Edit Akun Email — ${editMemberTarget?.displayName ?? ''}`}
        subtitle="Ubah email login terdaftar, nama tampilan, atau peran user."
        maxWidthClass="max-w-md"
      >
        {editMemberTarget && (
          <form onSubmit={(e) => void handleSaveEditMember(e)} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Nama Tampilan</label>
              <input
                type="text"
                required
                value={editMemberName}
                onChange={(e) => setEditMemberName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Email Login Terdaftar</label>
              <input
                type="email"
                required
                value={editMemberEmail}
                onChange={(e) => setEditMemberEmail(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Peran (Role)</label>
                <select
                  value={editMemberRole}
                  disabled={editMemberTarget.role === 'OWNER'}
                  onChange={(e) => setEditMemberRole(e.target.value as AppRole)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 disabled:opacity-60"
                >
                  {editMemberTarget.role === 'OWNER' && <option value="OWNER">Owner</option>}
                  <option value="TECHNICIAN">Teknisi</option>
                  <option value="ADMIN">Admin / Kasir</option>
                  <option value="QC_INSPECTOR">QC Inspector</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Kode Slot</label>
                <input
                  type="text"
                  value={editMemberSlot}
                  onChange={(e) => setEditMemberSlot(e.target.value)}
                  className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Tautkan Profil Teknisi (Opsional)</label>
              <select
                value={editMemberTechId}
                onChange={(e) => setEditMemberTechId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              >
                <option value="">Tidak ditautkan</option>
                {state.technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditMemberTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingMemberEdit}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                {savingMemberEdit ? 'Menyimpan...' : 'Simpan Email & Akun'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Restore Backup Confirmation Modal */}
      <ModalDialog
        open={Boolean(pendingRestorePayload)}
        onClose={() => {
          if (!restoringDb) {
            setPendingRestorePayload(null);
            setRestoreError(null);
          }
        }}
        title="Konfirmasi Pulihkan Backup Database"
        maxWidthClass="max-w-sm"
      >
        {pendingRestorePayload && (
          <div className="space-y-3 text-xs">
            <p className="text-[var(--text-secondary)]">
              File <span className="font-bold text-[var(--text-primary)]">{pendingRestorePayload.fileName}</span>
              {pendingRestorePayload.fileSizeMb ? ` (${pendingRestorePayload.fileSizeMb})` : ''} berisi{' '}
              <span className="font-mono-num font-bold">{pendingRestorePayload.ordersCount} order</span>,{' '}
              <span className="font-mono-num font-bold">{pendingRestorePayload.shoesCount} sepatu</span>
              {typeof pendingRestorePayload.photosCount === 'number' && (
                <>
                  , dan{' '}
                  <span className="font-mono-num font-bold">
                    {pendingRestorePayload.photosCount} foto
                  </span>
                  {pendingRestorePayload.mediaPayloadsCount
                    ? ` (${pendingRestorePayload.mediaPayloadsCount} file biner${
                        pendingRestorePayload.photoResolutionMode
                          ? ` · ${pendingRestorePayload.photoResolutionMode}`
                          : ''
                      })`
                    : ''}
                </>
              )}
              {(pendingRestorePayload.hasSettings || pendingRestorePayload.hasClientPreferences) && (
                <>
                  {' · '}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {pendingRestorePayload.hasSettings && pendingRestorePayload.hasClientPreferences
                      ? 'Termasuk settingan & preferensi UI'
                      : pendingRestorePayload.hasSettings
                        ? 'Termasuk settingan sistem'
                        : 'Termasuk preferensi UI'}
                  </span>
                </>
              )}
              . Server akan membuat backup pengaman otomatis sebelum memulihkan data ini.
            </p>
            {restoreError && (
              <div className="rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-2 text-[11px] font-semibold text-[var(--error)]">
                {restoreError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={restoringDb}
                onClick={() => {
                  setPendingRestorePayload(null);
                  setRestoreError(null);
                }}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={restoringDb}
                onClick={async () => {
                  setRestoreError(null);
                  setRestoringDb(true);
                  const prefsToApply = pendingRestorePayload.clientPreferences;
                  const res = await restoreDatabaseBackup(pendingRestorePayload.raw);
                  setRestoringDb(false);
                  if (res.ok) {
                    if (prefsToApply) {
                      applyClientPreferences(prefsToApply);
                    }
                    setPendingRestorePayload(null);
                    setRestoreError(null);
                    void handleRefreshDbInfo();
                  } else {
                    setRestoreError(res.error || 'Gagal memulihkan backup database.');
                  }
                }}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                {restoringDb ? 'Memulihkan...' : 'Pulihkan Sekarang'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Google Drive Backup Picker Modal */}
      <ModalDialog
        open={driveBackupModalOpen}
        onClose={() => setDriveBackupModalOpen(false)}
        title="Pulihkan Backup dari Google Drive"
        subtitle="Pilih file backup ReShoes yang tersimpan di akun Google Drive Anda."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs">
          {loadingDriveBackups ? (
            <div className="py-6 text-center text-[var(--text-muted)]">Memuat daftar backup Google Drive...</div>
          ) : driveBackups.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] py-6 text-center text-[var(--text-muted)]">
              Belum ada file backup ReShoes di Google Drive. Gunakan tombol "Simpan ke Drive" untuk mencadangkan data terlebih dahulu.
            </div>
          ) : (
            <div className="max-h-64 divide-y divide-[var(--divider-subtle)] overflow-y-auto rounded-xl border border-[var(--border-default)]">
              {driveBackups.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handlePickDriveBackup(item)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-[var(--surface-secondary)]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-bold text-[var(--text-primary)]">{item.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {formatDateTime(Date.parse(item.modifiedTime) || 0)}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-inverted)]">
                    Pilih
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setDriveBackupModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Supabase Cloud Backup Picker Modal */}
      <ModalDialog
        open={supabaseModalOpen}
        onClose={() => {
          setSupabaseModalOpen(false);
          setPendingSupabaseRestore(null);
        }}
        title="Pulihkan Backup dari Supabase"
        subtitle="Pilih snapshot backup ReShoes yang tersimpan di database Supabase Anda."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3 text-xs">
          {pendingSupabaseRestore ? (
            <div className="space-y-3">
              <p className="text-[var(--text-secondary)]">
                Pulihkan backup <span className="font-bold text-[var(--text-primary)]">{pendingSupabaseRestore.backupLabel}</span>{' '}
                ({formatDateTime(Date.parse(pendingSupabaseRestore.createdAt) || 0)}) berisi{' '}
                <span className="font-mono-num font-bold">{pendingSupabaseRestore.ordersCount} order</span> dan{' '}
                <span className="font-mono-num font-bold">{pendingSupabaseRestore.shoesCount} sepatu</span>? Server akan membuat checkpoint lokal otomatis sebelum pemulihan.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingSupabaseRestore(null)}
                  className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  disabled={restoringSupabase}
                  onClick={async () => {
                    setRestoringSupabase(true);
                    const res = await restoreFromSupabaseBackup(pendingSupabaseRestore.id);
                    setRestoringSupabase(false);
                    if (res.ok) {
                      setPendingSupabaseRestore(null);
                      setSupabaseModalOpen(false);
                      void handleRefreshDbInfo();
                    }
                  }}
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
                >
                  {restoringSupabase ? 'Memulihkan...' : 'Pulihkan Sekarang'}
                </button>
              </div>
            </div>
          ) : loadingSupabase ? (
            <div className="py-6 text-center text-[var(--text-muted)]">Memuat daftar backup dari Supabase...</div>
          ) : !supabaseStatus?.backups.length ? (
            <div className="rounded-xl border border-dashed border-[var(--border-default)] py-6 text-center text-[var(--text-muted)]">
              Belum ada backup tersimpan di Supabase. Klik "Backup ke Supabase" untuk membuat snapshot pertama.
            </div>
          ) : (
            <div className="max-h-64 divide-y divide-[var(--divider-subtle)] overflow-y-auto rounded-xl border border-[var(--border-default)]">
              {supabaseStatus.backups.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPendingSupabaseRestore(item)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-[var(--surface-secondary)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                      <span className="uppercase">{item.backupLabel}</span>
                      <span className="font-mono-num text-[11px] font-semibold text-[var(--brand-gold)]">
                        · {item.ordersCount} order / {item.shoesCount} sepatu
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {formatDateTime(Date.parse(item.createdAt) || 0)} · {item.createdBy}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[var(--primary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-inverted)]">
                    Pilih
                  </span>
                </button>
              ))}
            </div>
          )}
          {!pendingSupabaseRestore && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSupabaseModalOpen(false)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
              >
                Tutup
              </button>
            </div>
          )}
        </div>
      </ModalDialog>

      {/* Supabase Setup Guide & SQL Modal */}
      <ModalDialog
        open={supabaseSqlModalOpen}
        onClose={() => setSupabaseSqlModalOpen(false)}
        title="Setup Backup Supabase"
        subtitle="Simpan kredensial di panel Secrets server dan jalankan SQL tabel backup satu kali di Supabase."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs">
          <ol className="list-decimal space-y-1 pl-4 text-[var(--text-secondary)]">
            <li>
              Buka SQL Editor di proyek Supabase Anda, lalu jalankan SQL di bawah untuk membuat tabel{' '}
              <code>reshoes_cloud_backups</code>.
            </li>
            <li>
              Tambahkan <code>SUPABASE_URL</code> dan <code>SUPABASE_SERVICE_ROLE_KEY</code> pada Environment / Secrets server.
            </li>
            <li>
              Setelah aktif, aplikasi otomatis mencadangkan order sebelum update dan memulihkannya saat server fresh boot.
            </li>
          </ol>
          {supabaseStatus?.setupSql && (
            <pre className="max-h-56 overflow-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 font-mono text-[11px] leading-relaxed">
              {supabaseStatus.setupSql}
            </pre>
          )}
          <div className="flex justify-end gap-2 pt-1">
            {supabaseStatus?.setupSql && (
              <button
                type="button"
                onClick={() => void handleCopySupabaseSql()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 font-bold text-[var(--text-inverted)]"
              >
                <Copy className="h-3.5 w-3.5" />
                Salin SQL
              </button>
            )}
            <button
              type="button"
              onClick={() => setSupabaseSqlModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Tutup
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Live Database Google Drive / SSOT Restore Confirmation Modal */}
      <ModalDialog
        open={firestoreRestoreModalOpen}
        onClose={() => !firestoreActionPending && setFirestoreRestoreModalOpen(false)}
        title="Pulihkan dari Live Database Google Drive / SSOT?"
        subtitle="Seluruh data order, sepatu, customer, stok, keuangan, dan akun workshop akan diambil dari file reshoes-ssot-live-database.json di Google Drive (atau endpoint Cloudflare/Server SSOT) dan menimpa database server lokal."
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
            <div>
              Revisi SSOT: <span className="font-mono-num font-bold">v{firestoreSyncStatus.cloudRevision}</span>
            </div>
            <div className="mt-1">
              Data Live SSOT: <span className="font-mono-num font-bold">{firestoreSyncStatus.cloudOrdersCount} order</span> ·{' '}
              <span className="font-mono-num font-bold">{firestoreSyncStatus.cloudShoesCount} sepatu</span>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={firestoreActionPending === 'restore'}
              onClick={() => setFirestoreRestoreModalOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={firestoreActionPending === 'restore'}
              onClick={async () => {
                setFirestoreActionPending('restore');
                const res = await restoreFromFirestoreCloud();
                setFirestoreActionPending(null);
                if (res.ok) {
                  setFirestoreRestoreModalOpen(false);
                  void handleRefreshDbInfo();
                }
              }}
              className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
            >
              {firestoreActionPending === 'restore' ? 'Memulihkan...' : 'Pulihkan Sekarang'}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Local IndexedDB Staging -> Google Drive Confirmation Modal */}
      <ModalDialog
        open={Boolean(driveConfirmMode)}
        onClose={() => {
          if (!driveStagingAction) {
            setDriveConfirmMode(null);
          }
        }}
        title={
          driveConfirmMode === 'push_only'
            ? 'Push Penyimpanan Sementara IndexedDB ke Google Drive?'
            : driveConfirmMode === 'push_and_sync'
              ? 'Push ke Google Drive lalu Sinkronkan?'
              : 'Sinkronkan Local IndexedDB & Google Drive?'
        }
        subtitle={
          driveConfirmMode === 'two_way_sync'
            ? 'Sistem akan membandingkan revisi terbaru antara penyimpanan sementara IndexedDB lokal dan file reshoes-ssot-live-database.json di Google Drive, lalu menyamakan keduanya.'
            : 'Data dari penyimpanan sementara IndexedDB lokal akan diunggah untuk memperbarui file reshoes-ssot-live-database.json di Google Drive Anda.'
        }
        maxWidthClass="max-w-sm"
      >
        {driveConfirmMode && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 space-y-1">
              <div>
                Data Staging IndexedDB:{' '}
                <span className="font-mono-num font-bold">
                  {driveStagingStatus.ordersCount} order · {driveStagingStatus.shoesCount} sepatu
                </span>
              </div>
              <div>
                Revisi Staging:{' '}
                <span className="font-mono-num font-bold">#{driveStagingStatus.stagedRevision}</span>
                {driveStagingStatus.pendingChangesCount > 0
                  ? ` (${driveStagingStatus.pendingChangesCount} perubahan belum di-push)`
                  : ''}
              </div>
              <div>
                File Target Drive:{' '}
                <span className="font-mono-num font-semibold">reshoes-ssot-live-database.json</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={driveStagingAction !== null}
                onClick={() => setDriveConfirmMode(null)}
                className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={driveStagingAction !== null}
                onClick={async () => {
                  const mode = driveConfirmMode;
                  setDriveStagingAction(mode === 'two_way_sync' ? 'sync' : 'push');
                  const res =
                    mode === 'push_only'
                      ? await pushIndexedDbStagingToDrive({ syncAfterPush: false, interactive: false })
                      : mode === 'push_and_sync'
                        ? await pushIndexedDbStagingToDrive({ syncAfterPush: true, interactive: false })
                        : await syncIndexedDbWithDrive({ interactive: false });
                  setDriveStagingAction(null);
                  if (res.ok) {
                    setDriveConfirmMode(null);
                    void handleRefreshDbInfo();
                  }
                }}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                {driveStagingAction
                  ? 'Memproses...'
                  : driveConfirmMode === 'push_only'
                    ? 'Ya, Push ke Drive'
                    : driveConfirmMode === 'push_and_sync'
                      ? 'Ya, Push & Sinkronkan'
                      : 'Ya, Sinkronkan Sekarang'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Clear Confirmation Modal */}
      <ModalDialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="Reset Semua Data Transaksi"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">
            Semua order, sepatu, tahap kerja, QC, upah, payroll, OPEX, log WhatsApp, dan snapshot periode akan dikosongkan. Master layanan, katalog, stok, dan akun tim tetap dipertahankan (backup pengaman dibuat otomatis sebelum reset).
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClearConfirmOpen(false)}
              className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                void clearAllOperationalData();
                setClearConfirmOpen(false);
              }}
              className="rounded-xl bg-[var(--error)] px-4 py-2 font-bold text-white"
            >
              Ya, Kosongkan Transaksi
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
