import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowUpDown,
  Bell,
  CheckCircle2,
  Clock,
  Filter,
  History,
  Layers,
  LockOpen,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  UserCog,
  Users,
  XCircle,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
  TransitionFlagDot,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import {
  ASSIGNMENT_STATUS_LABELS,
  REWORK_DEFECT_LABELS,
  ReworkDefectCategory,
  SERVICE_CODE_LABELS,
  SHOE_QUEUE_STATUS_LABELS,
  ServiceCode,
  Shoe,
  ShoeQueueStatus,
  Technician,
  WorkAssignment,
} from '../types/models';
import {
  formatDate,
  formatDateInput,
  formatDateTime,
  formatLiveCountdown,
  formatRupiah,
  getDeadlineCardTheme,
} from '../utils/formatters';

const DAY_MS = 86_400_000;

function computeDeadlineMillisFromDays(days: number, baseMillis = Date.now()): number {
  const safeDays = Math.max(1, Math.round(days || 1));
  const target = new Date(baseMillis + safeDays * DAY_MS);
  target.setHours(20, 0, 0, 0);
  return target.getTime();
}

function parseDeadlineDateInput(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return computeDeadlineMillisFromDays(2);
  return new Date(y, m - 1, d, 20, 0, 0, 0).getTime();
}

function diffDaysFromNow(targetMillis: number, nowMillis = Date.now()): number {
  const nowD = new Date(nowMillis);
  const startToday = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate()).getTime();
  const targetD = new Date(targetMillis);
  const startTarget = new Date(targetD.getFullYear(), targetD.getMonth(), targetD.getDate()).getTime();
  return Math.max(1, Math.round((startTarget - startToday) / DAY_MS));
}

type ControlTab = 'BUFFING' | 'BONDING' | 'ASSEMBLING' | 'QC' | 'ALL_ORDERS';
type SubSection = 'QUEUE' | 'TECHNICIANS' | 'AUDIT';

