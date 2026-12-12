export interface BusinessMissionPillar {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  narrative: string;
  practiceHighlight: string;
  accentColorHex: string;
}

export interface BusinessCoreValue {
  id: string;
  code: string;
  title: string;
  narrative: string;
  accentColorHex: string;
}

export interface BusinessDiagramNode {
  id: string;
  layerOrder: number;
  layerLabel: string;
  code: string;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  height: number;
  accentHex: string;
  narrative: string;
  concreteCommitment: string;
}

export const BUSINESS_VISION_DATA = {
  companyName: 'ReShoes Banjarbaru',
  positioningTag: 'Spesialis Restorasi & Perawatan Sepatu',
  headline:
    'Menjadi Pusat Restorasi dan Perawatan Sepatu Paling Terpercaya di Banjarbaru dan Kalimantan Selatan melalui Keahlian Reglue Spesialis serta Ketelitian Pengerjaan Tangan',
  leadNarrative:
    'Visi ReShoes Banjarbaru bertumpu pada keyakinan sederhana bahwa sepasang sepatu berkualitas menyimpan nilai kenyamanan kenangan dan fungsi yang layak dirawat sebaik mungkin. Kami hadir untuk menjadi rujukan utama masyarakat Banjarbaru Martapura dan sekitarnya dalam mengembalikan kekuatan struktural kebersihan material serta penampilan terbaik setiap sepatu kesayangan.',
  longTermAspiration:
    'Ke depan ReShoes Banjarbaru ingin tumbuh bukan sekadar sebagai tempat mencuci sepatu melainkan sebagai bengkel restorasi alas kaki yang diakui ketahanan hasil kerjanya dipercaya oleh komunitas olahraga maupun kolektor sneakers serta mampu mengangkat martabat keahlian pengrajin sepatu lokal Kalimantan Selatan.',
};

export const BUSINESS_MISSION_PILLARS: BusinessMissionPillar[] = [
  {
    id: 'misi_usaha_01',
    code: 'MISI 01',
    title: 'Menghadirkan Kualitas Restorasi Standar Spesialis Tanpa Kompromi',
    subtitle: 'Kekuatan Rekatan, Ketelitian Material dan Kerapian Akhir',
    narrative:
      'Setiap sepatu yang masuk ke bengkel ditangani dengan pemahaman mendalam terhadap karakter bahan mulai dari kulit asli suede nubuck kanvas hingga knit modern. Kami mengutamakan penggunaan lem struktural bermutu tinggi persiapan permukaan yang bersih serta penekanan presisi agar hasil reglue swap sole repaint dan unyellowing benar benar kuat dipakai berjalan setiap hari.',
    practiceHighlight:
      'Pemeriksaan fisik menyeluruh pada kekuatan rekat sol kerapian garis cat dan kebersihan pori bahan sebelum sepatu diserahkan kembali kepada pemiliknya.',
    accentColorHex: '#F5C744',
  },
  {
    id: 'misi_usaha_02',
    code: 'MISI 02',
    title: 'Membangun Kepercayaan Pelanggan melalui Kejujuran Diagnosa dan Layanan Hangat',
    subtitle: 'Keterbukaan Kondisi Sepatu, Harga Jelas dan Ketepatan Janji Waktu',
    narrative:
      'Kepercayaan pelanggan dibangun sejak percakapan pertama saat sepatu diterima di meja bengkel. Kami berkomitmen menjelaskan kondisi kerusakan secara jujur menyarankan perawatan yang paling sesuai kebutuhan bukan sekadar yang paling mahal serta menepati janji waktu penyelesaian dengan ramah dan bertanggung jawab.',
    practiceHighlight:
      'Edukasi terbuka mengenai batas kemampuan perbaikan bahan yang sudah getas atau lapuk sehingga pelanggan selalu memperoleh harapan hasil yang realistis.',
    accentColorHex: '#38BDF8',
  },
  {
    id: 'misi_usaha_03',
    code: 'MISI 03',
    title: 'Mengembangkan Keahlian dan Kesejahteraan Tim Pengrajin Sepatu Lokal',
    subtitle: 'Pelatihan Teknik Berkelanjutan dan Budaya Kerja Saling Menghargai',
    narrative:
      'Kualitas hasil restorasi lahir dari tangan terampil dan hati yang tenang dari para pengrajin di bengkel. ReShoes Banjarbaru berkomitmen menciptakan lingkungan kerja yang bersih aman teratur dan saling menghargai sekaligus membina keterampilan teknis tim secara terus menerus agar setiap pengrajin tumbuh secara keahlian maupun kesejahteraan.',
    practiceHighlight:
      'Pembagian beban kerja yang sehat standar keselamatan penggunaan bahan kimia bengkel serta apresiasi yang adil atas setiap hasil pengerjaan yang rapi.',
    accentColorHex: '#22C55E',
  },
  {
    id: 'misi_usaha_04',
    code: 'MISI 04',
    title: 'Mendorong Gaya Hidup Berkelanjutan dan Kemitraan Komunitas Daerah',
    subtitle: 'Memperpanjang Usia Pakai Sepatu dan Kolaborasi Lokal',
    narrative:
      'Merawat dan memperbaiki sepatu yang rusak jauh lebih bijak daripada membuangnya dan membeli yang baru. Melalui layanan restorasi yang tahan lama kami turut mengurangi limbah alas kaki sekaligus menjalin kemitraan yang saling menguatkan dengan komunitas pelari pegiat olahraga sekolah dan toko sepatu lokal di Kalimantan Selatan.',
    practiceHighlight:
      'Program perawatan berkala untuk komunitas olahraga serta layanan kerja sama mitra bengkel yang menjaga kualitas sepatu tetap prima sepanjang musim.',
    accentColorHex: '#A78BFA',
  },
];

