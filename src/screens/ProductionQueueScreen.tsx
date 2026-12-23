import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  LockOpen,
  Package,
  PauseCircle,
  Play,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Timer,
  Trash2,
  Undo2,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  LightboxGalleryItem,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  ShoeQrCodeModal,
  StatusBadge,
  TransitionFlagDot,
} from '../components/SharedComponents';
import { SmartMediaImage } from '../components/SmartMediaImage';
import { useReShoes } from '../store/ReShoesContext';
import {
  ASSIGNMENT_STATUS_LABELS,
  AssignmentStatus,
  ORDER_PHOTO_DOC_TYPE_LABELS,
  Order,
  OrderPhoto,
  OrderPhotoDocType,
  PAIR_INVENTORY_USAGE_LABELS,
  PHOTO_TYPE_LABELS,
  PairInventoryUsage,
  PairInventoryUsageStatus,
  PhotoType,
  SERVICE_CODE_LABELS,
  SHOE_QUEUE_STATUS_LABELS,
  ServiceCode,
  Shoe,
  WorkAssignment,
  WorkPhoto,
} from '../types/models';
import {
  formatDateTime,
  formatLiveCountdown,
  formatRupiah,
  formatShortDate,
  getDeadlineCardTheme,
} from '../utils/formatters';

type QueueScopeFilter = 'ALL' | 'READY' | 'MINE' | 'REWORK' | 'HELD';

function formatElapsed(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ElapsedWorkTimer: React.FC<{ startedAtMillis?: number | null }> = React.memo(({ startedAtMillis }) => {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAtMillis) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setTick(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [startedAtMillis]);
  return <>{startedAtMillis ? formatElapsed(tick - startedAtMillis) : '00:00'}</>;
});

function formatWaitDuration(fromMillis: number, nowMillis: number): string {
  const diffMin = Math.max(0, Math.floor((nowMillis - fromMillis) / 60_000));
  if (diffMin < 60) return `${diffMin} mnt`;
  const hrs = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (hrs < 24) return `${hrs}j ${remMin}m`;
  const days = Math.floor(hrs / 24);
  return `${days}h ${hrs % 24}j`;
}

function maskPhonePrivacy(phone: string | null | undefined, showFull: boolean): string {
  if (!phone) return '-';
  if (showFull) return phone;
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 6) return '***';
  return `${digits.slice(0, 4)}••••${digits.slice(-3)}`;
}

function stageStepVisual(status: AssignmentStatus, isHeld: boolean): {
  chipClass: string;
  dotClass: string;
  shortLabel: string;
} {
  if (isHeld && status !== 'APPROVED') {
    return {
      chipClass: 'border-[var(--error)]/40 bg-[var(--error-bg)] text-[var(--error)]',
      dotClass: 'bg-[var(--error)]',
      shortLabel: 'Hold',
    };
  }
  switch (status) {
    case 'APPROVED':
      return {
        chipClass: 'border-[var(--success)]/40 bg-[var(--success-bg)] text-[var(--success)]',
        dotClass: 'bg-[var(--success)]',
        shortLabel: 'Approved',
      };
    case 'READY':
      return {
        chipClass: 'border-[var(--info)]/50 bg-[var(--info-bg)] text-[var(--info)]',
        dotClass: 'bg-[var(--info)]',
        shortLabel: 'Ready',
      };
    case 'CLAIMED':
    case 'IN_PROGRESS':
    case 'PENDING_QC':
      return {
        chipClass: 'border-[var(--warning)]/50 bg-[var(--warning-bg)] text-[var(--warning)]',
        dotClass: 'bg-[var(--warning)]',
        shortLabel: status === 'PENDING_QC' ? 'QC' : 'In Progress',
      };
    case 'REWORK':
      return {
        chipClass: 'border-[var(--error)]/50 bg-[var(--error-bg)] text-[var(--error)]',
        dotClass: 'bg-[var(--error)]',
        shortLabel: 'Rework',
      };
    default:
      return {
        chipClass: 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-muted)]',
        dotClass: 'bg-[var(--text-muted)]',
        shortLabel: status === 'LOCKED' ? 'Locked' : 'Waiting',
      };
  }
}

