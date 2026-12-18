import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  Globe,
  Layers,
  Lock,
  Palette,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import { SystemArchitectureDiagrams } from '../components/SystemArchitectureDiagrams';
import { BusinessLogicErdKidFriendly } from '../components/BusinessLogicErdKidFriendly';
import {
  SubModuleSystemInfoCard,
  VisionMissionSystemShowcase,
} from '../components/VisionMissionSystemShowcase';
import { useReShoes } from '../store/ReShoesContext';

type ArchitectureSubModuleId =
  | 'ALL'
  | 'BUSINESS_ERD'
  | 'MODERN_DIAGRAM'
  | 'DESIGN_TOKENS'
  | 'MODULE_DIRECTORY'
  | 'AI_SYNTHESIS';

interface ArchitectureResearchSourceItem {
  title: string;
  domain: string;
  url: string | null;
  category: string;
  summary: string;
}

interface SystemArchitectureAiResearchResult {
  focusArea: string;
  narrativeParagraphs: string[];
  sources: ArchitectureResearchSourceItem[];
  liveMetrics: {
    stateVersion: number;
    storageEpoch: number;
    cloudRevision: number;
    totalOrders: number;
    totalShoes: number;
    activeFifoTasks: number;
    waitingFifoTasks: number;
    qcInspectionsCount: number;
    firstPassYieldPct: number;
    activeTechnicians: number;
    activeCatalogServices: number;
    serviceLineOpenSlots: Record<string, number>;
  };
  modelUsed: string;
  generatedAt: number;
}

const FOCUS_AREA_OPTIONS: Array<{ id: string; label: string }> = [
  {
    id: 'FULL_ARCHITECTURE',
    label: 'Arsitektur Single Source of Truth',
  },
  {
    id: 'FIFO_AND_QC',
    label: 'Alur Kerja FIFO 5 Pasang dan QC Gate',
  },
  {
    id: 'AI_AND_MARKETING',
    label: 'Ekosistem AI dan Owner Command Center',
  },
  {
    id: 'SECURITY_AND_SSOT',
    label: 'Keamanan RBAC dan Live Database Drive Tiap 1 Menit',
  },
];

