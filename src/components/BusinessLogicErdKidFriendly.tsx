import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Coins,
  Footprints,
  KeyRound,
  Lock,
  Package,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { useReShoes } from '../store/ReShoesContext';
import { AppScreenId } from '../types/models';
import { CheckMorph } from './InteractiveUiEffects';

export interface KidErdEntity {
  id: string;
  orderNumber: number;
  title: string;
  kidAnalogy: string;
  realTableLabel: string;
  shortDesc: string;
  kidStory: string;
  fields: string[];
  connections: string[];
  rules: string[];
  targetScreen: AppScreenId;
  targetScreenLabel: string;
  accentHex: string;
  x: number;
  y: number;
  width: number;
  height: number;
  iconKey:
    | 'customer'
    | 'order'
    | 'recipe'
    | 'shoe'
    | 'task'
    | 'tech'
    | 'qc'
    | 'piggybank'
    | 'wallet';
}

interface KidErdRelation {
  id: string;
  fromId: string;
  toId: string;
  fromCardinality: '1' | 'Banyak';
  toCardinality: '1' | 'Banyak';
  label: string;
  kidMeaning: string;
  pathD: string;
  labelX: number;
  labelY: number;
  accentHex: string;
}

interface JourneyStep {
  id: string;
  stepNum: number;
  label: string;
  story: string;
  highlightedEntities: string[];
  highlightedRelations: string[];
  focusEntityId: string;
}

