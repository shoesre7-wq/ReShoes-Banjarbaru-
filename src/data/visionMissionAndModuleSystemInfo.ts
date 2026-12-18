import type { AppScreenId } from '../types/models.ts';

export interface DesignTokenItem {
  tokenName: string;
  category: 'WARNA_UTAMA' | 'PERMUKAAN_KANVAS' | 'STATUS_SEMANTIK' | 'TIPOGRAFI_PRESISI' | 'GEOMETRI_SPASI';
  categoryLabel: string;
  title: string;
  lightValue: string;
  darkValue: string;
  swatchHex: string;
  persuasiveNarrative: string;
  appliedInModules: string;
}

export type SystemDomainCategory =
  | 'OPERASIONAL'
  | 'KASIR_CRM'
  | 'KEUANGAN_BI'
  | 'AI_MARKETING'
  | 'INFRASTRUKTUR';

export interface ModuleSystemInfoEntry {
  id: string;
  screenId?: AppScreenId;
  parentModuleTitle?: string;
  title: string;
  categoryLabel: string;
  domainCode: SystemDomainCategory;
  domainLabel: string;
  featureSummaryHeading: string;
  featureFunctionNarrative: string;
  featureWorkflowNarrative: string;
  keyFeatures: string[];
  flowStepOrder: number;
}

export const RESHOES_DESIGN_TOKENS: DesignTokenItem[] = [
  {
    tokenName: '--brand-gold',
    category: 'WARNA_UTAMA',
    categoryLabel: 'Identitas & Aksen Utama',
    title: 'Emas Presisi ReShoes (Brand Gold)',
    lightValue: '#F5C744',
    darkValue: '#F5C744',
    swatchHex: '#F5C744',
    persuasiveNarrative:
      'Token warna emas ini menjadi penanda visual bagi tindakan prioritas utama seperti tombol eksekusi kasir penanda jendela aktif FIFO lima pasang dan sorotan pencapaian target Owner. Penggunaan porsi sepuluh persen pada kanvas memastikan mata pengguna langsung menemukan titik keputusan terpenting dalam hitungan milidetik.',
    appliedInModules: 'Owner Command Center · Antrean FIFO · Tombol Aksi Utama POS · Navigasi Aktif',
  },
  {
    tokenName: '--deep-navy',
    category: 'WARNA_UTAMA',
    categoryLabel: 'Identitas & Aksen Utama',
    title: 'Biru Samudra Eksekutif (Deep Navy)',
    lightValue: '#06243A',
    darkValue: '#06243A',
    swatchHex: '#06243A',
    persuasiveNarrative:
      'Token biru tua eksklusif ini membangun fondasi ketenangan kontras dan keterbacaan teknis tinggi di seluruh layar aplikasi. Pada mode gelap warna ini bertindak sebagai permukaan kartu utama yang meredam kelelahan mata pengguna saat memantau layar operasional dalam durasi panjang.',
    appliedInModules: 'Bilah Navigasi Samping · Kartu Utama Mode Gelap · Teks Utama Mode Terang',
  },
  {
    tokenName: '--bg & --surface-primary',
    category: 'PERMUKAAN_KANVAS',
    categoryLabel: 'Hirarki Permukaan Kanvas',
    title: 'Lapisan Kanvas & Kontainer Elevasi Tunggal',
    lightValue: '#F4F6F7 / #FFFFFF',
    darkValue: '#031827 / #06243A',
    swatchHex: '#0B2E48',
    persuasiveNarrative:
      'Pasangan token latar kanvas dan permukaan kartu menerapkan prinsip elevasi datar satu lapis dengan pemisahan kontras yang tegas tanpa tumpukan bayangan kabur yang membebani prosesor grafis perangkat. Hasilnya adalah antarmuka yang ringan cepat dan responsif di perangkat desktop tablet maupun ponsel.',
    appliedInModules: 'Seluruh Modul & Sub-Modul Aplikasi Web',
  },
  {
    tokenName: '--border-default',
    category: 'PERMUKAAN_KANVAS',
    categoryLabel: 'Hirarki Permukaan Kanvas',
    title: 'Garis Pembatas Hairline Presisi 1 Piksel',
    lightValue: '#D9E0E5',
    darkValue: 'rgba(217, 224, 229, 0.16)',
    swatchHex: '#667887',
    persuasiveNarrative:
      'Token garis pembatas tipis satu piksel digunakan untuk memisahkan struktur tabel buku besar kartu antrean sepatu dan diagram arsitektur secara rapi tanpa kebisingan visual. Ketegasan struktur ini membantu pengguna memindai ratusan baris transaksi secara teratur.',
    appliedInModules: 'Tabel Buku Besar · Kartu Antrean Sepatu · Diagram Arsitektur Sistem',
  },
  {
    tokenName: '--success',
    category: 'STATUS_SEMANTIK',
    categoryLabel: 'Token Semantik Operasional',
    title: 'Hijau Kelulusan QC & Sinkronisasi Utuh',
    lightValue: '#15803D',
    darkValue: '#22C55E',
    swatchHex: '#22C55E',
    persuasiveNarrative:
      'Token hijau semantik dikhususkan secara ketat untuk menandai keberhasilan status sistem seperti tahapan yang lulus pemeriksaan Quality Control transaksi pembayaran lunas serta status sinkronisasi Single Source of Truth yang terhubung sehat.',
    appliedInModules: 'QC Inspection · Status Pembayaran POS · Indikator Sinkronisasi SSOT',
  },
  {
    tokenName: '--warning',
    category: 'STATUS_SEMANTIK',
    categoryLabel: 'Token Semantik Operasional',
    title: 'Kuning Amber Peringatan Antrean & Tenggat',
    lightValue: '#B45309',
    darkValue: '#F5C744',
    swatchHex: '#D97706',
    persuasiveNarrative:
      'Token peringatan amber memberikan sinyal dini ketika suatu penugasan sedang menunggu persetujuan ketika stok bahan mendekati batas pemesanan ulang atau saat order mendekati tenggat waktu.',
    appliedInModules: 'Waiting List Tahap · Persediaan Bahan · Permintaan Hold Supervisor',
  },
  {
    tokenName: '--error',
    category: 'STATUS_SEMANTIK',
    categoryLabel: 'Token Semantik Operasional',
    title: 'Merah Kritis Rework & Penguncian Keamanan',
    lightValue: '#DC2626',
    darkValue: '#EF4444',
    swatchHex: '#EF4444',
    persuasiveNarrative:
      'Token merah kritis hanya muncul ketika sistem mendeteksi kondisi yang wajib segera ditangani seperti penolakan pemeriksaan yang masuk jalur rework keterlambatan SLA atau temuan anomali biaya.',
    appliedInModules: 'Jalur Rework QC · Deteksi Anomali Finansial · Alert Keterlambatan SLA',
  },
  {
    tokenName: '--info & --accent-purple',
    category: 'STATUS_SEMANTIK',
    categoryLabel: 'Token Semantik Operasional',
    title: 'Biru Telemetri Cloud & Ungu Kecerdasan AI',
    lightValue: '#0369A1 / #6D28D9',
    darkValue: '#38BDF8 / #A78BFA',
    swatchHex: '#38BDF8',
    persuasiveNarrative:
      'Token biru informasi dan ungu kecerdasan membedakan aliran data infrastruktur cloud serta hasil analisis empat mesin AI dari transaksi biasa sehingga pengguna selalu mengetahui asal sumber informasi.',
    appliedInModules: 'Marketing AI Agent · Sintesis AI Arsitektur · AI Shoe Assessment POS',
  },
  {
    tokenName: '--font-sans & --font-mono-num',
    category: 'TIPOGRAFI_PRESISI',
    categoryLabel: 'Tipografi & Angka Tabular',
    title: 'Pasangan Poppins Geometris & JetBrains Mono Tabular',
    lightValue: 'Poppins 600-800 / JetBrains Mono',
    darkValue: 'tabular-nums / line-height 1.65',
    swatchHex: '#93A4B3',
    persuasiveNarrative:
      'Tipografi antarmuka memadukan kejelasan huruf Poppins untuk judul dan narasi bersama JetBrains Mono berfitur tabular numerals untuk seluruh nominal rupiah persentase margin nomor antrean dan revisi database agar titik desimal selalu sejajar lurus vertikal tanpa guncangan tata letak.',
    appliedInModules: 'Laporan Laba Rugi · Kalkulator Kasir POS · Nomor Slot FIFO · Timer SLA',
  },
  {
    tokenName: '--radius-card & --space-grid',
    category: 'GEOMETRI_SPASI',
    categoryLabel: 'Geometri & Ritme Spasi',
    title: 'Radius Sudut 12px dan Kepadatan Grid Ergonomis',
    lightValue: '12px (0.75rem) / Gap 12px-16px',
    darkValue: 'Touch Target Min 36px-42px',
    swatchHex: '#3E5263',
    persuasiveNarrative:
      'Standar geometri menggunakan sudut membulat dua belas piksel yang konsisten serta tinggi tombol sentuh minimal tiga puluh enam hingga empat puluh dua piksel agar interaksi layar sentuh maupun desktop tetap cepat dan akurat.',
    appliedInModules: 'Layar Sentuh Teknisi · Navigasi Bawah Mobile · Baris Tabel Data Padat',
  },
];

