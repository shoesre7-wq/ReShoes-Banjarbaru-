import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  Download,
  GitBranch,
  ImageDown,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Workflow,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export type DiagramTabId = 'workflow' | 'framework' | 'security_restore';

interface NodeDetail {
  id: string;
  title: string;
  layer: string;
  summary: string;
  rules: string[];
  refs: string[];
}

const NODE_DETAILS: Record<string, NodeDetail> = {
  // Diagram 1: System Logic Workflow
  wf_auth: {
    id: 'wf_auth',
    title: '1. Autentikasi Wajib Gmail Firebase dan Owner Switch',
    layer: 'Gerbang Akses dan Sesi',
    summary:
      'Setiap pengguna wajib terhubung ke akun Gmail yang terverifikasi melalui Firebase Authentication atau jembatan Android AccountManager sebelum server menerbitkan token sesi HMAC SHA256 yang menjaga hak akses berdasarkan empat peran operasional.',
    rules: [
      'Alamat email pengguna wajib terdaftar sebagai anggota aktif atau memiliki undangan resmi dari Owner sebelum dapat membuka modul operasional.',
      'Token sesi HMAC SHA256 diverifikasi dengan timingSafeEqual pada setiap permintaan REST API maupun sambungan WebSocket real time.',
      'Akun Owner memiliki hak isOwnerSession untuk berpindah peran ke tampilan Manager, Kasir, atau Teknisi secara instan guna melakukan supervisi lapangan.',
    ],
    refs: ['/api/auth/login-google', '/api/auth/switch-member', 'member_pins'],
  },
  wf_pos: {
    id: 'wf_pos',
    title: '2. Input Order POS, AI Shoe Assessment, dan Anti Double Input',
    layer: 'Intake dan Idempotency',
    summary:
      'Kasir atau Owner mencatat pelanggan serta mitra B2B bersama pasangan sepatu, layanan restorasi, harga POS, HPP bahan, status pembayaran, dan analisis kondisi sepatu berbantuan AI Vision dalam satu transaksi yang terlindung dari duplikasi.',
    rules: [
      'Tombol simpan langsung dikunci pada sisi antarmuka sebelum paket data dikirim agar klik berulang pada jaringan lambat tidak memicu pengiriman ganda.',
      'Setiap transaksi membawa idempotency key unik sehingga upaya kirim ulang saat koneksi terputus akan memeriksa endpoint verifikasi terlebih dahulu.',
      'Database SQLite melakukan deduplikasi lintas perangkat secara atomik melalui tabel idempotency_keys sebelum menambah baris order maupun antrean.',
    ],
    refs: ['POST /api/orders', 'GET /api/orders/idempotency/:key', 'POST /api/owner/ai-shoe-assessment'],
  },
  wf_fifo: {
    id: 'wf_fifo',
    title: '3. Isolasi Lima Jalur Layanan dan Mesin Antrean FIFO Lima Pasang',
    layer: 'Mesin Antrean Produksi',
    summary:
      'Setiap order secara otomatis dipecah menjadi unit sepatu dan penugasan kerja dengan pembatasan ketat FIFO window maksimal lima pasang sepatu aktif pada masing masing dari lima jalur layanan spesialis.',
    rules: [
      'Lima jalur produksi berjalan terisolasi penuh mencakup Reglue, Deep Clean, Repaint, Unyellowing, dan Swap Sole agar hambatan di satu layanan tidak mengunci jalur lainnya.',
      'Maksimal lima pasang sepatu berstatus terbuka pada setiap jalur sedangkan urutan keenam dan seterusnya ditempatkan di waiting list hingga slot terdepan selesai.',
      'Menerapkan sequential stage lock di mana tahap pengerjaan kedua dan ketiga tetap terkunci sampai tahap sebelumnya dinyatakan lulus oleh Quality Control.',
    ],
    refs: ['MAX_OPEN_QUEUE_PAIRS = 5', 'work_assignments', 'WaitingListScreen'],
  },
  wf_tech: {
    id: 'wf_tech',
    title: '4. Eksekusi Teknisi dan Dokumentasi Foto Berbasis SOP',
    layer: 'Lantai Produksi Teknisi',
    summary:
      'Teknisi mengklaim tugas dari slot FIFO yang siap dikerjakan sesuai batas beban kerja aktif, menjalankan restorasi sesuai standar teknis Reglue Specialist, dan mengunggah bukti foto sebelum mengajukan pemeriksaan mutu.',
    rules: [
      'Pengambilan tugas hanya diizinkan pada slot antrean terdepan yang berstatus terbuka serta belum melampaui batas maksimal tugas aktif per teknisi.',
      'Unggahan foto kondisi awal, proses pengerjaan, dan hasil akhir divalidasi oleh sistem sebelum tombol pengajuan Quality Control dapat dijalankan.',
      'Setiap perubahan tahapan tercatat permanen pada riwayat produksi dan langsung mengirim pemberitahuan real time ke meja inspeksi.',
    ],
    refs: ['POST /api/queue/claim', 'POST /api/queue/photo', 'POST /api/queue/complete'],
  },
  wf_supervisor: {
    id: 'wf_supervisor',
    title: '5. Production Control Center untuk Hold, Override, dan Reassign',
    layer: 'Kontrol Supervisor dan Admin',
    summary:
      'Owner, Manager, dan petugas QC memiliki kendali penuh untuk menangani pengecualian operasional di bengkel agar kendala material pada satu sepatu tidak menghambat kelancaran antrean pasangan lainnya.',
    rules: [
      'Tindakan hold menahan sementara sepatu yang menunggu konfirmasi pelanggan sekaligus mempromosikan pasangan berikutnya dari waiting list ke dalam slot FIFO.',
      'Fitur override antrean mengizinkan perubahan prioritas urutan kerja dengan kewajiban mencatat alasan resmi ke dalam log audit produksi.',
      'Pemindahan tugas atau reassign mengalihkan pengerjaan dari teknisi yang berhalangan kepada teknisi pengganti tanpa merusak riwayat tahapan.',
    ],
    refs: ['POST /api/queue/supervisor/hold', 'POST /api/queue/supervisor/override', 'hold_requests'],
  },
  wf_qc: {
    id: 'wf_qc',
    title: '6. Quality Control Gate untuk Kelulusan dan Rework Otomatis',
    layer: 'Gerbang Kualitas dan Rework',
    summary:
      'Petugas Quality Control atau Owner memeriksa kekuatan lem, kerapian jahitan, dan kebersihan hasil akhir sebelum memutuskan kelulusan tahap atau mengembalikan sepatu untuk pengerjaan ulang.',
    rules: [
      'Keputusan lulus pemeriksaan langsung membuka kunci tahap berikutnya, memicu pencatatan hak upah teknisi, atau menandai sepatu siap diambil pelanggan.',
      'Keputusan tolak pemeriksaan mengembalikan tugas ke status rework beserta catatan kategori cacat tanpa menggandakan pencatatan upah teknisi.',
      'Seluruh riwayat kelulusan dan rework disimpan untuk menghitung rasio first pass yield serta evaluasi performa teknisi secara objektif.',
    ],
    refs: ['POST /api/queue/qc', 'qc_inspections', 'reworkRecords'],
  },
  wf_finance: {
    id: 'wf_finance',
    title: '7. Upah Flat Rp20.000, Payroll, dan Owner Command Center Terpadu',
    layer: 'Keuangan, BI, dan Marketing AI Agent',
    summary:
      'Kebijakan upah tetap dua puluh ribu rupiah per tahap yang lulus QC terhubung langsung ke buku besar keuangan, laporan laba rugi akrual, serta pusat komando Owner yang menyatukan analisis bisnis dan Marketing AI Agent dalam satu modul tunggal.',
    rules: [
      'Setiap tahap yang dinyatakan lulus oleh QC otomatis mencatat hak upah teknisi sebesar dua puluh ribu rupiah tanpa risiko duplikasi saat terjadi rework.',
      'Owner Command Center menyajikan analisis accrual revenue recognition, arus kas, efisiensi HPP bahan, serta simulasi kapasitas bengkel tanpa membebani performa halaman lain.',
      'Marketing AI Agent dua belas submenu terintegrasi langsung sebagai tab kedelapan di dalam Owner Command Center tanpa duplikasi menu dengan dukungan riset web berpelindung SSRF guard.',
    ],
    refs: ['POST /api/payroll/generate', 'POST /api/owner/ai-analysis', 'POST /api/owner/marketing/research'],
  },
  wf_output: {
    id: 'wf_output',
    title: '8. Single Source of Truth, Live Database Google Drive Tiap 1 Menit, dan Cloudflare Edge',
    layer: 'Output dan Single Source of Truth',
    summary:
      'Pelanggan menerima struk thermal dan pesan WhatsApp otomatis sementara seluruh data workshop disinkronkan menggunakan arsitektur Single Source of Truth dengan backup otomatis langsung setiap satu menit ke Google Drive dan Cloudflare Edge.',
    rules: [
      'Konvergensi data dikendalikan oleh penanda stateVersion, storageEpoch, dan cloudRevision antara Frontend IndexedDB, Backend SQLite WAL, Live Database Google Drive, Cloudflare Edge, serta Supabase.',
      'Setiap satu menit serta saat terjadi mutasi, sistem memperbarui berkas tunggal reshoes-ssot-live-database.json di Google Drive secara in-place tanpa membuat berkas duplikat.',
      'Penjadwalan sinkronisasi latar belakang berjalan pada frame idle browser sehingga interaksi kasir dan teknisi tetap responsif bebas lag.',
    ],
    refs: ['server/ssotLiveStorage.ts', 'POST /api/ssot/sync-now', 'src/services/googleWorkspace.ts'],
  },

  // Diagram 2: Framework & Tech Stack
  fw_client: {
    id: 'fw_client',
    title: 'Frontend SPA React 19, TypeScript, Tailwind CSS v4, dan Idle Prefetching',
    layer: 'Presentation Layer',
    summary:
      'Antarmuka web modern dengan pemisahan kode berbasis modul, pemuatan latar belakang pada saat browser idle, serta kalkulasi analitik malas agar perpindahan antar menu berlangsung seketika tanpa hambatan.',
    rules: [
      'Menggunakan React 19 dengan pemuatan modul dinamis serta prefetch otomatis melalui requestIdleCallback untuk menghilangkan jeda perpindahan layar.',
      'Kalkulasi analitik berat pada ReShoesContext disimpan dalam referensi memori dan hanya dihitung ulang ketika pengguna membuka layar analitik atau keuangan.',
      'Backup otomatis setiap satu menit ke Live Database Google Drive dan Server SSOT dijalankan pada waktu senggang main thread agar tidak pernah mengganggu responsivitas klik pengguna.',
    ],
    refs: ['src/App.tsx', 'src/store/ReShoesContext.tsx', 'src/screens/DashboardScreen.tsx'],
  },
  fw_android: {
    id: 'fw_android',
    title: 'Hybrid Native Bridge Android WebView APK',
    layer: 'Mobile Device Layer',
    summary:
      'Aplikasi Android membungkus antarmuka web ReShoes dan menyediakan jembatan perangkat keras untuk autentikasi Gmail AccountManager, pemeriksaan kesehatan koneksi server, serta pencetakan struk Bluetooth.',
    rules: [
      'Menyediakan jembatan native untuk masuk dengan akun Google perangkat tanpa kendala pemblokiran jendela popup pada WebView.',
      'Mendukung pencetakan struk thermal 58 milimeter dan 80 milimeter secara langsung melalui protokol ESC POS maupun koneksi Bluetooth perangkat.',
      'Memungkinkan pergantian alamat server antara jaringan lokal bengkel dan domain cloud HTTPS secara fleksibel.',
    ],
    refs: ['android/', 'src/services/gmailAuth.ts', 'scripts/build-apk.mjs'],
  },
  fw_server: {
    id: 'fw_server',
    title: 'Backend Runtime Node.js 22, Express 5, WebSocket, dan Multi-Engine AI',
    layer: 'Application and Realtime Server',
    summary:
      'Server terpadu yang melayani endpoint REST API, kompresi gzip, penyiaran snapshot WebSocket terkompresi, serta empat mesin kecerdasan buatan termasuk riset arsitektur dan pemasaran multi sumber.',
    rules: [
      'Express 5 menangani transaksi operasional, pemulihan cadangan hingga 150 megabyte, serta titik akhir sinkronisasi otomatis saat pengguna tidak aktif.',
      'Server WebSocket menyiarkan perubahan stateVersion secara instan ke seluruh perangkat kasir, teknisi, dan Owner yang sedang terhubung.',
      'Menjalankan layanan AI terpadu meliputi Executive Financial Narrative, Business Copilot, Vision Shoe Assessment, Marketing Intelligence, dan Architecture Research.',
    ],
    refs: ['server.ts', 'server/aiServices.ts', 'server/marketing/marketingAnalysisEngine.ts'],
  },
  fw_sqlite: {
    id: 'fw_sqlite',
    title: 'Primary Database SQLite Write Ahead Logging dan Transaksi Atomik',
    layer: 'Core Transactional Persistence',
    summary:
      'Basis data relasional internal Node.js yang beroperasi dalam mode Write Ahead Logging dengan penegakan kunci asing penuh serta migrasi skema aditif yang menjaga keutuhan data lintas pembaruan.',
    rules: [
      'Menyimpan tabel operasional inti meliputi orders, shoes, work_assignments, technician_earnings, qc_inspections, dan idempotency_keys.',
      'Menyimpan dokumen konfigurasi, katalog layanan, persediaan bahan, mitra B2B, serta laporan Marketing AI di dalam penyimpanan key value terstruktur.',
      'Membuat titik pemulihan otomatis berupa salinan berkas database lokal sebelum menjalankan simulasi, pembaruan skema, maupun pemulihan cadangan.',
    ],
    refs: ['server/queueEngine.ts', 'data/reshoes_production.db', 'data/backups/'],
  },
  fw_cloud: {
    id: 'fw_cloud',
    title: 'Live Database Google Drive (Auto-Backup 1 Menit), Cloudflare Edge & Supabase',
    layer: 'Single Source of Truth Cloud Persistence',
    summary:
      'Arsitektur penyimpanan Single Source of Truth bebas batas kuota Firebase Firestore yang memadukan pembaruan berkas database live di Google Drive setiap satu menit bersama Cloudflare Edge Webhook dan Supabase PostgreSQL.',
    rules: [
      'Memperbarui berkas kanonis reshoes-ssot-live-database.json di Google Drive secara otomatis setiap 60 detik menggunakan OAuth Google Drive API v3.',
      'Menyimpan cermin atomik reshoes_ssot_live_mirror.json di server dan mendorong snapshot ke Cloudflare Workers D1/R2 atau Google Drive Webhook bila dikonfigurasi.',
      'Mencadangkan snapshot berkala ke tabel reshoes_cloud_backups di Supabase sebagai lapisan pemulihan bencana tambahan.',
    ],
    refs: ['server/ssotLiveStorage.ts', 'src/services/googleWorkspace.ts', 'server/supabaseBackup.ts'],
  },
  fw_uwsae: {
    id: 'fw_uwsae',
    title: 'Quality Engine UWSAE Delapan Dimensi dan Automated Verification',
    layer: 'Automated Audit and Testing',
    summary:
      'Mesin verifikasi otomatis yang menguji kesiapan arsitektur, ketepatan aturan antrean FIFO, keamanan aturan Firestore, serta keandalan mesin kecerdasan buatan melalui rangkaian pengujian terukur.',
    rules: [
      'Menjalankan evaluasi otomatis pada delapan dimensi kualitas perangkat lunak mulai dari arsitektur hingga kesiapan produksi.',
      'Menguji logika antrean lima pasang, idempotency transaksi, perhitungan upah flat dua puluh ribu rupiah, serta mesin analisis pemasaran melalui suite pengujian otomatis.',
      'Memastikan seluruh kode lulus pemeriksaan tipe TypeScript, aturan keamanan ESLint Firestore, dan kompilasi bundel produksi.',
    ],
    refs: ['audit-engine/auditRunner.ts', 'tests/queueEngine.test.ts', 'tests/marketingIntelligence.test.ts'],
  },

  // Diagram 3: Security, Anti-Double-Input & Restore Pipeline
  sr_idempotency: {
    id: 'sr_idempotency',
    title: 'Alur Anti Double Input Order Tiga Lapis',
    layer: 'Order Submission Integrity',
    summary:
      'Melindungi pembukuan kasir dari pencatatan order ganda akibat penekanan tombol berulang, jeda jaringan seluler, atau pengiriman ulang otomatis saat koneksi terputus.',
    rules: [
      'Lapis pertama pada antarmuka langsung mengunci tombol simpan dan mempertahankan idempotency key yang sama selama proses pengiriman berlangsung.',
      'Lapis kedua memeriksa status transaksi di server terlebih dahulu apabila terjadi batas waktu tunggu sebelum mengizinkan pengiriman ulang.',
      'Lapis ketiga pada database SQLite memeriksa tabel idempotency_keys di dalam transaksi BEGIN IMMEDIATE sehingga transaksi identik hanya dieksekusi satu kali.',
    ],
    refs: ['src/screens/OrdersScreen.tsx', 'POST /api/orders', 'idempotency_keys'],
  },
  sr_restore_in: {
    id: 'sr_restore_in',
    title: 'Pipeline Normalisasi Backup JSON dan Live Database Google Drive Ratusan MB',
    layer: 'High Capacity Payload Pipeline',
    summary:
      'Memproses berkas cadangan produksi berukuran besar hingga 150 megabyte pada server serta mendukung sinkronisasi langsung ke Live Database Google Drive dan Cloudflare Edge setiap satu menit.',
    rules: [
      'Membersihkan karakter BOM UTF-8 dan menormalisasi berbagai struktur pembungkus JSON backup secara otomatis di sisi klien maupun server.',
      'Mengirimkan payload besar dalam irisan HTTP chunked sehingga ribuan foto sepatu beresolusi tinggi dapat dipulihkan tanpa terputus oleh batas ukuran proxy.',
      'Menjalankan backup otomatis langsung setiap satu menit ke database SQLite WAL, cermin SSOT lokal, dan berkas Live Database Google Drive.',
    ],
    refs: ['server/ssotLiveStorage.ts', 'server.ts (/api/ssot/sync-now)', 'normalizeBackupPayload()'],
  },
  sr_restore_tx: {
    id: 'sr_restore_tx',
    title: 'Transaksi Atomik SQLite, Sanitasi Kunci Asing, dan Konvergensi SSOT',
    layer: 'Transactional Database Swap',
    summary:
      'Memulihkan dan menyatukan seluruh tabel operasional secara atomik dengan pembersihan referensi yatim serta peningkatan penanda storageEpoch agar seluruh perangkat tunduk pada sumber kebenaran tunggal.',
    rules: [
      'Membuat salinan pengaman database lokal sebelum menjalankan transaksi pertukaran data secara menyeluruh.',
      'Menyelesaikan potensi benturan nomor order atau kode sepatu duplikat serta melengkapi kolom standar pada data dari versi skema terdahulu.',
      'Menaikkan nilai storageEpoch dan stateVersion saat pemulihan penuh agar perangkat lama tidak menimpa data hasil pemulihan dengan cache usang.',
    ],
    refs: ['restoreBackupInternal()', 'syncSnapshotFromCloud()', 'PRAGMA foreign_keys = ON'],
  },
  sr_restore_session: {
    id: 'sr_restore_session',
    title: 'Kontinuitas Sesi Owner dan Siaran Konvergensi Real Time',
    layer: 'Post-Restore Session Continuity',
    summary:
      'Menjamin sesi kerja Owner tetap aktif dengan token otorisasi baru setelah pemulihan database sekaligus menyiarkan snapshot terbaru ke seluruh layar perangkat yang terhubung.',
    rules: [
      'Server mencocokkan identitas Owner berdasarkan ID anggota atau alamat Gmail yang terverifikasi pada data hasil pemulihan.',
      'Server menerbitkan pasangan snapshot dan token sesi baru lalu mengirimkan siaran pembaruan melalui jalur WebSocket ke seluruh klien.',
      'Antarmuka klien menerapkan snapshot baru secara paksa sehingga tampilan kasir, antrean produksi, dan laporan keuangan langsung seragam.',
    ],
    refs: ['restorePortableBackupWithSession()', 'createSessionToken()', 'applyServerSnapshot({ force: true })'],
  },
};

