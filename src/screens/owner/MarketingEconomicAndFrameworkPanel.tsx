import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../../components/SharedComponents';
import { useReShoes } from '../../store/ReShoesContext';
import type {
  AiGeneratedCustomVisual,
  EconomicImpactDirection,
  FinancialPeriodFilter,
  MarketingEconomicFrameworkReport,
} from '../../types/models';
import { formatDateTime, formatRupiah } from '../../utils/formatters';

type PanelSectionTab = 'EKONOMI' | 'FRAMEWORK_7P' | 'STP_SWOT_AIDA' | 'VISUAL_AI';

const ECONOMIC_FOCUS_PRESETS: Array<{ label: string; focus: string }> = [
  {
    label: 'Inflasi & Daya Beli',
    focus:
      'Inflasi daerah Kalimantan Selatan, indeks daya beli rumah tangga, UMK Banjarbaru, dan kecenderungan memilih reparasi sepatu dibanding beli baru',
  },
  {
    label: 'Biaya Bahan & Margin',
    focus:
      'Tren harga bahan baku lem PU, cat kulit, pembersih sepatu, biaya logistik regional, dan dampaknya terhadap margin layanan bengkel sepatu',
  },
  {
    label: 'Tren Repair vs Beli Baru',
    focus:
      'Pergeseran perilaku konsumen muda dan pekerja untuk memperpanjang usia sepatu lewat layanan reglue, repaint, dan deep clean di tengah ekonomi selektif',
  },
  {
    label: 'Potensi ASN & Komunitas',
    focus:
      'Daya beli ASN, mahasiswa, dan komunitas lari serta olahraga di Banjarbaru dan Banjarmasin sebagai pasar utama perawatan sepatu bernilai tinggi',
  },
];

const VISUAL_TYPE_OPTIONS: Array<{
  id: AiGeneratedCustomVisual['visualType'];
  label: string;
  desc: string;
}> = [
  {
    id: '7P_RADAR_BLUEPRINT',
    label: 'Blueprint 7P Marketing Mix',
    desc: 'Infografis skor aktual vs target 7 pilar pemasaran ReShoes saat ini',
  },
  {
    id: 'ECONOMIC_IMPACT_MATRIX',
    label: 'Matriks Dampak Ekonomi',
    desc: 'Pemetaan tekanan ekonomi makro terhadap peluang dan risiko bisnis bengkel',
  },
  {
    id: 'SWOT_TOWS_MAP',
    label: 'Peta Strategi SWOT & TOWS',
    desc: 'Ringkasan kekuatan internal dan strategi aksi hadapi kondisi pasar',
  },
  {
    id: 'GROWTH_SCENARIO_CHART',
    label: 'Grafik Proyeksi 3 Skenario',
    desc: 'Perbandingan target order, omzet, dan margin Konservatif hingga Ekspansif',
  },
  {
    id: 'CUSTOMER_AIDA_FUNNEL',
    label: 'Diagram Funnel AIDA & Retensi',
    desc: 'Visualisasi kesehatan perjalanan pelanggan dari Awareness hingga Repeat Order',
  },
];

function wrapSvgText(text: string, maxChars: number, maxLines = 2): string[] {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > maxChars - 3 ? `${last.slice(0, maxChars - 3)}...` : `${last}...`;
  }
  return lines;
}

function downloadSvgElement(svgEl: SVGSVGElement | null, filenameBase: string, format: 'svg' | 'png'): void {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const viewBox = svgEl.getAttribute('viewBox') || '0 0 880 460';
  const parts = viewBox.split(/\s+/).map(Number);
  const vbWidth = Number.isFinite(parts[2]) && parts[2] > 0 ? parts[2] : 880;
  const vbHeight = Number.isFinite(parts[3]) && parts[3] > 0 ? parts[3] : 460;
  clone.setAttribute('width', String(vbWidth));
  clone.setAttribute('height', String(vbHeight));

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(clone);

  if (format === 'svg') {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameBase}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return;
  }

  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = vbWidth * scale;
    canvas.height = vbHeight * scale;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0D1520';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, vbWidth, vbHeight);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${filenameBase}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    URL.revokeObjectURL(svgUrl);
  };
  img.onerror = () => {
    URL.revokeObjectURL(svgUrl);
  };
  img.src = svgUrl;
}

function directionMeta(dir: EconomicImpactDirection): {
  label: string;
  tone: 'success' | 'error' | 'info';
  hex: string;
} {
  if (dir === 'PELUANG') return { label: 'Peluang Bisnis', tone: 'success', hex: '#22C55E' };
  if (dir === 'RISIKO') return { label: 'Risiko Ekonomi', tone: 'error', hex: '#EF4444' };
  return { label: 'Dampak Netral', tone: 'info', hex: '#38BDF8' };
}

