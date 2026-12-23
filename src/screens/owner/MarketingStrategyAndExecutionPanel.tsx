import React, { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ClipboardCopy,
  FlaskConical,
  Megaphone,
  Plus,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import {
  EmptyStateCard,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../../components/SharedComponents';
import type { MarketingOverviewPayload } from '../../store/ReShoesContext';
import type {
  MarketingCampaignDraft,
  MarketingCampaignStatus,
  MarketingChannelType,
  MarketingExperiment,
  MarketingExperimentStatus,
  MarketingRecommendation,
  MarketingRecommendationStatus,
} from '../../types/models';
import { formatDateTime, formatRupiah } from '../../utils/formatters';
import type { MarketingSubmenuId } from './MarketingOverviewAndResearchPanel';

interface StrategyPanelProps {
  activeTab: MarketingSubmenuId;
  overview: MarketingOverviewPayload;
  onDecideRecommendation: (recId: string, status: MarketingRecommendationStatus, ownerNotes?: string) => Promise<void>;
  onSaveCampaign: (input: {
    id?: string;
    recommendationId?: string | null;
    title: string;
    channel: MarketingChannelType;
    targetSegment: string;
    objective: string;
    headline: string;
    copyText: string;
    ctaText: string;
    promoOffer?: string | null;
    budgetRp?: number;
    status?: MarketingCampaignStatus;
    notes?: string | null;
  }) => Promise<void>;
  onSaveExperiment: (input: {
    id?: string;
    campaignId?: string | null;
    recommendationId?: string | null;
    title: string;
    hypothesis: string;
    metricTarget: string;
    baselineValue: string;
    targetValue: string;
    actualValue?: string | null;
    sampleSize?: number;
    status?: MarketingExperimentStatus;
    learnings?: string | null;
  }) => Promise<void>;
}

const REC_STATUS_TONE: Record<MarketingRecommendationStatus, 'success' | 'info' | 'warning' | 'error' | 'neutral'> = {
  PROPOSED: 'info',
  NEED_OWNER_APPROVAL: 'warning',
  APPROVED: 'success',
  REJECTED: 'error',
  IN_PROGRESS: 'info',
  IMPLEMENTED: 'success',
};

const CAMP_STATUS_TONE: Record<MarketingCampaignStatus, 'success' | 'info' | 'warning' | 'error' | 'neutral'> = {
  DRAFT: 'neutral',
  PENDING_OWNER_APPROVAL: 'warning',
  APPROVED: 'success',
  ACTIVE: 'success',
  PAUSED: 'info',
  COMPLETED: 'neutral',
  REJECTED: 'error',
};

const EXP_STATUS_TONE: Record<MarketingExperimentStatus, 'success' | 'info' | 'warning' | 'error' | 'neutral'> = {
  PLANNED: 'neutral',
  RUNNING: 'info',
  WON: 'success',
  LOST: 'error',
  INCONCLUSIVE: 'warning',
};

export const MarketingStrategyAndExecutionPanel: React.FC<StrategyPanelProps> = ({
  activeTab,
  overview,
  onDecideRecommendation,
  onSaveCampaign,
  onSaveExperiment,
}) => {
  const { recommendations, campaigns, experiments, internal } = overview;

  const [recNotesMap, setRecNotesMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [recPage, setRecPage] = useState(1);
  const [campPage, setCampPage] = useState(1);
  const [expPage, setExpPage] = useState(1);

  // Campaign Editor Form
  const [campFormOpen, setCampFormOpen] = useState(false);
  const [editingCampId, setEditingCampId] = useState<string | undefined>(undefined);
  const [campTitle, setCampTitle] = useState('');
  const [campChannel, setCampChannel] = useState<MarketingChannelType>('WHATSAPP');
  const [campSegment, setCampSegment] = useState('Pelanggan Pasif >45 Hari');
  const [campObjective, setCampObjective] = useState('Menaikkan repeat order');
  const [campHeadline, setCampHeadline] = useState('');
  const [campCopy, setCampCopy] = useState('');
  const [campCta, setCampCta] = useState('Balas WhatsApp untuk reservasi slot');
  const [campPromo, setCampPromo] = useState('');
  const [campBudget, setCampBudget] = useState(0);
  const [copiedCampId, setCopiedCampId] = useState<string | null>(null);

  // Experiment Editor Form
  const [expFormOpen, setExpFormOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | undefined>(undefined);
  const [expTitle, setExpTitle] = useState('');
  const [expHypothesis, setExpHypothesis] = useState('');
  const [expMetric, setExpMetric] = useState('Repeat Order Rate (%)');
  const [expBaseline, setExpBaseline] = useState('');
  const [expTarget, setExpTarget] = useState('');
  const [expActual, setExpActual] = useState('');
  const [expSample, setExpSample] = useState(30);
  const [expStatus, setExpStatus] = useState<MarketingExperimentStatus>('PLANNED');
  const [expLearnings, setExpLearnings] = useState('');

  const openEditCampaign = (c: MarketingCampaignDraft) => {
    setEditingCampId(c.id);
    setCampTitle(c.title);
    setCampChannel(c.channel);
    setCampSegment(c.targetSegment);
    setCampObjective(c.objective);
    setCampHeadline(c.headline);
    setCampCopy(c.copyText);
    setCampCta(c.ctaText);
    setCampPromo(c.promoOffer || '');
    setCampBudget(c.budgetRp || 0);
    setCampFormOpen(true);
  };

  const resetCampaignForm = () => {
    setEditingCampId(undefined);
    setCampTitle('');
    setCampChannel('WHATSAPP');
    setCampSegment('Pelanggan Repeat & Lokal');
    setCampObjective('Menaikkan repeat order tanpa membakar margin');
    setCampHeadline('');
    setCampCopy('');
    setCampCta('Balas pesan ini untuk atur jadwal penjemputan');
    setCampPromo('');
    setCampBudget(0);
    setCampFormOpen(false);
  };

  const openEditExperiment = (e: MarketingExperiment) => {
    setEditingExpId(e.id);
    setExpTitle(e.title);
    setExpHypothesis(e.hypothesis);
    setExpMetric(e.metricTarget);
    setExpBaseline(e.baselineValue);
    setExpTarget(e.targetValue);
    setExpActual(e.actualValue || '');
    setExpSample(e.sampleSize || 0);
    setExpStatus(e.status);
    setExpLearnings(e.learnings || '');
    setExpFormOpen(true);
  };

  const resetExperimentForm = () => {
    setEditingExpId(undefined);
    setExpTitle('');
    setExpHypothesis('');
    setExpMetric('Repeat Order Rate (%)');
    setExpBaseline('');
    setExpTarget('');
    setExpActual('');
    setExpSample(25);
    setExpStatus('PLANNED');
    setExpLearnings('');
    setExpFormOpen(false);
  };

  if (activeTab === 'RECOMMENDATIONS') {
    const sortedRecs: MarketingRecommendation[] = [...recommendations].sort((a, b) => b.iceScore - a.iceScore);
    const recPageSize = 4;
    const safeRecPage = Math.min(Math.max(1, recPage), Math.max(1, Math.ceil(sortedRecs.length / recPageSize)));
    const recStartIdx = (safeRecPage - 1) * recPageSize;
    const pagedRecs = sortedRecs.slice(recStartIdx, recStartIdx + recPageSize);

    return (
      <div className="space-y-3">
        <ReShoesCard>
          <SectionHeader
            title="Rekomendasi Strategis Prioritas (Skor ICE)"
            subtitle="ICE = (Impact × Confidence × Ease) / 10 · Seluruh perubahan harga/promo wajib melalui Persetujuan Owner"
          />

          {sortedRecs.length === 0 ? (
            <div className="mt-4">
              <EmptyStateCard
                icon={<Activity className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Rekomendasi Tersimpan"
                subtitle="Jalankan riset pada AI Research Center untuk menghasilkan daftar rekomendasi berperingkat ICE."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {pagedRecs.map((rec, index) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num rounded bg-[var(--primary-tint)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--brand-gold)]">
                          #{recStartIdx + index + 1} ICE {rec.iceScore}
                        </span>
                        <span className="text-xs font-extrabold text-[var(--text-primary)]">{rec.title}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span>Kategori: {rec.category}</span>
                        <span>·</span>
                        <span>Biaya: {rec.estimatedCostLevel} ({formatRupiah(rec.estimatedCostRp)})</span>
                        <span>·</span>
                        <span>Urgensi: {rec.urgency}</span>
                        <span>·</span>
                        <span>Kapasitas: {rec.operationalFeasibility}</span>
                      </div>
                    </div>
                    <StatusBadge label={rec.status} tone={REC_STATUS_TONE[rec.status]} />
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{rec.rationale}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
                    <span className="font-bold">Target KPI:</span>
                    <span>{rec.targetMetrics.join(' · ')}</span>
                    <span>·</span>
                    <span className="font-mono-num">
                      I:{rec.impactScore} C:{rec.confidenceScore} E:{rec.easeScore}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2.5">
                    <input
                      type="text"
                      value={recNotesMap[rec.id] ?? rec.ownerNotes ?? ''}
                      onChange={(e) => setRecNotesMap((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                      placeholder="Catatan keputusan Owner (opsional)..."
                      className="min-w-[200px] flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-[11px]"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={async () => {
                          setBusyId(rec.id);
                          await onDecideRecommendation(rec.id, 'APPROVED', recNotesMap[rec.id] ?? rec.ownerNotes ?? undefined);
                          setBusyId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--success)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--success)] hover:bg-[var(--success)]/25 disabled:opacity-50"
                      >
                        <ThumbsUp className="h-3 w-3" /> Setujui
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={async () => {
                          setBusyId(rec.id);
                          await onDecideRecommendation(rec.id, 'IN_PROGRESS', recNotesMap[rec.id] ?? rec.ownerNotes ?? undefined);
                          setBusyId(null);
                        }}
                        className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-primary)] disabled:opacity-50"
                      >
                        Jalankan
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={async () => {
                          setBusyId(rec.id);
                          await onDecideRecommendation(rec.id, 'IMPLEMENTED', recNotesMap[rec.id] ?? rec.ownerNotes ?? undefined);
                          setBusyId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--success)]/30 px-2.5 py-1 text-[11px] font-semibold text-[var(--success)] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Selesai
                      </button>
                      <button
                        type="button"
                        disabled={busyId === rec.id}
                        onClick={async () => {
                          setBusyId(rec.id);
                          await onDecideRecommendation(rec.id, 'REJECTED', recNotesMap[rec.id] ?? rec.ownerNotes ?? undefined);
                          setBusyId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--error-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--error)] disabled:opacity-50"
                      >
                        <ThumbsDown className="h-3 w-3" /> Tolak
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              <PaginationBar
                currentPage={safeRecPage}
                totalItems={sortedRecs.length}
                pageSize={recPageSize}
                onPageChange={setRecPage}
                itemLabel="rekomendasi"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  if (activeTab === 'CAMPAIGNS') {
    const campPageSize = 4;
    const safeCampPage = Math.min(Math.max(1, campPage), Math.max(1, Math.ceil(campaigns.length / campPageSize)));
    const pagedCampaigns = campaigns.slice((safeCampPage - 1) * campPageSize, safeCampPage * campPageSize);

    return (
      <div className="space-y-3">
        <ReShoesCard>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeader
              title="Strategi Campaign & Draf Materi Konten"
              subtitle="Semua draf copywriting & promo wajib melewati Owner Approval Gate sebelum digunakan Admin/Kasir"
            />
            <button
              type="button"
              onClick={() => {
                if (campFormOpen) resetCampaignForm();
                else setCampFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-gold)] px-3 py-1.5 text-xs font-extrabold text-[#101C28]"
            >
              <Plus className="h-3.5 w-3.5" />
              {campFormOpen ? 'Tutup Form' : 'Buat Draf Campaign'}
            </button>
          </div>

          {campFormOpen && (
            <div className="mt-4 space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-3.5">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Judul Campaign</label>
                  <input
                    type="text"
                    value={campTitle}
                    onChange={(e) => setCampTitle(e.target.value)}
                    placeholder="Mis. Reaktivasi Pelanggan Pasif Q2"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Kanal Utama</label>
                  <select
                    value={campChannel}
                    onChange={(e) => setCampChannel(e.target.value as MarketingChannelType)}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="WHATSAPP">WhatsApp Personal / Broadcast</option>
                    <option value="INSTAGRAM">Instagram Reels / Story</option>
                    <option value="TIKTOK">TikTok Edukasi</option>
                    <option value="GOOGLE_MAPS">Google Maps Profile & Review</option>
                    <option value="OFFLINE_POS">Offline Konter POS</option>
                    <option value="REFERRAL">Program Referral Pelanggan</option>
                    <option value="B2B_OUTREACH">Outreach Mitra / Reseller B2B</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Segmen Target</label>
                  <input
                    type="text"
                    value={campSegment}
                    onChange={(e) => setCampSegment(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Anggaran Rencana (Rp)</label>
                  <input
                    type="number"
                    min={0}
                    value={campBudget}
                    onChange={(e) => setCampBudget(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-num w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Headline / Pembuka</label>
                  <input
                    type="text"
                    value={campHeadline}
                    onChange={(e) => setCampHeadline(e.target.value)}
                    placeholder="Headline singkat yang relevan..."
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Isi Materi / Copywriting (Bahasa Indonesia)</label>
                  <textarea
                    rows={3}
                    value={campCopy}
                    onChange={(e) => setCampCopy(e.target.value)}
                    placeholder="Tulis materi pesan yang sopan, fokus nilai manfaat, dan tidak merusak margin..."
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Call-to-Action (CTA)</label>
                  <input
                    type="text"
                    value={campCta}
                    onChange={(e) => setCampCta(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Nilai Tambah / Penawaran</label>
                  <input
                    type="text"
                    value={campPromo}
                    onChange={(e) => setCampPromo(e.target.value)}
                    placeholder="Opsional, mis. gratis deodorizer paket 2 pasang"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetCampaignForm}
                  className="rounded-lg border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!campTitle.trim() || !campCopy.trim()}
                  onClick={async () => {
                    await onSaveCampaign({
                      id: editingCampId,
                      title: campTitle,
                      channel: campChannel,
                      targetSegment: campSegment,
                      objective: campObjective,
                      headline: campHeadline || campTitle,
                      copyText: campCopy,
                      ctaText: campCta,
                      promoOffer: campPromo || null,
                      budgetRp: campBudget,
                      status: 'PENDING_OWNER_APPROVAL',
                    });
                    resetCampaignForm();
                  }}
                  className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
                >
                  Simpan Draf (Menunggu Approval)
                </button>
              </div>
            </div>
          )}

          {campaigns.length === 0 ? (
            <div className="mt-4">
              <EmptyStateCard
                icon={<Megaphone className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Draf Campaign"
                subtitle="Jalankan riset AI untuk menghasilkan draf awal otomatis, atau buat draf campaign manual di atas."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {pagedCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-extrabold text-[var(--text-primary)]">{c.title}</div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {c.channel} · Target: {c.targetSegment} · Anggaran: {formatRupiah(c.budgetRp)}
                      </div>
                    </div>
                    <StatusBadge label={c.status} tone={CAMP_STATUS_TONE[c.status]} />
                  </div>
                  <div className="mt-2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    <div className="font-bold text-[var(--text-primary)]">{c.headline}</div>
                    <p className="mt-1 whitespace-pre-line">{c.copyText}</p>
                    <div className="mt-1.5 font-semibold text-[var(--brand-gold)]">CTA: {c.ctaText}</div>
                    {c.promoOffer && <div className="mt-0.5 text-[var(--text-muted)]">Penawaran: {c.promoOffer}</div>}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {c.ownerApprovedBy
                        ? `Disetujui Owner: ${c.ownerApprovedBy} (${c.ownerApprovedAt ? formatDateTime(c.ownerApprovedAt) : ''})`
                        : 'Belum disetujui Owner — aman, tidak dieksekusi otomatis'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(`${c.headline}\n\n${c.copyText}\n\n${c.ctaText}`);
                          setCopiedCampId(c.id);
                          setTimeout(() => setCopiedCampId(null), 1500);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        {copiedCampId === c.id ? 'Tersalin' : 'Salin Copy'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditCampaign(c)}
                        className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                      >
                        Edit Draf
                      </button>
                      {c.status !== 'APPROVED' && c.status !== 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() =>
                            void onSaveCampaign({
                              ...c,
                              status: 'APPROVED',
                            })
                          }
                          className="rounded-lg bg-[var(--success)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--success)]"
                        >
                          Approve Owner
                        </button>
                      )}
                      {c.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => void onSaveCampaign({ ...c, status: 'ACTIVE' })}
                          className="rounded-lg bg-[var(--brand-gold)] px-2.5 py-1 text-[11px] font-extrabold text-[#101C28]"
                        >
                          Tandai Aktif
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              <PaginationBar
                currentPage={safeCampPage}
                totalItems={campaigns.length}
                pageSize={campPageSize}
                onPageChange={setCampPage}
                itemLabel="campaign"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  if (activeTab === 'EXPERIMENTS') {
    const expPageSize = 4;
    const safeExpPage = Math.min(Math.max(1, expPage), Math.max(1, Math.ceil(experiments.length / expPageSize)));
    const pagedExperiments = experiments.slice((safeExpPage - 1) * expPageSize, safeExpPage * expPageSize);

    return (
      <div className="space-y-3">
        <ReShoesCard>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeader
              title="Lab Eksperimen Marketing (A/B & Uji Hipotesis)"
              subtitle="Catat baseline nyata, target, sampel, dan hasil akhir (WON / LOST / INCONCLUSIVE)"
            />
            <button
              type="button"
              onClick={() => {
                if (expFormOpen) resetExperimentForm();
                else setExpFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-gold)] px-3 py-1.5 text-xs font-extrabold text-[#101C28]"
            >
              <Plus className="h-3.5 w-3.5" />
              {expFormOpen ? 'Tutup Form' : 'Tambah Eksperimen'}
            </button>
          </div>

          {expFormOpen && (
            <div className="mt-4 space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-3.5">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Judul Eksperimen</label>
                  <input
                    type="text"
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="Mis. Follow-Up WhatsApp H+14 vs Tanpa Follow-Up"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Status</label>
                  <select
                    value={expStatus}
                    onChange={(e) => setExpStatus(e.target.value as MarketingExperimentStatus)}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="PLANNED">PLANNED</option>
                    <option value="RUNNING">RUNNING</option>
                    <option value="WON">WON (Terbukti Naik)</option>
                    <option value="LOST">LOST (Tidak Efektif)</option>
                    <option value="INCONCLUSIVE">INCONCLUSIVE (Sampel Kurang)</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Hipotesis Terukur</label>
                  <textarea
                    rows={2}
                    value={expHypothesis}
                    onChange={(e) => setExpHypothesis(e.target.value)}
                    placeholder="Jika kami mengirim pesan edukasi perawatan H+14 ke pelanggan selesai, maka repeat order akan naik..."
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Metrik Target</label>
                  <input
                    type="text"
                    value={expMetric}
                    onChange={(e) => setExpMetric(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Ukuran Sampel</label>
                  <input
                    type="number"
                    min={0}
                    value={expSample}
                    onChange={(e) => setExpSample(Math.max(0, Number(e.target.value) || 0))}
                    className="font-mono-num w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Nilai Baseline</label>
                  <input
                    type="text"
                    value={expBaseline}
                    onChange={(e) => setExpBaseline(e.target.value)}
                    placeholder="Mis. 12%"
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Target vs Aktual</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={expTarget}
                      onChange={(e) => setExpTarget(e.target.value)}
                      placeholder="Target (mis. 20%)"
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={expActual}
                      onChange={(e) => setExpActual(e.target.value)}
                      placeholder="Aktual"
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">Temuan & Pembelajaran</label>
                  <input
                    type="text"
                    value={expLearnings}
                    onChange={(e) => setExpLearnings(e.target.value)}
                    placeholder="Ringkas pembelajaran untuk iterasi berikutnya..."
                    className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetExperimentForm}
                  className="rounded-lg border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!expTitle.trim() || !expHypothesis.trim()}
                  onClick={async () => {
                    await onSaveExperiment({
                      id: editingExpId,
                      title: expTitle,
                      hypothesis: expHypothesis,
                      metricTarget: expMetric,
                      baselineValue: expBaseline || '-',
                      targetValue: expTarget || '-',
                      actualValue: expActual || null,
                      sampleSize: expSample,
                      status: expStatus,
                      learnings: expLearnings || null,
                    });
                    resetExperimentForm();
                  }}
                  className="rounded-lg bg-[var(--primary)] px-4 py-1.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
                >
                  Simpan Eksperimen
                </button>
              </div>
            </div>
          )}

          {experiments.length === 0 ? (
            <div className="mt-4">
              <EmptyStateCard
                icon={<FlaskConical className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Eksperimen Tercatat"
                subtitle="Catat setiap uji coba promo, pesan WhatsApp, atau bundling agar pertumbuhan terukur dengan disiplin."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {pagedExperiments.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-[var(--text-primary)]">{exp.title}</span>
                    <StatusBadge label={exp.status} tone={EXP_STATUS_TONE[exp.status]} />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{exp.hypothesis}</p>
                  <div className="font-mono-num mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                    <span>Metrik: {exp.metricTarget}</span>
                    <span>Baseline: {exp.baselineValue}</span>
                    <span>Target: {exp.targetValue}</span>
                    <span>Aktual: {exp.actualValue || '-'}</span>
                    <span>Sampel: {exp.sampleSize}</span>
                  </div>
                  {exp.learnings && (
                    <div className="mt-1.5 text-[11px] text-[var(--brand-gold)]">Pembelajaran: {exp.learnings}</div>
                  )}
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => openEditExperiment(exp)}
                      className="rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold"
                    >
                      Perbarui Hasil
                    </button>
                  </div>
                </div>
              ))}
              <PaginationBar
                currentPage={safeExpPage}
                totalItems={experiments.length}
                pageSize={expPageSize}
                onPageChange={setExpPage}
                itemLabel="eksperimen"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  // activeTab === 'KPI'
  const tx = internal.transactionsAndRevenue;
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;

  return (
    <div className="space-y-3">
      <ReShoesCard>
        <SectionHeader
          title="KPI Marketing, Funnel AARRR & Kesehatan Margin"
          subtitle={`Pengukuran aktual periode ${internal.periodLabel} tanpa angka proyeksi fiktif`}
        />

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Acquisition (Pelanggan Baru)</div>
            <div className="font-mono-num mt-1 text-xl font-extrabold">{tx.newCustomersCountInPeriod}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              OPEX Promo: {formatRupiah(tx.marketingPromoOpexRp)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Estimasi CAC</div>
            <div className="font-mono-num mt-1 text-xl font-extrabold">
              {tx.estimatedCacRp !== null ? formatRupiah(tx.estimatedCacRp) : 'DATA NEEDED'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              OPEX MARKETING_PROMO ÷ pelanggan baru
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Revenue & AOV</div>
            <div className="font-mono-num mt-1 text-xl font-extrabold">{formatRupiah(tx.averageOrderValueRp)}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {tx.avgPairsPerOrder} pasang/order · Recognized {formatRupiah(tx.recognizedRevenueRp)}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3">
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Retention & CLV</div>
            <div className="font-mono-num mt-1 text-xl font-extrabold">
              {cust.repeatRatePct !== null ? `${cust.repeatRatePct}%` : '-'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Avg CLV {formatRupiah(cust.avgHistoricalClvRp)} · Pasif &gt;45h: {cust.churnRiskOver45dCount}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/40 p-3.5 text-xs">
            <div className="font-extrabold text-[var(--text-primary)]">Kualitas Margin & Diskon</div>
            <div className="mt-2 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Tagihan Kotor POS</span>
                <span className="font-mono-num font-bold">{formatRupiah(tx.grossOrderBillRp)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Total Potongan Diskon</span>
                <span className="font-mono-num font-bold">
                  {formatRupiah(tx.totalDiscountRp)} ({tx.discountSharePct !== null ? `${tx.discountSharePct}%` : '-'})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Laba Kontribusi (Margin)</span>
                <span className="font-mono-num font-bold text-[var(--brand-gold)]">
                  {formatRupiah(tx.contributionProfitRp)} ({tx.contributionMarginPct !== null ? `${tx.contributionMarginPct}%` : '-'})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Piutang Belum Tertagih</span>
                <span className="font-mono-num font-bold">{formatRupiah(tx.outstandingReceivablesRp)}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/40 p-3.5 text-xs">
            <div className="font-extrabold text-[var(--text-primary)]">Guardrail Operasional Produksi</div>
            <div className="mt-2 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Utilisasi Kapasitas Tim</span>
                <span className="font-mono-num font-bold">{ops.utilizationPct}% ({ops.wipTotalStages} WIP)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Tingkat Lolos QC Pertama</span>
                <span className="font-mono-num font-bold">{ops.qcPassRatePct !== null ? `${ops.qcPassRatePct}%` : 'Belum ada sampel'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Tingkat Rework</span>
                <span className="font-mono-num font-bold">{ops.reworkRatePct}% ({ops.totalReworkCount})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Order Overdue & Delivery Selesai</span>
                <span className="font-mono-num font-bold">
                  {ops.overdueOrdersCount} overdue · {ops.deliveryCompletedCount} terkirim
                </span>
              </div>
            </div>
          </div>
        </div>
      </ReShoesCard>
    </div>
  );
};
