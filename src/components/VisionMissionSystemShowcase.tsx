import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  GitBranch,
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
  title: string;
  subtitle: string;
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
  // Layer 1: Standar Antarmuka & Pengalaman Pengguna
  {
    id: 'sys_token_warna',
    layerOrder: 1,
    layerTitle: 'Lapis 1 · Antarmuka & Navigasi Responsif',
    code: 'TAMPILAN ADAPTIF',
    title: 'Tema Terang, Gelap & Navigasi Lintas Perangkat',
    subtitle: 'Bilah Samping Desktop · Tab Bawah Ponsel · Kontras Tinggi',
    x: 40,
    y: 44,
    width: 340,
    height: 82,
    accentHex: '#F5C744',
    badgeText: 'Desktop & Mobile',
    narrative:
      'Antarmuka menyesuaikan ukuran layar secara otomatis mulai dari meja kasir desktop hingga ponsel teknisi di lantai produksi dengan pilihan mode terang gelap atau mengikuti perangkat.',
    technicalSummary: 'Navigasi 5 Kelompok · Mode Gelap & Terang · Target Sentuh Ergonomis',
    targetScreen: 'audit_profile',
  },
  {
    id: 'sys_token_tipografi',
    layerOrder: 1,
    layerTitle: 'Lapis 1 · Antarmuka & Navigasi Responsif',
    code: 'KETERBACAAN DATA',
    title: 'Tabel Padat, Angka Sejajar & Filter Cepat',
    subtitle: 'Nominal Rupiah Lurus · Pencarian Instan · Siap Cetak',
    x: 410,
    y: 44,
    width: 340,
    height: 82,
    accentHex: '#A78BFA',
    badgeText: 'Tabel & Laporan',
    narrative:
      'Seluruh tabel transaksi laporan laba rugi nomor antrean dan timer SLA menampilkan angka sejajar vertikal agar pengguna dapat memindai ratusan data dengan cepat dan nyaman.',
    technicalSummary: 'Angka Tabular · Filter Periode Instan · Ekspor CSV & Cetak',
    targetScreen: 'owner_financial_center',
  },
  {
    id: 'sys_token_semantik',
    layerOrder: 1,
    layerTitle: 'Lapis 1 · Antarmuka & Navigasi Responsif',
    code: 'PENANDA STATUS',
    title: 'Status Lulus QC, Antrean Tunggu & Peringatan Rework',
    subtitle: 'Hijau Lulus · Kuning Tunggu · Merah Perlu Tindakan',
    x: 780,
    y: 44,
    width: 340,
    height: 82,
    accentHex: '#22C55E',
    badgeText: 'Status Real-Time',
    narrative:
      'Setiap status pekerjaan dan stok bahan ditandai dengan warna yang konsisten agar staf langsung mengenali sepatu yang lulus QC stok menipis atau tugas yang perlu diperbaiki ulang.',
    technicalSummary: 'Lencana Antrean Langsung · Notifikasi Dalam Aplikasi',
    targetScreen: 'qc',
  },

  // Layer 2: Jaringan Modul Interaksi Pengguna
  {
    id: 'sys_mod_intake',
    layerOrder: 2,
    layerTitle: 'Lapis 2 · Modul & Sub-Modul Fitur Utama',
    code: 'KASIR & PELANGGAN',
    title: 'POS Kasir, AI Foto Sepatu, Customer & Mitra B2B',
    subtitle: 'Order · Database Pelanggan · Printer Termal & WA',
    x: 40,
    y: 174,
    width: 255,
    height: 86,
    accentHex: '#38BDF8',
    badgeText: '6 Modul Kasir',
    narrative:
      'Menangani pencatatan order pelanggan dan mitra B2B dengan perlindungan anti input ganda dokumentasi foto awal serta pengiriman nota WhatsApp dan struk termal.',
    technicalSummary: 'Order & POS · Customer · Mitra B2B · Printer & WA · Katalog · Stok',
    targetScreen: 'orders',
  },
  {
    id: 'sys_mod_fifo',
    layerOrder: 2,
    layerTitle: 'Lapis 2 · Modul & Sub-Modul Fitur Utama',
    code: 'PRODUKSI FIFO',
    title: '5 Jalur Layanan, Waiting List & Tugas Teknisi',
    subtitle: 'Reglue · Deep Clean · Repaint · Unyellowing · Swap Sole',
    x: 322,
    y: 174,
    width: 255,
    height: 86,
    accentHex: '#F5C744',
    badgeText: '5 Modul Produksi',
    narrative:
      'Mengatur klaim tugas pada jendela lima pasang sepatu aktif per layanan promosi otomatis dari daftar tunggu serta kendali hold dan override supervisor.',
    technicalSummary: 'Antrean FIFO · Waiting List · Tugas Teknisi · Control Center · Tim',
    targetScreen: 'production_queue',
  },
  {
    id: 'sys_mod_qc_finance',
    layerOrder: 2,
    layerTitle: 'Lapis 2 · Modul & Sub-Modul Fitur Utama',
    code: 'MUTU & UPAH',
    title: 'Gerbang QC, Upah Rp20.000 & Ringkasan Payroll',
    subtitle: 'Inspeksi Bukti Foto · Rework · Pencairan Upah',
    x: 604,
    y: 174,
    width: 255,
    height: 86,
    accentHex: '#22C55E',
    badgeText: '4 Modul Mutu & Kas',
    narrative:
      'Memverifikasi kelulusan setiap tahap sebelum membuka tahap berikutnya dan mencatat hak upah tetap teknisi secara otomatis tanpa risiko penggandaan.',
    technicalSummary: 'QC Inspection · Keuangan & Upah · Payroll · Laporan Operasional',
    targetScreen: 'qc',
  },
  {
    id: 'sys_mod_command_ai',
    layerOrder: 2,
    layerTitle: 'Lapis 2 · Modul & Sub-Modul Fitur Utama',
    code: 'OWNER & AI',
    title: 'Owner Command Center & Marketing AI Agent',
    subtitle: 'Laba Rugi Akrual · BI Kapasitas · 12 Sub-Menu Marketing',
    x: 885,
    y: 174,
    width: 235,
    height: 86,
    accentHex: '#A78BFA',
    badgeText: '8 Tab Owner',
    narrative:
      'Menyatukan laporan laba rugi akrual analisis titik impas prediksi permintaan dan riset pemasaran AI dalam satu pusat kendali khusus Owner.',
    technicalSummary: 'Executive · Financial · Operational · Customer · AI · Reports · Marketing',
    targetScreen: 'owner_financial_center',
  },

  // Layer 3: Mesin Logika Backend, Keamanan & Orkestrasi AI
  {
    id: 'sys_engine_queue',
    layerOrder: 3,
    layerTitle: 'Lapis 3 · Mesin Otomatisasi, Keamanan & AI',
    code: 'MESIN ANTREAN & QC',
    title: 'ProductionQueueEngine & Sequential Stage Lock',
    subtitle: 'Isolasi 5 Jalur · Batas 5 Pasang · Siaran Real-Time',
    x: 40,
    y: 306,
    width: 340,
    height: 82,
    accentHex: '#F5C744',
    badgeText: 'MAX_OPEN = 5',
    narrative:
      'Menjalankan logika otomatis di server untuk mengunci urutan tahapan mencegah klaim ganda teknisi dan memperbarui layar semua perangkat secara langsung.',
    technicalSummary: 'Transaksi Atomik · Kunci Anti Duplikasi · WebSocket Delta',
    targetScreen: 'production_control_center',
  },
  {
    id: 'sys_engine_rbac',
    layerOrder: 3,
    layerTitle: 'Lapis 3 · Mesin Otomatisasi, Keamanan & AI',
    code: 'KEAMANAN & AKSES',
    title: 'Login Gmail, Pembagian 4 Peran & Sesi Tahan Idle',
    subtitle: 'Owner · Admin · QC Inspector · Teknisi',
    x: 410,
    y: 306,
    width: 340,
    height: 82,
    accentHex: '#22C55E',
    badgeText: 'HMAC SHA256',
    narrative:
      'Mengamankan setiap akses fitur sesuai peran pengguna serta menjaga direktori akun tetap utuh sehingga semua peran dapat login kapan saja meski aplikasi lama tidak dipakai.',
    technicalSummary: 'Pembaruan Token Otomatis · Pemulihan Direktori Akun Lintas Sesi',
    targetScreen: 'audit_profile',
  },
  {
    id: 'sys_engine_ai',
    layerOrder: 3,
    layerTitle: 'Lapis 3 · Mesin Otomatisasi, Keamanan & AI',
    code: '4 MESIN AI AKTIF',
    title: 'AI Advisor, Shoe Vision, Anomaly & Marketing Agent',
    subtitle: 'Riset Multi-Sumber · Pelindung SSRF · Kontrol Owner',
    x: 780,
    y: 306,
    width: 340,
    height: 82,
    accentHex: '#A78BFA',
    badgeText: 'Server AI Proxy',
    narrative:
      'Menjalankan fitur analisis kondisi sepatu ringkasan keuangan serta riset pemasaran melalui server aman dengan penyaring alamat web dan persetujuan wajib Owner.',
    technicalSummary: 'Proxy Server Aman · SSRF Guard · Laporan Fakta 4-Lapis',
    targetScreen: 'owner_financial_center',
  },

  // Layer 4: Fondasi Penyimpanan Single Source of Truth
  {
    id: 'sys_ssot_sqlite',
    layerOrder: 4,
    layerTitle: 'Lapis 4 · Penyimpanan Single Source of Truth',
    code: 'DATABASE TRANSAKSIONAL',
    title: 'SQLite WAL & Brankas Lokal IndexedDB',
    subtitle: 'Transaksi Atomik · Penanda Versi Anti Timpa',
    x: 40,
    y: 436,
    width: 525,
    height: 82,
    accentHex: '#22C55E',
    badgeText: 'SQLite WAL + IndexedDB',
    narrative:
      'Menyimpan seluruh data order antrean keuangan dan akun staf secara aman di server serta salinan lokal browser agar data tidak pernah hilang atau ter-reset.',
    technicalSummary: 'stateVersion · storageEpoch · Pemulihan Otomatis Lintas Restart',
    targetScreen: 'audit_profile',
  },
  {
    id: 'sys_ssot_drive',
    layerOrder: 4,
    layerTitle: 'Lapis 4 · Penyimpanan Single Source of Truth',
    code: 'CADANGAN AWAN TERPUSAT',
    title: 'Live Database Google Drive & Edge Tiap 1 Menit',
    subtitle: 'reshoes-ssot-live-database.json · Sinkronisasi Semua Peran',
    x: 595,
    y: 436,
    width: 525,
    height: 82,
    accentHex: '#38BDF8',
    badgeText: 'Auto-Backup 60 Detik',
    narrative:
      'Memperbarui berkas Live Database di Google Drive secara otomatis setiap satu menit dan mengizinkan semua peran pengguna menjalankan sinkronisasi serta cadangan data.',
    technicalSummary: 'cloudRevision · Update In-Place · Sinkronisasi Lintas Peran',
    targetScreen: 'system_architecture',
  },
];