const KID_ERD_ENTITIES: KidErdEntity[] = [
  {
    id: 'pelanggan',
    orderNumber: 1,
    title: 'Tamu & Toko Mitra',
    kidAnalogy: 'Kakak Pembawa Sepatu',
    realTableLabel: 'Pelanggan & Partner B2B',
    shortDesc: 'Orang atau toko teman yang menitipkan sepatu',
    kidStory:
      'Bayangkan ada tamu datang ke bengkel sambil membawa sepatu kesayangannya yang kotor atau lepas lemnya. Di sini kita mencatat namanya, nomor WhatsApp supaya bisa dikabari kalau sudah selesai, dan mengumpulkan bintang poin kalau sering datang.',
    fields: [
      'Nama tamu atau nama toko mitra',
      'Nomor WhatsApp untuk kirim kabar & struk',
      'Poin bintang pelanggan setia',
    ],
    connections: [
      '1 Tamu bisa membawa Banyak Nota Pesanan (kalau datang berkali-kali).',
    ],
    rules: [
      'Data tamu disimpan rapi agar saat datang lagi tidak perlu tanya nomor WhatsApp dari nol.',
      'Mitra toko B2B bisa menitipkan banyak sepatu sekaligus dengan catatan khusus.',
    ],
    targetScreen: 'customers',
    targetScreenLabel: 'Lihat Data Pelanggan',
    accentHex: '#38BDF8',
    x: 30,
    y: 44,
    width: 240,
    height: 110,
    iconKey: 'customer',
  },
  {
    id: 'nota_order',
    orderNumber: 2,
    title: 'Kartu Nota Pesanan',
    kidAnalogy: 'Kertas Tiket Penitipan',
    realTableLabel: 'Order Kasir (POS)',
    shortDesc: 'Catat jumlah sepatu, janji selesai & bayar',
    kidStory:
      'Begitu tamu menyerahkan sepatu di meja kasir, kakak kasir menulis Kertas Tiket Nota. Di tiket ini tertulis nomor urut nota, tanggal janji sepatu harus siap, dan berapa uang yang sudah dibayar (DP atau langsung lunas).',
    fields: [
      'Nomor Nota unik (supaya tidak tertukar)',
      'Janji tanggal selesai & catatan tamu',
      'Uang muka (DP), sisa tagihan, atau Lunas',
    ],
    connections: [
      'Banyak Kartu Nota bisa dimiliki oleh 1 Tamu.',
      '1 Kartu Nota bisa berisi Banyak Pasang Sepatu sekaligus.',
    ],
    rules: [
      'Sekali klik simpan, sistem menjaga agar satu nota tidak tercetak ganda (anti double input).',
      'Dari nota ini, kasir bisa langsung cetak struk dan kirim pesan WhatsApp ke tamu.',
    ],
    targetScreen: 'orders',
    targetScreenLabel: 'Buka Kasir & Order',
    accentHex: '#F5C744',
    x: 330,
    y: 44,
    width: 250,
    height: 110,
    iconKey: 'order',
  },
  {
    id: 'resep_layanan',
    orderNumber: 3,
    title: 'Buku Resep Layanan',
    kidAnalogy: 'Buku Panduan Perawatan',
    realTableLabel: 'Master Layanan & Tahapan',
    shortDesc: '5 jalur perawatan & urutan langkah kerjanya',
    kidStory:
      'Sama seperti membuat kue butuh buku resep, merawat sepatu juga punya Buku Resep! Ada 5 jalur resep: Lem Ulang (Reglue), Cuci Bersih (Deep Clean), Cat Ulang (Repaint), Putihkan Sol (Unyellowing), dan Ganti Sol (Swap Sole).',
    fields: [
      'Nama 5 jalur layanan spesialis bengkel',
      'Urutan langkah kerja (Langkah 1, Langkah 2, dst.)',
      'Harga layanan & perkiraan lem/sabun yang dipakai',
    ],
    connections: [
      '1 Buku Resep Layanan dipakai oleh Banyak Pasang Sepatu.',
    ],
    rules: [
      'Setiap layanan berjalan di jalurnya sendiri supaya antrean Cuci Sepatu tidak bikin macet antrean Lem Sepatu.',
      'Menentukan foto apa saja yang wajib diambil sebelum dan sesudah kerja.',
    ],
    targetScreen: 'services',
    targetScreenLabel: 'Lihat Daftar Layanan',
    accentHex: '#A78BFA',
    x: 640,
    y: 44,
    width: 245,
    height: 110,
    iconKey: 'recipe',
  },
  {
    id: 'sepatu',
    orderNumber: 4,
    title: 'Sepasang Sepatu',
    kidAnalogy: 'Pasien Sepatu Berstiker',
    realTableLabel: 'Unit Sepatu & Nomor Antrean',
    shortDesc: 'Tiap sepatu punya kode stiker & giliran antre',
    kidStory:
      'Kalau 1 tamu membawa 3 pasang sepatu dalam 1 Nota, masing-masing pasang sepatu diberi stiker kode sendiri agar tidak tertukar! Sepatu yang datang lebih dulu mendapat nomor antrean lebih depan.',
    fields: [
      'Stiker kode sepatu, merek, warna & foto awal',
      'Nomor antrean FIFO (siapa datang dulu, jalan dulu)',
      'Status: Mengantre, Dikerjakan, Ditahan (Hold), atau Selesai',
    ],
    connections: [
      'Banyak Pasang Sepatu masuk ke dalam 1 Kartu Nota.',
      '1 Pasang Sepatu dipecah menjadi Banyak Kotak Tugas sesuai langkah resepnya.',
    ],
    rules: [
      'Kalau sepatu harus menunggu jawaban tamu (Hold), sepatu diparkir sementara agar sepatu di belakangnya tetap maju.',
      'Sepatu baru boleh dibawa pulang kalau semua langkahnya sudah selesai dan lulus cek rapi.',
    ],
    targetScreen: 'production_queue',
    targetScreenLabel: 'Lihat Antrean Produksi',
    accentHex: '#38BDF8',
    x: 330,
    y: 214,
    width: 250,
    height: 114,
    iconKey: 'shoe',
  },
  {
    id: 'kotak_tugas',
    orderNumber: 5,
    title: 'Kotak Tugas Antrean',
    kidAnalogy: 'Kartu Giliran & Kunci Tahap',
    realTableLabel: 'Work Assignment (FIFO 5 Slot)',
    shortDesc: '5 terdepan boleh diambil, tahap berikut dikunci',
    kidStory:
      'Setiap langkah perbaikan sepatu punya Kotak Tugas. Aturan mainnya pintar: hanya 5 sepatu paling depan per jalur yang kotaknya dibuka untuk dikerjakan, sisanya duduk rapi di ruang tunggu. Langkah 2 digembok sampai Langkah 1 beres—kecuali Owner membuka kuncinya!',
    fields: [
      'Urutan tahap (Tahap 1, Tahap 2...) & status gembok',
      'Foto Bukti Sebelum, Sedang Kerja & Sesudah',
      'Catatan buka kunci khusus oleh Owner (bila diperlukan)',
    ],
    connections: [
      'Banyak Kotak Tugas berasal dari 1 Pasang Sepatu.',
      '1 Kotak Tugas dikerjakan oleh 1 Kakak Teknisi & dicek oleh Kakak QC.',
    ],
    rules: [
      'Jendela FIFO 5 Pasang: maksimal 5 sepatu terdepan per jalur layanan aktif bersamaan.',
      'Kunci Berurutan: Tahap 2 terkunci sampai Tahap 1 lulus QC, tetapi Owner berhak membuka gembok antrean kapan saja jika kondisi mendesak.',
    ],
    targetScreen: 'production_control_center',
    targetScreenLabel: 'Buka Kendali Antrean',
    accentHex: '#F5C744',
    x: 640,
    y: 214,
    width: 245,
    height: 114,
    iconKey: 'task',
  },
  {
    id: 'teknisi',
    orderNumber: 6,
    title: 'Kakak Teknisi',
    kidAnalogy: 'Dokter Spesialis Sepatu',
    realTableLabel: 'Tim Teknisi Bengkel',
    shortDesc: 'Ambil tugas sesuai keahlian & unggah foto',
    kidStory:
      'Kakak Teknisi adalah ahli lem, cuci, dan cat sepatu. Mereka mengambil Kotak Tugas yang gemboknya sudah terbuka, memperbaikinya dengan sabar, lalu memotret hasilnya sebelum diserahkan ke Kakak Pemeriksa Rapi.',
    fields: [
      'Nama teknisi & keahlian khusus (Lem, Cuci, Cat)',
      'Batas tugas aktif (agar tidak kerja terburu-buru)',
      'Foto bukti hasil kerja yang dikirim ke meja QC',
    ],
    connections: [
      '1 Kakak Teknisi bisa mengambil Banyak Kotak Tugas secara bergantian.',
      '1 Kakak Teknisi punya Banyak catatan isi Celengan Upah.',
    ],
    rules: [
      'Teknisi hanya bisa mengambil tugas dari 5 antrean terdepan yang sudah terbuka gemboknya.',
      'Tidak boleh mengajukan cek rapi sebelum foto hasil kerja diunggah.',
    ],
    targetScreen: 'tasks',
    targetScreenLabel: 'Lihat Tugas Teknisi',
    accentHex: '#A78BFA',
    x: 945,
    y: 214,
    width: 225,
    height: 114,
    iconKey: 'tech',
  },
  {
    id: 'pemeriksa_qc',
    orderNumber: 7,
    title: 'Pemeriksa Rapi (QC)',
    kidAnalogy: 'Kakak Penilai Bintang Rapi',
    realTableLabel: 'Gerbang Quality Control',
    shortDesc: 'Cek hasil: Lulus rapi atau Ulangi (Rework)',
    kidStory:
      'Sebelum sepatu boleh lanjut atau pulang ke tamu, Kakak QC melihat hasil kerja dan foto awalnya. Kalau lem kuat dan bersih, QC menekan tombol Lulus! Kalau masih kurang rapi, tugas dikembalikan ke teknisi untuk diperbaiki lagi (Rework).',
    fields: [
      'Hasil cek: Lulus Rapi (Approved) atau Perbaiki Lagi (Rework)',
      'Catatan bagian mana yang masih perlu dirapikan',
      'Waktu pemeriksaan & nama petugas pemeriksa',
    ],
    connections: [
      '1 Kotak Tugas diperiksa oleh Kakak QC (bisa dicek ulang bila perlu Rework).',
      'Jika Lulus, QC langsung membuka gembok tahap berikutnya & mengisi Celengan Upah.',
    ],
    rules: [
      'Hanya tugas yang dinyatakan Lulus QC yang boleh membuka langkah selanjutnya.',
      'Jika diminta perbaiki ulang (Rework), catatan alasannya wajib diisi agar teknisi tahu bagian mana yang diperbaiki.',
    ],
    targetScreen: 'qc',
    targetScreenLabel: 'Buka Meja QC',
    accentHex: '#22C55E',
    x: 640,
    y: 394,
    width: 245,
    height: 114,
    iconKey: 'qc',
  },
  {
    id: 'celengan_upah',
    orderNumber: 8,
    title: 'Celengan Upah (Payroll)',
    kidAnalogy: 'Celengan Hadiah Kerja Bagus',
    realTableLabel: 'Upah Teknisi & Pencairan',
    shortDesc: 'Otomatis terisi saat tugas lulus QC (tidak dobel)',
    kidStory:
      'Setiap kali 1 tugas dinyatakan Lulus oleh Kakak QC, sistem otomatis menabung hadiah upah (misalnya Rp20.000) ke Celengan Upah Kakak Teknisi! Jika tugas tadi sempat diulang karena Rework, upahnya tetap dihitung 1 kali saja supaya adil.',
    fields: [
      'Nominal upah per tahap yang lulus QC',
      'Status: Menunggu, Disetujui, atau Sudah Diberikan (Lunas)',
      'Slip gaji & bukti transfer ke teknisi',
    ],
    connections: [
      '1 Kotak Tugas yang Lulus QC menghasilkan 1 catatan Celengan Upah.',
      'Banyak catatan Upah dikumpulkan untuk 1 Kakak Teknisi.',
    ],
    rules: [
      'Upah tidak pernah masuk sebelum Kakak QC menyatakan tugas Lulus.',
      'Aturan Anti-Dobel: walau ada perbaikan ulang (Rework), satu tahap hanya dibayar satu kali.',
    ],
    targetScreen: 'payroll_summary',
    targetScreenLabel: 'Lihat Ringkasan Upah',
    accentHex: '#F5C744',
    x: 945,
    y: 394,
    width: 225,
    height: 114,
    iconKey: 'piggybank',
  },
  {
    id: 'lemari_dompet',
    orderNumber: 9,
    title: 'Lemari Bahan & Dompet Toko',
    kidAnalogy: 'Lemari Lem/Sabun & Buku Untung',
    realTableLabel: 'Stok Bahan, OPEX & Laba Owner',
    shortDesc: 'Hitung lem terpakai, biaya toko & untung bersih',
    kidStory:
      'Lemari Bahan menghitung berapa lem, cat, dan sabun yang terpakai supaya tidak tiba-tiba habis. Dompet Toko mencatat uang bayar dari tamu dikurangi upah teknisi, harga bahan, dan biaya listrik/sewa. Sisanya itulah Uang Untung Bersih bengkel!',
    fields: [
      'Sisa stok lem, cat & sabun (peringatan kalau menipis)',
      'Catatan biaya harian: listrik, sewa, air & plastik',
      'Untung bersih toko (dihitung saat sepatu benar-benar lulus QC)',
    ],
    connections: [
      'Banyak Sepatu & Nota memakai bahan dari Lemari dan mengisi Dompet Toko.',
    ],
    rules: [
      'Uang DP dari tamu baru dihitung sebagai hasil kerja setelah sepatunya benar-benar selesai lulus QC.',
      'Laba Bersih = Pemasukan Sepatu Selesai − Bahan − Upah Teknisi − Biaya Listrik/Sewa.',
    ],
    targetScreen: 'finance',
    targetScreenLabel: 'Lihat Keuangan & Stok',
    accentHex: '#22C55E',
    x: 30,
    y: 394,
    width: 270,
    height: 114,
    iconKey: 'wallet',
  },
];

