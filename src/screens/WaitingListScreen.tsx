import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Camera, Clock, ListChecks, Loader2, PauseCircle, PlayCircle, Search, Wrench } from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  FilterChipRow,
  FullScreenPhotoModal,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
  TransitionFlagDot,
} from '../components/SharedComponents';
import { SmartMediaImage } from '../components/SmartMediaImage';
import { useReShoes } from '../store/ReShoesContext';
import { OrderPhoto, SERVICE_CODE_LABELS, ServiceCode, Shoe, WorkPhoto } from '../types/models';
import { formatDate, formatLiveCountdown, formatRupiah, getDeadlineCardTheme } from '../utils/formatters';

export const WaitingListScreen: React.FC = () => {
  const { state, activeMember, activeTechnician, isManager, claimAssignment, requestHold, deletePhoto, showToast } = useReShoes();
  const [wlTab, setWlTab] = useState<'QUEUE' | 'SUMMARY'>('QUEUE');
  const [skillFilter, setSkillFilter] = useState<'ALL' | ServiceCode>('ALL');
  const [search, setSearch] = useState('');
  const [wlPage, setWlPage] = useState(1);
  const [wlPageSize, setWlPageSize] = useState(6);
  const [holdTargetShoe, setHoldTargetShoe] = useState<Shoe | null>(null);
  const [holdReason, setHoldReason] = useState('');
  const [holdMinutes, setHoldMinutes] = useState(120);
  const [busyAssignmentId, setBusyAssignmentId] = useState<string | null>(null);
  const [submittingHold, setSubmittingHold] = useState(false);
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
  } | null>(null);
  const canDeletePhoto = (uploadedById?: string | null) =>
    isManager || !uploadedById || (Boolean(activeMember?.id) && uploadedById === activeMember?.id);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const shoesById = useMemo(() => {
    const map = new Map<string, Shoe>();
    state.shoes.forEach((s) => map.set(s.id, s));
    return map;
  }, [state.shoes]);

  const assignmentToShoeId = useMemo(() => {
    const map = new Map<string, string>();
    state.assignments.forEach((a) => map.set(a.id, a.shoeId));
    return map;
  }, [state.assignments]);

  const orderPhotosByOrderId = useMemo(() => {
    const map = new Map<string, OrderPhoto[]>();
    state.orderPhotos.forEach((p) => {
      const list = map.get(p.orderId);
      if (list) list.push(p);
      else map.set(p.orderId, [p]);
    });
    return map;
  }, [state.orderPhotos]);

  const workPhotosByShoeId = useMemo(() => {
    const map = new Map<string, WorkPhoto[]>();
    state.workPhotos.forEach((p) => {
      const sid = p.shoeId || assignmentToShoeId.get(p.assignmentId);
      if (!sid) return;
      const list = map.get(sid);
      if (list) list.push(p);
      else map.set(sid, [p]);
    });
    return map;
  }, [state.workPhotos, assignmentToShoeId]);

  const pendingHoldShoeIds = useMemo(() => {
    const ids = new Set<string>();
    state.holdRequests.forEach((hr) => {
      if (hr.status === 'PENDING') ids.add(hr.shoeId);
    });
    return ids;
  }, [state.holdRequests]);

  const waitingAssignments = useMemo(() => {
    const activeShoeIds = new Set<string>();
    state.shoes.forEach((s) => {
      if (!s.archived && s.status !== 'COMPLETED' && s.status !== 'ARCHIVED' && s.queueStatus !== 'COMPLETED') {
        activeShoeIds.add(s.id);
      }
    });
    return state.assignments
      .filter((a) => !a.archived && activeShoeIds.has(a.shoeId) && (a.status === 'READY' || a.status === 'WAITING'))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'READY' ? -1 : 1;
        const qa = a.queueNumber ?? 999999;
        const qb = b.queueNumber ?? 999999;
        if (qa !== qb) return qa - qb;
        return a.createdAt - b.createdAt;
      });
  }, [state.assignments, state.shoes]);

  const { stageBubbleCounts, skillCounts } = useMemo(() => {
    const stageMap = new Map<string, { stageName: string; total: number; transitionCount: number }>();
    const skills = new Map<ServiceCode, number>();
    waitingAssignments.forEach((a) => {
      const shoe = shoesById.get(a.shoeId);
      const existing = stageMap.get(a.stageName) ?? { stageName: a.stageName, total: 0, transitionCount: 0 };
      existing.total += 1;
      if (shoe?.stageTransitionFlag) existing.transitionCount += 1;
      stageMap.set(a.stageName, existing);
      skills.set(a.requiredSkill, (skills.get(a.requiredSkill) ?? 0) + 1);
    });
    return {
      stageBubbleCounts: Array.from(stageMap.values()).sort((a, b) => b.total - a.total),
      skillCounts: skills,
    };
  }, [waitingAssignments, shoesById]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return waitingAssignments.filter((a) => {
      if (skillFilter !== 'ALL' && a.requiredSkill !== skillFilter) return false;
      if (!q) return true;
      const shoe = shoesById.get(a.shoeId);
      return (
        a.shoeCode.toLowerCase().includes(q) ||
        (shoe?.queueCode ?? '').toLowerCase().includes(q) ||
        a.orderNumber.toLowerCase().includes(q) ||
        a.stageName.toLowerCase().includes(q) ||
        a.serviceName.toLowerCase().includes(q) ||
        (a.shoeSummary ?? '').toLowerCase().includes(q)
      );
    });
  }, [waitingAssignments, skillFilter, search, shoesById]);

  const myActiveCount = useMemo(() => {
    if (!activeTechnician) return 0;
    return state.assignments.filter(
      (a) =>
        a.technicianId === activeTechnician.id &&
        !a.archived &&
        (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK')
    ).length;
  }, [state.assignments, activeTechnician]);

  const maxCap = activeTechnician?.maxActiveTasks ?? state.settings.maxActiveTasksPerTech;

  const handleClaim = async (assignmentId: string) => {
    if (busyAssignmentId) return;
    setBusyAssignmentId(assignmentId);
    try {
      await claimAssignment(assignmentId);
    } finally {
      setBusyAssignmentId((prev) => (prev === assignmentId ? null : prev));
    }
  };

  const handleSubmitHoldRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingHold) return;
    if (!holdTargetShoe || !holdReason.trim()) {
      showToast('Alasan pengajuan hold wajib diisi.', 'warning');
      return;
    }
    setSubmittingHold(true);
    try {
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
    } finally {
      setSubmittingHold(false);
    }
  };

  const totalWlPages = Math.max(1, Math.ceil(filtered.length / wlPageSize));
  const safeWlPage = Math.min(Math.max(1, wlPage), totalWlPages);
  const paginatedFiltered = filtered.slice((safeWlPage - 1) * wlPageSize, safeWlPage * wlPageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Waiting List Produksi"
        subtitle="Hingga 5 pasang terbuka serentak per tahap, indikator deadline, dan pengajuan Hold"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label="Batas 5 Pasang Terbuka" tone="gold" />
            {activeTechnician ? (
              <StatusBadge
                label={`Kapasitas Anda: ${myActiveCount} / ${maxCap} aktif`}
                tone={myActiveCount >= maxCap ? 'error' : 'info'}
              />
            ) : null}
          </div>
        }
      />

      <CompactTabBar
        ariaLabel="Tab Waiting List"
        activeTab={wlTab}
        onChange={setWlTab}
        tabs={[
          { id: 'QUEUE', label: 'Antrean Siap Ambil', icon: <ListChecks className="h-3.5 w-3.5" />, count: filtered.length },
          { id: 'SUMMARY', label: 'Ringkasan Tahap & Warna', icon: <Bell className="h-3.5 w-3.5" />, count: stageBubbleCounts.length },
        ]}
      />

      {wlTab === 'SUMMARY' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-[11px]">
            <span className="font-bold text-[var(--text-secondary)]">Indikator Warna Card:</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-red-600/15 px-2 py-0.5 font-bold text-red-600 dark:text-red-400">
              <span className="h-2 w-2 rounded-full bg-red-600" /> Lewat Deadline
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-red-500/15 px-2 py-0.5 font-bold text-red-600 dark:text-red-400">
              <span className="h-2 w-2 rounded-full bg-red-500" /> Deadline (&le;{Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24))} hari)
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/15 px-2 py-0.5 font-bold text-orange-600 dark:text-orange-400">
              <span className="h-2 w-2 rounded-full bg-orange-500" /> Mendekati Deadline (&le;{Math.max(Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24)), Math.round((state.settings.deadlineNearHours ?? 72) / 24))} hari)
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-300">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Perhatian (&le;{Math.max(Math.max(Math.max(1, Math.round((state.settings.deadlineCriticalHours ?? 24) / 24)), Math.round((state.settings.deadlineNearHours ?? 72) / 24)), Math.round((state.settings.deadlineWarningHours ?? 120) / 24))} hari)
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 font-bold text-sky-700 dark:text-sky-300">
              <span className="h-2 w-2 rounded-full bg-sky-500" /> Hold
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Aman
            </span>
          </div>

          {stageBubbleCounts.length > 0 ? (
            <ReShoesCard className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                <Bell className="h-3.5 w-3.5 text-[var(--primary)]" />
                <span>Notifikasi Antrean per Tahap</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {stageBubbleCounts.map((b) => (
                  <div
                    key={b.stageName}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs"
                  >
                    <span className="font-bold text-[var(--text-primary)]">{b.stageName}</span>
                    <span className="font-mono-num rounded-md bg-[var(--primary)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--text-inverted)]">
                      {b.total}
                    </span>
                    {b.transitionCount > 0 && (
                      <span
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--error-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--error)]"
                        title="Ada pasang sepatu yang baru berpindah tahap"
                      >
                        <span className="h-2 w-2 rounded-full bg-[var(--error)]" />
                        {b.transitionCount}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </ReShoesCard>
          ) : (
            <EmptyStateCard
              icon={<Bell className="h-6 w-6" />}
              title="Tidak Ada Tahap Menunggu"
              subtitle="Semua tahapan produksi sudah selesai atau sedang dikerjakan."
            />
          )}
        </div>
      )}

      {wlTab === 'QUEUE' && (
        <div className="space-y-3">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setWlPage(1);
            }}
            placeholder="Cari kode antrean (RSQ-...), sepatu, order, tahap..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs outline-none focus:border-[var(--primary)]"
          />
        </div>
        <FilterChipRow
          options={[
            { value: 'ALL' as const, label: 'Semua', count: waitingAssignments.length },
            ...(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((code) => ({
              value: code,
              label: SERVICE_CODE_LABELS[code],
              count: skillCounts.get(code) ?? 0,
            })),
          ]}
          selected={skillFilter}
          onSelect={(val) => {
            setSkillFilter(val);
            setWlPage(1);
          }}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyStateCard
          icon={<ListChecks className="h-6 w-6" />}
          title="Antrean Waiting List Kosong"
          subtitle="Tidak ada tahap yang menunggu untuk filter ini. Buat order baru dari POS atau selesaikan tahap sebelumnya."
        />
      ) : (
        <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {paginatedFiltered.map((a) => {
            const shoe = shoesById.get(a.shoeId);
            const hasSkill = !activeTechnician || activeTechnician.skills.includes(a.requiredSkill);
            const isReady = a.status === 'READY';
            const isHeld = shoe?.queueStatus === 'HOLD' || shoe?.queueStatus === 'BLOCKED';
            const canClaim = isReady && !isHeld && (hasSkill || isManager);
            const isClaimingThis = busyAssignmentId === a.id;
            const isAnyBusy = busyAssignmentId !== null;
            const hasPendingHold = pendingHoldShoeIds.has(a.shoeId);

            const deadlineInfo = formatLiveCountdown(
              shoe?.deadlineMillis ?? a.deadlineMillis,
              nowTick,
              shoe?.queueStatus,
              state.settings.deadlineWarningHours,
              state.settings.deadlineCriticalHours,
              shoe?.status === 'COMPLETED',
              state.settings.slaIncludeHoldTime,
              state.settings.deadlineNearHours
            );
            const cardTheme = getDeadlineCardTheme(deadlineInfo.urgency, shoe?.status === 'COMPLETED');
            const orderPhotosForShoe = (orderPhotosByOrderId.get(a.orderId) ?? []).filter(
              (p) => p.shoeId === a.shoeId || !p.shoeId
            );
            const workPhotosForShoe = workPhotosByShoeId.get(a.shoeId) ?? [];
            const totalPhotoCount = orderPhotosForShoe.length + workPhotosForShoe.length;
            const thumbPhotoObj =
              orderPhotosForShoe.find((p) => p.isPrimary) ??
              orderPhotosForShoe[0] ??
              workPhotosForShoe[0] ??
              null;
            const thumbPhoto = thumbPhotoObj
              ? thumbPhotoObj.imageDataUrl ||
                thumbPhotoObj.thumbnailUrl ||
                thumbPhotoObj.mediumUrl ||
                thumbPhotoObj.originalUrl ||
                (thumbPhotoObj.driveFileId ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(thumbPhotoObj.driveFileId)}&sz=w400` : null)
              : null;

            return (
              <ReShoesCard
                key={a.id}
                className={`relative flex flex-col justify-between gap-2.5 overflow-hidden border-2 p-3 pl-4 sm:p-3.5 sm:pl-4.5 ${cardTheme.cardClass}`}
              >
                <div
                  className={`pointer-events-none absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`}
                  aria-hidden="true"
                />
                <div className="flex items-start justify-between gap-2.5">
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
                          caption: `${a.shoeCode} · ${shoe?.brand ?? a.serviceName}`,
                        })
                      }
                      aria-label={`Lihat foto ${a.shoeCode} layar penuh`}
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
                        alt={a.shoeCode}
                        className="h-full w-full object-cover"
                      />
                      {totalPhotoCount > 1 && (
                        <span className="font-mono-num absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-bold text-white">
                          {totalPhotoCount}
                        </span>
                      )}
                    </button>
                  ) : (
                    <div
                      className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-muted)] sm:h-14 sm:w-14"
                      title="Belum ada foto sepatu"
                    >
                      <Camera className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {shoe?.queueCode && <StatusBadge label={shoe.queueCode} tone="gold" />}
                      <span className="font-mono-num text-xs font-extrabold">
                        #{a.queueNumber ?? '-'} · {a.shoeCode}
                      </span>
                      <StatusBadge label={a.stageName} tone="purple" />
                      <TransitionFlagDot active={Boolean(shoe?.stageTransitionFlag)} />
                      <LiveDeadlineBadge
                        deadlineMillis={shoe?.deadlineMillis ?? a.deadlineMillis}
                        queueStatus={shoe?.queueStatus}
                        warningHours={state.settings.deadlineWarningHours}
                        nearHours={state.settings.deadlineNearHours}
                        criticalHours={state.settings.deadlineCriticalHours}
                        slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                        nowMillis={nowTick}
                      />
                      {(isHeld || hasPendingHold) && (
                        <StatusBadge label={isHeld ? 'Hold' : 'Hold Pending'} tone={isHeld ? 'error' : 'warning'} />
                      )}
                    </div>
                    <div className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                      {a.shoeSummary || a.serviceName}
                      <span className="font-normal text-[var(--text-secondary)]"> · {a.orderNumber}</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="font-mono-num text-xs font-extrabold text-[var(--success)]">
                      {formatRupiah(a.wageSnapshotRp)}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">{a.estimatedMinutes} mnt</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2.5 text-xs">
                  <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="h-3 w-3" />
                      {SERVICE_CODE_LABELS[a.requiredSkill]}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      DL {formatDate(shoe?.deadlineMillis ?? a.deadlineMillis)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {shoe && !isHeld && !hasPendingHold && (
                      <button
                        type="button"
                        onClick={() => {
                          setHoldTargetShoe(shoe);
                          setHoldReason('');
                          setHoldMinutes(120);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-2.5 py-2 text-[11px] font-bold text-[var(--warning)] hover:opacity-90"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Ajukan Hold
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canClaim || isAnyBusy}
                      onClick={() => {
                        void handleClaim(a.id);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all active:scale-[0.98] ${
                        isClaimingThis
                          ? 'cursor-wait bg-[var(--primary)]/80 text-[var(--text-inverted)]'
                          : canClaim && !isAnyBusy
                            ? 'bg-[var(--primary)] text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]'
                            : 'cursor-not-allowed bg-[var(--surface-secondary)] text-[var(--text-muted)]'
                      }`}
                    >
                      {isClaimingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <PlayCircle className="h-3.5 w-3.5" />
                      )}
                      {isClaimingThis
                        ? 'Memvalidasi...'
                        : isHeld
                          ? 'Sedang Hold'
                          : !isReady
                            ? 'Batas 5 Pasang Penuh'
                            : hasSkill || isManager
                              ? 'Ambil Tahap'
                              : 'Butuh Skill Lain'}
                    </button>
                  </div>
                </div>
              </ReShoesCard>
            );
          })}
        </div>
        <PaginationBar
          currentPage={safeWlPage}
          totalItems={filtered.length}
          pageSize={wlPageSize}
          onPageChange={setWlPage}
          onPageSizeChange={(size) => {
            setWlPageSize(size);
            setWlPage(1);
          }}
          pageSizeOptions={[6, 10, 16, 24]}
          itemLabel="tahap"
        />
        </div>
      )}
        </div>
      )}

      {/* Request Hold Modal (Technician can request, only Owner/Admin approves) */}
      <ModalDialog
        open={Boolean(holdTargetShoe)}
        onClose={() => setHoldTargetShoe(null)}
        title={`Ajukan Hold Pekerjaan • ${holdTargetShoe?.queueCode || holdTargetShoe?.shoeCode || ''}`}
        subtitle="Pengajuan akan dikirim ke Owner / Admin untuk persetujuan sebelum status berubah menjadi HOLD."
        maxWidthClass="max-w-md"
      >
        {holdTargetShoe && (
          <form onSubmit={(e) => void handleSubmitHoldRequest(e)} className="space-y-3">
            <div className="rounded-xl bg-[var(--surface-secondary)] p-3 text-xs">
              <div className="font-bold">
                {holdTargetShoe.brand} {holdTargetShoe.model} ({holdTargetShoe.shoeCode})
              </div>
              <div className="text-[var(--text-secondary)]">
                Layanan: {holdTargetShoe.serviceName} • Pelanggan: {holdTargetShoe.customerName}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Hold *</label>
              <textarea
                rows={3}
                required
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder="Contoh: Menunggu konfirmasi warna cat dari pelanggan / stok sol pengganti..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 text-xs outline-none focus:border-[var(--primary)]"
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
                disabled={submittingHold}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--warning)] px-4 py-2 text-xs font-bold text-[#0F172A] disabled:opacity-60"
              >
                {submittingHold && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submittingHold ? 'Mengirim...' : 'Kirim Pengajuan Hold'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      <FullScreenPhotoModal
        imageUrl={lightbox?.url ?? null}
        photoId={lightbox?.photoId}
        thumbnailUrl={lightbox?.thumbnailUrl}
        mediumUrl={lightbox?.mediumUrl}
        originalUrl={lightbox?.originalUrl}
        driveFileId={lightbox?.driveFileId}
        caption={lightbox?.caption}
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
    </div>
  );
};
