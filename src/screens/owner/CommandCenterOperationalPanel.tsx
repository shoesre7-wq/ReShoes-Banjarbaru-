import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  CompactTabBar,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  StatusBadge,
} from '../../components/SharedComponents';
import {
  CapacityPlanningSummary,
  DeliveryPerformanceSummary,
  MaterialEfficiencySummary,
  SopComplianceSummary,
  TechnicianScoreRow,
  computeCapacityPlanning,
} from '../../domain/biOperationalServices';
import { formatPercentOrNa } from '../../domain/financialEngine';
import type { OperationalIntelligenceBundle } from '../../domain/operationalEngine';
import {
  BomConsumptionPolicy,
  CapacityConfig,
  DeliveryCourierType,
  DeliveryJob,
  DeliveryJobStatus,
  InventoryItem,
  MasterServiceItem,
  MaterialConsumptionRecord,
  Order,
  SERVICE_CODE_LABELS,
  ServiceCode,
  ServiceMaterialRecipe,
  ServiceTemplate,
  Shoe,
  SopExecutionCheckResult,
  SopExecutionRecord,
  SopTemplate,
  TechScoreWeights,
  Technician,
  WorkAssignment,
} from '../../types/models';
import { formatDateTime, formatRupiah } from '../../utils/formatters';

type OpsSubTab = 'CAPACITY' | 'TECH_SCORE' | 'BOM' | 'SOP_DELIVERY' | 'INTEL_4LAYER';

interface OperationalPanelProps {
  operationalIntel: OperationalIntelligenceBundle;
  capacitySummary: CapacityPlanningSummary;
  capacityConfig: CapacityConfig;
  technicians: Technician[];
  assignments: WorkAssignment[];
  shoes: Shoe[];
  orders: Order[];
  templates: ServiceTemplate[];
  catalogItems: MasterServiceItem[];
  inventoryItems: InventoryItem[];
  techScores: TechnicianScoreRow[];
  techWeights: TechScoreWeights;
  bomRecipes: ServiceMaterialRecipe[];
  consumptionRecords: MaterialConsumptionRecord[];
  materialEfficiency: MaterialEfficiencySummary;
  sopTemplates: SopTemplate[];
  sopExecutions: SopExecutionRecord[];
  sopCompliance: SopComplianceSummary;
  deliveryJobs: DeliveryJob[];
  deliveryPerformance: DeliveryPerformanceSummary;
  onUpdateCapacityConfig: (cfg: Partial<CapacityConfig>) => Promise<{ ok: boolean }>;
  onUpdateTechWeights: (weights: Partial<TechScoreWeights>) => Promise<{ ok: boolean }>;
  onUpsertBomRecipe: (recipe: {
    id?: string;
    serviceCatalogCode: string;
    serviceName: string;
    stageCode?: string | null;
    inventoryItemId: string;
    standardQtyPerPair: number;
    consumptionPolicy: BomConsumptionPolicy;
  }) => Promise<{ ok: boolean }>;
  onDeleteBomRecipe: (id: string) => Promise<{ ok: boolean }>;
  onReverseMaterialConsumption: (id: string, reason: string) => Promise<{ ok: boolean }>;
  onAdjustMaterialConsumptionActual: (id: string, actualQty: number, notes?: string) => Promise<{ ok: boolean }>;
  onUpsertSopTemplate: (tpl: {
    id?: string;
    serviceCode: ServiceCode;
    stageCode: string;
    title: string;
    items: SopTemplate['items'];
  }) => Promise<{ ok: boolean }>;
  onRecordSopExecution: (input: {
    templateId: string;
    assignmentId: string;
    checks: SopExecutionCheckResult[];
    completed: boolean;
  }) => Promise<{ ok: boolean }>;
  onVerifySopExecutionQc: (executionId: string) => Promise<{ ok: boolean }>;
  onCreateDeliveryJob: (input: {
    orderId: string;
    pickupAddress: string;
    deliveryAddress: string;
    zoneLabel?: string;
    courierType: DeliveryCourierType;
    courierName: string;
    courierPhone?: string;
    deliveryFeeRp: number;
  }) => Promise<{ ok: boolean }>;
  onUpdateDeliveryJobStatus: (
    jobId: string,
    input: { status: DeliveryJobStatus; proofNotes?: string; failureReason?: string }
  ) => Promise<{ ok: boolean }>;
}

const DELIVERY_STATUS_OPTIONS: DeliveryJobStatus[] = [
  'REQUESTED',
  'SCHEDULED',
  'ASSIGNED',
  'PICKUP_IN_PROGRESS',
  'PICKED_UP',
  'IN_TRANSIT_TO_WORKSHOP',
  'AT_WORKSHOP',
  'READY_FOR_DELIVERY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
];

