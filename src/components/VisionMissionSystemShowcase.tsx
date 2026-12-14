import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Info,
  Layers,
  Palette,
  Search,
  Workflow,
} from 'lucide-react';
import {
  DesignTokenItem,
  MODULE_SYSTEM_INFO_CATALOG,
  ModuleSystemInfoEntry,
  RESHOES_DESIGN_TOKENS,
  SUB_MODULE_SYSTEM_INFO_CATALOG,
  SystemDomainCategory,
  getModuleSystemInfo,
} from '../data/visionMissionAndModuleSystemInfo';
import { useReShoes } from '../store/ReShoesContext';
import { AppScreenId } from '../types/models';

interface ModernSystemDiagramNode {
  id: string;
  layerOrder: number;
  layerTitle: string;
  code: string;
  titleLine1: string;
  titleLine2?: string;
  subtitleLine1: string;
  subtitleLine2: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accentHex: string;
  badgeText: string;
  narrative: string;
  technicalSummary: string;
  targetScreen?: AppScreenId;
}

const MODERN_SYSTEM_ARCH_NODES: ModernSystemDiagramNode[] = [
  // Tahap 1: Alur Operasional Harian (Langkah 1 -> 4)
  {
    id: 'biz_step_1_pos',
    layerOrder: 1,
    layerTitle: 'Tahap 1 · Operasional Harian',
    code: 'LANGKAH 1',
    titleLine1: 'Penerimaan Order & Kasir',
    titleLine2: 'Foto Awal & Pembayaran',
    subtitleLine1: 'Catat pelanggan/mitra B2B,',
    subtitleLine2: 'DP/lunas & cetak nota WA',
    x: 34,
    y: 48,
    width: 252,
    height: 112,
    accentHex: '#38BDF8',
    badgeText: 'Kasir / Admin',
    narrative:
      'Semua pekerjaan dimulai saat pelanggan atau mitra B2B menyerahkan sepatu di kasir POS. Petugas mencatat data pelanggan, memilih layanan, mengambil foto kondisi awal (bisa dibantu AI cek kerusakan), mencatat pembayaran DP atau lunas, lalu mengirim struk cetak atau nota WhatsApp. Begitu disimpan, order otomatis terpecah menjadi tugas produksi.',
    technicalSummary: 'Order & POS · Database Customer · Mitra B2B · Printer & WA',
    targetScreen: 'orders',
  },
  {
    id: 'biz_step_2_fifo',
    layerOrder: 1,
    layerTitle: 'Tahap 1 · Operasional Harian',
    code: 'LANGKAH 2',
    titleLine1: 'Antrean FIFO 5 Jalur',
    titleLine2: 'Slot Aktif & Waiting List',
    subtitleLine1: 'Maks. 5 pasang aktif/jalur,',
    subtitleLine2: 'urutan 6+ masuk antre tunggu',
    x: 314,
    y: 48,
    width: 252,
    height: 112,
    accentHex: '#F5C744',
    badgeText: 'Sistem Antrean',
    narrative:
      'Sepatu yang masuk langsung dipisahkan ke 5 jalur layanan spesialis (Reglue, Deep Clean, Repaint, Unyellowing, dan Swap Sole). Agar bengkel fokus dan tidak menumpuk di tengah jalan, tiap jalur hanya membuka maksimal 5 pasang terdepan (FIFO window). Sepatu ke-6 dan seterusnya menunggu rapi di Waiting List dan otomatis naik saat ada slot yang selesai.',
    technicalSummary: 'Antrean FIFO · Waiting List Tahap · Master Layanan',
    targetScreen: 'production_queue',
  },
  {
    id: 'biz_step_3_work',
    layerOrder: 1,
    layerTitle: 'Tahap 1 · Operasional Harian',
    code: 'LANGKAH 3',
    titleLine1: 'Pengerjaan oleh Teknisi',
    titleLine2: 'Tahap Berurutan & Foto',
    subtitleLine1: 'Klaim tugas, unggah foto',
    subtitleLine2: 'before/after & ajukan QC',
    x: 594,
    y: 48,
    width: 252,
    height: 112,
    accentHex: '#A78BFA',
    badgeText: 'Teknisi',
    narrative:
      'Teknisi mengambil tugas dari Antrean FIFO sesuai keahlian lalu mengerjakannya secara berurutan (tahap berikutnya baru terbuka setelah tahap sebelumnya lulus). Setelah selesai, teknisi wajib mengunggah foto hasil kerja dan menulis catatan sebelum menekan tombol Ajukan QC.',
    technicalSummary: 'Daftar Tugas Kerja · Foto Before/After · Batas Beban Teknisi',
    targetScreen: 'tasks',
  },
  {
    id: 'biz_step_4_qc',
    layerOrder: 1,
    layerTitle: 'Tahap 1 · Operasional Harian',
    code: 'LANGKAH 4',
    titleLine1: 'Gerbang Quality Control',
    titleLine2: 'Lulus / Rework & Upah',
    subtitleLine1: 'Lulus: buka tahap & catat upah,',
    subtitleLine2: 'gagal: kembali ke Rework',
    x: 874,
    y: 48,
    width: 252,
    height: 112,
    accentHex: '#22C55E',
    badgeText: 'QC Inspector',
    narrative:
      'Petugas QC memeriksa kesesuaian hasil kerja dengan foto awal. Jika lulus, sistem otomatis membuka tahap lanjutan (atau menandai sepatu siap diambil) sekaligus mencatat hak upah teknisi Rp20.000 per pasang tanpa risiko ganda. Jika masih kurang rapi, tugas dikembalikan ke teknisi sebagai Rework.',
    technicalSummary: 'QC Inspection · Catatan Rework · Pencatatan Upah Otomatis',
    targetScreen: 'qc',
  },

  // Tahap 2: Serah Terima, Keuangan & Pertumbuhan Bisnis (Langkah 5 -> 8)
  {
    id: 'biz_step_5_handover',
    layerOrder: 2,
    layerTitle: 'Tahap 2 · Serah Terima, Keuangan & Pertumbuhan',
    code: 'LANGKAH 5',
    titleLine1: 'Serah Terima & Pelanggan',
    titleLine2: 'Pelunasan & Poin Member',
    subtitleLine1: 'Pelunasan sisa tagihan POS,',
    subtitleLine2: 'poin loyalitas & repeat order',
    x: 34,
    y: 244,
    width: 252,
    height: 112,
    accentHex: '#38BDF8',
    badgeText: 'Kasir & CRM',
    narrative:
      'Saat seluruh tahap selesai dan lulus QC, kasir menghubungi pelanggan lewat WhatsApp untuk pengambilan. Pada saat serah terima, sisa piutang dilunasi di kasir, poin loyalitas member bertambah otomatis, dan seluruh riwayat perawatan tersimpan untuk mendorong pelanggan kembali (repeat order).',
    technicalSummary: 'Order Siap Diambil · Database Customer · Poin Loyalitas & WA',
    targetScreen: 'customers',
  },
  {
    id: 'biz_step_6_finance',
    layerOrder: 2,
    layerTitle: 'Tahap 2 · Serah Terima, Keuangan & Pertumbuhan',
    code: 'LANGKAH 6',
    titleLine1: 'Payroll, Stok & Biaya OPEX',
    titleLine2: 'Kas Masuk & Keluar',
    subtitleLine1: 'Cairkan upah, pantau stok lem',
    subtitleLine2: '& catat pengeluaran harian',
    x: 314,
    y: 244,
    width: 252,
    height: 112,
    accentHex: '#F5C744',
    badgeText: 'Admin & Owner',
    narrative:
      'Seluruh biaya operasional bengkel dikelola di sini: Admin dan Owner mencairkan rekap upah teknisi yang sudah lulus QC (lengkap dengan slip & bukti transfer), memantau pemakaian serta stok minimum lem/cat/cairan, dan mencatat biaya rutin workshop (listrik, sewa, perlengkapan) di menu OPEX.',
    technicalSummary: 'Keuangan & Upah · Ringkasan Payroll · Persediaan Bahan · OPEX',
    targetScreen: 'finance',
  },
  {
    id: 'biz_step_7_owner_bi',
    layerOrder: 2,
    layerTitle: 'Tahap 2 · Serah Terima, Keuangan & Pertumbuhan',
    code: 'LANGKAH 7',
    titleLine1: 'Laba Rugi & Analitik Owner',
    titleLine2: 'Owner Command Center',
    subtitleLine1: 'Omzet akrual, margin, BEP,',
    subtitleLine2: 'arus kas & rapor teknisi',
    x: 594,
    y: 244,
    width: 252,
    height: 112,
    accentHex: '#22C55E',
    badgeText: 'Khusus Owner',
    narrative:
      'Owner memantau kesehatan bisnis secara utuh dari satu pusat komando: pendapatan hanya diakui ketika sepatu benar-benar lulus QC (tidak tertukar dengan uang DP), lalu dihitung otomatis menjadi Margin Kontribusi, Laba Bersih, Titik Impas (BEP), arus kas antar rekening, hingga skor performa tiap teknisi.',
    technicalSummary: 'Laba Rugi Akrual · Financial & Operational BI · Ekspor CSV & PDF',
    targetScreen: 'owner_financial_center',
  },
  {
    id: 'biz_step_8_growth',
    layerOrder: 2,
    layerTitle: 'Tahap 2 · Serah Terima, Keuangan & Pertumbuhan',
    code: 'LANGKAH 8',
    titleLine1: 'Strategi AI & Pertumbuhan',
    titleLine2: 'Marketing 7P & Riset Pasar',
    subtitleLine1: 'Riset ekonomi, promo terarah',
    subtitleLine2: '& prediksi order minggu depan',
    x: 874,
    y: 244,
    width: 252,
    height: 112,
    accentHex: '#A78BFA',
    badgeText: 'Owner & AI',
    narrative:
      'Data penjualan, kapasitas bengkel, dan perilaku pelanggan diolah kembali menjadi strategi pertumbuhan. Melalui Marketing AI Agent dan Business Advisor, Owner dapat melihat kondisi ekonomi lokal, evaluasi framework 7P, rekomendasi promo tanpa merusak margin, serta menyalurkan promo yang sudah disetujui kembali ke Langkah 1.',
    technicalSummary: 'Marketing AI Agent (7P & Ekonomi) · AI Advisor · Prediksi Permintaan',
    targetScreen: 'owner_marketing',
  },

  // Tahap 3: Fondasi Pendukung Lintas Tahap
  {
    id: 'biz_support_control',
    layerOrder: 3,
    layerTitle: 'Fondasi Pendukung Lintas Tahap',
    code: 'KENDALI LAPANGAN',
    titleLine1: 'Production Control Center',
    subtitleLine1: 'Hold order bermasalah, pindah',
    subtitleLine2: 'teknisi & atur prioritas antrean',
    x: 34,
    y: 426,
    width: 344,
    height: 98,
    accentHex: '#F5C744',
    badgeText: 'Supervisor / Admin',
    narrative:
      'Jika ada sepatu yang menunggu konfirmasi pelanggan atau bahan khusus, supervisor dapat menahan order (Hold) agar slot FIFO langsung terbuka untuk pelanggan berikutnya, memindahkan tugas antar teknisi, atau mengatur prioritas mendesak dengan catatan audit lengkap.',
    technicalSummary: 'Hold & Lepas Hold · Reassign Teknisi · Override Prioritas',
    targetScreen: 'production_control_center',
  },
  {
    id: 'biz_support_sop',
    layerOrder: 3,
    layerTitle: 'Fondasi Pendukung Lintas Tahap',
    code: 'STANDAR KERJA',
    titleLine1: 'SOP Perusahaan (Semua Peran)',
    subtitleLine1: 'Panduan kerja berbasis Google Drive',
    subtitleLine2: 'bisa dibaca, ditambah & diedit tim',
    x: 408,
    y: 426,
    width: 344,
    height: 98,
    accentHex: '#38BDF8',
    badgeText: 'Semua Peran',
    narrative:
      'Setiap langkah kerja—mulai dari cara terima sepatu di kasir, standar pengeleman dan pembersihan, hingga pemeriksaan QC—mengacu pada perpustakaan SOP berbasis Google Drive agar kualitas layanan seragam di seluruh staf.',
    technicalSummary: 'SOP All Role · Link & Upload Google Drive · Pratinjau Langsung',
    targetScreen: 'sop_library',
  },
  {
    id: 'biz_support_governance',
    layerOrder: 3,
    layerTitle: 'Fondasi Pendukung Lintas Tahap',
    code: 'TATA KELOLA & ARSIP',
    titleLine1: 'Hak Akses 4 Peran, Audit & Arsip',
    subtitleLine1: 'Pisahkan wewenang staf, arsipkan',
    subtitleLine2: 'order selesai & cadangkan data aman',
    x: 782,
    y: 426,
    width: 344,
    height: 98,
    accentHex: '#22C55E',
    badgeText: 'Owner & Semua Staf',
    narrative:
      'Aplikasi membatasi menu sesuai peran (Owner, Admin/Kasir, QC Inspector, Teknisi) agar data keuangan rahasia tetap terlindungi, memeriksa konsistensi antrean dan upah lewat UWSAE Audit, mengarsipkan order selesai agar layar tetap ringan, serta mencadangkan seluruh data workshop secara otomatis.',
    technicalSummary: 'Akun & Hak Akses · Laporan Operasional · Arsip Bulanan · Audit',
    targetScreen: 'audit_profile',
  },
];