const KID_ERD_RELATIONS: KidErdRelation[] = [
  {
    id: 'rel_tamu_nota',
    fromId: 'pelanggan',
    toId: 'nota_order',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: '1 Tamu ──► Banyak Nota',
    kidMeaning: 'Satu tamu boleh datang berkali-kali dan punya banyak kertas nota pesanan.',
    pathD: 'M 270 99 L 330 99',
    labelX: 300,
    labelY: 85,
    accentHex: '#38BDF8',
  },
  {
    id: 'rel_nota_sepatu',
    fromId: 'nota_order',
    toId: 'sepatu',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: '1 Nota ──► Banyak Sepatu',
    kidMeaning: 'Satu kertas nota kasir bisa berisi satu atau banyak pasang sepatu sekaligus.',
    pathD: 'M 455 154 L 455 214',
    labelX: 455,
    labelY: 184,
    accentHex: '#F5C744',
  },
  {
    id: 'rel_resep_sepatu',
    fromId: 'resep_layanan',
    toId: 'sepatu',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: '1 Resep ──► Banyak Sepatu',
    kidMeaning: 'Satu resep layanan (misal Cuci Bersih atau Lem Ulang) dipakai untuk merawat banyak sepatu.',
    pathD: 'M 640 120 L 580 230',
    labelX: 605,
    labelY: 170,
    accentHex: '#A78BFA',
  },
  {
    id: 'rel_sepatu_tugas',
    fromId: 'sepatu',
    toId: 'kotak_tugas',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: '1 Sepatu ──► Banyak Tugas',
    kidMeaning: 'Satu pasang sepatu dibagi menjadi beberapa kotak tugas berurutan (Langkah 1, Langkah 2...).',
    pathD: 'M 580 271 L 640 271',
    labelX: 610,
    labelY: 256,
    accentHex: '#F5C744',
  },
  {
    id: 'rel_resep_tugas',
    fromId: 'resep_layanan',
    toId: 'kotak_tugas',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: 'Atur Urutan Langkah',
    kidMeaning: 'Buku resep menentukan jumlah langkah dan syarat foto pada setiap kotak tugas.',
    pathD: 'M 762 154 L 762 214',
    labelX: 762,
    labelY: 184,
    accentHex: '#A78BFA',
  },
  {
    id: 'rel_tugas_teknisi',
    fromId: 'kotak_tugas',
    toId: 'teknisi',
    fromCardinality: 'Banyak',
    toCardinality: '1',
    label: 'Banyak Tugas ◄── 1 Teknisi',
    kidMeaning: 'Satu kakak teknisi bisa mengambil dan mengerjakan banyak kotak tugas secara bergiliran.',
    pathD: 'M 885 271 L 945 271',
    labelX: 915,
    labelY: 256,
    accentHex: '#A78BFA',
  },
  {
    id: 'rel_tugas_qc',
    fromId: 'kotak_tugas',
    toId: 'pemeriksa_qc',
    fromCardinality: '1',
    toCardinality: '1',
    label: 'Diperiksa Rapi (QC)',
    kidMeaning: 'Setiap kotak tugas yang selesai dikerjakan wajib diperiksa oleh Kakak QC.',
    pathD: 'M 762 328 L 762 394',
    labelX: 762,
    labelY: 361,
    accentHex: '#22C55E',
  },
  {
    id: 'rel_qc_upah',
    fromId: 'pemeriksa_qc',
    toId: 'celengan_upah',
    fromCardinality: '1',
    toCardinality: '1',
    label: 'Lulus ──► 1 Upah Adil',
    kidMeaning: 'Jika Kakak QC menyatakan Lulus, 1 hadiah upah langsung masuk ke celengan (tanpa dobel).',
    pathD: 'M 885 451 L 945 451',
    labelX: 915,
    labelY: 436,
    accentHex: '#22C55E',
  },
  {
    id: 'rel_teknisi_upah',
    fromId: 'teknisi',
    toId: 'celengan_upah',
    fromCardinality: '1',
    toCardinality: 'Banyak',
    label: '1 Teknisi ──► Banyak Upah',
    kidMeaning: 'Semua hadiah upah dari tugas yang lulus terkumpul di celengan gaji kakak teknisi.',
    pathD: 'M 1058 328 L 1058 394',
    labelX: 1058,
    labelY: 361,
    accentHex: '#F5C744',
  },
  {
    id: 'rel_nota_dompet',
    fromId: 'nota_order',
    toId: 'lemari_dompet',
    fromCardinality: 'Banyak',
    toCardinality: '1',
    label: 'Uang Bayar & Bahan',
    kidMeaning: 'Uang dari nota tamu masuk ke Dompet Toko, sementara lem/sabun berkurang dari Lemari Bahan.',
    pathD: 'M 330 130 L 165 394',
    labelX: 230,
    labelY: 265,
    accentHex: '#38BDF8',
  },
  {
    id: 'rel_qc_dompet',
    fromId: 'pemeriksa_qc',
    toId: 'lemari_dompet',
    fromCardinality: 'Banyak',
    toCardinality: '1',
    label: 'Lulus QC ──► Untung Sah',
    kidMeaning: 'Saat sepatu lulus QC dan upah dihitung, laba bersih bengkel tercatat jujur di Dompet Toko.',
    pathD: 'M 640 451 L 300 451',
    labelX: 470,
    labelY: 436,
    accentHex: '#22C55E',
  },
];