export const MODULE_SYSTEM_INFO_CATALOG: Record<string, ModuleSystemInfoEntry> = {
  dashboard: {
    id: 'dashboard',
    screenId: 'dashboard',
    title: 'Beranda Operasional',
    categoryLabel: 'Modul Operasional',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Ringkasan status order aktif antrean kerja pemeriksaan QC dan pintasan cepat harian',
    featureFunctionNarrative:
      'Halaman Beranda berfungsi sebagai pusat pantau cepat begitu staf membuka aplikasi. Pengguna dapat langsung melihat jumlah sepatu yang siap dikerjakan tugas yang sedang berjalan jumlah sepatu menunggu pemeriksaan QC peringatan keterlambatan tenggat waktu serta pintasan langsung ke layar yang paling sering dipakai sesuai peran akun masing masing.',
    featureWorkflowNarrative:
      'Seluruh angka ringkasan pada halaman ini diperbarui otomatis setiap kali kasir membuat order baru teknisi mengambil atau menyelesaikan tahap pengerjaan maupun petugas QC menyetujui hasil kerja sehingga tim tidak perlu menghitung ulang secara manual.',
    keyFeatures: ['Ringkasan Beban Produksi', 'Peringatan Tenggat & Rework', 'Pintasan Cepat Sesuai Peran', 'Pembaruan Data Langsung'],
    flowStepOrder: 1,
  },
  orders: {
    id: 'orders',
    screenId: 'orders',
    title: 'Order & Kasir POS',
    categoryLabel: 'Modul Kasir & Pelanggan',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Pencatatan order baru unggah foto awal analisis kondisi sepatu AI pembayaran dan cetak nota',
    featureFunctionNarrative:
      'Halaman Order dan POS digunakan kasir atau Owner untuk menerima sepatu masuk dari pelanggan reguler maupun mitra B2B. Di dalam halaman ini tersedia fitur pencarian pelanggan lama atau pendaftaran baru penambahan lebih dari satu pasang sepatu dalam satu nota pemilihan layanan katalog pengisian estimasi selesai pengunggahan foto kondisi awal analisis kerusakan berbantuan AI Vision serta pencatatan pembayaran DP maupun lunas.',
    featureWorkflowNarrative:
      'Saat tombol simpan order ditekan sistem langsung mengunci pengiriman agar tidak terjadi input ganda memotong atau mencatat poin loyalitas membuat nota siap cetak dan kirim WhatsApp lalu memecah setiap sepatu otomatis ke dalam antrean FIFO sesuai jenis layanannya.',
    keyFeatures: ['Form Order Multi-Sepatu', 'Foto Awal & AI Assessment', 'Proteksi Anti Input Ganda', 'Pembayaran DP/Lunas & Cetak Nota'],
    flowStepOrder: 2,
  },
  production_queue: {
    id: 'production_queue',
    screenId: 'production_queue',
    title: 'Antrean FIFO',
    categoryLabel: 'Modul Operasional',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Pengambilan tugas kerja oleh teknisi pada jendela 5 pasang sepatu aktif per jalur layanan',
    featureFunctionNarrative:
      'Halaman Antrean FIFO menampilkan daftar tahapan pengerjaan sepatu yang sudah terbuka dan siap diklaim oleh teknisi terpisah dalam lima jalur layanan yaitu Reglue Deep Clean Repaint Unyellowing dan Swap Sole. Teknisi dapat menyaring jalur layanan memeriksa detail kerusakan serta foto awal sepatu lalu menekan tombol ambil tugas untuk mulai bekerja.',
    featureWorkflowNarrative:
      'Sistem membatasi maksimal lima pasang sepatu terbuka pada tiap jalur layanan agar urutan pengerjaan tetap adil mengikuti waktu masuk dan secara otomatis mengunci tahap kedua atau ketiga hingga tahap sebelumnya dinyatakan lulus oleh petugas QC.',
    keyFeatures: ['Filter 5 Jalur Layanan', 'Jendela Aktif Maksimal 5 Pasang', 'Klaim Tugas Teknisi', 'Penguncian Tahap Berurutan'],
    flowStepOrder: 3,
  },
  waiting_list: {
    id: 'waiting_list',
    screenId: 'waiting_list',
    title: 'Waiting List Tahap',
    categoryLabel: 'Modul Operasional',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Pemantauan antrean sepatu urutan keenam dan seterusnya yang menunggu slot produksi terbuka',
    featureFunctionNarrative:
      'Halaman Waiting List Tahap berfungsi untuk memantau seluruh pasangan sepatu yang sudah masuk order namun masih mengantre di belakang lima pasang sepatu aktif pada masing masing jalur layanan. Staf dapat melihat posisi urutan nomor order jenis layanan dan batas waktu pengambilan setiap sepatu.',
    featureWorkflowNarrative:
      'Begitu salah satu sepatu di antrean aktif selesai melewati seluruh tahapan atau ditahan sementara oleh supervisor sistem secara otomatis menaikkan sepatu urutan teratas dari daftar tunggu ini ke halaman Antrean FIFO.',
    keyFeatures: ['Daftar Antrean Urutan 6+', 'Filter per Jenis Layanan', 'Pantau Tenggat Waktu', 'Promosi Otomatis ke FIFO'],
    flowStepOrder: 4,
  },
  tasks: {
    id: 'tasks',
    screenId: 'tasks',
    title: 'Daftar Tugas Kerja',
    categoryLabel: 'Modul Operasional',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Ruang kerja teknisi untuk memulai tahap unggah foto bukti kerja dan kirim ke meja QC',
    featureFunctionNarrative:
      'Halaman Daftar Tugas Kerja menampilkan khusus pekerjaan yang sedang dipegang oleh teknisi yang sedang masuk. Di layar ini teknisi dapat memulai pengerjaan membaca catatan kerusakan dari kasir atau catatan perbaikan dari QC mengunggah foto kondisi sebelum proses dan sesudah pengerjaan menulis catatan teknis lalu mengajukan hasil kerja untuk diperiksa QC.',
    featureWorkflowNarrative:
      'Sistem secara otomatis mengecek kelengkapan foto wajib dan batas maksimal tugas aktif per teknisi sebelum tombol ajukan pemeriksaan QC dapat dikirim sehingga dokumentasi pengerjaan selalu lengkap dan rapi.',
    keyFeatures: ['Daftar Tugas Pribadi Teknisi', 'Unggah Foto Before/Proses/After', 'Catatan Pengerjaan & Rework', 'Ajukan Pemeriksaan QC'],
    flowStepOrder: 5,
  },
  production_control_center: {
    id: 'production_control_center',
    screenId: 'production_control_center',
    title: 'Production Control Center',
    categoryLabel: 'Modul Kendali Supervisor',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Kendali supervisor untuk menahan order hold memindahkan teknisi reassign dan atur prioritas antrean',
    featureFunctionNarrative:
      'Halaman Production Control Center menyediakan fitur kendali lapangan bagi Owner dan Admin ketika terjadi kondisi khusus di bengkel. Fitur utamanya meliputi menyetujui atau menerapkan penahanan order hold melepas hold saat kendala selesai memindahkan tugas dari satu teknisi ke teknisi lain serta mengubah urutan prioritas antrean secara terkendali.',
    featureWorkflowNarrative:
      'Ketika sebuah sepatu ditahan melalui fitur hold slot antrean aktifnya langsung dibebaskan agar sepatu pelanggan berikutnya bisa segera naik dari daftar tunggu sementara setiap perubahan prioritas atau pemindahan teknisi tercatat lengkap dengan alasan dan nama pelaku.',
    keyFeatures: ['Hold & Lepas Hold Order', 'Pindah Tugas Antar Teknisi', 'Override Prioritas Antrean', 'Riwayat Audit Supervisor'],
    flowStepOrder: 6,
  },
  qc: {
    id: 'qc',
    screenId: 'qc',
    title: 'QC Inspection',
    categoryLabel: 'Modul Pemeriksaan Mutu',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Pemeriksaan foto hasil kerja persetujuan lulus tahap atau pengembalian perbaikan rework',
    featureFunctionNarrative:
      'Halaman QC Inspection digunakan oleh petugas Quality Control Admin atau Owner untuk memeriksa hasil kerja teknisi yang telah selesai. Petugas dapat membandingkan foto awal dengan foto hasil akhir memeriksa daftar periksa kualitas lalu memilih tombol Lulus QC atau Tolak untuk Rework disertai catatan bagian yang harus diperbaiki.',
    featureWorkflowNarrative:
      'Saat tombol Lulus ditekan sistem langsung membuka tahap berikutnya atau menandai sepatu siap diambil sekaligus otomatis mencatat hak upah teknisi sebesar dua puluh ribu rupiah. Jika ditolak tugas langsung kembali ke daftar kerja teknisi bersangkutan tanpa menambah catatan upah ganda.',
    keyFeatures: ['Perbandingan Foto Awal & Hasil', 'Tombol Lulus QC Otomatis Upah', 'Tolak ke Jalur Rework & Alasan', 'Statistik Tingkat Lulus Pertama'],
    flowStepOrder: 7,
  },
  finance: {
    id: 'finance',
    screenId: 'finance',
    title: 'Keuangan & Upah',
    categoryLabel: 'Modul Keuangan & Upah',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Pemantauan rincian upah teknisi Rp20.000 per tahap lulus QC serta pencatatan pencairan pembayaran',
    featureFunctionNarrative:
      'Halaman Keuangan dan Upah memudahkan teknisi memantau riwayat upah dari setiap sepatu yang telah lulus pemeriksaan QC sekaligus memudahkan Admin dan Owner mencatat pencairan upah yang sudah dibayarkan lengkap dengan tanggal metode pembayaran dan unggahan foto bukti transfer.',
    featureWorkflowNarrative:
      'Hak upah muncul secara otomatis begitu tahap dinyatakan lulus di halaman QC Inspection sehingga tidak perlu pencatatan ulang dan total saldo upah belum dibayar serta sudah dibayar langsung terhitung otomatis.',
    keyFeatures: ['Buku Besar Upah Rp20.000/Tahap', 'Filter Status Belum & Sudah Bayar', 'Proses Pencairan & Bukti Transfer', 'Riwayat Upah Pribadi Teknisi'],
    flowStepOrder: 8,
  },
  payroll_summary: {
    id: 'payroll_summary',
    screenId: 'payroll_summary',
    title: 'Ringkasan Payroll',
    categoryLabel: 'Modul Laporan & Payroll',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Rekapitulasi total upah seluruh teknisi per periode serta cetak slip pembayaran upah',
    featureFunctionNarrative:
      'Halaman Ringkasan Payroll merangkum jumlah tahap selesai nominal upah belum dibayar dan nominal yang sudah dicairkan untuk setiap teknisi dalam rentang tanggal yang dipilih. Pengelola dapat meninjau rincian per anggota tim lalu mencetak slip upah secara rapi untuk dokumentasi pembayaran.',
    featureWorkflowNarrative:
      'Seluruh angka rekapitulasi ditarik langsung dari catatan upah yang telah lulus QC dan dapat disesuaikan atau dibayar secara berkelompok tanpa risiko selisih hitung manual.',
    keyFeatures: ['Rekap Upah per Teknisi', 'Filter Rentang Tanggal Payroll', 'Cetak Slip Pembayaran Resmi', 'Pelunasan Upah Terstruktur'],
    flowStepOrder: 9,
  },
  customers: {
    id: 'customers',
    screenId: 'customers',
    title: 'Database Customer',
    categoryLabel: 'Modul Kasir & Pelanggan',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Pencarian data pelanggan riwayat seluruh transaksi nomor WhatsApp serta status poin loyalitas',
    featureFunctionNarrative:
      'Halaman Database Customer berfungsi untuk mengelola daftar seluruh pelanggan yang pernah datang ke bengkel. Staf dapat mencari pelanggan berdasarkan nama atau nomor telepon memperbarui data kontak melihat riwayat order terdahulu memeriksa total belanja serta melihat jumlah poin dan tingkat member loyalitas mereka.',
    featureWorkflowNarrative:
      'Setiap kali order baru dibuat di kasir POS data pelanggan otomatis tersimpan atau terhubung ke profil yang sudah ada sehingga riwayat kunjungan dan akumulasi poin selalu terjaga tanpa duplikasi akun.',
    keyFeatures: ['Pencarian Cepat Nama & Telepon', 'Riwayat Order Lengkap Pelanggan', 'Saldo Poin & Tier Member', 'Edit Profil & Catatan Pelanggan'],
    flowStepOrder: 10,
  },
  partners: {
    id: 'partners',
    screenId: 'partners',
    title: 'Mitra B2B / Reseller',
    categoryLabel: 'Modul Kasir & Pelanggan',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Pendaftaran mitra reseller atau toko rekanan pengaturan tarif khusus dan pantau volume order mitra',
    featureFunctionNarrative:
      'Halaman Mitra B2B digunakan untuk mencatat dan mengelola data rekanan seperti toko sepatu komunitas olahraga maupun agen reseller yang rutin mengirimkan sepatu. Pengelola dapat menambahkan kontak mitra mengatur skema potongan harga atau harga khusus mitra serta memantau total jumlah pasang sepatu yang telah masuk dari tiap mitra.',
    featureWorkflowNarrative:
      'Mitra yang terdaftar di halaman ini langsung muncul sebagai pilihan saat kasir membuat order di POS sehingga pencatatan sumber order dan penerapan tarif rekanan berjalan otomatis.',
    keyFeatures: ['Daftar Profil Mitra & Reseller', 'Pengaturan Diskon/Tarif Mitra', 'Pelacakan Volume Order B2B', 'Integrasi Langsung ke POS'],
    flowStepOrder: 11,
  },
  pos_printer_wa: {
    id: 'pos_printer_wa',
    screenId: 'pos_printer_wa',
    title: 'Printer & WhatsApp',
    categoryLabel: 'Modul Kasir & Pelanggan',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Koneksi printer struk termal Bluetooth atau USB uji cetak dan pengaturan templat nota WhatsApp',
    featureFunctionNarrative:
      'Halaman Printer dan WhatsApp menyediakan fitur untuk menyambungkan printer struk termal kasir melalui Bluetooth atau kabel USB mengatur judul alamat serta catatan kaki pada struk kertas melakukan uji cetak langsung serta menyusun format pesan nota yang akan dikirim ke WhatsApp pelanggan.',
    featureWorkflowNarrative:
      'Pengaturan printer dan templat pesan yang disimpan di halaman ini langsung dipakai setiap kali kasir menekan tombol cetak struk atau kirim nota WhatsApp setelah menyelesaikan transaksi di halaman Order.',
    keyFeatures: ['Koneksi Printer Bluetooth & USB', 'Uji Cetak Struk Termal', 'Kustomisasi Header & Footer Nota', 'Templat Pesan WhatsApp Otomatis'],
    flowStepOrder: 12,
  },
  services: {
    id: 'services',
    screenId: 'services',
    title: 'Master Layanan & Katalog',
    categoryLabel: 'Modul Katalog, Stok & Tim',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Pengaturan daftar layanan harga jual standar estimasi biaya bahan dan urutan tahapan kerja',
    featureFunctionNarrative:
      'Halaman Master Layanan dan Katalog digunakan Admin dan Owner untuk menambah mengubah mengaktifkan atau menonaktifkan jenis layanan sepatu beserta tarif standar estimasi biaya bahan baku dan susunan tahapan pengerjaan yang harus dilalui teknisi.',
    featureWorkflowNarrative:
      'Setiap perubahan harga atau daftar layanan di halaman ini langsung tampil pada menu pilihan layanan di kasir POS untuk order baru tanpa mengubah harga order lama yang sudah tercatat sebelumnya.',
    keyFeatures: ['Tambah & Edit Katalog Layanan', 'Atur Harga POS & HPP Bahan', 'Susun Urutan Tahap Kerja', 'Aktif/Nonaktif Item Layanan'],
    flowStepOrder: 13,
  },
  inventory: {
    id: 'inventory',
    screenId: 'inventory',
    title: 'Persediaan Bahan',
    categoryLabel: 'Modul Katalog, Stok & Tim',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Pencatatan stok lem cat dan cairan pembersih mutasi masuk keluar serta peringatan stok menipis',
    featureFunctionNarrative:
      'Halaman Persediaan Bahan berfungsi untuk mencatat seluruh stok bahan baku bengkel seperti lem struktural cairan pembersih cat khusus dan perlengkapan kerja. Pengelola dapat menambahkan item bahan baru mencatat pembelian stok masuk mencatat pemakaian stok keluar serta menentukan batas minimum pengingat belanja ulang.',
    featureWorkflowNarrative:
      'Ketika jumlah stok suatu bahan turun menyentuh atau di bawah batas minimum sistem otomatis menampilkan lencana peringatan jumlah bahan yang perlu dibeli ulang pada bilah navigasi samping.',
    keyFeatures: ['Daftar Stok & Harga Beli Bahan', 'Catat Stok Masuk & Pemakaian', 'Batas Minimum Peringatan Belanja', 'Riwayat Mutasi Persediaan'],
    flowStepOrder: 14,
  },
  technicians: {
    id: 'technicians',
    screenId: 'technicians',
    title: 'Tim Teknisi',
    categoryLabel: 'Modul Katalog, Stok & Tim',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Pengelolaan profil anggota tim peran akses kode slot batas tugas aktif dan status keaktifan',
    featureFunctionNarrative:
      'Halaman Tim Teknisi digunakan Owner dan Admin untuk mengelola daftar staf bengkel termasuk menambahkan anggota atau undangan email baru mengatur peran akses menetapkan kode slot menentukan batas maksimal pekerjaan aktif bersamaan serta memantau ringkasan jumlah pengerjaan setiap teknisi.',
    featureWorkflowNarrative:
      'Perubahan status aktif batas beban kerja atau undangan akun staf pada halaman ini langsung berlaku pada hak login aplikasi serta aturan pengambilan tugas di Antrean FIFO.',
    keyFeatures: ['Tambah & Undang Akun Staf', 'Atur Peran & Batas Tugas Aktif', 'Pantau Beban Kerja per Teknisi', 'Aktifkan/Nonaktifkan Anggota'],
    flowStepOrder: 15,
  },
  owner_financial_center: {
    id: 'owner_financial_center',
    screenId: 'owner_financial_center',
    title: 'Owner Command Center',
    categoryLabel: 'Modul Khusus Owner',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Pusat analisis laba rugi akrual arus kas kapasitas bengkel pelanggan AI Advisor dan Marketing AI',
    featureFunctionNarrative:
      'Halaman Owner Command Center menghimpun delapan ruang kerja strategis khusus pemilik usaha dalam satu layar lengkap dengan filter periode waktu fleksibel dari harian hingga tahunan. Owner dapat memeriksa laporan laba rugi mencatat biaya operasional OPEX memantau arus kas menilai skor teknisi menjalankan penasihat AI mengunduh laporan CSV hingga mengelola Marketing AI Agent.',
    featureWorkflowNarrative:
      'Setiap kali Owner mengganti periode analisis di bagian atas seluruh grafik metrik keuangan kapasitas produksi dan laporan di kedelapan tab otomatis dihitung ulang secara serentak tanpa duplikasi data.',
    keyFeatures: ['Filter Periode Harian–Tahunan', '8 Tab Analitik & Marketing AI', 'Kunci Snapshot Laba Rugi', 'Ekspor Laporan Cetak & CSV'],
    flowStepOrder: 16,
  },
  owner_marketing: {
    id: 'owner_marketing',
    screenId: 'owner_marketing',
    title: 'Marketing AI Intelligence Agent',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Riset pasar berbantuan AI analisis 4-lapis rekomendasi prioritas ICE kampanye dan uji eksperimen',
    featureFunctionNarrative:
      'Modul Marketing AI Agent menyediakan dua belas sub-menu pemasaran untuk membantu Owner meriset tren pasar memahami segmen pelanggan menyusun rekomendasi strategi berperingkat ICE merencanakan kampanye konten hingga melacak hasil eksperimen promosi berdasarkan data transaksi nyata.',
    featureWorkflowNarrative:
      'Owner cukup menentukan topik riset lalu menekan tombol jalankan riset AI agar sistem menggabungkan data internal bengkel bersama sumber web publik yang aman lalu menyajikan rekomendasi yang hanya berjalan setelah disetujui Owner.',
    keyFeatures: ['12 Sub-Menu Pemasaran Terpadu', 'Riset Pasar AI & Sumber Web', 'Rekomendasi Prioritas ICE', 'Persetujuan Kampanye oleh Owner'],
    flowStepOrder: 17,
  },
  reports: {
    id: 'reports',
    screenId: 'reports',
    title: 'Laporan Operasional',
    categoryLabel: 'Modul Laporan & Arsip',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Laporan harian dan periodik jumlah order pasang sepatu layanan terlaris serta ketepatan waktu selesai',
    featureFunctionNarrative:
      'Halaman Laporan Operasional menyajikan tabel rekap kinerja bengkel mulai dari jumlah order masuk total sepatu selesai perbandingan jenis layanan yang paling diminati tingkat ketepatan waktu pengerjaan hingga catatan jumlah rework sesuai rentang tanggal pilihan.',
    featureWorkflowNarrative:
      'Pengelola dapat menyaring periode laporan secara langsung dan menekan tombol cetak atau unduh data untuk bahan evaluasi rutin operasional bengkel.',
    keyFeatures: ['Rekap Order & Sepatu Selesai', 'Distribusi Jenis Layanan', 'Tingkat Ketepatan Waktu & Rework', 'Cetak & Unduh Laporan'],
    flowStepOrder: 18,
  },
  archive: {
    id: 'archive',
    screenId: 'archive',
    title: 'Arsip & Reset Bulanan',
    categoryLabel: 'Modul Laporan & Arsip',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Pengarsipan order selesai agar layar antrean tetap bersih sambil menyimpan riwayat transaksi utuh',
    featureFunctionNarrative:
      'Halaman Arsip dan Reset Bulanan berfungsi untuk memindahkan order yang sudah selesai dan diambil pelanggan dari tampilan antrean aktif ke dalam daftar arsip serta melihat kembali data arsip lama kapan pun diperlukan untuk pengecekan riwayat.',
    featureWorkflowNarrative:
      'Proses pengarsipan tidak menghapus catatan transaksi maupun histori keuangan sehingga layar kerja harian menjadi lebih ringan sementara seluruh data lama tetap aman tersimpan dan dapat dibuka kembali.',
    keyFeatures: ['Arsipkan Order Sudah Selesai', 'Telusuri Riwayat Order Lama', 'Penutupan Siklus Bulanan Aman', 'Riwayat Keuangan Tetap Utuh'],
    flowStepOrder: 19,
  },
  uwsae_audit: {
    id: 'uwsae_audit',
    screenId: 'uwsae_audit',
    title: 'UWSAE Audit Engine',
    categoryLabel: 'Modul Audit & Sistem',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Pemeriksaan otomatis kecocokan data antrean tahapan QC dan catatan upah untuk mendeteksi kejanggalan',
    featureFunctionNarrative:
      'Halaman UWSAE Audit Engine menyediakan tombol pemeriksaan menyeluruh untuk memverifikasi apakah seluruh data order status sepatu urutan tahapan antrean FIFO hasil pemeriksaan QC dan catatan upah teknisi berada dalam kondisi sinkron tanpa selisih.',
    featureWorkflowNarrative:
      'Ketika pemindaian dijalankan sistem langsung menampilkan daftar status kelulusan setiap aturan pemeriksaan beserta rincian temuan apabila ada data yang perlu ditindaklanjuti.',
    keyFeatures: ['Pemindaian Integritas Data', 'Cek Kecocokan Antrean & QC', 'Cek Konsistensi Upah Teknisi', 'Laporan Hasil Audit Otomatis'],
    flowStepOrder: 20,
  },
  system_architecture: {
    id: 'system_architecture',
    screenId: 'system_architecture',
    title: 'Workflow & Arsitektur Sistem',
    categoryLabel: 'Modul Audit & Sistem',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Diagram visual alur kerja aplikasi standar tampilan direktori fitur modul dan riset arsitektur AI',
    featureFunctionNarrative:
      'Halaman Workflow dan Arsitektur Sistem menyajikan dokumentasi interaktif cara kerja keseluruhan aplikasi melalui lima sub-modul yaitu ERD Sistem Bisnis dalam bahasa sederhana untuk anak kecil, Diagram Visual Arsitektur Modern, Katalog Design Token, Direktori Fungsi Tiap Modul, serta Sintesis Riset Arsitektur berbantuan AI.',
    featureWorkflowNarrative:
      'Pengguna dapat mengklik setiap kotak pada ERD maupun diagram untuk membaca penjelasan sederhana, mengikuti alur perjalanan sepatu, maupun menekan tombol riset ulang AI untuk menyusun ringkasan arsitektur terbaru.',
    keyFeatures: ['ERD Bisnis Bahasa Sederhana', 'Diagram Interaktif 4 Lapis', 'Direktori Fungsi Semua Modul', 'Katalog Standar Visual'],
    flowStepOrder: 21,
  },
  audit_profile: {
    id: 'audit_profile',
    screenId: 'audit_profile',
    title: 'Akun, Tema & Audit',
    categoryLabel: 'Modul Audit & Sistem',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Pengaturan profil sesi tema terang atau gelap serta fitur sinkronisasi dan backup database untuk semua peran',
    featureFunctionNarrative:
      'Halaman Akun Tema dan Audit memberi kontrol kepada seluruh pengguna baik Owner Admin QC maupun Teknisi untuk mengganti tema layar memeriksa informasi akun yang sedang aktif melihat log aktivitas penting serta menjalankan sinkronisasi pencadangan atau pemulihan database.',
    featureWorkflowNarrative:
      'Melalui fitur sinkronisasi di halaman ini setiap peran dapat menghubungkan cadangan Google Drive menyimpan salinan cadangan JSON secara mandiri maupun menarik pembaruan data terbaru agar database di semua perangkat selalu utuh dan sama.',
    keyFeatures: ['Ganti Tema Terang/Gelap/Sistem', 'Sinkronisasi & Backup Semua Peran', 'Ekspor & Pulihkan Cadangan JSON', 'Log Aktivitas & Keamanan Akun'],
    flowStepOrder: 22,
  },
  sop_library: {
    id: 'sop_library',
    screenId: 'sop_library',
    title: 'SOP Perusahaan (Google Drive)',
    categoryLabel: 'Modul Standar Operasional (Semua Role)',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional & Standar Kerja',
    featureSummaryHeading:
      'Perpustakaan SOP perusahaan berbasis Google Drive yang dapat ditambah, diubah judul maupun tautannya, dihapus, dan dibaca langsung oleh semua peran',
    featureFunctionNarrative:
      'Halaman SOP Perusahaan menjadi pusat panduan kerja bagi seluruh anggota tim mulai dari Owner, Admin Kasir, QC Inspector, hingga Teknisi. Setiap pengguna yang aktif dapat menambahkan dokumen SOP baru dengan menempelkan tautan Google Drive, Google Docs, Google Sheets, Google Slides, atau mengunggah file lokal langsung ke Google Drive, lalu mengedit judul, kode, versi, kategori, maupun menghapus dokumen yang sudah tidak berlaku.',
    featureWorkflowNarrative:
      'Seluruh daftar SOP langsung tampil rapi berdasarkan kategori dan target peran serta dapat dibaca di tempat melalui pratinjau Google Drive tanpa harus meninggalkan aplikasi. Setiap penambahan, perubahan, atau penghapusan langsung tersimpan ke database utama, cadangan lokal, dan sinkronisasi cloud lengkap dengan catatan audit.',
    keyFeatures: [
      'Akses Penuh Semua Role (Baca, Tambah, Edit & Hapus)',
      'Validasi Link Google Drive, Docs, Sheets, Slides & Folder',
      'Upload File Langsung ke Google Drive dari Aplikasi',
      'Pratinjau Dokumen Inline & Filter Kategori / Peran',
    ],
    flowStepOrder: 23,
  },
};