export const ModuleSystemInfoBanner: React.FC<{
  screenId: AppScreenId;
  onOpenSystemArchitecture?: () => void;
}> = ({ screenId }) => {
  const [expanded, setExpanded] = useState(false);
  const info = useMemo(() => getModuleSystemInfo(screenId), [screenId]);

  return (
    <section
      aria-label={`Informasi Fungsi Modul ${info.title}`}
      className="no-print mb-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2.5 sm:px-4"
    >
      <div className="flex items-start justify-between gap-3 sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--info)] sm:mt-0" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold text-[var(--text-muted)]">
              Fungsi Modul · <span className="text-[var(--text-primary)]">{info.title}</span>
            </div>
            <p className="text-xs leading-snug text-[var(--text-secondary)]">
              {info.featureSummaryHeading}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--info)]/50 hover:text-[var(--info)]"
        >
          <span>{expanded ? 'Tutup' : 'Detail Fungsi'}</span>
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2.5 space-y-2 border-t border-[var(--border-default)] pt-2.5 text-xs leading-relaxed">
          <div>
            <span className="font-bold text-[var(--text-primary)]">Kegunaan: </span>
            <span className="text-[var(--text-secondary)]">{info.featureFunctionNarrative}</span>
          </div>
          <div>
            <span className="font-bold text-[var(--text-primary)]">Cara Kerja: </span>
            <span className="text-[var(--text-secondary)]">{info.featureWorkflowNarrative}</span>
          </div>
          <div className="text-[11px] text-[var(--text-secondary)]">
            <span className="font-bold text-[var(--text-primary)]">Fitur Utama: </span>
            <span>{info.keyFeatures.join(' · ')}</span>
          </div>
        </div>
      )}
    </section>
  );
};

