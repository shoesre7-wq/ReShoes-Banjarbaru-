import React, { useState } from 'react';
import {
  Award,
  BrainCircuit,
  Camera,
  CheckCircle2,
  Gift,
  MessageSquare,
  Plus,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  StatusBadge,
} from '../../components/SharedComponents';
import type {
  ClvPortfolioSummary,
  DemandForecastSummary,
  FeedbackSummary,
  LoyaltyAnalyticsSummary,
  ReferralFunnelSummary,
} from '../../domain/biCustomerAiServices';
import type { OwnerFinancialAnalytics } from '../../domain/financialEngine';
import { PRIORITY_LEVEL_LABELS } from '../../domain/financialEngine';
import type { AiNarrativeState } from '../../store/ReShoesContext';
import type {
  AiShoeAssessment,
  Customer,
  CustomerFeedback,
  CustomerMembership,
  FeedbackComplaintCategory,
  FeedbackResolutionStatus,
  FinancialPeriodFilter,
  LoyaltyConfig,
  LoyaltyTransaction,
  Order,
  ReferralRecord,
} from '../../types/models';
import { compressImageFileToDataUrl, formatDateTime, formatRupiah } from '../../utils/formatters';

interface CustomerAiPanelProps {
  section: 'CUSTOMER' | 'AI';
  customers: Customer[];
  orders: Order[];
  loyaltyConfig: LoyaltyConfig;
  loyaltySummary: LoyaltyAnalyticsSummary;
  memberships: CustomerMembership[];
  loyaltyTransactions: LoyaltyTransaction[];
  clvSummary: ClvPortfolioSummary;
  feedbackList: CustomerFeedback[];
  feedbackSummary: FeedbackSummary;
  referrals: ReferralRecord[];
  referralSummary: ReferralFunnelSummary;
  demandForecast: DemandForecastSummary;
  aiAssessments: AiShoeAssessment[];
  analytics: OwnerFinancialAnalytics;
  aiNarrativeState: AiNarrativeState;
  ownerPeriodFilter: FinancialPeriodFilter;
  ownerCustomStartMillis: number | null;
  ownerCustomEndMillis: number | null;
  onRunAiFinancialAnalysis: () => Promise<void>;
  onAdjustOrRedeemPoints: (input: {
    customerId: string;
    mode: 'OWNER_ADJUST' | 'REDEEM';
    pointsDelta: number;
    notes: string;
  }) => Promise<{ ok: boolean }>;
  onCreateFeedback: (input: {
    orderId: string;
    rating: number;
    reviewText: string;
    complaintCategory: FeedbackComplaintCategory;
  }) => Promise<{ ok: boolean }>;
  onModerateFeedback: (
    feedbackId: string,
    input: { status: FeedbackResolutionStatus; adminResponse?: string; internalNotes?: string }
  ) => Promise<{ ok: boolean }>;
  onCreateReferral: (input: {
    referrerCustomerId: string;
    referredPhone?: string;
    referredName?: string;
    minQualifyingOrderRp?: number;
    referrerRewardRp?: number;
    referredRewardRp?: number;
  }) => Promise<{ ok: boolean }>;
  onRewardOrRejectReferral: (referralId: string, action: 'REWARD' | 'REJECT', reason?: string) => Promise<{ ok: boolean }>;
  onRunCopilot: (params: {
    question: string;
    periodFilter?: FinancialPeriodFilter;
    customStartMillis?: number;
    customEndMillis?: number;
  }) => Promise<{ ok: boolean; answer?: string; modelUsed?: string; groundedMetrics?: Record<string, unknown>; error?: string }>;
  onRunShoeAssessment: (params: {
    imageDataUrl: string;
    brandHint?: string;
    notes?: string;
  }) => Promise<{ ok: boolean; assessment?: AiShoeAssessment; error?: string }>;
  onApproveShoeAssessment: (
    assessmentId: string,
    input: { humanVerified: boolean; pricingApproved: boolean; humanNotes?: string }
  ) => Promise<{ ok: boolean }>;
  showToast: (msg: string, tone?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const CommandCenterCustomerAiPanel: React.FC<CustomerAiPanelProps> = ({
  section,
  customers,
  orders,
  loyaltySummary,
  memberships,
  loyaltyTransactions,
  clvSummary,
  feedbackList,
  feedbackSummary,
  referrals,
  referralSummary,
  demandForecast,
  aiAssessments,
  analytics,
  aiNarrativeState,
  ownerPeriodFilter,
  ownerCustomStartMillis,
  ownerCustomEndMillis,
  onRunAiFinancialAnalysis,
  onAdjustOrRedeemPoints,
  onCreateFeedback,
  onModerateFeedback,
  onCreateReferral,
  onRewardOrRejectReferral,
  onRunCopilot,
  onRunShoeAssessment,
  onApproveShoeAssessment,
  showToast,
}) => {
  const [customerTab, setCustomerTab] = useState<'LOYALTY' | 'CLV' | 'FEEDBACK' | 'REFERRAL'>('LOYALTY');
  const [aiTab, setAiTab] = useState<'COPILOT' | 'DEMAND' | 'VISION' | 'EXEC_REPORT'>('COPILOT');
  const [memberPage, setMemberPage] = useState(1);
  const [loyaltyTxPage, setLoyaltyTxPage] = useState(1);
  const [clvPage, setClvPage] = useState(1);
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [referralPage, setReferralPage] = useState(1);
  const [visionPage, setVisionPage] = useState(1);

  // Loyalty Point Modal
  const [ptsModalOpen, setPtsModalOpen] = useState(false);
  const [ptsCustomerId, setPtsCustomerId] = useState(customers[0]?.id ?? '');
  const [ptsMode, setPtsMode] = useState<'OWNER_ADJUST' | 'REDEEM'>('OWNER_ADJUST');
  const [ptsDelta, setPtsDelta] = useState(10);
  const [ptsNotes, setPtsNotes] = useState('');

  // Feedback Modal
  const [fbModalOpen, setFbModalOpen] = useState(false);
  const [fbOrderId, setFbOrderId] = useState(orders[0]?.id ?? '');
  const [fbRating, setFbRating] = useState(5);
  const [fbCategory, setFbCategory] = useState<FeedbackComplaintCategory>('NONE');
  const [fbText, setFbText] = useState('');

  // Referral Modal
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [refCustomerId, setRefCustomerId] = useState(customers[0]?.id ?? '');
  const [refName, setRefName] = useState('');
  const [refPhone, setRefPhone] = useState('');
  const [refMinOrder, setRefMinOrder] = useState(75_000);
  const [refReward, setRefReward] = useState(15_000);

  // Copilot State
  const [copilotQ, setCopilotQ] = useState('Bagaimana kondisi margin laba bersih, runway kas, dan bottleneck produksi periode ini?');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotAns, setCopilotAns] = useState<{ answer: string; modelUsed?: string } | null>(null);

  // Vision Shoe Assessment State
  const [visionPhotoUrl, setVisionPhotoUrl] = useState<string | null>(null);
  const [visionBrand, setVisionBrand] = useState('');
  const [visionNotes, setVisionNotes] = useState('');
  const [visionBusy, setVisionBusy] = useState(false);
  const [reviewCheckById, setReviewCheckById] = useState<Record<string, { humanVerified: boolean; pricingApproved: boolean; notes: string }>>({});

  const paginateRows = <T,>(items: T[], page: number, size: number) => {
    const safePage = Math.min(Math.max(1, page), Math.max(1, Math.ceil(items.length / size)));
    return {
      safePage,
      rows: items.slice((safePage - 1) * size, safePage * size),
    };
  };

  if (section === 'CUSTOMER') {
    const pagedMemberships = paginateRows(memberships, memberPage, 6);
    const pagedLoyaltyTx = paginateRows(loyaltyTransactions, loyaltyTxPage, 6);
    const pagedClv = paginateRows(clvSummary.topCustomers, clvPage, 8);
    const pagedFeedback = paginateRows(feedbackList, feedbackPage, 5);
    const pagedReferrals = paginateRows(referrals, referralPage, 6);

    return (
      <div className="space-y-3">
        <CompactTabBar
          tabs={[
            { id: 'LOYALTY', label: 'Loyalty & Tier' },
            { id: 'CLV', label: 'Customer Lifetime Value (CLV)' },
            {
              id: 'FEEDBACK',
              label: 'Feedback & Keluhan',
              count: feedbackSummary.negativeAlertsCount > 0 ? feedbackSummary.negativeAlertsCount : undefined,
            },
            { id: 'REFERRAL', label: 'Referral Program' },
          ]}
          activeTab={customerTab}
          onChange={(next) => {
            setCustomerTab(next);
            setMemberPage(1);
            setLoyaltyTxPage(1);
            setClvPage(1);
            setFeedbackPage(1);
            setReferralPage(1);
          }}
          ariaLabel="Sub-menu customer & loyalty"
        />

        {/* LOYALTY */}
        {customerTab === 'LOYALTY' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiMetricCard title="Total Member" value={`${loyaltySummary.totalMembers}`} subtitle={`VIP ${loyaltySummary.tierDistribution.VIP} • Gold ${loyaltySummary.tierDistribution.GOLD}`} accent="purple" icon={<Award className="h-4 w-4" />} />
                <KpiMetricCard title="Poin Beredar" value={`${loyaltySummary.totalPointsOutstanding.toLocaleString('id-ID')} pt`} subtitle={`Estimasi liabilitas ${formatRupiah(loyaltySummary.estimatedLiabilityRp)}`} accent="gold" />
                <KpiMetricCard title="Poin Diterbitkan" value={`+${loyaltySummary.pointsIssuedInPeriod}`} subtitle="Periode aktif" accent="success" />
                <KpiMetricCard title="Poin Ditukar" value={`${loyaltySummary.pointsRedeemedInPeriod}`} subtitle="Periode aktif" accent="info" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPtsCustomerId(customers[0]?.id ?? '');
                  setPtsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Kelola / Tukar Poin
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ReShoesCard className="space-y-2.5 text-xs">
                <h4 className="text-sm font-extrabold">Daftar Member &amp; Tier ({memberships.length})</h4>
                {memberships.length === 0 ? (
                  <p className="text-[var(--text-muted)]">Belum ada member loyalty. Poin bertambah otomatis saat pembayaran POS order lunas/terbayar.</p>
                ) : (
                  <div className="space-y-2">
                    {pagedMemberships.rows.map((m) => (
                      <div key={m.customerId} className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold">{m.customerName}</span>
                            <StatusBadge label={m.tier} tone={m.tier === 'VIP' ? 'gold' : m.tier === 'GOLD' ? 'warning' : 'info'} />
                          </div>
                          <div className="text-[10px] text-[var(--text-muted)]">
                            Lifetime earned: {m.lifetimePointsEarned} pt • Redeemed: {m.lifetimePointsRedeemed} pt
                          </div>
                        </div>
                        <div className="font-mono-num text-sm font-extrabold text-[var(--brand-gold)]">
                          {m.pointsBalance} pt
                        </div>
                      </div>
                    ))}
                    {memberships.length > 6 && (
                      <PaginationBar
                        currentPage={pagedMemberships.safePage}
                        totalItems={memberships.length}
                        pageSize={6}
                        onPageChange={setMemberPage}
                        itemLabel="member"
                      />
                    )}
                  </div>
                )}
              </ReShoesCard>

              <ReShoesCard className="space-y-2.5 text-xs">
                <h4 className="text-sm font-extrabold">Ledger Transaksi Poin ({loyaltyTransactions.length})</h4>
                {loyaltyTransactions.length === 0 ? (
                  <p className="text-[var(--text-muted)]">Belum ada mutasi poin loyalty.</p>
                ) : (
                  <div className="space-y-2">
                    {pagedLoyaltyTx.rows.map((tx) => (
                      <div key={tx.id} className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                        <div>
                          <div className="font-bold">{tx.notes}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{tx.txType} • {formatDateTime(tx.createdAt)}</div>
                        </div>
                        <span className={`font-mono-num font-extrabold ${tx.pointsDelta >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}`}>
                          {tx.pointsDelta >= 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pt
                        </span>
                      </div>
                    ))}
                    {loyaltyTransactions.length > 6 && (
                      <PaginationBar
                        currentPage={pagedLoyaltyTx.safePage}
                        totalItems={loyaltyTransactions.length}
                        pageSize={6}
                        onPageChange={setLoyaltyTxPage}
                        itemLabel="mutasi"
                      />
                    )}
                  </div>
                )}
              </ReShoesCard>
            </div>
          </div>
        )}

        {/* CLV */}
        {customerTab === 'CLV' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiMetricCard title="Pelanggan Dievaluasi" value={`${clvSummary.totalCustomersEvaluated}`} icon={<Users className="h-4 w-4" />} accent="info" />
              <KpiMetricCard title="Rata-rata Historical CLV" value={formatRupiah(clvSummary.avgHistoricalClvRp)} subtitle="Contribution Margin aktual" accent="gold" />
              <KpiMetricCard title="Prediksi CLV 12 Bulan" value={formatRupiah(clvSummary.avgPredicted12mClvRp)} subtitle="Berdasar frekuensi & recency" accent="success" />
              <KpiMetricCard title="Repeat Customer Rate" value={clvSummary.repeatCustomerRatePct !== null ? `${clvSummary.repeatCustomerRatePct}%` : 'N/A'} subtitle="Order >= 2x lunas/DP" accent="purple" />
            </div>

            <ReShoesCard className="space-y-3 text-xs">
              <h4 className="text-sm font-extrabold">Peringkat Customer Lifetime Value (Berbasis Margin Kontribusi)</h4>
              {clvSummary.topCustomers.length === 0 ? (
                <p className="text-[var(--text-muted)]">Belum ada data pelanggan tercatat.</p>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                          <th className="py-2">Pelanggan</th>
                          <th className="py-2 text-right">Order Lunas</th>
                          <th className="py-2 text-right">Revenue Hist.</th>
                          <th className="py-2 text-right">CLV Kontribusi</th>
                          <th className="py-2 text-right">Retensi</th>
                          <th className="py-2 text-right">Prediksi 12B</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--divider-subtle)]">
                        {pagedClv.rows.map((row) => (
                          <tr key={row.customerId}>
                            <td className="py-2">
                              <div className="font-bold">{row.customerName}</div>
                              <div className="text-[10px] text-[var(--text-muted)]">{row.customerCode} • Terakhir {row.daysSinceLastOrder} hr lalu</div>
                            </td>
                            <td className="font-mono-num py-2 text-right">{row.paidOrdersCount}</td>
                            <td className="font-mono-num py-2 text-right">{formatRupiah(row.historicalRevenueRp)}</td>
                            <td className="font-mono-num py-2 text-right font-bold">{formatRupiah(row.historicalContributionClvRp)}</td>
                            <td className="font-mono-num py-2 text-right">{row.retentionProbabilityPct}%</td>
                            <td className="font-mono-num py-2 text-right font-extrabold text-[var(--success)]">{formatRupiah(row.predicted12mClvRp)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {clvSummary.topCustomers.length > 8 && (
                    <PaginationBar
                      currentPage={pagedClv.safePage}
                      totalItems={clvSummary.topCustomers.length}
                      pageSize={8}
                      onPageChange={setClvPage}
                      itemLabel="pelanggan"
                    />
                  )}
                </>
              )}
            </ReShoesCard>
          </div>
        )}

        {/* FEEDBACK */}
        {customerTab === 'FEEDBACK' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiMetricCard title="Rating Rata-rata" value={feedbackSummary.averageRating !== null ? `${feedbackSummary.averageRating} / 5` : 'N/A'} icon={<Star className="h-4 w-4" />} accent="gold" />
                <KpiMetricCard title="Total Ulasan" value={`${feedbackSummary.totalCount}`} accent="info" />
                <KpiMetricCard title="Alert Rating Rendah (<=2)" value={`${feedbackSummary.negativeAlertsCount}`} accent={feedbackSummary.negativeAlertsCount > 0 ? 'error' : 'success'} />
                <KpiMetricCard title="Belum Diselesaikan" value={`${feedbackSummary.unresolvedCount}`} accent={feedbackSummary.unresolvedCount > 0 ? 'warning' : 'success'} />
              </div>
              <button
                type="button"
                onClick={() => {
                  setFbOrderId(orders[0]?.id ?? '');
                  setFbModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Catat Feedback
              </button>
            </div>

            {feedbackList.length === 0 ? (
              <EmptyStateCard icon={<MessageSquare className="h-6 w-6" />} title="Belum Ada Ulasan Pelanggan" subtitle="Catat rating dan keluhan pelanggan pasca order untuk moderasi cepat." />
            ) : (
              <div className="space-y-2.5">
                {pagedFeedback.rows.map((fb) => (
                  <ReShoesCard key={fb.id} className="space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-extrabold">{fb.customerName} ({fb.orderNumber})</span>
                          <StatusBadge label={`${fb.rating}/5 ★`} tone={fb.rating <= 2 ? 'error' : fb.rating === 3 ? 'warning' : 'success'} />
                          <StatusBadge label={fb.status} tone={fb.status === 'RESOLVED' ? 'success' : fb.status === 'ESCALATED' ? 'error' : 'info'} />
                        </div>
                        <p className="mt-1 text-[var(--text-secondary)]">{fb.reviewText}</p>
                        {fb.complaintCategory !== 'NONE' && (
                          <div className="text-[10px] text-[var(--text-muted)]">Kategori keluhan: {fb.complaintCategory}</div>
                        )}
                      </div>
                      <div className="flex gap-1.5">
                        {fb.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => void onModerateFeedback(fb.id, { status: 'RESOLVED', adminResponse: 'Sudah ditindaklanjuti Owner' })}
                            className="rounded-lg bg-[var(--success-bg)] px-2.5 py-1 font-bold text-[var(--success)]"
                          >
                            Tandai Selesai
                          </button>
                        )}
                        {fb.status !== 'HIDDEN' && (
                          <button
                            type="button"
                            onClick={() => void onModerateFeedback(fb.id, { status: 'HIDDEN' })}
                            className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 font-semibold"
                          >
                            Arsipkan
                          </button>
                        )}
                      </div>
                    </div>
                  </ReShoesCard>
                ))}
                {feedbackList.length > 5 && (
                  <PaginationBar
                    currentPage={pagedFeedback.safePage}
                    totalItems={feedbackList.length}
                    pageSize={5}
                    onPageChange={setFeedbackPage}
                    itemLabel="ulasan"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* REFERRALS */}
        {customerTab === 'REFERRAL' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-2 gap-3 lg:grid-cols-4">
                <KpiMetricCard title="Total Kode Referral" value={`${referralSummary.totalCodes}`} icon={<Gift className="h-4 w-4" />} accent="purple" />
                <KpiMetricCard title="Qualified (Order Lunas)" value={`${referralSummary.qualifiedCount}`} accent="info" />
                <KpiMetricCard title="Conversion Rate" value={referralSummary.conversionRatePct !== null ? `${referralSummary.conversionRatePct}%` : 'N/A'} accent="success" />
                <KpiMetricCard title="Reward Diberikan" value={formatRupiah(referralSummary.totalRewardsPaidRp)} accent="gold" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setRefCustomerId(customers[0]?.id ?? '');
                  setRefModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Referral
              </button>
            </div>

            {referrals.length === 0 ? (
              <EmptyStateCard icon={<Gift className="h-6 w-6" />} title="Belum Ada Data Referral" subtitle="Buat kode referral unik pelanggan; sistem menolak self-referral dan mencairkan reward hanya setelah order lunas." />
            ) : (
              <div className="space-y-2.5">
                {pagedReferrals.rows.map((r) => (
                  <ReShoesCard key={r.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num font-extrabold">{r.referralCode}</span>
                        <StatusBadge
                          label={r.status}
                          tone={r.status === 'REWARDED' ? 'success' : r.status === 'REJECTED' ? 'error' : r.status === 'QUALIFIED' ? 'info' : 'neutral'}
                        />
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Pengajak: {r.referrerName} → Teman: {r.referredName || r.referredPhone || 'Belum diisi'} • Reward {formatRupiah(r.referrerRewardRp)}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {r.status === 'QUALIFIED' && (
                        <button
                          type="button"
                          onClick={() => void onRewardOrRejectReferral(r.id, 'REWARD')}
                          className="rounded-lg bg-[var(--success-bg)] px-2.5 py-1 font-bold text-[var(--success)]"
                        >
                          Cairkan Reward
                        </button>
                      )}
                      {r.status !== 'REWARDED' && r.status !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => void onRewardOrRejectReferral(r.id, 'REJECT', 'Dibatalkan Owner')}
                          className="rounded-lg bg-[var(--error-bg)] px-2.5 py-1 font-bold text-[var(--error)]"
                        >
                          Tolak
                        </button>
                      )}
                    </div>
                  </ReShoesCard>
                ))}
                {referrals.length > 6 && (
                  <PaginationBar
                    currentPage={pagedReferrals.safePage}
                    totalItems={referrals.length}
                    pageSize={6}
                    onPageChange={setReferralPage}
                    itemLabel="referral"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Modal: Points */}
        <ModalDialog open={ptsModalOpen} onClose={() => setPtsModalOpen(false)} title="Kelola Poin Loyalty Member" maxWidthClass="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!ptsCustomerId || ptsDelta === 0) return;
              const res = await onAdjustOrRedeemPoints({
                customerId: ptsCustomerId,
                mode: ptsMode,
                pointsDelta: ptsDelta,
                notes: ptsNotes.trim() || ptsMode,
              });
              if (res.ok) {
                setPtsNotes('');
                setPtsModalOpen(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-semibold">Pelanggan</label>
              <select value={ptsCustomerId} onChange={(e) => setPtsCustomerId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Aksi</label>
                <select value={ptsMode} onChange={(e) => setPtsMode(e.target.value as 'OWNER_ADJUST' | 'REDEEM')} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                  <option value="OWNER_ADJUST">Penyesuaian Owner</option>
                  <option value="REDEEM">Tukar Poin (Redeem)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Jumlah Poin</label>
                <NumericInput allowNegative min={-10000} value={ptsDelta} onChange={setPtsDelta} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan</label>
              <input type="text" required value={ptsNotes} onChange={(e) => setPtsNotes(e.target.value)} placeholder="Misal: Bonus member loyal / Diskon tukar poin" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPtsModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Poin</button>
            </div>
          </form>
        </ModalDialog>

        {/* Modal: Feedback */}
        <ModalDialog open={fbModalOpen} onClose={() => setFbModalOpen(false)} title="Catat Feedback Pelanggan" maxWidthClass="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!fbOrderId) return;
              const res = await onCreateFeedback({
                orderId: fbOrderId,
                rating: fbRating,
                reviewText: fbText.trim() || '-',
                complaintCategory: fbCategory,
              });
              if (res.ok) {
                setFbText('');
                setFbModalOpen(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-semibold">Order</label>
              <select value={fbOrderId} onChange={(e) => setFbOrderId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                {orders.slice(0, 60).map((o) => (
                  <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Rating (1–5)</label>
                <NumericInput min={1} max={5} value={fbRating} onChange={setFbRating} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Kategori Keluhan</label>
                <select value={fbCategory} onChange={(e) => setFbCategory(e.target.value as FeedbackComplaintCategory)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                  <option value="NONE">Tidak Ada (Positif)</option>
                  <option value="QUALITY">Kualitas Hasil</option>
                  <option value="DELAY">Keterlambatan</option>
                  <option value="COMMUNICATION">Komunikasi</option>
                  <option value="DELIVERY">Pengantaran</option>
                  <option value="PRICING">Harga</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Ulasan Pelanggan</label>
              <textarea rows={3} required value={fbText} onChange={(e) => setFbText(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setFbModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Ulasan</button>
            </div>
          </form>
        </ModalDialog>

        {/* Modal: Referral */}
        <ModalDialog open={refModalOpen} onClose={() => setRefModalOpen(false)} title="Buat Referral Baru" maxWidthClass="max-w-md">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!refCustomerId) return;
              const res = await onCreateReferral({
                referrerCustomerId: refCustomerId,
                referredName: refName.trim() || undefined,
                referredPhone: refPhone.trim() || undefined,
                minQualifyingOrderRp: refMinOrder,
                referrerRewardRp: refReward,
                referredRewardRp: refReward,
              });
              if (res.ok) {
                setRefName('');
                setRefPhone('');
                setRefModalOpen(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-semibold">Pelanggan Pengajak (Referrer)</label>
              <select value={refCustomerId} onChange={(e) => setRefCustomerId(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.phone})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Nama Teman</label>
                <input type="text" value={refName} onChange={(e) => setRefName(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">No. HP Teman</label>
                <input type="text" value={refPhone} onChange={(e) => setRefPhone(e.target.value)} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Min. Order Lunas (Rp)</label>
                <NumericInput min={0} value={refMinOrder} onChange={setRefMinOrder} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Reward Pengajak (Rp)</label>
                <NumericInput min={0} value={refReward} onChange={setRefReward} className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setRefModalOpen(false)} className="rounded-xl border border-[var(--border-default)] px-3.5 py-2 font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]">Simpan Referral</button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  }

  // SECTION: AI INTELLIGENCE
  const pagedAssessments = paginateRows(aiAssessments, visionPage, 4);

  return (
    <div className="space-y-3">
      <CompactTabBar
        tabs={[
          { id: 'COPILOT', label: 'AI Business Copilot' },
          { id: 'DEMAND', label: 'AI Demand Forecasting' },
          { id: 'VISION', label: 'AI Shoe Assessment (Human-Verified)' },
          { id: 'EXEC_REPORT', label: 'Narasi Eksekutif 8-Bagian' },
        ]}
        activeTab={aiTab}
        onChange={(next) => {
          setAiTab(next);
          setVisionPage(1);
        }}
        ariaLabel="Sub-menu intelijen AI"
      />

      {/* AI COPILOT */}
      {aiTab === 'COPILOT' && (
        <div className="space-y-3">
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <BrainCircuit className="h-4 w-4 text-[var(--brand-gold)]" />
              <h4 className="text-sm font-extrabold">Owner AI Business Copilot (Grounded pada Metrik Server)</h4>
            </div>
            <p className="text-[var(--text-secondary)]">
              Ajukan pertanyaan strategis seputar P&amp;L, runway kas, kapasitas teknisi, BEP, atau prioritas tindakan.
              Jawaban memakai metrik aktual terverifikasi dari server (Gemini + fallback deterministik).
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Layanan mana paling menguntungkan dan mana perlu optimasi harga?',
                'Berapa target pasang sepatu untuk mencapai Break-Even Point bulan ini?',
                'Apakah kapasitas teknisi cukup untuk prediksi permintaan 30 hari depan?',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCopilotQ(preset)}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-medium hover:text-[var(--text-primary)]"
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!copilotQ.trim()) return;
                setCopilotLoading(true);
                const res = await onRunCopilot({
                  question: copilotQ.trim(),
                  periodFilter: ownerPeriodFilter,
                  customStartMillis: ownerCustomStartMillis ?? undefined,
                  customEndMillis: ownerCustomEndMillis ?? undefined,
                });
                setCopilotLoading(false);
                if (res.ok && res.answer) {
                  setCopilotAns({ answer: res.answer, modelUsed: res.modelUsed });
                } else {
                  showToast(res.error || 'Copilot gagal merespons.', 'error');
                }
              }}
              className="space-y-2"
            >
              <textarea
                rows={3}
                value={copilotQ}
                onChange={(e) => setCopilotQ(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3"
              />
              <button
                type="submit"
                disabled={copilotLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5B339] px-4 py-2 text-xs font-extrabold text-[#101C28] disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                {copilotLoading ? 'Memproses Metrik Workshop...' : 'Tanya AI Business Copilot'}
              </button>
            </form>
          </ReShoesCard>

          {copilotAns && (
            <ReShoesCard className="space-y-2 border-[var(--brand-gold)]/50 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[var(--brand-gold)]">Rekomendasi Copilot Owner</span>
                {copilotAns.modelUsed && <StatusBadge label={copilotAns.modelUsed} tone="info" />}
              </div>
              <div className="whitespace-pre-wrap leading-relaxed text-[var(--text-primary)]">{copilotAns.answer}</div>
            </ReShoesCard>
          )}
        </div>
      )}

      {/* AI DEMAND FORECAST */}
      {aiTab === 'DEMAND' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiMetricCard title="Prediksi 7 Hari" value={`${demandForecast.next7dTotalPairs} psg`} icon={<TrendingUp className="h-4 w-4" />} accent="info" />
            <KpiMetricCard title="Prediksi 30 Hari" value={`${demandForecast.next30dTotalPairs} psg`} subtitle={`Rentang ${demandForecast.next30dRangeText}`} accent="gold" />
            <KpiMetricCard title="Hari Tersibuk (Peak)" value={demandForecast.peakDayName} subtitle={`Rata-rata ${demandForecast.dailyPredictedAvgPairs} psg/hr`} accent="purple" />
            <KpiMetricCard title="Kecukupan Data" value={demandForecast.dataSufficiency} accent={demandForecast.dataSufficiency === 'HIGH' ? 'success' : 'warning'} />
          </div>

          <ReShoesCard className="border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
            <div className="font-bold text-[var(--info)]">Analisa Dampak Kapasitas</div>
            <p className="mt-1 text-[var(--text-primary)]">{demandForecast.capacityImpactNote}</p>
          </ReShoesCard>

          <ReShoesCard className="space-y-3 text-xs">
            <h4 className="text-sm font-extrabold">Prediksi Permintaan per Jenis Layanan (30 Hari Mendatang)</h4>
            {demandForecast.byService.length === 0 ? (
              <p className="text-[var(--text-muted)]">Belum ada histori order 30 hari terakhir untuk breakdown layanan.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-left text-[11px] text-[var(--text-muted)]">
                      <th className="py-2">Kode Layanan</th>
                      <th className="py-2 text-right">Histori 30h</th>
                      <th className="py-2 text-right">Prediksi 7h</th>
                      <th className="py-2 text-right">Prediksi 30h</th>
                      <th className="py-2 text-right">Rentang Keyakinan (Low–High)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-subtle)]">
                    {demandForecast.byService.map((row) => (
                      <tr key={row.serviceCode}>
                        <td className="py-2 font-bold">{row.serviceCode}</td>
                        <td className="font-mono-num py-2 text-right">{row.historical30dPairs} psg</td>
                        <td className="font-mono-num py-2 text-right">{row.predictedNext7dPairs} psg</td>
                        <td className="font-mono-num py-2 text-right font-extrabold">{row.predictedNext30dPairs} psg</td>
                        <td className="font-mono-num py-2 text-right">{row.lowBound30d} – {row.highBound30d} psg</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </ReShoesCard>
        </div>
      )}

      {/* AI VISION ASSESSMENT */}
      {aiTab === 'VISION' && (
        <div className="space-y-4">
          <ReShoesCard className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-[var(--brand-gold)]" />
              <h4 className="text-sm font-extrabold">Analisa Kondisi Sepatu AI (Draf — Wajib Verifikasi Manual Owner)</h4>
            </div>
            <p className="text-[var(--text-secondary)]">
              Unggah foto sepatu untuk mendapat draf analisa material, tingkat noda, risiko sol lepas, dan saran layanan.
              Estimasi harga hanya menjadi valid setelah Owner mencentang <strong>Verifikasi Kondisi</strong> dan <strong>Approval Harga</strong>.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold">Petunjuk Merek (Opsional)</label>
                <input type="text" value={visionBrand} onChange={(e) => setVisionBrand(e.target.value)} placeholder="Misal: Nike Air Jordan / Suede" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Catatan Tambahan</label>
                <input type="text" value={visionNotes} onChange={(e) => setVisionNotes(e.target.value)} placeholder="Misal: Menguning di midsole" className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2" />
              </div>
              <div className="flex items-end gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 font-bold">
                  <Camera className="h-3.5 w-3.5" />
                  {visionPhotoUrl ? 'Ganti Foto' : 'Pilih Foto Sepatu'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      try {
                        const { dataUrl } = await compressImageFileToDataUrl(f, 960, 0.78);
                        setVisionPhotoUrl(dataUrl);
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Gagal memuat foto.', 'error');
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={!visionPhotoUrl || visionBusy}
                  onClick={async () => {
                    if (!visionPhotoUrl) return;
                    setVisionBusy(true);
                    await onRunShoeAssessment({
                      imageDataUrl: visionPhotoUrl,
                      brandHint: visionBrand.trim() || undefined,
                      notes: visionNotes.trim() || undefined,
                    });
                    setVisionBusy(false);
                  }}
                  className="rounded-xl bg-[#E5B339] px-3.5 py-2 font-extrabold text-[#101C28] disabled:opacity-50"
                >
                  {visionBusy ? 'Menganalisa...' : 'Analisa AI'}
                </button>
              </div>
            </div>
          </ReShoesCard>

          {aiAssessments.length === 0 ? (
            <EmptyStateCard icon={<Camera className="h-6 w-6" />} title="Belum Ada Riwayat Analisa Foto AI" subtitle="Unggah foto kondisi sepatu di atas untuk membuat draf assessment yang dapat diverifikasi." />
          ) : (
            <div className="space-y-3">
              {pagedAssessments.rows.map((asmt) => {
                const draft = reviewCheckById[asmt.id] ?? {
                  humanVerified: asmt.humanVerified,
                  pricingApproved: asmt.pricingApproved,
                  notes: asmt.humanNotes ?? '',
                };
                return (
                  <ReShoesCard key={asmt.id} className="space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold">{asmt.brandHint || 'Sepatu Pelanggan'}</span>
                          <StatusBadge label={`Confidence ${asmt.confidencePct}%`} tone="info" />
                          <StatusBadge
                            label={asmt.pricingApproved ? 'Harga Disetujui Owner' : asmt.humanVerified ? 'Kondisi Terverifikasi' : 'Menunggu Verifikasi Manusia'}
                            tone={asmt.pricingApproved ? 'success' : 'warning'}
                          />
                        </div>
                        <div className="mt-1 text-[var(--text-secondary)]">
                          Material: {asmt.materialObserved} • Noda: {asmt.stainSeverity} • Risiko Sol: {asmt.soleSeparationRisk}
                        </div>
                        <p className="mt-1 text-[var(--text-muted)]">{asmt.structuralNotes}</p>
                      </div>
                      <span className="text-[10px] text-[var(--text-muted)]">{formatDateTime(asmt.createdAt)}</span>
                    </div>

                    {asmt.suggestedServices.length > 0 && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {asmt.suggestedServices.map((s, idx) => (
                          <div key={idx} className="rounded-xl bg-[var(--surface-secondary)] p-2.5">
                            <div className="flex justify-between font-bold">
                              <span>{s.serviceName}</span>
                              <span className="font-mono-num">{formatRupiah(s.estimatedPriceRp)}</span>
                            </div>
                            <div className="text-[10px] text-[var(--text-muted)]">{s.rationale}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2">
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="inline-flex items-center gap-1.5 font-semibold">
                          <input
                            type="checkbox"
                            checked={draft.humanVerified}
                            onChange={(e) =>
                              setReviewCheckById((p) => ({
                                ...p,
                                [asmt.id]: { ...draft, humanVerified: e.target.checked, pricingApproved: e.target.checked ? draft.pricingApproved : false },
                              }))
                            }
                          />
                          Verifikasi Kondisi Fisik
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-semibold">
                          <input
                            type="checkbox"
                            disabled={!draft.humanVerified}
                            checked={draft.pricingApproved}
                            onChange={(e) =>
                              setReviewCheckById((p) => ({
                                ...p,
                                [asmt.id]: { ...draft, pricingApproved: e.target.checked },
                              }))
                            }
                          />
                          Setujui Estimasi Harga
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void onApproveShoeAssessment(asmt.id, {
                            humanVerified: draft.humanVerified,
                            pricingApproved: draft.pricingApproved,
                            humanNotes: draft.notes,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-xl bg-[var(--primary)] px-3 py-1.5 font-bold text-[var(--text-inverted)]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Simpan Verifikasi
                      </button>
                    </div>
                  </ReShoesCard>
                );
              })}
              {aiAssessments.length > 4 && (
                <PaginationBar
                  currentPage={pagedAssessments.safePage}
                  totalItems={aiAssessments.length}
                  pageSize={4}
                  onPageChange={setVisionPage}
                  itemLabel="analisa"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* EXISTING 8-PART EXECUTIVE AI FINANCIAL NARRATIVE */}
      {aiTab === 'EXEC_REPORT' && (
        <div className="space-y-4">
          <ReShoesCard className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold">Executive Financial Controller AI (Gemini)</h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Menghasilkan narasi analitis 8-bagian berbasis angka aktual terverifikasi + analisis deterministik lokal.
              </p>
            </div>
            <button
              type="button"
              disabled={aiNarrativeState.status === 'loading'}
              onClick={onRunAiFinancialAnalysis}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E5B339] px-4 py-2.5 text-xs font-extrabold text-[#101C28] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {aiNarrativeState.status === 'loading' ? 'Menganalisis...' : 'Analisis AI Eksekutif (Gemini)'}
            </button>
          </ReShoesCard>

          {aiNarrativeState.status === 'error' && (
            <ReShoesCard className="border-[var(--warning)]/40 bg-[var(--warning-bg)] text-xs text-[var(--warning)]">
              <div className="font-bold">Catatan Layanan AI Server:</div>
              <p className="mt-1">{aiNarrativeState.message}</p>
            </ReShoesCard>
          )}

          {aiNarrativeState.status === 'success' && (
            <ReShoesCard className="space-y-2 border-[var(--brand-gold)]/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-[var(--brand-gold)]">Hasil Narasi Gemini AI</span>
                <span className="text-[11px] text-[var(--text-muted)]">{formatDateTime(aiNarrativeState.generatedAt)}</span>
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-primary)]">{aiNarrativeState.text}</div>
            </ReShoesCard>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ReShoesCard className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-extrabold">1. Executive Summary</h4>
                <StatusBadge
                  label={`Prioritas: ${PRIORITY_LEVEL_LABELS[analytics.narrative.priorityLevel]}`}
                  tone={analytics.narrative.priorityLevel === 'HIGH' ? 'error' : analytics.narrative.priorityLevel === 'MEDIUM' ? 'warning' : 'success'}
                />
              </div>
              <p className="whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{analytics.narrative.executiveSummary}</p>
            </ReShoesCard>
            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">2. Financial Performance</h4>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-[var(--text-secondary)]">{analytics.narrative.financialPerformance}</pre>
            </ReShoesCard>
            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">3. Operational Performance</h4>
              <p className="whitespace-pre-line leading-relaxed text-[var(--text-secondary)]">{analytics.narrative.operationalPerformance}</p>
            </ReShoesCard>
            <ReShoesCard className="space-y-2 text-xs">
              <h4 className="font-extrabold">4. Business Risk</h4>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-[var(--text-secondary)]">{analytics.narrative.businessRisk}</pre>
            </ReShoesCard>
          </div>
        </div>
      )}
    </div>
  );
};