export const BUSINESS_CORE_VALUES: BusinessCoreValue[] = [
  {
    id: 'val_presisi',
    code: 'NILAI 01',
    title: 'Presisi Pengerjaan Tangan',
    narrative:
      'Setiap sapuan lem jahitan sol dan pembersihan detail dilakukan dengan kesabaran penuh karena perbedaan kecil pada tahap persiapan menentukan daya tahan sepatu berbulan bulan ke depan.',
    accentColorHex: '#F5C744',
  },
  {
    id: 'val_kejujuran',
    code: 'NILAI 02',
    title: 'Kejujuran dan Transparansi',
    narrative:
      'Kami menyampaikan kondisi sepatu secara apa adanya beserta pilihan layanan yang paling masuk akal tanpa melebih lebihkan janji maupun menyembunyikan risiko material.',
    accentColorHex: '#38BDF8',
  },
  {
    id: 'val_disiplin',
    code: 'NILAI 03',
    title: 'Disiplin Mutu dan Janji Waktu',
    narrative:
      'Menghargai waktu pelanggan berarti bekerja secara teratur menyelesaikan urutan pengerjaan dengan rapi serta memastikan setiap sepatu melewati pemeriksaan akhir yang ketat.',
    accentColorHex: '#22C55E',
  },
  {
    id: 'val_peduli',
    code: 'NILAI 04',
    title: 'Kepedulian pada Sepatu dan Tim',
    narrative:
      'Kami memperlakukan setiap pasang sepatu pelanggan layaknya milik sendiri sambil menjaga kekompakan dan kesejahteraan seluruh anggota tim di dalam bengkel.',
    accentColorHex: '#A78BFA',
  },
];