export const ModuleSystemInfoBanner: React.FC<{
  screenId: AppScreenId;
  onOpenSystemArchitecture?: () => void;
}> = ({ screenId, onOpenSystemArchitecture }) => {
  const [expanded, setExpanded] = useState(false);
  const info = useMemo(() => getModuleSystemInfo(screenId), [screenId]);

  return (
    <section
      aria-label={`Informasi Fitur Modul ${info.title}`}
      className="no-print mb-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2.5 sm:px-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--info)]/40 bg-[var(--info-bg)] text-[var(--info)]">
            <Cpu className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
              <span className="font-extrabold text-[var(--info)]">{info.domainLabel}</span>
              <span>·</span>
              <span>{info.categoryLabel}</span>
            </div>
            <div className="truncate text-xs font-extrabold text-[var(--text-primary)] sm:text-sm">
              {info.title} — <span className="font-semibold text-[var(--text-secondary)]">{info.featureSummaryHeading}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenSystemArchitecture && screenId !== 'system_architecture' && (
            <button
              type="button"
              onClick={onOpenSystemArchitecture}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <GitBranch className="h-3 w-3 text-[var(--info)]" />
              <span className="hidden sm:inline">Diagram &amp; Alur Sistem</span>
              <span className="sm:hidden">Alur</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--info)]/40 bg-[var(--info-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--info)] hover:opacity-90"
          >
            <span>{expanded ? 'Tutup Info Fitur' : 'Info Fungsi Modul'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-3 space-y-3 border-t border-[var(--border-default)] pt-3">
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                Fungsi Utama Fitur di Halaman Ini
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                {info.featureFunctionNarrative}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--info)]">
                Cara Kerja &amp; Alur Otomatisasi Fitur
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                {info.featureWorkflowNarrative}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <span className="font-bold text-[var(--text-muted)]">Fitur Tersedia:</span>
            {info.keyFeatures.map((feat) => (
              <span
                key={feat}
                className="rounded border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]"
              >
                {feat}
              </span>
            ))}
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
  const [selectedNodeId, setSelectedNodeId] = useState<string>('sys_mod_intake');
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
      {/* 1. DIAGRAM VISUAL ARSITEKTUR SISTEM MODERN 4-LAPIS */}
      {showModernDiagram && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--info)]">
                <Workflow className="h-4 w-4" />
                <span>Diagram Visual Arsitektur Sistem Modern (Antarmuka, Modul, Mesin &amp; SSOT)</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Klik pada salah satu simpul di dalam diagram di bawah ini untuk melihat penjelasan fungsi lapisan sistem dan langsung membuka modul terkait.
              </p>
            </div>
            <span className="font-mono-num rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-xs font-bold text-[var(--brand-gold)]">
              4 Lapisan Sistem · 12 Simpul Interaktif
            </span>
          </div>

          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#041A2B] p-3">
            <svg
              viewBox="0 0 1160 545"
              className="mx-auto h-auto min-w-[860px] w-full select-none"
              role="img"
              aria-label="Diagram Visual Modern Arsitektur Sistem Modul dan Single Source of Truth"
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
              </defs>

              {[
                { y: 16, h: 120, label: 'LAPIS 1 · ANTARMUKA & NAVIGASI RESPONSIF', color: '#F5C744' },
                { y: 146, h: 124, label: 'LAPIS 2 · JARINGAN 22 MODUL & SUB-MODUL FITUR UTAMA', color: '#38BDF8' },
                { y: 280, h: 120, label: 'LAPIS 3 · MESIN OTOMATISASI (FIFO 5 PASANG, KEAMANAN 4 PERAN & 4 MESIN AI)', color: '#A78BFA' },
                { y: 410, h: 120, label: 'LAPIS 4 · FONDASI SINGLE SOURCE OF TRUTH (SQLITE WAL, INDEXEDDB & DRIVE 1-MENIT)', color: '#22C55E' },
              ].map((band) => (
                <g key={band.label}>
                  <rect
                    x={20}
                    y={band.y}
                    width={1120}
                    height={band.h}
                    rx={12}
                    fill="url(#sysLayerBgGrad)"
                    stroke="rgba(217, 224, 229, 0.18)"
                    strokeWidth={1}
                  />
                  <text
                    x={38}
                    y={band.y + 19}
                    fill={band.color}
                    fontSize="10"
                    fontWeight="800"
                    letterSpacing="0.08em"
                  >
                    {band.label}
                  </text>
                </g>
              ))}

              {[170, 450, 730, 1000].map((cx) => (
                <line
                  key={`sys-conn-1-2-${cx}`}
                  x1={cx}
                  y1={126}
                  x2={cx}
                  y2={170}
                  stroke="#38BDF8"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  markerEnd="url(#sysArrowCyan)"
                />
              ))}
              {[210, 580, 950].map((cx) => (
                <line
                  key={`sys-conn-2-3-${cx}`}
                  x1={cx}
                  y1={260}
                  x2={cx}
                  y2={302}
                  stroke="#F5C744"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  markerEnd="url(#sysArrowGold)"
                />
              ))}
              {[300, 580, 860].map((cx) => (
                <line
                  key={`sys-conn-3-4-${cx}`}
                  x1={cx}
                  y1={388}
                  x2={cx}
                  y2={432}
                  stroke="#38BDF8"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  markerEnd="url(#sysArrowCyan)"
                />
              ))}

              {MODERN_SYSTEM_ARCH_NODES.map((node) => {
                const isSelected = node.id === selectedDiagramNode.id;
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
                    <rect
                      x={node.x + 12}
                      y={node.y + 11}
                      width={Math.min(node.width - 24, 140)}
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
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="700"
                    >
                      {node.badgeText}
                    </text>
                    <text x={node.x + 14} y={node.y + 46} fill="#FFFFFF" fontSize="12" fontWeight="800">
                      {node.title}
                    </text>
                    <text x={node.x + 14} y={node.y + 66} fill="#D9E0E5" fontSize="10.5" fontWeight="500">
                      {node.subtitle}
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
                  {selectedDiagramNode.title}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1 font-mono-num text-xs font-bold text-[var(--info)]">
                  {selectedDiagramNode.badgeText}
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
              Cakupan Fitur: <span className="text-[var(--text-primary)]">{selectedDiagramNode.technicalSummary}</span>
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