function formatShortRp(val: number): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(1)} M`;
  if (n >= 1_000_000) return `Rp ${(n / 1_000_000).toFixed(1)} Jt`;
  if (n >= 1_000) return `Rp ${Math.round(n / 1_000)} Rb`;
  return `Rp ${n}`;
}

export const MarketingEconomicAndFrameworkPanel: React.FC<{
  periodFilter: FinancialPeriodFilter;
}> = ({ periodFilter }) => {
  const {
    state,
    fetchMarketingEconomicAnalyses,
    runMarketingEconomicFrameworkResearch,
    generateMarketingAiVisual,
  } = useReShoes();

  const [sectionTab, setSectionTab] = useState<PanelSectionTab>('EKONOMI');
  const [ekonomiSubTab, setEkonomiSubTab] = useState<'SUMMARY_CHART' | 'INDICATORS' | 'STRATEGIC_INSIGHTS' | 'SOURCES'>('SUMMARY_CHART');
  const [frameworkSubTab, setFrameworkSubTab] = useState<'RADAR' | 'DETAILS'>('RADAR');
  const [stpSubTab, setStpSubTab] = useState<'STP' | 'SWOT_TOWS' | 'AIDA'>('STP');
  const [visualSubTab, setVisualSubTab] = useState<'FLOW' | 'SCENARIO' | 'INFOGRAPHIC'>('FLOW');
  const [runnerExpanded, setRunnerExpanded] = useState(false);

  const [indPage, setIndPage] = useState(1);
  const [strategicInsPage, setStrategicInsPage] = useState(1);
  const [groundedSrcPage, setGroundedSrcPage] = useState(1);
  const [pillarDetailPage, setPillarDetailPage] = useState(1);
  const [aidaPage, setAidaPage] = useState(1);

  const [regionFocus, setRegionFocus] = useState(
    state.marketingAgentSettings?.marketRegion || 'Banjarbaru dan Kalimantan Selatan'
  );
  const [economicFocus, setEconomicFocus] = useState(ECONOMIC_FOCUS_PRESETS[0].focus);
  const [customBrief, setCustomBrief] = useState('');
  const [running, setRunning] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fetchedReports, setFetchedReports] = useState<MarketingEconomicFrameworkReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [selectedPillar, setSelectedPillar] = useState<string | null>(null);
  const [selectedFlowIdx, setSelectedFlowIdx] = useState<number>(0);

  // On-demand AI Infographic Generator state
  const [visualType, setVisualType] = useState<AiGeneratedCustomVisual['visualType']>('7P_RADAR_BLUEPRINT');
  const [visualBrief, setVisualBrief] = useState('');
  const [generatingVisual, setGeneratingVisual] = useState(false);
  const [selectedVisualId, setSelectedVisualId] = useState<string | null>(null);

  // SVG refs for high-res download
  const economicChartSvgRef = useRef<SVGSVGElement | null>(null);
  const radar7pSvgRef = useRef<SVGSVGElement | null>(null);
  const strategyFlowSvgRef = useRef<SVGSVGElement | null>(null);
  const scenarioChartSvgRef = useRef<SVGSVGElement | null>(null);
  const customInfographicSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchMarketingEconomicAnalyses().then((res) => {
      if (!active) return;
      setLoadingLatest(false);
      if (res.ok && res.reports) {
        setFetchedReports(res.reports);
        if (res.reports.length > 0) {
          setSelectedReportId((prev) => prev || res.reports![0].id);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [fetchMarketingEconomicAnalyses]);

  const allReports = useMemo(() => {
    const fromState = state.marketingEconomicAnalyses ?? [];
    if (fromState.length > 0) return fromState;
    return fetchedReports;
  }, [fetchedReports, state.marketingEconomicAnalyses]);

  const activeReport = useMemo(() => {
    if (allReports.length === 0) return null;
    if (selectedReportId) {
      const found = allReports.find((r) => r.id === selectedReportId);
      if (found) return found;
    }
    return allReports[0];
  }, [allReports, selectedReportId]);

  const activeCustomVisual = useMemo(() => {
    const list = activeReport?.customVisuals ?? [];
    if (list.length === 0) return null;
    if (selectedVisualId) {
      const found = list.find((v) => v.id === selectedVisualId);
      if (found) return found;
    }
    return list[0];
  }, [activeReport, selectedVisualId]);

  const handleRunEconomicResearch = async () => {
    setRunning(true);
    setErrorMsg(null);
    const res = await runMarketingEconomicFrameworkResearch({
      periodFilter,
      regionFocus: regionFocus.trim() || 'Banjarbaru dan Kalimantan Selatan',
      economicFocus: economicFocus.trim() || ECONOMIC_FOCUS_PRESETS[0].focus,
      customBrief: customBrief.trim() || undefined,
    });
    setRunning(false);
    if (!res.ok || !res.report) {
      setErrorMsg(res.error || 'Gagal menjalankan riset ekonomi dan framework 7P.');
      return;
    }
    setSelectedReportId(res.report.id);
    setIndPage(1);
    setStrategicInsPage(1);
    setGroundedSrcPage(1);
    setPillarDetailPage(1);
    setAidaPage(1);
    setRunnerExpanded(false);
    setFetchedReports((prev) => [res.report!, ...prev.filter((r) => r.id !== res.report!.id)]);
  };

  const handleGenerateCustomVisual = async () => {
    if (!activeReport) return;
    setGeneratingVisual(true);
    setErrorMsg(null);
    const res = await generateMarketingAiVisual({
      reportId: activeReport.id,
      visualType,
      customBrief: visualBrief.trim() || undefined,
    });
    setGeneratingVisual(false);
    if (!res.ok || !res.visual) {
      setErrorMsg(res.error || 'Gagal membuat visualisasi infografis AI.');
      return;
    }
    setSelectedVisualId(res.visual.id);
    setSectionTab('VISUAL_AI');
    setVisualSubTab('INFOGRAPHIC');
  };

  // Precompute 7P Radar SVG geometry
  const radarData = useMemo(() => {
    const defaultPillars = [
      'Product',
      'Price',
      'Place',
      'Promotion',
      'People',
      'Process',
      'Physical Evidence',
    ];
    const items = activeReport?.marketingMix7P ?? [];
    const ordered = defaultPillars.map((pillarName) => {
      const match = items.find((i) => i.pillar === pillarName);
      return (
        match ?? {
          pillar: pillarName as MarketingEconomicFrameworkReport['marketingMix7P'][number]['pillar'],
          indonesianLabel: pillarName,
          currentScore: 0,
          targetScore: 80,
          liveContextMetric: '-',
          currentDiagnosisNarrative: '',
          actionPlanNarrative: '',
        }
      );
    });
    const cx = 240;
    const cy = 225;
    const maxR = 148;
    const count = ordered.length;

    const pointAt = (index: number, pct: number) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * index) / count;
      const r = (Math.max(0, Math.min(100, pct)) / 100) * maxR;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    };

    const actualPolygon = ordered.map((item, i) => {
      const pt = pointAt(i, item.currentScore);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    });
    const targetPolygon = ordered.map((item, i) => {
      const pt = pointAt(i, item.targetScore);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    });

    return { ordered, cx, cy, maxR, pointAt, actualPolygon: actualPolygon.join(' '), targetPolygon: targetPolygon.join(' ') };
  }, [activeReport]);

  const showRunnerForm = runnerExpanded || !activeReport;

  return (
    <div className="space-y-3">
      {/* Control & Runner Header (Collapsible when report exists) */}
      <ReShoesCard>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <SectionHeader
              title="Riset Ekonomi Makro & Framework Marketing 7P Berbasis AI"
              subtitle="Hubungkan kondisi ekonomi regional langsung dengan data transaksi bengkel ReShoes, audit 7P, STP, SWOT/TOWS & AIDA"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {allReports.length > 0 && (
              <select
                value={activeReport?.id || ''}
                onChange={(e) => {
                  setSelectedReportId(e.target.value);
                  setSelectedVisualId(null);
                  setIndPage(1);
                  setStrategicInsPage(1);
                  setGroundedSrcPage(1);
                  setPillarDetailPage(1);
                  setAidaPage(1);
                }}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                {allReports.map((r) => (
                  <option key={r.id} value={r.id}>
                    {formatDateTime(r.generatedAt)} · {r.periodLabel} ({r.regionFocus})
                  </option>
                ))}
              </select>
            )}
            {activeReport && (
              <button
                type="button"
                onClick={() => setRunnerExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)] px-3 py-1.5 text-xs font-bold text-[var(--brand-gold)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{showRunnerForm ? 'Tutup Form Riset' : 'Konfigurasi Riset Baru'}</span>
                {showRunnerForm ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        </div>

        {showRunnerForm && (
          <div className="mt-3 border-t border-[var(--divider-subtle)] pt-3">
            {/* Preset Focus Chips */}
            <div className="flex flex-wrap gap-1.5">
              {ECONOMIC_FOCUS_PRESETS.map((preset) => {
                const isSelected = economicFocus === preset.focus;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setEconomicFocus(preset.focus)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      isSelected
                        ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)]/15 text-[var(--brand-gold)]'
                        : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Inputs Grid */}
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-secondary)]">
                  Wilayah Fokus Riset Ekonomi
                </label>
                <input
                  type="text"
                  value={regionFocus}
                  onChange={(e) => setRegionFocus(e.target.value)}
                  placeholder="Contoh: Banjarbaru dan Kalimantan Selatan"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--brand-gold)] focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-secondary)]">
                  Fokus Indikator Ekonomi yang Diteliti
                </label>
                <input
                  type="text"
                  value={economicFocus}
                  onChange={(e) => setEconomicFocus(e.target.value)}
                  placeholder="Inflasi, daya beli, UMK daerah, biaya bahan baku, tren jasa reparasi sepatu..."
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--brand-gold)] focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-bold text-[var(--text-secondary)]">
                  Arahan Tambahan Owner (Opsional)
                </label>
                <input
                  type="text"
                  value={customBrief}
                  onChange={(e) => setCustomBrief(e.target.value)}
                  placeholder="Contoh: Fokus evaluasi paket bundling Reglue + Deep Clean menghadapi musim hujan dan kenaikan harga lem"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--brand-gold)] focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={running}
                onClick={() => void handleRunEconomicResearch()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-gold)] px-4 py-2.5 text-xs font-extrabold text-[#101C28] shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Meneliti Ekonomi & Menyusun 7P...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Jalankan Riset Ekonomi & Framework 7P AI</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-2 text-xs font-semibold text-[var(--error)]">
            {errorMsg}
          </div>
        )}
      </ReShoesCard>

      {/* Loading or Empty State */}
      {loadingLatest && !activeReport ? (
        <ReShoesCard>
          <div className="flex items-center gap-2 py-8 text-xs text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-gold)]" />
            <span>Memuat laporan riset ekonomi & framework 7P tersimpan...</span>
          </div>
        </ReShoesCard>
      ) : !activeReport ? (
        <ReShoesCard>
          <EmptyStateCard
            icon={<Compass className="h-8 w-8 text-[var(--brand-gold)]" />}
            title="Belum Ada Laporan Riset Ekonomi & Framework 7P"
            subtitle="Tekan tombol Jalankan Riset Ekonomi & Framework 7P AI di atas agar agen menelusuri kondisi ekonomi aktual, mengaitkannya dengan telemetri bisnis ReShoes saat ini, dan menghasilkan diagram serta chart strategis."
          />
        </ReShoesCard>
      ) : (
        <>
          {/* Live Context Snapshot Banner */}
          <ReShoesCard>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--divider-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge label={`Periode ${activeReport.periodLabel}`} tone="info" />
                <StatusBadge label={activeReport.regionFocus} tone="warning" />
                <span className="text-[11px] text-[var(--text-muted)]">
                  Disusun {formatDateTime(activeReport.generatedAt)}
                </span>
              </div>
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Layanan Utama: <strong className="text-[var(--brand-gold)]">{activeReport.liveBusinessSnapshot.topServiceName}</strong>
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: 'Order Periode',
                  val: `${activeReport.liveBusinessSnapshot.ordersCount} order`,
                  sub: `${activeReport.liveBusinessSnapshot.shoesCount} pasang`,
                },
                {
                  label: 'Omzet Diakui',
                  val: formatRupiah(activeReport.liveBusinessSnapshot.recognizedRevenueRp),
                  sub: 'Konteks bisnis aktif',
                },
                {
                  label: 'Rata-Rata Order',
                  val: formatRupiah(activeReport.liveBusinessSnapshot.averageOrderValueRp),
                  sub: 'AOV aktual',
                },
                {
                  label: 'Margin Kontribusi',
                  val:
                    activeReport.liveBusinessSnapshot.contributionMarginPct !== null
                      ? `${activeReport.liveBusinessSnapshot.contributionMarginPct.toFixed(1)}%`
                      : 'Belum ada',
                  sub: 'Kesehatan profit',
                },
                {
                  label: 'Repeat Order',
                  val:
                    activeReport.liveBusinessSnapshot.repeatRatePct !== null
                      ? `${activeReport.liveBusinessSnapshot.repeatRatePct.toFixed(1)}%`
                      : 'Belum ada',
                  sub: 'Retensi pelanggan',
                },
                {
                  label: 'Utilisasi & Rework',
                  val: `${activeReport.liveBusinessSnapshot.utilizationPct.toFixed(0)}%`,
                  sub: `Rework ${activeReport.liveBusinessSnapshot.reworkRatePct.toFixed(1)}%`,
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5"
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {m.label}
                  </div>
                  <div className="mt-1 font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
                    {m.val}
                  </div>
                  <div className="text-[10px] text-[var(--text-secondary)]">{m.sub}</div>
                </div>
              ))}
            </div>

            {/* 4 Segmented Inner View Tabs */}
            <div className="mt-3 border-t border-[var(--divider-subtle)] pt-3">
              <CompactTabBar
                ariaLabel="Tab Riset Ekonomi dan Framework 7P"
                activeTab={sectionTab}
                onChange={setSectionTab}
                tabs={[
                  { id: 'EKONOMI', label: '1. Riset Ekonomi & Insight', icon: <TrendingUp className="h-3.5 w-3.5" /> },
                  { id: 'FRAMEWORK_7P', label: '2. Framework 7P & Radar', icon: <Target className="h-3.5 w-3.5" /> },
                  { id: 'STP_SWOT_AIDA', label: '3. STP, SWOT/TOWS & AIDA', icon: <Layers className="h-3.5 w-3.5" /> },
                  { id: 'VISUAL_AI', label: '4. Diagram & Infografis AI', icon: <ImageIcon className="h-3.5 w-3.5" /> },
                ]}
              />
            </div>
          </ReShoesCard>

          {/* SECTION 1: RISET EKONOMI & STRATEGIC INSIGHT */}
          {sectionTab === 'EKONOMI' && (() => {
            const indPageSize = 4;
            const safeIndPage = Math.min(Math.max(1, indPage), Math.max(1, Math.ceil(activeReport.economicIndicators.length / indPageSize)));
            const pagedIndicators = activeReport.economicIndicators.slice((safeIndPage - 1) * indPageSize, safeIndPage * indPageSize);

            const sortedStrategic = [...activeReport.strategicInsights].sort((a, b) => b.priorityScore - a.priorityScore);
            const insPageSize = 4;
            const safeInsPage = Math.min(Math.max(1, strategicInsPage), Math.max(1, Math.ceil(sortedStrategic.length / insPageSize)));
            const pagedStrategic = sortedStrategic.slice((safeInsPage - 1) * insPageSize, safeInsPage * insPageSize);

            const srcPageSize = 6;
            const safeSrcPage = Math.min(Math.max(1, groundedSrcPage), Math.max(1, Math.ceil(activeReport.groundedSources.length / srcPageSize)));
            const pagedSources = activeReport.groundedSources.slice((safeSrcPage - 1) * srcPageSize, safeSrcPage * srcPageSize);

            return (
            <div className="space-y-3">
              <CompactTabBar
                ariaLabel="Subtab Riset Ekonomi"
                activeTab={ekonomiSubTab}
                onChange={setEkonomiSubTab}
                tabs={[
                  { id: 'SUMMARY_CHART', label: 'Ringkasan & Grafik Korelasi' },
                  { id: 'INDICATORS', label: 'Indikator Ekonomi', count: activeReport.economicIndicators.length },
                  { id: 'STRATEGIC_INSIGHTS', label: 'Strategic Insights', count: sortedStrategic.length },
                  { id: 'SOURCES', label: 'Referensi Web', count: activeReport.groundedSources.length },
                ]}
              />

              {ekonomiSubTab === 'SUMMARY_CHART' && (
              <div className="space-y-3">
              {/* Executive Summary & Linkage */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <ReShoesCard>
                  <SectionHeader
                    title="Ringkasan Riset Ekonomi Terkini"
                    subtitle="Potret kondisi makroekonomi Indonesia dan dinamika ekonomi regional wilayah sasaran"
                  />
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {activeReport.executiveEconomicSummary}
                  </p>
                </ReShoesCard>

                <ReShoesCard>
                  <SectionHeader
                    title="Keterkaitan Langsung dengan Bisnis ReShoes"
                    subtitle="Sintesis bagaimana daya beli, inflasi, dan tren pasar memengaruhi bengkel saat ini"
                  />
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {activeReport.businessConnectionSynthesis}
                  </p>
                </ReShoesCard>
              </div>

              {/* Economic Pressure vs Business Impact Chart (SVG) */}
              <ReShoesCard>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionHeader
                    title="Grafik Korelasi Tekanan Ekonomi vs Dampak ke Bisnis ReShoes"
                    subtitle="Perbandingan skor tekanan indikator ekonomi (0-100) dengan besarnya dampak ke order serta margin bengkel"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(economicChartSvgRef.current, `reshoes-ekonomi-dampak-${activeReport.id}`, 'svg')
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:border-[var(--brand-gold)] hover:text-[var(--text-primary)]"
                    >
                      <Download className="h-3.5 w-3.5" /> SVG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(economicChartSvgRef.current, `reshoes-ekonomi-dampak-${activeReport.id}`, 'png')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-gold)]/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--brand-gold)] hover:bg-[var(--brand-gold)]/25"
                    >
                      <Download className="h-3.5 w-3.5" /> PNG HD
                    </button>
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#0D1520] p-3">
                  <svg
                    ref={economicChartSvgRef}
                    viewBox={`0 0 880 ${Math.max(260, 96 + activeReport.economicIndicators.length * 58)}`}
                    className="h-auto w-full min-w-[660px]"
                  >
                    <rect x="0" y="0" width="880" height={Math.max(260, 96 + activeReport.economicIndicators.length * 58)} rx="14" fill="#0D1520" />
                    <text x="24" y="30" fill="#F8FAFC" fontSize="14" fontWeight="700">
                      Peta Tekanan Ekonomi vs Dampak Bisnis — {activeReport.regionFocus}
                    </text>
                    <text x="24" y="48" fill="#94A3B8" fontSize="11">
                      Periode {activeReport.periodLabel} · Warna indikator menunjukkan arah peluang, risiko, atau netral
                    </text>
                    {/* Legend */}
                    <rect x="570" y="18" width="12" height="12" rx="3" fill="#64748B" />
                    <text x="588" y="28" fill="#CBD5E1" fontSize="11">Tekanan Ekonomi</text>
                    <rect x="705" y="18" width="12" height="12" rx="3" fill="#22C55E" />
                    <text x="723" y="28" fill="#CBD5E1" fontSize="11">Peluang</text>
                    <rect x="782" y="18" width="12" height="12" rx="3" fill="#EF4444" />
                    <text x="800" y="28" fill="#CBD5E1" fontSize="11">Risiko</text>

                    {/* Grid Lines */}
                    {[0, 25, 50, 75, 100].map((tick) => {
                      const x = 290 + (tick / 100) * 530;
                      return (
                        <g key={tick}>
                          <line
                            x1={x}
                            y1="66"
                            x2={x}
                            y2={76 + activeReport.economicIndicators.length * 58}
                            stroke="#1E293B"
                            strokeDasharray="3 3"
                          />
                          <text x={x} y="62" fill="#64748B" fontSize="10" textAnchor="middle">
                            {tick}
                          </text>
                        </g>
                      );
                    })}

                    {activeReport.economicIndicators.map((ind, idx) => {
                      const y = 84 + idx * 58;
                      const meta = directionMeta(ind.direction);
                      const pressureW = (ind.economicPressureScore / 100) * 530;
                      const impactW = (ind.businessImpactScore / 100) * 530;
                      return (
                        <g key={ind.id}>
                          <text x="24" y={y + 12} fill="#F1F5F9" fontSize="12" fontWeight="700">
                            {ind.indicatorName.length > 34 ? `${ind.indicatorName.slice(0, 32)}...` : ind.indicatorName}
                          </text>
                          <text x="24" y={y + 28} fill="#94A3B8" fontSize="10">
                            {ind.category} · {meta.label}
                          </text>

                          {/* Pressure Bar */}
                          <rect x="290" y={y} width="530" height="13" rx="6" fill="#162233" />
                          <rect x="290" y={y} width={Math.max(8, pressureW)} height="13" rx="6" fill="#64748B" />
                          <text x={298 + Math.max(8, pressureW)} y={y + 10} fill="#CBD5E1" fontSize="10" fontWeight="700">
                            {ind.economicPressureScore}
                          </text>

                          {/* Business Impact Bar */}
                          <rect x="290" y={y + 18} width="530" height="15" rx="6" fill="#162233" />
                          <rect x="290" y={y + 18} width={Math.max(8, impactW)} height="15" rx="6" fill={meta.hex} />
                          <text x={298 + Math.max(8, impactW)} y={y + 29} fill={meta.hex} fontSize="10" fontWeight="700">
                            {ind.businessImpactScore}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </ReShoesCard>
              </div>
              )}

              {/* Economic Indicators Detail Grid */}
              {ekonomiSubTab === 'INDICATORS' && (
              <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {pagedIndicators.map((ind) => {
                  const meta = directionMeta(ind.direction);
                  return (
                    <ReShoesCard key={ind.id}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                            {ind.category}
                          </div>
                          <h3 className="mt-0.5 text-sm font-extrabold text-[var(--text-primary)]">
                            {ind.indicatorName}
                          </h3>
                        </div>
                        <StatusBadge label={meta.label} tone={meta.tone} />
                      </div>
                      <p className="mt-2 rounded-lg bg-[var(--surface-secondary)] px-2.5 py-2 text-[11px] font-semibold text-[var(--text-primary)]">
                        Kondisi Terkini: {ind.currentCondition}
                      </p>
                      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {ind.businessLinkageNarrative}
                      </p>
                      <div className="mt-2.5 rounded-lg border border-[var(--brand-gold)]/25 bg-[var(--primary-tint)] px-3 py-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                          Langkah Respons Bengkel
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-primary)]">
                          {ind.recommendedResponse}
                        </p>
                      </div>
                    </ReShoesCard>
                  );
                })}
              </div>
              <PaginationBar
                currentPage={safeIndPage}
                totalItems={activeReport.economicIndicators.length}
                pageSize={indPageSize}
                onPageChange={setIndPage}
                itemLabel="indikator"
              />
              </div>
              )}

              {/* Prioritized Strategic Insights */}
              {ekonomiSubTab === 'STRATEGIC_INSIGHTS' && (
              <ReShoesCard>
                <SectionHeader
                  title="Rekomendasi Strategic Insight yang Dapat Diambil"
                  subtitle="Keputusan taktis dan strategis yang disusun berdasarkan pemicu ekonomi dan kondisi operasional aktual"
                />
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    {pagedStrategic.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded-md bg-[var(--brand-gold)]/15 px-2 py-0.5 text-[10px] font-extrabold text-[var(--brand-gold)]">
                              {item.horizonLabel}
                            </span>
                            <span className="font-mono-num text-[11px] font-extrabold text-[var(--success)]">
                              Skor Prioritas {item.priorityScore}/100
                            </span>
                          </div>
                          <h4 className="mt-2 text-sm font-extrabold text-[var(--text-primary)]">
                            {item.title}
                          </h4>
                          <div className="mt-1 text-[11px] font-semibold text-[var(--info)]">
                            Pemicu Ekonomi: {item.economicDriver}
                          </div>
                          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {item.strategicRationale}
                          </p>
                          <div className="mt-2.5 border-t border-[var(--divider-subtle)] pt-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                              Aksi Nyata
                            </div>
                            <p className="mt-0.5 text-xs font-medium text-[var(--text-primary)]">
                              {item.concreteAction}
                            </p>
                            <div className="mt-1.5 text-[11px] font-bold text-[var(--brand-gold)]">
                              Target KPI: {item.expectedImpactMetric}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                  <PaginationBar
                    currentPage={safeInsPage}
                    totalItems={sortedStrategic.length}
                    pageSize={insPageSize}
                    onPageChange={setStrategicInsPage}
                    itemLabel="insight"
                  />
                </div>
              </ReShoesCard>
              )}

              {/* Grounded Web Sources */}
              {ekonomiSubTab === 'SOURCES' && (
              <ReShoesCard>
                <SectionHeader
                  title="Sumber Referensi Riset Ekonomi Terverifikasi (Web Grounding)"
                  subtitle="Tautan publik yang diakses oleh mesin riset AI untuk memvalidasi konteks ekonomi makro dan regional"
                />
                {activeReport.groundedSources.length === 0 ? (
                  <p className="mt-3 text-xs text-[var(--text-muted)]">Tidak ada referensi web tercatat pada laporan ini.</p>
                ) : (
                  <div className="mt-2.5 space-y-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {pagedSources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs transition-colors hover:border-[var(--brand-gold)]"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold text-[var(--text-primary)]">{src.title}</div>
                            <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                              <Globe className="h-3 w-3 shrink-0" />
                              <span className="truncate">{src.domain}</span>
                            </div>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--brand-gold)]" />
                        </a>
                      ))}
                    </div>
                    <PaginationBar
                      currentPage={safeSrcPage}
                      totalItems={activeReport.groundedSources.length}
                      pageSize={srcPageSize}
                      onPageChange={setGroundedSrcPage}
                      itemLabel="referensi"
                    />
                  </div>
                )}
              </ReShoesCard>
              )}
            </div>
            );
          })()}

          {/* SECTION 2: FRAMEWORK 7P MARKETING MIX & RADAR CHART */}
          {sectionTab === 'FRAMEWORK_7P' && (() => {
            const pPageSize = 4;
            const safePPage = Math.min(Math.max(1, pillarDetailPage), Math.max(1, Math.ceil(activeReport.marketingMix7P.length / pPageSize)));
            const pagedPillars = activeReport.marketingMix7P.slice((safePPage - 1) * pPageSize, safePPage * pPageSize);
            return (
            <div className="space-y-3">
              <CompactTabBar
                ariaLabel="Subtab Framework 7P"
                activeTab={frameworkSubTab}
                onChange={setFrameworkSubTab}
                tabs={[
                  { id: 'RADAR', label: 'Radar Chart & Scoreboard 7P' },
                  { id: 'DETAILS', label: 'Diagnosis & Aksi 7 Pilar', count: activeReport.marketingMix7P.length },
                ]}
              />

              {frameworkSubTab === 'RADAR' && (
              <ReShoesCard>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionHeader
                    title="Radar Chart 7P Marketing Mix (Aktual vs Target)"
                    subtitle="Evaluasi keseimbangan 7 pilar pemasaran jasa perawatan sepatu ReShoes terhadap target ideal bisnis"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(radar7pSvgRef.current, `reshoes-radar-7p-${activeReport.id}`, 'svg')
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:border-[var(--brand-gold)]"
                    >
                      <Download className="h-3.5 w-3.5" /> SVG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(radar7pSvgRef.current, `reshoes-radar-7p-${activeReport.id}`, 'png')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-gold)]/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--brand-gold)] hover:bg-[var(--brand-gold)]/25"
                    >
                      <Download className="h-3.5 w-3.5" /> PNG HD
                    </button>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Heptagon Radar SVG */}
                  <div className="lg:col-span-6 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#0D1520] p-3">
                    <svg
                      ref={radar7pSvgRef}
                      viewBox="0 0 480 450"
                      className="mx-auto h-auto w-full max-w-[460px]"
                    >
                      <rect x="0" y="0" width="480" height="450" rx="14" fill="#0D1520" />
                      <text x="240" y="26" fill="#F8FAFC" fontSize="13" fontWeight="700" textAnchor="middle">
                        Audit 7P Marketing Mix — ReShoes {activeReport.periodLabel}
                      </text>
                      {/* Legend */}
                      <rect x="128" y="38" width="12" height="10" rx="2" fill="#D4AF37" />
                      <text x="145" y="47" fill="#E2E8F0" fontSize="10" fontWeight="600">Skor Aktual</text>
                      <rect x="248" y="38" width="12" height="10" rx="2" fill="#22C55E" />
                      <text x="265" y="47" fill="#E2E8F0" fontSize="10" fontWeight="600">Target Optimal</text>

                      {/* Concentric rings */}
                      {[25, 50, 75, 100].map((level) => {
                        const ringPts = radarData.ordered
                          .map((_, i) => {
                            const p = radarData.pointAt(i, level);
                            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                          })
                          .join(' ');
                        return (
                          <g key={level}>
                            <polygon
                              points={ringPts}
                              fill="none"
                              stroke="#1E293B"
                              strokeWidth="1"
                            />
                            <text
                              x={radarData.cx + 4}
                              y={radarData.cy - (level / 100) * radarData.maxR + 3}
                              fill="#64748B"
                              fontSize="9"
                            >
                              {level}
                            </text>
                          </g>
                        );
                      })}

                      {/* Axis spokes & labels */}
                      {radarData.ordered.map((item, idx) => {
                        const outer = radarData.pointAt(idx, 100);
                        const labelPt = radarData.pointAt(idx, 118);
                        const isSel = selectedPillar === item.pillar;
                        return (
                          <g
                            key={item.pillar}
                            className="cursor-pointer"
                            onClick={() => setSelectedPillar(item.pillar)}
                          >
                            <line
                              x1={radarData.cx}
                              y1={radarData.cy}
                              x2={outer.x}
                              y2={outer.y}
                              stroke={isSel ? '#D4AF37' : '#243449'}
                              strokeWidth={isSel ? '1.8' : '1'}
                            />
                            <text
                              x={labelPt.x}
                              y={labelPt.y}
                              fill={isSel ? '#FCD34D' : '#E2E8F0'}
                              fontSize="10.5"
                              fontWeight="700"
                              textAnchor="middle"
                            >
                              {item.pillar}
                            </text>
                            <text
                              x={labelPt.x}
                              y={labelPt.y + 13}
                              fill="#94A3B8"
                              fontSize="9.5"
                              textAnchor="middle"
                            >
                              {item.currentScore} → {item.targetScore}
                            </text>
                          </g>
                        );
                      })}

                      {/* Target Polygon */}
                      <polygon
                        points={radarData.targetPolygon}
                        fill="rgba(34, 197, 94, 0.14)"
                        stroke="#22C55E"
                        strokeWidth="2"
                        strokeDasharray="5 3"
                      />

                      {/* Actual Polygon */}
                      <polygon
                        points={radarData.actualPolygon}
                        fill="rgba(212, 175, 55, 0.28)"
                        stroke="#D4AF37"
                        strokeWidth="2.5"
                      />

                      {/* Data Dots */}
                      {radarData.ordered.map((item, idx) => {
                        const pt = radarData.pointAt(idx, item.currentScore);
                        return (
                          <circle
                            key={item.pillar}
                            cx={pt.x}
                            cy={pt.y}
                            r={selectedPillar === item.pillar ? 6 : 4.2}
                            fill="#FDE047"
                            stroke="#0D1520"
                            strokeWidth="1.5"
                            className="cursor-pointer"
                            onClick={() => setSelectedPillar(item.pillar)}
                          />
                        );
                      })}
                    </svg>
                  </div>

                  {/* Quick Pillar Scoreboard */}
                  <div className="lg:col-span-6 space-y-2.5">
                    <div className="text-xs font-bold text-[var(--text-secondary)]">
                      Ringkasan Kesenjangan Skor 7P (Klik pilar untuk menyorot di radar)
                    </div>
                    {radarData.ordered.map((item) => {
                      const gap = Math.max(0, item.targetScore - item.currentScore);
                      const isSel = selectedPillar === item.pillar;
                      return (
                        <button
                          key={item.pillar}
                          type="button"
                          onClick={() => setSelectedPillar(item.pillar)}
                          className={`w-full rounded-xl border p-3 text-left transition-colors ${
                            isSel
                              ? 'border-[var(--brand-gold)] bg-[var(--primary-tint)]'
                              : 'border-[var(--border-default)] bg-[var(--surface-secondary)] hover:border-[var(--brand-gold)]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[var(--text-primary)]">
                              {item.pillar} · <span className="font-semibold text-[var(--text-secondary)]">{item.indonesianLabel}</span>
                            </span>
                            <span className="font-mono-num text-xs font-extrabold text-[var(--brand-gold)]">
                              {item.currentScore} / {item.targetScore} {gap > 0 ? `(+${gap})` : ''}
                            </span>
                          </div>
                          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-primary)]">
                            <div
                              className="h-full rounded-full bg-[var(--brand-gold)] transition-all"
                              style={{ width: `${item.currentScore}%` }}
                            />
                          </div>
                          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                            Metrik Konteks: {item.liveContextMetric}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </ReShoesCard>
              )}

              {/* Detailed 7P Cards */}
              {frameworkSubTab === 'DETAILS' && (
              <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {pagedPillars.map((item) => (
                  <ReShoesCard key={item.pillar}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                          Pilar {item.pillar}
                        </span>
                        <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                          {item.indonesianLabel}
                        </h3>
                      </div>
                      <div className="rounded-lg bg-[var(--surface-secondary)] px-2.5 py-1 font-mono-num text-xs font-extrabold text-[var(--text-primary)]">
                        {item.currentScore} → <span className="text-[var(--success)]">{item.targetScore}</span>
                      </div>
                    </div>
                    <div className="mt-2 rounded-lg bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--info)]">
                      Data Bengkel Terkait: {item.liveContextMetric}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.currentDiagnosisNarrative}
                    </p>
                    <div className="mt-2.5 rounded-lg border border-[var(--success)]/30 bg-[var(--success-bg)] px-3 py-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--success)]">
                        Rencana Penguatan Pilar
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-primary)]">
                        {item.actionPlanNarrative}
                      </p>
                    </div>
                  </ReShoesCard>
                ))}
              </div>
              <PaginationBar
                currentPage={safePPage}
                totalItems={activeReport.marketingMix7P.length}
                pageSize={pPageSize}
                onPageChange={setPillarDetailPage}
                itemLabel="pilar"
              />
              </div>
              )}
            </div>
            );
          })()}

          {/* SECTION 3: STP, SWOT/TOWS & AIDA */}
          {sectionTab === 'STP_SWOT_AIDA' && (() => {
            const aidaPageSize = 3;
            const safeAidaPage = Math.min(Math.max(1, aidaPage), Math.max(1, Math.ceil(activeReport.aidaJourney.length / aidaPageSize)));
            const aidaStartIdx = (safeAidaPage - 1) * aidaPageSize;
            const pagedAida = activeReport.aidaJourney.slice(aidaStartIdx, aidaStartIdx + aidaPageSize);
            return (
            <div className="space-y-3">
              <CompactTabBar
                ariaLabel="Subtab STP SWOT AIDA"
                activeTab={stpSubTab}
                onChange={setStpSubTab}
                tabs={[
                  { id: 'STP', label: 'Framework STP' },
                  { id: 'SWOT_TOWS', label: 'SWOT & Matriks TOWS' },
                  { id: 'AIDA', label: 'AIDA Journey', count: activeReport.aidaJourney.length },
                ]}
              />

              {/* STP Framework */}
              {stpSubTab === 'STP' && (
              <ReShoesCard>
                <SectionHeader
                  title="Framework STP (Segmentation, Targeting, Positioning)"
                  subtitle="Penajaman segmen pelanggan paling potensial di tengah situasi ekonomi saat ini"
                />
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[
                    { title: 'Segmentation', content: activeReport.stpFramework.segmentation },
                    { title: 'Targeting', content: activeReport.stpFramework.targeting },
                    { title: 'Positioning', content: activeReport.stpFramework.positioning },
                    { title: 'Value Proposition Utama', content: activeReport.stpFramework.valuePropositionNarrative },
                  ].map((box) => (
                    <div
                      key={box.title}
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5"
                    >
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                        {box.title}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {box.content}
                      </p>
                    </div>
                  ))}
                </div>
              </ReShoesCard>
              )}

              {/* SWOT & TOWS */}
              {stpSubTab === 'SWOT_TOWS' && (
              <ReShoesCard>
                <SectionHeader
                  title="Analisis SWOT & Matriks Aksi TOWS"
                  subtitle="Memetakan kekuatan dan kelemahan internal bengkel terhadap peluang serta ancaman ekonomi eksternal"
                />
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[
                    { label: 'Strengths (Kekuatan)', items: activeReport.swotTows.strengths, color: 'text-[var(--success)]' },
                    { label: 'Weaknesses (Kelemahan)', items: activeReport.swotTows.weaknesses, color: 'text-[var(--warning)]' },
                    { label: 'Opportunities (Peluang Ekonomi)', items: activeReport.swotTows.opportunities, color: 'text-[var(--info)]' },
                    { label: 'Threats (Ancaman Ekonomi)', items: activeReport.swotTows.threats, color: 'text-[var(--error)]' },
                  ].map((q) => (
                    <div
                      key={q.label}
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5"
                    >
                      <div className={`text-xs font-extrabold ${q.color}`}>{q.label}</div>
                      <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
                        {q.items.map((pt, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--brand-gold)]" />
                            <span className="leading-relaxed">{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[
                    { title: 'Strategi SO (Agresif · Kekuatan + Peluang)', text: activeReport.swotTows.soStrategy },
                    { title: 'Strategi ST (Diversifikasi · Kekuatan + Ancaman)', text: activeReport.swotTows.stStrategy },
                    { title: 'Strategi WO (Benahi · Kelemahan + Peluang)', text: activeReport.swotTows.woStrategy },
                    { title: 'Strategi WT (Defensif · Kelemahan + Ancaman)', text: activeReport.swotTows.wtStrategy },
                  ].map((tows) => (
                    <div
                      key={tows.title}
                      className="rounded-xl border border-[var(--brand-gold)]/25 bg-[var(--primary-tint)] p-3.5"
                    >
                      <div className="text-[11px] font-extrabold text-[var(--brand-gold)]">{tows.title}</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-primary)]">{tows.text}</p>
                    </div>
                  ))}
                </div>
              </ReShoesCard>
              )}

              {/* AIDA Customer Journey */}
              {stpSubTab === 'AIDA' && (
              <ReShoesCard>
                <SectionHeader
                  title="Framework AIDA Customer Journey & Retention"
                  subtitle="Diagnosa 5 tahap perjalanan pelanggan dari pertama mengenal ReShoes hingga melakukan repeat order"
                />
                <div className="mt-3 space-y-2.5">
                  {pagedAida.map((stage, idx) => (
                    <div
                      key={stage.stage}
                      className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--brand-gold)] text-[11px] font-extrabold text-[#101C28]">
                            {aidaStartIdx + idx + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[var(--text-primary)]">
                            {stage.stage} · {stage.indonesianLabel}
                          </span>
                        </div>
                        <span className="font-mono-num text-xs font-extrabold text-[var(--brand-gold)]">
                          Kesehatan Tahap: {stage.currentHealthScore}/100
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--surface-primary)]">
                        <div
                          className="h-full rounded-full bg-[var(--brand-gold)]"
                          style={{ width: `${stage.currentHealthScore}%` }}
                        />
                      </div>
                      <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-3">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-[var(--warning)]">Hambatan Saat Ini</div>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{stage.bottleneck}</p>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-[var(--success)]">Taktik Eksekusi</div>
                          <p className="mt-0.5 text-xs text-[var(--text-primary)]">{stage.tacticalPlay}</p>
                        </div>
                        <div>
                          <div className="text-[10px] font-bold uppercase text-[var(--info)]">Target KPI</div>
                          <p className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">{stage.targetKpi}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                  <PaginationBar
                    currentPage={safeAidaPage}
                    totalItems={activeReport.aidaJourney.length}
                    pageSize={aidaPageSize}
                    onPageChange={setAidaPage}
                    itemLabel="tahap"
                  />
                </div>
              </ReShoesCard>
              )}
            </div>
            );
          })()}

          {/* SECTION 4: VISUALISASI, DIAGRAM, CHART & GENERATOR INFOGRAFIS AI */}
          {sectionTab === 'VISUAL_AI' && (
            <div className="space-y-3">
              <CompactTabBar
                ariaLabel="Subtab Visualisasi dan Infografis AI"
                activeTab={visualSubTab}
                onChange={setVisualSubTab}
                tabs={[
                  { id: 'FLOW', label: 'Diagram Alur Strategi' },
                  { id: 'SCENARIO', label: 'Proyeksi 3 Skenario' },
                  { id: 'INFOGRAPHIC', label: 'Generator Infografis AI', count: (activeReport.customVisuals ?? []).length },
                ]}
              />

              {/* 1. AI Strategy Flow Diagram SVG */}
              {visualSubTab === 'FLOW' && (
              <ReShoesCard>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionHeader
                    title="Diagram Alur Strategi Ekonomi ke Aksi 7P (Disusun AI)"
                    subtitle="Menunjukkan keterhubungan sebab-akibat dari pemicu ekonomi, kondisi bisnis saat ini, penguatan 7P, hingga dampak pertumbuhan"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(strategyFlowSvgRef.current, `reshoes-diagram-strategi-${activeReport.id}`, 'svg')
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)] hover:border-[var(--brand-gold)]"
                    >
                      <Download className="h-3.5 w-3.5" /> SVG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(strategyFlowSvgRef.current, `reshoes-diagram-strategi-${activeReport.id}`, 'png')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-gold)]/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--brand-gold)]"
                    >
                      <Download className="h-3.5 w-3.5" /> PNG HD
                    </button>
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#0D1520] p-3">
                  <svg ref={strategyFlowSvgRef} viewBox="0 0 920 290" className="h-auto w-full min-w-[740px]">
                    <rect x="0" y="0" width="920" height="290" rx="14" fill="#0D1520" />
                    <text x="24" y="28" fill="#F8FAFC" fontSize="13.5" fontWeight="700">
                      Peta Alur Strategis AI: Ekonomi → Kondisi Bisnis → Framework 7P → Dampak
                    </text>

                    {(['EKONOMI', 'KONDISI_BISNIS', 'FRAMEWORK_7P', 'DAMPAK_STRATEGIS'] as const).map(
                      (stageKey, colIdx) => {
                        const colMeta: Record<string, { label: string; stroke: string; badgeBg: string }> = {
                          EKONOMI: { label: '1. Sinyal Ekonomi', stroke: '#38BDF8', badgeBg: '#0C4A6E' },
                          KONDISI_BISNIS: { label: '2. Kondisi Bisnis', stroke: '#D4AF37', badgeBg: '#422006' },
                          FRAMEWORK_7P: { label: '3. Eksekusi 7P', stroke: '#A855F7', badgeBg: '#3B0764' },
                          DAMPAK_STRATEGIS: { label: '4. Dampak Target', stroke: '#22C55E', badgeBg: '#052E16' },
                        };
                        const m = colMeta[stageKey];
                        const nodes = activeReport.aiVisualFlowNodes.filter((n) => n.stage === stageKey).slice(0, 2);
                        const x = 24 + colIdx * 224;
                        return (
                          <g key={stageKey}>
                            <rect x={x} y="46" width="198" height="26" rx="8" fill={m.badgeBg} stroke={m.stroke} strokeWidth="1" />
                            <text x={x + 99} y="63" fill="#F8FAFC" fontSize="11" fontWeight="700" textAnchor="middle">
                              {m.label}
                            </text>

                            {colIdx < 3 && (
                              <path
                                d={`M ${x + 202} 158 L ${x + 220} 158`}
                                stroke="#64748B"
                                strokeWidth="2"
                                strokeDasharray="4 2"
                              />
                            )}

                            {nodes.map((node, nIdx) => {
                              const ny = 84 + nIdx * 96;
                              const globalIdx = activeReport.aiVisualFlowNodes.indexOf(node);
                              const isSel = selectedFlowIdx === globalIdx;
                              const titleLines = wrapSvgText(node.title, 24, 2);
                              return (
                                <g
                                  key={`${stageKey}_${nIdx}`}
                                  className="cursor-pointer"
                                  onClick={() => setSelectedFlowIdx(globalIdx)}
                                >
                                  <rect
                                    x={x}
                                    y={ny}
                                    width="198"
                                    height="84"
                                    rx="10"
                                    fill={isSel ? '#1A2B40' : '#131F2E'}
                                    stroke={isSel ? '#FCD34D' : m.stroke}
                                    strokeWidth={isSel ? '2' : '1'}
                                  />
                                  <rect x={x + 10} y={ny + 10} width="178" height="18" rx="5" fill={m.badgeBg} />
                                  <text x={x + 16} y={ny + 22} fill="#E2E8F0" fontSize="9.5" fontWeight="700">
                                    {node.metricBadge.length > 26
                                      ? `${node.metricBadge.slice(0, 24)}...`
                                      : node.metricBadge}
                                  </text>
                                  {titleLines.map((line, li) => (
                                    <text
                                      key={li}
                                      x={x + 12}
                                      y={ny + 45 + li * 14}
                                      fill="#F8FAFC"
                                      fontSize="11"
                                      fontWeight="700"
                                    >
                                      {line}
                                    </text>
                                  ))}
                                </g>
                              );
                            })}
                          </g>
                        );
                      }
                    )}
                  </svg>
                </div>

                {activeReport.aiVisualFlowNodes[selectedFlowIdx] && (
                  <div className="mt-3 rounded-xl border border-[var(--brand-gold)]/30 bg-[var(--primary-tint)] p-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[var(--brand-gold)]">
                      <span>{activeReport.aiVisualFlowNodes[selectedFlowIdx].title}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span className="text-[var(--text-primary)]">
                        {activeReport.aiVisualFlowNodes[selectedFlowIdx].metricBadge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {activeReport.aiVisualFlowNodes[selectedFlowIdx].summary}
                    </p>
                  </div>
                )}
              </ReShoesCard>
              )}

              {/* 2. 3-Scenario Growth Projection Chart */}
              {visualSubTab === 'SCENARIO' && (
              <ReShoesCard>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionHeader
                    title="Chart Proyeksi 3 Skenario Pertumbuhan Bisnis (AI)"
                    subtitle="Simulasi realistis jumlah order, proyeksi omzet, dan margin kontribusi berdasarkan kondisi ekonomi aktual"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(scenarioChartSvgRef.current, `reshoes-proyeksi-skenario-${activeReport.id}`, 'svg')
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)]"
                    >
                      <Download className="h-3.5 w-3.5" /> SVG
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgElement(scenarioChartSvgRef.current, `reshoes-proyeksi-skenario-${activeReport.id}`, 'png')
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-gold)]/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--brand-gold)]"
                    >
                      <Download className="h-3.5 w-3.5" /> PNG HD
                    </button>
                  </div>
                </div>

                {(() => {
                  const scenarios = activeReport.scenarioProjections;
                  const maxRev = Math.max(1, ...scenarios.map((s) => s.projectedRevenueRp));
                  const barColors = ['#64748B', '#D4AF37', '#22C55E'];
                  return (
                    <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div className="lg:col-span-7 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#0D1520] p-3">
                        <svg ref={scenarioChartSvgRef} viewBox="0 0 600 280" className="h-auto w-full min-w-[480px]">
                          <rect x="0" y="0" width="600" height="280" rx="14" fill="#0D1520" />
                          <text x="24" y="28" fill="#F8FAFC" fontSize="13" fontWeight="700">
                            Proyeksi Omzet & Order 3 Skenario — {activeReport.periodLabel}
                          </text>
                          {[0.25, 0.5, 0.75, 1].map((ratio) => {
                            const y = 225 - ratio * 155;
                            return (
                              <g key={ratio}>
                                <line x1="65" y1={y} x2="570" y2={y} stroke="#1E293B" strokeDasharray="3 3" />
                                <text x="58" y={y + 4} fill="#64748B" fontSize="9.5" textAnchor="end">
                                  {formatShortRp(maxRev * ratio)}
                                </text>
                              </g>
                            );
                          })}
                          {scenarios.map((sc, i) => {
                            const barH = Math.max(14, (sc.projectedRevenueRp / maxRev) * 155);
                            const x = 105 + i * 165;
                            const y = 225 - barH;
                            const color = barColors[i % barColors.length];
                            return (
                              <g key={sc.scenario}>
                                <rect x={x} y={y} width="96" height={barH} rx="8" fill={color} />
                                <text x={x + 48} y={y - 8} fill="#F8FAFC" fontSize="11" fontWeight="700" textAnchor="middle">
                                  {formatShortRp(sc.projectedRevenueRp)}
                                </text>
                                <text x={x + 48} y="245" fill="#E2E8F0" fontSize="11.5" fontWeight="700" textAnchor="middle">
                                  {sc.scenario}
                                </text>
                                <text x={x + 48} y="262" fill="#94A3B8" fontSize="10" textAnchor="middle">
                                  {sc.projectedOrders} order · Margin {sc.projectedMarginPct}%
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                      <div className="lg:col-span-5 space-y-2.5">
                        {scenarios.map((sc) => (
                          <div
                            key={sc.scenario}
                            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[var(--brand-gold)]">{sc.scenario}</span>
                              <span className="font-mono-num text-xs font-extrabold text-[var(--text-primary)]">
                                {formatRupiah(sc.projectedRevenueRp)}
                              </span>
                            </div>
                            <div className="mt-1 font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]">
                              Target {sc.projectedOrders} order · Margin Kontribusi {sc.projectedMarginPct}%
                            </div>
                            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                              {sc.keyAssumption}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </ReShoesCard>
              )}

              {/* 3. On-Demand AI Visual Infographic Generator */}
              {visualSubTab === 'INFOGRAPHIC' && (
              <ReShoesCard>
                <SectionHeader
                  title="Generator Gambar Infografis & Chart Strategis oleh AI"
                  subtitle="Pilih jenis visual yang dibutuhkan agar AI menyusun poster grafik siap unduh (SVG & PNG HD) sesuai konteks bisnis saat ini"
                />

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  {VISUAL_TYPE_OPTIONS.map((opt) => {
                    const selected = visualType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisualType(opt.id)}
                        className={`rounded-xl border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-[var(--brand-gold)] bg-[var(--primary-tint)]'
                            : 'border-[var(--border-default)] bg-[var(--surface-secondary)] hover:border-[var(--brand-gold)]/50'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold text-[var(--text-primary)]">{opt.label}</div>
                        <div className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex flex-col gap-2.5 md:flex-row">
                  <input
                    type="text"
                    value={visualBrief}
                    onChange={(e) => setVisualBrief(e.target.value)}
                    placeholder="Arahan visual opsional (misal: Fokus perbandingan margin Reglue vs Deep Clean untuk rapat tim bulanan)"
                    className="flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--brand-gold)] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={generatingVisual}
                    onClick={() => void handleGenerateCustomVisual()}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--brand-gold)] px-4 py-2 text-xs font-extrabold text-[#101C28] disabled:opacity-60"
                  >
                    {generatingVisual ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Menyusun Visual AI...</span>
                      </>
                    ) : (
                      <>
                        <BarChart3 className="h-4 w-4" />
                        <span>Generate Visual Infografis AI</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Generated Custom Visual Poster Canvas */}
                {activeCustomVisual && (
                  <div className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(activeReport.customVisuals ?? []).map((vis) => (
                          <button
                            key={vis.id}
                            type="button"
                            onClick={() => setSelectedVisualId(vis.id)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              activeCustomVisual.id === vis.id
                                ? 'bg-[var(--brand-gold)] text-[#101C28]'
                                : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {vis.headline.slice(0, 28)}
                            {vis.headline.length > 28 ? '...' : ''}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            downloadSvgElement(
                              customInfographicSvgRef.current,
                              `reshoes-infografis-${activeCustomVisual.visualType.toLowerCase()}`,
                              'svg'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-secondary)]"
                        >
                          <Download className="h-3.5 w-3.5" /> Unduh SVG
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadSvgElement(
                              customInfographicSvgRef.current,
                              `reshoes-infografis-${activeCustomVisual.visualType.toLowerCase()}`,
                              'png'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-gold)] px-3 py-1.5 text-[11px] font-extrabold text-[#101C28]"
                        >
                          <Download className="h-3.5 w-3.5" /> Unduh Gambar PNG HD
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-[var(--brand-gold)]/35 bg-[#0A111A] p-3">
                      {(() => {
                        const bars = activeCustomVisual.chartBars;
                        const takeaways = activeCustomVisual.strategicTakeaways;
                        const chartTop = 218;
                        const chartHeight = Math.max(150, bars.length * 42);
                        const takeawayTop = chartTop + chartHeight + 22;
                        const totalHeight = takeawayTop + 44 + takeaways.length * 24 + 26;
                        const toneColors: Record<string, string> = {
                          gold: '#D4AF37',
                          success: '#22C55E',
                          info: '#38BDF8',
                          warning: '#F59E0B',
                        };
                        return (
                          <svg
                            ref={customInfographicSvgRef}
                            viewBox={`0 0 920 ${totalHeight}`}
                            className="h-auto w-full min-w-[740px]"
                          >
                            <defs>
                              <linearGradient id="reshoesPosterHeader" x1="0" y1="0" x2="1" y2="1">
                                <stop offset="0%" stopColor="#16253A" />
                                <stop offset="100%" stopColor="#0D1623" />
                              </linearGradient>
                            </defs>
                            <rect x="0" y="0" width="920" height={totalHeight} rx="18" fill="#0B131E" />
                            <rect x="16" y="16" width="888" height="102" rx="14" fill="url(#reshoesPosterHeader)" stroke="#243852" />
                            <rect x="32" y="30" width="215" height="20" rx="6" fill="#D4AF37" />
                            <text x="139" y="44" fill="#101C28" fontSize="10" fontWeight="800" textAnchor="middle">
                              RESHOES AI STRATEGY INFOGRAPHIC
                            </text>
                            <text x="886" y="43" fill="#94A3B8" fontSize="10.5" textAnchor="end">
                              {activeReport.regionFocus} · {activeReport.periodLabel}
                            </text>
                            <text x="32" y="76" fill="#F8FAFC" fontSize="20" fontWeight="800">
                              {activeCustomVisual.headline.slice(0, 68)}
                            </text>
                            <text x="32" y="98" fill="#CBD5E1" fontSize="12">
                              {activeCustomVisual.subtitle.slice(0, 105)}
                            </text>

                            {/* 4 Key Metrics Strip */}
                            {activeCustomVisual.keyMetrics.map((km, idx) => {
                              const x = 16 + idx * 224;
                              const accent = toneColors[km.tone] || '#D4AF37';
                              return (
                                <g key={idx}>
                                  <rect x={x} y="132" width="212" height="68" rx="12" fill="#121E2E" stroke="#1E3048" />
                                  <rect x={x} y="132" width="4" height="68" rx="2" fill={accent} />
                                  <text x={x + 14} y="154" fill="#94A3B8" fontSize="10.5" fontWeight="600">
                                    {km.label.slice(0, 26)}
                                  </text>
                                  <text x={x + 14} y="182" fill={accent} fontSize="16" fontWeight="800">
                                    {km.value.slice(0, 20)}
                                  </text>
                                </g>
                              );
                            })}

                            {/* Chart Bars Panel */}
                            <rect x="16" y={chartTop - 12} width="888" height={chartHeight + 20} rx="14" fill="#111C2B" stroke="#1E3048" />
                            <text x="32" y={chartTop + 8} fill="#F8FAFC" fontSize="12" fontWeight="700">
                              Perbandingan Kinerja Aktual vs Target Strategis (Skala 0-100)
                            </text>
                            {bars.map((bar, idx) => {
                              const y = chartTop + 26 + idx * 40;
                              const currW = Math.max(8, (bar.currentVal / 100) * 430);
                              const targW = Math.max(8, (bar.targetVal / 100) * 430);
                              return (
                                <g key={idx}>
                                  <text x="32" y={y + 12} fill="#E2E8F0" fontSize="11.5" fontWeight="700">
                                    {bar.label.slice(0, 26)}
                                  </text>
                                  <text x="32" y={y + 26} fill="#94A3B8" fontSize="9.5">
                                    {bar.note.slice(0, 34)}
                                  </text>
                                  <rect x="260" y={y + 2} width="430" height="10" rx="5" fill="#1A293D" />
                                  <rect x="260" y={y + 2} width={currW} height="10" rx="5" fill="#D4AF37" />
                                  <rect x="260" y={y + 16} width="430" height="10" rx="5" fill="#1A293D" />
                                  <rect x="260" y={y + 16} width={targW} height="10" rx="5" fill="#22C55E" />
                                  <text x="706" y={y + 11} fill="#FCD34D" fontSize="10.5" fontWeight="700">
                                    Aktual {bar.currentVal}
                                  </text>
                                  <text x="786" y={y + 11} fill="#4ADE80" fontSize="10.5" fontWeight="700">
                                    Target {bar.targetVal}
                                  </text>
                                </g>
                              );
                            })}

                            {/* Executive Callout & Takeaways */}
                            <rect
                              x="16"
                              y={takeawayTop}
                              width="888"
                              height={38 + takeaways.length * 24 + 18}
                              rx="14"
                              fill="#142235"
                              stroke="#D4AF37"
                              strokeOpacity="0.45"
                            />
                            <text x="32" y={takeawayTop + 22} fill="#FCD34D" fontSize="11.5" fontWeight="800">
                              Kesimpulan Strategis: {activeCustomVisual.executiveCallout.slice(0, 95)}
                            </text>
                            {takeaways.map((tk, idx) => (
                              <g key={idx}>
                                <circle cx="38" cy={takeawayTop + 44 + idx * 24} r="3.5" fill="#22C55E" />
                                <text x="50" y={takeawayTop + 48 + idx * 24} fill="#E2E8F0" fontSize="11">
                                  {tk.slice(0, 112)}
                                </text>
                              </g>
                            ))}
                          </svg>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </ReShoesCard>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