export const BUSINESS_STRATEGY_DIAGRAM_NODES: BusinessDiagramNode[] = [
  // Layer 1: Visi Utama Usaha
  {
    id: 'biz_visi',
    layerOrder: 1,
    layerLabel: 'Lapis 1 · Arah Utama Usaha ReShoes Banjarbaru',
    code: 'VISI USAHA',
    title: 'Pusat Restorasi & Perawatan Sepatu Terpercaya di Kalimantan Selatan',
    subtitle: 'Keahlian Reglue Spesialis · Ketelitian Tangan · Kepuasan Jangka Panjang',
    x: 180,
    y: 44,
    width: 800,
    height: 78,
    accentHex: '#F5C744',
    narrative:
      'Menjadi pilihan pertama pemilik sepatu di Banjarbaru dan Kalimantan Selatan yang mengutamakan kekuatan hasil restorasi kerapian bahan serta kejujuran pelayanan.',
    concreteCommitment: 'Standar hasil kuat dipakai harian bukan sekadar tampak bersih sesaat.',
  },

  // Layer 2: Empat Pilar Misi Usaha
  {
    id: 'biz_misi_1',
    layerOrder: 2,
    layerLabel: 'Lapis 2 · Empat Pilar Misi Perusahaan',
    code: 'MISI 01',
    title: 'Kualitas Restorasi Spesialis',
    subtitle: 'Lem Struktural & Perawatan Bahan',
    x: 40,
    y: 168,
    width: 255,
    height: 82,
    accentHex: '#F5C744',
    narrative:
      'Menjaga kekuatan rekatan sol kesesuaian warna cat serta kebersihan serat bahan sepatu melalui teknik kerja yang teliti dan bahan bermutu.',
    concreteCommitment: 'Pemeriksaan fisik ketat pada setiap sudut sol dan permukaan sepatu.',
  },
  {
    id: 'biz_misi_2',
    layerOrder: 2,
    layerLabel: 'Lapis 2 · Empat Pilar Misi Perusahaan',
    code: 'MISI 02',
    title: 'Kejujuran & Kepercayaan',
    subtitle: 'Diagnosa Terbuka & Tepat Janji',
    x: 315,
    y: 168,
    width: 255,
    height: 82,
    accentHex: '#38BDF8',
    narrative:
      'Memberikan saran perawatan yang jujur sesuai kondisi nyata sepatu serta menghormati waktu pelanggan lewat estimasi pengerjaan yang jelas.',
    concreteCommitment: 'Komunikasi ramah dan transparan sejak sepatu diserahkan hingga diambil.',
  },
  {
    id: 'biz_misi_3',
    layerOrder: 2,
    layerLabel: 'Lapis 2 · Empat Pilar Misi Perusahaan',
    code: 'MISI 03',
    title: 'Pengrajin Lokal Sejahtera',
    subtitle: 'Pembinaan Keahlian & Tim Solid',
    x: 590,
    y: 168,
    width: 255,
    height: 82,
    accentHex: '#22C55E',
    narrative:
      'Mengasah keterampilan para pengrajin sepatu Banjarbaru dalam suasana kerja yang sehat aman dan menghargai setiap hasil kerja terbaik.',
    concreteCommitment: 'Pelatihan berkelanjutan dan keselamatan kerja di lingkungan bengkel.',
  },
  {
    id: 'biz_misi_4',
    layerOrder: 2,
    layerLabel: 'Lapis 2 · Empat Pilar Misi Perusahaan',
    code: 'MISI 04',
    title: 'Keberlanjutan & Komunitas',
    subtitle: 'Usia Pakai Panjang & Mitra Lokal',
    x: 865,
    y: 168,
    width: 255,
    height: 82,
    accentHex: '#A78BFA',
    narrative:
      'Memperpanjang masa pakai alas kaki agar mengurangi limbah sekaligus bertumbuh bersama komunitas olahraga dan pelaku usaha lokal.',
    concreteCommitment: 'Kolaborasi aktif bersama komunitas lari sneakers dan toko sepatu daerah.',
  },

  // Layer 3: Lima Keahlian Layanan Bengkel Fisik
  {
    id: 'biz_svc_reglue',
    layerOrder: 3,
    layerLabel: 'Lapis 3 · Lima Keahlian Layanan Bengkel Fisik',
    code: 'LAYANAN INTI',
    title: 'Reglue Spesialis',
    subtitle: 'Rekatan Sol Struktural',
    x: 40,
    y: 296,
    width: 204,
    height: 78,
    accentHex: '#F5C744',
    narrative:
      'Pembersihan total sisa lem lama aktivasi permukaan presisi dan pengepresan ulang sol sepatu agar kuat kembali menghadapi aktivitas berat.',
    concreteCommitment: 'Layanan unggulan identitas bengkel ReShoes Banjarbaru.',
  },
  {
    id: 'biz_svc_clean',
    layerOrder: 3,
    layerLabel: 'Lapis 3 · Lima Keahlian Layanan Bengkel Fisik',
    code: 'PERAWATAN',
    title: 'Deep Clean',
    subtitle: 'Pembersihan Menyeluruh',
    x: 259,
    y: 296,
    width: 204,
    height: 78,
    accentHex: '#38BDF8',
    narrative:
      'Pembersihan mendalam bagian luar tali insole hingga bagian dalam sepatu menggunakan cairan lembut yang aman bagi warna dan serat kain.',
    concreteCommitment: 'Menghilangkan noda dan bau tanpa merusak tekstur bahan asli.',
  },
  {
    id: 'biz_svc_repaint',
    layerOrder: 3,
    layerLabel: 'Lapis 3 · Lima Keahlian Layanan Bengkel Fisik',
    code: 'ESTETIKA',
    title: 'Repaint Presisi',
    subtitle: 'Pemulihan Warna Material',
    x: 478,
    y: 296,
    width: 204,
    height: 78,
    accentHex: '#A78BFA',
    narrative:
      'Pengecatan ulang sepatu pudar pada bahan kulit kanvas maupun suede menggunakan cat khusus fleksibel yang tidak mudah retak saat ditekuk.',
    concreteCommitment: 'Lapisan pelindung warna agar tampilan sepatu segar kembali.',
  },
  {
    id: 'biz_svc_unyellow',
    layerOrder: 3,
    layerLabel: 'Lapis 3 · Lima Keahlian Layanan Bengkel Fisik',
    code: 'MIDSOLE',
    title: 'Unyellowing',
    subtitle: 'Pencerahan Sol Oksidasi',
    x: 697,
    y: 296,
    width: 204,
    height: 78,
    accentHex: '#22C55E',
    narrative:
      'Perawatan khusus untuk mengangkat warna kuning akibat oksidasi pada midsole karet dan sol transparan agar kembali cerah bersih.',
    concreteCommitment: 'Proses bertahap yang menjaga kelenturan karet midsole.',
  },
  {
    id: 'biz_svc_swap',
    layerOrder: 3,
    layerLabel: 'Lapis 3 · Lima Keahlian Layanan Bengkel Fisik',
    code: 'REKONSTRUKSI',
    title: 'Swap Sole',
    subtitle: 'Penggantian Sol Baru',
    x: 916,
    y: 296,
    width: 204,
    height: 78,
    accentHex: '#F5C744',
    narrative:
      'Mengganti keseluruhan tapak sol sepatu yang telah hancur atau aus dengan sol pengganti yang pas bentuk dan nyaman dipakai kembali.',
    concreteCommitment: 'Menyelamatkan bagian upper sepatu kesayangan yang masih bagus.',
  },

  // Layer 4: Nilai & Dampak Nyata Usaha
  {
    id: 'biz_impact_pelanggan',
    layerOrder: 4,
    layerLabel: 'Lapis 4 · Dampak Nyata bagi Pelanggan, Tim & Lingkungan',
    code: 'DAMPAK PELANGGAN',
    title: 'Sepatu Kesayangan Kembali Kuat & Nyaman Dipakai',
    subtitle: 'Hemat Biaya Beli Baru · Rasa Percaya Diri Kembali',
    x: 40,
    y: 422,
    width: 525,
    height: 78,
    accentHex: '#22C55E',
    narrative:
      'Pelanggan merasakan manfaat langsung berupa sepatu yang kembali kokoh bersih dan layak pakai untuk jangka waktu panjang dengan biaya jauh lebih hemat dibandingkan membeli sepatu baru.',
    concreteCommitment: 'Kepuasan pelanggan yang melahirkan kunjungan berulang dan rekomendasi alami.',
  },
  {
    id: 'biz_impact_daerah',
    layerOrder: 4,
    layerLabel: 'Lapis 4 · Dampak Nyata bagi Pelanggan, Tim & Lingkungan',
    code: 'DAMPAK LOKAL & LINGKUNGAN',
    title: 'Pengrajin Daerah Tumbuh & Limbah Sepatu Berkurang',
    subtitle: 'Ekonomi Lokal Banjarbaru · Gaya Hidup Merawat Barang',
    x: 595,
    y: 422,
    width: 525,
    height: 78,
    accentHex: '#38BDF8',
    narrative:
      'Usaha yang dikelola sungguh sungguh membuka lapangan karya bagi pengrajin sepatu lokal sekaligus menumbuhkan kebiasaan merawat barang agar lebih ramah lingkungan.',
    concreteCommitment: 'Pertumbuhan usaha yang membawa manfaat nyata bagi masyarakat sekitar.',
  },
];
