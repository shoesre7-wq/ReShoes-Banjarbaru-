import React, { useState } from 'react';
import {
  BrainCircuit,
  Globe,
  Play,
  ShieldCheck,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../../components/SharedComponents';
import type {
  MarketingOverviewPayload,
  MarketingTriggerSignalItem,
} from '../../store/ReShoesContext';
import type {
  FinancialPeriodFilter,
  MarketingClaimLabel,
  MarketingInsight,
  MarketingJobType,
  MarketingReport,
} from '../../types/models';
import { formatDateTime, formatRupiah } from '../../utils/formatters';

export type MarketingSubmenuId =
  | 'OVERVIEW'
  | 'RESEARCH_CENTER'
  | 'MARKET_INTELLIGENCE'
  | 'CUSTOMER_INSIGHTS'
  | 'COMPETITOR_INTELLIGENCE'
  | 'ANALYSIS'
  | 'RECOMMENDATIONS'
  | 'CAMPAIGNS'
  | 'EXPERIMENTS'
  | 'KPI'
  | 'SOURCES'
  | 'SETTINGS'
  | 'ECONOMIC_FRAMEWORK';

const CLAIM_META: Record<MarketingClaimLabel, { label: string; tone: 'success' | 'info' | 'warning' | 'error' | 'neutral' }> = {
  FACT: { label: 'Fakta Terverifikasi', tone: 'success' },
  INFERENCE: { label: 'Inferensi Data', tone: 'info' },
  ASSUMPTION: { label: 'Asumsi Kerja', tone: 'neutral' },
  HYPOTHESIS: { label: 'Hipotesis Uji', tone: 'info' },
  DATA_NEEDED: { label: 'Data Belum Cukup', tone: 'warning' },
  NEED_OWNER_APPROVAL: { label: 'Perlu Persetujuan Owner', tone: 'warning' },
};

const OWNER_PRESET_COMMANDS: Array<{ title: string; command: string; query: string }> = [
  {
    title: '1. Audit Performa dan Layanan',
    command: 'Analisa performa marketing ReShoes minggu ini dan layanan mana yang paling layak didorong.',
    query: 'strategi pemasaran layanan cuci sepatu deep clean dan reglue specialist Banjarbaru',
  },
  {
    title: '2. Tren Reglue dan Reparasi Lokal',
    command: 'Cari tren konten shoe care dan layanan reglue atau reparasi sepatu yang paling sering dicari pelanggan di Banjarbaru dan Kalimantan Selatan.',
    query: 'tren konten shoe care cuci sepatu reglue reparasi sol sepatu Banjarbaru Kalimantan Selatan',
  },
  {
    title: '3. Evaluasi Repeat Order Pelanggan',
    command: 'Evaluasi kenapa repeat order bulan ini berubah dan buat rencana kampanye WhatsApp untuk pelanggan lama.',
    query: 'strategi retensi repeat order pelanggan jasa cuci sepatu via WhatsApp personal',
  },
  {
    title: '4. Positioning Reglue Specialist',
    command: 'Bandingkan positioning ReShoes sebagai Reglue Specialist dengan kompetitor shoe care lokal berdasarkan sumber publik yang bisa diverifikasi.',
    query: 'jasa cuci sepatu reglue sepatu Banjarbaru Banjarmasin Kalimantan Selatan',
  },
  {
    title: '5. Strategi Tanpa Diskon Besar',
    command: 'Susun rekomendasi promo untuk menaikkan order layanan Reglue dan Deep Clean tanpa merusak margin dan tanpa membebani kapasitas workshop.',
    query: 'strategi bundling layanan shoe care reglue deep clean tanpa perang harga diskon',
  },
  {
    title: '6. Edukasi Struktur dan Material Sepatu',
    command: 'Buat ide kampanye edukasi tentang struktur sepatu dan kapan sepatu harus dibawa ke Reglue Specialist.',
    query: 'edukasi perawatan sol sepatu lepas midsole outsole EVA rubber leather Vibram',
  },
  {
    title: '7. Reaktivasi Pelanggan Pasif 60 Hari',
    command: 'Analisa segmen pelanggan mana yang paling menguntungkan dan pelanggan mana yang berisiko churn setelah 60 hari.',
    query: 'cara reaktivasi pelanggan lama bisnis jasa perawatan sepatu lokal',
  },
  {
    title: '8. Rencana Eksperimen Marketing 14 Hari',
    command: 'Buat rencana eksperimen marketing 14 hari untuk menaikkan konsultasi WhatsApp dari Instagram dan Google Maps.',
    query: 'optimasi konversi WhatsApp dari Instagram dan Google Business Profile jasa shoe care',
  },
  {
    title: '9. Audit Google Maps dan Local SEO',
    command: 'Audit kesiapan Google Business Profile dan strategi ulasan pelanggan untuk meningkatkan visibilitas lokal di Banjarbaru.',
    query: 'strategi local SEO Google Maps ulasan pelanggan jasa cuci sepatu Banjarbaru',
  },
  {
    title: '10. Laporan Eksekutif 4-Layer Lengkap',
    command: 'Ringkas laporan marketing lengkap menggunakan descriptive, diagnostic, predictive, dan prescriptive analysis.',
    query: 'analisis pemasaran pertumbuhan omzet margin dan retensi bisnis perawatan sepatu lokal',
  },
];

function renderMarkdownNarrative(markdown: string): React.ReactNode {
  const blocks = (markdown || '').split(/\n\n+/);
  return (
    <div className="space-y-3 text-xs leading-relaxed text-[var(--text-secondary)]">
      {blocks.map((block, idx) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith('# ')) {
          return (
            <h3 key={idx} className="text-sm font-extrabold text-[var(--text-primary)]">
              {trimmed.slice(2)}
            </h3>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h4 key={idx} className="border-b border-[var(--border-default)] pb-1 pt-2 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
              {trimmed.slice(3)}
            </h4>
          );
        }
        if (trimmed.startsWith('### ')) {
          return (
            <h5 key={idx} className="pt-1 text-xs font-bold text-[var(--text-primary)]">
              {trimmed.slice(4)}
            </h5>
          );
        }
        // Compact Markdown table detection
        const lines = trimmed.split('\n').map((l) => l.trim());
        if (lines.length >= 2 && lines[0].startsWith('|') && lines[1].includes('---')) {
          const headers = lines[0]
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean);
          const rows = lines.slice(2).map((line) =>
            line
              .split('|')
              .map((c) => c.trim())
              .filter(Boolean)
          );
          return (
            <div key={idx} className="overflow-x-auto rounded-xl border border-[var(--border-default)]">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[var(--surface-secondary)] text-[var(--text-muted)]">
                  <tr>
                    {headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-2.5 py-1.5 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--divider-subtle)]">
                  {rows.map((cells, rIdx) => (
                    <tr key={rIdx}>
                      {headers.map((_, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-1.5 text-[var(--text-primary)]">
                          {cells[cIdx] ?? '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-line">
            {trimmed.replace(/\*\*(.*?)\*\*/g, '$1')}
          </p>
        );
      })}
    </div>
  );
}

interface PanelProps {
  activeTab: MarketingSubmenuId;
  overview: MarketingOverviewPayload;
  focusTopic: string;
  setFocusTopic: (v: string) => void;
  queryText: string;
  setQueryText: (v: string) => void;
  jobType: MarketingJobType;
  setJobType: (v: MarketingJobType) => void;
  includeWeb: boolean;
  setIncludeWeb: (v: boolean) => void;
  periodFilter: FinancialPeriodFilter;
  runningResearch: boolean;
  scanningTriggers: boolean;
  selectedReportId: string | null;
  setSelectedReportId: (id: string) => void;
  onRunResearch: (overrideTopic?: string, overrideQuery?: string) => void;
  onScanTriggers: () => void;
  onJumpTab: (tab: MarketingSubmenuId) => void;
}

export const MarketingOverviewAndResearchPanel: React.FC<PanelProps> = ({
  activeTab,
  overview,
  focusTopic,
  setFocusTopic,
  queryText,
  setQueryText,
  jobType,
  setJobType,
  includeWeb,
  setIncludeWeb,
  periodFilter,
  runningResearch,
  scanningTriggers,
  selectedReportId,
  setSelectedReportId,
  onRunResearch,
  onScanTriggers,
  onJumpTab,
}) => {
  const { internal, webStatus, reports, insights, recommendations, jobs, sources } = overview;
  const cov = internal.dataCoverage;
  const tx = internal.transactionsAndRevenue;
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;

  const [triggerPage, setTriggerPage] = useState(1);
  const [researchSubTab, setResearchSubTab] = useState<'FORM_PRESETS' | 'JOBS'>('FORM_PRESETS');
  const [presetPage, setPresetPage] = useState(1);
  const [jobsPage, setJobsPage] = useState(1);
  const [orderSourcePage, setOrderSourcePage] = useState(1);
  const [servicesPerfPage, setServicesPerfPage] = useState(1);
  const [webSourcesPage, setWebSourcesPage] = useState(1);
  const [analysisSubTab, setAnalysisSubTab] = useState<'FOUR_LAYERS' | 'CLAIMS_INSIGHTS' | 'NARRATIVE'>('FOUR_LAYERS');
  const [insightsPage, setInsightsPage] = useState(1);

  const activeReport: MarketingReport | undefined =
    reports.find((r) => r.id === selectedReportId) ?? reports[0];

  const reportInsights: MarketingInsight[] = activeReport
    ? insights.filter((i) => i.reportId === activeReport.id)
    : insights;

  const pendingApprovals = recommendations.filter(
    (r) => r.status === 'NEED_OWNER_APPROVAL' || r.status === 'PROPOSED'
  ).length;

  const renderTriggers = (triggers: MarketingTriggerSignalItem[]) => {
    const pageSize = 4;
    const totalPages = Math.max(1, Math.ceil(triggers.length / pageSize));
    const safePage = Math.min(Math.max(1, triggerPage), totalPages);
    const pagedTriggers = triggers.slice((safePage - 1) * pageSize, safePage * pageSize);

    return (
      <ReShoesCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeader
            title="Sinyal Pemicu Marketing Otomatis"
            subtitle="Deteksi fakta kapasitas, rework, diskon, stok, dan pelanggan pasif secara real-time"
          />
          <button
            type="button"
            disabled={scanningTriggers}
            onClick={onScanTriggers}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-[11px] font-bold hover:border-[var(--primary)] disabled:opacity-60"
          >
            {scanningTriggers ? 'Memindai...' : 'Pindai Sinyal Sekarang'}
          </button>
        </div>
        {triggers.length === 0 ? (
          <div className="mt-3 text-xs text-[var(--text-muted)]">
            Tidak ada sinyal anomali atau peluang mendesak pada periode {internal.periodLabel}.
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {pagedTriggers.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/55 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--text-primary)]">{t.title}</span>
                    <StatusBadge
                      label={t.severity}
                      tone={t.severity === 'CRITICAL' ? 'error' : t.severity === 'WARNING' ? 'warning' : 'info'}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{t.observation}</p>
                  <p className="mt-1.5 text-[11px] font-semibold text-[var(--brand-gold)]">
                    Arahan: {t.suggestedAction}
                  </p>
                </div>
              ))}
            </div>
            <PaginationBar
              currentPage={safePage}
              totalItems={triggers.length}
              pageSize={pageSize}
              onPageChange={setTriggerPage}
              itemLabel="sinyal"
            />
          </div>
        )}
      </ReShoesCard>
    );
  };

  if (activeTab === 'OVERVIEW') {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Skor Kelengkapan Data
            </div>
            <div className="font-mono-num mt-1 flex items-baseline gap-2 text-2xl font-extrabold text-[var(--text-primary)]">
              {cov.coverageScorePct}%
              <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                · {cov.predictiveReady ? 'PREDICTIVE READY' : 'INSUFFICIENT HISTORY'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {cov.distinctOrderDays} hari unik · {cov.totalOrdersAllTime} order aktif
            </div>
          </ReShoesCard>

          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Konektor Riset Web
            </div>
            <div className="mt-1 flex items-center gap-2">
              <StatusBadge label={webStatus.status} tone={webStatus.ready ? 'success' : 'warning'} />
              <span className="truncate text-xs font-bold text-[var(--text-primary)]">{webStatus.provider}</span>
            </div>
            <div className="mt-1.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
              Wilayah: {webStatus.region}
            </div>
          </ReShoesCard>

          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Utilisasi Workshop & Rework
            </div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
              {ops.utilizationPct}%
              <span className="ml-2 text-xs font-bold text-[var(--text-muted)]">
                Rework {ops.reworkRatePct}%
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {ops.utilizationPct > 85
                ? 'Kapasitas padat — tahan diskon volume'
                : 'Ruang produksi aman untuk kampanye'}
            </div>
          </ReShoesCard>

          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Menunggu Persetujuan Owner
            </div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold text-[var(--brand-gold)]">
              {pendingApprovals}
              <span className="ml-1.5 text-xs font-semibold text-[var(--text-muted)]">rekomendasi</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => onJumpTab('RECOMMENDATIONS')}
                className="font-bold text-[var(--primary)] underline-offset-2 hover:underline"
              >
                Tinjau Prioritas ICE →
              </button>
            </div>
          </ReShoesCard>
        </div>

        {renderTriggers(internal.triggers)}

        <ReShoesCard>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SectionHeader
              title="Ringkasan Laporan Riset Terakhir"
              subtitle={activeReport ? `${activeReport.title} · ${formatDateTime(activeReport.createdAt)}` : 'Belum ada laporan tersimpan'}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningResearch}
                onClick={() => onRunResearch()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-gold)] px-3 py-1.5 text-[11px] font-extrabold text-[#101C28] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {runningResearch ? 'Menyusun Laporan Paragraf Mengalir...' : 'Jalankan Riset 4-Layer Sekarang'}
              </button>
              <button
                type="button"
                onClick={() => onJumpTab('RESEARCH_CENTER')}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-[11px] font-bold"
              >
                Buka AI Research Center
              </button>
            </div>
          </div>

          {!activeReport ? (
            <div className="mt-3">
              <EmptyStateCard
                icon={<BrainCircuit className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Laporan Marketing Intelligence"
                subtitle="Jalankan riset perdana di AI Research Center untuk menganalisis transaksi POS, retensi pelanggan, kapasitas workshop, dan tren pasar lokal."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <StatusBadge
                  label={`Confidence: ${activeReport.confidenceLevel}`}
                  tone={activeReport.confidenceLevel === 'HIGH' ? 'success' : activeReport.confidenceLevel === 'MEDIUM' ? 'info' : 'warning'}
                />
                <span>·</span>
                <span>Coverage: {activeReport.dataCoverageScore}/100</span>
                <span>·</span>
                <span>Prediktif: {activeReport.predictiveStatus}</span>
                <span>·</span>
                <span>Dibuat oleh {activeReport.createdByName}</span>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/45 p-3.5">
                {renderMarkdownNarrative(activeReport.narrativeMarkdown.slice(0, 1800))}
                {activeReport.narrativeMarkdown.length > 1800 && (
                  <button
                    type="button"
                    onClick={() => onJumpTab('ANALYSIS')}
                    className="mt-3 text-xs font-extrabold text-[var(--brand-gold)] hover:underline"
                  >
                    Baca Laporan Lengkap & 4-Layer Analysis →
                  </button>
                )}
              </div>
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  if (activeTab === 'RESEARCH_CENTER') {
    const presetPageSize = 4;
    const safePresetPage = Math.min(Math.max(1, presetPage), Math.max(1, Math.ceil(OWNER_PRESET_COMMANDS.length / presetPageSize)));
    const pagedPresets = OWNER_PRESET_COMMANDS.slice((safePresetPage - 1) * presetPageSize, safePresetPage * presetPageSize);

    const jobsPageSize = 6;
    const safeJobsPage = Math.min(Math.max(1, jobsPage), Math.max(1, Math.ceil(jobs.length / jobsPageSize)));
    const pagedJobs = jobs.slice((safeJobsPage - 1) * jobsPageSize, safeJobsPage * jobsPageSize);

    return (
      <div className="space-y-3">
        <CompactTabBar
          ariaLabel="Subtab AI Research Center"
          activeTab={researchSubTab}
          onChange={setResearchSubTab}
          tabs={[
            { id: 'FORM_PRESETS', label: 'Jalankan Riset & Preset Owner', count: OWNER_PRESET_COMMANDS.length },
            { id: 'JOBS', label: 'Riwayat Sesi Riset (Jobs)', count: jobs.length },
          ]}
        />

        {researchSubTab === 'FORM_PRESETS' && (
          <ReShoesCard>
            <SectionHeader
              title="AI Research Center (Owner-Only)"
              subtitle="Kombinasikan data internal POS/Produksi/Keuangan (PII masked) dengan Google Search Grounding yang terverifikasi URL"
            />
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">
                  Topik Fokus Riset
                </label>
                <input
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  placeholder="Mis. Strategi repeat order sneakers & harga bundling Q2"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">
                  Mode Eksekusi & Jadwal
                </label>
                <select
                  value={jobType}
                  onChange={(e) => setJobType(e.target.value as MarketingJobType)}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                >
                  <option value="MANUAL_QUERY">Riset Manual On-Demand</option>
                  <option value="SCHEDULED_DAILY">Snapshot Harian (Daily)</option>
                  <option value="SCHEDULED_WEEKLY">Audit Mingguan (Weekly)</option>
                  <option value="SCHEDULED_MONTHLY">Strategi Bulanan (Monthly)</option>
                  <option value="TRIGGER_ALERT">Investigasi Pemicu Anomali</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-muted)]">
                  Kueri Pencarian Web / Pertanyaan Strategis Spesifik
                </label>
                <textarea
                  rows={2}
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder={`Contoh: tren harga layanan cuci sepatu & unyellowing di ${overview.settings.marketRegion} serta strategi promosi retensi WhatsApp`}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--divider-subtle)] pt-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={includeWeb}
                  onChange={(e) => setIncludeWeb(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                Sertakan Web Research Terverifikasi ({webStatus.status}) · Periode: {periodFilter}
              </label>
              <button
                type="button"
                disabled={runningResearch}
                onClick={() => onRunResearch()}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-gold)] px-4 py-2 text-xs font-extrabold text-[#101C28] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {runningResearch ? 'Menjalankan Analisis 4-Layer...' : 'Jalankan Riset AI Sekarang'}
              </button>
            </div>

            <div className="mt-3 space-y-2.5 border-t border-[var(--divider-subtle)] pt-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                10 Perintah Strategis Cepat Owner ReShoes (Klik untuk Langsung Menjalankan Analisis)
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                {pagedPresets.map((preset) => (
                  <button
                    key={preset.title}
                    type="button"
                    disabled={runningResearch}
                    onClick={() => onRunResearch(preset.command, preset.query)}
                    className="flex flex-col items-start rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-2.5 text-left text-xs transition-colors hover:border-[var(--brand-gold)] disabled:opacity-60"
                  >
                    <span className="font-extrabold text-[var(--text-primary)]">{preset.title}</span>
                    <span className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{preset.command}</span>
                  </button>
                ))}
              </div>
              <PaginationBar
                currentPage={safePresetPage}
                totalItems={OWNER_PRESET_COMMANDS.length}
                pageSize={presetPageSize}
                onPageChange={setPresetPage}
                itemLabel="preset"
              />
            </div>
          </ReShoesCard>
        )}

        {researchSubTab === 'JOBS' && (
          <ReShoesCard>
            <SectionHeader
              title="Riwayat Sesi Riset (Marketing Jobs)"
              subtitle="Setiap sesi menyimpan status konektor internal & web tanpa duplikasi dalam jendela 2 menit"
            />
            {jobs.length === 0 ? (
              <div className="mt-3 text-xs text-[var(--text-muted)]">Belum ada riwayat riset dijalankan.</div>
            ) : (
              <div className="mt-3 space-y-2.5">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--border-default)] text-[10px] uppercase text-[var(--text-muted)]">
                      <tr>
                        <th className="py-2 pr-3">Waktu</th>
                        <th className="py-2 pr-3">Topik</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Web</th>
                        <th className="py-2">Ringkasan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--divider-subtle)]">
                      {pagedJobs.map((j) => (
                        <tr key={j.id}>
                          <td className="font-mono-num py-2 pr-3 text-[11px] text-[var(--text-muted)]">
                            {formatDateTime(j.createdAt)}
                          </td>
                          <td className="py-2 pr-3 font-bold text-[var(--text-primary)]">{j.focusTopic}</td>
                          <td className="py-2 pr-3">
                            <StatusBadge
                              label={j.status}
                              tone={
                                j.status === 'COMPLETED' ? 'success' : j.status === 'PARTIAL_DATA' ? 'warning' : 'error'
                              }
                            />
                          </td>
                          <td className="py-2 pr-3 text-[11px]">{j.webConnectorStatus}</td>
                          <td className="py-2 text-[11px] text-[var(--text-secondary)]">{j.summary}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  currentPage={safeJobsPage}
                  totalItems={jobs.length}
                  pageSize={jobsPageSize}
                  onPageChange={setJobsPage}
                  itemLabel="sesi"
                />
              </div>
            )}
          </ReShoesCard>
        )}
      </div>
    );
  }

  if (activeTab === 'MARKET_INTELLIGENCE') {
    const srcPageSize = 5;
    const safeSrcPage = Math.min(Math.max(1, orderSourcePage), Math.max(1, Math.ceil(tx.byOrderSource.length / srcPageSize)));
    const pagedOrderSources = tx.byOrderSource.slice((safeSrcPage - 1) * srcPageSize, safeSrcPage * srcPageSize);

    const svcPageSize = 6;
    const safeSvcPage = Math.min(Math.max(1, servicesPerfPage), Math.max(1, Math.ceil(internal.servicesPerformance.length / svcPageSize)));
    const pagedServicesPerf = internal.servicesPerformance.slice((safeSvcPage - 1) * svcPageSize, safeSvcPage * svcPageSize);

    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ReShoesCard>
            <SectionHeader
              title="Distribusi Order per Kanal Masuk"
              subtitle={`Periode ${internal.periodLabel}`}
            />
            {tx.byOrderSource.length === 0 ? (
              <div className="mt-3 text-xs text-[var(--text-muted)]">
                Belum ada order masuk pada periode {internal.periodLabel}.
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                {pagedOrderSources.map((src) => (
                  <div
                    key={src.source}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-[var(--text-primary)]">{src.source}</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {src.ordersCount} order · {src.sharePct}% kontribusi
                      </div>
                    </div>
                    <div className="font-mono-num font-extrabold text-[var(--brand-gold)]">
                      {formatRupiah(src.totalBillRp)}
                    </div>
                  </div>
                ))}
                <PaginationBar
                  currentPage={safeSrcPage}
                  totalItems={tx.byOrderSource.length}
                  pageSize={srcPageSize}
                  onPageChange={setOrderSourcePage}
                  itemLabel="kanal"
                />
              </div>
            )}
          </ReShoesCard>

          <ReShoesCard>
            <SectionHeader
              title="Kesiapan Bahan Kimia & Perlengkapan Promosi"
              subtitle={`${internal.inventoryReadiness.activeItemsCount} item dipantau`}
            />
            <div className="mt-3 space-y-2 text-xs">
              {internal.inventoryReadiness.lowStockItemsCount === 0 ? (
                <div className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)]/40 p-3 text-[var(--success)]">
                  Seluruh stok bahan di atas batas reorder. Aman menjalankan promosi layanan utama.
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)]/40 p-3 text-[var(--warning)]">
                  <div className="font-bold">
                    {internal.inventoryReadiness.lowStockItemsCount} bahan mendekati batas reorder:
                  </div>
                  <ul className="mt-1 list-disc pl-4 text-[11px]">
                    {internal.inventoryReadiness.lowStockNames.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3">
                <div className="text-[11px] font-bold text-[var(--text-muted)]">Wilayah Pasar Target</div>
                <div className="mt-0.5 font-bold text-[var(--text-primary)]">{overview.settings.marketRegion}</div>
              </div>
            </div>
          </ReShoesCard>
        </div>

        <ReShoesCard>
          <SectionHeader
            title="Performa Layanan, Margin Kontribusi & Risiko Rework"
            subtitle="Memastikan layanan yang dipromosikan memiliki margin sehat dan rework rendah"
          />
          {internal.servicesPerformance.length === 0 ? (
            <div className="mt-3 text-xs text-[var(--text-muted)]">Belum ada pasangan sepatu diproses pada periode ini.</div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--border-default)] text-[10px] uppercase text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 pr-3">Layanan</th>
                      <th className="py-2 pr-3 text-right">Pasang</th>
                      <th className="py-2 pr-3 text-right">Pendapatan</th>
                      <th className="py-2 pr-3 text-right">Margin</th>
                      <th className="py-2 pr-3 text-right">Share</th>
                      <th className="py-2 text-right">Rework</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--divider-subtle)]">
                    {pagedServicesPerf.map((svc) => (
                      <tr key={svc.catalogCode}>
                        <td className="py-2 pr-3">
                          <div className="font-bold text-[var(--text-primary)]">{svc.serviceName}</div>
                          <div className="text-[10px] text-[var(--text-muted)]">{svc.catalogCode}</div>
                        </td>
                        <td className="font-mono-num py-2 pr-3 text-right">{svc.pairsCount}</td>
                        <td className="font-mono-num py-2 pr-3 text-right font-bold">{formatRupiah(svc.revenueRp)}</td>
                        <td className="font-mono-num py-2 pr-3 text-right">
                          {svc.marginPct !== null ? `${svc.marginPct}%` : '-'}
                        </td>
                        <td className="font-mono-num py-2 pr-3 text-right">{svc.revenueSharePct}%</td>
                        <td className="font-mono-num py-2 text-right">
                          <span className={svc.reworkRatePct >= 8 ? 'font-bold text-[var(--error)]' : ''}>
                            {svc.reworkRatePct}% ({svc.reworkCount})
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                currentPage={safeSvcPage}
                totalItems={internal.servicesPerformance.length}
                pageSize={svcPageSize}
                onPageChange={setServicesPerfPage}
                itemLabel="layanan"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  if (activeTab === 'CUSTOMER_INSIGHTS') {
    const rev = internal.reviewsAndFeedback;
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Total Profil Pelanggan</div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold">{cust.totalCustomers}</div>
            <div className="mt-1 flex items-center gap-1 text-[11px] text-[var(--success)]">
              <ShieldCheck className="h-3.5 w-3.5" />
              {internal.piiMaskingApplied ? 'PII Disamarkan Otomatis' : 'PII Masking Nonaktif'}
            </div>
          </ReShoesCard>
          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Repeat Order Rate</div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold">
              {cust.repeatRatePct !== null ? `${cust.repeatRatePct}%` : 'DATA_NEEDED'}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
              Loyalty member: {cust.loyaltyMembersCount} · Referral sukses: {cust.referralsRewarded}/{cust.referralsTotal}
            </div>
          </ReShoesCard>
          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Pool Pelanggan Pasif (&gt;45 Hari)</div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold text-[var(--brand-gold)]">
              {cust.churnRiskOver45dCount}
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Siap target reaktivasi personal</div>
          </ReShoesCard>
          <ReShoesCard>
            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Rata-Rata CLV Historis</div>
            <div className="font-mono-num mt-1 text-2xl font-extrabold">{formatRupiah(cust.avgHistoricalClvRp)}</div>
            <div className="mt-1 text-[11px] text-[var(--text-secondary)]">Customer Lifetime Value terakumulasi</div>
          </ReShoesCard>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ReShoesCard>
            <SectionHeader
              title="Segmentasi Pelanggan"
              subtitle={cust.maskedSampleLabel}
            />
            {cust.bySegment.length === 0 ? (
              <div className="mt-3 text-xs text-[var(--text-muted)]">Belum ada profil pelanggan di database CRM.</div>
            ) : (
              <div className="mt-3 space-y-2">
                {cust.bySegment.map((seg) => (
                  <div
                    key={seg.segment}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="font-bold">{seg.segment}</div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {seg.customersCount} profil ({seg.shareOfCustomersPct}%) · {seg.totalOrders} total order
                      </div>
                    </div>
                    <div className="font-mono-num font-bold">{formatRupiah(seg.totalSpentRp)}</div>
                  </div>
                ))}
              </div>
            )}
          </ReShoesCard>

          <ReShoesCard>
            <SectionHeader
              title="Status Ulasan & Keluhan Pelanggan"
              subtitle="Kejujuran status data feedback"
            />
            <div className="mt-3">
              <div className="flex items-center gap-2">
                <StatusBadge label={rev.reviewDataState} tone={rev.reviewDataState === 'AVAILABLE' ? 'success' : 'warning'} />
                <span className="font-mono-num text-xs font-bold">
                  {rev.totalReviews} ulasan · Rating {rev.averageRating ?? 'Belum tersedia'}
                </span>
              </div>
              {rev.reviewDataState === 'DATA_UNAVAILABLE' ? (
                <p className="mt-2 text-xs text-[var(--text-secondary)]">
                  Belum ada data ulasan pelanggan masuk ke sistem. Agen tidak mengarang skor kepuasan dan menyarankan pengumpulan ulasan pasca-QC selesai.
                </p>
              ) : rev.complaintBreakdown.length > 0 ? (
                <div className="mt-3 space-y-1.5">
                  {rev.complaintBreakdown.map((c) => (
                    <div key={c.category} className="flex justify-between text-xs">
                      <span>{c.category}</span>
                      <span className="font-mono-num font-bold">{c.count}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--success)]">Tidak ada keluhan kategori terbuka pada ulasan yang tercatat.</p>
              )}
            </div>
          </ReShoesCard>
        </div>
      </div>
    );
  }

  if (activeTab === 'COMPETITOR_INTELLIGENCE') {
    const webSources = sources.filter((s) => s.sourceType !== 'INTERNAL_DB');
    const webPageSize = 5;
    const safeWebPage = Math.min(Math.max(1, webSourcesPage), Math.max(1, Math.ceil(webSources.length / webPageSize)));
    const pagedWebSources = webSources.slice((safeWebPage - 1) * webPageSize, safeWebPage * webPageSize);

    return (
      <div className="space-y-3">
        <ReShoesCard>
          <SectionHeader
            title="Intelijen Kompetitor & Pembanding Pasar"
            subtitle="Hanya menampilkan temuan yang memiliki sumber URL & timestamp akses nyata (Zero Fabrication)"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusBadge label={webStatus.status} tone={webStatus.ready ? 'success' : 'warning'} />
            <span className="text-xs text-[var(--text-secondary)]">{webStatus.reason}</span>
          </div>

          {webSources.length === 0 ? (
            <div className="mt-4">
              <EmptyStateCard
                icon={<Globe className="h-7 w-7 text-[var(--brand-gold)]" />}
                title="Belum Ada Sumber Kompetitor Eksternal Terverifikasi"
                subtitle="Jalankan Riset AI dengan Web Research aktif atau verifikasi URL kompetitor publik di submenu Research Sources. Harga dan promo kompetitor lokal tidak pernah dikarang otomatis."
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {pagedWebSources.map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text-primary)]">{s.title}</span>
                    <StatusBadge
                      label={s.verificationStatus}
                      tone={s.verificationStatus === 'VERIFIED' ? 'success' : s.verificationStatus === 'REACHABLE' ? 'info' : 'warning'}
                    />
                  </div>
                  {s.url && (
                    <div className="mt-1 truncate text-[11px] text-[var(--brand-gold)]">
                      {s.url}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{s.snippet}</p>
                  <div className="font-mono-num mt-1.5 text-[10px] text-[var(--text-muted)]">
                    Diakses: {formatDateTime(s.accessedAt)} · Trust: {s.trustTier}
                  </div>
                </div>
              ))}
              <PaginationBar
                currentPage={safeWebPage}
                totalItems={webSources.length}
                pageSize={webPageSize}
                onPageChange={setWebSourcesPage}
                itemLabel="sumber"
              />
            </div>
          )}
        </ReShoesCard>
      </div>
    );
  }

  // activeTab === 'ANALYSIS'
  const insightsPageSize = 4;
  const safeInsightsPage = Math.min(Math.max(1, insightsPage), Math.max(1, Math.ceil(reportInsights.length / insightsPageSize)));
  const pagedInsights = reportInsights.slice((safeInsightsPage - 1) * insightsPageSize, safeInsightsPage * insightsPageSize);

  return (
    <div className="space-y-3">
      <ReShoesCard>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionHeader
            title="Pilih Sesi Laporan Analisa 4-Layer"
            subtitle="Descriptive · Diagnostic · Predictive (Gated) · Prescriptive"
          />
          {reports.length > 0 && (
            <select
              value={activeReport?.id ?? ''}
              onChange={(e) => {
                setSelectedReportId(e.target.value);
                setInsightsPage(1);
              }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold"
            >
              {reports.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({formatDateTime(r.createdAt)})
                </option>
              ))}
            </select>
          )}
        </div>

        {!activeReport ? (
          <div className="mt-4">
            <EmptyStateCard
              icon={<BrainCircuit className="h-7 w-7 text-[var(--brand-gold)]" />}
              title="Belum Ada Laporan Analisis"
              subtitle="Jalankan riset dari menu AI Research Center untuk menghasilkan analisis 4-layer lengkap."
            />
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <CompactTabBar
              ariaLabel="Subtab Laporan Analisa 4-Layer"
              activeTab={analysisSubTab}
              onChange={setAnalysisSubTab}
              tabs={[
                { id: 'FOUR_LAYERS', label: 'Matriks 4-Layer', count: activeReport.sections.length },
                { id: 'CLAIMS_INSIGHTS', label: 'Klasifikasi Klaim & Insight', count: reportInsights.length },
                { id: 'NARRATIVE', label: 'Narasi Laporan Lengkap' },
              ]}
            />

            {analysisSubTab === 'FOUR_LAYERS' && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {activeReport.sections.map((sec) => (
                  <div
                    key={sec.layer}
                    className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/55 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--text-primary)]">{sec.heading}</span>
                      <StatusBadge
                        label={sec.layer}
                        tone={
                          sec.layer === 'PREDICTIVE' && activeReport.predictiveStatus === 'INSUFFICIENT_HISTORY'
                            ? 'warning'
                            : 'info'
                        }
                      />
                    </div>
                    <p className="mt-2 whitespace-pre-line text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {sec.narrative}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {analysisSubTab === 'CLAIMS_INSIGHTS' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {pagedInsights.map((ins) => {
                    const meta = CLAIM_META[ins.claimLabel];
                    return (
                      <div
                        key={ins.id}
                        className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[var(--text-primary)]">{ins.title}</span>
                          <StatusBadge label={meta.label} tone={meta.tone} />
                        </div>
                        <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">{ins.finding}</p>
                        <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">
                          Layer: {ins.analysisLayer} · Bukti: {ins.evidenceSummary}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <PaginationBar
                  currentPage={safeInsightsPage}
                  totalItems={reportInsights.length}
                  pageSize={insightsPageSize}
                  onPageChange={setInsightsPage}
                  itemLabel="insight"
                />
              </div>
            )}

            {analysisSubTab === 'NARRATIVE' && (
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]/35 p-4">
                <div className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                  Narasi Laporan Eksekutif Lengkap (Bahasa Indonesia)
                </div>
                {renderMarkdownNarrative(activeReport.narrativeMarkdown)}
              </div>
            )}
          </div>
        )}
      </ReShoesCard>
    </div>
  );
};