export const ProductionQueueScreen: React.FC = () => {
  const {
    state,
    activeMember,
    activeTechnician,
    isManager,
    isOwner,
    connectionStatus,
    highlightedShoeId,
    setHighlightedShoeId,
    setCurrentScreen,
    claimAssignment,
    startAssignment,
    unclaimAssignment,
    submitToQc,
    stageAndUploadWorkPhoto,
    stageAndUploadOrderPhotos,
    deletePhoto,
    requestHold,
    ownerUnlockQueueTask,
    addPairInventoryUsage,
    updatePairInventoryUsageStatus,
    refreshFromServer,
    showToast,
  } = useReShoes();

  const [scope, setScope] = useState<QueueScopeFilter>('ALL');
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceCode>('ALL');
  const [search, setSearch] = useState('');
  const queueFilterKey = `${scope}|${serviceFilter}|${search}`;
  const [shoePagination, setShoePagination] = useState<{ key: string; page: number }>({ key: '', page: 1 });
  const [shoePageSize, setShoePageSize] = useState(4);
  const activeShoePage = shoePagination.key === queueFilterKey ? shoePagination.page : 1;
  const [busyAssignmentId, setBusyAssignmentId] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Completion modal state
  const [completeModalTask, setCompleteModalTask] = useState<WorkAssignment | null>(null);
  const [completeNotes, setCompleteNotes] = useState('');
  const [completeUploading, setCompleteUploading] = useState(false);

  // Hold request modal (Technician/Supervisor can request; only Owner/Admin approves in Control Center)
  const [holdTargetShoe, setHoldTargetShoe] = useState<Shoe | null>(null);
  const [holdReason, setHoldReason] = useState('');
  const [holdMinutes, setHoldMinutes] = useState(120);

  // Owner queue unlock modal
  const [ownerUnlockTarget, setOwnerUnlockTarget] = useState<WorkAssignment | null>(null);
  const [ownerUnlockReason, setOwnerUnlockReason] = useState('');

  // Technician cancel claim modal
  const [unclaimTarget, setUnclaimTarget] = useState<WorkAssignment | null>(null);
  const [unclaimReason, setUnclaimReason] = useState('');

  // Pair inventory usage modal
  const [usageTargetShoe, setUsageTargetShoe] = useState<Shoe | null>(null);
  const [usageItemId, setUsageItemId] = useState('');
  const [usageQty, setUsageQty] = useState(1);
  const [usageStatus, setUsageStatus] = useState<PairInventoryUsageStatus>('CONSUMED');
  const [usageNotes, setUsageNotes] = useState('');

  // Quick photo / QR / lightbox / expanded card details state
  const [photoTargetShoe, setPhotoTargetShoe] = useState<Shoe | null>(null);
  const [shoePhotoDocType, setShoePhotoDocType] = useState<OrderPhotoDocType>('PROCESS');
  const [shoePhotoUploading, setShoePhotoUploading] = useState(false);
  const [qrShoe, setQrShoe] = useState<Shoe | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    photoId?: string | null;
    recordId?: string | null;
    entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
    uploadedById?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    driveFileId?: string | null;
    caption?: string;
    gallery?: LightboxGalleryItem[];
    galleryIndex?: number;
  } | null>(null);
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState<{
    entityKind: 'ORDER_PHOTO' | 'WORK_PHOTO';
    recordId: string;
    photoId?: string | null;
    label: string;
  } | null>(null);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});

  const canDeletePhoto = (uploadedById?: string | null) =>
    isManager || !uploadedById || (Boolean(activeMember?.id) && uploadedById === activeMember?.id);

  const handleConfirmDeletePhoto = async () => {
    if (!confirmDeletePhoto || deletingPhoto) return;
    setDeletingPhoto(true);
    try {
      const res = await deletePhoto({
        entityKind: confirmDeletePhoto.entityKind,
        recordId: confirmDeletePhoto.recordId,
        photoId: confirmDeletePhoto.photoId ?? undefined,
      });
      if (res.ok) {
        setConfirmDeletePhoto(null);
      }
    } finally {
      setDeletingPhoto(false);
    }
  };

  const hasOpenModal = Boolean(
    completeModalTask || holdTargetShoe || ownerUnlockTarget || usageTargetShoe || photoTargetShoe || qrShoe || lightbox || confirmDeletePhoto
  );
  useEffect(() => {
    if (hasOpenModal) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNowTick(Date.now());
    }, 30_000);
    return () => clearInterval(id);
  }, [hasOpenModal]);

  const isOfflineOrReconnecting = connectionStatus === 'offline';

  const activeShoes = useMemo(() => {
    return [...state.shoes]
      .filter((s) => !s.archived && s.status !== 'COMPLETED' && s.queueStatus !== 'COMPLETED')
      .sort((a, b) => {
        if (highlightedShoeId && a.id === highlightedShoeId) return -1;
        if (highlightedShoeId && b.id === highlightedShoeId) return 1;
        const seqA = a.globalQueueSeq ?? 999999;
        const seqB = b.globalQueueSeq ?? 999999;
        if (seqA !== seqB) return seqA - seqB;
        return a.createdAt - b.createdAt;
      });
  }, [state.shoes, highlightedShoeId]);

  const assignmentsByShoe = useMemo(() => {
    const map = new Map<string, WorkAssignment[]>();
    state.assignments.forEach((a) => {
      if (a.archived) return;
      const list = map.get(a.shoeId) ?? [];
      list.push(a);
      map.set(a.shoeId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.stageOrder - b.stageOrder));
    return map;
  }, [state.assignments]);

  const myActiveTaskCount = useMemo(() => {
    if (!activeTechnician) return 0;
    return state.assignments.filter(
      (a) =>
        !a.archived &&
        a.technicianId === activeTechnician.id &&
        (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK')
    ).length;
  }, [state.assignments, activeTechnician]);

  const maxCap = activeTechnician?.maxActiveTasks ?? state.settings.maxActiveTasksPerTech;

  const ordersById = useMemo(() => {
    const map = new Map<string, Order>();
    for (const o of state.orders) map.set(o.id, o);
    return map;
  }, [state.orders]);

  const orderPhotosByOrderId = useMemo(() => {
    const map = new Map<string, OrderPhoto[]>();
    for (const p of state.orderPhotos) {
      const list = map.get(p.orderId);
      if (list) list.push(p);
      else map.set(p.orderId, [p]);
    }
    return map;
  }, [state.orderPhotos]);

  const assignmentToShoeId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of state.assignments) map.set(a.id, a.shoeId);
    return map;
  }, [state.assignments]);

  const workPhotosByShoeId = useMemo(() => {
    const map = new Map<string, WorkPhoto[]>();
    for (const p of state.workPhotos) {
      const sid = p.shoeId || assignmentToShoeId.get(p.assignmentId);
      if (!sid) continue;
      const list = map.get(sid);
      if (list) list.push(p);
      else map.set(sid, [p]);
    }
    return map;
  }, [state.workPhotos, assignmentToShoeId]);

  const workPhotoByShoeId = useMemo(() => {
    const map = new Map<string, WorkPhoto>();
    for (const p of state.workPhotos) {
      const sid = p.shoeId || assignmentToShoeId.get(p.assignmentId);
      if (sid && !map.has(sid)) map.set(sid, p);
    }
    return map;
  }, [state.workPhotos, assignmentToShoeId]);

  const pendingHoldShoeIds = useMemo(() => {
    const set = new Set<string>();
    for (const hr of state.holdRequests) {
      if (hr.status === 'PENDING') set.add(hr.shoeId);
    }
    return set;
  }, [state.holdRequests]);

  const pairUsageByShoeId = useMemo(() => {
    const map = new Map<string, PairInventoryUsage[]>();
    for (const u of state.pairInventoryUsage) {
      const list = map.get(u.shoeId);
      if (list) list.push(u);
      else map.set(u.shoeId, [u]);
    }
    return map;
  }, [state.pairInventoryUsage]);

  const readyByStageQueueKey = useMemo(() => {
    const map = new Map<string, WorkAssignment[]>();
    for (const a of state.assignments) {
      if (a.archived || a.status !== 'READY' || !a.stageQueueKey) continue;
      const list = map.get(a.stageQueueKey);
      if (list) list.push(a);
      else map.set(a.stageQueueKey, [a]);
    }
    return map;
  }, [state.assignments]);

  const serviceCounts = useMemo(() => {
    const map = new Map<ServiceCode, number>();
    for (const s of activeShoes) {
      map.set(s.serviceCode, (map.get(s.serviceCode) ?? 0) + 1);
    }
    return map;
  }, [activeShoes]);

  const deferredSearch = useDeferredValue(search);

  const filteredShoes = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return activeShoes.filter((shoe) => {
      if (serviceFilter !== 'ALL' && shoe.serviceCode !== serviceFilter) return false;
      const tasks = assignmentsByShoe.get(shoe.id) ?? [];
      const queueStat = shoe.queueStatus ?? 'ACTIVE';

      if (scope === 'READY') {
        const hasReady = tasks.some(
          (t) => t.status === 'READY' && (!activeTechnician || activeTechnician.skills.includes(t.requiredSkill))
        );
        if (!hasReady || queueStat !== 'ACTIVE') return false;
      } else if (scope === 'MINE') {
        const hasMine = tasks.some(
          (t) =>
            (t.status === 'CLAIMED' || t.status === 'IN_PROGRESS' || t.status === 'REWORK') &&
            (!activeTechnician || t.technicianId === activeTechnician.id)
        );
        if (!hasMine) return false;
      } else if (scope === 'REWORK') {
        if (!tasks.some((t) => t.status === 'REWORK') && shoe.status !== 'REWORK') return false;
      } else if (scope === 'HELD') {
        if (queueStat !== 'HOLD' && queueStat !== 'BLOCKED') return false;
      }

      if (!q) return true;
      return (
        shoe.shoeCode.toLowerCase().includes(q) ||
        (shoe.queueCode ?? '').toLowerCase().includes(q) ||
        shoe.orderNumber.toLowerCase().includes(q) ||
        shoe.customerName.toLowerCase().includes(q) ||
        (shoe.partnerName ?? '').toLowerCase().includes(q) ||
        shoe.brand.toLowerCase().includes(q) ||
        shoe.serviceName.toLowerCase().includes(q) ||
        tasks.some((t) => t.stageName.toLowerCase().includes(q) || (t.technicianName ?? '').toLowerCase().includes(q))
      );
    });
  }, [activeShoes, assignmentsByShoe, serviceFilter, scope, activeTechnician, deferredSearch]);

  const counts = useMemo(() => {
    let ready = 0;
    let mine = 0;
    let rework = 0;
    let held = 0;
    activeShoes.forEach((s) => {
      const tasks = assignmentsByShoe.get(s.id) ?? [];
      const qStat = s.queueStatus ?? 'ACTIVE';
      if (qStat === 'ACTIVE' && tasks.some((t) => t.status === 'READY' && (!activeTechnician || activeTechnician.skills.includes(t.requiredSkill)))) {
        ready += 1;
      }
      if (
        tasks.some(
          (t) =>
            (t.status === 'CLAIMED' || t.status === 'IN_PROGRESS' || t.status === 'REWORK') &&
            (!activeTechnician || t.technicianId === activeTechnician.id)
        )
      ) {
        mine += 1;
      }
      if (tasks.some((t) => t.status === 'REWORK') || s.status === 'REWORK') rework += 1;
      if (qStat === 'HOLD' || qStat === 'BLOCKED') held += 1;
    });
    return { all: activeShoes.length, ready, mine, rework, held };
  }, [activeShoes, assignmentsByShoe, activeTechnician]);

  const handleClaim = async (asg: WorkAssignment) => {
    if (busyAssignmentId) return;
    setBusyAssignmentId(asg.id);
    try {
      await claimAssignment(asg.id);
    } finally {
      setBusyAssignmentId(null);
    }
  };

  const handleStart = async (asg: WorkAssignment) => {
    if (busyAssignmentId) return;
    setBusyAssignmentId(asg.id);
    try {
      await startAssignment(asg.id);
    } finally {
      setBusyAssignmentId(null);
    }
  };

  const handleModalPhotoUpload = async (assignmentId: string, photoType: PhotoType, files: File[]) => {
    if (files.length === 0) return;
    setCompleteUploading(true);
    try {
      const asg = completeModalTask?.id === assignmentId
        ? completeModalTask
        : state.assignments.find((a) => a.id === assignmentId);
      for (const file of files) {
        await stageAndUploadWorkPhoto({
          assignmentId,
          shoeId: asg?.shoeId ?? null,
          shoeCode: asg?.shoeCode ?? null,
          orderId: asg?.orderId ?? '',
          transactionId: asg?.orderNumber || asg?.orderId || '',
          photoType,
          file,
          caption: PHOTO_TYPE_LABELS[photoType],
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses foto.', 'error');
    } finally {
      setCompleteUploading(false);
    }
  };

  const handleShoeQuickPhotoUpload = async (shoe: Shoe, docType: OrderPhotoDocType, files: File[]) => {
    if (files.length === 0) return;
    setShoePhotoUploading(true);
    try {
      await stageAndUploadOrderPhotos({
        orderId: shoe.orderId,
        transactionId: shoe.orderNumber || shoe.orderId,
        files: files.map((file) => ({
          file,
          docType,
          shoeId: shoe.id,
          caption: `${shoe.shoeCode} · ${ORDER_PHOTO_DOC_TYPE_LABELS[docType]}`,
        })),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto sepatu.', 'error');
    } finally {
      setShoePhotoUploading(false);
    }
  };

  const handleCompleteConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeModalTask || busyAssignmentId) return;
    setBusyAssignmentId(completeModalTask.id);
    try {
      const res = await submitToQc(completeModalTask.id, completeNotes);
      if (res.ok) {
        setCompleteModalTask(null);
        setCompleteNotes('');
      }
    } finally {
      setBusyAssignmentId(null);
    }
  };

  const handleHoldRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdTargetShoe || !holdReason.trim()) {
      showToast('Alasan hold wajib diisi.', 'warning');
      return;
    }
    const res = await requestHold({
      shoeId: holdTargetShoe.id,
      reason: holdReason.trim(),
      requestedDurationMinutes: Math.max(15, holdMinutes),
    });
    if (res.ok) {
      setHoldTargetShoe(null);
      setHoldReason('');
      setHoldMinutes(120);
    }
  };

  const handleAddUsageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usageTargetShoe || !usageItemId) {
      showToast('Pilih material persediaan terlebih dahulu.', 'warning');
      return;
    }
    const res = await addPairInventoryUsage({
      shoeId: usageTargetShoe.id,
      inventoryItemId: usageItemId,
      quantityUsed: Math.max(0.1, usageQty),
      status: usageStatus,
      notes: usageNotes,
    });
    if (res.ok) {
      setUsageQty(1);
      setUsageNotes('');
    }
  };

  const modalPhotos = completeModalTask
    ? state.workPhotos.filter((p) => p.assignmentId === completeModalTask.id)
    : [];

  const usageTargetRecords = usageTargetShoe
    ? state.pairInventoryUsage.filter((u) => u.shoeId === usageTargetShoe.id)
    : [];

  return (
    <div className="space-y-4">
      <SectionHeader
        title="ANTREAN PRODUKSI TEKNISI"
        subtitle="Antrean tidak dikunci satuan — terbuka hingga 5 pasang per tahap, kode warna deadline, dan pengajuan Hold"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="Batas 5 Pasang / Antrean" tone="gold" />
            {activeTechnician && (
              <StatusBadge
                label={`Kapasitas: ${myActiveTaskCount}/${maxCap} aktif`}
                tone={myActiveTaskCount >= maxCap ? 'error' : 'info'}
              />
            )}
            <button
              type="button"
              onClick={() => void refreshFromServer()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sinkronkan
            </button>
          </div>
        }
      />

      {/* Deadline Card Color Legend */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-[11px]">
        <span className="font-bold text-[var(--text-secondary)]">Warna Card Deadline:</span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-red-600/15 px-2 py-0.5 font-bold text-red-600 dark:text-red-400">
          <span className="h-2 w-2 rounded-full bg-red-600" /> Lewat Deadline
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-red-500/15 px-2 py-0.5 font-bold text-red-600 dark:text-red-400">
          <span className="h-2 w-2 rounded-full bg-red-500" /> Deadline (&le;{Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24))} hari)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-orange-500/15 px-2 py-0.5 font-bold text-orange-600 dark:text-orange-400">
          <span className="h-2 w-2 rounded-full bg-orange-500" /> Mendekati Deadline (&le;{Math.max(Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24)), Math.round((state.settings.deadlineNearHours ?? 72) / 24))} hari)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/15 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-300">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> Perhatian (&le;{Math.max(Math.max(Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24)), Math.round((state.settings.deadlineNearHours ?? 72) / 24)), Math.round((state.settings.deadlineWarningHours ?? 120) / 24))} hari)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/15 px-2 py-0.5 font-bold text-sky-700 dark:text-sky-300">
          <span className="h-2 w-2 rounded-full bg-sky-500" /> On Hold
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Aman
        </span>
      </div>

      {/* Offline / Reconnecting Banner */}
      {connectionStatus !== 'online' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-3 text-xs text-[var(--error)]">
          <div className="flex items-start gap-2.5">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-bold">
                {connectionStatus === 'offline'
                  ? 'Koneksi Internet Terputus (Mode Offline)'
                  : 'Menghubungkan Ulang ke Server Realtime...'}
              </div>
              <p className="mt-0.5 opacity-90">
                Data antrean yang tampil mungkin belum terbaru. Pengambilan antrean (`AMBIL ANTREAN`) dan perubahan status FIFO diblokir sementara hingga server terhubung kembali.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Highlighted Deep-Link Banner */}
      {highlightedShoeId && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--brand-gold)]/50 bg-[var(--primary-tint)] px-3.5 py-2 text-xs font-semibold text-[var(--warning)]">
          <span>Menampilkan Work Order prioritas dari notifikasi.</span>
          <button
            type="button"
            onClick={() => setHighlightedShoeId(null)}
            className="underline hover:opacity-80"
          >
            Reset Sorotan
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari RSQ-..., WO (SH-...), pelanggan/mitra, merek..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--primary)]"
            />
          </div>
          <FilterChipRow
            options={[
              { value: 'ALL' as const, label: 'Semua WO', count: counts.all },
              { value: 'READY' as const, label: 'Siap Diambil', count: counts.ready },
              { value: 'MINE' as const, label: 'Tugas Aktif', count: counts.mine },
              { value: 'REWORK' as const, label: 'Rework', count: counts.rework },
              { value: 'HELD' as const, label: 'Hold / Blocked', count: counts.held },
            ]}
            selected={scope}
            onSelect={setScope}
          />
        </div>

        <FilterChipRow
          options={[
            { value: 'ALL' as const, label: 'Semua Layanan' },
            ...(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((code) => ({
              value: code,
              label: SERVICE_CODE_LABELS[code],
              count: serviceCounts.get(code) ?? 0,
            })),
          ]}
          selected={serviceFilter}
          onSelect={setServiceFilter}
        />
      </div>

      {/* Queue Cards */}
      {filteredShoes.length === 0 ? (
        <EmptyStateCard
          icon={<Wrench className="h-6 w-6" />}
          title="Belum Ada Work Order pada Filter Ini"
          subtitle="Buat order baru melalui Order & POS atau ubah filter untuk melihat antrean produksi lainnya."
        />
      ) : (
        <div className="space-y-3">
          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredShoes.length / shoePageSize));
            const safePage = Math.min(Math.max(1, activeShoePage), totalPages);
            const start = (safePage - 1) * shoePageSize;
            return filteredShoes.slice(start, start + shoePageSize);
          })().map((shoe) => {
            const order = ordersById.get(shoe.orderId);
            const tasks = assignmentsByShoe.get(shoe.id) ?? [];
            const shoePhotos = (orderPhotosByOrderId.get(shoe.orderId) ?? []).filter(
              (p) => p.shoeId === shoe.id || !p.shoeId
            );
            const shoeWorkPhotos = workPhotosByShoeId.get(shoe.id) ?? [];
            const shoePhotoTotal = shoePhotos.length + shoeWorkPhotos.length;
            const thumbPhotoObj =
              shoePhotos.find((p) => p.isPrimary) ??
              shoePhotos[0] ??
              workPhotoByShoeId.get(shoe.id) ??
              null;
            const thumbPhoto = thumbPhotoObj
              ? thumbPhotoObj.imageDataUrl ||
                thumbPhotoObj.thumbnailUrl ||
                thumbPhotoObj.mediumUrl ||
                thumbPhotoObj.originalUrl ||
                (thumbPhotoObj.driveFileId
                  ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(thumbPhotoObj.driveFileId)}&sz=w400`
                  : null)
              : null;

            const queueStat = shoe.queueStatus ?? 'ACTIVE';
            const isHeld = queueStat === 'HOLD' || queueStat === 'BLOCKED';
            const pendingHoldReq = pendingHoldShoeIds.has(shoe.id);
            const pairUsages = pairUsageByShoeId.get(shoe.id) ?? [];

            const activeTask =
              tasks.find((t) => t.status === 'REWORK') ??
              tasks.find((t) => t.status === 'IN_PROGRESS') ??
              tasks.find((t) => t.status === 'CLAIMED') ??
              tasks.find((t) => t.status === 'PENDING_QC') ??
              tasks.find((t) => t.status === 'READY') ??
              tasks.find((t) => t.status === 'WAITING') ??
              tasks[tasks.length - 1] ??
              null;

            const isHighlighted = highlightedShoeId === shoe.id;
            const approvedCount = tasks.filter((t) => t.status === 'APPROVED').length;
            const isAssignedToMe =
              activeTask && activeTechnician ? activeTask.technicianId === activeTechnician.id : false;
            const canTechOperate = isManager || !activeTechnician || isAssignedToMe;
            const hasRequiredSkill =
              activeTask && (!activeTechnician || activeTechnician.skills.includes(activeTask.requiredSkill));
            const isExpanded = Boolean(expandedDetails[shoe.id]);

            const stageBlocker =
              activeTask && activeTask.status === 'WAITING' && activeTask.stageQueueKey
                ? (readyByStageQueueKey.get(activeTask.stageQueueKey) ?? []).find((a) => a.id !== activeTask.id) ??
                  null
                : null;

            const deadlineInfo = formatLiveCountdown(
              shoe.deadlineMillis,
              nowTick,
              shoe.queueStatus,
              state.settings.deadlineWarningHours,
              state.settings.deadlineCriticalHours,
              shoe.status === 'COMPLETED',
              state.settings.slaIncludeHoldTime,
              state.settings.deadlineNearHours
            );
            const cardTheme = getDeadlineCardTheme(deadlineInfo.urgency, shoe.status === 'COMPLETED');

            return (
              <ReShoesCard
                key={shoe.id}
                className={`perf-card relative space-y-2.5 overflow-hidden border-2 p-3 pl-4 sm:p-3.5 sm:pl-4.5 transition-colors ${cardTheme.cardClass} ${
                  isHighlighted ? 'ring-2 ring-[var(--brand-gold)]' : ''
                }`}
              >
                <div
                  className={`pointer-events-none absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`}
                  aria-hidden="true"
                />
                {/* Compact Header */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {thumbPhoto && thumbPhotoObj ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            url:
                              thumbPhotoObj.originalUrl ||
                              thumbPhotoObj.mediumUrl ||
                              thumbPhotoObj.thumbnailUrl ||
                              thumbPhoto,
                            photoId: thumbPhotoObj.photoId ?? thumbPhotoObj.id,
                            recordId: thumbPhotoObj.id,
                            entityKind: 'docType' in thumbPhotoObj ? 'ORDER_PHOTO' : 'WORK_PHOTO',
                            uploadedById: thumbPhotoObj.uploadedById,
                            thumbnailUrl: thumbPhotoObj.thumbnailUrl,
                            mediumUrl: thumbPhotoObj.mediumUrl,
                            originalUrl: thumbPhotoObj.originalUrl,
                            driveFileId: thumbPhotoObj.driveFileId,
                            caption: `${shoe.shoeCode} · ${shoe.brand}`,
                          })
                        }
                        aria-label={`Lihat foto ${shoe.shoeCode} layar penuh`}
                        className="relative h-12 w-12 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] transition-transform hover:scale-105 sm:h-14 sm:w-14"
                      >
                        <SmartMediaImage
                          photoId={thumbPhotoObj.photoId ?? thumbPhotoObj.id}
                          src={thumbPhoto}
                          thumbnailUrl={thumbPhotoObj.thumbnailUrl}
                          mediumUrl={thumbPhotoObj.mediumUrl}
                          originalUrl={thumbPhotoObj.originalUrl}
                          driveFileId={thumbPhotoObj.driveFileId}
                          variant="THUMBNAIL"
                          uploadStatus={thumbPhotoObj.uploadStatus}
                          alt={shoe.shoeCode}
                          className="h-full w-full object-cover"
                        />
                        {shoePhotoTotal > 1 && (
                          <span className="font-mono-num absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-bold text-white">
                            {shoePhotoTotal}
                          </span>
                        )}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoTargetShoe(shoe);
                          setShoePhotoDocType('INITIAL_CONDITION');
                        }}
                        title="Tambah Foto Sepatu"
                        aria-label={`Tambah foto untuk ${shoe.shoeCode}`}
                        className="flex h-12 w-12 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-muted)] hover:border-[var(--primary)] hover:text-[var(--primary)] sm:h-14 sm:w-14"
                      >
                        <Camera className="h-4 w-4" />
                        <span className="text-[8px] font-bold leading-none">Foto</span>
                      </button>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {shoe.queueCode && (
                          <span className="font-mono-num rounded bg-[var(--primary)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--text-inverted)]">
                            {shoe.queueCode}
                          </span>
                        )}
                        <span className="font-mono-num text-xs font-extrabold text-[var(--text-primary)]">
                          #{shoe.globalQueueSeq ?? '-'} · {shoe.shoeCode}
                        </span>
                        <TransitionFlagDot active={Boolean(shoe.stageTransitionFlag)} />
                        <LiveDeadlineBadge
                          deadlineMillis={shoe.deadlineMillis}
                          queueStatus={shoe.queueStatus}
                          warningHours={state.settings.deadlineWarningHours}
                          nearHours={state.settings.deadlineNearHours}
                          criticalHours={state.settings.deadlineCriticalHours}
                          isCompleted={shoe.status === 'COMPLETED'}
                          slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                          nowMillis={nowTick}
                        />
                        {isHeld && <StatusBadge label={SHOE_QUEUE_STATUS_LABELS[queueStat]} tone="error" />}
                        {!isHeld && pendingHoldReq && <StatusBadge label="Hold Pending" tone="warning" />}
                        {!isHeld && activeTask?.status === 'REWORK' && <StatusBadge label="Rework" tone="error" />}
                      </div>

                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {shoe.brand}
                        {shoe.model ? ` ${shoe.model}` : ''}
                        <span className="font-normal text-[var(--text-secondary)]">
                          {' · '}
                          {shoe.serviceName}
                          {' · '}
                          {shoe.partnerName || shoe.customerName}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Quick Tools */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUsageTargetShoe(shoe);
                        setUsageItemId(state.inventoryItems.find((i) => i.active)?.id ?? '');
                        setUsageQty(1);
                        setUsageStatus('CONSUMED');
                        setUsageNotes('');
                      }}
                      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--primary)]"
                      title="Catat Pemakaian Bahan"
                    >
                      <Package className="h-3.5 w-3.5" />
                    </button>
                    {!isHeld && !pendingHoldReq && shoe.status !== 'COMPLETED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setHoldTargetShoe(shoe);
                          setHoldReason('');
                          setHoldMinutes(120);
                        }}
                        className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning-bg)] p-1.5 text-[var(--warning)] hover:opacity-90"
                        title="Ajukan Hold"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoTargetShoe(shoe);
                        setShoePhotoDocType('PROCESS');
                      }}
                      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--primary)]"
                      title="Lihat & Tambah Foto Sepatu"
                      aria-label={`Lihat dan tambah foto ${shoe.shoeCode}`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrShoe(shoe)}
                      className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      title="Tag QR"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Unified Compact Stage Stepper + Detail Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {tasks.map((stage, idx) => {
                      const vis = stageStepVisual(stage.status, isHeld);
                      return (
                        <React.Fragment key={stage.id}>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${vis.chipClass}`}
                            title={`${stage.stageName} · ${ASSIGNMENT_STATUS_LABELS[stage.status]}${stage.technicianName ? ` (${stage.technicianName})` : ''}`}
                          >
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${vis.dotClass}`} />
                            <span>{stage.stageName}</span>
                            {stage.technicianName && (
                              <span className="opacity-75">· {stage.technicianName.split(' ')[0]}</span>
                            )}
                          </span>
                          {idx < tasks.length - 1 && (
                            <ArrowRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedDetails((prev) => ({ ...prev, [shoe.id]: !prev[shoe.id] }))}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <span>Detail ({approvedCount}/{tasks.length})</span>
                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                </div>

                {/* Streamlined Action Footer */}
                <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/55 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="font-extrabold text-[var(--text-primary)]">
                        {activeTask ? activeTask.stageName : 'Selesai'}
                      </span>
                      {activeTask?.ownerForceUnlocked && (
                        <StatusBadge label="Dibuka Owner" tone="gold" />
                      )}
                      {activeTask && (
                        <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                          · #{activeTask.queueNumber ?? 1} ·{' '}
                          <span className="font-bold text-[var(--success)]">
                            {formatRupiah(activeTask.wageSnapshotRp)}
                          </span>
                        </span>
                      )}
                      {(activeTask?.status === 'IN_PROGRESS' || activeTask?.status === 'REWORK') && (
                        <span className="font-mono-num inline-flex items-center gap-1 rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--warning)]">
                          <Clock className="h-2.5 w-2.5" />
                          <ElapsedWorkTimer startedAtMillis={activeTask.startedAtMillis} />
                        </span>
                      )}
                    </div>

                    {isHeld && (
                      <div className="truncate text-[11px] font-semibold text-[var(--error)]">
                        {queueStat}: {shoe.holdReason || 'Ditahan sementara oleh supervisor.'}
                      </div>
                    )}
                    {!isHeld && activeTask?.status === 'REWORK' && (
                      <div className="truncate text-[11px] font-semibold text-[var(--error)]">
                        Rework: {activeTask.qcRejectionReason || 'Perbaiki detail hasil QC.'}
                      </div>
                    )}
                    {!isHeld && activeTask?.status === 'WAITING' && stageBlocker && (
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Batas 5 pasang terbuka penuh (depan: <strong className="font-mono-num text-[var(--text-secondary)]">{stageBlocker.shoeCode}</strong> #{stageBlocker.queueNumber ?? 1})
                      </div>
                    )}
                    {!isHeld && (activeTask?.status === 'CLAIMED' || activeTask?.status === 'IN_PROGRESS') && activeTask.technicianName && (
                      <div className="text-[11px] text-[var(--text-muted)]">
                        PIC: <span className="font-semibold text-[var(--text-secondary)]">{activeTask.technicianName}</span>
                      </div>
                    )}
                  </div>

                  {/* Primary Action CTA */}
                  {activeTask && shoe.status !== 'COMPLETED' && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {isOwner && isHeld && activeTask.status !== 'APPROVED' && (
                        <button
                          type="button"
                          disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id}
                          onClick={() => {
                            setOwnerUnlockTarget(activeTask);
                            setOwnerUnlockReason('');
                          }}
                          className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-gold)]/70 bg-[var(--brand-gold)]/20 px-3.5 py-2 text-xs font-extrabold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/30 disabled:opacity-50 sm:w-auto"
                        >
                          <LockOpen className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                          Buka Kunci Antrean
                        </button>
                      )}

                      {!isHeld && activeTask.status === 'READY' && (
                        <button
                          type="button"
                          disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id || (!hasRequiredSkill && !isManager)}
                          onClick={() => void handleClaim(activeTask)}
                          className={`inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-extrabold transition-colors sm:w-auto ${
                            isOfflineOrReconnecting || (!hasRequiredSkill && !isManager)
                              ? 'cursor-not-allowed bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                              : 'bg-[var(--primary)] text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]'
                          }`}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {busyAssignmentId === activeTask.id
                            ? 'Memvalidasi...'
                            : !hasRequiredSkill && !isManager
                              ? `Skill ${SERVICE_CODE_LABELS[activeTask.requiredSkill]}`
                              : 'AMBIL ANTREAN'}
                        </button>
                      )}

                      {!isHeld && (activeTask.status === 'WAITING' || activeTask.status === 'LOCKED') && (
                        isOwner ? (
                          <button
                            type="button"
                            disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id}
                            onClick={() => {
                              setOwnerUnlockTarget(activeTask);
                              setOwnerUnlockReason('');
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-gold)]/70 bg-[var(--brand-gold)]/20 px-3.5 py-2 text-xs font-extrabold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/30 disabled:opacity-50 sm:w-auto"
                          >
                            <LockOpen className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                            Buka Kunci Antrean
                          </button>
                        ) : (
                          <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-[11px] font-bold text-[var(--text-muted)] sm:w-auto">
                            <Lock className="h-3 w-3 shrink-0" />
                            <span>{activeTask.status === 'WAITING' ? 'Batas 5 Pasang Penuh' : 'Tahap Sebelumnya Belum Selesai'}</span>
                          </div>
                        )
                      )}

                      {!isHeld && activeTask.status === 'CLAIMED' && (
                        <>
                          {canTechOperate && (
                            <button
                              type="button"
                              disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id}
                              onClick={() => {
                                setUnclaimTarget(activeTask);
                                setUnclaimReason('');
                              }}
                              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3.5 py-2 text-xs font-extrabold text-[var(--error)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                              BATAL KLAIM
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id || !canTechOperate}
                            onClick={() => void handleStart(activeTask)}
                            className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--info)] px-4 py-2 text-xs font-extrabold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                          >
                            <Timer className="h-3.5 w-3.5" />
                            {busyAssignmentId === activeTask.id ? 'Memulai...' : 'MULAI PENGERJAAN'}
                          </button>
                        </>
                      )}

                      {!isHeld && (activeTask.status === 'IN_PROGRESS' || activeTask.status === 'REWORK') && (
                        <>
                          {activeTask.status === 'IN_PROGRESS' && canTechOperate && (
                            <button
                              type="button"
                              disabled={isOfflineOrReconnecting || busyAssignmentId === activeTask.id}
                              onClick={() => {
                                setUnclaimTarget(activeTask);
                                setUnclaimReason('');
                              }}
                              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3.5 py-2 text-xs font-extrabold text-[var(--error)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                            >
                              <Undo2 className="h-3.5 w-3.5" />
                              BATAL KLAIM
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isOfflineOrReconnecting || !canTechOperate}
                            onClick={() => {
                              setCompleteModalTask(activeTask);
                              setCompleteNotes(activeTask.workNotes ?? '');
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#167942] px-4 py-2 text-xs font-extrabold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            SELESAI TAHAPAN
                          </button>
                        </>
                      )}

                      {!isHeld && activeTask.status === 'PENDING_QC' && (
                        isManager ? (
                          <button
                            type="button"
                            onClick={() => setCurrentScreen('qc')}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-3.5 py-2 text-xs font-bold text-[var(--warning)] hover:opacity-90 sm:w-auto"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Buka Antrean QC
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-3 py-1.5 text-[11px] font-bold text-[var(--warning)]">
                            Menunggu QC
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>

                {/* Expandable Detailed Metadata & Stage PIC History */}
                {isExpanded && (
                  <div className="space-y-2.5 border-t border-[var(--divider-subtle)] pt-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--text-secondary)]">
                      <span>Order: <strong className="text-[var(--text-primary)]">{shoe.orderNumber}</strong></span>
                      <span>Telp: {maskPhonePrivacy(order?.customerPhone, isManager)}</span>
                      <span>Masuk: {formatShortDate(shoe.createdAt)}</span>
                      <span>Target: {formatShortDate(shoe.deadlineMillis)}</span>
                      <span>Tunggu: <strong className="font-mono-num">{formatWaitDuration(shoe.createdAt, nowTick)}</strong></span>
                      {pairUsages.length > 0 && (
                        <span className="font-semibold text-[var(--info)]">{pairUsages.length} bahan tercatat</span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                      {tasks.map((stage) => {
                        const lastActivity =
                          stage.approvedAtMillis ??
                          stage.completedAtMillis ??
                          stage.startedAtMillis ??
                          stage.claimedAtMillis ??
                          null;
                        return (
                          <div
                            key={stage.id}
                            className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)]/40 px-2.5 py-1.5"
                          >
                            <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                              <span className="truncate">{stage.stageName}</span>
                              <span className="font-mono-num text-[10px] text-[var(--text-muted)]">#{stage.queueNumber ?? 1}</span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
                              <span className="truncate">{stage.technicianName || 'Belum diambil'} · {ASSIGNMENT_STATUS_LABELS[stage.status]}</span>
                              <span>{lastActivity ? formatDateTime(lastActivity) : '-'}</span>
                            </div>
                            {isOwner &&
                              stage.status !== 'APPROVED' &&
                              (stage.status === 'LOCKED' || stage.status === 'WAITING' || isHeld) && (
                                <button
                                  type="button"
                                  disabled={isOfflineOrReconnecting || busyAssignmentId === stage.id}
                                  onClick={() => {
                                    setOwnerUnlockTarget(stage);
                                    setOwnerUnlockReason('');
                                  }}
                                  className="mt-1.5 inline-flex w-full items-center justify-center gap-1 rounded-md border border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/15 px-2 py-1 text-[10px] font-bold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/25 disabled:opacity-50"
                                >
                                  <LockOpen className="h-3 w-3 text-[var(--brand-gold)]" />
                                  Buka Kunci Tahap
                                </button>
                              )}
                          </div>
                        );
                      })}
                    </div>
                    {(() => {
                      const shoeWp = workPhotosByShoeId.get(shoe.id) ?? [];
                      const totalCount = shoePhotos.length + shoeWp.length;
                      return (
                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                              Galeri Foto Sepatu ({totalCount})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setPhotoTargetShoe(shoe);
                                setShoePhotoDocType('PROCESS');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[10px] font-bold text-[var(--primary)] hover:border-[var(--primary)]"
                            >
                              <Camera className="h-3 w-3" />
                              Tambah Foto
                            </button>
                          </div>
                          {totalCount > 0 && (
                            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                              {shoePhotos.map((ph) => (
                                <div
                                  key={`sop_${ph.id}`}
                                  className="group relative aspect-square overflow-hidden rounded-lg border border-[var(--border-default)]"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                                        photoId: ph.photoId ?? ph.id,
                                        recordId: ph.id,
                                        entityKind: 'ORDER_PHOTO',
                                        uploadedById: ph.uploadedById,
                                        thumbnailUrl: ph.thumbnailUrl,
                                        mediumUrl: ph.mediumUrl,
                                        originalUrl: ph.originalUrl,
                                        driveFileId: ph.driveFileId,
                                        caption: `${shoe.shoeCode} · ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}${ph.uploadedByName ? ` • oleh ${ph.uploadedByName}` : ''}`,
                                      })
                                    }
                                    className="block h-full w-full cursor-zoom-in"
                                  >
                                    <SmartMediaImage
                                      photoId={ph.photoId ?? ph.id}
                                      src={ph.imageDataUrl}
                                      thumbnailUrl={ph.thumbnailUrl}
                                      mediumUrl={ph.mediumUrl}
                                      originalUrl={ph.originalUrl}
                                      driveFileId={ph.driveFileId}
                                      variant="THUMBNAIL"
                                      uploadStatus={ph.uploadStatus}
                                      alt={ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Foto Sepatu'}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                  {canDeletePhoto(ph.uploadedById) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeletePhoto({
                                          entityKind: 'ORDER_PHOTO',
                                          recordId: ph.id,
                                          photoId: ph.photoId ?? ph.id,
                                          label: `${shoe.shoeCode} · ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}`,
                                        });
                                      }}
                                      aria-label="Hapus foto"
                                      title="Hapus foto"
                                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {shoeWp.map((wp) => (
                                <div
                                  key={`swp_${wp.id}`}
                                  className="group relative aspect-square overflow-hidden rounded-lg border border-[var(--border-default)]"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        url: wp.originalUrl || wp.mediumUrl || wp.thumbnailUrl || wp.imageDataUrl,
                                        photoId: wp.photoId ?? wp.id,
                                        recordId: wp.id,
                                        entityKind: 'WORK_PHOTO',
                                        uploadedById: wp.uploadedById,
                                        thumbnailUrl: wp.thumbnailUrl,
                                        mediumUrl: wp.mediumUrl,
                                        originalUrl: wp.originalUrl,
                                        driveFileId: wp.driveFileId,
                                        caption: `${shoe.shoeCode} · ${wp.photoType}${wp.uploadedByName ? ` • oleh ${wp.uploadedByName}` : ''}`,
                                      })
                                    }
                                    className="block h-full w-full cursor-zoom-in"
                                  >
                                    <SmartMediaImage
                                      photoId={wp.photoId ?? wp.id}
                                      src={wp.imageDataUrl}
                                      thumbnailUrl={wp.thumbnailUrl}
                                      mediumUrl={wp.mediumUrl}
                                      originalUrl={wp.originalUrl}
                                      driveFileId={wp.driveFileId}
                                      variant="THUMBNAIL"
                                      uploadStatus={wp.uploadStatus}
                                      alt={wp.photoType}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                  {canDeletePhoto(wp.uploadedById) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setConfirmDeletePhoto({
                                          entityKind: 'WORK_PHOTO',
                                          recordId: wp.id,
                                          photoId: wp.photoId ?? wp.id,
                                          label: `${shoe.shoeCode} · ${wp.photoType}`,
                                        });
                                      }}
                                      aria-label="Hapus foto"
                                      title="Hapus foto"
                                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </ReShoesCard>
            );
          })}
          <PaginationBar
            currentPage={Math.min(Math.max(1, activeShoePage), Math.max(1, Math.ceil(filteredShoes.length / shoePageSize)))}
            totalItems={filteredShoes.length}
            pageSize={shoePageSize}
            onPageChange={(page) => setShoePagination({ key: queueFilterKey, page })}
            onPageSizeChange={(size) => {
              setShoePageSize(size);
              setShoePagination({ key: queueFilterKey, page: 1 });
            }}
            pageSizeOptions={[4, 6, 10, 15, 25]}
            itemLabel="sepatu"
          />
        </div>
      )}

      {/* Mandatory Notes + SOP Photo Completion Modal */}
      <ModalDialog
        open={Boolean(completeModalTask)}
        onClose={() => setCompleteModalTask(null)}
        title={`Selesaikan Tahapan · ${completeModalTask?.stageName ?? ''}`}
        subtitle={
          completeModalTask
            ? `${completeModalTask.shoeCode} (${completeModalTask.serviceName}) · Upah ${formatRupiah(completeModalTask.wageSnapshotRp)}`
            : ''
        }
      >
        {completeModalTask && (
          <form onSubmit={(e) => void handleCompleteConfirm(e)} className="space-y-4">
            <div className="rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold">Kelengkapan Foto SOP ({modalPhotos.length})</span>
                <div className="flex flex-wrap gap-1.5">
                  {completeModalTask.requirePhotoBefore && (
                    <StatusBadge
                      label={modalPhotos.some((p) => p.photoType === 'BEFORE') ? 'Before ✓' : 'Wajib Before'}
                      tone={modalPhotos.some((p) => p.photoType === 'BEFORE') ? 'success' : 'warning'}
                    />
                  )}
                  {completeModalTask.requirePhotoProcess && (
                    <StatusBadge
                      label={modalPhotos.some((p) => p.photoType === 'PROCESS') ? 'Proses ✓' : 'Wajib Proses'}
                      tone={modalPhotos.some((p) => p.photoType === 'PROCESS') ? 'success' : 'warning'}
                    />
                  )}
                  {completeModalTask.requirePhotoAfter && (
                    <StatusBadge
                      label={modalPhotos.some((p) => p.photoType === 'AFTER') ? 'After ✓' : 'Wajib After'}
                      tone={modalPhotos.some((p) => p.photoType === 'AFTER') ? 'success' : 'warning'}
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(['BEFORE', 'PROCESS', 'AFTER'] as PhotoType[]).map((pt) => (
                  <label
                    key={pt}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
                  >
                    <Camera className="h-3.5 w-3.5 text-[var(--primary)]" />
                    <span>{completeUploading ? 'Mengunggah...' : `Unggah ${PHOTO_TYPE_LABELS[pt]}`}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={completeUploading}
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) void handleModalPhotoUpload(completeModalTask.id, pt, files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                ))}
              </div>

              {modalPhotos.length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {modalPhotos.map((ph) => (
                    <button
                      key={ph.id}
                      type="button"
                      onClick={() =>
                        setLightbox({
                          url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                          photoId: ph.photoId ?? ph.id,
                          recordId: ph.id,
                          entityKind: 'WORK_PHOTO',
                          uploadedById: ph.uploadedById,
                          thumbnailUrl: ph.thumbnailUrl,
                          mediumUrl: ph.mediumUrl,
                          originalUrl: ph.originalUrl,
                          driveFileId: ph.driveFileId,
                          caption: `${completeModalTask.shoeCode} · ${PHOTO_TYPE_LABELS[ph.photoType] ?? ph.photoType}`,
                        })
                      }
                      aria-label={`Lihat foto ${PHOTO_TYPE_LABELS[ph.photoType] ?? ph.photoType} layar penuh`}
                      className="group relative aspect-square cursor-zoom-in overflow-hidden rounded-lg border border-[var(--border-default)]"
                    >
                      <SmartMediaImage
                        photoId={ph.photoId ?? ph.id}
                        src={ph.imageDataUrl}
                        thumbnailUrl={ph.thumbnailUrl}
                        mediumUrl={ph.mediumUrl}
                        originalUrl={ph.originalUrl}
                        driveFileId={ph.driveFileId}
                        variant="MEDIUM"
                        uploadStatus={ph.uploadStatus}
                        alt={ph.photoType}
                        className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                      />
                      <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 text-[9px] font-bold text-white">
                        {ph.photoType}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                Hasil Pekerjaan & Catatan Teknisi <span className="text-[var(--error)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={completeNotes}
                onChange={(e) => setCompleteNotes(e.target.value)}
                placeholder="Tuliskan hasil pengerjaan, material/catatan khusus, atau kendala yang ditemukan..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>

            {!completeModalTask.requireQc && (
              <div className="flex items-start gap-2 rounded-xl border border-[var(--info)]/30 bg-[var(--info-bg)] p-2.5 text-[11px] text-[var(--info)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>Tahap ini otomatis disetujui (Auto-QC SOP) dan langsung membuka antrean tahap berikutnya.</span>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                onClick={() => setCompleteModalTask(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyAssignmentId === completeModalTask.id || completeUploading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-4 py-2 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busyAssignmentId === completeModalTask.id
                  ? 'Mengirim...'
                  : completeModalTask.requireQc
                    ? 'Kirim ke Antrean QC'
                    : 'Selesaikan Tahapan'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Technician Hold Request Modal */}
      <ModalDialog
        open={Boolean(holdTargetShoe)}
        onClose={() => setHoldTargetShoe(null)}
        title={`Ajukan Hold Pekerjaan • ${holdTargetShoe?.queueCode || holdTargetShoe?.shoeCode || ''}`}
        subtitle="Pengajuan Hold menunggu persetujuan Owner / Admin di Production Control Center."
        maxWidthClass="max-w-md"
      >
        {holdTargetShoe && (
          <form onSubmit={(e) => void handleHoldRequestSubmit(e)} className="space-y-3">
            <div className="rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="font-bold">
                {holdTargetShoe.brand} {holdTargetShoe.model} ({holdTargetShoe.shoeCode})
              </div>
              <div className="text-[var(--text-secondary)]">
                Layanan: {holdTargetShoe.serviceName} • Target: {formatDateTime(holdTargetShoe.deadlineMillis)}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Pengajuan Hold *</label>
              <textarea
                rows={3}
                required
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder="Contoh: Lem masih menunggu curing / bahan kulit sedang dicek..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Estimasi Durasi Hold (Menit)</label>
              <NumericInput
                min={15}
                max={10080}
                emptyFallback={60}
                value={holdMinutes}
                onChange={setHoldMinutes}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHoldTargetShoe(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--warning)] px-4 py-2 text-xs font-bold text-[#0F172A]"
              >
                Kirim Pengajuan Hold
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Pair Inventory Usage Modal */}
      <ModalDialog
        open={Boolean(usageTargetShoe)}
        onClose={() => setUsageTargetShoe(null)}
        title={`Pemakaian Bahan per Pasang • ${usageTargetShoe?.queueCode || usageTargetShoe?.shoeCode || ''}`}
        subtitle="Stok terpotong sekali saat RESERVED/ISSUED/CONSUMED; dapat dikembalikan jika RETURNED/REVERSED."
        maxWidthClass="max-w-lg"
      >
        {usageTargetShoe && (
          <div className="space-y-4">
            <form onSubmit={(e) => void handleAddUsageSubmit(e)} className="space-y-3 rounded-xl bg-[var(--surface-secondary)] p-3.5 text-xs">
              <div className="font-bold">Catat Pemakaian Bahan Baru</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold">Material Persediaan</label>
                  <select
                    value={usageItemId}
                    onChange={(e) => setUsageItemId(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  >
                    {state.inventoryItems
                      .filter((i) => i.active)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} (Stok: {item.currentStock} {item.unit} • {formatRupiah(item.unitCostRp)})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Jumlah</label>
                  <NumericInput
                    min={0.1}
                    allowDecimal
                    emptyFallback={1}
                    value={usageQty}
                    onChange={setUsageQty}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Status Konsumsi</label>
                  <select
                    value={usageStatus}
                    onChange={(e) => setUsageStatus(e.target.value as PairInventoryUsageStatus)}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  >
                    <option value="CONSUMED">Langsung Terpakai (HPP)</option>
                    <option value="ISSUED">Dikeluarkan ke Meja</option>
                    <option value="RESERVED">Reservasi Stok</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    value={usageNotes}
                    onChange={(e) => setUsageNotes(e.target.value)}
                    placeholder="Catatan pemakaian bahan (opsional)..."
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                >
                  Simpan Pemakaian Bahan
                </button>
              </div>
            </form>

            <div className="space-y-2">
              <div className="text-xs font-bold">Riwayat Bahan Pasang Ini ({usageTargetRecords.length})</div>
              {usageTargetRecords.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] py-4 text-center text-xs text-[var(--text-muted)]">
                  Belum ada pemakaian bahan khusus untuk pasang ini.
                </div>
              ) : (
                usageTargetRecords.map((u) => (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold">{u.inventoryItemName}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Qty: {u.quantityUsed} {u.unit} • HPP: {formatRupiah(u.totalCostRp)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge
                        label={PAIR_INVENTORY_USAGE_LABELS[u.status]}
                        tone={u.status === 'CONSUMED' ? 'success' : u.status === 'RETURNED' || u.status === 'REVERSED' ? 'neutral' : 'info'}
                      />
                      {u.status !== 'CONSUMED' && u.status !== 'RETURNED' && u.status !== 'REVERSED' && (
                        <button
                          type="button"
                          onClick={() => void updatePairInventoryUsageStatus({ usageId: u.id, status: 'CONSUMED' })}
                          className="rounded-lg border border-[var(--success)]/40 bg-[var(--success-bg)] px-2 py-1 text-[10px] font-bold text-[var(--success)]"
                        >
                          Pakai
                        </button>
                      )}
                      {u.status !== 'RETURNED' && u.status !== 'REVERSED' && (
                        <button
                          type="button"
                          onClick={() => void updatePairInventoryUsageStatus({ usageId: u.id, status: 'RETURNED' })}
                          className="rounded-lg border border-[var(--error)]/40 px-2 py-1 text-[10px] font-bold text-[var(--error)]"
                        >
                          Retur Stok
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={Boolean(photoTargetShoe)}
        onClose={() => setPhotoTargetShoe(null)}
        title={`Foto Sepatu · ${photoTargetShoe?.shoeCode ?? ''}`}
        subtitle={
          photoTargetShoe
            ? `${photoTargetShoe.brand} ${photoTargetShoe.model ?? ''} · Semua peran workshop dapat melihat & menambah foto`
            : ''
        }
        maxWidthClass="max-w-lg"
      >
        {photoTargetShoe && (() => {
          const ordPhotos = (orderPhotosByOrderId.get(photoTargetShoe.orderId) ?? []).filter(
            (p) => p.shoeId === photoTargetShoe.id || !p.shoeId
          );
          const wrkPhotos = workPhotosByShoeId.get(photoTargetShoe.id) ?? [];
          const total = ordPhotos.length + wrkPhotos.length;
          const shoeGallery: LightboxGalleryItem[] = [
            ...ordPhotos.map((ph) => ({
              url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
              photoId: ph.photoId ?? ph.id,
              recordId: ph.id,
              entityKind: 'ORDER_PHOTO' as const,
              uploadedById: ph.uploadedById,
              thumbnailUrl: ph.thumbnailUrl,
              mediumUrl: ph.mediumUrl,
              originalUrl: ph.originalUrl,
              driveFileId: ph.driveFileId,
              caption: `${photoTargetShoe.shoeCode} · ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}${ph.uploadedByName ? ` • oleh ${ph.uploadedByName}` : ''}`,
            })),
            ...wrkPhotos.map((wp) => ({
              url: wp.originalUrl || wp.mediumUrl || wp.thumbnailUrl || wp.imageDataUrl,
              photoId: wp.photoId ?? wp.id,
              recordId: wp.id,
              entityKind: 'WORK_PHOTO' as const,
              uploadedById: wp.uploadedById,
              thumbnailUrl: wp.thumbnailUrl,
              mediumUrl: wp.mediumUrl,
              originalUrl: wp.originalUrl,
              driveFileId: wp.driveFileId,
              caption: `${photoTargetShoe.shoeCode} · ${wp.photoType}${wp.uploadedByName ? ` • oleh ${wp.uploadedByName}` : ''}`,
            })),
          ];
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
                <select
                  value={shoePhotoDocType}
                  onChange={(e) => setShoePhotoDocType(e.target.value as OrderPhotoDocType)}
                  aria-label="Kategori Foto Sepatu"
                  className="min-h-[38px] flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-semibold outline-none"
                >
                  <option value="INITIAL_CONDITION">Foto Awal</option>
                  <option value="DAMAGE_DETAIL">Foto Kerusakan</option>
                  <option value="PROCESS">Foto Proses</option>
                  <option value="FINAL_RESULT">Foto Hasil</option>
                </select>
                <label
                  className={`inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] ${
                    shoePhotoUploading ? 'pointer-events-none opacity-60' : ''
                  }`}
                >
                  <Camera className="h-4 w-4" />
                  <span>{shoePhotoUploading ? 'Mengunggah...' : 'Tambah Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={shoePhotoUploading}
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length > 0) {
                        void handleShoeQuickPhotoUpload(photoTargetShoe, shoePhotoDocType, files);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {total === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-default)] py-8 text-center text-[11px] text-[var(--text-muted)]">
                  Belum ada foto untuk sepatu ini. Pilih kategori lalu tekan &ldquo;Tambah Foto&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {ordPhotos.map((ph, idx) => (
                    <div
                      key={`mop_${ph.id}`}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            ...shoeGallery[idx],
                            gallery: shoeGallery,
                            galleryIndex: idx,
                          })
                        }
                        className="block h-full w-full cursor-zoom-in"
                      >
                        <SmartMediaImage
                          photoId={ph.photoId ?? ph.id}
                          src={ph.imageDataUrl}
                          thumbnailUrl={ph.thumbnailUrl}
                          mediumUrl={ph.mediumUrl}
                          originalUrl={ph.originalUrl}
                          driveFileId={ph.driveFileId}
                          variant="MEDIUM"
                          uploadStatus={ph.uploadStatus}
                          alt={ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? 'Foto Sepatu'}
                          className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                        />
                      </button>
                      {canDeletePhoto(ph.uploadedById) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeletePhoto({
                              entityKind: 'ORDER_PHOTO',
                              recordId: ph.id,
                              photoId: ph.photoId ?? ph.id,
                              label: `${photoTargetShoe.shoeCode} · ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}`,
                            });
                          }}
                          aria-label="Hapus foto"
                          title="Hapus foto"
                          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span className="pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold text-white">
                        {ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}
                      </span>
                    </div>
                  ))}
                  {wrkPhotos.map((wp, idx) => (
                    <div
                      key={`mwp_${wp.id}`}
                      className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const gIdx = ordPhotos.length + idx;
                          setLightbox({
                            ...shoeGallery[gIdx],
                            gallery: shoeGallery,
                            galleryIndex: gIdx,
                          });
                        }}
                        className="block h-full w-full cursor-zoom-in"
                      >
                        <SmartMediaImage
                          photoId={wp.photoId ?? wp.id}
                          src={wp.imageDataUrl}
                          thumbnailUrl={wp.thumbnailUrl}
                          mediumUrl={wp.mediumUrl}
                          originalUrl={wp.originalUrl}
                          driveFileId={wp.driveFileId}
                          variant="MEDIUM"
                          uploadStatus={wp.uploadStatus}
                          alt={wp.photoType}
                          className="h-full w-full object-cover transition-transform duration-150 group-hover:scale-105"
                        />
                      </button>
                      {canDeletePhoto(wp.uploadedById) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeletePhoto({
                              entityKind: 'WORK_PHOTO',
                              recordId: wp.id,
                              photoId: wp.photoId ?? wp.id,
                              label: `${photoTargetShoe.shoeCode} · ${wp.photoType}`,
                            });
                          }}
                          aria-label="Hapus foto"
                          title="Hapus foto"
                          className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <span className="pointer-events-none absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/75 px-1 py-0.5 text-[9px] font-bold text-white">
                        {wp.photoType}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </ModalDialog>

      <ModalDialog
        open={Boolean(confirmDeletePhoto)}
        onClose={() => {
          if (!deletingPhoto) setConfirmDeletePhoto(null);
        }}
        title="Hapus Foto?"
        subtitle={confirmDeletePhoto?.label ?? ''}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            Foto ini akan dihapus dari Web, Android, dan semua perangkat terhubung. Tindakan ini tidak dapat dibatalkan.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deletingPhoto}
              onClick={() => setConfirmDeletePhoto(null)}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2 font-semibold text-[var(--text-primary)] disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deletingPhoto}
              onClick={() => void handleConfirmDeletePhoto()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingPhoto ? 'Menghapus...' : 'Ya, Hapus'}
            </button>
          </div>
        </div>
      </ModalDialog>

      <ShoeQrCodeModal shoe={qrShoe} onClose={() => setQrShoe(null)} printerSettings={state.printerSettings} />
      <FullScreenPhotoModal
        imageUrl={lightbox?.url ?? null}
        photoId={lightbox?.photoId}
        thumbnailUrl={lightbox?.thumbnailUrl}
        mediumUrl={lightbox?.mediumUrl}
        originalUrl={lightbox?.originalUrl}
        driveFileId={lightbox?.driveFileId}
        caption={lightbox?.caption}
        gallery={lightbox?.gallery}
        activeIndex={lightbox?.galleryIndex}
        onNavigate={(nextIdx) =>
          setLightbox((prev) =>
            prev?.gallery && prev.gallery[nextIdx]
              ? { ...prev.gallery[nextIdx], gallery: prev.gallery, galleryIndex: nextIdx }
              : prev
          )
        }
        canDelete={Boolean(lightbox && (lightbox.recordId || lightbox.photoId) && canDeletePhoto(lightbox.uploadedById))}
        onDelete={
          lightbox && (lightbox.recordId || lightbox.photoId)
            ? async () => {
                const res = await deletePhoto({
                  entityKind: lightbox.entityKind ?? undefined,
                  recordId: lightbox.recordId ?? undefined,
                  photoId: lightbox.photoId ?? undefined,
                });
                return res.ok;
              }
            : undefined
        }
        onClose={() => setLightbox(null)}
      />

      {/* Owner Queue Unlock Modal */}
      <ModalDialog
        open={Boolean(ownerUnlockTarget)}
        onClose={() => setOwnerUnlockTarget(null)}
        title={`Buka Kunci Pengerjaan Antrean · ${ownerUnlockTarget?.shoeCode ?? ''}`}
        subtitle={
          ownerUnlockTarget
            ? `Hak Khusus Owner · Tahap ${ownerUnlockTarget.stageName} (${ASSIGNMENT_STATUS_LABELS[ownerUnlockTarget.status]})`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {ownerUnlockTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusyAssignmentId(ownerUnlockTarget.id);
              try {
                const res = await ownerUnlockQueueTask({
                  assignmentId: ownerUnlockTarget.id,
                  reason: ownerUnlockReason.trim() || undefined,
                });
                if (res.ok) {
                  setOwnerUnlockTarget(null);
                  setOwnerUnlockReason('');
                }
              } finally {
                setBusyAssignmentId(null);
              }
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--brand-gold)]/10 p-3 text-xs text-[var(--text-primary)]">
              Membuka kunci antrean akan mengaktifkan tahap <strong>{ownerUnlockTarget.stageName}</strong> ke status{' '}
              <strong>Siap Diambil</strong> sehingga teknisi dapat langsung mengambil dan mengerjakan tanpa terblokir batas antrean atau urutan tahap sebelumnya.
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Catatan / Alasan Owner (Opsional)</label>
              <textarea
                rows={3}
                value={ownerUnlockReason}
                onChange={(e) => setOwnerUnlockReason(e.target.value)}
                placeholder="Contoh: Prioritas pelanggan VIP / teknisi siap paralel."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOwnerUnlockTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyAssignmentId === ownerUnlockTarget.id}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5C744] px-4 py-2 text-xs font-extrabold text-[#031827] hover:bg-[#E7B83F] disabled:opacity-50"
              >
                <LockOpen className="h-3.5 w-3.5" />
                {busyAssignmentId === ownerUnlockTarget.id ? 'Membuka Kunci...' : 'Konfirmasi Buka Kunci'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Batal Klaim Modal */}
      <ModalDialog
        open={Boolean(unclaimTarget)}
        onClose={() => {
          if (busyAssignmentId === unclaimTarget?.id) return;
          setUnclaimTarget(null);
          setUnclaimReason('');
        }}
        title="Batalkan Klaim Antrean"
        subtitle={
          unclaimTarget
            ? `${unclaimTarget.shoeCode} · ${unclaimTarget.stageName} (${unclaimTarget.serviceName})`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {unclaimTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busyAssignmentId) return;
              setBusyAssignmentId(unclaimTarget.id);
              try {
                const res = await unclaimAssignment(unclaimTarget.id, unclaimReason.trim() || undefined);
                if (res.ok) {
                  setUnclaimTarget(null);
                  setUnclaimReason('');
                }
              } finally {
                setBusyAssignmentId(null);
              }
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] p-3 text-xs text-[var(--error)]">
              Klaim tahap <strong>{unclaimTarget.stageName}</strong> akan dilepas dan kembali ke status{' '}
              <strong>Siap Diambil</strong> pada antrean produksi.
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Pembatalan (Opsional)</label>
              <textarea
                rows={2}
                value={unclaimReason}
                onChange={(e) => setUnclaimReason(e.target.value)}
                placeholder="Contoh: Salah pencet / salah ambil pair."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setUnclaimTarget(null);
                  setUnclaimReason('');
                }}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Kembali
              </button>
              <button
                type="submit"
                disabled={busyAssignmentId === unclaimTarget.id}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--error)] px-4 py-2 text-xs font-extrabold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Undo2 className="h-3.5 w-3.5" />
                {busyAssignmentId === unclaimTarget.id ? 'Membatalkan...' : 'Ya, Batal Klaim'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