export const SubModuleSystemInfoCard: React.FC<{
  subModuleKey: string;
}> = ({ subModuleKey }) => {
  const info = SUB_MODULE_SYSTEM_INFO_CATALOG[subModuleKey];
  if (!info) return null;

  return (
    <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--info)]/40 bg-[var(--info-bg)] text-[var(--info)]">
            <Cpu className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--info)]">
              Fungsi Fitur Sub-Modul · {info.domainLabel}
            </div>
            <h3 className="text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">{info.title}</h3>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {info.keyFeatures.map((feat) => (
            <span
              key={feat}
              className="rounded border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]"
            >
              {feat}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-2.5 grid gap-3 lg:grid-cols-2">
        <p className="text-xs leading-relaxed text-[var(--text-primary)]">
          {info.featureFunctionNarrative}
        </p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {info.featureWorkflowNarrative}
        </p>
      </div>
    </div>
  );
};

export const VisionMissionSystemShowcase: React.FC<{
  initialSection?: 'ALL' | 'MODERN_DIAGRAM' | 'DESIGN_TOKENS' | 'MODULE_DIRECTORY';
}> = ({ initialSection = 'ALL' }) => {
  const { setCurrentScreen } = useReShoes();
  const [selectedNodeId, setSelectedNodeId] = useState<string>('biz_step_1_pos');
  const [selectedTokenCategory, setSelectedTokenCategory] = useState<string>('ALL');
  const [selectedDomainFilter, setSelectedDomainFilter] = useState<'ALL' | SystemDomainCategory>('ALL');
  const [moduleSearchQuery, setModuleSearchQuery] = useState<string>('');

  const selectedDiagramNode = useMemo(
    () => MODERN_SYSTEM_ARCH_NODES.find((n) => n.id === selectedNodeId) ?? MODERN_SYSTEM_ARCH_NODES[0],
    [selectedNodeId]
  );

  const filteredTokens = useMemo<DesignTokenItem[]>(() => {
    if (selectedTokenCategory === 'ALL') return RESHOES_DESIGN_TOKENS;
    return RESHOES_DESIGN_TOKENS.filter((t) => t.category === selectedTokenCategory);
  }, [selectedTokenCategory]);

  const allModulesAndSubModules = useMemo<ModuleSystemInfoEntry[]>(() => {
    const mainModules = Object.values(MODULE_SYSTEM_INFO_CATALOG).sort((a, b) => a.flowStepOrder - b.flowStepOrder);
    const subModules = Object.values(SUB_MODULE_SYSTEM_INFO_CATALOG).sort((a, b) => a.flowStepOrder - b.flowStepOrder);
    return [...mainModules, ...subModules];
  }, []);

  const filteredModules = useMemo<ModuleSystemInfoEntry[]>(() => {
    return allModulesAndSubModules.filter((item) => {
      if (selectedDomainFilter !== 'ALL' && item.domainCode !== selectedDomainFilter) {
        return false;
      }
      if (moduleSearchQuery.trim()) {
        const q = moduleSearchQuery.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchNarrative = item.featureFunctionNarrative.toLowerCase().includes(q);
        const matchWorkflow = item.featureWorkflowNarrative.toLowerCase().includes(q);
        return matchTitle || matchNarrative || matchWorkflow;
      }
      return true;
    });
  }, [allModulesAndSubModules, moduleSearchQuery, selectedDomainFilter]);

  const showModernDiagram = initialSection === 'ALL' || initialSection === 'MODERN_DIAGRAM';
  const showDesignTokens = initialSection === 'ALL' || initialSection === 'DESIGN_TOKENS';
  const showModuleDirectory = initialSection === 'ALL' || initialSection === 'MODULE_DIRECTORY';

  return (
    <div className="space-y-4">
      {/* 1. DIAGRAM ALUR SISTEM MANAJEMEN BISNIS END-TO-END */}
      {showModernDiagram && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--info)]">
                <Workflow className="h-4 w-4" />
                <span>Diagram Alur Sistem Manajemen Bisnis (Dari Awal Sampai Akhir)</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Peta cara kerja bisnis bengkel ReShoes mulai dari penerimaan order di kasir, antrean produksi 5 jalur FIFO, pemeriksaan QC &amp; upah, hingga pelunasan, laporan laba rugi Owner, dan strategi pertumbuhan AI. Klik langkah mana saja untuk melihat detailnya.
              </p>
            </div>
            <span className="font-mono-num rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-bold text-[var(--brand-gold)]">
              8 Langkah Bisnis + 3 Fondasi
            </span>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#041A2B] p-3">
            <svg
              viewBox="0 0 1160 556"
              className="mx-auto h-auto min-w-[900px] w-full select-none"
              role="img"
              aria-label="Diagram Alur Sistem Manajemen Bisnis ReShoes dari Awal Sampai Akhir"
            >
              <defs>
                <linearGradient id="sysLayerBgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#082841" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#0B3352" stopOpacity="0.92" />
                </linearGradient>
                <marker
                  id="sysArrowGold"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
                </marker>
                <marker
                  id="sysArrowCyan"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
                </marker>
                <marker
                  id="sysArrowGreen"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#22C55E" />
                </marker>
              </defs>

              {/* Background Stage Bands */}
              <rect
                x={20}
                y={14}
                width={1120}
                height={162}
                rx={12}
                fill="url(#sysLayerBgGrad)"
                stroke="rgba(56, 189, 248, 0.25)"
                strokeWidth={1}
              />
              <text x={36} y={34} fill="#38BDF8" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
                TAHAP 1 · ALUR OPERASIONAL HARIAN (PELANGGAN DATANG → PRODUKSI FIFO → LULUS QC)
              </text>

              <rect
                x={20}
                y={208}
                width={1120}
                height={164}
                rx={12}
                fill="url(#sysLayerBgGrad)"
                stroke="rgba(245, 199, 68, 0.25)"
                strokeWidth={1}
              />
              <text x={196} y={228} fill="#F5C744" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
                TAHAP 2 · SERAH TERIMA, KEUANGAN, ANALITIK OWNER &amp; PENGEMBANGAN BISNIS
              </text>

              <rect
                x={20}
                y={392}
                width={1120}
                height={148}
                rx={12}
                fill="url(#sysLayerBgGrad)"
                stroke="rgba(34, 197, 94, 0.25)"
                strokeWidth={1}
              />
              <text x={36} y={412} fill="#22C55E" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
                FONDASI PENDUKUNG LINTAS TAHAP · KENDALI SUPERVISOR, SOP TIM &amp; TATA KELOLA DATA
              </text>

              {/* Row 1 Sequential Arrows: Step 1 -> 2 -> 3 -> 4 */}
              {[288, 568, 848].map((ax) => (
                <line
                  key={`flow-r1-${ax}`}
                  x1={ax}
                  y1={104}
                  x2={ax + 22}
                  y2={104}
                  stroke="#38BDF8"
                  strokeWidth={2.2}
                  markerEnd="url(#sysArrowCyan)"
                />
              ))}

              {/* Clean Transition Connector: Step 4 (bottom x=1000, y=160) -> Step 5 (top x=160, y=242) */}
              <path
                d="M 1000 160 L 1000 192 L 160 192 L 160 238"
                fill="none"
                stroke="#F5C744"
                strokeWidth={2.2}
                markerEnd="url(#sysArrowGold)"
              />
              <rect x={410} y={181} width={340} height={20} rx={10} fill="#082841" stroke="#F5C744" strokeWidth={1} />
              <text x={580} y={194.5} textAnchor="middle" fill="#F5C744" fontSize="9.5" fontWeight="800">
                LULUS QC → SIAP SERAH TERIMA &amp; DIAKUI PENDAPATAN
              </text>

              {/* Row 2 Sequential Arrows: Step 5 -> 6 -> 7 -> 8 */}
              {[288, 568, 848].map((ax) => (
                <line
                  key={`flow-r2-${ax}`}
                  x1={ax}
                  y1={300}
                  x2={ax + 22}
                  y2={300}
                  stroke="#F5C744"
                  strokeWidth={2.2}
                  markerEnd="url(#sysArrowGold)"
                />
              ))}

              {/* Support Foundation Arrows purely inside empty gap [372..392] */}
              {[206, 580, 954].map((cx) => (
                <line
                  key={`flow-sup-${cx}`}
                  x1={cx}
                  y1={392}
                  x2={cx}
                  y2={376}
                  stroke="#22C55E"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  markerEnd="url(#sysArrowGreen)"
                />
              ))}

              {MODERN_SYSTEM_ARCH_NODES.map((node) => {
                const isSelected = node.id === selectedDiagramNode.id;
                const badgeW = Math.min(156, Math.max(74, node.code.length * 6.8 + 14));
                return (
                  <g key={node.id} onClick={() => setSelectedNodeId(node.id)} className="cursor-pointer">
                    <rect
                      x={node.x}
                      y={node.y}
                      width={node.width}
                      height={node.height}
                      rx={10}
                      fill={isSelected ? '#103D60' : '#062236'}
                      stroke={isSelected ? node.accentHex : 'rgba(217, 224, 229, 0.25)'}
                      strokeWidth={isSelected ? 2.5 : 1.2}
                    />
                    {/* Step / Category Pill */}
                    <rect
                      x={node.x + 12}
                      y={node.y + 11}
                      width={badgeW}
                      height={18}
                      rx={4}
                      fill="rgba(245, 199, 68, 0.14)"
                    />
                    <text x={node.x + 18} y={node.y + 23} fill={node.accentHex} fontSize="9.5" fontWeight="800">
                      {node.code}
                    </text>
                    <text
                      x={node.x + node.width - 12}
                      y={node.y + 23}
                      textAnchor="end"
                      fill="#93A4B3"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {node.badgeText}
                    </text>

                    {/* Title (1 or 2 clean lines) */}
                    <text x={node.x + 13} y={node.y + 46} fill="#FFFFFF" fontSize="12" fontWeight="800">
                      {node.titleLine1}
                    </text>
                    {node.titleLine2 && (
                      <text x={node.x + 13} y={node.y + 62} fill="#FFFFFF" fontSize="11.5" fontWeight="700">
                        {node.titleLine2}
                      </text>
                    )}

                    {/* Subtitle (2 clean lines, positioned cleanly) */}
                    <text
                      x={node.x + 13}
                      y={node.titleLine2 ? node.y + 82 : node.y + 68}
                      fill="#C9D5DF"
                      fontSize="10.5"
                      fontWeight="500"
                    >
                      {node.subtitleLine1}
                    </text>
                    <text
                      x={node.x + 13}
                      y={node.titleLine2 ? node.y + 97 : node.y + 83}
                      fill="#C9D5DF"
                      fontSize="10.5"
                      fontWeight="500"
                    >
                      {node.subtitleLine2}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="mt-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                  {selectedDiagramNode.layerTitle} · {selectedDiagramNode.code}
                </div>
                <h3 className="text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                  {selectedDiagramNode.titleLine1}
                  {selectedDiagramNode.titleLine2 ? ` — ${selectedDiagramNode.titleLine2}` : ''}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 text-xs font-bold text-[var(--info)]">
                  Pelaku: {selectedDiagramNode.badgeText}
                </span>
                {selectedDiagramNode.targetScreen && (
                  <button
                    type="button"
                    onClick={() => setCurrentScreen(selectedDiagramNode.targetScreen!)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--brand-gold)] px-3 py-1.5 text-xs font-extrabold text-[#031827] hover:opacity-95"
                  >
                    <span>Buka Modul Terkait</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)] sm:text-sm sm:leading-7">
              {selectedDiagramNode.narrative}
            </p>
            <div className="mt-2 text-xs font-semibold text-[var(--text-secondary)]">
              Modul Terkait: <span className="text-[var(--text-primary)]">{selectedDiagramNode.technicalSummary}</span>
            </div>
          </div>
        </div>
      )}

      {/* 2. SISTEM DESIGN TOKEN RESMI */}
      {showDesignTokens && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                <Palette className="h-4 w-4" />
                <span>Sistem Design Token &amp; Standar Visual Antarmuka Web</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Daftar token warna permukaan kontras keterbacaan tipografi angka tabular dan sinyal status semantik yang digunakan pada seluruh komponen antarmuka aplikasi.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'ALL', label: 'Semua Token (10)' },
                { id: 'WARNA_UTAMA', label: 'Identitas Utama' },
                { id: 'PERMUKAAN_KANVAS', label: 'Permukaan & Garis' },
                { id: 'STATUS_SEMANTIK', label: 'Status Operasional' },
                { id: 'TIPOGRAFI_PRESISI', label: 'Tipografi Tabular' },
                { id: 'GEOMETRI_SPASI', label: 'Geometri & Sentuh' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedTokenCategory(cat.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    selectedTokenCategory === cat.id
                      ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-3.5 md:grid-cols-2">
            {filteredTokens.map((token) => (
              <div
                key={token.tokenName}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="h-8 w-8 shrink-0 rounded-lg border border-white/20 shadow-sm"
                        style={{ backgroundColor: token.swatchHex }}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="font-mono-num text-xs font-extrabold text-[var(--brand-gold)]">
                          {token.tokenName}
                        </div>
                        <h3 className="text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
                          {token.title}
                        </h3>
                      </div>
                    </div>
                    <span className="rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                      {token.categoryLabel}
                    </span>
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-primary)] sm:leading-6">
                    {token.persuasiveNarrative}
                  </p>
                </div>

                <div className="mt-3 space-y-1.5 border-t border-[var(--border-default)] pt-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num">
                    <span className="text-[var(--text-muted)]">
                      Mode Terang: <strong className="text-[var(--text-primary)]">{token.lightValue}</strong>
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Mode Gelap: <strong className="text-[var(--text-primary)]">{token.darkValue}</strong>
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Diterapkan pada: <span className="font-semibold text-[var(--text-primary)]">{token.appliedInModules}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. DIREKTORI FUNGSI FITUR TIAP MODUL & SUB-MODUL */}
      {showModuleDirectory && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--success)]">
                <Layers className="h-4 w-4" />
                <span>Direktori Fungsi Fitur untuk Setiap Modul &amp; Sub-Modul</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Panduan fungsi nyata dan cara kerja fitur yang tersedia pada seluruh modul utama serta sub-modul di dalam aplikasi web.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={moduleSearchQuery}
                  onChange={(e) => setModuleSearchQuery(e.target.value)}
                  placeholder="Cari nama modul atau fitur..."
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'ALL', label: 'Semua Kategori' },
                    { id: 'OPERASIONAL', label: 'Operasional' },
                    { id: 'KASIR_CRM', label: 'Kasir & CRM' },
                    { id: 'KEUANGAN_BI', label: 'Keuangan & BI' },
                    { id: 'AI_MARKETING', label: 'AI & Marketing' },
                    { id: 'INFRASTRUKTUR', label: 'Infrastruktur' },
                  ] as const
                ).map((dom) => (
                  <button
                    key={dom.id}
                    type="button"
                    onClick={() => setSelectedDomainFilter(dom.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                      selectedDomainFilter === dom.id
                        ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#031827]'
                        : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {dom.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-4 grid gap-3.5 lg:grid-cols-2">
            {filteredModules.map((mod) => (
              <div
                key={mod.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--info)]">
                      {mod.domainLabel} · {mod.categoryLabel}
                    </span>
                    {mod.screenId ? (
                      <button
                        type="button"
                        onClick={() => setCurrentScreen(mod.screenId!)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5 text-[11px] font-bold text-[var(--info)] hover:border-[var(--brand-gold)]"
                      >
                        <span>Buka Modul</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <span className="rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                        {mod.parentModuleTitle}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-sm font-extrabold text-[var(--text-primary)]">{mod.title}</h3>
                  <div className="mt-0.5 text-xs font-semibold text-[var(--brand-gold)]">
                    {mod.featureSummaryHeading}
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)] sm:leading-6">
                    {mod.featureFunctionNarrative}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {mod.featureWorkflowNarrative}
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap gap-1 border-t border-[var(--border-default)] pt-2.5 text-[10px]">
                  {mod.keyFeatures.map((feat) => (
                    <span
                      key={feat}
                      className="rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5 font-semibold text-[var(--text-primary)]"
                    >
                      {feat}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