export const ProductionControlCenterScreen: React.FC = () => {
  const {
    state,
    activeMember,
    isManager,
    isOwner,
    isAdmin,
    scanOverdueAlerts,
    supervisorOverrideQueue,
    supervisorHoldRelease,
    ownerUnlockQueueTask,
    reviewHoldRequest,
    updateShoeDeadline,
    reassignAssignment,
    processQcInspection,
    setHighlightedShoeId,
    setCurrentScreen,
  } = useReShoes();

  const [subSection, setSubSection] = useState<SubSection>('QUEUE');
  const [activeTab, setActiveTab] = useState<ControlTab>('ALL_ORDERS');
  const [showKpiDetails, setShowKpiDetails] = useState(false);
  const [orderPage, setOrderPage] = useState(1);
  const [stagePage, setStagePage] = useState(1);
  const [techPage, setTechPage] = useState(1);
  const [overridePage, setOverridePage] = useState(1);
  const [auditLogPage, setAuditLogPage] = useState(1);
  const [techHistoryPage, setTechHistoryPage] = useState(1);
  const [dateFilter, setDateFilter] = useState<string>('');
  const [serviceFilter, setServiceFilter] = useState<'ALL' | ServiceCode>('ALL');
  const [techFilter, setTechFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [woSearch, setWoSearch] = useState<string>('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Supervisor Modals
  const [overrideTarget, setOverrideTarget] = useState<WorkAssignment | null>(null);
  const [overridePosVal, setOverridePosVal] = useState<number>(1);
  const [overrideReason, setOverrideReason] = useState<string>('');

  const [holdTarget, setHoldTarget] = useState<Shoe | null>(null);
  const [holdNextStatus, setHoldNextStatus] = useState<ShoeQueueStatus>('HOLD');
  const [holdReason, setHoldReason] = useState<string>('');

  const [reassignTarget, setReassignTarget] = useState<WorkAssignment | null>(null);
  const [reassignReason, setReassignReason] = useState<string>('');

  const [qcTarget, setQcTarget] = useState<WorkAssignment | null>(null);
  const [qcTargetStageId, setQcTargetStageId] = useState<string>('');
  const [qcNotes, setQcNotes] = useState<string>('');
  const [qcRejectReason, setQcRejectReason] = useState<string>('');
  const [qcDefectCat, setQcDefectCat] = useState<ReworkDefectCategory>('WORKMANSHIP');
  const [qcExtraMaterialRp, setQcExtraMaterialRp] = useState(0);
  const [qcExtraLaborRp, setQcExtraLaborRp] = useState(0);

  const [deadlineTarget, setDeadlineTarget] = useState<Shoe | null>(null);
  const [deadlineDateVal, setDeadlineDateVal] = useState('');
  const [deadlineDaysVal, setDeadlineDaysVal] = useState(2);
  const [deadlineReason, setDeadlineReason] = useState('');
  const [holdReviewNote, setHoldReviewNote] = useState<Record<string, string>>({});

  const [techHistoryTarget, setTechHistoryTarget] = useState<Technician | null>(null);
  const [ownerUnlockTarget, setOwnerUnlockTarget] = useState<WorkAssignment | null>(null);
  const [ownerUnlockReason, setOwnerUnlockReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const activeShoes = useMemo(() => state.shoes.filter((s) => !s.archived), [state.shoes]);
  const activeAssignments = useMemo(() => state.assignments.filter((a) => !a.archived), [state.assignments]);

  // 8 KPI metrics required by Section 9
  const kpi = useMemo(() => {
    const totalOrdersIn = state.orders.filter((o) => !o.archived).length;
    const totalActiveShoes = activeShoes.filter((s) => s.status !== 'COMPLETED').length;
    const totalWaiting = activeShoes.filter((s) => s.status === 'WAITING' && (s.queueStatus ?? 'ACTIVE') === 'ACTIVE').length;
    const totalInProgress = activeShoes.filter((s) => s.status === 'IN_PROGRESS' || s.status === 'PENDING_QC').length;
    const totalCompleted = activeShoes.filter((s) => s.status === 'COMPLETED').length;
    const totalBlocked = activeShoes.filter((s) => s.queueStatus === 'HOLD' || s.queueStatus === 'BLOCKED').length;
    const totalRework = activeShoes.filter(
      (s) => s.status === 'REWORK' || activeAssignments.some((a) => a.shoeId === s.id && a.status === 'REWORK')
    ).length;
    const totalOverdue = activeShoes.filter(
      (s) => s.status !== 'COMPLETED' && s.deadlineMillis > 0 && nowTick > s.deadlineMillis
    ).length;

    return {
      totalOrdersIn,
      totalActiveShoes,
      totalWaiting,
      totalInProgress,
      totalCompleted,
      totalBlocked,
      totalRework,
      totalOverdue,
    };
  }, [state.orders, activeShoes, activeAssignments, nowTick]);

  const stageTabRows = useMemo(() => {
    if (activeTab === 'ALL_ORDERS') return [];
    const q = woSearch.trim().toLowerCase();
    return activeAssignments
      .filter((a) => {
        const parentShoe = activeShoes.find((s) => s.id === a.shoeId);
        if (!parentShoe || parentShoe.status === 'COMPLETED' || parentShoe.queueStatus === 'COMPLETED') {
          return false;
        }
        if (activeTab === 'QC') {
          if (a.status !== 'PENDING_QC' && a.status !== 'REWORK') return false;
        } else {
          const codeMatch = a.stageCode.toUpperCase() === activeTab || a.stageName.toUpperCase() === activeTab;
          if (!codeMatch) return false;
        }
        if (serviceFilter !== 'ALL' && a.serviceCode !== serviceFilter) return false;
        if (techFilter !== 'ALL' && a.technicianId !== techFilter) return false;
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'HOLD_BLOCKED') {
            if (parentShoe.queueStatus !== 'HOLD' && parentShoe.queueStatus !== 'BLOCKED') return false;
          } else if (a.status !== statusFilter) {
            return false;
          }
        }
        if (dateFilter && formatDateInput(a.createdAt) !== dateFilter) return false;
        if (q) {
          const hit =
            a.shoeCode.toLowerCase().includes(q) ||
            a.orderNumber.toLowerCase().includes(q) ||
            (a.shoeSummary ?? '').toLowerCase().includes(q) ||
            (a.technicianName ?? '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (a.queueNumber ?? 999999) - (b.queueNumber ?? 999999) || a.createdAt - b.createdAt);
  }, [activeTab, activeAssignments, activeShoes, serviceFilter, techFilter, statusFilter, dateFilter, woSearch]);

  const allOrderShoesFiltered = useMemo(() => {
    if (activeTab !== 'ALL_ORDERS') return [];
    const q = woSearch.trim().toLowerCase();
    return activeShoes
      .filter((s) => {
        if (s.status === 'COMPLETED' || s.queueStatus === 'COMPLETED') return false;
        const tasks = activeAssignments.filter((a) => a.shoeId === s.id);
        if (serviceFilter !== 'ALL' && s.serviceCode !== serviceFilter) return false;
        if (techFilter !== 'ALL' && !tasks.some((t) => t.technicianId === techFilter)) return false;
        if (dateFilter && formatDateInput(s.createdAt) !== dateFilter) return false;
        if (statusFilter !== 'ALL') {
          if (statusFilter === 'HOLD_BLOCKED') {
            if (s.queueStatus !== 'HOLD' && s.queueStatus !== 'BLOCKED') return false;
          } else if (!tasks.some((t) => t.status === statusFilter) && s.status !== statusFilter) {
            return false;
          }
        }
        if (q) {
          const hit =
            s.shoeCode.toLowerCase().includes(q) ||
            s.orderNumber.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.brand.toLowerCase().includes(q) ||
            s.serviceName.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (a.globalQueueSeq ?? 999999) - (b.globalQueueSeq ?? 999999));
  }, [activeTab, activeShoes, activeAssignments, serviceFilter, techFilter, dateFilter, statusFilter, woSearch]);

  // Technician monitoring stats (Section 10)
  const technicianStats = useMemo(() => {
    return state.technicians.map((tech) => {
      const techTasks = state.assignments.filter((a) => a.technicianId === tech.id);
      const completed = techTasks.filter((a) => a.status === 'APPROVED');
      const active = techTasks.filter((a) => !a.archived && (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS'));
      const delayed = techTasks.filter(
        (a) =>
          !a.archived &&
          (a.status === 'REWORK' ||
            ((a.status === 'CLAIMED' || a.status === 'IN_PROGRESS') && a.deadlineMillis > 0 && nowTick > a.deadlineMillis))
      );
      const durationsMin = completed
        .filter((a) => a.startedAtMillis && a.completedAtMillis && a.completedAtMillis >= a.startedAtMillis)
        .map((a) => (a.completedAtMillis! - a.startedAtMillis!) / 60_000);
      const avgMinutes =
        durationsMin.length > 0
          ? Math.round(durationsMin.reduce((sum, v) => sum + v, 0) / durationsMin.length)
          : 0;
      const reworkTotal = techTasks.reduce((sum, a) => sum + a.reworkCount, 0);
      const totalEarningsRp = state.earnings
        .filter((e) => e.technicianId === tech.id)
        .reduce((sum, e) => sum + e.amountRp, 0);

      return {
        tech,
        completedCount: completed.length,
        activeCount: active.length,
        delayedCount: delayed.length,
        avgMinutes,
        reworkTotal,
        totalEarningsRp,
      };
    });
  }, [state.technicians, state.assignments, state.earnings, nowTick]);

  const pendingHoldRequests = useMemo(
    () => state.holdRequests.filter((hr) => hr.status === 'PENDING'),
    [state.holdRequests]
  );

  const stageBubbles = useMemo(() => {
    const map = new Map<string, number>();
    activeAssignments
      .filter((a) => a.status === 'READY' || a.status === 'WAITING')
      .forEach((a) => map.set(a.stageName, (map.get(a.stageName) ?? 0) + 1));
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [activeAssignments]);

  if (!isManager) {
    return (
      <EmptyStateCard
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Akses Khusus Owner / Supervisor"
        subtitle="Production Control Center hanya tersedia untuk peran Owner, Admin Workshop, atau QC Inspector."
      />
    );
  }

  const handleOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || submitting) return;
    setSubmitting(true);
    try {
      const res = await supervisorOverrideQueue({
        assignmentId: overrideTarget.id,
        newQueueNumber: Math.max(1, overridePosVal || 1),
        reason: overrideReason,
      });
      if (res.ok) {
        setOverrideTarget(null);
        setOverrideReason('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleHoldSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holdTarget || submitting) return;
    setSubmitting(true);
    try {
      const res = await supervisorHoldRelease({
        shoeId: holdTarget.id,
        queueStatus: holdNextStatus,
        reason: holdReason,
      });
      if (res.ok) {
        setHoldTarget(null);
        setHoldReason('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQcDecision = async (approved: boolean) => {
    if (!qcTarget || submitting) return;
    setSubmitting(true);
    try {
      const res = await processQcInspection({
        assignmentId: qcTarget.id,
        approved,
        notes: qcNotes,
        rejectionReason: approved ? undefined : qcRejectReason || 'Perlu perbaikan kualitas.',
        targetStageId: approved ? undefined : qcTargetStageId || qcTarget.id,
        defectCategory: approved ? undefined : qcDefectCat,
        additionalMaterialCostRp: approved ? 0 : qcExtraMaterialRp,
        additionalLaborCostRp: approved ? 0 : qcExtraLaborRp,
      });
      if (res.ok) {
        setQcTarget(null);
        setQcNotes('');
        setQcRejectReason('');
        setQcExtraMaterialRp(0);
        setQcExtraLaborRp(0);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const qcShoeStages = qcTarget
    ? activeAssignments
        .filter((a) => a.shoeId === qcTarget.shoeId && a.stageOrder <= qcTarget.stageOrder)
        .sort((a, b) => a.stageOrder - b.stageOrder)
    : [];

  const canApproveHold = isOwner || isAdmin;

  const orderPageSize = 3;
  const orderTotalPages = Math.max(1, Math.ceil(allOrderShoesFiltered.length / orderPageSize));
  const safeOrderPage = Math.min(Math.max(1, orderPage), orderTotalPages);
  const pagedAllOrderShoes = allOrderShoesFiltered.slice(
    (safeOrderPage - 1) * orderPageSize,
    safeOrderPage * orderPageSize
  );

  const stagePageSize = 4;
  const stageTotalPages = Math.max(1, Math.ceil(stageTabRows.length / stagePageSize));
  const safeStagePage = Math.min(Math.max(1, stagePage), stageTotalPages);
  const pagedStageTabRows = stageTabRows.slice(
    (safeStagePage - 1) * stagePageSize,
    safeStagePage * stagePageSize
  );

  const techPageSize = 4;
  const techTotalPages = Math.max(1, Math.ceil(technicianStats.length / techPageSize));
  const safeTechPage = Math.min(Math.max(1, techPage), techTotalPages);
  const pagedTechnicianStats = technicianStats.slice(
    (safeTechPage - 1) * techPageSize,
    safeTechPage * techPageSize
  );

  const overridePageSize = 4;
  const overrideTotalPages = Math.max(1, Math.ceil(state.queueOverrides.length / overridePageSize));
  const safeOverridePage = Math.min(Math.max(1, overridePage), overrideTotalPages);
  const pagedOverrides = state.queueOverrides.slice(
    (safeOverridePage - 1) * overridePageSize,
    safeOverridePage * overridePageSize
  );

  const auditLogPageSize = 4;
  const auditLogTotalPages = Math.max(1, Math.ceil(state.productionAuditLogs.length / auditLogPageSize));
  const safeAuditLogPage = Math.min(Math.max(1, auditLogPage), auditLogTotalPages);
  const pagedProductionAuditLogs = state.productionAuditLogs.slice(
    (safeAuditLogPage - 1) * auditLogPageSize,
    safeAuditLogPage * auditLogPageSize
  );

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Production Control Center"
        subtitle="Kendali antrean FIFO (5 pasang per tahap), SLA, override supervisor & audit log"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKpiDetails((v) => !v)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
            >
              <Bell className="h-3.5 w-3.5 text-[var(--primary)]" />
              {showKpiDetails ? 'Tutup KPI & Waiting' : 'Detail KPI & Waiting'}
            </button>
            <button
              type="button"
              onClick={() => void scanOverdueAlerts()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
            >
              <Clock className="h-3.5 w-3.5" />
              Pindai Overdue
            </button>
          </div>
        }
      />

      {/* Compact Live KPI Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={`Order: ${kpi.totalOrdersIn}`} tone="neutral" />
          <StatusBadge label={`Aktif: ${kpi.totalActiveShoes}`} tone="info" />
          <StatusBadge label={`Waiting: ${kpi.totalWaiting}`} tone="purple" />
          <StatusBadge label={`Proses/QC: ${kpi.totalInProgress}`} tone="warning" />
          <StatusBadge label={`Selesai: ${kpi.totalCompleted}`} tone="success" />
          {kpi.totalBlocked > 0 && <StatusBadge label={`Hold: ${kpi.totalBlocked}`} tone="error" />}
          {kpi.totalRework > 0 && <StatusBadge label={`Rework: ${kpi.totalRework}`} tone="error" />}
          {kpi.totalOverdue > 0 && <StatusBadge label={`Overdue: ${kpi.totalOverdue}`} tone="error" />}
        </div>
        <StatusBadge
          label={state.settings.slaIncludeHoldTime ? 'SLA: Hold Dihitung' : 'SLA: Hold Dijeda'}
          tone={state.settings.slaIncludeHoldTime ? 'warning' : 'info'}
        />
      </div>

      <CompactTabBar
        ariaLabel="Mode monitoring produksi"
        tabs={[
          { id: 'QUEUE', label: 'Monitor Antrean', icon: <Layers className="h-3.5 w-3.5" /> },
          { id: 'TECHNICIANS', label: 'Monitor Teknisi', count: technicianStats.length, icon: <Users className="h-3.5 w-3.5" /> },
          { id: 'AUDIT', label: 'Audit & Override', count: state.productionAuditLogs.length, icon: <History className="h-3.5 w-3.5" /> },
        ]}
        activeTab={subSection}
        onChange={setSubSection}
      />

      {/* Collapsible 8 Summary KPIs + Waiting Bubbles */}
      {showKpiDetails && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <KpiMetricCard title="Order Masuk" value={String(kpi.totalOrdersIn)} subtitle="Order aktif workshop" accent="neutral" />
            <KpiMetricCard title="Antrean Aktif" value={String(kpi.totalActiveShoes)} subtitle="WO belum selesai" accent="info" />
            <KpiMetricCard title="Waiting" value={String(kpi.totalWaiting)} subtitle="Menunggu giliran tahap" accent="purple" />
            <KpiMetricCard title="In Progress / QC" value={String(kpi.totalInProgress)} subtitle="Sedang dikerjakan & QC" accent="warning" />
            <KpiMetricCard title="Completed" value={String(kpi.totalCompleted)} subtitle="Work Order tuntas" accent="success" />
            <KpiMetricCard title="Blocked / Hold" value={String(kpi.totalBlocked)} subtitle="Order ditahan supervisor" accent="error" />
            <KpiMetricCard title="Rework" value={String(kpi.totalRework)} subtitle="Perlu perbaikan ulang" accent="error" />
            <KpiMetricCard title="Overdue" value={String(kpi.totalOverdue)} subtitle="Melewati estimasi deadline" accent={kpi.totalOverdue > 0 ? 'error' : 'neutral'} />
          </div>

          <ReShoesCard className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Bell className="h-4 w-4 text-[var(--primary)]" />
                <span>Bubble Waiting List per Tahap</span>
              </div>
              <StatusBadge
                label={
                  state.settings.slaIncludeHoldTime
                    ? 'Kebijakan SLA: Waktu Hold Tetap Dihitung'
                    : 'Kebijakan SLA: Waktu Hold Dijeda (Excluded)'
                }
                tone={state.settings.slaIncludeHoldTime ? 'warning' : 'info'}
              />
            </div>
            {stageBubbles.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">Tidak ada antrean stage yang menunggu saat ini.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stageBubbles.map(([name, cnt]) => (
                  <span
                    key={name}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1 text-xs font-bold"
                  >
                    <span>{name}</span>
                    <span className="font-mono-num rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] text-[var(--text-inverted)]">
                      {cnt}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </ReShoesCard>
        </div>
      )}

      {/* Pending Hold Requests Review (Owner / Admin Only) */}
      {pendingHoldRequests.length > 0 && (
        <ReShoesCard className="space-y-3 border-[var(--warning)]/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--warning)]">
                Persetujuan Hold Pekerjaan ({pendingHoldRequests.length} Menunggu)
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Hanya Owner atau Admin Workshop yang berwenang menyetujui/menolak Hold (pemohon dilarang self-approve).
              </p>
            </div>
          </div>
          <div className="space-y-2.5">
            {pendingHoldRequests.map((hr) => {
              const isSelfRequest = Boolean(activeMember && hr.requestedByAccountId === activeMember.id);
              return (
                <div
                  key={hr.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-3 text-xs lg:flex-row lg:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-extrabold">{hr.shoeCode}</span>
                      <StatusBadge label={`${hr.requestedDurationMinutes} mnt`} tone="info" />
                      <StatusBadge label={`Pemohon: ${hr.technicianName}`} tone="neutral" />
                    </div>
                    <div className="font-semibold text-[var(--text-primary)]">Alasan: {hr.reason}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Diajukan: {formatDateTime(hr.createdAt)}
                      {isSelfRequest && (
                        <span className="ml-2 font-bold text-[var(--error)]">
                          • Tidak dapat menyetujui pengajuan Anda sendiri
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={holdReviewNote[hr.id] ?? ''}
                      onChange={(e) => setHoldReviewNote((prev) => ({ ...prev, [hr.id]: e.target.value }))}
                      placeholder="Catatan review..."
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!canApproveHold || isSelfRequest}
                      onClick={() =>
                        void reviewHoldRequest({
                          requestId: hr.id,
                          decision: 'REJECTED',
                          reviewNotes: holdReviewNote[hr.id],
                        })
                      }
                      className="rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-1.5 text-xs font-bold text-[var(--error)] disabled:opacity-40"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={!canApproveHold || isSelfRequest}
                      onClick={() =>
                        void reviewHoldRequest({
                          requestId: hr.id,
                          decision: 'APPROVED',
                          reviewNotes: holdReviewNote[hr.id],
                        })
                      }
                      className="rounded-xl bg-[#167942] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                    >
                      Setujui Hold
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </ReShoesCard>
      )}

      {subSection === 'QUEUE' && (
        <div className="space-y-3">
          {/* 5 Stage Tabs */}
          <CompactTabBar
            ariaLabel="Filter tahapan antrean"
            tabs={[
              { id: 'ALL_ORDERS', label: 'ALL ORDERS' },
              { id: 'BUFFING', label: 'BUFFING' },
              { id: 'BONDING', label: 'BONDING' },
              { id: 'ASSEMBLING', label: 'ASSEMBLING' },
              { id: 'QC', label: 'QC' },
            ]}
            activeTab={activeTab}
            onChange={(id) => {
              setActiveTab(id);
              setOrderPage(1);
              setStagePage(1);
            }}
          />

          {/* 5 Filters: Date, Service, Technician, Status, WO Code */}
          <ReShoesCard className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-secondary)]">
              <Filter className="h-3.5 w-3.5" />
              Filter Antrean Produksi
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={woSearch}
                  onChange={(e) => {
                    setWoSearch(e.target.value);
                    setOrderPage(1);
                    setStagePage(1);
                  }}
                  placeholder="Nomor WO (SH-...)"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] py-2 pl-8 pr-3 text-xs outline-none focus:border-[var(--primary)]"
                />
              </div>

              <input
                type="date"
                value={dateFilter}
                onChange={(e) => {
                  setDateFilter(e.target.value);
                  setOrderPage(1);
                  setStagePage(1);
                }}
                aria-label="Filter tanggal masuk"
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              />

              <select
                value={serviceFilter}
                onChange={(e) => {
                  setServiceFilter(e.target.value as 'ALL' | ServiceCode);
                  setOrderPage(1);
                  setStagePage(1);
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              >
                <option value="ALL">Semua Layanan</option>
                {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((code) => (
                  <option key={code} value={code}>
                    {SERVICE_CODE_LABELS[code]}
                  </option>
                ))}
              </select>

              <select
                value={techFilter}
                onChange={(e) => {
                  setTechFilter(e.target.value);
                  setOrderPage(1);
                  setStagePage(1);
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              >
                <option value="ALL">Semua Teknisi</option>
                {state.technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setOrderPage(1);
                  setStagePage(1);
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              >
                <option value="ALL">Semua Status</option>
                <option value="READY">Siap Diambil (READY)</option>
                <option value="WAITING">Menunggu Giliran (WAITING)</option>
                <option value="CLAIMED">Diambil Teknisi (CLAIMED)</option>
                <option value="IN_PROGRESS">Dikerjakan (IN_PROGRESS)</option>
                <option value="PENDING_QC">Menunggu QC</option>
                <option value="REWORK">Rework</option>
                <option value="APPROVED">Approved / Selesai</option>
                <option value="HOLD_BLOCKED">Hold / Blocked</option>
              </select>
            </div>
          </ReShoesCard>

          {/* ALL ORDERS VIEW */}
          {activeTab === 'ALL_ORDERS' ? (
            allOrderShoesFiltered.length === 0 ? (
              <EmptyStateCard
                icon={<Layers className="h-6 w-6" />}
                title="Tidak Ada Work Order"
                subtitle="Ubah filter di atas atau buat order baru dari Order & POS."
              />
            ) : (
              <div className="space-y-3">
                {pagedAllOrderShoes.map((shoe) => {
                  const tasks = activeAssignments
                    .filter((a) => a.shoeId === shoe.id)
                    .sort((a, b) => a.stageOrder - b.stageOrder);
                  const queueStat = shoe.queueStatus ?? 'ACTIVE';
                  const isHeld = queueStat === 'HOLD' || queueStat === 'BLOCKED';
                  const isOverdue = shoe.status !== 'COMPLETED' && shoe.deadlineMillis > 0 && nowTick > shoe.deadlineMillis;
                  const focalTask =
                    tasks.find((t) => t.status === 'REWORK') ??
                    tasks.find((t) => t.status === 'PENDING_QC') ??
                    tasks.find((t) => t.status === 'IN_PROGRESS') ??
                    tasks.find((t) => t.status === 'CLAIMED') ??
                    tasks.find((t) => t.status === 'READY') ??
                    tasks.find((t) => t.status === 'WAITING') ??
                    tasks[tasks.length - 1] ??
                    null;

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
                      className={`relative space-y-3 overflow-hidden border-2 pl-5 ${cardTheme.cardClass}`}
                    >
                      <div
                        className={`pointer-events-none absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`}
                        aria-hidden="true"
                      />
                      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {shoe.queueCode && (
                              <StatusBadge label={shoe.queueCode} tone="gold" />
                            )}
                            <span className="font-mono-num rounded-md bg-[var(--primary)] px-2 py-0.5 text-xs font-extrabold text-[var(--text-inverted)]">
                              #{shoe.globalQueueSeq ?? '-'}
                            </span>
                            <span className="font-mono-num text-sm font-extrabold">{shoe.shoeCode}</span>
                            <StatusBadge label={shoe.serviceName} tone="purple" />
                            <StatusBadge
                              label={SHOE_QUEUE_STATUS_LABELS[queueStat]}
                              tone={isHeld ? 'error' : queueStat === 'COMPLETED' ? 'success' : 'info'}
                            />
                            <TransitionFlagDot active={Boolean(shoe.stageTransitionFlag)} />
                            <LiveDeadlineBadge
                              deadlineMillis={shoe.deadlineMillis}
                              queueStatus={shoe.queueStatus}
                              warningHours={state.settings.deadlineWarningHours}
                              nearHours={state.settings.deadlineNearHours}
                              criticalHours={state.settings.deadlineCriticalHours}
                              isCompleted={shoe.status === 'COMPLETED'}
                              slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                            />
                            {isOverdue && <StatusBadge label="SLA EXPIRED" tone="error" />}
                          </div>
                          <div className="text-xs font-semibold">
                            {shoe.brand} {shoe.model || ''} ({shoe.color || '-'}) · {shoe.partnerName || shoe.customerName}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            Masuk: {formatDateTime(shoe.createdAt)} · Tenggat: {formatDate(shoe.deadlineMillis)}
                            {shoe.holdReason ? ` · Alasan Hold: ${shoe.holdReason}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setHighlightedShoeId(shoe.id);
                              setCurrentScreen('production_queue');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                          >
                            Buka Card
                          </button>

                          {canApproveHold && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeadlineTarget(shoe);
                                setDeadlineDateVal(formatDateInput(shoe.deadlineMillis));
                                setDeadlineDaysVal(diffDaysFromNow(shoe.deadlineMillis));
                                setDeadlineReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                            >
                              <Clock className="h-3.5 w-3.5 text-[var(--warning)]" />
                              Edit Tenggat
                            </button>
                          )}

                          {focalTask && focalTask.status !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideTarget(focalTask);
                                setOverridePosVal(focalTask.queueNumber ?? 1);
                                setOverrideReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                            >
                              <ArrowUpDown className="h-3.5 w-3.5" />
                              Override Antrean
                            </button>
                          )}

                          {isOwner &&
                            focalTask &&
                            focalTask.status !== 'APPROVED' &&
                            (isHeld || focalTask.status === 'LOCKED' || focalTask.status === 'WAITING') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOwnerUnlockTarget(focalTask);
                                  setOwnerUnlockReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-[var(--brand-gold)]/70 bg-[var(--brand-gold)]/20 px-2.5 py-1.5 text-xs font-extrabold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/30"
                              >
                                <LockOpen className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                                Buka Kunci Antrean
                              </button>
                            )}

                          {shoe.status !== 'COMPLETED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setHoldTarget(shoe);
                                setHoldNextStatus(isHeld ? 'ACTIVE' : 'HOLD');
                                setHoldReason('');
                              }}
                              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold ${
                                isHeld
                                  ? 'border-[var(--success)]/40 bg-[var(--success-bg)] text-[var(--success)]'
                                  : 'border-[var(--error)]/40 bg-[var(--error-bg)] text-[var(--error)]'
                              }`}
                            >
                              {isHeld ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}
                              {isHeld ? 'Buka Kembali' : 'Hold / Block'}
                            </button>
                          )}

                          {focalTask && focalTask.status !== 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReassignTarget(focalTask);
                                setReassignReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                            >
                              <UserCog className="h-3.5 w-3.5" />
                              Alihkan PIC
                            </button>
                          )}

                          {focalTask && (focalTask.status === 'PENDING_QC' || focalTask.status === 'IN_PROGRESS') && (
                            <button
                              type="button"
                              onClick={() => {
                                setQcTarget(focalTask);
                                setQcTargetStageId(focalTask.id);
                                setQcNotes('');
                                setQcRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              QC / Rework
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 border-t border-[var(--divider-subtle)] pt-2.5">
                        {tasks.map((t) => {
                          const badge = getStatusToneAndLabel(t.status);
                          const canOwnerUnlockStage =
                            isOwner &&
                            t.status !== 'APPROVED' &&
                            (isHeld || t.status === 'LOCKED' || t.status === 'WAITING');
                          return (
                            <div
                              key={t.id}
                              className="flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 px-2.5 py-1 text-[11px]"
                            >
                              <span className="font-mono-num font-bold text-[var(--text-muted)]">#{t.queueNumber ?? 1}</span>
                              <span className="font-bold">{t.stageName}</span>
                              <StatusBadge label={badge.label} tone={badge.tone} />
                              {t.ownerForceUnlocked && <StatusBadge label="Dibuka Owner" tone="gold" />}
                              {t.technicianName && (
                                <span className="text-[var(--text-secondary)]">({t.technicianName})</span>
                              )}
                              {canOwnerUnlockStage && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOwnerUnlockTarget(t);
                                    setOwnerUnlockReason('');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-[var(--brand-gold)]/60 bg-[var(--brand-gold)]/20 px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/30"
                                >
                                  <LockOpen className="h-2.5 w-2.5 text-[var(--brand-gold)]" />
                                  Buka Kunci
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </ReShoesCard>
                  );
                })}
                <PaginationBar
                  currentPage={safeOrderPage}
                  totalItems={allOrderShoesFiltered.length}
                  pageSize={orderPageSize}
                  onPageChange={setOrderPage}
                  itemLabel="work order"
                />
              </div>
            )
          ) : stageTabRows.length === 0 ? (
            <EmptyStateCard
              icon={<Layers className="h-6 w-6" />}
              title={`Antrean ${activeTab} Kosong`}
              subtitle="Tidak ada pekerjaan yang cocok dengan filter tahap & status saat ini."
            />
          ) : (
            <div className="space-y-3">
              {pagedStageTabRows.map((asg) => {
                const shoe = activeShoes.find((s) => s.id === asg.shoeId);
                const queueStat = shoe?.queueStatus ?? 'ACTIVE';
                const isHeld = queueStat === 'HOLD' || queueStat === 'BLOCKED';
                const badge = getStatusToneAndLabel(asg.status);
                const deadlineInfo = formatLiveCountdown(
                  shoe?.deadlineMillis ?? asg.deadlineMillis,
                  nowTick,
                  shoe?.queueStatus,
                  state.settings.deadlineWarningHours,
                  state.settings.deadlineCriticalHours,
                  shoe?.status === 'COMPLETED',
                  state.settings.slaIncludeHoldTime,
                  state.settings.deadlineNearHours
                );
                const cardTheme = getDeadlineCardTheme(deadlineInfo.urgency, shoe?.status === 'COMPLETED');
                return (
                  <ReShoesCard
                    key={asg.id}
                    className={`relative flex flex-col justify-between gap-3 overflow-hidden border-2 pl-5 lg:flex-row lg:items-center ${cardTheme.cardClass}`}
                  >
                    <div
                      className={`pointer-events-none absolute inset-y-0 left-0 w-1.5 ${cardTheme.accentBarClass}`}
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num rounded-md bg-[var(--primary)] px-2 py-0.5 text-xs font-extrabold text-[var(--text-inverted)]">
                          Tahap #{asg.queueNumber ?? 1}
                        </span>
                        <span className="font-mono-num text-sm font-extrabold">{asg.shoeCode}</span>
                        <StatusBadge label={asg.stageName} tone="purple" />
                        <StatusBadge label={badge.label} tone={badge.tone} />
                        {isHeld && <StatusBadge label={queueStat} tone="error" />}
                      </div>
                      <div className="text-xs font-semibold">
                        {asg.shoeSummary || asg.serviceName} · {asg.serviceName} · PIC: {asg.technicianName || 'Belum diambil'}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {asg.orderNumber} · Est. {asg.estimatedMinutes} mnt · Deadline {formatDateTime(asg.deadlineMillis)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {asg.status !== 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideTarget(asg);
                            setOverridePosVal(asg.queueNumber ?? 1);
                            setOverrideReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <ArrowUpDown className="h-3.5 w-3.5" />
                          Ubah Urutan
                        </button>
                      )}
                      {isOwner &&
                        asg.status !== 'APPROVED' &&
                        (isHeld || asg.status === 'LOCKED' || asg.status === 'WAITING') && (
                          <button
                            type="button"
                            onClick={() => {
                              setOwnerUnlockTarget(asg);
                              setOwnerUnlockReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--brand-gold)]/70 bg-[var(--brand-gold)]/20 px-2.5 py-1.5 text-xs font-extrabold text-[var(--text-primary)] hover:bg-[var(--brand-gold)]/30"
                          >
                            <LockOpen className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                            Buka Kunci Antrean
                          </button>
                        )}
                      {shoe && (
                        <button
                          type="button"
                          onClick={() => {
                            setHoldTarget(shoe);
                            setHoldNextStatus(isHeld ? 'ACTIVE' : 'HOLD');
                            setHoldReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          {isHeld ? 'Release' : 'Hold'}
                        </button>
                      )}
                      {asg.status !== 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReassignTarget(asg);
                            setReassignReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <UserCog className="h-3.5 w-3.5" />
                          Alihkan PIC
                        </button>
                      )}
                      {(asg.status === 'PENDING_QC' || asg.status === 'IN_PROGRESS' || asg.status === 'REWORK') && (
                        <button
                          type="button"
                          onClick={() => {
                            setQcTarget(asg);
                            setQcTargetStageId(asg.id);
                            setQcNotes('');
                            setQcRejectReason('');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Putuskan QC / Rework
                        </button>
                      )}
                    </div>
                  </ReShoesCard>
                );
              })}
              <PaginationBar
                currentPage={safeStagePage}
                totalItems={stageTabRows.length}
                pageSize={stagePageSize}
                onPageChange={setStagePage}
                itemLabel="tahap"
              />
            </div>
          )}
        </div>
      )}

      {/* SECTION 10: TECHNICIAN MONITORING */}
      {subSection === 'TECHNICIANS' && (
        <div className="space-y-3">
          <SectionHeader
            title="Monitoring Performa Teknisi"
            subtitle="Pantau tanggung jawab tahapan, beban kerja aktif, rata-rata waktu selesai, rework, dan histori aktivitas"
          />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pagedTechnicianStats.map((row) => (
              <ReShoesCard key={row.tech.id} className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-extrabold">{row.tech.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {row.tech.skills.map((sk) => (
                        <StatusBadge key={sk} label={SERVICE_CODE_LABELS[sk]} tone="purple" />
                      ))}
                    </div>
                  </div>
                  <StatusBadge
                    label={`Max ${row.tech.maxActiveTasks} aktif`}
                    tone={row.activeCount >= row.tech.maxActiveTasks ? 'error' : 'info'}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--surface-secondary)] p-2.5 text-center text-xs">
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Selesai</div>
                    <div className="font-mono-num mt-0.5 text-base font-extrabold text-[var(--success)]">
                      {row.completedCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Aktif</div>
                    <div className="font-mono-num mt-0.5 text-base font-extrabold text-[var(--info)]">
                      {row.activeCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">Tertunda</div>
                    <div className="font-mono-num mt-0.5 text-base font-extrabold text-[var(--warning)]">
                      {row.delayedCount}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>
                    Rata-rata: <strong className="font-mono-num text-[var(--text-primary)]">{row.avgMinutes} mnt</strong>
                  </span>
                  <span>
                    Rework: <strong className="font-mono-num text-[var(--error)]">{row.reworkTotal}x</strong>
                  </span>
                  <span>
                    Upah: <strong className="font-mono-num text-[var(--success)]">{formatRupiah(row.totalEarningsRp)}</strong>
                  </span>
                </div>

                <div className="flex justify-end border-t border-[var(--divider-subtle)] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTechHistoryPage(1);
                      setTechHistoryTarget(row.tech);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    Histori Aktivitas Teknisi
                  </button>
                </div>
              </ReShoesCard>
            ))}
          </div>
          <PaginationBar
            currentPage={safeTechPage}
            totalItems={technicianStats.length}
            pageSize={techPageSize}
            onPageChange={setTechPage}
            itemLabel="teknisi"
          />
        </div>
      )}

      {/* SECTION 11: OVERRIDE & PRODUCTION AUDIT LOG */}
      {subSection === 'AUDIT' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2.5">
            <SectionHeader
              title="Histori Override Antrean Supervisor"
              subtitle="Setiap perubahan urutan FIFO wajib mencatat identitas supervisor dan alasan"
            />
            {state.queueOverrides.length === 0 ? (
              <EmptyStateCard
                icon={<ArrowUpDown className="h-6 w-6" />}
                title="Belum Ada Override Antrean"
                subtitle="Semua antrean berjalan sesuai urutan FIFO murni."
              />
            ) : (
              <div className="space-y-2">
                {pagedOverrides.map((ov) => (
                  <ReShoesCard key={ov.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-extrabold">{ov.shoeCode} · {ov.stageName}</span>
                      <StatusBadge label={`#${ov.oldQueueNumber} → #${ov.newQueueNumber}`} tone="warning" />
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Alasan: {ov.reason}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Supervisor: {ov.supervisorName} · {formatDateTime(ov.createdAt)}
                    </div>
                  </ReShoesCard>
                ))}
                <PaginationBar
                  currentPage={safeOverridePage}
                  totalItems={state.queueOverrides.length}
                  pageSize={overridePageSize}
                  onPageChange={setOverridePage}
                  itemLabel="override"
                />
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <SectionHeader
              title="Log Audit Produksi"
              subtitle="Rekam jejak seluruh perubahan status, hold, pengalihan PIC, QC & rework"
            />
            {state.productionAuditLogs.length === 0 ? (
              <EmptyStateCard
                icon={<History className="h-6 w-6" />}
                title="Log Audit Kosong"
                subtitle="Aktivitas produksi akan terekam otomatis di sini."
              />
            ) : (
              <div className="space-y-2">
                {pagedProductionAuditLogs.map((log) => (
                  <ReShoesCard key={log.id} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">{log.action}</span>
                      {log.workOrderCode && <StatusBadge label={log.workOrderCode} tone="info" />}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {log.stageName ? `[${log.stageName}] ` : ''}
                      {log.oldValue && log.newValue ? `${log.oldValue} → ${log.newValue} · ` : ''}
                      {log.reason || '-'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Oleh: {log.actorName} ({log.actorRole}) · {formatDateTime(log.createdAt)}
                    </div>
                  </ReShoesCard>
                ))}
                <PaginationBar
                  currentPage={safeAuditLogPage}
                  totalItems={state.productionAuditLogs.length}
                  pageSize={auditLogPageSize}
                  onPageChange={setAuditLogPage}
                  itemLabel="log audit"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Override Queue */}
      <ModalDialog
        open={Boolean(overrideTarget)}
        onClose={() => setOverrideTarget(null)}
        title={`Override Urutan FIFO · ${overrideTarget?.shoeCode ?? ''}`}
        subtitle={overrideTarget ? `Tahap ${overrideTarget.stageName} (Posisi saat ini: #${overrideTarget.queueNumber ?? 1})` : ''}
        maxWidthClass="max-w-md"
      >
        {overrideTarget && (
          <form onSubmit={(e) => void handleOverrideSubmit(e)} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold">Urutan Antrean Baru (#)</label>
              <NumericInput
                min={1}
                emptyFallback={1}
                required
                value={overridePosVal}
                onChange={setOverridePosVal}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              />
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                Menetapkan ke #1 akan mempromosikan WO ini menjadi head-of-line READY pada stage queue terkait.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                Alasan Override (Wajib) <span className="text-[var(--error)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Contoh: Order prioritas express atau antrean depan terkendala material."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Override FIFO'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* MODAL: Hold / Block / Release */}
      <ModalDialog
        open={Boolean(holdTarget)}
        onClose={() => setHoldTarget(null)}
        title={`Kontrol Status Antrean · ${holdTarget?.shoeCode ?? ''}`}
        subtitle={holdTarget ? `${holdTarget.brand} ${holdTarget.model || ''} (${holdTarget.serviceName})` : ''}
        maxWidthClass="max-w-md"
      >
        {holdTarget && (
          <form onSubmit={(e) => void handleHoldSubmit(e)} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold">Status Antrean Baru</label>
              <select
                value={holdNextStatus}
                onChange={(e) => setHoldNextStatus(e.target.value as ShoeQueueStatus)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none focus:border-[var(--primary)]"
              >
                <option value="HOLD">HOLD (Ditahan Sementara)</option>
                <option value="BLOCKED">BLOCKED (Kendala Material/Teknis)</option>
                <option value="ACTIVE">ACTIVE (Buka Kembali ke Antrean)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">
                Alasan Penahanan / Pembukaan (Wajib) <span className="text-[var(--error)]">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder="Contoh: Menunggu konfirmasi pelanggan / stok sole Vibram tiba."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none focus:border-[var(--primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHoldTarget(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
                {submitting ? 'Memproses...' : 'Terapkan Status'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* MODAL: Reassign PIC */}
      <ModalDialog
        open={Boolean(reassignTarget)}
        onClose={() => setReassignTarget(null)}
        title={`Alihkan PIC · ${reassignTarget?.shoeCode ?? ''}`}
        subtitle={reassignTarget ? `Tahap ${reassignTarget.stageName} (${reassignTarget.serviceName})` : ''}
        maxWidthClass="max-w-md"
      >
        {reassignTarget && (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Pengalihan PIC (Opsional)</label>
              <input
                type="text"
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder="Contoh: Penyeimbangan beban kerja teknisi."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs outline-none"
              />
            </div>
            <div className="space-y-2">
              {state.technicians
                .filter((t) => t.active)
                .map((tech) => (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={async () => {
                      const res = await reassignAssignment(reassignTarget.id, tech.id, reassignReason || undefined);
                      if (res.ok) setReassignTarget(null);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-[var(--border-default)] p-3 text-left text-xs hover:border-[var(--primary)] hover:bg-[var(--surface-secondary)]"
                  >
                    <div>
                      <div className="font-bold">{tech.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Skill: {tech.skills.map((s) => SERVICE_CODE_LABELS[s]).join(', ')}
                      </div>
                    </div>
                    <StatusBadge label="Pilih PIC" tone="info" />
                  </button>
                ))}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* MODAL: Supervisor QC / Rework Routing */}
      <ModalDialog
        open={Boolean(qcTarget)}
        onClose={() => setQcTarget(null)}
        title={`Keputusan QC & Rework · ${qcTarget?.shoeCode ?? ''}`}
        subtitle={qcTarget ? `${qcTarget.stageName} · PIC: ${qcTarget.technicianName || '-'}` : ''}
      >
        {qcTarget && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold">Catatan Inspeksi QC</label>
              <textarea
                rows={2}
                value={qcNotes}
                onChange={(e) => setQcNotes(e.target.value)}
                placeholder="Catatan kualitas hasil pekerjaan..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 text-xs outline-none"
              />
            </div>

            <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)]/40 p-3 space-y-2.5">
              <div className="text-xs font-bold text-[var(--error)]">Jika Ditolak / Dikembalikan ke Rework:</div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Kembalikan ke Tahapan:</label>
                <select
                  value={qcTargetStageId || qcTarget.id}
                  onChange={(e) => setQcTargetStageId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs outline-none"
                >
                  {qcShoeStages.map((s) => (
                    <option key={s.id} value={s.id}>
                      Tahap {s.stageOrder + 1}: {s.stageName} ({ASSIGNMENT_STATUS_LABELS[s.status]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Kategori Defect Rework:</label>
                <select
                  value={qcDefectCat}
                  onChange={(e) => setQcDefectCat(e.target.value as ReworkDefectCategory)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs outline-none"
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
                  <label className="mb-1 block text-[11px] font-semibold">Tambahan Bahan (Rp)</label>
                  <NumericInput
                    min={0}
                    value={qcExtraMaterialRp}
                    onChange={setQcExtraMaterialRp}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">Tambahan Upah (Rp)</label>
                  <NumericInput
                    min={0}
                    value={qcExtraLaborRp}
                    onChange={setQcExtraLaborRp}
                    className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Alasan Rework:</label>
                <textarea
                  rows={2}
                  value={qcRejectReason}
                  onChange={(e) => setQcRejectReason(e.target.value)}
                  placeholder="Jelaskan bagian yang harus diperbaiki teknisi..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 text-xs outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--divider-subtle)] pt-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleQcDecision(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-2 text-xs font-bold text-[var(--error)] disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" />
                Tolak & Kembalikan Rework
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleQcDecision(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#167942] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <XCircle className="hidden" />
                <CheckCircle2 className="h-4 w-4" />
                Setujui Pekerjaan
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* MODAL: Technician Activity History */}
      <ModalDialog
        open={Boolean(techHistoryTarget)}
        onClose={() => setTechHistoryTarget(null)}
        title={`Histori Aktivitas · ${techHistoryTarget?.name ?? ''}`}
      >
        {techHistoryTarget && (() => {
          const allTechHistory = state.assignments
            .filter((a) => a.technicianId === techHistoryTarget.id)
            .sort((a, b) => b.updatedAt - a.updatedAt);
          const thPageSize = 5;
          const thTotalPages = Math.max(1, Math.ceil(allTechHistory.length / thPageSize));
          const safeThPage = Math.min(Math.max(1, techHistoryPage), thTotalPages);
          const pagedTechHistory = allTechHistory.slice(
            (safeThPage - 1) * thPageSize,
            safeThPage * thPageSize
          );
          return (
          <div className="space-y-2.5">
            {pagedTechHistory.map((a) => {
              const badge = getStatusToneAndLabel(a.status);
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold">
                      {a.shoeCode} · {a.stageName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {a.serviceName} · Update: {formatDateTime(a.updatedAt)}
                    </div>
                  </div>
                  <StatusBadge label={badge.label} tone={badge.tone} />
                </div>
              );
            })}
            {allTechHistory.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">Belum ada histori tugas untuk teknisi ini.</div>
            ) : (
              <PaginationBar
                currentPage={safeThPage}
                totalItems={allTechHistory.length}
                pageSize={thPageSize}
                onPageChange={setTechHistoryPage}
                itemLabel="tugas"
              />
            )}
          </div>
          );
        })()}
      </ModalDialog>

      {/* MODAL: Edit Deadline Pasang (Day-Based) */}
      <ModalDialog
        open={Boolean(deadlineTarget)}
        onClose={() => setDeadlineTarget(null)}
        title={`Edit Tenggat • ${deadlineTarget?.queueCode || deadlineTarget?.shoeCode || ''}`}
        subtitle="Atur tenggat per hari atau tanggal target. Tersimpan otomatis ke audit produksi."
        maxWidthClass="max-w-sm"
      >
        {deadlineTarget && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-bold">Tenggat (Hari)</label>
                <NumericInput
                  min={1}
                  max={365}
                  emptyFallback={1}
                  value={deadlineDaysVal}
                  onChange={(days) => {
                    const safeD = Math.max(1, Math.round(days || 1));
                    setDeadlineDaysVal(days);
                    setDeadlineDateVal(formatDateInput(computeDeadlineMillisFromDays(safeD)));
                  }}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Tanggal Target</label>
                <input
                  type="date"
                  value={deadlineDateVal}
                  onChange={(e) => {
                    setDeadlineDateVal(e.target.value);
                    const parsed = parseDeadlineDateInput(e.target.value);
                    setDeadlineDaysVal(diffDaysFromNow(parsed));
                  }}
                  className="font-mono-num w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Perubahan</label>
              <input
                type="text"
                value={deadlineReason}
                onChange={(e) => setDeadlineReason(e.target.value)}
                placeholder="Contoh: Tambahan waktu curing lem / request customer"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await updateShoeDeadline({
                  shoeId: deadlineTarget.id,
                  deadlineMillis: parseDeadlineDateInput(deadlineDateVal),
                  reason: deadlineReason.trim() || 'Penyesuaian tenggat hari supervisor',
                });
                if (res.ok) setDeadlineTarget(null);
              }}
              className="min-h-[40px] w-full rounded-xl bg-[var(--primary)] py-2.5 text-xs font-bold text-[var(--text-inverted)]"
            >
              Simpan Tenggat Baru
            </button>
          </div>
        )}
      </ModalDialog>

      {/* MODAL: Owner Unlock Queue Work Lock */}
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
              if (submitting) return;
              setSubmitting(true);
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
                setSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--brand-gold)]/10 p-3 text-xs text-[var(--text-primary)]">
              Membuka kunci antrean akan langsung mengaktifkan tahap <strong>{ownerUnlockTarget.stageName}</strong> menjadi{' '}
              <strong>Siap Diambil</strong> dan melepas status Hold/Blocked jika ada.
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold">Alasan Owner (Opsional)</label>
              <textarea
                rows={3}
                value={ownerUnlockReason}
                onChange={(e) => setOwnerUnlockReason(e.target.value)}
                placeholder="Contoh: Prioritas khusus Owner / lanjut pengerjaan paralel."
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
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5C744] px-4 py-2 text-xs font-extrabold text-[#031827] hover:bg-[#E7B83F] disabled:opacity-50"
              >
                <LockOpen className="h-3.5 w-3.5" />
                {submitting ? 'Membuka Kunci...' : 'Konfirmasi Buka Kunci'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