const JOURNEY_STEPS: JourneyStep[] = [
  {
    id: 'ALL_MAP',
    stepNum: 0,
    label: 'Lihat Semua Peta',
    story:
      'Klik kotak mana saja di bawah ini untuk membaca cerita sederhana cara kerja bisnis bengkel sepatu ReShoes dari awal sampai akhir.',
    highlightedEntities: [],
    highlightedRelations: [],
    focusEntityId: 'nota_order',
  },
  {
    id: 'STEP_1',
    stepNum: 1,
    label: '1. Tamu Bawa Sepatu',
    story:
      'Tamu datang membawa sepatu ke kasir. Kakak kasir mencatat nama tamu, membuat 1 Kartu Nota, lalu memilih layanan dari Buku Resep.',
    highlightedEntities: ['pelanggan', 'nota_order', 'resep_layanan'],
    highlightedRelations: ['rel_tamu_nota'],
    focusEntityId: 'nota_order',
  },
  {
    id: 'STEP_2',
    stepNum: 2,
    label: '2. Bagi Stiker & Antre 5 Slot',
    story:
      'Setiap pasang sepatu diberi stiker kode lalu dipecah menjadi Kotak Tugas berurutan. Hanya 5 sepatu terdepan per layanan yang boleh jalan dulu!',
    highlightedEntities: ['nota_order', 'resep_layanan', 'sepatu', 'kotak_tugas'],
    highlightedRelations: ['rel_nota_sepatu', 'rel_resep_sepatu', 'rel_sepatu_tugas', 'rel_resep_tugas'],
    focusEntityId: 'kotak_tugas',
  },
  {
    id: 'STEP_3',
    stepNum: 3,
    label: '3. Kakak Teknisi Bekerja',
    story:
      'Kakak Teknisi mengambil Kotak Tugas yang tidak digembok, mengerjakan perbaikan sesuai langkah, lalu memotret hasil kerjanya.',
    highlightedEntities: ['kotak_tugas', 'teknisi'],
    highlightedRelations: ['rel_tugas_teknisi'],
    focusEntityId: 'teknisi',
  },
  {
    id: 'STEP_4',
    stepNum: 4,
    label: '4. Cek Rapi (QC)',
    story:
      'Kakak QC memeriksa apakah hasil kerja sudah rapi. Kalau Lulus, gembok langkah berikutnya terbuka; kalau kurang rapi, dikembalikan (Rework).',
    highlightedEntities: ['kotak_tugas', 'pemeriksa_qc'],
    highlightedRelations: ['rel_tugas_qc'],
    focusEntityId: 'pemeriksa_qc',
  },
  {
    id: 'STEP_5',
    stepNum: 5,
    label: '5. Isi Celengan Upah',
    story:
      'Setiap tugas yang dinyatakan Lulus QC otomatis mengisi Celengan Upah kakak teknisi satu kali saja (tidak pernah dobel walaupun sempat Rework).',
    highlightedEntities: ['teknisi', 'pemeriksa_qc', 'celengan_upah'],
    highlightedRelations: ['rel_qc_upah', 'rel_teknisi_upah'],
    focusEntityId: 'celengan_upah',
  },
  {
    id: 'STEP_6',
    stepNum: 6,
    label: '6. Hitung Stok & Untung Toko',
    story:
      'Setelah sepatu lulus QC, uang bayar dari tamu dikurangi harga lem/sabun, upah teknisi, dan biaya toko menjadi Uang Untung Bersih bengkel!',
    highlightedEntities: ['nota_order', 'pemeriksa_qc', 'lemari_dompet'],
    highlightedRelations: ['rel_nota_dompet', 'rel_qc_dompet'],
    focusEntityId: 'lemari_dompet',
  },
];

