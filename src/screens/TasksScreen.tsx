import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageCircle,
  Package,
  PauseCircle,
  Play,
  QrCode,
  Send,
  Trash2,
  Undo2,
  UserCog,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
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
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { SmartMediaImage } from '../components/SmartMediaImage';
import { useReShoes } from '../store/ReShoesContext';
import {
  ORDER_PHOTO_DOC_TYPE_LABELS,
  Order,
  OrderPhoto,
  PAIR_INVENTORY_USAGE_LABELS,
  PHOTO_TYPE_LABELS,
  PairInventoryUsageStatus,
  PhotoType,
  Shoe,
  WorkAssignment,
  WorkPhoto,
} from '../types/models';
import {
  buildStageWhatsAppMessage,
  buildWaMeUrl,
  formatLiveCountdown,
  formatRupiah,
  getDeadlineCardTheme,
  mapStageToWhatsAppTemplateKey,
  normalizePhoneNumber,
} from '../utils/formatters';

export const TasksScreen: React.FC = () => {
  const {
    state,
    activeMember,
    activeTechnician,
    isManager,
    startAssignment,
    unclaimAssignment,
    stageAndUploadWorkPhoto,
    deletePhoto,
    submitToQc,
    reassignAssignment,
    requestHold,
    addPairInventoryUsage,
    updatePairInventoryUsageStatus,
    recordWhatsAppLog,
    showToast,
  } = useReShoes();

  const [scopeFilter, setScopeFilter] = useState<'ACTIVE' | 'REWORK' | 'ALL'>('ACTIVE');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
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
  const [reassignTarget, setReassignTarget] = useState<WorkAssignment | null>(null);
  const [unclaimTarget, setUnclaimTarget] = useState<WorkAssignment | null>(null);
  const [unclaimReason, setUnclaimReason] = useState('');
  const [waModalTask, setWaModalTask] = useState<WorkAssignment | null>(null);
  const [waDraftBody, setWaDraftBody] = useState('');
  const [holdTargetShoe, setHoldTargetShoe] = useState<Shoe | null>(null);
  const [holdReason, setHoldReason] = useState('');
  const [holdMinutes, setHoldMinutes] = useState(120);
  const [usageTargetShoe, setUsageTargetShoe] = useState<Shoe | null>(null);
  const [usageItemId, setUsageItemId] = useState('');
  const [usageQty, setUsageQty] = useState(1);
  const [usageStatus, setUsageStatus] = useState<PairInventoryUsageStatus>('CONSUMED');
  const [usageNotes, setUsageNotes] = useState('');
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [uploadingPhotoKey, setUploadingPhotoKey] = useState<string | null>(null);
  const [taskPagination, setTaskPagination] = useState<{ key: string; page: number }>({ key: '', page: 1 });
  const [taskPageSize, setTaskPageSize] = useState(4);
  const activeTaskPage = taskPagination.key === scopeFilter ? taskPagination.page : 1;
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNowTick(Date.now());
    }, 30_000);
    return () => clearInterval(t);
  }, []);

  const shoesById = useMemo(() => {
    const map = new Map<string, Shoe>();
    state.shoes.forEach((s) => map.set(s.id, s));
    return map;
  }, [state.shoes]);

  const ordersById = useMemo(() => {
    const map = new Map<string, Order>();
    state.orders.forEach((o) => map.set(o.id, o));
    return map;
  }, [state.orders]);

  const workPhotosByAssignmentId = useMemo(() => {
    const map = new Map<string, WorkPhoto[]>();
    state.workPhotos.forEach((p) => {
      const list = map.get(p.assignmentId) ?? [];
      list.push(p);
      map.set(p.assignmentId, list);
    });
    return map;
  }, [state.workPhotos]);

  const workPhotosByShoeId = useMemo(() => {
    const map = new Map<string, WorkPhoto[]>();
    state.workPhotos.forEach((p) => {
      if (!p.shoeId) return;
      const list = map.get(p.shoeId) ?? [];
      list.push(p);
      map.set(p.shoeId, list);
    });
    return map;
  }, [state.workPhotos]);

  const orderPhotosByOrderId = useMemo(() => {
    const map = new Map<string, OrderPhoto[]>();
    state.orderPhotos.forEach((p) => {
      const list = map.get(p.orderId) ?? [];
      list.push(p);
      map.set(p.orderId, list);
    });
    return map;
  }, [state.orderPhotos]);

  const reworkCount = useMemo(
    () => state.assignments.filter((a) => !a.archived && a.status === 'REWORK').length,
    [state.assignments]
  );

  const myTasks = useMemo(() => {
    return state.assignments.filter((a) => {
      if (a.archived) return false;
      const isMine = isManager || !activeTechnician || a.technicianId === activeTechnician.id;
      if (!isMine) return false;
      if (scopeFilter === 'REWORK') return a.status === 'REWORK';
      if (scopeFilter === 'ACTIVE') return a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK';
      return a.status !== 'LOCKED' && a.status !== 'WAITING' && a.status !== 'READY';
    });
  }, [state.assignments, isManager, activeTechnician, scopeFilter]);

  const handlePhotoUpload = async (assignmentId: string, photoType: PhotoType, files: File[]) => {
    if (files.length === 0) return;
    const key = `${assignmentId}:${photoType}`;
    if (uploadingPhotoKey) return;
    setUploadingPhotoKey(key);
    try {
      const asg = state.assignments.find((a) => a.id === assignmentId);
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
      showToast(err instanceof Error ? err.message : 'Gagal memproses gambar.', 'error');
    } finally {
      setUploadingPhotoKey((prev) => (prev === key ? null : prev));
    }
  };

  const handleStartTask = async (assignmentId: string) => {
    const key = `start:${assignmentId}`;
    if (busyActionKey) return;
    setBusyActionKey(key);
    try {
      await startAssignment(assignmentId);
    } finally {
      setBusyActionKey((prev) => (prev === key ? null : prev));
    }
  };

  const handleCompleteTask = async (assignmentId: string, notes: string) => {
    const key = `complete:${assignmentId}`;
    if (busyActionKey) return;
    setBusyActionKey(key);
    try {
      await submitToQc(assignmentId, notes);
    } finally {
      setBusyActionKey((prev) => (prev === key ? null : prev));
    }
  };

  const handleConfirmUnclaim = async () => {
    if (!unclaimTarget || busyActionKey) return;
    const key = `unclaim:${unclaimTarget.id}`;
    setBusyActionKey(key);
    try {
      const res = await unclaimAssignment(unclaimTarget.id, unclaimReason.trim() || undefined);
      if (res.ok) {
        setUnclaimTarget(null);
        setUnclaimReason('');
      }
    } finally {
      setBusyActionKey((prev) => (prev === key ? null : prev));
    }
  };

  const openWaNotification = (asg: WorkAssignment) => {
    const order = ordersById.get(asg.orderId);
    const shoe = shoesById.get(asg.shoeId);
    if (!order || !shoe) return;
    const key = mapStageToWhatsAppTemplateKey(asg.stageCode, asg.stageName, false);
    const tpl =
      state.whatsappTemplates.find((t) => t.templateKey === key) ?? state.whatsappTemplates[0];
    setWaDraftBody(buildStageWhatsAppMessage(order, shoe, asg.stageName, tpl));
    setWaModalTask(asg);
  };

  const waOrder = waModalTask ? (ordersById.get(waModalTask.orderId) ?? null) : null;
  const waNormalizedPhone = normalizePhoneNumber(waOrder?.customerPhone);

  return (
    <div className="space-y-3">
      <SectionHeader
        title={isManager ? 'Monitor Tugas Workshop' : 'Tugas Aktif Saya'}
        subtitle="Kerjakan tahap, unggah foto BEFORE/PROSES/AFTER, lalu kirim ke Quality Control"
      />

      <CompactTabBar
        ariaLabel="Filter status tugas"
        activeTab={scopeFilter}
        onChange={setScopeFilter}
        tabs={[
          { id: 'ACTIVE', label: 'Sedang Dikerjakan', count: myTasks.length },
          { id: 'REWORK', label: 'Rework', count: reworkCount },
          { id: 'ALL', label: 'Semua Riwayat Tugas' },
        ]}
      />

      {myTasks.length === 0 ? (
        <EmptyStateCard
          icon={<ClipboardList className="h-6 w-6" />}
          title="Belum Ada Tugas Aktif"
          subtitle="Ambil tahap pekerjaan dari menu Waiting List untuk mulai mengerjakan sepatu."
        />
      ) : (
        <div className="space-y-3">
          {(() => {
            const totalPages = Math.max(1, Math.ceil(myTasks.length / taskPageSize));
            const safePage = Math.min(Math.max(1, activeTaskPage), totalPages);
            const start = (safePage - 1) * taskPageSize;
            return myTasks.slice(start, start + taskPageSize);
          })().map((asg) => {
            const shoe = shoesById.get(asg.shoeId) ?? null;
            const photos = workPhotosByAssignmentId.get(asg.id) ?? [];
            const shoeOrderPhotos = (orderPhotosByOrderId.get(asg.orderId) ?? []).filter(
              (p) => p.shoeId === asg.shoeId || !p.shoeId
            );
            const otherStagePhotos = (workPhotosByShoeId.get(asg.shoeId) ?? []).filter(
              (p) => p.assignmentId !== asg.id
            );
            const refPhotosCount = shoeOrderPhotos.length + otherStagePhotos.length;
            const taskShoeGallery: LightboxGalleryItem[] = [
              ...photos.map((ph) => ({
                url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                photoId: ph.photoId ?? ph.id,
                recordId: ph.id,
                entityKind: 'WORK_PHOTO' as const,
                uploadedById: ph.uploadedById,
                thumbnailUrl: ph.thumbnailUrl,
                mediumUrl: ph.mediumUrl,
                originalUrl: ph.originalUrl,
                driveFileId: ph.driveFileId,
                caption: `${ph.photoType} • ${ph.shoeCode}`,
              })),
              ...shoeOrderPhotos.map((ph) => ({
                url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                photoId: ph.photoId ?? ph.id,
                recordId: ph.id,
                entityKind: 'ORDER_PHOTO' as const,
                uploadedById: ph.uploadedById,
                thumbnailUrl: ph.thumbnailUrl,
                mediumUrl: ph.mediumUrl,
                originalUrl: ph.originalUrl,
                driveFileId: ph.driveFileId,
                caption: `${asg.shoeCode} • ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}${ph.uploadedByName ? ` • oleh ${ph.uploadedByName}` : ''}`,
              })),
              ...otherStagePhotos.map((ph) => ({
                url: ph.originalUrl || ph.mediumUrl || ph.thumbnailUrl || ph.imageDataUrl,
                photoId: ph.photoId ?? ph.id,
                recordId: ph.id,
                entityKind: 'WORK_PHOTO' as const,
                uploadedById: ph.uploadedById,
                thumbnailUrl: ph.thumbnailUrl,
                mediumUrl: ph.mediumUrl,
                originalUrl: ph.originalUrl,
                driveFileId: ph.driveFileId,
                caption: `${asg.shoeCode} • ${ph.photoType}${ph.uploadedByName ? ` • oleh ${ph.uploadedByName}` : ''}`,
              })),
            ];
            const hasBefore = photos.some((p) => p.photoType === 'BEFORE');
            const hasProcess = photos.some((p) => p.photoType === 'PROCESS');
            const hasAfter = photos.some((p) => p.photoType === 'AFTER');
            const badge = getStatusToneAndLabel(asg.status);
            const noteValue = notesDraft[asg.id] ?? asg.workNotes ?? '';
            const deadlineInfo = shoe
              ? formatLiveCountdown(
                  shoe.deadlineMillis,
                  nowTick,
                  shoe.queueStatus,
                  state.settings.deadlineWarningHours,
                  state.settings.deadlineCriticalHours,
                  shoe.status === 'COMPLETED',
                  state.settings.slaIncludeHoldTime,
                  state.settings.deadlineNearHours
                )
              : null;
            const cardTheme = deadlineInfo
              ? getDeadlineCardTheme(deadlineInfo.urgency, shoe?.status === 'COMPLETED')
              : null;

            return (
              <ReShoesCard
                key={asg.id}
                className={`perf-card relative space-y-4 overflow-hidden ${cardTheme ? `border-2 pl-5 ${cardTheme.cardClass}` : ''}`}
              >
                {cardTheme && (
                  <div className={`absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`} />
                )}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {shoe?.queueCode && <StatusBadge label={shoe.queueCode} tone="gold" />}
                      <span className="font-mono-num text-sm font-extrabold">{asg.shoeCode}</span>
                      <StatusBadge label={asg.stageName} tone="purple" />
                      <StatusBadge label={badge.label} tone={badge.tone} />
                      <TransitionFlagDot active={Boolean(shoe?.stageTransitionFlag)} />
                      {shoe && (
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
                      )}
                      {asg.reworkCount > 0 && (
                        <StatusBadge label={`Rework #${asg.reworkCount}`} tone="error" />
                      )}
                    </div>
                    <div className="mt-1 text-xs font-semibold">
                      {asg.shoeSummary || asg.serviceName} • {asg.orderNumber}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Teknisi: <span className="font-semibold">{asg.technicianName || '-'}</span> • Upah{' '}
                      <span className="font-mono-num font-bold text-[var(--success)]">
                        {formatRupiah(asg.wageSnapshotRp)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {shoe && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setUsageTargetShoe(shoe);
                            setUsageItemId(state.inventoryItems.find((i) => i.active)?.id ?? '');
                            setUsageQty(1);
                            setUsageStatus('CONSUMED');
                            setUsageNotes('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <Package className="h-3.5 w-3.5 text-[var(--info)]" />
                          Bahan
                        </button>
                        {shoe.queueStatus !== 'HOLD' && shoe.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setHoldTargetShoe(shoe);
                              setHoldReason('');
                              setHoldMinutes(120);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--warning)]"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            Ajukan Hold
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setQrShoe(shoe)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </button>
                      </>
                    )}
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => setReassignTarget(asg)}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                      >
                        <UserCog className="h-3.5 w-3.5" />
                        Alihkan
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openWaNotification(asg)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--success)]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Update WA
                    </button>
                  </div>
                </div>

                {asg.qcRejectionReason && (
                  <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] p-3 text-xs text-[var(--error)]">
                    <span className="font-bold">Catatan Rework QC: </span>
                    {asg.qcRejectionReason}
                  </div>
                )}

                {/* Photo Requirement Badges & Uploaders */}
                <div className="space-y-2 rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold">Dokumentasi Foto Tahap ({photos.length})</span>
                    <div className="flex flex-wrap gap-1.5">
                      {asg.requirePhotoBefore && (
                        <StatusBadge
                          label={hasBefore ? 'Before ✓' : 'Wajib Before'}
                          tone={hasBefore ? 'success' : 'warning'}
                        />
                      )}
                      {asg.requirePhotoProcess && (
                        <StatusBadge
                          label={hasProcess ? 'Proses ✓' : 'Wajib Proses'}
                          tone={hasProcess ? 'success' : 'warning'}
                        />
                      )}
                      {asg.requirePhotoAfter && (
                        <StatusBadge
                          label={hasAfter ? 'After ✓' : 'Wajib After'}
                          tone={hasAfter ? 'success' : 'warning'}
                        />
                      )}
                    </div>
                  </div>

                  {!asg.archived && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(['BEFORE', 'PROCESS', 'AFTER'] as PhotoType[]).map((pt) => {
                        const uploadKey = `${asg.id}:${pt}`;
                        const isUploadingThis = uploadingPhotoKey === uploadKey;
                        const isUploadLocked = uploadingPhotoKey !== null;
                        return (
                          <label
                            key={pt}
                            className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold ${
                              isUploadLocked
                                ? 'cursor-not-allowed opacity-60'
                                : 'cursor-pointer hover:border-[var(--primary)]'
                            }`}
                          >
                            {isUploadingThis ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                            ) : (
                              <Camera className="h-3.5 w-3.5 text-[var(--primary)]" />
                            )}
                            <span>{isUploadingThis ? 'Mengunggah...' : `Tambah ${PHOTO_TYPE_LABELS[pt]}`}</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={isUploadLocked}
                              className="hidden"
                              onChange={(e) => {
                                const files = Array.from(e.target.files ?? []);
                                if (files.length > 0) void handlePhotoUpload(asg.id, pt, files);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {photos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-2 sm:grid-cols-6">
                      {photos.map((ph, idx) => (
                        <div
                          key={ph.id}
                          className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({
                                ...taskShoeGallery[idx],
                                gallery: taskShoeGallery,
                                galleryIndex: idx,
                              })
                            }
                            aria-label={`Lihat foto ${ph.photoType} layar penuh`}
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
                              alt={ph.photoType}
                              className="h-full w-full object-cover"
                            />
                          </button>
                          {canDeletePhoto(ph.uploadedById) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeletePhoto({
                                  entityKind: 'WORK_PHOTO',
                                  recordId: ph.id,
                                  photoId: ph.photoId ?? ph.id,
                                  label: `${ph.photoType} • ${ph.shoeCode}`,
                                });
                              }}
                              aria-label="Hapus foto"
                              title="Hapus foto"
                              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            {ph.photoType}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {refPhotosCount > 0 && (
                    <div className="mt-2 space-y-1.5 border-t border-[var(--divider-subtle)] pt-2">
                      <div className="text-[11px] font-bold text-[var(--text-secondary)]">
                        Foto Referensi Order & Tahap Lainnya ({refPhotosCount})
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {shoeOrderPhotos.map((ph, idx) => (
                          <div
                            key={`ordref_${ph.id}`}
                            className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const gIdx = photos.length + idx;
                                setLightbox({
                                  ...taskShoeGallery[gIdx],
                                  gallery: taskShoeGallery,
                                  galleryIndex: gIdx,
                                });
                              }}
                              aria-label={`Lihat foto order ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}`}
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
                                    label: `${asg.shoeCode} • ${ORDER_PHOTO_DOC_TYPE_LABELS[ph.docType] ?? ph.docType}`,
                                  });
                                }}
                                aria-label="Hapus foto"
                                title="Hapus foto"
                                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                              ORDER
                            </span>
                          </div>
                        ))}
                        {otherStagePhotos.map((ph, idx) => (
                          <div
                            key={`stgrep_${ph.id}`}
                            className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-default)]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const gIdx = photos.length + shoeOrderPhotos.length + idx;
                                setLightbox({
                                  ...taskShoeGallery[gIdx],
                                  gallery: taskShoeGallery,
                                  galleryIndex: gIdx,
                                });
                              }}
                              aria-label={`Lihat foto tahap sebelumnya ${ph.photoType}`}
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
                                alt={ph.photoType}
                                className="h-full w-full object-cover"
                              />
                            </button>
                            {canDeletePhoto(ph.uploadedById) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeletePhoto({
                                    entityKind: 'WORK_PHOTO',
                                    recordId: ph.id,
                                    photoId: ph.photoId ?? ph.id,
                                    label: `${asg.shoeCode} • ${ph.photoType}`,
                                  });
                                }}
                                aria-label="Hapus foto"
                                title="Hapus foto"
                                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-md bg-rose-600/90 text-white shadow-sm hover:bg-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                              {ph.photoType}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {(asg.status === 'CLAIMED' || asg.status === 'IN_PROGRESS' || asg.status === 'REWORK') && (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) => setNotesDraft((prev) => ({ ...prev, [asg.id]: e.target.value }))}
                      placeholder="Catatan teknis pengerjaan (opsional)..."
                      className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
                    />
                    <div className="flex flex-wrap gap-2">
                      {(asg.status === 'CLAIMED' || asg.status === 'IN_PROGRESS') && (
                        <button
                          type="button"
                          disabled={busyActionKey !== null}
                          onClick={() => {
                            setUnclaimTarget(asg);
                            setUnclaimReason('');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3.5 py-2 text-xs font-bold text-[var(--error)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Batal Klaim
                        </button>
                      )}
                      {asg.status === 'CLAIMED' && (
                        <button
                          type="button"
                          disabled={busyActionKey !== null}
                          onClick={() => {
                            void handleStartTask(asg.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--info)]/30 bg-[var(--info-bg)] px-3.5 py-2 text-xs font-bold text-[var(--info)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {busyActionKey === `start:${asg.id}` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          {busyActionKey === `start:${asg.id}` ? 'Memulai...' : 'Mulai Kerjakan'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyActionKey !== null}
                        onClick={() => {
                          void handleCompleteTask(asg.id, noteValue);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {busyActionKey === `complete:${asg.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : asg.requireQc ? (
                          <Send className="h-3.5 w-3.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {busyActionKey === `complete:${asg.id}`
                          ? 'Mengirim...'
                          : asg.requireQc
                            ? 'Kirim ke QC'
                            : 'Selesaikan Tahap'}
                      </button>
                    </div>
                  </div>
                )}
              </ReShoesCard>
            );
          })}
          <PaginationBar
            currentPage={Math.min(Math.max(1, activeTaskPage), Math.max(1, Math.ceil(myTasks.length / taskPageSize)))}
            totalItems={myTasks.length}
            pageSize={taskPageSize}
            onPageChange={(page) => setTaskPagination({ key: scopeFilter, page })}
            onPageSizeChange={(size) => {
              setTaskPageSize(size);
              setTaskPagination({ key: scopeFilter, page: 1 });
            }}
            pageSizeOptions={[4, 6, 10, 20]}
            itemLabel="tugas"
          />
        </div>
      )}

      <ShoeQrCodeModal
        shoe={qrShoe}
        printerSettings={state.printerSettings}
        onClose={() => setQrShoe(null)}
      />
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

      {/* Reassign Modal */}
      <ModalDialog
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title={`Alihkan Tahap ${reassignTarget?.stageName ?? ''}`}
        subtitle={reassignTarget ? `${reassignTarget.shoeCode} • ${reassignTarget.serviceName}` : ''}
        maxWidthClass="max-w-md"
      >
        {reassignTarget && (
          <div className="space-y-2">
            {state.technicians
              .filter((t) => t.active)
              .map((tech) => (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => {
                    void reassignAssignment(reassignTarget.id, tech.id);
                    setReassignTarget(null);
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--border-default)] p-3 text-left text-xs hover:border-[var(--primary)] hover:bg-[var(--surface-secondary)]"
                >
                  <div>
                    <div className="font-bold">{tech.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Keahlian: {tech.skills.join(', ')}
                    </div>
                  </div>
                  <StatusBadge label="Pilih" tone="info" />
                </button>
              ))}
          </div>
        )}
      </ModalDialog>

      {/* WhatsApp Update Modal */}
      <ModalDialog
        open={Boolean(waModalTask)}
        onClose={() => setWaModalTask(null)}
        title="Kirim Update Tahap via WhatsApp"
        subtitle={waOrder ? `${waOrder.orderNumber} • ${waOrder.customerName} (${waOrder.customerPhone || 'No. HP kosong'})` : ''}
      >
        {waModalTask && waOrder && (
          <div className="space-y-3">
            <textarea
              rows={7}
              value={waDraftBody}
              onChange={(e) => setWaDraftBody(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs outline-none focus:border-[var(--primary)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(waDraftBody);
                  showToast('Pesan disalin ke clipboard.', 'info');
                }}
                className="rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs font-semibold"
              >
                Salin Pesan
              </button>

              {waNormalizedPhone ? (
                <a
                  href={buildWaMeUrl(waNormalizedPhone, waDraftBody)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    recordWhatsAppLog({
                      eventKey: `${waModalTask.orderId}_${waModalTask.stageCode}`,
                      orderId: waModalTask.orderId,
                      orderNumber: waModalTask.orderNumber,
                      shoeId: waModalTask.shoeId,
                      stageCode: waModalTask.stageCode,
                      templateKey: mapStageToWhatsAppTemplateKey(waModalTask.stageCode, waModalTask.stageName, false),
                      recipientPhone: waNormalizedPhone,
                      messageBody: waDraftBody,
                      status: 'OPENED_IN_WHATSAPP',
                      isResend: false,
                    });
                    setWaModalTask(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-4 py-2 text-xs font-bold text-white hover:opacity-95"
                >
                  <MessageCircle className="h-4 w-4" />
                  Buka WhatsApp
                </a>
              ) : (
                <span className="text-xs font-semibold text-[var(--error)]">
                  Nomor WhatsApp pelanggan belum diisi / tidak valid.
                </span>
              )}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Hold Request Modal */}
      <ModalDialog
        open={Boolean(holdTargetShoe)}
        onClose={() => setHoldTargetShoe(null)}
        title={`Ajukan Hold • ${holdTargetShoe?.queueCode || holdTargetShoe?.shoeCode || ''}`}
        subtitle="Menunggu persetujuan Owner / Admin workshop."
        maxWidthClass="max-w-md"
      >
        {holdTargetShoe && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!holdReason.trim()) return;
              const res = await requestHold({
                shoeId: holdTargetShoe.id,
                reason: holdReason.trim(),
                requestedDurationMinutes: Math.max(15, holdMinutes),
              });
              if (res.ok) setHoldTargetShoe(null);
            }}
            className="space-y-3"
          >
            <textarea
              rows={3}
              required
              value={holdReason}
              onChange={(e) => setHoldReason(e.target.value)}
              placeholder="Tuliskan alasan permohonan hold..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs"
            />
            <NumericInput
              min={15}
              max={10080}
              emptyFallback={60}
              value={holdMinutes}
              onChange={setHoldMinutes}
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2">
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
        title={`Pemakaian Bahan • ${usageTargetShoe?.queueCode || usageTargetShoe?.shoeCode || ''}`}
        maxWidthClass="max-w-lg"
      >
        {usageTargetShoe && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <select
                value={usageItemId}
                onChange={(e) => setUsageItemId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
              >
                {state.inventoryItems
                  .filter((i) => i.active)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} (Stok: {item.currentStock} {item.unit})
                    </option>
                  ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <NumericInput
                  min={0.1}
                  allowDecimal
                  emptyFallback={1}
                  value={usageQty}
                  onChange={setUsageQty}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                />
                <select
                  value={usageStatus}
                  onChange={(e) => setUsageStatus(e.target.value as PairInventoryUsageStatus)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                >
                  <option value="CONSUMED">CONSUMED</option>
                  <option value="ISSUED">ISSUED</option>
                  <option value="RESERVED">RESERVED</option>
                </select>
              </div>
              <input
                type="text"
                value={usageNotes}
                onChange={(e) => setUsageNotes(e.target.value)}
                placeholder="Catatan pemakaian..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!usageItemId) return;
                  void addPairInventoryUsage({
                    shoeId: usageTargetShoe.id,
                    inventoryItemId: usageItemId,
                    quantityUsed: Math.max(0.1, usageQty),
                    status: usageStatus,
                    notes: usageNotes,
                  });
                }}
                className="w-full rounded-xl bg-[var(--primary)] py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                Catat Bahan
              </button>
            </div>
            <div className="space-y-1.5">
              {state.pairInventoryUsage
                .filter((u) => u.shoeId === usageTargetShoe.id)
                .map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold">{u.inventoryItemName}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {u.quantityUsed} {u.unit} • {formatRupiah(u.totalCostRp)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge label={PAIR_INVENTORY_USAGE_LABELS[u.status]} tone="info" />
                      {u.status !== 'RETURNED' && u.status !== 'REVERSED' && (
                        <button
                          type="button"
                          onClick={() => void updatePairInventoryUsageStatus({ usageId: u.id, status: 'RETURNED' })}
                          className="rounded-lg border border-[var(--error)]/40 px-2 py-1 text-[10px] font-bold text-[var(--error)]"
                        >
                          Retur
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Batal Klaim Confirmation Modal */}
      <ModalDialog
        open={Boolean(unclaimTarget)}
        onClose={() => {
          if (busyActionKey?.startsWith('unclaim:')) return;
          setUnclaimTarget(null);
          setUnclaimReason('');
        }}
        title="Batalkan Klaim Tahap"
        subtitle={
          unclaimTarget
            ? `${unclaimTarget.shoeCode} • ${unclaimTarget.stageName} (${unclaimTarget.orderNumber})`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {unclaimTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] p-3 text-xs text-[var(--error)]">
              Orderan akan dilepas dari tugas Anda dan dikembalikan ke antrean{' '}
              <strong>Siap Diambil</strong> sehingga bisa diklaim kembali oleh teknisi yang tepat.
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan (Opsional)</label>
              <input
                type="text"
                value={unclaimReason}
                onChange={(e) => setUnclaimReason(e.target.value)}
                placeholder="Contoh: Salah pencet / salah ambil sepatu"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyActionKey === `unclaim:${unclaimTarget.id}`}
                onClick={() => {
                  setUnclaimTarget(null);
                  setUnclaimReason('');
                }}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={busyActionKey === `unclaim:${unclaimTarget.id}`}
                onClick={() => void handleConfirmUnclaim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--error)] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60"
              >
                {busyActionKey === `unclaim:${unclaimTarget.id}` ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                {busyActionKey === `unclaim:${unclaimTarget.id}` ? 'Membatalkan...' : 'Ya, Batal Klaim'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