export const CommandCenterOperationalPanel: React.FC<OperationalPanelProps> = ({
  operationalIntel,
  capacityConfig,
  technicians,
  assignments,
  shoes,
  orders,
  templates,
  catalogItems,
  inventoryItems,
  techScores,
  techWeights,
  bomRecipes,
  consumptionRecords,
  materialEfficiency,
  sopTemplates,
  sopExecutions,
  sopCompliance,
  deliveryJobs,
  deliveryPerformance,
  onUpdateTechWeights,
  onUpsertBomRecipe,
  onDeleteBomRecipe,
  onReverseMaterialConsumption,
  onAdjustMaterialConsumptionActual,
  onUpsertSopTemplate,
  onRecordSopExecution,
  onVerifySopExecutionQc,
  onCreateDeliveryJob,
  onUpdateDeliveryJobStatus,
}) => {
  const [subTab, setSubTab] = useState<OpsSubTab>('CAPACITY');
  const [whatIfPairs, setWhatIfPairs] = useState(0);
  const [stagePage, setStagePage] = useState(1);
  const [techScorePage, setTechScorePage] = useState(1);
  const [bomRecipePage, setBomRecipePage] = useState(1);
  const [consumptionPage, setConsumptionPage] = useState(1);
  const [sopTplPage, setSopTplPage] = useState(1);
  const [sopExecPage, setSopExecPage] = useState(1);
  const [deliveryPage, setDeliveryPage] = useState(1);

  // Tech Weights Form
  const [wProd, setWProd] = useState(techWeights.productivityWeight);
  const [wQual, setWQual] = useState(techWeights.qualityWeight);
  const [wTime, setWTime] = useState(techWeights.onTimeWeight);
  const [wRework, setWRework] = useState(techWeights.reworkControlWeight);
  const [excludeHold, setExcludeHold] = useState(techWeights.excludeHoldTime);
  const [excludeExt, setExcludeExt] = useState(techWeights.excludeExternalDefects);

  // BOM Modal
  const [bomModalOpen, setBomModalOpen] = useState(false);
  const [bomCatCode, setBomCatCode] = useState(catalogItems[0]?.catalogCode ?? '');
  const [bomInvId, setBomInvId] = useState(inventoryItems[0]?.id ?? '');
  const [bomStdQty, setBomStdQty] = useState(1);
  const [bomPolicy, setBomPolicy] = useState<BomConsumptionPolicy>('ON_STAGE_COMPLETE');

  // Reverse Material Consumption Modal
  const [revTarget, setRevTarget] = useState<MaterialConsumptionRecord | null>(null);
  const [revReason, setRevReason] = useState('');

  // Adjust Actual BOM Consumption Modal
  const [adjTarget, setAdjTarget] = useState<MaterialConsumptionRecord | null>(null);
  const [adjActualQty, setAdjActualQty] = useState(0);
  const [adjNotes, setAdjNotes] = useState('');

  // SOP Template Modal
  const [sopModalOpen, setSopModalOpen] = useState(false);
  const [sopServiceCode, setSopServiceCode] = useState<ServiceCode>('DEEP_CLEAN');
  const [sopStageCode, setSopStageCode] = useState('CLEANING');
  const [sopTitle, setSopTitle] = useState('');
  const [sopChecklistLines, setSopChecklistLines] = useState('Cek bahan upper sepatu sebelum sikat*\nCuci midsole & outsole hingga bersih*');

  // SOP Execution Modal
  const [sopExecOpen, setSopExecOpen] = useState(false);
  const [execTemplateId, setExecTemplateId] = useState(sopTemplates[0]?.id ?? '');
  const [execAssignmentId, setExecAssignmentId] = useState('');
  const [execCheckedIds, setExecCheckedIds] = useState<Record<string, boolean>>({});

  // Delivery Modal
  const [dlvModalOpen, setDlvModalOpen] = useState(false);
  const [dlvOrderId, setDlvOrderId] = useState(orders[0]?.id ?? '');
  const [dlvPickupAddr, setDlvPickupAddr] = useState('');
  const [dlvDeliveryAddr, setDlvDeliveryAddr] = useState('');
  const [dlvCourierType, setDlvCourierType] = useState<DeliveryCourierType>('INTERNAL_STAFF');
  const [dlvCourierName, setDlvCourierName] = useState('Kurir Workshop');
  const [dlvCourierPhone, setDlvCourierPhone] = useState('');
  const [dlvFeeRp, setDlvFeeRp] = useState(10_000);

  const simulatedCapacity = useMemo(
    () =>
      computeCapacityPlanning({
        technicians,
        assignments,
        shoes,
        templates,
        capacityConfig,
        whatIfAdditionalPairsPerDay: whatIfPairs,
      }),
    [technicians, assignments, shoes, templates, capacityConfig, whatIfPairs]
  );

  const openAssignments = useMemo(
    () => assignments.filter((a) => !a.archived && a.status !== 'APPROVED').slice(0, 80),
    [assignments]
  );

  const subTabs: Array<{ id: OpsSubTab; label: string }> = [
    { id: 'CAPACITY', label: 'Capacity & Bottleneck' },
    { id: 'TECH_SCORE', label: 'Skor Performa Teknisi' },
    { id: 'BOM', label: 'Material Efficiency (BOM)' },
    { id: 'SOP_DELIVERY', label: 'SOP Digital & Delivery' },
    { id: 'INTEL_4LAYER', label: 'Narasi 4-Layer & SLA' },
  ];

  const weightSum = wProd + wQual + wTime + wRework;

  const paginateRows = <T,>(items: T[], page: number, size: number) => {
    const safePage = Math.min(Math.max(1, page), Math.max(1, Math.ceil(items.length / size)));
    return {
      safePage,
      rows: items.slice((safePage - 1) * size, safePage * size),
    };
  };

  const pagedStages = paginateRows(simulatedCapacity.stageLoads, stagePage, 6);
  const pagedTechScores = paginateRows(techScores, techScorePage, 6);
  const pagedBomRecipes = paginateRows(bomRecipes, bomRecipePage, 6);
  const pagedConsumptions = paginateRows(consumptionRecords, consumptionPage, 6);
  const pagedSopTemplates = paginateRows(sopTemplates, sopTplPage, 5);
  const pagedSopExecs = paginateRows(sopExecutions, sopExecPage, 5);
  const pagedDeliveries = paginateRows(deliveryJobs, deliveryPage, 5);

  return (
    <div className="space-y-3">
      <CompactTabBar
        tabs={subTabs}
        activeTab={subTab}
        onChange={(next) => {
          setSubTab(next);
          setStagePage(1);
          setTechScorePage(1);
          setBomRecipePage(1);
          setConsumptionPage(1);
          setSopTplPage(1);
          setSopExecPage(1);
          setDeliveryPage(1);
        }}
        ariaLabel="Sub-menu operasional owner"
      />

      {/* SUBTAB 1: CAPACITY PLANNING */}
      {subTab === 'CAPACITY' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard title="Teknisi Aktif" value={`${simulatedCapacity.activeTechsCount} org`} subtitle={`Kapasitas ${(simulatedCapacity.dailyCapacityMinutes / 60).toFixed(1)} jam/hr`} accent="info" />
            <KpiMetricCard title="WIP Antrean Terbuka" value={`${simulatedCapacity.wipTotalStages} tahap`} subtitle={`${simulatedCapacity.wipTotalMinutes} menit estimasi`} accent="gold" />
            <KpiMetricCard title="Utilisasi Aktual" value={`${simulatedCapacity.utilizationPct}%`} subtitle={`Backlog ${simulatedCapacity.estimatedBacklogDays ?? '-'} hari`} accent={simulatedCapacity.utilizationPct > 100 ? 'error' : simulatedCapacity.utilizationPct >= 80 ? 'warning' : 'success'} />
            <KpiMetricCard title="Proyeksi What-If" value={`${simulatedCapacity.whatIfProjectedUtilizationPct}%`} subtitle={`+${whatIfPairs} psg/hari ekstra`} accent={simulatedCapacity.whatIfProjectedUtilizationPct > 100 ? 'error' : 'info'} />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold">Simulasi Beban Order Baru</h4>
                <button type="button" onClick={() => setWhatIfPairs(0)} className="text-[11px] font-bold text-[var(--info)] hover:underline">
                  Reset
                </button>
              </div>
              <div>
                <div className="flex justify-between">
                  <span>Tambahan Pasang / Hari</span>
                  <span className="font-mono-num font-bold">+{whatIfPairs} psg</span>
                </div>
                <input type="range" min={0} max={25} value={whatIfPairs} onChange={(e) => setWhatIfPairs(Number(e.target.value))} className="w-full accent-[#E5B339]" />
              </div>
              <div className="rounded-xl bg-[var(--surface-secondary)] p-3 space-y-1">
                <div className="flex justify-between">
                  <span>Kapasitas Mingguan</span>
                  <span className="font-mono-num font-bold">{simulatedCapacity.weeklyCapacityHours} jam</span>
                </div>
                <div className="flex justify-between">
                  <span>Overloaded Teknisi</span>
                  <span className="font-mono-num font-bold">{simulatedCapacity.overloadedTechs.length} org</span>
                </div>
              </div>
              {simulatedCapacity.overloadedTechs.length > 0 && (
                <div className="space-y-1">
                  <div className="font-bold text-[var(--warning)]">Teknisi Beban Tinggi:</div>
                  {simulatedCapacity.overloadedTechs.map((t) => (
                    <div key={t.technicianId} className="flex justify-between text-[11px]">
                      <span>{t.technicianName}</span>
                      <span className="font-mono-num">{t.activeCount} tugas ({t.minutes} mnt)</span>
                    </div>
                  ))}
                </div>
              )}
            </ReShoesCard>

            <ReShoesCard className="space-y-3 text-xs lg:col-span-2">
              <h4 className="text-sm font-extrabold">Beban Antrean &amp; Risiko Bottleneck per Tahap (FIFO)</h4>
              {simulatedCapacity.stageLoads.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada antrean terbuka saat ini.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                        <th className="py-2">Tahap</th>
                        <th className="py-2 text-right">Pending</th>
                        <th className="py-2 text-right">Total Menit</th>
                        <th className="py-2 text-right">Teknisi Layak</th>
                        <th className="py-2 text-right">Est. Selesai</th>
                        <th className="py-2 text-center">Risiko</th>
                      </tr>
                    </thead>
                      <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {pagedStages.rows.map((row) => (
                        <tr key={row.stageQueueKey}>
                          <td className="py-2">
                            <div className="font-bold">{row.stageName}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">{row.serviceCode}</div>
                          </td>
                          <td className="font-mono-num py-2 text-right font-bold">{row.pendingCount}</td>
                          <td className="font-mono-num py-2 text-right">{row.totalEstimatedMinutes} mnt</td>
                          <td className="font-mono-num py-2 text-right">{row.qualifiedTechCount}</td>
                          <td className="font-mono-num py-2 text-right">{row.estimatedClearHours !== null ? `${row.estimatedClearHours} jam` : '-'}</td>
                          <td className="py-2 text-center">
                            <StatusBadge
                              label={row.bottleneckRisk}
                              tone={row.bottleneckRisk === 'BOTTLENECK' ? 'error' : row.bottleneckRisk === 'ELEVATED' ? 'warning' : 'success'}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {simulatedCapacity.stageLoads.length > 6 && (
                <PaginationBar
                  currentPage={pagedStages.safePage}
                  totalItems={simulatedCapacity.stageLoads.length}
                  pageSize={6}
                  onPageChange={setStagePage}
                  itemLabel="tahap"
                />
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 2: TECH SCOREBOARD */}
      {subTab === 'TECH_SCORE' && (
        <div className="space-y-4">
          <ReShoesCard className="border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
            <div className="font-bold text-[var(--info)]">Kebijakan Skor Adil &amp; Transparan (Payroll Tetap Flat Rp20.000/Tahap)</div>
            <p className="mt-0.5 text-[var(--text-secondary)]">
              Skor performa ini hanya untuk evaluasi pembinaan Owner dan TIDAK memotong/mengubah upah flat Rp20.000 per tahap yang lolos QC.
              Waktu tunggu HOLD pelanggan dan cacat bawaan eksternal dikecualikan secara otomatis sesuai konfigurasi.
            </p>
          </ReShoesCard>

          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold">Konfigurasi Bobot Skor (Total: {weightSum}%)</h4>
              <button
                type="button"
                onClick={() =>
                  void onUpdateTechWeights({
                    productivityWeight: wProd,
                    qualityWeight: wQual,
                    onTimeWeight: wTime,
                    reworkControlWeight: wRework,
                    excludeHoldTime: excludeHold,
                    excludeExternalDefects: excludeExt,
                  })
                }
                className="rounded-xl bg-[var(--primary)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-inverted)]"
              >
                Simpan Bobot Skor
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div>
                <label className="mb-1 block font-semibold">Produktivitas (%)</label>
                <NumericInput min={0} max={100} value={wProd} onChange={setWProd} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Kualitas QC (%)</label>
                <NumericInput min={0} max={100} value={wQual} onChange={setWQual} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Ketepatan SLA (%)</label>
                <NumericInput min={0} max={100} value={wTime} onChange={setWTime} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Kontrol Rework (%)</label>
                <NumericInput min={0} max={100} value={wRework} onChange={setWRework} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5" />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={excludeHold} onChange={(e) => setExcludeHold(e.target.checked)} />
                Kecualikan tugas berstatus HOLD dari penalti SLA
              </label>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={excludeExt} onChange={(e) => setExcludeExt(e.target.checked)} />
                Kecualikan defect eksternal / kerusakan bawaan
              </label>
            </div>
          </ReShoesCard>

          <ReShoesCard className="space-y-3 text-xs">
            <h4 className="text-sm font-extrabold">Papan Skor Performa Teknisi</h4>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                    <th className="py-2">Teknisi</th>
                    <th className="py-2 text-right">Tahap QC</th>
                    <th className="py-2 text-right">Produktivitas</th>
                    <th className="py-2 text-right">Kualitas</th>
                    <th className="py-2 text-right">On-Time</th>
                    <th className="py-2 text-right">Kontrol Rework</th>
                    <th className="py-2 text-right">Skor Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {pagedTechScores.rows.map((ts) => (
                    <tr key={ts.technicianId}>
                      <td className="py-2">
                        <div className="font-bold">{ts.technicianName}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{ts.explanationSummary}</div>
                      </td>
                      <td className="font-mono-num py-2 text-right">{ts.completedStagesCount}</td>
                      <td className="font-mono-num py-2 text-right">{ts.productivityScore}</td>
                      <td className="font-mono-num py-2 text-right">{ts.qualityScore}</td>
                      <td className="font-mono-num py-2 text-right">{ts.onTimeScore}</td>
                      <td className="font-mono-num py-2 text-right">{ts.reworkControlScore}</td>
                      <td className="font-mono-num py-2 text-right font-extrabold text-[var(--brand-gold)]">
                        {ts.weightedTotalScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {techScores.length > 6 && (
              <PaginationBar
                currentPage={pagedTechScores.safePage}
                totalItems={techScores.length}
                pageSize={6}
                onPageChange={setTechScorePage}
                itemLabel="teknisi"
              />
            )}
          </ReShoesCard>
        </div>
      )}

      {/* SUBTAB 3: BOM MATERIAL EFFICIENCY */}
      {subTab === 'BOM' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiMetricCard title="Resep BOM Aktif" value={`${materialEfficiency.totalRecipes}`} subtitle={`Cakupan katalog ${materialEfficiency.recipeCoveragePct}%`} accent="info" />
              <KpiMetricCard title="Total Biaya Aktual BOM" value={formatRupiah(materialEfficiency.totalActualCostRp)} subtitle={`${materialEfficiency.totalConsumptionsCount} konsumsi`} accent="gold" />
              <KpiMetricCard title="Varians Biaya BOM" value={formatRupiah(materialEfficiency.totalVarianceCostRp)} subtitle={`Overuse: ${materialEfficiency.overuseIncidentsCount}x`} accent={materialEfficiency.totalVarianceCostRp > 0 ? 'warning' : 'success'} />
              <KpiMetricCard title="Stok Bahan Menipis" value={`${materialEfficiency.lowStockItemsCount} item`} subtitle="Perlu restock gudang" accent={materialEfficiency.lowStockItemsCount > 0 ? 'error' : 'success'} />
            </div>
            <button
              type="button"
              onClick={() => setBomModalOpen(true)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Resep BOM
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-3 text-xs">
              <h4 className="text-sm font-extrabold">Daftar Resep Standar Layanan (BOM Recipes)</h4>
              {bomRecipes.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada resep BOM. Tambahkan resep agar stok otomatis berkurang secara idempoten saat tahap/QC selesai.</p>
              ) : (
                <div className="space-y-2">
                  {pagedBomRecipes.rows.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                      <div>
                        <div className="font-bold">{rec.serviceName} → {rec.inventoryItemName}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Standar: {rec.standardQtyPerPair} {rec.unit}/pasang • Policy: {rec.consumptionPolicy}
                        </div>
                      </div>
                      <button type="button" onClick={() => void onDeleteBomRecipe(rec.id)} className="text-[var(--text-muted)] hover:text-[var(--error)]">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {bomRecipes.length > 6 && (
                    <PaginationBar
                      currentPage={pagedBomRecipes.safePage}
                      totalItems={bomRecipes.length}
                      pageSize={6}
                      onPageChange={setBomRecipePage}
                      itemLabel="resep"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>

            <ReShoesCard className="space-y-3 text-xs">
              <h4 className="text-sm font-extrabold">Log Pemakaian Material Otomatis ({consumptionRecords.length})</h4>
              {consumptionRecords.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada catatan konsumsi otomatis BOM.</p>
              ) : (
                <div className="space-y-2">
                  {pagedConsumptions.rows.map((rec) => (
                    <div key={rec.id} className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold">{rec.shoeCode} • {rec.inventoryItemName}</span>
                          <StatusBadge label={rec.status} tone={rec.status === 'CONSUMED' ? 'success' : 'warning'} />
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)]">
                          Aktual {rec.actualQty} vs Std {rec.standardQty} (var {rec.varianceQty >= 0 ? '+' : ''}{rec.varianceQty}) • {formatRupiah(rec.totalCostRp)}
                          {rec.adjustmentNotes ? ` • Catatan: ${rec.adjustmentNotes}` : ''}
                          {rec.reverseReason ? ` • Reversal: ${rec.reverseReason}` : ''}
                        </div>
                      </div>
                      {rec.status === 'CONSUMED' && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjTarget(rec);
                              setAdjActualQty(rec.actualQty);
                              setAdjNotes(rec.adjustmentNotes || '');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 py-1 text-[10px] font-bold hover:bg-[var(--surface-primary)]"
                          >
                            <Edit3 className="h-3 w-3" />
                            Aktual
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRevTarget(rec);
                              setRevReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 py-1 text-[10px] font-bold hover:bg-[var(--surface-primary)]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reversal
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {consumptionRecords.length > 6 && (
                    <PaginationBar
                      currentPage={pagedConsumptions.safePage}
                      totalItems={consumptionRecords.length}
                      pageSize={6}
                      onPageChange={setConsumptionPage}
                      itemLabel="log"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 4: SOP & DELIVERY */}
      {subTab === 'SOP_DELIVERY' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard title="Template SOP Aktif" value={`${sopCompliance.activeTemplatesCount}`} subtitle={`${sopCompliance.executionsCount} eksekusi`} accent="info" />
            <KpiMetricCard title="Kepatuhan SOP" value={formatPercentOrNa(sopCompliance.complianceRatePct)} subtitle={`QC verified: ${sopCompliance.qcVerifiedCount}`} accent="success" />
            <KpiMetricCard title="Jadwal Delivery" value={`${deliveryPerformance.totalJobs}`} subtitle={`Aktif: ${deliveryPerformance.inTransitOrActive} • Terkirim: ${deliveryPerformance.deliveredCount}`} accent="gold" />
            <KpiMetricCard title="Success Rate Delivery" value={formatPercentOrNa(deliveryPerformance.successRatePct)} subtitle={`Total fee: ${formatRupiah(deliveryPerformance.totalDeliveryFeesRp)}`} accent="purple" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Digital SOP Section */}
            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[var(--brand-gold)]" />
                  <h4 className="text-sm font-extrabold">SOP Checklist Digital ({sopTemplates.length})</h4>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExecTemplateId(sopTemplates[0]?.id ?? '');
                      setExecAssignmentId(openAssignments[0]?.id ?? '');
                      setExecCheckedIds({});
                      setSopExecOpen(true);
                    }}
                    className="rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 font-bold"
                  >
                    + Isi Eksekusi SOP
                  </button>
                  <button
                    type="button"
                    onClick={() => setSopModalOpen(true)}
                    className="rounded-xl bg-[var(--primary)] px-2.5 py-1.5 font-bold text-[var(--text-inverted)]"
                  >
                    + Template SOP
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {pagedSopTemplates.rows.map((tpl) => (
                  <div key={tpl.id} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{tpl.title} (v{tpl.version})</span>
                      <StatusBadge label={`${tpl.serviceCode}:${tpl.stageCode}`} tone="neutral" />
                    </div>
                    <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {tpl.items.length} langkah ({tpl.items.filter((i) => i.mandatory).length} wajib)
                    </div>
                  </div>
                ))}
                {sopTemplates.length > 5 && (
                  <PaginationBar
                    currentPage={pagedSopTemplates.safePage}
                    totalItems={sopTemplates.length}
                    pageSize={5}
                    onPageChange={setSopTplPage}
                    itemLabel="SOP"
                  />
                )}
              </div>

              {sopExecutions.length > 0 && (
                <div className="border-t border-[var(--divider-subtle)] pt-2 space-y-1.5">
                  <div className="font-bold">Riwayat Eksekusi SOP ({sopExecutions.length})</div>
                  {pagedSopExecs.rows.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between rounded-lg bg-[var(--surface-secondary)] px-2.5 py-1.5">
                      <div>
                        <span className="font-bold">{ex.shoeCode}</span> ({ex.stageCode}) • {ex.technicianName}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge label={ex.qcVerified ? 'QC Verified' : ex.completed ? 'Terkunci' : 'Draft'} tone={ex.qcVerified ? 'success' : 'info'} />
                        {ex.completed && !ex.qcVerified && (
                          <button
                            type="button"
                            onClick={() => void onVerifySopExecutionQc(ex.id)}
                            className="rounded bg-[var(--success-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--success)]"
                          >
                            Verifikasi QC
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {sopExecutions.length > 5 && (
                    <PaginationBar
                      currentPage={pagedSopExecs.safePage}
                      totalItems={sopExecutions.length}
                      pageSize={5}
                      onPageChange={setSopExecPage}
                      itemLabel="eksekusi"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>

            {/* Pickup & Delivery Tracking Section */}
            <ReShoesCard className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-[var(--info)]" />
                  <h4 className="text-sm font-extrabold">Pickup &amp; Delivery Tracking ({deliveryJobs.length})</h4>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDlvOrderId(orders[0]?.id ?? '');
                    setDlvModalOpen(true);
                  }}
                  className="rounded-xl bg-[var(--primary)] px-2.5 py-1.5 font-bold text-[var(--text-inverted)]"
                >
                  + Jadwal Kurir
                </button>
              </div>

              {deliveryJobs.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada jadwal pickup/delivery tercatat.</p>
              ) : (
                <div className="space-y-2">
                  {pagedDeliveries.rows.map((job) => {
                    const isTerminal = job.status === 'DELIVERED' || job.status === 'CANCELLED';
                    return (
                      <div key={job.id} className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono-num font-bold">{job.trackingCode}</span> • {job.customerName}
                          </div>
                          <StatusBadge
                            label={job.status}
                            tone={job.status === 'DELIVERED' ? 'success' : job.status === 'FAILED' || job.status === 'CANCELLED' ? 'error' : 'info'}
                          />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Kurir: {job.courierName} • Biaya: {formatRupiah(job.deliveryFeeRp)} • {formatDateTime(job.updatedAt)}
                        </div>
                        {job.statusHistory && job.statusHistory.length > 0 && (
                          <div className="text-[10px] text-[var(--text-secondary)]">
                            Log status ({job.statusHistory.length}x): {job.statusHistory.slice(-2).map((h) => `${h.status}${h.notes ? ` (${h.notes})` : ''}`).join(' → ')}
                          </div>
                        )}
                        {!isTerminal && (
                          <div className="flex items-center gap-2 pt-1">
                            <select
                              value={job.status}
                              onChange={(e) =>
                                void onUpdateDeliveryJobStatus(job.id, { status: e.target.value as DeliveryJobStatus })
                              }
                              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-1 text-[11px] font-semibold"
                            >
                              {DELIVERY_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {deliveryJobs.length > 5 && (
                    <PaginationBar
                      currentPage={pagedDeliveries.safePage}
                      totalItems={deliveryJobs.length}
                      pageSize={5}
                      onPageChange={setDeliveryPage}
                      itemLabel="pengiriman"
                    />
                  )}
                </div>
              )}
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* SUBTAB 5: 4-LAYER OPERATIONAL INTEL */}
      {subTab === 'INTEL_4LAYER' && (
        <div className="space-y-4">
          <ReShoesCard className="flex flex-wrap items-center justify-between gap-2 border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
            <div className="font-bold text-[var(--info)]">
              Kebijakan SLA: {operationalIntel.slaIncludeHoldTime ? 'Waktu Hold DIHITUNG dalam SLA' : 'Waktu Hold DIKECUALIKAN (Clock Paused)'}
            </div>
            <StatusBadge label={operationalIntel.slaIncludeHoldTime ? 'SLA Include Hold' : 'SLA Exclude Hold'} tone={operationalIntel.slaIncludeHoldTime ? 'warning' : 'success'} />
          </ReShoesCard>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-3 text-xs">
              <h3 className="text-sm font-extrabold">Narasi Operasional 4-Layer</h3>
              <div className="space-y-2">
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--info)]">1. Descriptive</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.descriptive}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--warning)]">2. Diagnostic</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.diagnostic}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--brand-gold)]">3. Predictive</div>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{operationalIntel.narrative.predictive}</p>
                </div>
                <div className="rounded-xl bg-[var(--surface-secondary)] p-3">
                  <div className="text-[11px] font-bold uppercase text-[var(--success)]">4. Prescriptive</div>
                  <ul className="mt-0.5 list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                    {operationalIntel.narrative.prescriptive.map((p, idx) => (
                      <li key={idx}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </ReShoesCard>

            <ReShoesCard className="space-y-3 text-xs">
              <h3 className="text-sm font-extrabold">Breakdown Kategori Defect Rework</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {operationalIntel.quality.defectBreakdown.map((d) => (
                  <div key={d.category} className="flex items-center justify-between rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
                    <span className="text-[var(--text-secondary)]">{d.label}</span>
                    <span className="font-mono-num font-bold">{d.count}x</span>
                  </div>
                ))}
              </div>
            </ReShoesCard>
          </div>
        </div>
      )}

      {/* Modal: Upsert BOM Recipe */}
      <ModalDialog open={bomModalOpen} onClose={() => setBomModalOpen(false)} title="Tambah Resep BOM Layanan" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cat = catalogItems.find((c) => c.catalogCode === bomCatCode);
            if (!cat || !bomInvId) return;
            const res = await onUpsertBomRecipe({
              serviceCatalogCode: cat.catalogCode,
              serviceName: cat.displayName,
              inventoryItemId: bomInvId,
              standardQtyPerPair: bomStdQty,
              consumptionPolicy: bomPolicy,
            });
            if (res.ok) setBomModalOpen(false);
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Layanan Katalog POS</label>
            <select value={bomCatCode} onChange={(e) => setBomCatCode(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {catalogItems.map((c) => (
                <option key={c.catalogCode} value={c.catalogCode}>{c.displayName} ({c.catalogCode})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Bahan Persediaan</label>
            <select value={bomInvId} onChange={(e) => setBomInvId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {inventoryItems.map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Takaran Std / Pasang</label>
              <NumericInput allowDecimal min={0.01} value={bomStdQty} onChange={setBomStdQty} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Waktu Potong Stok</label>
              <select value={bomPolicy} onChange={(e) => setBomPolicy(e.target.value as BomConsumptionPolicy)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                <option value="ON_STAGE_START">Saat Tahap Dimulai</option>
                <option value="ON_STAGE_COMPLETE">Saat Tahap Selesai</option>
                <option value="ON_QC_APPROVED">Saat QC Approved</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBomModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Resep</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Reverse BOM Material */}
      <ModalDialog open={Boolean(revTarget)} onClose={() => setRevTarget(null)} title="Reversal Pemakaian Material" maxWidthClass="max-w-md">
        {revTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!revReason.trim()) return;
              const res = await onReverseMaterialConsumption(revTarget.id, revReason.trim());
              if (res.ok) setRevTarget(null);
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-[var(--text-secondary)]">
              Mengembalikan stok <strong>+{revTarget.actualQty}</strong> untuk <strong>{revTarget.inventoryItemName}</strong> pada sepatu <strong>{revTarget.shoeCode}</strong>.
            </p>
            <div>
              <label className="mb-1 block font-semibold">Alasan Reversal (Wajib)</label>
              <input type="text" required value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="Misal: Kesalahan input layanan atau batal pengerjaan" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRevTarget(null)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--error)] px-4 py-2 font-bold text-white">Konfirmasi Reversal</button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Modal: Adjust Actual BOM Material */}
      <ModalDialog open={Boolean(adjTarget)} onClose={() => setAdjTarget(null)} title="Catat Pemakaian Material Aktual (Varians BOM)" maxWidthClass="max-w-md">
        {adjTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await onAdjustMaterialConsumptionActual(adjTarget.id, adjActualQty, adjNotes.trim() || undefined);
              if (res.ok) setAdjTarget(null);
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-[var(--text-secondary)]">
              Item: <strong>{adjTarget.inventoryItemName}</strong> ({adjTarget.shoeCode}) • Standar BOM: <strong>{adjTarget.standardQty}</strong>
            </p>
            <div>
              <label className="mb-1 block font-semibold">Jumlah Pemakaian Aktual</label>
              <NumericInput
                allowDecimal
                min={0}
                value={adjActualQty}
                onChange={setAdjActualQty}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan Varians</label>
              <input
                type="text"
                value={adjNotes}
                onChange={(e) => setAdjNotes(e.target.value)}
                placeholder="Misal: Lem tambahan karena sol lepas berat"
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAdjTarget(null)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Aktual</button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Modal: Create SOP Template */}
      <ModalDialog open={sopModalOpen} onClose={() => setSopModalOpen(false)} title="Buat Template SOP Checklist" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const items = sopChecklistLines
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
              .map((line, idx) => ({
                id: `step_${idx + 1}`,
                label: line.replace(/\*$/, '').trim(),
                mandatory: line.endsWith('*'),
                requiresPhoto: false,
                requiresNote: false,
              }));
            if (!sopTitle.trim() || items.length === 0) return;
            const res = await onUpsertSopTemplate({
              serviceCode: sopServiceCode,
              stageCode: sopStageCode,
              title: sopTitle.trim(),
              items,
            });
            if (res.ok) {
              setSopTitle('');
              setSopModalOpen(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Layanan</label>
              <select value={sopServiceCode} onChange={(e) => setSopServiceCode(e.target.value as ServiceCode)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                {(Object.keys(SERVICE_CODE_LABELS) as ServiceCode[]).map((sc) => (
                  <option key={sc} value={sc}>{SERVICE_CODE_LABELS[sc]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Kode Tahap</label>
              <input type="text" required value={sopStageCode} onChange={(e) => setSopStageCode(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Judul SOP</label>
            <input type="text" required value={sopTitle} onChange={(e) => setSopTitle(e.target.value)} placeholder="Misal: SOP Deep Clean Suede" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Daftar Langkah (akhiri dengan * untuk wajib)</label>
            <textarea rows={4} required value={sopChecklistLines} onChange={(e) => setSopChecklistLines(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSopModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan SOP</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Record SOP Execution */}
      <ModalDialog open={sopExecOpen} onClose={() => setSopExecOpen(false)} title="Isi Eksekusi SOP Digital" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const tpl = sopTemplates.find((t) => t.id === execTemplateId);
            if (!tpl || !execAssignmentId) return;
            const checks: SopExecutionCheckResult[] = tpl.items.map((item) => ({
              itemId: item.id,
              label: item.label,
              mandatory: item.mandatory,
              checked: Boolean(execCheckedIds[item.id]),
            }));
            const allMandDone = checks.every((c) => !c.mandatory || c.checked);
            const res = await onRecordSopExecution({
              templateId: tpl.id,
              assignmentId: execAssignmentId,
              checks,
              completed: allMandDone,
            });
            if (res.ok) setSopExecOpen(false);
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Template SOP</label>
            <select value={execTemplateId} onChange={(e) => setExecTemplateId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {sopTemplates.map((t) => (
                <option key={t.id} value={t.id}>{t.title} ({t.serviceCode}:{t.stageCode})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Tugas / Tahap Sepatu</label>
            <select value={execAssignmentId} onChange={(e) => setExecAssignmentId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {openAssignments.map((a) => (
                <option key={a.id} value={a.id}>{a.shoeCode} — {a.stageName} ({a.status})</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 rounded-xl bg-[var(--surface-secondary)] p-3">
            {(sopTemplates.find((t) => t.id === execTemplateId)?.items ?? []).map((item) => (
              <label key={item.id} className="flex items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(execCheckedIds[item.id])}
                  onChange={(e) => setExecCheckedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))}
                />
                <span>{item.label}{item.mandatory ? ' *' : ''}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSopExecOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Checklist</button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Create Delivery Job */}
      <ModalDialog open={dlvModalOpen} onClose={() => setDlvModalOpen(false)} title="Buat Jadwal Pickup / Delivery" maxWidthClass="max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!dlvOrderId) return;
            const res = await onCreateDeliveryJob({
              orderId: dlvOrderId,
              pickupAddress: dlvPickupAddr.trim() || 'Workshop ReShoes',
              deliveryAddress: dlvDeliveryAddr.trim() || 'Alamat Pelanggan',
              courierType: dlvCourierType,
              courierName: dlvCourierName.trim() || 'Kurir Internal',
              courierPhone: dlvCourierPhone.trim() || undefined,
              deliveryFeeRp: dlvFeeRp,
            });
            if (res.ok) {
              setDlvPickupAddr('');
              setDlvDeliveryAddr('');
              setDlvModalOpen(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">Pilih Order</label>
            <select value={dlvOrderId} onChange={(e) => setDlvOrderId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              {orders.slice(0, 60).map((o) => (
                <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alamat Jemput</label>
            <input type="text" value={dlvPickupAddr} onChange={(e) => setDlvPickupAddr(e.target.value)} placeholder="Alamat jemput atau Workshop ReShoes" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Alamat Antar</label>
            <input type="text" required value={dlvDeliveryAddr} onChange={(e) => setDlvDeliveryAddr(e.target.value)} placeholder="Alamat tujuan pelanggan" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Jenis Kurir</label>
              <select value={dlvCourierType} onChange={(e) => setDlvCourierType(e.target.value as DeliveryCourierType)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                <option value="INTERNAL_STAFF">Staf Internal</option>
                <option value="THIRD_PARTY_COURIER">Kurir Eksternal</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Biaya Antar (Rp)</label>
              <NumericInput min={0} value={dlvFeeRp} onChange={setDlvFeeRp} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Nama Kurir</label>
              <input type="text" required value={dlvCourierName} onChange={(e) => setDlvCourierName(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-semibold">No. HP Kurir</label>
              <input type="text" value={dlvCourierPhone} onChange={(e) => setDlvCourierPhone(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDlvModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
            <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Jadwal</button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