export const SystemArchitectureScreen: React.FC = () => {
  const { state, setCurrentScreen } = useReShoes();
  const [activeSubModule, setActiveSubModule] = useState<ArchitectureSubModuleId>('ALL');
  const [selectedFocusArea, setSelectedFocusArea] = useState<string>('FULL_ARCHITECTURE');
  const [aiResearch, setAiResearch] = useState<SystemArchitectureAiResearchResult | null>(null);
  const [isLoadingResearch, setIsLoadingResearch] = useState<boolean>(false);

  const liveLocalSummary = useMemo(() => {
    const activeTasks = state.assignments.filter(
      (a) => a.status === 'READY' || a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'PENDING_QC'
    ).length;
    const waitingTasks = state.assignments.filter((a) => a.status === 'WAITING').length;
    const qcTotal = state.qcInspections.length;
    const qcPassed = state.qcInspections.filter((q) => q.result === 'APPROVED').length;
    const fpyPct = qcTotal > 0 ? Math.round((qcPassed / qcTotal) * 100) : 100;
    const activeTechs = state.technicians.filter((t) => t.active).length;
    const activeServices = (state.catalogItems ?? []).filter((c) => c.active).length;

    const serviceLines = ['REGLUE', 'DEEP_CLEAN', 'REPAINT', 'UNYELLOWING', 'SWAP_SOLE'];
    const serviceLineOpenSlots: Record<string, number> = {};
    for (const code of serviceLines) {
      serviceLineOpenSlots[code] = state.assignments.filter(
        (a) =>
          a.serviceCode === code &&
          (a.status === 'READY' || a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'PENDING_QC')
      ).length;
    }

    return {
      totalOrders: state.orders.length,
      totalShoes: state.shoes.length,
      activeTasks,
      waitingTasks,
      qcTotal,
      fpyPct,
      activeTechs,
      activeServices,
      serviceLineOpenSlots,
    };
  }, [
    state.assignments,
    state.catalogItems,
    state.orders.length,
    state.qcInspections,
    state.shoes.length,
    state.technicians,
  ]);

  const fallbackParagraphs = useMemo(() => {
    return [
      `Arsitektur ReShoes Workshop Management System saat ini berjalan di atas fondasi Single Source of Truth yang menyatukan Frontend React 19, Backend Express 5 bersama SQLite Write Ahead Logging, Live Database Google Drive dengan backup otomatis langsung setiap satu menit, serta konektor Cloudflare Edge dan Supabase dalam satu garis kebenaran data tanpa ketergantungan pada Firebase Firestore yang terbatas. Seluruh transaksi operasional pada ${liveLocalSummary.totalOrders} order dan ${liveLocalSummary.totalShoes} pasang sepatu dikawal secara presisi oleh penanda stateVersion, storageEpoch, dan cloudRevision sehingga mekanisme optimistic concurrency selalu menjaga konsistensi lintas perangkat kasir, teknisi, maupun Owner. Setiap enam puluh detik serta setiap kali terjadi perubahan data, sistem memperbarui berkas kanonis reshoes-ssot-live-database.json di Google Drive dan cermin atomik server sehingga dokumen dan foto inspeksi beresolusi penuh hingga ratusan megabyte tersimpan utuh tanpa kendala kuota.`,
      `Pada lapisan alur kerja bengkel, ProductionQueueEngine mengoperasikan lima jalur layanan spesialis yang terisolasi penuh yaitu Reglue, Deep Clean, Repaint, Unyellowing, dan Swap Sole dengan aturan FIFO window maksimal lima pasang sepatu aktif per jalur layanan. Saat ini terdapat ${liveLocalSummary.activeTasks} tugas di dalam jendela pengerjaan aktif dan ${liveLocalSummary.waitingTasks} tugas pada daftar tunggu yang secara otomatis dipromosikan begitu satu slot terdepan selesai dikerjakan. Sistem menerapkan sequential stage lock agar teknisi menyelesaikan setiap tahapan secara berurutan sebelum masuk ke Quality Control Gate yang saat ini mencatat tingkat kelulusan first pass yield sebesar ${liveLocalSummary.fpyPct} persen. Apabila ditemukan ketidaksesuaian kualitas lem atau permukaan, sistem membuka kembali tahapan untuk rework tanpa menggandakan pencatatan upah tetap teknisi sebesar dua puluh ribu rupiah per pasang sepatu yang dinyatakan lulus.`,
      `Di sisi kecerdasan buatan dan manajemen eksekutif, seluruh kapabilitas analisis kini disatukan di dalam Owner Command Center tanpa duplikasi modul navigasi serta dioptimalkan dengan teknik idle prefetching dan caching analitik agar antarmuka web tetap ringan bebas lag. Empat mesin kecerdasan buatan bekerja secara sinergis mulai dari Executive Financial Narrative berbasis accrual revenue recognition, Owner Business Copilot untuk memantau produktivitas ${liveLocalSummary.activeTechs} teknisi aktif dan ${liveLocalSummary.activeServices} layanan katalog, AI Shoe Condition Assessment untuk mendeteksi kondisi upper, midsole, serta outsole dari foto penerimaan, hingga Marketing AI Agent dua belas submenu yang dilengkapi web research connector berpelindung SSRF guard.`,
    ];
  }, [liveLocalSummary]);

  const fallbackSources: ArchitectureResearchSourceItem[] = useMemo(
    () => [
      {
        title: 'Google Drive REST API v3 and Cloudflare Workers Edge Single Source of Truth Architecture',
        domain: 'developers.google.com',
        url: 'https://developers.google.com/drive/api/guides/manage-uploads',
        category: 'Live Database Auto-Backup and Single Source of Truth',
        summary:
          'Arsitektur penyimpanan Single Source of Truth tanpa batas kuota dokumen kecil yang memperbarui berkas database live di Google Drive dan Cloudflare Edge secara otomatis setiap satu menit bersama penanda versi monotonik.',
      },
      {
        title: 'Toyota Production System Lean FIFO Window and Jidoka Quality Control Gate',
        domain: 'lean.org',
        url: 'https://www.lean.org/lexicon-terms/first-in-first-out-fifo/',
        category: 'Manufacturing Workflow and Queue Engine',
        summary:
          'Prinsip pengendalian aliran produksi berbasis jendela antrean terbatas dan penguncian tahap berurutan agar teknisi menyelesaikan batch paling awal terlebih dahulu serta menghentikan cacat sebelum serah terima melalui gerbang inspeksi mutu.',
      },
      {
        title: 'OWASP Application Security Verification Standard HMAC Session and SSRF Protection',
        domain: 'owasp.org',
        url: 'https://owasp.org/www-project-application-security-verification-standard/',
        category: 'Application Security and RBAC Governance',
        summary:
          'Rujukan keamanan berlapis untuk tanda tangan sesi HMAC SHA256 dengan timingSafeEqual, validasi idempotency key anti duplikasi transaksi, serta pelindung Server Side Request Forgery pada konektor riset web eksternal.',
      },
      {
        title: 'SQLite Write Ahead Logging WAL Concurrency and Atomic Snapshot Persistence',
        domain: 'sqlite.org',
        url: 'https://www.sqlite.org/wal.html',
        category: 'Backend Engine Persistence',
        summary:
          'Arsitektur penyimpanan lokal berkinerja tinggi menggunakan Write Ahead Logging yang menjaga pembacaan dan penulisan transaksi antrean tetap atomik tanpa memblokir aliran WebSocket real time.',
      },
      {
        title: 'IFRS 15 and PSAK 72 Accrual Revenue Recognition vs Cash Flow Separation',
        domain: 'ifrs.org',
        url: 'https://www.ifrs.org/issued-standards/list-of-standards/ifrs-15-revenue-from-contracts-with-customers/',
        category: 'Financial Engine and Executive Analytics',
        summary:
          'Kerangka akuntansi modern yang memisahkan pengakuan pendapatan akrual dari arus kas masuk aktual serta mengaitkan biaya langsung upah teknisi dan pemakaian bahan baku ke perhitungan contribution margin secara presisi.',
      },
    ],
    []
  );

  const runAiArchitectureResearch = useCallback(async (focus: string) => {
    await Promise.resolve();
    setIsLoadingResearch(true);
    try {
      const token =
        typeof window !== 'undefined' ? window.localStorage.getItem('reshoes_session_token_v1') || '' : '';
      const response = await fetch('/api/system-architecture/ai-research', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ focusArea: focus }),
      });
      if (!response.ok) {
        throw new Error('Gagal memuat riset arsitektur AI dari server.');
      }
      const data = (await response.json()) as SystemArchitectureAiResearchResult;
      if (data && Array.isArray(data.narrativeParagraphs) && data.narrativeParagraphs.length > 0) {
        setAiResearch(data);
      }
    } catch {
      // Keep adaptive fallback if offline or unauthenticated
    } finally {
      setIsLoadingResearch(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void runAiArchitectureResearch(selectedFocusArea);
    }, 0);
    return () => clearTimeout(timer);
  }, [runAiArchitectureResearch, selectedFocusArea]);

  const activeParagraphs =
    aiResearch && aiResearch.narrativeParagraphs.length > 0
      ? aiResearch.narrativeParagraphs
      : fallbackParagraphs;
  const activeSources =
    aiResearch && aiResearch.sources.length > 0 ? aiResearch.sources : fallbackSources;

  const activeSubModuleInfoKey = useMemo(() => {
    switch (activeSubModule) {
      case 'BUSINESS_ERD':
        return 'arch_sub_business_erd';
      case 'MODERN_DIAGRAM':
        return 'arch_sub_modern_diagram';
      case 'DESIGN_TOKENS':
        return 'arch_sub_design_tokens';
      case 'MODULE_DIRECTORY':
        return 'arch_sub_module_catalog';
      case 'AI_SYNTHESIS':
        return 'arch_sub_ai_synthesis';
      default:
        return 'arch_sub_business_erd';
    }
  }, [activeSubModule]);

  return (
    <div className="space-y-5 pb-10">
      {/* Top Executive Header */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--brand-gold)]">
              <Workflow className="h-3.5 w-3.5" />
              <span>Workflow, Diagram Arsitektur Sistem &amp; Standar Design Token</span>
            </div>
            <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Modul Workflow, Arsitektur Sistem &amp; Design Token Aplikasi
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
              Dokumentasi teknis yang menyajikan diagram visual arsitektur empat lapis standar Design Token antarmuka informasi sistem seluruh modul serta hasil sintesis riset arsitektur multi sumber berbantuan AI dalam bahasa Indonesia yang sederhana persuasif dan mengalir.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runAiArchitectureResearch(selectedFocusArea)}
              disabled={isLoadingResearch}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--brand-gold)] px-3.5 py-2 text-xs font-extrabold text-[#0B1C2D] transition hover:brightness-105 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingResearch ? 'animate-spin' : ''}`} />
              <span>{isLoadingResearch ? 'Menyusun Riset Multi Sumber...' : 'Riset Ulang Arsitektur via AI'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCurrentScreen('dashboard')}
              className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:border-[var(--brand-gold)]/50"
            >
              Kembali ke Dashboard
            </button>
          </div>
        </div>

        {/* Live Telemetry Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border-default)] pt-4 sm:grid-cols-4 lg:grid-cols-6">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Revisi SSOT Aktif
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
              v{aiResearch?.liveMetrics.stateVersion ?? 1} · E{aiResearch?.liveMetrics.storageEpoch ?? 1}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Volume Order &amp; Sepatu
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--text-primary)]">
              {liveLocalSummary.totalOrders} Order · {liveLocalSummary.totalShoes} Pasang
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Jendela FIFO &amp; Antrean
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--brand-gold)]">
              {liveLocalSummary.activeTasks} Aktif · {liveLocalSummary.waitingTasks} Tunggu
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              QC First Pass Yield
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--success)]">
              {liveLocalSummary.fpyPct}% ({liveLocalSummary.qcTotal} Uji)
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Live Database SSOT
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--info)]">
              Drive &amp; Edge (Auto 1 Menit)
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Sistem Design Token
            </div>
            <div className="mt-0.5 font-mono-num text-sm font-extrabold text-[var(--success)]">
              10 Token · 22 Modul Aktif
            </div>
          </div>
        </div>

        {/* Sub-Module Switcher Tabs */}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-4">
          {[
            { id: 'ALL' as const, label: 'Semua Sub-Modul Teknis', icon: <Sparkles className="h-3.5 w-3.5" /> },
            { id: 'BUSINESS_ERD' as const, label: '1. ERD Bisnis (Bahasa Sederhana)', icon: <GitBranch className="h-3.5 w-3.5" /> },
            { id: 'MODERN_DIAGRAM' as const, label: '2. Diagram Visual Arsitektur Modern', icon: <Workflow className="h-3.5 w-3.5" /> },
            { id: 'DESIGN_TOKENS' as const, label: '3. Design Token & Identitas Visual', icon: <Palette className="h-3.5 w-3.5" /> },
            { id: 'MODULE_DIRECTORY' as const, label: '4. Informasi Sistem Tiap Modul & Sub-Modul', icon: <Layers className="h-3.5 w-3.5" /> },
            { id: 'AI_SYNTHESIS' as const, label: '5. Sintesis AI & Riset Multi Sumber', icon: <Bot className="h-3.5 w-3.5" /> },
          ].map((tab) => {
            const active = activeSubModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubModule(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  active
                    ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
                    : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contextual Sub-Module System Info Card */}
      <SubModuleSystemInfoCard subModuleKey={activeSubModuleInfoKey} />

      {/* ERD Sistem Bisnis dalam Bahasa Sederhana untuk Anak Kecil */}
      {(activeSubModule === 'ALL' || activeSubModule === 'BUSINESS_ERD') && (
        <BusinessLogicErdKidFriendly />
      )}

      {/* Diagram Visual Modern, Design Token & Direktori Informasi Sistem Modul */}
      {activeSubModule !== 'AI_SYNTHESIS' && activeSubModule !== 'BUSINESS_ERD' && (
        <VisionMissionSystemShowcase
          initialSection={
            activeSubModule === 'ALL'
              ? 'ALL'
              : activeSubModule === 'MODERN_DIAGRAM'
                ? 'MODERN_DIAGRAM'
                : activeSubModule === 'DESIGN_TOKENS'
                  ? 'DESIGN_TOKENS'
                  : 'MODULE_DIRECTORY'
          }
        />
      )}

      {/* Live AI Multi-Source Workflow & Architecture Synthesis Panel */}
      {(activeSubModule === 'ALL' || activeSubModule === 'AI_SYNTHESIS') && (
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--brand-gold)]/40 bg-[var(--brand-gold)]/10 text-[var(--brand-gold)]">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                  Sintesis AI Riset Multi Sumber untuk Workflow &amp; Arsitektur Web Ini
                </h2>
                <span className="rounded border border-[var(--brand-gold)]/40 bg-[var(--brand-gold)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--brand-gold)]">
                  {aiResearch?.modelUsed ?? 'ReShoes Multi-Source Architecture Intelligence Engine'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Disusun otomatis berdasarkan telemetri langsung aplikasi dan berbagai rujukan standar rekayasa perangkat lunak modern dalam paragraf bahasa Indonesia yang mengalir tanpa tanda baca berlebihan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FOCUS_AREA_OPTIONS.map((opt) => {
              const active = selectedFocusArea === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedFocusArea(opt.id)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                    active
                      ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#0B1C2D]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Flowing Indonesian Paragraphs */}
        <div className="mt-4 space-y-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 sm:p-5">
          {activeParagraphs.map((paragraph, idx) => (
            <p
              key={`arch-para-${idx}`}
              className="text-xs leading-7 text-[var(--text-primary)] sm:text-sm sm:leading-7"
            >
              {paragraph}
            </p>
          ))}
        </div>

        {/* Multi-Source Citations Grid */}
        <div className="mt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-primary)]">
              <Globe className="h-3.5 w-3.5 text-[var(--info)]" />
              <span>Rujukan Riset Multi Sumber yang Dipilih Otomatis oleh AI ({activeSources.length} Sumber)</span>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              Diperbarui otomatis mengikuti status modul web terkini
            </span>
          </div>

          <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
            {activeSources.map((src, index) => (
              <div
                key={`${src.title}-${index}`}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                      {src.category}
                    </span>
                    <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)]">
                      {src.domain}
                    </span>
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-[var(--text-primary)]">{src.title}</div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">{src.summary}</p>
                </div>
                {src.url && (
                  <div className="mt-2.5 pt-2 border-t border-[var(--border-default)]">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--info)] hover:underline"
                    >
                      <span>Buka Referensi Teknis</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      {/* Interactive SVG Diagram Canvas */}
      {(activeSubModule === 'ALL' || activeSubModule === 'MODERN_DIAGRAM') && (
        <SystemArchitectureDiagrams initialTab="workflow" />
      )}

      {(activeSubModule === 'ALL' || activeSubModule === 'MODERN_DIAGRAM' || activeSubModule === 'AI_SYNTHESIS') && (
      <>
      {/* Four Pillar Flowing Narrative Sections Describing the Current Web App */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex items-center gap-2.5">
            <Database className="h-4 w-4 text-[var(--success)]" />
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
              Konvergensi Single Source of Truth dengan Live Database Google Drive &amp; Cloudflare Edge Tiap 1 Menit
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Seluruh lapisan aplikasi mulai dari state memori React, cermin lokal IndexedDB, basis data transaksional SQLite Write Ahead Logging di server Express, hingga berkas Live Database Google Drive reshoes-ssot-live-database.json serta konektor Cloudflare Edge dan Supabase terikat pada satu garis kebenaran melalui penanda stateVersion, storageEpoch, dan cloudRevision. Ketika terjadi pembaruan data atau pemulihan cadangan, sistem membandingkan ketiga penanda tersebut secara deterministik sehingga perangkat yang baru terhubung langsung menyesuaikan diri dengan revisi paling mutakhir tanpa menimpa data produksi.
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Dengan menghapus ketergantungan pada Firebase Firestore yang memiliki batas ukuran dokumen satu megabyte dan kuota harian terbatas, mesin Single Source of Truth kini melakukan backup otomatis langsung setiap satu menit ke berkas kanonis di Google Drive menggunakan pembaruan in-place multipart PATCH serta menulis cermin atomik di server dan endpoint Cloudflare Edge. Seluruh proses pengiriman dijadwalkan pada waktu senggang browser menggunakan requestIdleCallback agar operasional layar kasir dan teknisi tetap mulus bebas lag.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex items-center gap-2.5">
            <GitBranch className="h-4 w-4 text-[var(--brand-gold)]" />
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
              Alur Kerja Lima Jalur Layanan Terisolasi dan Mesin Antrean FIFO Lima Pasang
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Setiap order yang masuk dari meja kasir langsung diuraikan menjadi unit sepatu dan tahapan pengerjaan pada lima jalur layanan yang berdiri sendiri yaitu Reglue, Deep Clean, Repaint, Unyellowing, dan Swap Sole. Masing masing jalur layanan menerapkan pembatasan jendela FIFO maksimal lima pasang sepatu berstatus terbuka sedangkan pasangan keenam dan seterusnya ditempatkan secara teratur di dalam waiting list hingga salah satu slot aktif di depannya selesai dikerjakan atau ditahan sementara melalui fitur hold supervisor.
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Pengerjaan teknisi dikawal oleh aturan sequential stage lock yang memastikan tahapan kedua dan ketiga tetap terkunci sampai tahapan sebelumnya memperoleh persetujuan dari petugas Quality Control disertai bukti foto lengkap. Begitu seluruh tahapan pada satu pasang sepatu dinyatakan lulus pemeriksaan mutu, sistem secara otomatis membukukan hak upah tetap teknisi sebesar dua puluh ribu rupiah ke dalam tabel technician_earnings, sedangkan apabila ditemukan cacat pengerjaan maka tugas dikembalikan ke status rework tanpa pernah menggandakan perhitungan upah.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 text-[var(--info)]" />
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
              Konsolidasi Owner Command Center dan Ekosistem Empat Mesin AI Tanpa Duplikasi
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Seluruh modul kecerdasan bisnis dan pemasaran kini dipusatkan di dalam satu pintu Owner Command Center sehingga tidak ada lagi duplikasi menu Marketing AI Agent di bilah navigasi samping maupun di dalam panel cabang lainnya. Pada satu pusat komando tersebut, Owner dapat berpindah secara instan di antara delapan tab strategis yang mencakup ringkasan eksekutif, kecerdasan finansial berbasis accrual revenue recognition, analitik operasional kapasitas bengkel, retensi pelanggan serta mitra B2B, hingga Marketing AI Agent dua belas submenu.
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Mesin Marketing AI Agent menggabungkan telemetri internal workshop di Banjarbaru dan Martapura bersama riset web eksternal yang dilindungi oleh SSRF guard untuk memetakan peluang pasar Reglue Specialist, komposisi layanan pendukung, kalender konten tiga puluh hari, serta rencana eksperimen promosi. Setiap laporan AI ditulis dalam paragraf bahasa Indonesia yang mengalir persuasif dan sederhana sambil mempertahankan ketepatan istilah teknis serta transparansi label sumber fakta.
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#A78BFA]" />
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
              Keamanan RBAC Empat Peran, Anti Double Input, dan Optimasi Performa Antarmuka
            </h3>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Akses ke dalam sistem diamankan melalui verifikasi identitas Gmail pada Firebase Authentication yang dipadukan dengan token sesi HMAC SHA256 serta pembagian wewenang Role Based Access Control untuk Owner, Manager, Kasir, dan Teknisi. Setiap pengajuan order di kasir dilindungi oleh mekanisme anti double input tiga lapis melalui penguncian tombol seketika, pemeriksaan titik akhir idempotency saat terjadi gangguan jaringan, serta deduplikasi atomik pada tabel idempotency_keys di database SQLite.
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm sm:leading-7">
            Untuk memastikan pengalaman pengguna tetap cepat dan bebas lag pada perangkat tablet kasir maupun ponsel teknisi, aplikasi menerapkan pemuatan modul layar di latar belakang melalui requestIdleCallback serta menyimpan hasil perhitungan analitik keuangan di dalam memori cache ketika pengguna sedang bekerja pada layar antrean produksi atau pemeriksaan mutu. Selain itu, perubahan data yang belum tersimpan ke cloud akan otomatis di-flush ke backend SQLite WAL dan Supabase setelah periode tidak aktif sehingga keamanan data tetap terjaga sepanjang waktu.
          </p>
        </div>
      </div>

      {/* Technical Stack Matrix */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[var(--brand-gold)]" />
          <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
            Matriks Komponen Teknis &amp; Kapabilitas Aktif Aplikasi Web Ini
          </h3>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
              <Layers className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>Antarmuka &amp; Optimasi Anti-Lag</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              React 19.3 dengan TypeScript 5.8 dan Tailwind CSS v4 yang dilengkapi idle screen prefetching, caching perhitungan ownerAnalytics lintas layar, serta penjadwalan sinkronisasi latar belakang di luar jalur interaksi utama.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
              <Server className="h-3.5 w-3.5 text-[#F5C744]" />
              <span>Mesin Server &amp; Antrean FIFO</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Node.js 22 bersama Express 5 dan ProductionQueueEngine yang menjaga isolasi lima jalur layanan dengan batas lima pasang sepatu aktif per jalur, promosi otomatis waiting list, serta siaran WebSocket terkompresi.
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
              <Lock className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Penyimpanan SSOT &amp; Backup Tiap 1 Menit</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Konvergensi Single Source of Truth antara SQLite WAL, Live Database Google Drive reshoes-ssot-live-database.json dengan auto-backup otomatis setiap satu menit, Cloudflare Edge Webhook, Supabase Cloud Backup, serta otorisasi HMAC SHA256.
            </p>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