export const SUB_MODULE_SYSTEM_INFO_CATALOG: Record<string, ModuleSystemInfoEntry> = {
  // Sub-modules inside SystemArchitectureScreen
  arch_sub_modern_diagram: {
    id: 'arch_sub_modern_diagram',
    parentModuleTitle: 'Workflow & Arsitektur Sistem',
    title: 'Sub-Modul 1 · Diagram Visual Arsitektur Modern',
    categoryLabel: 'Sub-Modul Arsitektur',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Peta interaktif empat lapisan sistem dari antarmuka hingga penyimpanan database',
    featureFunctionNarrative:
      'Sub-modul ini menampilkan diagram visual interaktif yang menggambarkan hubungan antara antarmuka layar daftar modul operasional mesin antrean serta penyimpanan data. Pengguna dapat mengklik setiap simpul diagram untuk melihat ringkasan fungsi serta langsung berpindah ke modul terkait.',
    featureWorkflowNarrative:
      'Setiap kotak simpul terhubung dengan panel detail di bagian bawah diagram dan dilengkapi tombol pintas buka modul untuk navigasi satu klik.',
    keyFeatures: ['Klik Simpul Detail Interaktif', 'Peta 4 Lapis Sistem', 'Pintasan Buka Modul Langsung'],
    flowStepOrder: 1,
  },
  arch_sub_design_tokens: {
    id: 'arch_sub_design_tokens',
    parentModuleTitle: 'Workflow & Arsitektur Sistem',
    title: 'Sub-Modul 2 · Design Token & Identitas Visual',
    categoryLabel: 'Sub-Modul Standar Visual',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Panduan lengkap palet warna tipografi angka spasi dan warna status tampilan aplikasi',
    featureFunctionNarrative:
      'Sub-modul ini menyajikan daftar resmi warna utama warna latar warna status huruf angka tabular dan standar spasi yang dipakai di seluruh layar aplikasi beserta filter kategori untuk memudahkan peninjauan standar tampilan.',
    featureWorkflowNarrative:
      'Pengguna dapat memfilter sepuluh kelompok token berdasarkan kategori identitas utama permukaan status operasional tipografi maupun geometri spasi.',
    keyFeatures: ['Filter 5 Kategori Visual', 'Pratinjau Warna Mode Terang & Gelap', 'Daftar Area Penerapan'],
    flowStepOrder: 2,
  },
  arch_sub_module_catalog: {
    id: 'arch_sub_module_catalog',
    parentModuleTitle: 'Workflow & Arsitektur Sistem',
    title: 'Sub-Modul 3 · Direktori Fungsi Tiap Modul & Sub-Modul',
    categoryLabel: 'Sub-Modul Direktori Fitur',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Pencarian dan daftar lengkap fungsi fitur pada seluruh modul utama dan sub-modul aplikasi',
    featureFunctionNarrative:
      'Sub-modul ini menghimpun penjelasan praktis fungsi fitur untuk seluruh dua puluh dua modul utama dan seluruh sub-modul di dalam web agar staf baru maupun pengelola dapat memahami kegunaan tiap menu dengan cepat.',
    featureWorkflowNarrative:
      'Dilengkapi kolom pencarian kata kunci tombol saring kategori domain serta tombol buka modul langsung pada setiap kartu.',
    keyFeatures: ['Pencarian Cepat Nama Fitur', 'Filter Kategori Modul', 'Tombol Pintas Buka Modul'],
    flowStepOrder: 3,
  },
  arch_sub_ai_synthesis: {
    id: 'arch_sub_ai_synthesis',
    parentModuleTitle: 'Workflow & Arsitektur Sistem',
    title: 'Sub-Modul 4 · Sintesis AI & Riset Multi Sumber',
    categoryLabel: 'Sub-Modul Riset AI',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Ringkasan arsitektur otomatis oleh AI berdasarkan kondisi data aplikasi terkini',
    featureFunctionNarrative:
      'Sub-modul ini memungkinkan pengguna memilih fokus topik analisis lalu menjalankan riset AI untuk menghasilkan uraian paragraf yang menjelaskan kondisi antrean penyimpanan dan fitur web saat ini lengkap dengan daftar tautan referensi.',
    featureWorkflowNarrative:
      'Pengguna dapat mengganti empat tombol fokus analisis dan menekan tombol riset ulang kapan saja untuk memperbarui narasi beserta daftar rujukan teknisnya.',
    keyFeatures: ['4 Pilihan Fokus Analisis AI', 'Tombol Riset Ulang Langsung', 'Daftar Tautan Referensi Teknis'],
    flowStepOrder: 4,
  },
  arch_sub_business_erd: {
    id: 'arch_sub_business_erd',
    parentModuleTitle: 'Workflow & Arsitektur Sistem',
    title: 'Sub-Modul · ERD Sistem Bisnis (Bahasa Sederhana untuk Anak Kecil)',
    categoryLabel: 'Sub-Modul Logika Bisnis',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Logika Bisnis & Data',
    featureSummaryHeading: 'Peta hubungan data bisnis bengkel sepatu (Tamu, Nota, Sepatu, Tugas, Teknisi, QC, Upah & Untung) dalam bahasa yang mudah dipahami anak kecil',
    featureFunctionNarrative:
      'Sub-modul ini menerjemahkan struktur data dan logika bisnis bengkel ReShoes ke dalam perumpamaan sehari-hari yang sederhana sehingga siapa saja—bahkan anak kecil—langsung paham hubungan 1 ke Banyak antara Tamu, Kartu Nota, Resep Layanan, Pasangan Sepatu, Kotak Tugas Antrean 5 Terdepan, Teknisi, Pemeriksa Rapi (QC), Celengan Upah, serta Lemari Bahan & Dompet Toko.',
    featureWorkflowNarrative:
      'Klik tombol langkah perjalanan 1 pasang sepatu untuk menyorot jalur hubungannya di peta, atau klik kotak tabel mana saja untuk membaca cerita sederhana, isi catatan, aturan main, serta tombol pintas menuju modul terkait.',
    keyFeatures: ['Peta ERD Interaktif 9 Kotak', 'Cerita Sederhana Bahasa Anak', 'Simulasi Perjalanan 1 Sepatu', '5 Aturan Main Bengkel'],
    flowStepOrder: 0,
  },

  // Sub-modules inside OwnerFinancialCenterScreen
  owner_sub_overview: {
    id: 'owner_sub_overview',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 1 · Executive Overview',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Ringkasan pendapatan laba kontribusi arus kas titik impas dan capaian target bulanan',
    featureFunctionNarrative:
      'Tab Executive Overview menampilkan kartu ringkasan angka utama bisnis grafik tren pendapatan serta perbandingan pencapaian aktual terhadap target bulanan yang telah ditetapkan Owner. Tersedia juga tombol ubah target dan pintasan menuju tab detail lain.',
    featureWorkflowNarrative:
      'Angka pendapatan dan laba pada tab ini langsung membandingkan periode aktif dengan periode sebelumnya sehingga pertumbuhan atau penurunan kinerja terlihat seketika.',
    keyFeatures: ['Kartu KPI Keuangan Utama', 'Grafik Tren & Target Bulanan', 'Ringkasan BEP & Arus Kas', 'Tombol Edit Target Owner'],
    flowStepOrder: 5,
  },
  owner_sub_financial: {
    id: 'owner_sub_financial',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 2 · Financial Intelligence',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Pencatatan biaya OPEX rekening kas anggaran bulanan titik impas dan deteksi anomali biaya',
    featureFunctionNarrative:
      'Tab Financial Intelligence menyediakan fitur untuk mencatat pengeluaran operasional harian beserta foto struk mengelola saldo rekening kas dan bank menyusun anggaran per kategori melihat perhitungan titik impas BEP serta memindai anomali pengeluaran tidak wajar.',
    featureWorkflowNarrative:
      'Pengeluaran OPEX yang disetujui langsung masuk ke perhitungan laba rugi periode berjalan sementara mutasi kas otomatis memperbarui saldo akhir tiap rekening.',
    keyFeatures: ['Catat OPEX & Unggah Struk', 'Buku Kas Multi-Rekening', 'Anggaran vs Realisasi', 'Proyeksi Arus Kas & Deteksi Anomali'],
    flowStepOrder: 6,
  },
  owner_sub_operational: {
    id: 'owner_sub_operational',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 3 · Operational Intelligence',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional Produksi',
    featureSummaryHeading: 'Analisis kapasitas jam kerja rapor skor teknisi ketepatan janji waktu dan efisiensi bahan',
    featureFunctionNarrative:
      'Tab Operational Intelligence membantu Owner memantau tingkat penggunaan kapasitas kerja bengkel melihat peringkat skor performa tiap teknisi mengevaluasi ketepatan waktu penyelesaian order serta membandingkan pemakaian biaya bahan terhadap standar.',
    featureWorkflowNarrative:
      'Skor teknisi dihitung otomatis berdasarkan bobot produktivitas kelulusan QC pertama ketepatan waktu dan pengendalian rework yang dapat disesuaikan di tab Pengaturan Owner.',
    keyFeatures: ['Analisis Kapasitas Bengkel', 'Rapor Skor Kinerja Teknisi', 'Pemantauan Ketepatan SLA', 'Evaluasi Efisiensi Bahan'],
    flowStepOrder: 7,
  },
  owner_sub_customer: {
    id: 'owner_sub_customer',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 4 · Customer & Loyalty',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'KASIR_CRM',
    domainLabel: 'Order, Kasir & CRM',
    featureSummaryHeading: 'Peringkat pelanggan paling bernilai CLV tingkat repeat order penggunaan poin dan ulasan pelanggan',
    featureFunctionNarrative:
      'Tab Customer dan Loyalty menampilkan daftar pelanggan dengan kontribusi belanja tertinggi analisis seberapa sering pelanggan kembali mencatat umpan balik kepuasan layanan serta memantau performa program poin loyalitas dan rujukan teman.',
    featureWorkflowNarrative:
      'Data dihitung otomatis dari riwayat transaksi pelanggan yang telah terbayar dan dapat langsung diunduh ke berkas CSV untuk tindak lanjut promosi.',
    keyFeatures: ['Peringkat Customer Lifetime Value', 'Rasio Repeat Order Pelanggan', 'Pantau Poin & Rujukan', 'Ringkasan Umpan Balik Layanan'],
    flowStepOrder: 8,
  },
  owner_sub_ai: {
    id: 'owner_sub_ai',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 5 · AI Intelligence',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Penasihat bisnis AI interaktif prediksi beban permintaan minggu depan dan evaluasi foto sepatu AI',
    featureFunctionNarrative:
      'Tab AI Intelligence menyediakan fitur tanya jawab serta ringkasan narasi keuangan dari AI Advisor grafik prediksi perkiraan jumlah order di minggu mendatang dan daftar hasil taksiran kondisi sepatu dari fitur AI Vision di kasir untuk ditinjau Owner.',
    featureWorkflowNarrative:
      'Saat Owner meminta analisis atau mengajukan pertanyaan sistem mengirimkan ringkasan angka periode aktif ke layanan AI untuk menghasilkan saran tindakan praktis dalam bahasa Indonesia.',
    keyFeatures: ['AI Business Advisor Interaktif', 'Prediksi Permintaan Order', 'Tinjau Hasil AI Shoe Assessment', 'Ringkasan Narasi Keuangan AI'],
    flowStepOrder: 9,
  },
  owner_sub_reports: {
    id: 'owner_sub_reports',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 6 · Executive Reports & CSV',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Pratinjau cetak dokumen laporan resmi dan unduhan berkas CSV keuangan serta operasional',
    featureFunctionNarrative:
      'Tab Executive Reports dan CSV memudahkan Owner mencetak berbagai dokumen laporan resmi seperti Laba Rugi Akrual Arus Kas Titik Impas Rincian OPEX serta Rapor Teknisi sekaligus mengunduh data mentahnya dalam format CSV yang siap dibuka di Excel.',
    featureWorkflowNarrative:
      'Setiap tombol cetak membuka jendela pratinjau dokumen siap print sementara tombol unduh CSV langsung menghasilkan file tabel terstruktur sesuai periode yang sedang dipilih.',
    keyFeatures: ['Cetak Laporan Laba Rugi & Kas', 'Unduh CSV Arus Kas & BEP', 'Unduh CSV Anggaran & CLV', 'Unduh Laporan Harian CSV'],
    flowStepOrder: 10,
  },
  owner_sub_settings: {
    id: 'owner_sub_settings',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 7 · Pengaturan Owner',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan & BI',
    featureSummaryHeading: 'Atur target omzet jam kerja bengkel aturan poin loyalitas bobot skor teknisi dan kunci periode',
    featureFunctionNarrative:
      'Tab Pengaturan Owner berisi seluruh formulir pengaturan bisnis bagi pemilik usaha mulai dari target omzet dan margin bulanan jumlah jam serta hari kerja bengkel nominal rupiah per poin loyalitas bobot penilaian kinerja teknisi hingga tombol kunci snapshot laba rugi akhir bulan.',
    featureWorkflowNarrative:
      'Begitu tombol simpan ditekan perubahan aturan langsung aktif pada perhitungan di seluruh tab Owner Command Center dan transaksi POS berikutnya.',
    keyFeatures: ['Target Omzet & Margin Bulanan', 'Parameter Kapasitas Jam Kerja', 'Aturan Poin & Tier Loyalitas', 'Kunci Snapshot Periode P&L'],
    flowStepOrder: 11,
  },
  owner_sub_marketing: {
    id: 'owner_sub_marketing',
    parentModuleTitle: 'Owner Command Center',
    title: 'Sub-Modul 8 · Marketing AI Agent',
    categoryLabel: 'Sub-Modul Owner Command Center',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pusat riset pemasaran AI 12 sub-menu untuk analisis pasar strategi retensi dan kampanye',
    featureFunctionNarrative:
      'Tab Marketing AI Agent menampung dua belas sub-menu lengkap mulai dari riset AI analisis pasar lokal wawasan pelanggan pemetaan pesaing penyusunan rekomendasi prioritas ICE hingga perencanaan kampanye dan eksperimen promosi.',
    featureWorkflowNarrative:
      'Owner dapat berpindah antar dua belas sub-menu pemasaran menyaring periode data menjalankan riset baru serta menyetujui atau menolak setiap rekomendasi kampanye dari satu tempat.',
    keyFeatures: ['12 Sub-Menu Pemasaran AI', 'Riset Pasar & Analisis 4-Lapis', 'Persetujuan Rekomendasi ICE', 'Kelola Kampanye & Eksperimen'],
    flowStepOrder: 12,
  },

  // 12 Sub-modules inside Marketing AI Intelligence Agent
  mkt_sub_OVERVIEW: {
    id: 'mkt_sub_OVERVIEW',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 1 · Overview',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Ringkasan cepat akuisisi pelanggan baru repeat order dan tombol pindai peluang pemasaran',
    featureFunctionNarrative:
      'Halaman Overview Marketing menampilkan indikator utama kesehatan pemasaran seperti jumlah pelanggan baru tingkat kunjungan ulang layanan terlaris serta tombol pindai pemicu otomatis untuk mendeteksi peluang promosi yang perlu segera ditindaklanjuti.',
    featureWorkflowNarrative:
      'Ketika tombol pindai pemicu ditekan sistem membaca tren order periode terpilih dan memunculkan rekomendasi awal yang relevan.',
    keyFeatures: ['Ringkasan Pelanggan Baru & Repeat', 'Pindai Pemicu Peluang Otomatis', 'Pintasan Laporan Riset Terbaru'],
    flowStepOrder: 13,
  },
  mkt_sub_RESEARCH_CENTER: {
    id: 'mkt_sub_RESEARCH_CENTER',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 2 · AI Research',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Formulir jalankan riset topik pemasaran AI dengan pilihan pencarian sumber web publik',
    featureFunctionNarrative:
      'Halaman AI Research menyediakan kolom pengisian topik riset kata kunci pencarian jenis riset serta pilihan sertakan pencarian web. Owner dapat menjalankan riset baru kapan saja dan melihat riwayat seluruh pekerjaan riset yang pernah dilakukan.',
    featureWorkflowNarrative:
      'Setelah riset selesai dijalankan sistem otomatis menyimpan laporan baru memperbarui daftar wawasan rekomendasi serta mengarahkan tampilan ke hasil analisis lengkap.',
    keyFeatures: ['Form Topik & Kata Kunci Riset', 'Opsi Gabung Pencarian Web', 'Riwayat Job Riset Tersimpan'],
    flowStepOrder: 14,
  },
  mkt_sub_MARKET_INTELLIGENCE: {
    id: 'mkt_sub_MARKET_INTELLIGENCE',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 3 · Market Intel',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Peta tren permintaan pasar lokal musim ramai dan peluang pertumbuhan layanan',
    featureFunctionNarrative:
      'Halaman Market Intel menyajikan rangkuman temuan tren pasar lokal perubahan minat pelanggan terhadap jenis layanan tertentu serta peluang musiman yang berhasil dihimpun dari laporan riset.',
    featureWorkflowNarrative:
      'Setiap poin wawasan pasar dilengkapi label sumber data dan tingkat keyakinan agar Owner mudah menilai mana peluang yang paling kuat.',
    keyFeatures: ['Temuan Tren Pasar Lokal', 'Peluang Musiman Layanan', 'Label Sumber & Keyakinan'],
    flowStepOrder: 15,
  },
  mkt_sub_CUSTOMER_INSIGHTS: {
    id: 'mkt_sub_CUSTOMER_INSIGHTS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 4 · Customers',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pembagian segmen pelanggan setia pelanggan baru dan pelanggan yang lama tidak kembali',
    featureFunctionNarrative:
      'Halaman Customers pada Marketing Agent menampilkan pengelompokan pelanggan berdasarkan kebiasaan kunjungan serta nilai transaksi untuk membantu Owner menentukan siapa yang cocok diberi penawaran perawatan ulang.',
    featureWorkflowNarrative:
      'Data segmen ditarik langsung dari riwayat order asli bengkel sehingga daftar target retensi selalu sesuai kondisi nyata.',
    keyFeatures: ['Segmen Pelanggan Aktif & Pasif', 'Rata-Rata Nilai Order', 'Ide Penawaran Retensi'],
    flowStepOrder: 16,
  },
  mkt_sub_COMPETITOR_INTELLIGENCE: {
    id: 'mkt_sub_COMPETITOR_INTELLIGENCE',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 5 · Competitors',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Ringkasan peta pesaing perbandingan keunggulan layanan dan celah pasar yang bisa dimenangkan',
    featureFunctionNarrative:
      'Halaman Competitors merangkum perbandingan layanan yang umum ditawarkan pasar sekitar serta celah keunggulan yang bisa ditonjolkan dalam komunikasi promosi tanpa menebak data yang tidak tersedia.',
    featureWorkflowNarrative:
      'Temuan kompetitor diambil dari hasil riset sumber publik yang terverifikasi dan dipisahkan tegas dari data transaksi internal.',
    keyFeatures: ['Peta Keunggulan Layanan', 'Celah Diferensiasi Pasar', 'Berbasis Sumber Terverifikasi'],
    flowStepOrder: 17,
  },
  mkt_sub_ANALYSIS: {
    id: 'mkt_sub_ANALYSIS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 6 · Analysis 4-Layer',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pembaca laporan lengkap hasil riset AI yang memisahkan fakta internal fakta web dan kesimpulan',
    featureFunctionNarrative:
      'Halaman Analysis 4-Layer memungkinkan Owner memilih dan membaca laporan riset pemasaran secara utuh dalam paragraf bahasa Indonesia yang mengalir dengan pemisahan jelas antara fakta internal fakta web inferensi analisis dan rencana aksi.',
    featureWorkflowNarrative:
      'Owner dapat berpindah antar riwayat laporan riset yang pernah dibuat untuk membandingkan perkembangan temuan dari waktu ke waktu.',
    keyFeatures: ['Pemilih Riwayat Laporan Riset', 'Pemisahan Fakta vs Analisis', 'Narasi Strategi Siap Baca'],
    flowStepOrder: 18,
  },
  mkt_sub_RECOMMENDATIONS: {
    id: 'mkt_sub_RECOMMENDATIONS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 7 · Rekomendasi ICE',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Daftar usulan strategi berperingkat skor ICE lengkap dengan tombol setujui tunda atau tolak',
    featureFunctionNarrative:
      'Halaman Rekomendasi ICE menampilkan seluruh saran tindakan pemasaran yang diurutkan dari skor dampak keyakinan dan kemudahan tertinggi. Owner dapat menekan tombol Setujui Tunda atau Tolak untuk menentukan langkah mana yang akan dijalankan.',
    featureWorkflowNarrative:
      'Keputusan Owner langsung tersimpan ke riwayat persetujuan sehingga hanya strategi yang disetujui saja yang berlanjut menjadi kampanye.',
    keyFeatures: ['Peringkat Skor Impact-Confidence-Ease', 'Tombol Setujui / Tunda / Tolak', 'Catatan Alasan Keputusan Owner'],
    flowStepOrder: 19,
  },
  mkt_sub_CAMPAIGNS: {
    id: 'mkt_sub_CAMPAIGNS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 8 · Campaigns',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pembuatan dan pengelolaan daftar kampanye promosi pesan konten serta jadwal pelaksanaan',
    featureFunctionNarrative:
      'Halaman Campaigns menyediakan formulir untuk menambah mengubah dan memantau status kampanye pemasaran seperti nama kampanye saluran publikasi pesan utama target pelanggan serta status persetujuan hingga selesai.',
    featureWorkflowNarrative:
      'Seluruh rencana kampanye tersimpan rapi dan dapat diperbarui statusnya dari draf menunggu persetujuan berjalan hingga selesai.',
    keyFeatures: ['Buat & Edit Rencana Kampanye', 'Atur Saluran & Pesan Konten', 'Pelacakan Status Kampanye'],
    flowStepOrder: 20,
  },
  mkt_sub_EXPERIMENTS: {
    id: 'mkt_sub_EXPERIMENTS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 9 · Experiments',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pencatatan uji coba promo skala kecil hipotesis target hasil dan kesimpulan berhasil atau tidak',
    featureFunctionNarrative:
      'Halaman Experiments digunakan untuk mencatat eksperimen pemasaran sebelum diterapkan secara luas mulai dari ide yang diuji ukuran keberhasilan hasil angka awal dan akhir hingga keputusan apakah ide tersebut layak dilanjutkan.',
    featureWorkflowNarrative:
      'Owner dapat menambahkan eksperimen baru dan memperbarui hasil akhirnya kapan saja sebagai catatan pembelajaran pemasaran.',
    keyFeatures: ['Catat Hipotesis Uji Coba', 'Bandingkan Hasil Awal & Akhir', 'Status Keputusan Eksperimen'],
    flowStepOrder: 21,
  },
  mkt_sub_KPI: {
    id: 'mkt_sub_KPI',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 10 · KPI Funnel',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading: 'Pemantauan angka konversi pelanggan baru menjadi pelanggan berulang dan kontribusi tiap layanan',
    featureFunctionNarrative:
      'Halaman KPI Funnel menampilkan angka performa corong pemasaran seperti total pelanggan baru persentase pelanggan yang datang kembali rata rata belanja per order serta porsi kontribusi pendapatan tiap layanan.',
    featureWorkflowNarrative:
      'Seluruh metrik dihitung otomatis dari transaksi aktual pada periode filter yang sedang aktif di bagian atas halaman Marketing.',
    keyFeatures: ['Rasio Konversi Repeat Order', 'Rata-Rata Nilai Transaksi', 'Kontribusi Pendapatan per Layanan'],
    flowStepOrder: 22,
  },
  mkt_sub_SOURCES: {
    id: 'mkt_sub_SOURCES',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 11 · Sources URL',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Daftar tautan sumber referensi web beserta tombol cek ketersediaan halaman secara aman',
    featureFunctionNarrative:
      'Halaman Sources URL menampilkan seluruh tautan situs web yang menjadi rujukan dalam riset pemasaran AI lengkap dengan tombol verifikasi untuk memastikan alamat web tersebut aktif dan aman diakses.',
    featureWorkflowNarrative:
      'Saat tombol verifikasi ditekan sistem mengecek status respons alamat publik secara aman sambil memblokir alamat jaringan internal.',
    keyFeatures: ['Daftar Tautan Referensi Riset', 'Tombol Uji Akses URL Aman', 'Status Keterjangkauan Sumber'],
    flowStepOrder: 23,
  },
  mkt_sub_SETTINGS: {
    id: 'mkt_sub_SETTINGS',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 12 · Settings & Logs',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'INFRASTRUKTUR',
    domainLabel: 'Infrastruktur & SSOT',
    featureSummaryHeading: 'Pengaturan aturan kerja agen pemasaran AI batas persetujuan Owner dan riwayat log aktivitas',
    featureFunctionNarrative:
      'Halaman Settings dan Logs memungkinkan Owner mengatur preferensi kerja Marketing AI Agent seperti wilayah fokus riset aturan persetujuan wajib serta meninjau catatan riwayat seluruh aksi yang dijalankan oleh agen.',
    featureWorkflowNarrative:
      'Setiap perubahan pengaturan langsung disimpan ke database dan setiap eksekusi riset atau perubahan rekomendasi otomatis tercatat dalam daftar log.',
    keyFeatures: ['Atur Wilayah & Guardrail Agen', 'Wajib Persetujuan Owner', 'Riwayat Log Aktivitas Agen'],
    flowStepOrder: 24,
  },
  mkt_sub_ECONOMIC_FRAMEWORK: {
    id: 'mkt_sub_ECONOMIC_FRAMEWORK',
    parentModuleTitle: 'Marketing AI Intelligence Agent',
    title: 'Sub-Modul Marketing 13 · Riset Ekonomi & Framework 7P',
    categoryLabel: 'Sub-Modul Marketing AI Agent',
    domainCode: 'AI_MARKETING',
    domainLabel: 'AI & Marketing',
    featureSummaryHeading:
      'Riset ekonomi makro yang dihubungkan ke data bisnis aktual lengkap dengan strategic insight framework 7P STP SWOT TOWS AIDA serta visualisasi AI',
    featureFunctionNarrative:
      'Halaman Riset Ekonomi dan Framework 7P memungkinkan Owner menjalankan riset khusus kondisi ekonomi makro maupun regional lalu mengaitkannya langsung dengan angka transaksi margin serta kapasitas bengkel ReShoes saat ini. Fitur ini menghasilkan rekomendasi strategic insight evaluasi 7P Marketing Mix analisis STP SWOT TOWS perjalanan pelanggan AIDA serta grafik diagram dan infografis buatan AI yang bisa diunduh dalam format SVG maupun PNG resolusi tinggi.',
    featureWorkflowNarrative:
      'Owner memilih wilayah dan fokus indikator ekonomi kemudian menekan tombol jalankan riset AI agar sistem menelusuri sumber web publik membaca telemetri bisnis terbaru menyusun laporan lengkap ke database dan memungkinkan pembuatan visual infografis tambahan kapan saja.',
    keyFeatures: [
      'Riset Ekonomi Makro & Regional Berbasis Web',
      'Korelasi Indikator Ekonomi ke Data Bisnis Aktual',
      'Audit 7P Marketing Mix dengan Radar Chart',
      'Framework STP, SWOT/TOWS & Funnel AIDA',
      'Generator Diagram, Chart & Infografis AI Siap Unduh',
    ],
    flowStepOrder: 25,
  },
  absensi_saya: {
    id: 'absensi_saya',
    screenId: 'absensi_saya',
    title: 'Absensi Saya & GPS Check-In',
    categoryLabel: 'HRIS & Kehadiran Staf',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional',
    featureSummaryHeading: 'Absen masuk berbasis GPS live, absen pulang opsional, pengajuan izin/cuti, koreksi, dan riwayat keberatan denda pribadi',
    featureFunctionNarrative:
      'Halaman Absensi Saya memudahkan teknisi, admin, dan QC melakukan absen masuk secara langsung dari perangkat sambil memverifikasi koordinat GPS terhadap radius bengkel ReShoes, melihat kalender 7-warna bulanan, mengajukan izin/sakit/cuti maupun koreksi lupa absen, dan meninjau atau mengajukan keberatan denda tanpa pernah memotong komisi kerja per pasang.',
    featureWorkflowNarrative:
      'Saat menekan ABSEN MASUK, browser atau aplikasi APK membaca koordinat GPS, server menghitung jarak Haversine & keterlambatan sesuai shift aktif, lalu mencatat log lokasi secara aman. Absen pulang bersifat opsional sehingga tidak ada hukuman alpa jika lupa absen pulang.',
    keyFeatures: [
      'Live GPS Check-In & Deteksi Radius Otomatis',
      'Absen Pulang Opsional (Tanpa Salah Alpa)',
      'Kalender 7-Warna & Pengajuan Izin/Cuti/Koreksi',
      'Transparansi Denda & Ajukan Keberatan',
    ],
    flowStepOrder: 26,
  },
  hr_management: {
    id: 'hr_management',
    screenId: 'hr_management',
    title: 'HRIS, Absensi & GPS Center',
    categoryLabel: 'Manajemen SDM & Disiplin',
    domainCode: 'OPERASIONAL',
    domainLabel: 'Operasional',
    featureSummaryHeading: 'Pusat kontrol kehadiran tim, monitoring GPS anti-manipulasi, shift kerja, approval izin/koreksi, denda, dan kunci bulan',
    featureFunctionNarrative:
      'Halaman HRIS & Absensi Center menyatukan monitoring absensi harian seluruh tim, peta sebaran check-in GPS dan deteksi anomali (Mock Location, di luar radius, akurasi rendah), kalender 7-warna lintas staf, manajemen shift & hari libur, alur verifikasi izin/cuti/koreksi, kontrol denda keterlambatan yang terpisah total dari payroll komisi, serta penutupan buku bulanan.',
    featureWorkflowNarrative:
      'Owner dan Admin memantau absensi harian, memverifikasi check-in berstatus Perlu Review atau Potensi Alpa, menyetujui izin/koreksi, lalu Owner dapat menyesuaikan, membebaskan, atau mencatat setoran denda ke Kas Dapur sebelum mengunci rekap bulanan.',
    keyFeatures: [
      'Dashboard Kedisiplinan & Kalender 7-Warna Tim',
      'GPS Monitoring, Radius Plot & Anti-Fake GPS',
      'Denda Terpisah Total dari Payroll Komisi Teknisi',
      'Tutup & Kunci Bulan dengan Validasi Zero-Pending',
    ],
    flowStepOrder: 27,
  },
  kas_dapur: {
    id: 'kas_dapur',
    screenId: 'kas_dapur',
    title: 'Kas Dapur & Kas Internal',
    categoryLabel: 'Keuangan Internal & Pantry',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan',
    featureSummaryHeading: 'Buku kas internal terpisah dari omzet order untuk kebutuhan pantry/harian workshop, pengajuan belanja, reversal, dan rekonsiliasi fisik',
    featureFunctionNarrative:
      'Modul Kas Dapur mengelola saldo internal workshop yang berasal dari setoran modal Owner dan alokasi denda absensi terverifikasi. Setiap pengeluaran dan pengajuan belanja diawasi plafon transaksi/harian/bulanan, wajib foto struk di atas batas nominal, serta dilindungi buku besar anti-hapus (immutable ledger) yang hanya mendukung jurnal koreksi/reversal oleh Owner.',
    featureWorkflowNarrative:
      'Saldo dihitung otomatis dari Saldo Awal + Pemasukan - Pengeluaran. Pengajuan belanja berstatus PENDING tidak memotong saldo sampai disetujui. Pada akhir bulan Owner/Admin melakukan rekonsiliasi kas fisik vs sistem dan mengunci periode.',
    keyFeatures: [
      'Ledger Anti-Hapus (Hanya Koreksi Reversal)',
      'Limit Per Transaksi, Harian & Bulanan + Bukti Foto',
      'Alur Pengajuan & Approval Belanja Tanpa Memotong Saldo Awal',
      'Rekonsiliasi Kas Fisik & Kunci Periode Bulanan',
    ],
    flowStepOrder: 28,
  },
  report_center: {
    id: 'report_center',
    screenId: 'report_center',
    title: 'Pusat Ekspor Laporan (PDF/Excel/CSV)',
    categoryLabel: 'Pelaporan & Audit',
    domainCode: 'KEUANGAN_BI',
    domainLabel: 'Keuangan',
    featureSummaryHeading: 'Ekspor satu klik untuk laporan absensi, GPS, denda, buku Kas Dapur, rekonsiliasi, dan audit aktivitas dalam format PDF, Excel, & CSV',
    featureFunctionNarrative:
      'Report Center menyediakan 5 paket laporan siap cetak dan olah ulang untuk Owner maupun Admin: Rekap Absensi Bulanan & Disiplin Teknisi, Log Absensi Harian & Verifikasi GPS, Daftar Denda & Setoran ke Kas Dapur, Buku Kas Dapur & Rekonsiliasi, serta Log Audit Aktivitas Sistem.',
    featureWorkflowNarrative:
      'Pilih periode bulan yang diinginkan lalu unduh langsung dalam format PDF multi-halaman, Excel Multi-Sheet (.xls), atau CSV UTF-8 tanpa membuka popup eksternal.',
    keyFeatures: [
      'PDF Laporan Multi-Halaman Siap Cetak',
      'Excel (.xls) Multi-Sheet Terstruktur',
      'CSV UTF-8 (BOM) Siap Olah Spreadsheet',
      'Cakupan HRIS, GPS, Denda, Kas Dapur & Audit',
    ],
    flowStepOrder: 29,
  },
};

export function getModuleSystemInfo(screenId: AppScreenId): ModuleSystemInfoEntry {
  return (
    MODULE_SYSTEM_INFO_CATALOG[screenId] ?? {
      id: screenId,
      screenId,
      title: 'Modul Operasional',
      categoryLabel: 'Modul Sistem',
      domainCode: 'OPERASIONAL',
      domainLabel: 'Operasional',
      featureSummaryHeading: 'Layanan operasional terpadu yang terhubung otomatis dengan penyimpanan data aplikasi',
      featureFunctionNarrative:
        'Halaman ini menyediakan fitur operasional yang terhubung langsung dengan modul lainnya agar pencatatan pekerjaan dan laporan tetap konsisten.',
      featureWorkflowNarrative:
        'Setiap perubahan yang disimpan pada halaman ini langsung tersinkron ke server dan cadangan database otomatis.',
      keyFeatures: ['Sinkronisasi Data Otomatis', 'Akses Sesuai Peran'],
      flowStepOrder: 99,
    }
  );
}