const renderEntityIcon = (iconKey: KidErdEntity['iconKey'], className: string) => {
  switch (iconKey) {
    case 'customer':
      return <Users className={className} />;
    case 'order':
      return <ClipboardList className={className} />;
    case 'recipe':
      return <BookOpen className={className} />;
    case 'shoe':
      return <Footprints className={className} />;
    case 'task':
      return <Lock className={className} />;
    case 'tech':
      return <Wrench className={className} />;
    case 'qc':
      return <UserCheck className={className} />;
    case 'piggybank':
      return <Coins className={className} />;
    case 'wallet':
      return <Package className={className} />;
  }
};

export const BusinessLogicErdKidFriendly: React.FC = () => {
  const { state, setCurrentScreen } = useReShoes();
  const [selectedEntityId, setSelectedEntityId] = useState<string>('kotak_tugas');
  const [activeJourneyId, setActiveJourneyId] = useState<string>('STEP_1');
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(true);

  useEffect(() => {
    if (!isAutoPlaying) return;
    const stepOrder = JOURNEY_STEPS.filter((j) => j.id !== 'ALL_MAP');
    const timer = window.setInterval(() => {
      setActiveJourneyId((prev) => {
        const idx = stepOrder.findIndex((s) => s.id === prev);
        const nextStep = stepOrder[(idx + 1) % stepOrder.length];
        setSelectedEntityId(nextStep.focusEntityId);
        return nextStep.id;
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying]);

  const activeJourney = useMemo(
    () => JOURNEY_STEPS.find((j) => j.id === activeJourneyId) ?? JOURNEY_STEPS[0],
    [activeJourneyId]
  );

  const selectedEntity = useMemo(
    () => KID_ERD_ENTITIES.find((e) => e.id === selectedEntityId) ?? KID_ERD_ENTITIES[0],
    [selectedEntityId]
  );

  const liveCountsByEntity = useMemo<Record<string, string>>(() => {
    const activeOrders = state.orders.filter((o) => !o.archived).length;
    const activeShoes = state.shoes.filter((s) => !s.archived).length;
    const activeTasks = state.assignments.filter((a) => !a.archived && a.status !== 'APPROVED').length;
    const activeTechs = state.technicians.filter((t) => t.active).length;
    const qcCount = state.qcInspections.length;
    const earningsCount = state.earnings.length;
    const inventoryCount = state.inventoryItems?.length ?? 0;

    return {
      pelanggan: `${state.customers.length} Tamu · ${state.partners.length} Mitra`,
      nota_order: `${activeOrders} Nota Aktif`,
      resep_layanan: `5 Jalur Layanan`,
      sepatu: `${activeShoes} Pasang Sepatu`,
      kotak_tugas: `${activeTasks} Tugas Berjalan`,
      teknisi: `${activeTechs} Kakak Teknisi`,
      pemeriksa_qc: `${qcCount} Kali Cek Rapi`,
      celengan_upah: `${earningsCount} Catatan Upah`,
      lemari_dompet: `${inventoryCount} Jenis Bahan`,
    };
  }, [
    state.assignments,
    state.customers.length,
    state.earnings.length,
    state.inventoryItems,
    state.orders,
    state.partners.length,
    state.qcInspections.length,
    state.shoes,
    state.technicians,
  ]);

  const handleSelectJourney = (step: JourneyStep) => {
    setActiveJourneyId(step.id);
    if (step.id !== 'ALL_MAP') {
      setSelectedEntityId(step.focusEntityId);
    }
  };

  const isEntityHighlighted = (entityId: string) => {
    if (activeJourney.id === 'ALL_MAP') {
      return selectedEntityId === entityId;
    }
    return activeJourney.highlightedEntities.includes(entityId);
  };

  const isRelationHighlighted = (rel: KidErdRelation) => {
    if (activeJourney.id !== 'ALL_MAP') {
      return activeJourney.highlightedRelations.includes(rel.id);
    }
    return rel.fromId === selectedEntityId || rel.toId === selectedEntityId;
  };

  return (
    <section
      aria-label="ERD Sistem Bisnis dalam Bahasa Sederhana"
      className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
            <Sparkles className="h-4 w-4" />
            <span>ERD Sistem Bisnis (Cerita Sederhana Mudah Dipahami)</span>
          </div>
          <h2 className="mt-1 text-base font-extrabold text-[var(--text-primary)] sm:text-lg">
            Peta Hubungan Data &amp; Aturan Main Bengkel Sepatu (Versi Bahasa Anak Kecil)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Diagram ini menjelaskan bagaimana tamu, kertas nota, sepatu, antrean, teknisi, pemeriksa rapi (QC), celengan upah, dan lemari bahan saling terhubung. Klik tombol cerita di bawah atau klik kotak mana saja pada peta untuk membacanya!
          </p>
        </div>

        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-right">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Cara Baca Tanda Panah
          </div>
          <div className="mt-0.5 text-xs font-extrabold text-[var(--text-primary)]">
            <span className="text-[var(--brand-gold)]">1</span> = Satu Benda ·{' '}
            <span className="text-[#38BDF8]">Banyak</span> = Bisa Lebih Dari Satu
          </div>
        </div>
      </div>

      {/* Step-by-Step Kid Story Switcher + Auto-Play Controls */}
      <div className="mt-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Ikuti Perjalanan 1 Pasang Sepatu (Animasi Alur Otomatis)
          </div>
          <button
            type="button"
            onClick={() => setIsAutoPlaying((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
              isAutoPlaying
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)]'
            }`}
          >
            {isAutoPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{isAutoPlaying ? 'Jeda Animasi' : 'Putar Animasi Alur'}</span>
            <CheckMorph checked={isAutoPlaying} size={14} accent="emerald" />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {JOURNEY_STEPS.map((step) => {
            const active = activeJourneyId === step.id;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  setIsAutoPlaying(false);
                  handleSelectJourney(step);
                }}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'border-[var(--brand-gold)] bg-[var(--brand-gold)] text-[#0B1C2D] shadow-sm'
                    : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {step.label}
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex items-start gap-2.5 rounded-xl border border-[var(--brand-gold)]/30 bg-[var(--surface-secondary)] px-3.5 py-2.5">
          <Footprints className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-gold)]" />
          <p className="text-xs leading-relaxed text-[var(--text-primary)]">
            <span className="font-extrabold">Cerita Langkah Ini: </span>
            {activeJourney.story}
          </p>
        </div>
      </div>

      {/* Main Interactive SVG ERD Diagram + Detail Story Card */}
      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        {/* SVG Canvas (Left / Top) */}
        <div className="xl:col-span-8 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[#061829] p-3">
          <svg
            viewBox="0 0 1200 545"
            className="mx-auto h-auto min-w-[880px] w-full select-none"
            role="img"
            aria-label="Diagram ERD Sistem Bisnis ReShoes dalam Bahasa Sederhana"
          >
            <defs>
              <marker
                id="erdArrowGold"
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
                id="erdArrowCyan"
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
                id="erdArrowGreen"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#22C55E" />
              </marker>
              <marker
                id="erdArrowPurple"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#A78BFA" />
              </marker>
            </defs>

            {/* Row Section Subtle Guides */}
            <rect
              x={14}
              y={14}
              width={1172}
              height={158}
              rx={12}
              fill="rgba(13, 43, 69, 0.55)"
              stroke="rgba(56, 189, 248, 0.18)"
            />
            <text x={28} y={32} fill="#7DD3FC" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
              BARIS 1 · TAMU DATANG MENITIPKAN SEPATU &amp; MEMILIH RESEP LAYANAN
            </text>

            <rect
              x={14}
              y={184}
              width={1172}
              height={162}
              rx={12}
              fill="rgba(13, 43, 69, 0.55)"
              stroke="rgba(245, 199, 68, 0.18)"
            />
            <text x={28} y={202} fill="#FCD34D" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
              BARIS 2 · SEPATU DIANTRIKAN (5 TERDEPAN) &amp; DIKERJAKAN KAKAK TEKNISI
            </text>

            <rect
              x={14}
              y={360}
              width={1172}
              height={170}
              rx={12}
              fill="rgba(13, 43, 69, 0.55)"
              stroke="rgba(34, 197, 94, 0.18)"
            />
            <text x={28} y={378} fill="#86EFAC" fontSize="10.5" fontWeight="800" letterSpacing="0.06em">
              BARIS 3 · CEK RAPI (QC), CELENGAN UPAH TEKNISI &amp; UNTUNG BENGKEL
            </text>

            {/* Relationship Lines with Animated Data Flow */}
            {KID_ERD_RELATIONS.map((rel) => {
              const highlighted = isRelationHighlighted(rel);
              const markerId =
                rel.accentHex === '#F5C744'
                  ? 'url(#erdArrowGold)'
                  : rel.accentHex === '#22C55E'
                    ? 'url(#erdArrowGreen)'
                    : rel.accentHex === '#A78BFA'
                      ? 'url(#erdArrowPurple)'
                      : 'url(#erdArrowCyan)';

              return (
                <g key={rel.id} opacity={highlighted ? 1 : 0.34}>
                  <path
                    d={rel.pathD}
                    fill="none"
                    stroke={rel.accentHex}
                    strokeWidth={highlighted ? 2.8 : 1.5}
                    className={highlighted ? 'rn-erd-flow-line' : undefined}
                    strokeDasharray={highlighted ? undefined : '5 4'}
                    markerEnd={markerId}
                  />
                  {highlighted && (
                    <circle r="4.5" fill={rel.accentHex} stroke="#FFFFFF" strokeWidth="1.2">
                      <animateMotion dur="1.7s" repeatCount="indefinite" path={rel.pathD} />
                    </circle>
                  )}
                  <rect
                    x={rel.labelX - 72}
                    y={rel.labelY - 10}
                    width={144}
                    height={19}
                    rx={6}
                    fill="#041220"
                    stroke={rel.accentHex}
                    strokeOpacity={highlighted ? 0.9 : 0.35}
                    strokeWidth={1}
                  />
                  <text
                    x={rel.labelX}
                    y={rel.labelY + 3}
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize="9.5"
                    fontWeight="700"
                  >
                    {rel.label}
                  </text>
                </g>
              );
            })}

            {/* Entity Boxes */}
            {KID_ERD_ENTITIES.map((entity) => {
              const isSelected = selectedEntityId === entity.id;
              const isHighlighted = isEntityHighlighted(entity.id);
              const dimmed = activeJourney.id !== 'ALL_MAP' && !isHighlighted;
              const liveText = liveCountsByEntity[entity.id] ?? '';

              return (
                <g
                  key={entity.id}
                  onClick={() => setSelectedEntityId(entity.id)}
                  className="cursor-pointer"
                  opacity={dimmed ? 0.45 : 1}
                >
                  <rect
                    x={entity.x}
                    y={entity.y}
                    width={entity.width}
                    height={entity.height}
                    rx={12}
                    fill={isSelected ? '#0F2E49' : '#092136'}
                    stroke={entity.accentHex}
                    strokeWidth={isSelected ? 2.6 : 1.3}
                  />

                  {/* Top Strip inside box */}
                  <rect
                    x={entity.x + 1}
                    y={entity.y + 1}
                    width={entity.width - 2}
                    height={26}
                    rx={11}
                    fill={entity.accentHex}
                    fillOpacity={0.18}
                  />

                  {/* Number Badge */}
                  <circle cx={entity.x + 18} cy={entity.y + 14} r={9} fill={entity.accentHex} />
                  <text
                    x={entity.x + 18}
                    y={entity.y + 17.5}
                    textAnchor="middle"
                    fill="#041524"
                    fontSize="10"
                    fontWeight="800"
                  >
                    {entity.orderNumber}
                  </text>

                  {/* Title */}
                  <text
                    x={entity.x + 34}
                    y={entity.y + 18}
                    fill="#FFFFFF"
                    fontSize="11.5"
                    fontWeight="800"
                  >
                    {entity.title}
                  </text>

                  {/* Kid Analogy */}
                  <text
                    x={entity.x + 14}
                    y={entity.y + 44}
                    fill={entity.accentHex}
                    fontSize="10.5"
                    fontWeight="700"
                  >
                    Ibarat: {entity.kidAnalogy}
                  </text>

                  {/* Short Desc */}
                  <text
                    x={entity.x + 14}
                    y={entity.y + 62}
                    fill="#CBD5E1"
                    fontSize="10"
                    fontWeight="500"
                  >
                    {entity.shortDesc}
                  </text>

                  {/* Divider & Live Count */}
                  <line
                    x1={entity.x + 12}
                    y1={entity.y + 76}
                    x2={entity.x + entity.width - 12}
                    y2={entity.y + 76}
                    stroke="rgba(255,255,255,0.12)"
                  />
                  <text
                    x={entity.x + 14}
                    y={entity.y + 94}
                    fill="#94A3B8"
                    fontSize="9.5"
                    fontWeight="700"
                  >
                    Saat ini: {liveText}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Entity Kid-Friendly Detail Card (Right / Bottom) */}
        <div className="xl:col-span-4 flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border-default)] pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                  style={{
                    borderColor: `${selectedEntity.accentHex}55`,
                    backgroundColor: `${selectedEntity.accentHex}1A`,
                    color: selectedEntity.accentHex,
                  }}
                >
                  {renderEntityIcon(selectedEntity.iconKey, 'h-4 w-4')}
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                    Kotak #{selectedEntity.orderNumber} · {selectedEntity.realTableLabel}
                  </div>
                  <h3 className="text-sm font-extrabold text-[var(--text-primary)]">{selectedEntity.title}</h3>
                </div>
              </div>
              <span className="font-mono-num rounded border border-[var(--border-default)] bg-[var(--surface-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                {liveCountsByEntity[selectedEntity.id]}
              </span>
            </div>

            <div className="mt-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                Ibarat di Dunia Nyata: {selectedEntity.kidAnalogy}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-primary)]">
                {selectedEntity.kidStory}
              </p>
            </div>

            <div className="mt-3">
              <div className="text-[11px] font-extrabold text-[var(--text-primary)]">
                Apa Saja yang Dicatat di Kotak Ini?
              </div>
              <ul className="mt-1.5 space-y-1">
                {selectedEntity.fields.map((field) => (
                  <li key={field} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                    <span>{field}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-3">
              <div className="text-[11px] font-extrabold text-[var(--text-primary)]">
                Hubungan ke Kotak Lain (1 ke Banyak)
              </div>
              <ul className="mt-1.5 space-y-1">
                {selectedEntity.connections.map((conn) => (
                  <li key={conn} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                    <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--info)]" />
                    <span>{conn}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-3">
              <div className="text-[11px] font-extrabold text-[var(--text-primary)]">
                Aturan Main Penting
              </div>
              <ul className="mt-1.5 space-y-1">
                {selectedEntity.rules.map((rule) => (
                  <li key={rule} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand-gold)]" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => setCurrentScreen(selectedEntity.targetScreen)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--brand-gold)] px-3 py-2 text-xs font-extrabold text-[#0B1C2D] transition hover:brightness-105"
            >
              <span>{selectedEntity.targetScreenLabel}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 5 Kid-Friendly Core Business Logic Rules */}
      <div className="mt-5 border-t border-[var(--border-default)] pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
            <KeyRound className="h-4 w-4 text-[var(--brand-gold)]" />
            <span>5 Aturan Main Utama Sistem Bisnis Ini (Versi Singkat &amp; Mudah Diingat)</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Klik kotak tabel mana pun di atas untuk melihat detail hubungannya
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="text-xs font-extrabold text-[var(--text-primary)]">
              1. Antre 5 Terdepan (FIFO)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Seperti antre perosotan: di tiap layanan hanya <strong>5 sepatu paling depan</strong> yang boleh dikerjakan dulu supaya rapi dan tidak menumpuk.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="text-xs font-extrabold text-[var(--text-primary)]">
              2. Langkah Berurutan (+ Kunci Owner)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Langkah 2 terkunci sampai Langkah 1 beres. Tapi kalau darurat, <strong>Owner punya kunci khusus</strong> untuk membuka kembali antrean terkunci!
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="text-xs font-extrabold text-[var(--text-primary)]">
              3. Parkir Sebentar (Hold)
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Jika satu sepatu perlu menunggu jawaban pemiliknya, sepatu itu diparkir sebentar agar sepatu di belakangnya tetap bisa dikerjakan.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="text-xs font-extrabold text-[var(--text-primary)]">
              4. Cek Rapi &amp; Upah Adil
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Tugas wajib difoto &amp; lulus cek QC sebelum mengisi Celengan Upah. Kalau diminta perbaiki lagi (Rework), upah tetap 1 kali agar adil.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="text-xs font-extrabold text-[var(--text-primary)]">
              5. Hitung Untung Jujur
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Uang masuk dari tamu dikurangi harga lem/sabun, upah teknisi, serta listrik/sewa = <strong>Untung Bersih</strong> yang jujur untuk toko.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