export const SystemArchitectureDiagrams: React.FC<{
  initialTab?: DiagramTabId;
}> = ({ initialTab = 'workflow' }) => {
  const [activeTab, setActiveTab] = useState<DiagramTabId>(initialTab);
  const [zoom, setZoom] = useState<number>(100);
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('wf_auth');
  const [exportingPng, setExportingPng] = useState<boolean>(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const handleSelectTab = (tab: DiagramTabId) => {
    setActiveTab(tab);
    if (tab === 'workflow') setSelectedNodeId('wf_auth');
    else if (tab === 'framework') setSelectedNodeId('fw_client');
    else setSelectedNodeId('sr_idempotency');
  };

  const activeDetail = useMemo(
    () => NODE_DETAILS[selectedNodeId] ?? Object.values(NODE_DETAILS)[0],
    [selectedNodeId]
  );

  const diagramTitle = useMemo(() => {
    if (activeTab === 'workflow') return 'Workflow Logika Sistem End-to-End ReShoes';
    if (activeTab === 'framework') return 'Arsitektur Framework & Tech Stack ReShoes';
    return 'Alur Data, Anti-Double-Input & Restore Backup JSON';
  }, [activeTab]);

  const handleDownloadSvg = useCallback(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    let source = serializer.serializeToString(svgEl);
    if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
      source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    const blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + source], {
      type: 'image/svg+xml;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reshoes-diagram-${activeTab}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [activeTab]);

  const handleDownloadPng = useCallback(async () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    setExportingPng(true);
    try {
      const serializer = new XMLSerializer();
      let source = serializer.serializeToString(svgEl);
      if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
        source = source.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const width = 2560;
          const height = activeTab === 'workflow' ? 1720 : activeTab === 'framework' ? 1640 : 1520;
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.fillStyle = '#031827';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          URL.revokeObjectURL(url);
          canvas.toBlob((pngBlob) => {
            if (!pngBlob) {
              reject(new Error('PNG export failed'));
              return;
            }
            const pngUrl = URL.createObjectURL(pngBlob);
            const link = document.createElement('a');
            link.href = pngUrl;
            link.download = `reshoes-diagram-${activeTab}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(pngUrl);
            resolve();
          }, 'image/png');
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error('Gagal merender gambar SVG ke PNG'));
        };
        img.src = url;
      });
    } catch {
      handleDownloadSvg();
    } finally {
      setExportingPng(false);
    }
  }, [activeTab, handleDownloadSvg]);

  const nodeStroke = (id: string, fallback = '#2A4D69') =>
    selectedNodeId === id ? '#F5C744' : fallback;
  const nodeStrokeWidth = (id: string) => (selectedNodeId === id ? 3 : 1.5);

  const renderDiagramSvg = () => {
    if (activeTab === 'workflow') {
      return (
        <svg
          ref={svgRef}
          viewBox="0 0 1280 860"
          className="h-auto w-full select-none"
          style={{
            minWidth: zoom > 100 ? `${Math.round(920 * (zoom / 100))}px` : '760px',
            fontFamily: "'Poppins', system-ui, -apple-system, sans-serif",
          }}
          role="img"
          aria-label="Diagram Workflow Logika Sistem ReShoes Banjarbaru"
        >
          <defs>
            <linearGradient id="bgNavy" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#031827" />
              <stop offset="100%" stopColor="#06243A" />
            </linearGradient>
            <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#F5C744" />
              <stop offset="100%" stopColor="#E7B83F" />
            </linearGradient>
            <marker id="arrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
            </marker>
            <marker id="arrowCyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
            </marker>
            <marker id="arrowGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
            </marker>
            <marker id="arrowRose" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#FB7185" />
            </marker>
          </defs>

          <rect x="0" y="0" width="1280" height="860" rx="18" fill="url(#bgNavy)" />

          {/* Header Bar */}
          <rect x="24" y="20" width="1232" height="62" rx="12" fill="#0B2E48" stroke="#1E4968" strokeWidth="1.2" />
          <rect x="38" y="34" width="8" height="34" rx="4" fill="url(#goldGrad)" />
          <text x="58" y="49" fill="#FFFFFF" fontSize="18" fontWeight="800">
            RESHOES BANJARBARU — WORKFLOW LOGIKA SISTEM END-TO-END
          </text>
          <text x="58" y="70" fill="#9FB3C8" fontSize="12" fontWeight="500">
            Alur Operasional Penuh: Autentikasi Gmail • Anti-Double-Input POS • Isolasi 5 Layanan &amp; FIFO 5-Pair • QC Gate • Upah Rp20.000 • Cloud Sync
          </text>
          <rect x="1038" y="34" width="202" height="32" rx="8" fill="#123A57" stroke="#F5C744" strokeWidth="1" />
          <text x="1139" y="54" textAnchor="middle" fill="#F5C744" fontSize="11" fontWeight="700">
            Klik Blok Untuk Detail Teknis
          </text>

          {/* Row 1: Auth + POS + FIFO */}
          {/* 1. AUTH */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_auth')}>
            <rect
              x="28"
              y="108"
              width="365"
              height="168"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_auth', '#38BDF8')}
              strokeWidth={nodeStrokeWidth('wf_auth')}
            />
            <rect x="28" y="108" width="365" height="32" rx="14" fill="#103959" />
            <text x="44" y="129" fill="#38BDF8" fontSize="12" fontWeight="800">
              1. GERBANG AUTENTIKASI &amp; RBAC
            </text>
            <text x="44" y="159" fill="#FFFFFF" fontSize="12" fontWeight="700">
              • Login Wajib Gmail / Firebase / Android APK
            </text>
            <text x="44" y="179" fill="#CBD5E1" fontSize="11">
              • Validasi Email Undangan &amp; Akun Aktif Workshop
            </text>
            <text x="44" y="198" fill="#CBD5E1" fontSize="11">
              • Sesi HMAC-SHA256 (12 Jam) + Rate Limiter
            </text>
            <rect x="44" y="214" width="332" height="46" rx="8" fill="#061D30" stroke="#1E4968" />
            <text x="56" y="233" fill="#F5C744" fontSize="11" fontWeight="700">
              4 Peran: OWNER | ADMIN | QC INSPECTOR | TEKNISI
            </text>
            <text x="56" y="250" fill="#9FB3C8" fontSize="10.5">
              Owner Session Switch: masuk ke akun staf tanpa PIN
            </text>
          </g>

          {/* Arrow 1 -> 2 */}
          <line x1="395" y1="192" x2="448" y2="192" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#arrowGold)" />

          {/* 2. POS & ANTI DOUBLE INPUT */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_pos')}>
            <rect
              x="456"
              y="108"
              width="390"
              height="168"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_pos', '#F5C744')}
              strokeWidth={nodeStrokeWidth('wf_pos')}
            />
            <rect x="456" y="108" width="390" height="32" rx="14" fill="#1D3D56" />
            <text x="472" y="129" fill="#F5C744" fontSize="12" fontWeight="800">
              2. INPUT ORDER POS &amp; ANTI-DOUBLE-INPUT
            </text>
            <text x="472" y="159" fill="#FFFFFF" fontSize="12" fontWeight="700">
              • Customer / Mitra B2B + Multi-Sepatu + Layanan
            </text>
            <text x="472" y="179" fill="#CBD5E1" fontSize="11">
              • Immediate Button Lock: DISABLED + Idempotency Key
            </text>
            <text x="472" y="198" fill="#CBD5E1" fontSize="11">
              • Timeout Recovery: Cek /api/orders/idempotency/:key
            </text>
            <rect x="472" y="214" width="358" height="46" rx="8" fill="#061D30" stroke="#F5C744" strokeOpacity="0.4" />
            <text x="484" y="233" fill="#34D399" fontSize="11" fontWeight="700">
              Output DB Atomik: Order + Shoes + WorkAssignments
            </text>
            <text x="484" y="250" fill="#9FB3C8" fontSize="10.5">
              Pembayaran DP/Lunas + Upload Foto Awal &amp; Kerusakan
            </text>
          </g>

          {/* Arrow 2 -> 3 */}
          <line x1="848" y1="192" x2="900" y2="192" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#arrowGold)" />

          {/* 3. FIFO ENGINE */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_fifo')}>
            <rect
              x="908"
              y="108"
              width="344"
              height="168"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_fifo', '#10B981')}
              strokeWidth={nodeStrokeWidth('wf_fifo')}
            />
            <rect x="908" y="108" width="344" height="32" rx="14" fill="#0F463B" />
            <text x="924" y="129" fill="#34D399" fontSize="12" fontWeight="800">
              3. MESIN ANTREAN FIFO 5-PAIR
            </text>
            <text x="924" y="158" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Isolasi 5 Jalur Layanan Independen:
            </text>
            <text x="924" y="177" fill="#A7F3D0" fontSize="10.5" fontWeight="600">
              REGLUE | DEEP CLEAN | REPAINT | UNYELLOW | SWAP
            </text>
            <text x="924" y="197" fill="#CBD5E1" fontSize="11">
              • Slot #1–#5: OPEN (READY) · #6+: WAITING LIST
            </text>
            <rect x="924" y="214" width="312" height="46" rx="8" fill="#061D30" stroke="#10B981" strokeOpacity="0.5" />
            <text x="936" y="233" fill="#F5C744" fontSize="11" fontWeight="700">
              Sequential Stage Lock (Kunci Tahap Berurutan)
            </text>
            <text x="936" y="250" fill="#9FB3C8" fontSize="10.5">
              Tahap N+1 tetap LOCKED hingga Tahap N LULUS QC
            </text>
          </g>

          {/* Vertical Flow Connector Row 1 -> Row 2 */}
          <path d="M 1080 278 L 1080 314 L 220 314 L 220 342" fill="none" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#arrowGold)" />
          <text x="640" y="306" textAnchor="middle" fill="#F5C744" fontSize="11" fontWeight="700">
            Tugas Tahap Aktif Masuk ke Antrean Siap Ambil (READY)
          </text>

          {/* Row 2: Tech Execution -> QC Gate -> Supervisor Control */}
          {/* 4. TECHNICIAN EXECUTION */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_tech')}>
            <rect
              x="28"
              y="350"
              width="390"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_tech', '#38BDF8')}
              strokeWidth={nodeStrokeWidth('wf_tech')}
            />
            <rect x="28" y="350" width="390" height="32" rx="14" fill="#103959" />
            <text x="44" y="371" fill="#38BDF8" fontSize="12" fontWeight="800">
              4. EKSEKUSI TEKNISI &amp; BUKTI FOTO SOP
            </text>
            <text x="44" y="401" fill="#FFFFFF" fontSize="12" fontWeight="700">
              A. CLAIM Tugas READY (Cek Limit Tugas Aktif/Teknisi)
            </text>
            <text x="44" y="422" fill="#CBD5E1" fontSize="11">
              B. START Pengerjaan → Catat Bahan Pakai HPP Pasangan
            </text>
            <text x="44" y="443" fill="#CBD5E1" fontSize="11">
              C. Unggah Wajib Foto: BEFORE • PROCESS • AFTER
            </text>
            <text x="44" y="464" fill="#CBD5E1" fontSize="11">
              D. COMPLETE + Catatan Kerja → Status: PENDING_QC
            </text>
            <rect x="44" y="480" width="358" height="38" rx="8" fill="#061D30" stroke="#1E4968" />
            <text x="56" y="503" fill="#9FB3C8" fontSize="10.5">
              Jejak waktu &amp; aktor tersimpan permanen di stageHistory
            </text>
          </g>

          {/* Arrow 4 -> 6 (QC) */}
          <line x1="420" y1="436" x2="466" y2="436" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#arrowGold)" />

          {/* 6. QC GATE */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_qc')}>
            <rect
              x="474"
              y="350"
              width="380"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_qc', '#F59E0B')}
              strokeWidth={nodeStrokeWidth('wf_qc')}
            />
            <rect x="474" y="350" width="380" height="32" rx="14" fill="#4E3810" />
            <text x="490" y="371" fill="#F5C744" fontSize="12" fontWeight="800">
              5. QUALITY CONTROL (QC) GATE
            </text>
            <rect x="490" y="394" width="166" height="86" rx="10" fill="#08342A" stroke="#10B981" />
            <text x="502" y="414" fill="#34D399" fontSize="11.5" fontWeight="800">
              ✓ QC PASS (APPROVE)
            </text>
            <text x="502" y="433" fill="#D1FAE5" fontSize="10.5">
              • Unlock Tahap Berikut
            </text>
            <text x="502" y="449" fill="#D1FAE5" fontSize="10.5">
              • Terbit Upah Rp20.000
            </text>
            <text x="502" y="465" fill="#D1FAE5" fontSize="10.5">
              • Final → COMPLETED
            </text>

            <rect x="670" y="394" width="168" height="86" rx="10" fill="#3C1421" stroke="#FB7185" />
            <text x="682" y="414" fill="#FDA4AF" fontSize="11.5" fontWeight="800">
              ↺ QC REJECT (REWORK)
            </text>
            <text x="682" y="433" fill="#FFE4E6" fontSize="10.5">
              • Kembalikan ke Teknisi
            </text>
            <text x="682" y="449" fill="#FFE4E6" fontSize="10.5">
              • Kategori Cacat &amp; Biaya
            </text>
            <text x="682" y="465" fill="#FFE4E6" fontSize="10.5">
              • Tidak Terbit Upah Baru
            </text>

            <text x="490" y="510" fill="#9FB3C8" fontSize="10.5">
              Saat 1 pasang selesai penuh → Otomatis naikkan antrean WAITING ke #5
            </text>
          </g>

          {/* Rework loop arrow from QC back to Tech */}
          <path d="M 664 534 L 664 552 L 220 552 L 220 536" fill="none" stroke="#FB7185" strokeWidth="2" strokeDasharray="5 4" markerEnd="url(#arrowRose)" />
          <text x="442" y="567" textAnchor="middle" fill="#FDA4AF" fontSize="10.5" fontWeight="700">
            Siklus Perbaikan Ulang (REWORK) Tanpa Memutus Aturan FIFO
          </text>

          {/* 5. SUPERVISOR CONTROL CENTER */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_supervisor')}>
            <rect
              x="882"
              y="350"
              width="370"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_supervisor', '#A78BFA')}
              strokeWidth={nodeStrokeWidth('wf_supervisor')}
            />
            <rect x="882" y="350" width="370" height="32" rx="14" fill="#2B2250" />
            <text x="898" y="371" fill="#C4B5FD" fontSize="12" fontWeight="800">
              6. PRODUCTION CONTROL CENTER
            </text>
            <text x="898" y="401" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Kendali Pengecualian oleh Owner / Admin / QC:
            </text>
            <text x="898" y="423" fill="#CBD5E1" fontSize="11">
              • HOLD / RELEASE: Tahan WO &amp; bebaskan slot FIFO
            </text>
            <text x="898" y="444" fill="#CBD5E1" fontSize="11">
              • QUEUE OVERRIDE: Prioritaskan antrean + wajib alasan
            </text>
            <text x="898" y="465" fill="#CBD5E1" fontSize="11">
              • REASSIGN TASK: Alihkan tugas ke teknisi lain
            </text>
            <rect x="898" y="480" width="338" height="38" rx="8" fill="#061D30" stroke="#4C3B8B" />
            <text x="910" y="503" fill="#C4B5FD" fontSize="10.5">
              Seluruh intervensi tercatat di production_audit_logs
            </text>
          </g>

          {/* Bidirectional link FIFO / Tech / Control Center */}
          <line x1="1080" y1="278" x2="1080" y2="344" stroke="#38BDF8" strokeWidth="2" strokeDasharray="4 4" markerEnd="url(#arrowCyan)" />

          {/* Arrow QC PASS -> Finance Row */}
          <line x1="574" y1="534" x2="574" y2="594" stroke="#10B981" strokeWidth="2.5" markerEnd="url(#arrowGreen)" />

          {/* Row 3: Wage, Payroll & Owner Financial Center + Thermal/Backup/Archive */}
          {/* 7. FINANCE & PAYROLL */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_finance')}>
            <rect
              x="28"
              y="602"
              width="600"
              height="226"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_finance', '#10B981')}
              strokeWidth={nodeStrokeWidth('wf_finance')}
            />
            <rect x="28" y="602" width="600" height="34" rx="14" fill="#0F463B" />
            <text x="44" y="624" fill="#34D399" fontSize="12.5" fontWeight="800">
              7. UPAH FLAT RP20.000, PAYROLL BULANAN &amp; OWNER FINANCIAL CENTER
            </text>

            <rect x="44" y="650" width="276" height="162" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="58" y="672" fill="#F5C744" fontSize="11.5" fontWeight="700">
              Upah &amp; Penggajian Teknisi
            </text>
            <text x="58" y="694" fill="#CBD5E1" fontSize="11">
              • Upah Flat Seragam: Rp20.000 / Tahap QC Lulus
            </text>
            <text x="58" y="714" fill="#CBD5E1" fontSize="11">
              • Generate Payroll Bulanan per Teknisi
            </text>
            <text x="58" y="734" fill="#CBD5E1" fontSize="11">
              • Edit Upah, Koreksi Bonus/Potongan &amp; Reset
            </text>
            <text x="58" y="754" fill="#CBD5E1" fontSize="11">
              • Pembayaran Bertahap + Upload Bukti Transfer
            </text>
            <text x="58" y="774" fill="#34D399" fontSize="10.5" fontWeight="700">
              • Template Alur &amp; Upah Dapat Ditambah/Diedit
            </text>

            <rect x="334" y="650" width="278" height="162" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="348" y="672" fill="#38BDF8" fontSize="11.5" fontWeight="700">
              Owner Financial Center (Akrual &amp; AI)
            </text>
            <text x="348" y="694" fill="#CBD5E1" fontSize="11">
              • Omzet Akrual + Piutang + Arus Kas Pembayaran
            </text>
            <text x="348" y="714" fill="#CBD5E1" fontSize="11">
              • HPP Pemakaian Bahan per Pasang + OPEX Bulanan
            </text>
            <text x="348" y="734" fill="#CBD5E1" fontSize="11">
              • Laba Bersih &amp; Evaluasi Target Profit Owner
            </text>
            <text x="348" y="754" fill="#CBD5E1" fontSize="11">
              • Lock Financial Snapshot Periode Permanen
            </text>
            <text x="348" y="774" fill="#F5C744" fontSize="10.5" fontWeight="700">
              • Executive AI Financial Advisor (Gemini)
            </text>
          </g>

          {/* Arrow 7 -> 8 */}
          <line x1="630" y1="715" x2="664" y2="715" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#arrowGold)" />

          {/* 8. OUTPUT, BACKUP & ARCHIVE */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('wf_output')}>
            <rect
              x="672"
              y="602"
              width="580"
              height="226"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('wf_output', '#F5C744')}
              strokeWidth={nodeStrokeWidth('wf_output')}
            />
            <rect x="672" y="602" width="580" height="34" rx="14" fill="#1D3D56" />
            <text x="688" y="624" fill="#F5C744" fontSize="12.5" fontWeight="800">
              8. OUTPUT PELANGGAN, MULTI-BACKUP &amp; ARSIP BULANAN
            </text>

            <rect x="688" y="650" width="268" height="162" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="702" y="672" fill="#F5C744" fontSize="11.5" fontWeight="700">
              Cetak, WhatsApp &amp; Workspace
            </text>
            <text x="702" y="694" fill="#CBD5E1" fontSize="11">
              • Struk Thermal 58mm/80mm + QR Tracking
            </text>
            <text x="702" y="714" fill="#CBD5E1" fontSize="11">
              • Notifikasi WhatsApp Otomatis Siap Diambil
            </text>
            <text x="702" y="734" fill="#CBD5E1" fontSize="11">
              • Ekspor Profil Customer ke Google Docs
            </text>
            <text x="702" y="754" fill="#CBD5E1" fontSize="11">
              • Sinkronisasi Database CRM ke Google Sheets
            </text>
            <text x="702" y="774" fill="#9FB3C8" fontSize="10.5">
              • 7 Jenis Laporan Operasional &amp; CSV Export
            </text>

            <rect x="970" y="650" width="266" height="162" rx="10" fill="#061D30" stroke="#10B981" strokeOpacity="0.5" />
            <text x="984" y="672" fill="#34D399" fontSize="11.5" fontWeight="700">
              Ketahanan Data &amp; Arsip Bulanan
            </text>
            <text x="984" y="694" fill="#CBD5E1" fontSize="11">
              • SQLite WAL + Checkpoint Otomatis (.db)
            </text>
            <text x="984" y="714" fill="#CBD5E1" fontSize="11">
              • Auto-Backup Cloud Supabase Pra-Update
            </text>
            <text x="984" y="734" fill="#CBD5E1" fontSize="11">
              • Backup/Restore JSON Lokal &amp; Google Drive
            </text>
            <text x="984" y="754" fill="#CBD5E1" fontSize="11">
              • Arsip &amp; Reset Bulanan Non-Destruktif
            </text>
            <text x="984" y="774" fill="#38BDF8" fontSize="10.5" fontWeight="700">
              • UWSAE Audit Engine (Skor 96.7 / 100)
            </text>
          </g>
        </svg>
      );
    }

    if (activeTab === 'framework') {
      return (
        <svg
          ref={svgRef}
          viewBox="0 0 1280 820"
          className="h-auto w-full select-none"
          style={{
            minWidth: zoom > 100 ? `${Math.round(920 * (zoom / 100))}px` : '760px',
            fontFamily: "'Poppins', system-ui, -apple-system, sans-serif",
          }}
          role="img"
          aria-label="Diagram Arsitektur Framework dan Tech Stack ReShoes Banjarbaru"
        >
          <defs>
            <linearGradient id="fwBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#031827" />
              <stop offset="100%" stopColor="#06243A" />
            </linearGradient>
            <marker id="fwArrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
            </marker>
            <marker id="fwArrowCyan" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#38BDF8" />
            </marker>
          </defs>

          <rect x="0" y="0" width="1280" height="820" rx="18" fill="url(#fwBg)" />

          {/* Header */}
          <rect x="24" y="20" width="1232" height="62" rx="12" fill="#0B2E48" stroke="#1E4968" />
          <rect x="38" y="34" width="8" height="34" rx="4" fill="#F5C744" />
          <text x="58" y="49" fill="#FFFFFF" fontSize="18" fontWeight="800">
            ARSITEKTUR FRAMEWORK &amp; TECH STACK RESHOES BANJARBARU
          </text>
          <text x="58" y="70" fill="#9FB3C8" fontSize="12">
            Full-Stack Monorepo: React 19 SPA + Android WebView APK + Express 5 + WebSocket + SQLite WAL + Firebase &amp; Supabase + UWSAE Audit Engine
          </text>

          {/* Layer 1: Client & Android Bridge */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_client')}>
            <rect
              x="28"
              y="106"
              width="770"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_client', '#38BDF8')}
              strokeWidth={nodeStrokeWidth('fw_client')}
            />
            <rect x="28" y="106" width="770" height="32" rx="14" fill="#103959" />
            <text x="44" y="127" fill="#38BDF8" fontSize="12" fontWeight="800">
              LAYER 1A — FRONTEND SPA FRAMEWORK (BROWSER &amp; PWA SHELL)
            </text>
            <rect x="44" y="152" width="236" height="120" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="56" y="173" fill="#F5C744" fontSize="11.5" fontWeight="700">
              UI &amp; Build Core
            </text>
            <text x="56" y="194" fill="#FFFFFF" fontSize="11">• React 19.3 + TypeScript 5.8</text>
            <text x="56" y="213" fill="#CBD5E1" fontSize="11">• Vite 8 + Code Splitting</text>
            <text x="56" y="232" fill="#CBD5E1" fontSize="11">• Tailwind CSS v4 (Theme Vars)</text>
            <text x="56" y="251" fill="#CBD5E1" fontSize="11">• Lucide Icons + qrcode.react</text>

            <rect x="294" y="152" width="242" height="120" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="306" y="173" fill="#38BDF8" fontSize="11.5" fontWeight="700">
              State, Realtime &amp; Cache
            </text>
            <text x="306" y="194" fill="#FFFFFF" fontSize="11">• ReShoesContext (Global Store)</text>
            <text x="306" y="213" fill="#CBD5E1" fontSize="11">• WebSocket Auto-Sync Client</text>
            <text x="306" y="232" fill="#CBD5E1" fontSize="11">• ScreenErrorBoundary + Memo</text>
            <text x="306" y="251" fill="#CBD5E1" fontSize="11">• 21 Modul Screen Lazy-Loaded</text>

            <rect x="550" y="152" width="232" height="120" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="562" y="173" fill="#34D399" fontSize="11.5" fontWeight="700">
              Services &amp; Integrasi Client
            </text>
            <text x="562" y="194" fill="#FFFFFF" fontSize="11">• firebase/auth (Gmail Popup)</text>
            <text x="562" y="213" fill="#CBD5E1" fontSize="11">• Google Workspace OAuth REST</text>
            <text x="562" y="232" fill="#CBD5E1" fontSize="11">• Thermal ESC/POS Print Bridge</text>
            <text x="562" y="251" fill="#CBD5E1" fontSize="11">• SVG/PNG Diagram Exporter</text>
          </g>

          {/* 1B. Android APK */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_android')}>
            <rect
              x="816"
              y="106"
              width="436"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_android', '#10B981')}
              strokeWidth={nodeStrokeWidth('fw_android')}
            />
            <rect x="816" y="106" width="436" height="32" rx="14" fill="#0F463B" />
            <text x="832" y="127" fill="#34D399" fontSize="12" fontWeight="800">
              LAYER 1B — ANDROID WEBVIEW APK SHELL
            </text>
            <text x="832" y="158" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Package: com.reshoes.technician
            </text>
            <text x="832" y="179" fill="#CBD5E1" fontSize="11">• WebView JS Bridge: __RESHOES_NET_BRIDGE__</text>
            <text x="832" y="199" fill="#CBD5E1" fontSize="11">• Native AccountManager Gmail Account Proof</text>
            <text x="832" y="219" fill="#CBD5E1" fontSize="11">• Bluetooth Thermal ESC/POS Native Print</text>
            <text x="832" y="239" fill="#CBD5E1" fontSize="11">• Sync Asset: npm run build:apk -- --prepare-only</text>
            <rect x="832" y="250" width="404" height="26" rx="6" fill="#061D30" stroke="#10B981" strokeOpacity="0.4" />
            <text x="844" y="267" fill="#A7F3D0" fontSize="10.5">
              Custom LAN / Production Server URL Switcher Built-In
            </text>
          </g>

          {/* Transport Arrows Layer 1 -> Layer 2 */}
          <line x1="410" y1="290" x2="410" y2="338" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#fwArrowGold)" />
          <line x1="1030" y1="290" x2="1030" y2="338" stroke="#38BDF8" strokeWidth="2.5" markerEnd="url(#fwArrowCyan)" />
          <rect x="440" y="299" width="420" height="26" rx="13" fill="#0D2F4A" stroke="#F5C744" strokeOpacity="0.5" />
          <text x="650" y="316" textAnchor="middle" fill="#F5C744" fontSize="10.5" fontWeight="700">
            HTTP/REST JSON (Bearer HMAC) + WebSocket /ws (perMessageDeflate + Gzip)
          </text>

          {/* Layer 2: Backend Server */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_server')}>
            <rect
              x="28"
              y="346"
              width="1224"
              height="182"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_server', '#F5C744')}
              strokeWidth={nodeStrokeWidth('fw_server')}
            />
            <rect x="28" y="346" width="1224" height="32" rx="14" fill="#1D3D56" />
            <text x="44" y="367" fill="#F5C744" fontSize="12" fontWeight="800">
              LAYER 2 — BACKEND APPLICATION SERVER (NODE.JS 22 + EXPRESS 5 + WS + TSX · PORT 3000)
            </text>

            <rect x="44" y="392" width="282" height="122" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="58" y="413" fill="#F5C744" fontSize="11.5" fontWeight="700">
              API Gateway &amp; Security
            </text>
            <text x="58" y="434" fill="#FFFFFF" fontSize="11">• Express 5 REST Router (/api/*)</text>
            <text x="58" y="453" fill="#CBD5E1" fontSize="11">• compression() Gzip Response</text>
            <text x="58" y="472" fill="#CBD5E1" fontSize="11">• Auth Sliding Rate Limiter (40/5m)</text>
            <text x="58" y="491" fill="#CBD5E1" fontSize="11">• 150MB JSON Body Backup Parser</text>

            <rect x="342" y="392" width="290" height="122" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="356" y="413" fill="#38BDF8" fontSize="11.5" fontWeight="700">
              Session &amp; Token Verification
            </text>
            <text x="356" y="434" fill="#FFFFFF" fontSize="11">• HMAC-SHA256 Token (12h TTL)</text>
            <text x="356" y="453" fill="#CBD5E1" fontSize="11">• JTI Token Revocation Registry</text>
            <text x="356" y="472" fill="#CBD5E1" fontSize="11">• Firebase RS256 ID Token Verify</text>
            <text x="356" y="491" fill="#CBD5E1" fontSize="11">• Owner Session Switch Guard</text>

            <rect x="648" y="392" width="290" height="122" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="662" y="413" fill="#34D399" fontSize="11.5" fontWeight="700">
              Core Domain &amp; Realtime Sync
            </text>
            <text x="662" y="434" fill="#FFFFFF" fontSize="11">• ProductionQueueEngine (6.9k LoC)</text>
            <text x="662" y="453" fill="#CBD5E1" fontSize="11">• WebSocketServer broadcastSnapshot</text>
            <text x="662" y="472" fill="#CBD5E1" fontSize="11">• Interval 60s SLA &amp; Alert Scanner</text>
            <text x="662" y="491" fill="#CBD5E1" fontSize="11">• Auto Supabase Sync Scheduler</text>

            <rect x="954" y="392" width="282" height="122" rx="10" fill="#061D30" stroke="#1E4968" />
            <text x="968" y="413" fill="#C4B5FD" fontSize="11.5" fontWeight="700">
              AI &amp; Audit Router
            </text>
            <text x="968" y="434" fill="#FFFFFF" fontSize="11">• @google/genai (gemini-4-hydrogen)</text>
            <text x="968" y="453" fill="#CBD5E1" fontSize="11">• /api/owner/ai-analysis (Accrual)</text>
            <text x="968" y="472" fill="#CBD5E1" fontSize="11">• /api/uwsae/* Audit Controller</text>
            <text x="968" y="491" fill="#CBD5E1" fontSize="11">• Vite Middleware (Dev) / Static (Prod)</text>
          </g>

          {/* Arrows Layer 2 -> Layer 3 */}
          <line x1="230" y1="530" x2="230" y2="574" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#fwArrowGold)" />
          <line x1="650" y1="530" x2="650" y2="574" stroke="#38BDF8" strokeWidth="2.5" markerEnd="url(#fwArrowCyan)" />
          <line x1="1060" y1="530" x2="1060" y2="574" stroke="#38BDF8" strokeWidth="2.5" markerEnd="url(#fwArrowCyan)" />

          {/* Layer 3: Persistence, Cloud, UWSAE */}
          {/* 3A SQLite */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_sqlite')}>
            <rect
              x="28"
              y="582"
              width="400"
              height="212"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_sqlite', '#10B981')}
              strokeWidth={nodeStrokeWidth('fw_sqlite')}
            />
            <rect x="28" y="582" width="400" height="32" rx="14" fill="#0F463B" />
            <text x="44" y="603" fill="#34D399" fontSize="12" fontWeight="800">
              LAYER 3A — DATABASE UTAMA (NODE:SQLITE WAL)
            </text>
            <text x="44" y="633" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              File: data/reshoes_production.db (Atomic WAL)
            </text>
            <text x="44" y="655" fill="#CBD5E1" fontSize="11">• Relasional: orders, shoes, work_assignments</text>
            <text x="44" y="675" fill="#CBD5E1" fontSize="11">• Kontrol: idempotency_keys, qc_inspections</text>
            <text x="44" y="695" fill="#CBD5E1" fontSize="11">• Keuangan: technician_earnings, app_kv JSON</text>
            <text x="44" y="715" fill="#CBD5E1" fontSize="11">• Keamanan: member_pins (scrypt salted hash)</text>
            <rect x="44" y="732" width="368" height="46" rx="8" fill="#061D30" stroke="#10B981" strokeOpacity="0.4" />
            <text x="56" y="751" fill="#34D399" fontSize="10.5" fontWeight="700">
              Auto-Recovery &amp; Safety Checkpoints (.db)
            </text>
            <text x="56" y="768" fill="#9FB3C8" fontSize="10">
              PRAGMA foreign_keys = ON + Additive Schema v4 Migration
            </text>
          </g>

          {/* 3B Cloud */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_cloud')}>
            <rect
              x="444"
              y="582"
              width="408"
              height="212"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_cloud', '#38BDF8')}
              strokeWidth={nodeStrokeWidth('fw_cloud')}
            />
            <rect x="444" y="582" width="408" height="32" rx="14" fill="#103959" />
            <text x="460" y="603" fill="#38BDF8" fontSize="12" fontWeight="800">
              LAYER 3B — CLOUD BACKUP &amp; GOOGLE ECOSYSTEM
            </text>
            <text x="460" y="633" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Supabase PostgreSQL (reshoes_cloud_backups)
            </text>
            <text x="460" y="655" fill="#CBD5E1" fontSize="11">• Auto-sync pra-update &amp; auto-restore fresh boot</text>
            <text x="460" y="677" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Firebase Auth &amp; Firestore Rules
            </text>
            <text x="460" y="698" fill="#CBD5E1" fontSize="11">• Identity provider Google Sign-In &amp; security rules</text>
            <text x="460" y="720" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Google Workspace OAuth (Drive, Sheets, Docs)
            </text>
            <text x="460" y="741" fill="#CBD5E1" fontSize="11">• Ekspor profil Docs, CRM Sheets, &amp; Drive Backup</text>
            <rect x="460" y="752" width="376" height="28" rx="6" fill="#061D30" stroke="#1E4968" />
            <text x="472" y="770" fill="#9FB3C8" fontSize="10">
              Migrasi SQL RLS tersedia di supabase/migrations/
            </text>
          </g>

          {/* 3C UWSAE & Testing */}
          <g className="cursor-pointer" onClick={() => setSelectedNodeId('fw_uwsae')}>
            <rect
              x="868"
              y="582"
              width="384"
              height="212"
              rx="14"
              fill="#0A273E"
              stroke={nodeStroke('fw_uwsae', '#A78BFA')}
              strokeWidth={nodeStrokeWidth('fw_uwsae')}
            />
            <rect x="868" y="582" width="384" height="32" rx="14" fill="#2B2250" />
            <text x="884" y="603" fill="#C4B5FD" fontSize="12" fontWeight="800">
              LAYER 3C — QUALITY, TESTING &amp; UWSAE ENGINE
            </text>
            <text x="884" y="633" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
              Universal Web System Audit Engine (audit-engine/)
            </text>
            <text x="884" y="655" fill="#CBD5E1" fontSize="11">• 8 Dimensi: Architecture, Code, Security, Perf, UI</text>
            <text x="884" y="675" fill="#CBD5E1" fontSize="11">• Playwright Headless Chromium Live Inspector</text>
            <text x="884" y="695" fill="#CBD5E1" fontSize="11">• CLI + Dashboard Web + JSON/MD/HTML Export</text>
            <text x="884" y="715" fill="#CBD5E1" fontSize="11">• node:test Suite (26+ Tests) + tsc + ESLint</text>
            <rect x="884" y="732" width="352" height="46" rx="8" fill="#061D30" stroke="#7C3AED" strokeOpacity="0.5" />
            <text x="896" y="751" fill="#F5C744" fontSize="11" fontWeight="700">
              Skor Audit Terbaru: 96.7 / 100 (EXCELLENT)
            </text>
            <text x="896" y="768" fill="#C4B5FD" fontSize="10">
              Deployment Readiness: READY · 0 FAIL Findings
            </text>
          </g>
        </svg>
      );
    }

    // Diagram 3: Security, Anti-Double-Input & JSON Restore Pipeline
    return (
      <svg
        ref={svgRef}
        viewBox="0 0 1280 760"
        className="h-auto w-full select-none"
        style={{
          minWidth: zoom > 100 ? `${Math.round(920 * (zoom / 100))}px` : '760px',
          fontFamily: "'Poppins', system-ui, -apple-system, sans-serif",
        }}
        role="img"
        aria-label="Diagram Alur Proteksi Anti Double Input dan Restore Backup JSON"
      >
        <defs>
          <linearGradient id="srBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#031827" />
            <stop offset="100%" stopColor="#06243A" />
          </linearGradient>
          <marker id="srArrowGold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#F5C744" />
          </marker>
          <marker id="srArrowGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
          </marker>
        </defs>

        <rect x="0" y="0" width="1280" height="760" rx="18" fill="url(#srBg)" />

        {/* Header */}
        <rect x="24" y="20" width="1232" height="62" rx="12" fill="#0B2E48" stroke="#1E4968" />
        <rect x="38" y="34" width="8" height="34" rx="4" fill="#F5C744" />
        <text x="58" y="49" fill="#FFFFFF" fontSize="18" fontWeight="800">
          ALUR INTEGRITAS ORDER (ANTI-DOUBLE-INPUT) &amp; PEMULIHAN BACKUP JSON PRODUKSI
        </text>
        <text x="58" y="70" fill="#9FB3C8" fontSize="12">
          Menjaga Transaksi Bebas Duplikasi Lintas Perangkat &amp; Memastikan Restore JSON Produksi Berjalan Aman Tanpa Error Constraint / Putus Sesi
        </text>

        {/* Top Track: Anti-Double-Input */}
        <g className="cursor-pointer" onClick={() => setSelectedNodeId('sr_idempotency')}>
          <rect
            x="28"
            y="106"
            width="1224"
            height="218"
            rx="14"
            fill="#0A273E"
            stroke={nodeStroke('sr_idempotency', '#F5C744')}
            strokeWidth={nodeStrokeWidth('sr_idempotency')}
          />
          <rect x="28" y="106" width="1224" height="32" rx="14" fill="#1D3D56" />
          <text x="44" y="127" fill="#F5C744" fontSize="12" fontWeight="800">
            PIPELINE A — PROTEKSI ANTI DOUBLE INPUT ORDER (3 LAPIS PENGAMAN LINTAS AKUN &amp; PERANGKAT)
          </text>

          {/* 4 sequence cards */}
          <rect x="44" y="154" width="268" height="150" rx="10" fill="#061D30" stroke="#38BDF8" />
          <text x="58" y="176" fill="#38BDF8" fontSize="11.5" fontWeight="800">1. Immediate Button Lock</text>
          <text x="58" y="198" fill="#FFFFFF" fontSize="11">Klik [SIMPAN ORDER]</text>
          <text x="58" y="218" fill="#CBD5E1" fontSize="10.5">• Validasi wajib di browser</text>
          <text x="58" y="236" fill="#CBD5E1" fontSize="10.5">• Tombol langsung DISABLED</text>
          <text x="58" y="254" fill="#CBD5E1" fontSize="10.5">• Label: MENYIMPAN ORDER...</text>
          <text x="58" y="272" fill="#F5C744" fontSize="10.5">• Pertahankan Idempotency Key</text>

          <line x1="316" y1="229" x2="344" y2="229" stroke="#F5C744" strokeWidth="2.2" markerEnd="url(#srArrowGold)" />

          <rect x="352" y="154" width="278" height="150" rx="10" fill="#061D30" stroke="#F59E0B" />
          <text x="366" y="176" fill="#F5C744" fontSize="11.5" fontWeight="800">2. Timeout Check Before Retry</text>
          <text x="366" y="198" fill="#FFFFFF" fontSize="11">Jika jaringan lambat / timeout:</text>
          <text x="366" y="218" fill="#CBD5E1" fontSize="10.5">• Jangan buat key baru!</text>
          <text x="366" y="236" fill="#CBD5E1" fontSize="10.5">• Query /api/orders/idempotency/:k</text>
          <text x="366" y="254" fill="#34D399" fontSize="10.5">• Jika ketemu → tampilkan sukses</text>
          <text x="366" y="272" fill="#CBD5E1" fontSize="10.5">• Jika belum → retry key yg sama</text>

          <line x1="634" y1="229" x2="662" y2="229" stroke="#F5C744" strokeWidth="2.2" markerEnd="url(#srArrowGold)" />

          <rect x="670" y="154" width="286" height="150" rx="10" fill="#061D30" stroke="#10B981" />
          <text x="684" y="176" fill="#34D399" fontSize="11.5" fontWeight="800">3. Backend Dedupe SQLite</text>
          <text x="684" y="198" fill="#FFFFFF" fontSize="11">Transaksi Atomik BEGIN IMMEDIATE</text>
          <text x="684" y="218" fill="#CBD5E1" fontSize="10.5">• Cek idempotency_keys PRIMARY KEY</text>
          <text x="684" y="236" fill="#CBD5E1" fontSize="10.5">• Berlaku lintas Admin &amp; Owner</text>
          <text x="684" y="254" fill="#CBD5E1" fontSize="10.5">• Simpan respons asli jika duplikat</text>
          <text x="684" y="272" fill="#34D399" fontSize="10.5">• Return HTTP 200 (deduplicated: true)</text>

          <line x1="960" y1="229" x2="988" y2="229" stroke="#10B981" strokeWidth="2.2" markerEnd="url(#srArrowGreen)" />

          <rect x="996" y="154" width="240" height="150" rx="10" fill="#08342A" stroke="#10B981" />
          <text x="1010" y="176" fill="#34D399" fontSize="11.5" fontWeight="800">4. Konfirmasi &amp; Sync</text>
          <text x="1010" y="198" fill="#FFFFFF" fontSize="11">[✓ ORDER TERSIMPAN]</text>
          <text x="1010" y="218" fill="#D1FAE5" fontSize="10.5">• Tampilkan Nomor Order</text>
          <text x="1010" y="236" fill="#D1FAE5" fontSize="10.5">• Broadcast WebSocket Real-Time</text>
          <text x="1010" y="254" fill="#D1FAE5" fontSize="10.5">• Order beda tetap diizinkan</text>
          <text x="1010" y="272" fill="#F5C744" fontSize="10.5">• Auto-backup Supabase terjadwal</text>
        </g>

        {/* Bottom Track: Resilient JSON Restore Pipeline */}
        <rect x="28" y="348" width="1224" height="388" rx="14" fill="#072135" stroke="#2A4D69" />
        <rect x="28" y="348" width="1224" height="34" rx="14" fill="#0F463B" />
        <text x="44" y="370" fill="#34D399" fontSize="12.5" fontWeight="800">
          PIPELINE B — PEMULIHAN BACKUP JSON SERVER PRODUKSI (ANTI-GAGAL HINGGA 150 MB &amp; LINTAS VERSI SKEMA)
        </text>

        {/* Stage B1 */}
        <g className="cursor-pointer" onClick={() => setSelectedNodeId('sr_restore_in')}>
          <rect
            x="44"
            y="402"
            width="370"
            height="312"
            rx="12"
            fill="#0A273E"
            stroke={nodeStroke('sr_restore_in', '#38BDF8')}
            strokeWidth={nodeStrokeWidth('sr_restore_in')}
          />
          <text x="62" y="430" fill="#38BDF8" fontSize="13" fontWeight="800">
            1. Normalisasi &amp; Upload Aman
          </text>
          <text x="62" y="456" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
            Mengatasi Gagal Parsing &amp; HTTP 413:
          </text>
          <text x="62" y="482" fill="#CBD5E1" fontSize="11">• Hapus UTF-8 BOM di awal file JSON</text>
          <text x="62" y="504" fill="#CBD5E1" fontSize="11">• Unwrap otomatis semua format:</text>
          <text x="72" y="524" fill="#A7F3D0" fontSize="10.5">  {'{ snapshot }'} | {'{ backup }'} | {'{ payload_json }'}</text>
          <text x="72" y="544" fill="#A7F3D0" fontSize="10.5">  [{'{ payload_json }'}] | Raw Snapshot</text>
          <text x="62" y="570" fill="#CBD5E1" fontSize="11">• Limit Express /api/backup/restore = 150 MB</text>
          <text x="62" y="592" fill="#CBD5E1" fontSize="11">• Client timeout ditingkatkan ke 120 detik</text>
          <text x="62" y="614" fill="#CBD5E1" fontSize="11">• Error 413/JSON selalu kembalikan JSON</text>
          <rect x="62" y="636" width="334" height="58" rx="8" fill="#061D30" stroke="#1E4968" />
          <text x="74" y="657" fill="#F5C744" fontSize="10.5" fontWeight="700">UI Konfirmasi Transparan</text>
          <text x="74" y="676" fill="#9FB3C8" fontSize="10">Menampilkan nama file, ukuran MB, jumlah order &amp; pesan error</text>
        </g>

        <line x1="418" y1="558" x2="452" y2="558" stroke="#F5C744" strokeWidth="2.5" markerEnd="url(#srArrowGold)" />

        {/* Stage B2 */}
        <g className="cursor-pointer" onClick={() => setSelectedNodeId('sr_restore_tx')}>
          <rect
            x="460"
            y="402"
            width="390"
            height="312"
            rx="12"
            fill="#0A273E"
            stroke={nodeStroke('sr_restore_tx', '#F5C744')}
            strokeWidth={nodeStrokeWidth('sr_restore_tx')}
          />
          <text x="478" y="430" fill="#F5C744" fontSize="13" fontWeight="800">
            2. Sanitasi SQLite &amp; Transaksi Atomik
          </text>
          <text x="478" y="456" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
            Mengatasi Error Constraint &amp; Skema Lama:
          </text>
          <text x="478" y="482" fill="#CBD5E1" fontSize="11">• Buat checkpoint safety pre_restore.db</text>
          <text x="478" y="504" fill="#CBD5E1" fontSize="11">• Filter orphan shoes/assignments (cegah FK fail)</text>
          <text x="478" y="526" fill="#CBD5E1" fontSize="11">• Disambiguasi duplikat orderNumber / shoeCode</text>
          <text x="478" y="548" fill="#CBD5E1" fontSize="11">• Isi default aman kolom NOT NULL versi lama</text>
          <text x="478" y="570" fill="#CBD5E1" fontSize="11">• Dedupe technician_earnings.assignment_id</text>
          <text x="478" y="592" fill="#CBD5E1" fontSize="11">• Merge settings, printerSettings, &amp; ownerTarget</text>
          <text x="478" y="614" fill="#CBD5E1" fontSize="11">• Migrasi PIN legacy (pinCode → scrypt hash)</text>
          <rect x="478" y="636" width="354" height="58" rx="8" fill="#061D30" stroke="#F5C744" strokeOpacity="0.4" />
          <text x="490" y="657" fill="#34D399" fontSize="10.5" fontWeight="700">All-or-Nothing BEGIN IMMEDIATE ... COMMIT</text>
          <text x="490" y="676" fill="#9FB3C8" fontSize="10">Jika terjadi galat tak terduga, DB lama otomatis ROLLBACK utuh</text>
        </g>

        <line x1="854" y1="558" x2="888" y2="558" stroke="#10B981" strokeWidth="2.5" markerEnd="url(#srArrowGreen)" />

        {/* Stage B3 */}
        <g className="cursor-pointer" onClick={() => setSelectedNodeId('sr_restore_session')}>
          <rect
            x="896"
            y="402"
            width="340"
            height="312"
            rx="12"
            fill="#0A273E"
            stroke={nodeStroke('sr_restore_session', '#10B981')}
            strokeWidth={nodeStrokeWidth('sr_restore_session')}
          />
          <text x="914" y="430" fill="#34D399" fontSize="13" fontWeight="800">
            3. Kontinuitas Sesi &amp; Live Sync
          </text>
          <text x="914" y="456" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
            Mengatasi Logout 401 Pasca-Restore:
          </text>
          <text x="914" y="482" fill="#CBD5E1" fontSize="11">• Cocokkan Owner via ID / Email di backup</text>
          <text x="914" y="504" fill="#CBD5E1" fontSize="11">• Jika backup kosong Owner, pertahankan</text>
          <text x="924" y="524" fill="#CBD5E1" fontSize="11">  akun Owner aktif saat ini</text>
          <text x="914" y="548" fill="#CBD5E1" fontSize="11">• Terbitkan token sesi HMAC-SHA256 baru</text>
          <text x="914" y="570" fill="#CBD5E1" fontSize="11">• Broadcast database:restored via WebSocket</text>
          <text x="914" y="592" fill="#CBD5E1" fontSize="11">• Client applyServerSnapshot(..., force: true)</text>
          <rect x="914" y="636" width="304" height="58" rx="8" fill="#08342A" stroke="#10B981" />
          <text x="926" y="657" fill="#34D399" fontSize="10.5" fontWeight="700">✓ Sesi Tetap Aktif &amp; Data Langsung Segar</text>
          <text x="926" y="676" fill="#D1FAE5" fontSize="10">Semua perangkat Workshop otomatis tersinkron</text>
        </g>
      </svg>
    );
  };

  const renderContent = () => (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-1">
          <button
            type="button"
            onClick={() => handleSelectTab('workflow')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === 'workflow'
                ? 'bg-[#06243A] text-[#F5C744]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Workflow className="h-3.5 w-3.5" />
            <span>Workflow Logika Sistem</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('framework')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === 'framework'
                ? 'bg-[#06243A] text-[#F5C744]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Arsitektur Framework</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTab('security_restore')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === 'security_restore'
                ? 'bg-[#06243A] text-[#F5C744]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Anti-Double &amp; Restore JSON</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(75, z - 15))}
              title="Perkecil"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-num px-2 text-[11px] font-bold text-[var(--text-primary)]">{zoom}%</span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(160, z + 15))}
              title="Perbesar"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              title="Reset Zoom"
              className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]"
          >
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{fullscreen ? 'Tutup Penuh' : 'Layar Penuh'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSvg}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>SVG</span>
          </button>

          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5C744] px-3 py-1.5 text-xs font-extrabold text-[#06243A] hover:bg-[#E7B83F] disabled:opacity-60"
          >
            <ImageDown className="h-3.5 w-3.5" />
            <span>{exportingPng ? 'Menyiapkan...' : 'Unduh Gambar PNG'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Vector Diagram Canvas */}
      <div className="overflow-x-auto rounded-2xl border border-[#1E4968] bg-[#031827] p-2 shadow-inner sm:p-3">
        {renderDiagramSvg()}
      </div>

      {/* Selected Node Interactive Inspector */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#06243A] text-[#F5C744]">
              <Info className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-gold)]">
                {activeDetail.layer}
              </div>
              <h4 className="text-sm font-extrabold text-[var(--text-primary)]">{activeDetail.title}</h4>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{activeDetail.summary}</p>
            </div>
          </div>
        </div>

        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="space-y-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3 md:col-span-2">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--text-primary)]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
              <span>Aturan Logika &amp; Implementasi Aktif</span>
            </div>
            <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
              {activeDetail.rules.map((rule) => (
                <li key={rule} className="flex items-start gap-1.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5C744]" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--text-primary)]">
              <Database className="h-3.5 w-3.5 text-[var(--info)]" />
              <span>Endpoint, Tabel &amp; Modul</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {activeDetail.refs.map((ref) => (
                <code
                  key={ref}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  {ref}
                </code>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Quick Stack Matrix Summary */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
            <Layers className="h-4 w-4 text-[#38BDF8]" />
            <span>Frontend dan Mobile Bebas Lag</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            React 19.3 dengan TypeScript 5.8, Tailwind CSS v4, idle prefetching modul layar, kalkulasi analitik ter-cache, serta jembatan native Android WebView APK.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
            <Cpu className="h-4 w-4 text-[#F5C744]" />
            <span>Backend dan Ekosistem AI Terpadu</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Node.js 22 bersama Express 5 REST API, siaran WebSocket terkompresi, serta empat mesin AI terpusat di Owner Command Center termasuk Marketing AI Agent dan riset arsitektur multi sumber.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
            <Database className="h-4 w-4 text-[#10B981]" />
            <span>Single Source of Truth dan Sharding</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Konvergensi stateVersion, storageEpoch, dan cloudRevision antara SQLite WAL, Cloud Firestore berkapasitas ratusan megabyte dengan chunked sharding, serta cadangan otomatis Supabase.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
            <GitBranch className="h-4 w-4 text-[#A78BFA]" />
            <span>Mesin FIFO dan Audit Kualitas</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Antrean FIFO lima pasang pada lima jalur layanan terisolasi, proteksi idempotency key tiga lapis, Quality Control Gate, upah tetap Rp20.000, dan mesin audit UWSAE delapan dimensi.
          </p>
        </div>
      </div>
    </div>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[var(--bg)] p-3 sm:p-6">
        <div className="mx-auto w-full max-w-7xl space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[var(--text-primary)]">{diagramTitle}</h2>
              <p className="text-xs text-[var(--text-secondary)]">Mode Layar Penuh — klik blok mana saja untuk inspeksi detail.</p>
            </div>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-primary)] px-3.5 py-2 text-xs font-bold"
            >
              Tutup Layar Penuh
            </button>
          </div>
          {renderContent()}
        </div>
      </div>
    );
  }

  return renderContent();
};
