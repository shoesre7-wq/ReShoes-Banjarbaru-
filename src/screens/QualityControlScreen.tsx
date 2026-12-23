import React, { useMemo, useState } from 'react';
import { Camera, CheckCircle2, Link2, Loader2, MessageCircle, PackageCheck, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  FullScreenPhotoModal,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../components/SharedComponents';
import { SmartMediaImage } from '../components/SmartMediaImage';
import { useReShoes } from '../store/ReShoesContext';
import {
  Order,
  PHOTO_TYPE_LABELS,
  PhotoType,
  REWORK_DEFECT_LABELS,
  ReworkDefectCategory,
  Shoe,
  WorkAssignment,
  WorkPhoto,
} from '../types/models';
import {
  buildOrderTrackingUrl,
  buildPickupReadyWhatsAppMessage,
  buildWaMeUrl,
  formatDateTime,
  formatRupiah,
  normalizePhoneNumber,
} from '../utils/formatters';

export const QualityControlScreen: React.FC = () => {
  const { state, activeMember, isManager, processQcInspection, stageAndUploadWorkPhoto, deletePhoto, recordWhatsAppLog, showToast } = useReShoes();
  const [inspectTarget, setInspectTarget] = useState<WorkAssignment | null>(null);
  const [qcNotes, setQcNotes] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [defectCategory, setDefectCategory] = useState<ReworkDefectCategory>('WORKMANSHIP');
  const [extraMaterialCostRp, setExtraMaterialCostRp] = useState(0);
  const [extraLaborCostRp, setExtraLaborCostRp] = useState(0);
  const [busyQcAction, setBusyQcAction] = useState<'APPROVE' | 'REJECT' | null>(null);
  const [uploadingQcPhotoId, setUploadingQcPhotoId] = useState<string | null>(null);
  const [approvedPickupBanner, setApprovedPickupBanner] = useState<{
    orderId: string;
    orderNumber: string;
    shoeCode: string;
  } | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    photoId?: string | null;
    recordId?: string | null;
    entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
    uploadedById?: string | null;
    thumbnailUrl?: string | null;
    mediumUrl?: string | null;
    originalUrl?: string | null;
    caption?: string;
  } | null>(null);
  const canDeletePhoto = (uploadedById?: string | null) =>
    isManager || !uploadedById || (Boolean(activeMember?.id) && uploadedById === activeMember?.id);

  const shoesById = useMemo(() => {
    const map = new Map<string, Shoe>();
    state.shoes.forEach((s) => map.set(s.id, s));
    return map;
  }, [state.shoes]);

  const workPhotosByAssignmentId = useMemo(() => {
    const map = new Map<string, WorkPhoto[]>();
    state.workPhotos.forEach((p) => {
      const list = map.get(p.assignmentId) ?? [];
      list.push(p);
      map.set(p.assignmentId, list);
    });
    return map;
  }, [state.workPhotos]);

  const [qcTab, setQcTab] = useState<'QUEUE' | 'REWORK' | 'HISTORY'>('QUEUE');
  const [qcQueuePage, setQcQueuePage] = useState(1);
  const [qcReworkPage, setQcReworkPage] = useState(1);
  const [qcHistoryPage, setQcHistoryPage] = useState(1);
  const [qcPageSize, setQcPageSize] = useState(6);

  const pendingQc = useMemo(
    () => state.assignments.filter((a) => !a.archived && a.status === 'PENDING_QC'),
    [state.assignments]
  );

  const recentInspections = useMemo(
    () => [...state.qcInspections].sort((a, b) => b.createdAt - a.createdAt),
    [state.qcInspections]
  );

  const recentReworks = useMemo(
    () => [...state.reworkRecords].sort((a, b) => b.createdAt - a.createdAt),
    [state.reworkRecords]
  );

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Akses Terbatas"
        subtitle="Modul inspeksi Quality Control hanya tersedia untuk akun Owner / Admin."
      />
    );
  }

  const safeQueuePage = Math.min(Math.max(1, qcQueuePage), Math.max(1, Math.ceil(pendingQc.length / qcPageSize)));
  const pagedPendingQc = pendingQc.slice((safeQueuePage - 1) * qcPageSize, safeQueuePage * qcPageSize);

  const safeReworkPage = Math.min(Math.max(1, qcReworkPage), Math.max(1, Math.ceil(recentReworks.length / qcPageSize)));
  const pagedReworks = recentReworks.slice((safeReworkPage - 1) * qcPageSize, safeReworkPage * qcPageSize);

  const safeHistoryPage = Math.min(Math.max(1, qcHistoryPage), Math.max(1, Math.ceil(recentInspections.length / qcPageSize)));
  const pagedInspections = recentInspections.slice((safeHistoryPage - 1) * qcPageSize, safeHistoryPage * qcPageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Antrean Quality Control (QC)"
        subtitle="Setujui hasil kerja teknisi untuk menerbitkan upah, atau kembalikan ke Rework"
        action={<StatusBadge label={`${pendingQc.length} Menunggu QC`} tone={pendingQc.length > 0 ? 'warning' : 'success'} />}
      />

      <CompactTabBar
        ariaLabel="Navigasi Quality Control"
        activeTab={qcTab}
        onChange={setQcTab}
        tabs={[
          { id: 'QUEUE', label: 'Antrean Inspeksi', icon: <CheckCircle2 className="h-3.5 w-3.5" />, count: pendingQc.length },
          { id: 'REWORK', label: 'Catatan Rework', icon: <RotateCcw className="h-3.5 w-3.5" />, count: recentReworks.length },
          { id: 'HISTORY', label: 'Riwayat QC', icon: <PackageCheck className="h-3.5 w-3.5" />, count: recentInspections.length },
        ]}
      />

      {approvedPickupBanner && (() => {
        const bannerOrder: Order | undefined = state.orders.find((o) => o.id === approvedPickupBanner.orderId);
        if (!bannerOrder) return null;
        const bannerShoes = state.shoes.filter((s) => s.orderId === bannerOrder.id && !s.archived);
        const pendingOtherAssignments = state.assignments.filter(
          (a) => !a.archived && a.orderId === bannerOrder.id && a.status !== 'APPROVED'
        ).length;
        const allOrderReady = bannerOrder.status === 'COMPLETED' || pendingOtherAssignments === 0;
        const remainingRp = Math.max(0, bannerOrder.totalBillRp - bannerOrder.amountPaidRp);
        const normPhone = normalizePhoneNumber(bannerOrder.customerPhone);
        const waBody = buildPickupReadyWhatsAppMessage(
          bannerOrder,
          bannerShoes,
          state.settings.shopName || 'ReShoes Banjarbaru'
        );
        const trackingUrl = buildOrderTrackingUrl(bannerOrder.orderNumber);

        return (
          <ReShoesCard className="border-[#15803D]/40 bg-[var(--success-bg)]/50 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#15803D] text-white">
                  <PackageCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
                    <span>
                      {allOrderReady
                        ? `Siap Diambil • ${bannerOrder.orderNumber}`
                        : `QC Disetujui • ${approvedPickupBanner.shoeCode} (${bannerOrder.orderNumber})`}
                    </span>
                    <StatusBadge
                      label={remainingRp > 0 ? `Sisa ${formatRupiah(remainingRp)}` : 'Lunas'}
                      tone={remainingRp > 0 ? 'warning' : 'success'}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {bannerOrder.partnerName || bannerOrder.customerName} •{' '}
                    {allOrderReady
                      ? 'Seluruh tahapan selesai. Kirim info siap ambil & tagihan sisa ke WhatsApp pelanggan.'
                      : `Masih ada ${pendingOtherAssignments} tahap lain berjalan. Anda tetap bisa bagikan link lacak progres.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setApprovedPickupBanner(null)}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]"
              >
                Tutup
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {normPhone ? (
                <a
                  href={buildWaMeUrl(normPhone, waBody)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    recordWhatsAppLog({
                      eventKey: `${bannerOrder.id}_QC_PICKUP_${Date.now()}`,
                      orderId: bannerOrder.id,
                      orderNumber: bannerOrder.orderNumber,
                      templateKey: 'RECEIPT_POS',
                      recipientPhone: normPhone,
                      messageBody: waBody,
                      status: 'OPENED_IN_WHATSAPP',
                      isResend: false,
                    })
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#167942] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#126235]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Kirim WA Siap Diambil {remainingRp > 0 ? '+ Tagihan' : ''}
                </a>
              ) : (
                <span className="text-[11px] font-semibold text-[var(--warning)]">
                  Nomor WA pelanggan belum tersedia.
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(trackingUrl);
                  showToast(`Link lacak ${bannerOrder.orderNumber} disalin.`, 'success');
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]"
              >
                <Link2 className="h-3.5 w-3.5" />
                Salin Link Lacak
              </button>
            </div>
          </ReShoesCard>
        );
      })()}

      {qcTab === 'QUEUE' && (pendingQc.length === 0 ? (
        <EmptyStateCard
          icon={<CheckCircle2 className="h-6 w-6" />}
          title="Antrean QC Bersih"
          subtitle="Belum ada tahap yang menunggu verifikasi Quality Control saat ini."
        />
      ) : (
        <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {pagedPendingQc.map((asg) => {
            const photos = workPhotosByAssignmentId.get(asg.id) ?? [];
            const shoe = shoesById.get(asg.shoeId);
            return (
              <ReShoesCard key={asg.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      {shoe?.queueCode && <StatusBadge label={shoe.queueCode} tone="gold" />}
                      <span className="font-mono-num text-sm font-extrabold">{asg.shoeCode}</span>
                      <StatusBadge label={asg.stageName} tone="warning" />
                    </div>
                    <div className="mt-1 text-xs font-semibold">
                      {asg.shoeSummary || asg.serviceName} • {asg.orderNumber}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Teknisi: <span className="font-bold">{asg.technicianName || '-'}</span> • Upah:{' '}
                      <span className="font-mono-num font-bold text-[var(--success)]">
                        {formatRupiah(asg.wageSnapshotRp)}
                      </span>
                    </div>
                  </div>
                </div>

                {asg.workNotes && (
                  <div className="rounded-xl bg-[var(--surface-secondary)] p-2.5 text-xs text-[var(--text-secondary)]">
                    <span className="font-bold text-[var(--text-primary)]">Catatan Teknisi: </span>
                    {asg.workNotes}
                  </div>
                )}

                {photos.length > 0 && (
                  <div className="grid grid-cols-4 gap-2">
                    {photos.map((ph) => (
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
                            caption: `${ph.photoType} • ${ph.shoeCode}`,
                          })
                        }
                        aria-label={`Lihat foto ${ph.photoType} layar penuh`}
                        className="group relative aspect-square cursor-zoom-in overflow-hidden rounded-xl border border-[var(--border-default)]"
                      >
                        <SmartMediaImage
                          photoId={ph.photoId ?? ph.id}
                          src={ph.imageDataUrl}
                          thumbnailUrl={ph.thumbnailUrl}
                          mediumUrl={ph.mediumUrl}
                          originalUrl={ph.originalUrl}
                          variant="MEDIUM"
                          uploadStatus={ph.uploadStatus}
                          alt={ph.photoType}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[9px] font-bold text-white">
                          {ph.photoType}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-3">
                  <label
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold hover:border-[var(--primary)] ${
                      uploadingQcPhotoId === asg.id ? 'pointer-events-none opacity-60' : ''
                    }`}
                  >
                    {uploadingQcPhotoId === asg.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-[var(--primary)]" />
                    )}
                    <span>{uploadingQcPhotoId === asg.id ? 'Mengunggah...' : 'Tambah Foto QC'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingQcPhotoId === asg.id}
                      className="hidden"
                      onChange={async (e) => {
                        const files = Array.from(e.target.files ?? []);
                        e.target.value = '';
                        if (files.length === 0) return;
                        setUploadingQcPhotoId(asg.id);
                        try {
                          const pt: PhotoType = 'AFTER';
                          for (const file of files) {
                            await stageAndUploadWorkPhoto({
                              assignmentId: asg.id,
                              shoeId: asg.shoeId,
                              shoeCode: asg.shoeCode,
                              orderId: asg.orderId,
                              transactionId: asg.orderNumber || asg.orderId,
                              photoType: pt,
                              file,
                              caption: `QC ${PHOTO_TYPE_LABELS[pt]}`,
                            });
                          }
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Gagal mengunggah foto QC.', 'error');
                        } finally {
                          setUploadingQcPhotoId(null);
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectTarget(asg);
                      setQcNotes('');
                      setRejectReason('');
                      setDefectCategory('WORKMANSHIP');
                      setExtraMaterialCostRp(0);
                      setExtraLaborCostRp(0);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Inspeksi & Putuskan QC
                  </button>
                </div>
              </ReShoesCard>
            );
          })}
        </div>
        <PaginationBar
          currentPage={safeQueuePage}
          totalItems={pendingQc.length}
          pageSize={qcPageSize}
          onPageChange={setQcQueuePage}
          onPageSizeChange={(size) => {
            setQcPageSize(size);
            setQcQueuePage(1);
          }}
          pageSizeOptions={[6, 10, 16]}
          itemLabel="item QC"
        />
        </div>
      ))}

      {/* Rework Defect Analytics Summary */}
      {qcTab === 'REWORK' && (recentReworks.length === 0 ? (
        <EmptyStateCard
          icon={<RotateCcw className="h-6 w-6" />}
          title="Belum Ada Catatan Rework"
          subtitle="Semua pekerjaan yang masuk QC belum memiliki catatan perbaikan ulang."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pagedReworks.map((rw) => (
              <ReShoesCard key={rw.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-extrabold">{rw.shoeCode}</span>
                  <StatusBadge label={REWORK_DEFECT_LABELS[rw.defectCategory]} tone="error" />
                </div>
                <div className="text-xs font-semibold">{rw.originalServiceName} • {rw.originalTechnicianName || '-'}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">{rw.reworkReason}</div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>Tambahan Bahan: {formatRupiah(rw.additionalMaterialCostRp)}</span>
                  <span>Upah: {formatRupiah(rw.additionalLaborCostRp)}</span>
                </div>
              </ReShoesCard>
            ))}
          </div>
          <PaginationBar
            currentPage={safeReworkPage}
            totalItems={recentReworks.length}
            pageSize={qcPageSize}
            onPageChange={setQcReworkPage}
            onPageSizeChange={(size) => {
              setQcPageSize(size);
              setQcReworkPage(1);
            }}
            pageSizeOptions={[6, 9, 15]}
            itemLabel="rework"
          />
        </div>
      ))}

      {/* Recent QC History */}
      {qcTab === 'HISTORY' && (recentInspections.length === 0 ? (
        <EmptyStateCard
          icon={<PackageCheck className="h-6 w-6" />}
          title="Belum Ada Riwayat QC"
          subtitle="Keputusan inspeksi QC terbaru akan tercatat di sini."
        />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pagedInspections.map((qc) => (
              <ReShoesCard key={qc.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-extrabold">{qc.shoeCode}</span>
                  <StatusBadge
                    label={qc.result === 'APPROVED' ? 'Disetujui' : 'Rework'}
                    tone={qc.result === 'APPROVED' ? 'success' : 'error'}
                  />
                </div>
                <div className="text-xs font-semibold">
                  {qc.stageName} • {qc.serviceName}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Teknisi: {qc.technicianName} • QC: {qc.inspectorName}
                </div>
                {(qc.rejectionReason || qc.notes) && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {qc.rejectionReason || qc.notes}
                  </div>
                )}
                <div className="text-[10px] text-[var(--text-muted)]">{formatDateTime(qc.createdAt)}</div>
              </ReShoesCard>
            ))}
          </div>
          <PaginationBar
            currentPage={safeHistoryPage}
            totalItems={recentInspections.length}
            pageSize={qcPageSize}
            onPageChange={setQcHistoryPage}
            onPageSizeChange={(size) => {
              setQcPageSize(size);
              setQcHistoryPage(1);
            }}
            pageSizeOptions={[6, 9, 15]}
            itemLabel="inspeksi"
          />
        </div>
      ))}

      {/* QC Decision Modal */}
      <ModalDialog
        open={Boolean(inspectTarget)}
        onClose={() => setInspectTarget(null)}
        title={`Inspeksi QC • ${inspectTarget?.shoeCode ?? ''}`}
        subtitle={inspectTarget ? `${inspectTarget.stageName} (${inspectTarget.serviceName}) oleh ${inspectTarget.technicianName}` : ''}
      >
        {inspectTarget && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold">Catatan Inspeksi QC (Opsional)</label>
              <textarea
                rows={2}
                value={qcNotes}
                onChange={(e) => setQcNotes(e.target.value)}
                placeholder="Contoh: Daya rekat sol rapi, finishing bersih."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-[var(--error)]/35 bg-[var(--error-bg)]/40 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--error)]">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Jika Ditolak / Dikembalikan ke Rework:</span>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Kategori Defect Rework</label>
                <select
                  value={defectCategory}
                  onChange={(e) => setDefectCategory(e.target.value as ReworkDefectCategory)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs"
                >
                  {(Object.keys(REWORK_DEFECT_LABELS) as ReworkDefectCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {REWORK_DEFECT_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Tambahan Bahan (Rp)</label>
                  <NumericInput
                    min={0}
                    value={extraMaterialCostRp}
                    onChange={setExtraMaterialCostRp}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold">Tambahan Upah (Rp)</label>
                  <NumericInput
                    min={0}
                    value={extraLaborCostRp}
                    onChange={setExtraLaborCostRp}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold">Alasan Penolakan / Instruksi Rework</label>
                <textarea
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Isi alasan spesifik bila hasil harus diperbaiki..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 text-xs outline-none focus:border-[var(--error)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                disabled={busyQcAction !== null}
                onClick={async () => {
                  if (busyQcAction) return;
                  setBusyQcAction('REJECT');
                  try {
                    const res = await processQcInspection({
                      assignmentId: inspectTarget.id,
                      approved: false,
                      notes: qcNotes,
                      rejectionReason: rejectReason || 'Perlu perbaikan detail QC.',
                      defectCategory,
                      additionalMaterialCostRp: extraMaterialCostRp,
                      additionalLaborCostRp: extraLaborCostRp,
                    });
                    if (res.ok) setInspectTarget(null);
                  } finally {
                    setBusyQcAction(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-2 text-xs font-bold text-[var(--error)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busyQcAction === 'REJECT' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4" />
                )}
                {busyQcAction === 'REJECT' ? 'Memproses...' : 'Tolak & Rework'}
              </button>
              <button
                type="button"
                disabled={busyQcAction !== null}
                onClick={async () => {
                  if (busyQcAction) return;
                  setBusyQcAction('APPROVE');
                  try {
                    const targetSnapshot = inspectTarget;
                    const res = await processQcInspection({
                      assignmentId: targetSnapshot.id,
                      approved: true,
                      notes: qcNotes,
                    });
                    if (res.ok) {
                      setApprovedPickupBanner({
                        orderId: targetSnapshot.orderId,
                        orderNumber: targetSnapshot.orderNumber,
                        shoeCode: targetSnapshot.shoeCode,
                      });
                      setInspectTarget(null);
                    }
                  } finally {
                    setBusyQcAction(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busyQcAction === 'APPROVE' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {busyQcAction === 'APPROVE' ? 'Menyetujui...' : 'Setujui & Terbitkan Upah'}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <FullScreenPhotoModal
        imageUrl={lightbox?.url ?? null}
        photoId={lightbox?.photoId}
        thumbnailUrl={lightbox?.thumbnailUrl}
        mediumUrl={lightbox?.mediumUrl}
        originalUrl={lightbox?.originalUrl}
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
