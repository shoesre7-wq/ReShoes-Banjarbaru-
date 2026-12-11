import { GoogleGenAI } from '@google/genai';
import type { ProductionQueueEngine, ServerStateSnapshot } from '../queueEngine.ts';
import type {
  FinancialPeriodFilter,
  MarketingAgentLog,
  MarketingCampaignDraft,
  MarketingConfidenceLevel,
  MarketingInsight,
  MarketingJobType,
  MarketingRecommendation,
  MarketingReport,
  MarketingReportSection,
  MarketingReportType,
  MarketingResearchJob,
  MarketingResearchSource,
} from '../../src/types/models.ts';
import { generateId } from '../../src/utils/formatters.ts';
import { cleanFlowingIndonesianProse } from '../aiServices.ts';
import {
  collectInternalMarketingData,
  type InternalMarketingSnapshot,
  type MarketingTriggerSignal,
} from './internalDataConnector.ts';
import {
  defaultWebResearchProvider,
  type WebConnectorStatus,
  type WebResearchProvider,
  type WebSearchResult,
} from './webResearchConnector.ts';

const SYNTHESIS_MODEL = 'gemini-4-hydrogen';

export interface RunMarketingResearchParams {
  engine: ProductionQueueEngine;
  actorId: string;
  actorName: string;
  focusTopic?: string;
  queryText?: string;
  jobType?: MarketingJobType;
  includeWebResearch?: boolean;
  periodFilter?: FinancialPeriodFilter;
  webProvider?: WebResearchProvider;
}

export interface RunMarketingResearchResult {
  job: MarketingResearchJob;
  report: MarketingReport;
  insights: MarketingInsight[];
  recommendations: MarketingRecommendation[];
  sources: MarketingResearchSource[];
  triggers: MarketingTriggerSignal[];
  webStatus: WebConnectorStatus;
  snapshot: ServerStateSnapshot;
  deduplicated: boolean;
  existingReportId?: string;
}

function fmtRp(val: number): string {
  return `Rp${Math.round(val || 0).toLocaleString('id-ID')}`;
}

function roundIce(impact: number, confidence: number, ease: number): number {
  return Math.round(((impact * confidence * ease) / 10) * 10) / 10;
}

function mapJobTypeToReportType(jobType: MarketingJobType): MarketingReportType {
  switch (jobType) {
    case 'SCHEDULED_DAILY':
      return 'DAILY';
    case 'SCHEDULED_WEEKLY':
      return 'WEEKLY';
    case 'SCHEDULED_MONTHLY':
      return 'MONTHLY';
    case 'TRIGGER_ALERT':
      return 'TRIGGERED';
    default:
      return 'ON_DEMAND';
  }
}

function buildFourLayerSections(
  internal: InternalMarketingSnapshot,
  webResult: WebSearchResult,
  focusTopic: string
): MarketingReportSection[] {
  const tx = internal.transactionsAndRevenue;
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;
  const rev = internal.reviewsAndFeedback;
  const cov = internal.dataCoverage;

  const topChannel = tx.byOrderSource[0];
  const topService = internal.servicesPerformance[0];
  const highestReworkService = [...internal.servicesPerformance]
    .filter((s) => s.reworkCount > 0)
    .sort((a, b) => b.reworkRatePct - a.reworkRatePct)[0];

  const descriptiveParagraph1 =
    cov.periodOrdersCount > 0
      ? `Berdasarkan fakta data transaksi internal pada periode ${internal.periodLabel}, sistem kasir ReShoes Banjarbaru mencatat ${cov.periodOrdersCount} order masuk dengan total ${cov.periodShoesCount} pasang sepatu yang ditangani di workshop. Aktivitas transaksi tersebut menghasilkan tagihan kotor sebesar ${fmtRp(tx.grossOrderBillRp)} dan recognized revenue yaitu pendapatan aktual yang sudah sah diakui sebesar ${fmtRp(tx.recognizedRevenueRp)}. Rata-rata nilai belanja pelanggan atau average order value berada di level ${fmtRp(tx.averageOrderValueRp)} dengan kepadatan ${tx.avgPairsPerOrder} pasang sepatu setiap transaksi, sedangkan contribution profit atau laba kontribusi setelah dikurangi biaya bahan kimia dan upah teknisi mencapai ${fmtRp(tx.contributionProfitRp)}${tx.contributionMarginPct !== null ? ` dengan contribution margin sebesar ${tx.contributionMarginPct}%` : ''}.`
      : `Berdasarkan fakta data transaksi internal pada periode ${internal.periodLabel}, sistem kasir ReShoes Banjarbaru belum mencatat order aktif sehingga metrik recognized revenue atau pendapatan terakui serta average order value atau nilai rata-rata transaksi masih berada di angka Rp0. Kondisi ini menunjukkan bahwa pencatatan kasir harian pada periode berjalan perlu segera diaktifkan agar arus funnel transaksi dari tahap penerimaan sepatu hingga penyelesaian akhir dapat diukur secara presisi.`;

  const descriptiveParagraph2 = `Di lantai produksi workshop, tingkat utilization atau pemakaian kapasitas kerja dari ${ops.activeTechniciansCount} teknisi aktif saat ini berada pada angka ${ops.utilizationPct}% dengan beban ${ops.wipTotalStages} tahap pengerjaan aktif dan ${ops.overdueOrdersCount} order yang melewati batas waktu pengerjaan. Tingkat pengerjaan ulang atau rework rate tercatat sebesar ${ops.reworkRatePct}%${ops.qcPassRatePct !== null ? ` dengan tingkat kelulusan pemeriksaan kualitas atau first pass yield sebesar ${ops.qcPassRatePct}%` : ' sementara sampel inspeksi kualitas periode ini masih menunggu pencatatan baru'}. ${
    rev.reviewDataState === 'AVAILABLE'
      ? `Pada sisi kepuasan pelanggan, database internal mencatat ${rev.totalReviews} ulasan terverifikasi dengan nilai kepuasan rata-rata ${rev.averageRating ?? 0} dari skala lima.`
      : `Pada sisi kepuasan pelanggan, data ulasan dan rating di modul internal masih berstatus belum tersedia sehingga tingkat kepuasan pasca layanan belum dapat diklaim secara statistik dan perlu segera dikumpulkan saat serah terima sepatu.`
  }`;

  const descriptiveNarrative = cleanFlowingIndonesianProse(
    [descriptiveParagraph1, descriptiveParagraph2].join('\n\n')
  );

  const diagnosticParagraph1 = [
    topChannel
      ? `Penelusuran akar performa pemasaran pada tahap customer acquisition yaitu proses mendatangkan pelanggan baru memperlihatkan bahwa kanal masuk utama ReShoes saat ini berasal dari ${topChannel.source} dengan kontribusi ${topChannel.ordersCount} order atau ${topChannel.sharePct}% dari total transaksi.`
      : `Penelusuran akar performa pemasaran pada tahap customer acquisition yaitu proses mendatangkan pelanggan baru menunjukkan bahwa pemetaan sumber kedatangan pelanggan belum terbentuk pada periode ${internal.periodLabel} sehingga staf kasir perlu konsisten memilih sumber kanal saat membuat nota order.`,
    topService
      ? `Layanan yang paling kuat mendorong omzet workshop adalah ${topService.serviceName} yang menyumbang ${topService.pairsCount} pasang sepatu dengan pendapatan ${fmtRp(topService.revenueRp)} atau ${topService.revenueSharePct}% dari keseluruhan nilai layanan${topService.marginPct !== null ? ` serta menghasilkan contribution margin ${topService.marginPct}%` : ''}. Keunggulan positioning ReShoes sebagai Reglue Specialist di Banjarbaru dengan pesan utama Sol Lepas Sambungkan Kembali dan kapabilitas penanganan struktur sepatu teknis seperti bahan EVA, rubber, leather, foxing, sliwer welt, hingga sol Vibram memberikan nilai pembeda yang kuat dibandingkan tempat cuci sepatu biasa.`
      : `Posisi ReShoes sebagai Reglue Specialist di Banjarbaru dengan layanan Cuci Deep Clean, Reglue, Repaint, dan Reparasi memiliki keunggulan teknis yang kuat pada penanganan struktur upper, midsole, dan outsole, namun kontribusi per layanan pada periode ini masih menunggu akumulasi transaksi selesai.`,
    highestReworkService
      ? `Dari sisi kualitas pengerjaan, inferensi data produksi menunjukkan bahwa layanan ${highestReworkService.serviceName} memiliki angka rework rate tertinggi sebesar ${highestReworkService.reworkRatePct}% dari ${highestReworkService.pairsCount} pasang sepatu yang dikerjakan. Ketidakstabilan kualitas pada layanan tersebut berisiko menggerus gross margin yaitu margin kotor dan memperlambat waktu tunggu pelanggan apabila ketelitian pemeriksaan lem serta persiapan permukaan bahan tidak diperketat sebelum kampanye promosi diperbesar.`
      : `Disiplin pengerjaan teknis di meja produksi saat ini terjaga tanpa lonjakan rework yang mengganggu margin, sehingga fondasi operasional workshop siap mendukung penguatan konversi penjualan.`,
  ].join(' ');

  const diagnosticParagraph2 = [
    cust.totalCustomers > 0
      ? `Pada aspek retention yaitu kemampuan menjaga pelanggan lama agar kembali menggunakan jasa ReShoes, tercatat tingkat repeat order sebesar ${cust.repeatRatePct ?? 0}% dari ${cust.totalCustomers} profil pelanggan dengan rata-rata customer lifetime value atau nilai akumulasi belanja historis per pelanggan sebesar ${fmtRp(cust.avgHistoricalClvRp)}. Data juga mengungkap adanya ${cust.churnRiskOver45dCount} pelanggan lama yang sudah tidak bertransaksi lebih dari empat puluh lima hari sehingga menjadi peluang reaktivasi paling efisien tanpa harus mengeluarkan biaya iklan berbayar.`
      : `Basis data profil pelanggan masih dalam tahap pengumpulan awal sehingga metrik retention dan customer lifetime value akan semakin akurat seiring bertambahnya transaksi berulang di kasir.`,
    tx.marketingPromoOpexRp === 0
      ? `Sementara itu, metrik customer acquisition cost yaitu biaya rata-rata untuk mendapatkan satu pelanggan baru belum dapat dihitung karena pencatatan pengeluaran promosi pada pos biaya operasional marketing masih bernilai Rp0.`
      : `Dengan pengeluaran promosi terverifikasi sebesar ${fmtRp(tx.marketingPromoOpexRp)} dan tambahan ${tx.newCustomersCountInPeriod} pelanggan baru, estimasi customer acquisition cost periode berjalan tercatat sebesar ${fmtRp(tx.estimatedCacRp ?? 0)} untuk setiap pelanggan baru.`,
    webResult.connectorStatus === 'OK' && webResult.groundedSummary
      ? `Riset sinyal pasar eksternal untuk topik ${focusTopic} dari ${webResult.sources.length} sumber web terverifikasi mengonfirmasi bahwa search intent atau niat pencarian pengguna lokal di wilayah Banjarbaru dan Kalimantan Selatan sangat dipengaruhi oleh bukti foto hasil pengerjaan sebelum dan sesudah, kejelasan estimasi harga, serta kemudahan konsultasi kerusakan sol melalui WhatsApp. ${webResult.groundedSummary.slice(0, 480)}`
      : `Untuk pembandingan pasar eksternal, konektor pencarian web saat ini berstatus ${webResult.connectorStatus} sehingga analisis tidak mengarang angka tarif kompetitor di luar database dan menyarankan verifikasi lapangan terhadap tiga kompetitor lokal di Banjarbaru.`,
  ].join(' ');

  const diagnosticNarrative = cleanFlowingIndonesianProse(
    [diagnosticParagraph1, diagnosticParagraph2].join('\n\n')
  );

  const predictiveNarrative = cleanFlowingIndonesianProse(
    cov.predictiveReady
      ? [
          `Syarat kecukupan data historis telah terpenuhi dengan ${cov.distinctOrderDays} hari transaksi aktif dari batas minimum ${cov.predictiveMinDaysRequired} hari serta akumulasi ${cov.totalOrdersAllTime} order dari syarat minimum ${cov.predictiveMinOrdersRequired} order, sehingga kerangka predictive analysis berada pada status siap digunakan. Berdasarkan asumsi laju permintaan saat ini dan pola repeat order sebesar ${cust.repeatRatePct ?? 0}%, optimalisasi kerangka AARRR mulai dari tahap acquisition hingga retention diprediksi lebih cepat meningkatkan pendapatan bersih apabila difokuskan pada aktivasi kembali ${cust.churnRiskOver45dCount} pelanggan pasif dibandingkan menaikkan anggaran iklan dingin.`,
          `Sebagai hipotesis pertumbuhan yang siap diuji dalam tiga puluh hari ke depan, penerapan pesan tindak lanjut otomatis melalui WhatsApp empat belas hari setelah sepatu diambil serta penawaran paket perawatan dua pasang sepatu sekaligus diproyeksikan mampu mendongkrak conversion rate yaitu persentase calon pelanggan yang jadi bertransaksi dan menaikkan average order value selama tingkat utilization workshop dijaga tetap berada di bawah delapan puluh lima persen.`,
        ].join('\n\n')
      : [
          `Predictive analysis belum dapat dilakukan secara bertanggung jawab karena data historis belum mencukupi. Agent merekomendasikan pengumpulan data transaksi harian, sumber inquiry, dan ulasan pelanggan selama minimal empat belas hari pengamatan aktif.`,
          `Saat ini database workshop baru mencatat ${cov.distinctOrderDays} hari transaksi unik dari syarat minimum ${cov.predictiveMinDaysRequired} hari serta ${cov.totalOrdersAllTime} order aktif dari syarat minimum ${cov.predictiveMinOrdersRequired} order. Sesuai prinsip kejujuran data, sistem menolak membuat peramalan omzet semu dan mengarahkan fokus jangka pendek pada kedisiplinan input kasir, pencatatan sumber kedatangan pelanggan, serta pengumpulan ulasan kepuasan di konter serah terima.`,
        ].join('\n\n')
  );

  const prescriptiveParagraph1 =
    ops.utilizationPct > 85 || ops.overdueOrdersCount >= 3
      ? `Pada lapisan prescriptive analysis yang memerlukan persetujuan Owner sebelum dieksekusi, kondisi utilization workshop yang sedang padat di angka ${ops.utilizationPct}% dengan ${ops.overdueOrdersCount} order melewati batas waktu mengharuskan ReShoes menahan promo diskon volume massal terlebih dahulu. Langkah paling bijak untuk menjaga reputasi merek dan pemenuhan service level agreement atau ketepatan janji waktu selesai adalah mengaktifkan sistem penjadwalan slot pengerjaan prioritas serta mengarahkan komunikasi pemasaran pada layanan bernilai margin tinggi seperti Reglue konstruksi sol penuh dan restorasi khusus.`
      : `Pada lapisan prescriptive analysis yang memerlukan persetujuan Owner sebelum dieksekusi, tingkat utilization workshop yang masih sehat di angka ${ops.utilizationPct}% memberikan ruang kapasitas yang aman bagi ReShoes untuk meningkatkan volume order masuk. Strategi eksekusi terbaik minggu ini adalah menghubungi kembali ${cust.churnRiskOver45dCount} pelanggan yang belum bertransaksi lebih dari empat puluh lima hari melalui pesan WhatsApp personal, memperkuat local SEO atau keterlihatan organik di pencarian Google Maps dengan mengumpulkan ulasan pelanggan saat pengambilan sepatu, serta menawarkan paket perawatan dua pasang untuk menaikkan average order value tanpa memotong harga satuan dengan diskon besar.`;

  const prescriptiveParagraph2 =
    internal.inventoryReadiness.lowStockItemsCount > 0
      ? `Sebelum menyalakan kampanye promosi baru, laporan kesiapan logistik mencatat terdapat ${internal.inventoryReadiness.lowStockItemsCount} item bahan baku penting yang menyentuh batas pengadaan ulang yaitu ${internal.inventoryReadiness.lowStockNames.join(', ')}. Owner disarankan memastikan ketersediaan stok lem dan bahan pembersih tersebut terlebih dahulu agar peningkatan permintaan dari kampanye pemasaran tidak terhambat di meja teknisi.`
      : `Seluruh ${internal.inventoryReadiness.activeItemsCount} item bahan kimia, lem, dan perlengkapan pendukung di gudang tercatat berada pada posisi aman di atas batas minimum reorder, sehingga kesiapan operasional mendukung penuh pelaksanaan kampanye pemasaran yang disetujui Owner.`;

  const prescriptiveNarrative = cleanFlowingIndonesianProse(
    [prescriptiveParagraph1, prescriptiveParagraph2].join('\n\n')
  );

  return [
    {
      layer: 'DESCRIPTIVE',
      heading: '1. Gambaran Kondisi Saat Ini atau Descriptive Analysis',
      narrative: descriptiveNarrative,
    },
    {
      layer: 'DIAGNOSTIC',
      heading: '2. Akar Penyebab dan Sinyal Pasar atau Diagnostic Analysis',
      narrative: diagnosticNarrative,
    },
    {
      layer: 'PREDICTIVE',
      heading: '3. Kesiapan Prediksi dan Hipotesis Pertumbuhan atau Predictive Analysis',
      narrative: predictiveNarrative,
    },
    {
      layer: 'PRESCRIPTIVE',
      heading: '4. Arahan Tindakan Terukur dan Persetujuan Owner atau Prescriptive Analysis',
      narrative: prescriptiveNarrative,
    },
  ];
}

function buildInsights(
  reportId: string,
  jobId: string,
  internal: InternalMarketingSnapshot,
  webResult: WebSearchResult,
  primarySourceIds: string[],
  now: number
): MarketingInsight[] {
  const insights: MarketingInsight[] = [];
  const tx = internal.transactionsAndRevenue;
  const cust = internal.customerSegments;
  const ops = internal.capacityAndOperations;
  const rev = internal.reviewsAndFeedback;
  const cov = internal.dataCoverage;

  const webIds = webResult.sources.map((s) => s.id);
  const combinedSourceIds = [...primarySourceIds, ...webIds];

  insights.push({
    id: generateId('mins'),
    reportId,
    jobId,
    category: 'FUNNEL',
    claimLabel: cov.periodOrdersCount > 0 ? 'FACT' : 'DATA_NEEDED',
    analysisLayer: 'DESCRIPTIVE',
    title: 'Performa Transaksi dan Average Order Value Periode Berjalan',
    finding: cleanFlowingIndonesianProse(
      cov.periodOrdersCount > 0
        ? `Berdasarkan fakta pencatatan kasir pada periode ${internal.periodLabel}, workshop menangani ${cov.periodOrdersCount} order atau ${cov.periodShoesCount} pasang sepatu dengan recognized revenue sebesar ${fmtRp(tx.recognizedRevenueRp)} dan average order value yaitu rata-rata nilai belanja per transaksi sebesar ${fmtRp(tx.averageOrderValueRp)}. Struktur pendapatan ini menghasilkan contribution margin sebesar ${tx.contributionMarginPct ?? 0}% yang menjadi modal utama pertumbuhan kas operasional.`
        : `Belum terdapat transaksi order pada periode ${internal.periodLabel} sehingga metrik average order value dan conversion rate kanal masuk belum dapat diukur secara aktual.`
    ),
    evidenceSummary: `Order POS ${cov.periodOrdersCount} transaksi dengan tagihan kotor ${fmtRp(tx.grossOrderBillRp)} dan contribution margin ${tx.contributionMarginPct ?? 0} persen`,
    sourceIds: primarySourceIds,
    priorityScore: 90,
    createdAt: now,
  });

  if (cust.totalCustomers > 0) {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'RETENTION',
      claimLabel: cust.churnRiskOver45dCount > 0 ? 'INFERENCE' : 'FACT',
      analysisLayer: 'DIAGNOSTIC',
      title: 'Kesehatan Retention dan Peluang Reaktivasi Pelanggan Lama',
      finding: cleanFlowingIndonesianProse(
        `Tingkat retention atau persentase pelanggan yang melakukan repeat order saat ini berada pada angka ${cust.repeatRatePct ?? 0}% dari ${cust.totalCustomers} profil pelanggan dengan rata-rata customer lifetime value sebesar ${fmtRp(cust.avgHistoricalClvRp)}. Terdapat ${cust.churnRiskOver45dCount} pelanggan lama yang belum kembali lebih dari empat puluh lima hari dan sangat potensial dihubungi kembali melalui pesan WhatsApp personal tanpa biaya iklan berbayar.`
      ),
      evidenceSummary: `Repeat rate ${cust.repeatRatePct ?? 0} persen dengan ${cust.churnRiskOver45dCount} pelanggan pasif dan rata-rata CLV ${fmtRp(cust.avgHistoricalClvRp)}`,
      sourceIds: primarySourceIds,
      priorityScore: 88,
      createdAt: now,
    });
  }

  insights.push({
    id: generateId('mins'),
    reportId,
    jobId,
    category: 'CAPACITY',
    claimLabel: ops.utilizationPct > 85 ? 'NEED_OWNER_APPROVAL' : 'FACT',
    analysisLayer: ops.utilizationPct > 85 ? 'PRESCRIPTIVE' : 'DESCRIPTIVE',
    title: 'Sinkronisasi Kampanye Pemasaran dengan Kapasitas Produksi dan Kualitas',
    finding: cleanFlowingIndonesianProse(
      ops.utilizationPct > 85 || ops.overdueOrdersCount >= 3
        ? `Tingkat utilization workshop saat ini cukup padat pada angka ${ops.utilizationPct}% dengan ${ops.overdueOrdersCount} order melewati batas waktu pengerjaan. Kampanye customer acquisition berskala masif perlu ditahan sementara atas persetujuan Owner agar antrean fisik tidak menumpuk dan ketepatan service level agreement tetap terjaga.`
        : `Tingkat utilization workshop berada pada posisi aman ${ops.utilizationPct}% dengan angka rework rate ${ops.reworkRatePct}%. Kapasitas teknisi masih memiliki ruang longgar untuk menyerap tambahan order dari kampanye reaktivasi pelanggan maupun promosi layanan Reglue dan Deep Clean.`
    ),
    evidenceSummary: `Utilization ${ops.utilizationPct} persen dengan ${ops.wipTotalStages} tahap WIP dan ${ops.overdueOrdersCount} order terlambat serta rework ${ops.reworkRatePct} persen`,
    sourceIds: primarySourceIds,
    priorityScore: ops.utilizationPct > 85 ? 96 : 75,
    createdAt: now,
  });

  if (tx.discountSharePct !== null && tx.discountSharePct > 10) {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'PRICING',
      claimLabel: 'INFERENCE',
      analysisLayer: 'DIAGNOSTIC',
      title: 'Ketergantungan Potongan Diskon Mengurangi Contribution Margin',
      finding: cleanFlowingIndonesianProse(
        `Total potongan diskon tercatat sebesar ${fmtRp(tx.totalDiscountRp)} atau mencapai ${tx.discountSharePct}% dari keseluruhan tagihan kotor. Mengganti diskon potongan harga langsung dengan penawaran nilai tambah seperti semprotan pelindung anti air atau paket perawatan dua pasang akan menjaga gross margin dan contribution margin tetap sehat.`
      ),
      evidenceSummary: `Potongan diskon ${fmtRp(tx.totalDiscountRp)} setara ${tx.discountSharePct} persen dari tagihan kotor`,
      sourceIds: primarySourceIds,
      priorityScore: 84,
      createdAt: now,
    });
  }

  if (rev.reviewDataState === 'DATA_UNAVAILABLE') {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'CUSTOMER',
      claimLabel: 'DATA_NEEDED',
      analysisLayer: 'DIAGNOSTIC',
      title: 'Data Ulasan dan Bukti Sosial Pelanggan Belum Terkumpul',
      finding: cleanFlowingIndonesianProse(
        'Belum terdapat data ulasan pelanggan terverifikasi di dalam sistem. Tanpa pengumpulan rating dan testimoni pasca pengerjaan, upaya conversion rate optimization yaitu peningkatan persentase calon pelanggan yang percaya dan jadi melakukan order dari Google Maps maupun Instagram menjadi belum terukur.'
      ),
      evidenceSummary: 'Jumlah ulasan pelanggan terverifikasi di database masih nol entri',
      sourceIds: primarySourceIds,
      priorityScore: 82,
      createdAt: now,
    });
  }

  if (tx.marketingPromoOpexRp === 0) {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'PROMO',
      claimLabel: 'DATA_NEEDED',
      analysisLayer: 'DIAGNOSTIC',
      title: 'Biaya Promosi Pemasaran Belum Dicatat pada Modul OPEX',
      finding: cleanFlowingIndonesianProse(
        'Pengeluaran promosi pada kategori biaya operasional marketing masih tercatat Rp0 sehingga customer acquisition cost atau biaya memperoleh satu pelanggan baru belum dapat dihitung. Pencatatan biaya iklan dan materi promosi secara rutin diperlukan agar return on investment setiap kampanye dapat dievaluasi secara jujur.'
      ),
      evidenceSummary: `Pengeluaran OPEX marketing Rp0 dengan ${tx.newCustomersCountInPeriod} pelanggan baru pada periode ini`,
      sourceIds: primarySourceIds,
      priorityScore: 72,
      createdAt: now,
    });
  }

  if (!cov.predictiveReady) {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'MARKET',
      claimLabel: 'DATA_NEEDED',
      analysisLayer: 'PREDICTIVE',
      title: 'Riwayat Transaksi Belum Mencukupi untuk Peramalan Statistik',
      finding: cleanFlowingIndonesianProse(
        `Predictive analysis belum dapat dilakukan secara bertanggung jawab karena data historis belum mencukupi. Agent merekomendasikan pengumpulan data transaksi harian, sumber inquiry, dan ulasan pelanggan selama minimal empat belas hari pengamatan aktif. Saat ini baru tersedia ${cov.distinctOrderDays} hari transaksi aktif dari syarat minimum ${cov.predictiveMinDaysRequired} hari dan ${cov.totalOrdersAllTime} order dari syarat minimum ${cov.predictiveMinOrdersRequired} order.`
      ),
      evidenceSummary: `Cakupan riwayat ${cov.distinctOrderDays} hari aktif dan ${cov.totalOrdersAllTime} order total`,
      sourceIds: primarySourceIds,
      priorityScore: 80,
      createdAt: now,
    });
  } else {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'MARKET',
      claimLabel: 'HYPOTHESIS',
      analysisLayer: 'PREDICTIVE',
      title: 'Hipotesis Kenaikan Repeat Order Melalui Pengingat Perawatan Berkala',
      finding: cleanFlowingIndonesianProse(
        `Dengan dukungan riwayat ${cov.totalOrdersAllTime} order aktif dan customer lifetime value rata-rata sebesar ${fmtRp(cust.avgHistoricalClvRp)}, pengiriman pesan tindak lanjut otomatis empat belas hari pasca serah terima sepatu diprediksi mampu meningkatkan frekuensi kunjungan ulang pelanggan secara organik.`
      ),
      evidenceSummary: `Status prediktif siap digunakan dengan rata-rata CLV ${fmtRp(cust.avgHistoricalClvRp)}`,
      sourceIds: combinedSourceIds,
      priorityScore: 78,
      createdAt: now,
    });
  }

  if (webResult.connectorStatus === 'OK' && webResult.sources.length > 0) {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'COMPETITOR',
      claimLabel: 'FACT',
      analysisLayer: 'DIAGNOSTIC',
      title: `Temuan Riset Pasar Eksternal dari ${webResult.sources.length} Sumber Web`,
      finding: cleanFlowingIndonesianProse(
        webResult.groundedSummary.slice(0, 360) ||
          `Ditemukan ${webResult.sources.length} rujukan halaman pasar eksternal yang memetakan tren permintaan layanan cuci sepatu dan restorasi sol di wilayah lokal.`
      ),
      evidenceSummary: `Terdapat ${webResult.sources.length} sumber web eksternal terverifikasi untuk periode ${internal.periodLabel}`,
      sourceIds: webIds,
      priorityScore: 76,
      createdAt: now,
    });
  } else {
    insights.push({
      id: generateId('mins'),
      reportId,
      jobId,
      category: 'COMPETITOR',
      claimLabel: 'DATA_NEEDED',
      analysisLayer: 'DIAGNOSTIC',
      title: 'Pembandingan Kompetitor Lokal Membutuhkan Verifikasi Lapangan',
      finding: cleanFlowingIndonesianProse(
        `Konektor pencarian web saat ini berada pada status ${webResult.connectorStatus} sehingga data tarif dan promosi kompetitor di Banjarbaru tidak dikarang secara otomatis dan memerlukan pengecekan lapangan atau aktivasi pencarian web.`
      ),
      evidenceSummary: `Status konektor pencarian web ${webResult.connectorStatus}`,
      sourceIds: primarySourceIds,
      priorityScore: 68,
      createdAt: now,
    });
  }

  return insights.sort((a, b) => b.priorityScore - a.priorityScore);
}

function buildRecommendations(
  reportId: string,
  insights: MarketingInsight[],
  internal: InternalMarketingSnapshot,
  webResult: WebSearchResult,
  now: number
): MarketingRecommendation[] {
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;
  const rev = internal.reviewsAndFeedback;
  const tx = internal.transactionsAndRevenue;

  const overloaded = ops.utilizationPct > 85 || ops.overdueOrdersCount >= 3;
  const highRework = ops.reworkRatePct >= 8;
  const recs: MarketingRecommendation[] = [];

  const firstInsightId = insights[0]?.id ?? null;

  if (overloaded) {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: firstInsightId,
      title: 'Tahan Promo Akuisisi Massal dan Aktifkan Slot Reservasi Terjadwal',
      category: 'CAPACITY',
      rationale: cleanFlowingIndonesianProse(
        `Tingkat utilization produksi saat ini mencapai ${ops.utilizationPct}% dengan ${ops.overdueOrdersCount} order yang melewati tenggat waktu. Menahan kampanye diskon volume sambil mengarahkan calon pelanggan ke sistem reservasi slot pengerjaan terjadwal akan melindungi kualitas pengerjaan teknisi, menjaga ketepatan service level agreement, dan mencegah penurunan rating kepuasan pelanggan.`
      ),
      targetMetrics: ['Ketepatan SLA Pengerjaan', 'Penurunan Rework Rate', 'Kepuasan Pelanggan'],
      impactScore: 9,
      confidenceScore: 9,
      easeScore: 8,
      iceScore: roundIce(9, 9, 8),
      estimatedCostLevel: 'ZERO_COST',
      estimatedCostRp: 0,
      urgency: 'IMMEDIATE',
      operationalFeasibility: 'HOLD_UNTIL_CAPACITY_FREE',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  } else {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: firstInsightId,
      title:
        cust.churnRiskOver45dCount > 0
          ? `Kampanye Reaktivasi WhatsApp Personal untuk ${cust.churnRiskOver45dCount} Pelanggan Lama`
          : 'Program Tindak Lanjut WhatsApp Empat Belas Hari Pasca Pengambilan Sepatu',
      category: 'RETENTION',
      rationale: cleanFlowingIndonesianProse(
        cust.churnRiskOver45dCount > 0
          ? `Database mencatat ${cust.churnRiskOver45dCount} pelanggan lama yang belum bertransaksi kembali lebih dari empat puluh lima hari dengan tingkat repeat order saat ini di angka ${cust.repeatRatePct ?? 0}%. Mengirimkan sapaan personal dan edukasi pemeriksaan sol sepatu melalui WhatsApp kepada pelanggan yang sudah mengenal kualitas ReShoes memiliki tingkat conversion rate jauh lebih tinggi dengan customer acquisition cost nol rupiah.`
          : `Membangun kebiasaan repeat order sejak kunjungan pertama melalui pesan pengingat perawatan berkala empat belas hari setelah sepatu selesai diambil akan memperkuat retention dan menaikkan customer lifetime value secara berkelanjutan.`
      ),
      targetMetrics: ['Kenaikan Repeat Order Rate', 'Transaksi Pelanggan Lama', 'Pertumbuhan CLV'],
      impactScore: 8,
      confidenceScore: 8,
      easeScore: 9,
      iceScore: roundIce(8, 8, 9),
      estimatedCostLevel: 'ZERO_COST',
      estimatedCostRp: 0,
      urgency: 'THIS_WEEK',
      operationalFeasibility: ops.utilizationPct > 70 ? 'MONITOR_CAPACITY' : 'SAFE',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (rev.reviewDataState === 'DATA_UNAVAILABLE') {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: insights.find((i) => i.category === 'CUSTOMER')?.id ?? firstInsightId,
      title: 'Kumpulkan Ulasan Google Maps dan Testimoni Foto Saat Serah Terima Sepatu',
      category: 'CUSTOMER',
      rationale: cleanFlowingIndonesianProse(
        'Data ulasan pelanggan di sistem masih kosong sehingga bukti sosial digital belum terbentuk secara optimal. Meminta pelanggan memberikan ulasan singkat di Google Maps tepat ketika mereka melihat hasil sepatu yang bersih dan sol yang kembali rapat saat serah terima di kasir akan memperkuat local SEO di Banjarbaru dan meningkatkan conversion rate calon pelanggan baru secara gratis.'
      ),
      targetMetrics: ['Jumlah Ulasan Google Maps', 'Skor Rating Rata-Rata', 'Pertanyaan Masuk Organik'],
      impactScore: 8,
      confidenceScore: 9,
      easeScore: 9,
      iceScore: roundIce(8, 9, 9),
      estimatedCostLevel: 'ZERO_COST',
      estimatedCostRp: 0,
      urgency: 'IMMEDIATE',
      operationalFeasibility: 'SAFE',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (highRework) {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: insights.find((i) => i.category === 'CAPACITY')?.id ?? firstInsightId,
      title: 'Perketat Standar Inspeksi Lem dan Struktur Bahan Sebelum Menambah Promosi',
      category: 'CAPACITY',
      rationale: cleanFlowingIndonesianProse(
        `Angka rework rate workshop saat ini tercatat sebesar ${ops.reworkRatePct}% yang berada di atas batas ideal. Memperketat pengecekan awal pada kondisi material EVA, rubber, leather, foxing, dan daya rekat lem sebelum sepatu masuk tahap akhir akan menaikkan first pass yield dan menjaga contribution margin tetap utuh saat volume order meningkat.`
      ),
      targetMetrics: ['Penurunan Rework Rate', 'Kenaikan First Pass Yield QC'],
      impactScore: 9,
      confidenceScore: 8,
      easeScore: 7,
      iceScore: roundIce(9, 8, 7),
      estimatedCostLevel: 'LOW',
      estimatedCostRp: 100_000,
      urgency: 'IMMEDIATE',
      operationalFeasibility: 'MONITOR_CAPACITY',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  } else {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: insights.find((i) => i.category === 'PRICING')?.id ?? firstInsightId,
      title: 'Tawarkan Paket Bundling Dua Pasang dan Layanan Pelindung Tambahan untuk Menaikkan AOV',
      category: 'PRICING',
      rationale: cleanFlowingIndonesianProse(
        tx.discountSharePct !== null && tx.discountSharePct > 10
          ? `Porsi potongan diskon periode ini cukup tinggi di angka ${tx.discountSharePct}%. Mengalihkan promo dari diskon harga ke paket bundling dua pasang sepatu atau kombinasi Reglue bersama Deep Clean akan menjaga contribution margin tetap tebal sekaligus menaikkan rata-rata jumlah pasang per transaksi yang saat ini berada di angka ${tx.avgPairsPerOrder} pasang.`
          : `Dengan rata-rata ${tx.avgPairsPerOrder} pasang sepatu per transaksi dan average order value sebesar ${fmtRp(tx.averageOrderValueRp)}, penawaran paket perawatan dua pasang atau kombinasi Reglue dan Deep Clean akan mendorong kenaikan nilai belanja per pelanggan tanpa menambah customer acquisition cost.`
      ),
      targetMetrics: ['Kenaikan Average Order Value', 'Jumlah Pasang per Transaksi', 'Ketahanan Contribution Margin'],
      impactScore: 8,
      confidenceScore: 7,
      easeScore: 8,
      iceScore: roundIce(8, 7, 8),
      estimatedCostLevel: 'LOW',
      estimatedCostRp: 150_000,
      urgency: 'THIS_WEEK',
      operationalFeasibility: overloaded ? 'HOLD_UNTIL_CAPACITY_FREE' : 'SAFE',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  }

  if (tx.marketingPromoOpexRp === 0 || webResult.connectorStatus !== 'OK') {
    recs.push({
      id: generateId('mrec'),
      reportId,
      insightId: insights.find((i) => i.category === 'PROMO')?.id ?? firstInsightId,
      title: 'Lengkapi Pencatatan Biaya OPEX Marketing dan Pemetaan Tiga Kompetitor Lokal Banjarbaru',
      category: 'MARKET',
      rationale: cleanFlowingIndonesianProse(
        'Agar perhitungan customer acquisition cost, return on investment kampanye, dan positioning harga layanan Reglue Specialist dibanding kompetitor lokal benar-benar akurat berbasis fakta, Owner disarankan mencatat setiap pengeluaran promosi pada modul OPEX serta memverifikasi kisaran tarif tiga penyedia jasa cuci sepatu di sekitar Banjarbaru.'
      ),
      targetMetrics: ['Akurasi Data CAC', 'Skor Kelengkapan Data Riset'],
      impactScore: 7,
      confidenceScore: 9,
      easeScore: 8,
      iceScore: roundIce(7, 9, 8),
      estimatedCostLevel: 'ZERO_COST',
      estimatedCostRp: 0,
      urgency: 'THIS_MONTH',
      operationalFeasibility: 'SAFE',
      requiresOwnerApproval: true,
      status: 'NEED_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    });
  }

  return recs.sort((a, b) => b.iceScore - a.iceScore);
}

function buildStarterCampaigns(
  recs: MarketingRecommendation[],
  internal: InternalMarketingSnapshot,
  now: number
): MarketingCampaignDraft[] {
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;
  const overloaded = ops.utilizationPct > 85;
  const topRec = recs[0];

  if (overloaded) {
    return [
      {
        id: generateId('mcamp'),
        recommendationId: topRec?.id ?? null,
        title: 'Reservasi Slot Prioritas Reglue Specialist dan Edukasi Perawatan Sol',
        channel: 'INSTAGRAM',
        targetSegment: 'Pelanggan Lokal Banjarbaru pada Saat Antrean Workshop Padat',
        objective: 'Menjaga kelancaran antrean produksi dan memperkuat positioning kualitas teknis tanpa perang diskon',
        headline: 'Jadwalkan Restorasi dan Perawatan Sepatumu Lebih Awal di ReShoes Banjarbaru',
        copyText: cleanFlowingIndonesianProse(
          'Antrean pengerjaan di workshop ReShoes Banjarbaru minggu ini sedang padat karena setiap pasang sepatu melewati pemeriksaan struktur upper, midsole, dan outsole serta proses quality control yang teliti. Agar sepatu kesayanganmu yang membutuhkan layanan Reglue, Deep Clean, Repaint, atau Reparasi dapat langsung masuk jadwal pengerjaan prioritas tanpa menunggu lama, silakan amankan slot penyerahan sepatu melalui WhatsApp Admin kami hari ini.'
        ),
        ctaText: 'Amankan Slot Penyerahan Sepatu via WhatsApp',
        promoOffer: 'Gratis konsultasi teknis struktur bahan dan pemeriksaan daya rekat sol awal',
        budgetRp: 0,
        status: 'PENDING_OWNER_APPROVAL',
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  return [
    {
      id: generateId('mcamp'),
      recommendationId: topRec?.id ?? null,
      title:
        cust.churnRiskOver45dCount > 0
          ? 'Sapaan Reaktivasi Pelanggan Lama dan Paket Perawatan Dua Pasang ReShoes'
          : 'Tindak Lanjut Kepuasan Pelanggan dan Paket Bundling Dua Pasang ReShoes',
      channel: 'WHATSAPP',
      targetSegment:
        cust.churnRiskOver45dCount > 0
          ? `Pelanggan Lama Belum Transaksi Lebih dari Empat Puluh Lima Hari Sebanyak ${cust.churnRiskOver45dCount} Profil`
          : 'Pelanggan Selesai Order dan Pelanggan Setia ReShoes Banjarbaru',
      objective: 'Meningkatkan repeat order dan average order value dengan contribution margin yang tetap sehat',
      headline: 'Sol Mulai Renggang atau Sepatu Harian Kusam Lagi, Saatnya Refresh Your Shoes di ReShoes',
      copyText: cleanFlowingIndonesianProse(
        'Halo Kak, terima kasih telah mempercayakan perawatan sepatunya di ReShoes Banjarbaru Reglue Specialist. Apabila sepatu kerja, sepatu olahraga, atau sneakers harian Kakak mulai tampak kusam atau bagian solnya mulai renggang, minggu ini kami membuka kuota layanan paket dua pasang untuk Cuci Deep Clean maupun Reglue dengan penanganan teknis sesuai jenis material sepatu Kakak. Cukup balas pesan WhatsApp ini atau kirimkan foto kondisi sepatunya untuk konsultasi gratis dan penjadwalan pengerjaan.'
      ),
      ctaText: 'Balas WhatsApp untuk Konsultasi Gratis dan Cek Jadwal',
      promoOffer: 'Nilai tambah gratis parfum antibakteri dan pemeriksaan lekatan sol menyeluruh untuk paket dua pasang',
      budgetRp: 0,
      status: 'PENDING_OWNER_APPROVAL',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function buildDeterministicIndonesianMarkdown(params: {
  focusTopic: string;
  internal: InternalMarketingSnapshot;
  webResult: WebSearchResult;
  sections: MarketingReportSection[];
  recommendations: MarketingRecommendation[];
}): string {
  const { focusTopic, internal, webResult, sections, recommendations } = params;
  const tx = internal.transactionsAndRevenue;
  const ops = internal.capacityAndOperations;
  const cust = internal.customerSegments;
  const cov = internal.dataCoverage;
  const rev = internal.reviewsAndFeedback;
  const topService = internal.servicesPerformance[0];
  const topChannel = tx.byOrderSource[0];

  const descSec = sections.find((s) => s.layer === 'DESCRIPTIVE')?.narrative ?? '';
  const diagSec = sections.find((s) => s.layer === 'DIAGNOSTIC')?.narrative ?? '';
  const predSec = sections.find((s) => s.layer === 'PREDICTIVE')?.narrative ?? '';
  const prescSec = sections.find((s) => s.layer === 'PRESCRIPTIVE')?.narrative ?? '';

  const executiveInsightProse = cleanFlowingIndonesianProse(
    `Laporan intelijen pemasaran ReShoes Banjarbaru untuk fokus ${focusTopic} pada periode ${internal.periodLabel} menunjukkan bahwa strategi pertumbuhan terbaik saat ini harus memadukan kekuatan positioning teknis ReShoes sebagai Reglue Specialist dengan keseimbangan kapasitas produksi nyata di workshop. Berdasarkan pembacaan database internal terverifikasi, tercatat ${cov.periodOrdersCount} order atau ${cov.periodShoesCount} pasang sepatu dengan recognized revenue yaitu pendapatan yang telah sah diakui sebesar ${fmtRp(tx.recognizedRevenueRp)} serta average order value atau nilai belanja rata-rata per transaksi sebesar ${fmtRp(tx.averageOrderValueRp)}. Dengan tingkat utilization teknisi sebesar ${ops.utilizationPct}% dan repeat order pelanggan di angka ${cust.repeatRatePct ?? 0}%, peluang pertumbuhan paling menguntungkan dalam waktu dekat berada pada pengaktifan kembali ${cust.churnRiskOver45dCount} pelanggan lama yang belum kembali lebih dari empat puluh lima hari serta peningkatan conversion rate melalui bukti hasil pengerjaan teknis dan ulasan Google Maps.`
  );

  const businessContextProse = cleanFlowingIndonesianProse(
    `ReShoes beroperasi di Banjarbaru Kalimantan Selatan dengan identitas utama sebagai Reglue Specialist yang mengusung semangat Refresh Your Shoes dan pesan komunikasi Sol Lepas Sambungkan Kembali. Berbeda dari layanan pencucian sepatu umum yang hanya membersihkan permukaan luar, ReShoes memiliki kompetensi teknis pada empat pilar layanan yaitu Cuci Deep Clean, Reglue, Repaint, dan Reparasi dengan standar pemeriksaan struktur upper, midsole, dan outsole pada material EVA, rubber, leather, foxing, sliwer welt, hingga sol Vibram. Seluruh rekomendasi pemasaran pada laporan ini diselaraskan dengan kapasitas riil ${ops.activeTechniciansCount} teknisi aktif, kondisi persediaan bahan kimia dan lem di gudang, serta perlindungan terhadap contribution margin agar pertumbuhan jumlah sepatu yang masuk benar-benar menghasilkan arus kas bersih bagi Owner.`
  );

  const researchFindingsProse = cleanFlowingIndonesianProse(
    `Pengumpulan bukti riset menggabungkan data transaksi kasir, laporan keuangan, antrean produksi, serta profil pelanggan yang telah disamarkan identitas pribadinya bersama konektor pencarian web eksternal yang saat ini berstatus ${webResult.connectorStatus}. Dari sisi internal, layanan ${topService ? topService.serviceName : 'perawatan dan restorasi sepatu'} menjadi tulang punggung pendapatan workshop sedangkan kanal kedatangan pelanggan didominasi oleh ${topChannel ? topChannel.source : 'transaksi langsung di kasir'}. ${
      webResult.connectorStatus === 'OK' && webResult.groundedSummary
        ? `Dari sisi eksternal, pemindaian ${webResult.sources.length} sumber web menunjukkan bahwa search intent atau niat pencarian konsumen lokal di Banjarbaru sangat mengutamakan kejelasan hasil pengerjaan lem sol yang rapi, ketahanan jahitan, serta respons konsultasi WhatsApp yang cepat. ${webResult.groundedSummary.slice(0, 420)}`
        : `Karena pencarian web eksternal berstatus ${webResult.connectorStatus}, sistem menjaga disiplin anti halusinasi dengan tidak mengarang daftar harga kompetitor di luar database dan memfokuskan temuan pada bukti operasional internal yang terverifikasi.`
    }`
  );

  const strategicInsightsProse = cleanFlowingIndonesianProse(
    `Bagi Owner ReShoes, kunci memenangkan pasar perawatan dan restorasi sepatu di Banjarbaru bukan terletak pada perang potongan harga yang menggerus gross margin, melainkan pada edukasi kualitas teknis yang membuat pelanggan paham mengapa sepatu dengan sol lepas atau material sensitif harus ditangani oleh Reglue Specialist. Ketika pelanggan melihat ketelitian pemeriksaan material midsole dan outsole serta kerapian hasil akhir tanpa sisa lem berlebih, kepercayaan merek akan meningkat dan mendorong peningkatan conversion rate organik dari mulut ke mulut maupun pencarian lokal. Selain itu, sinkronisasi antara tim kasir yang melayani WhatsApp dan tim teknisi di meja produksi wajib dijaga agar setiap janji waktu pengerjaan atau service level agreement terpenuhi tepat waktu.`
  );

  const limitationsProse = cleanFlowingIndonesianProse(
    `Laporan ini disusun dengan keterbukaan penuh terhadap batas ketersediaan data saat ini dimana skor kelengkapan data berada pada angka ${cov.coverageScorePct} dari seratus. ${
      !cov.predictiveReady
        ? `Riwayat transaksi aktif baru mencakup ${cov.distinctOrderDays} hari unik dari minimal ${cov.predictiveMinDaysRequired} hari dan ${cov.totalOrdersAllTime} order dari minimal ${cov.predictiveMinOrdersRequired} order sehingga proyeksi statistik jangka panjang sengaja ditahan.`
        : `Riwayat transaksi telah memenuhi syarat dasar analisis tren namun tetap membutuhkan pemantauan konsisten setiap minggu.`
    } ${
      rev.reviewDataState === 'DATA_UNAVAILABLE'
        ? `Data ulasan kepuasan pelanggan di modul internal masih kosong sehingga evaluasi sentimen kualitatif pelanggan belum dapat dihitung otomatis.`
        : ''
    } ${
      tx.marketingPromoOpexRp === 0
        ? `Pencatatan pengeluaran promosi pada modul OPEX marketing juga masih bernilai Rp0 sehingga perhitungan customer acquisition cost masih memerlukan kelengkapan input biaya dari Owner.`
        : ''
    } Seluruh keterbatasan ini dicantumkan secara jujur agar Owner dapat mengambil keputusan dengan pijakan fakta yang jernih.`
  );

  const sourcesProse = cleanFlowingIndonesianProse(
    `Sumber data primer dalam laporan ini berasal dari pembacaan langsung database operasional ReShoes Banjarbaru pada periode ${internal.periodLabel} yang mencakup agregasi transaksi kasir, rincian laba rugi dan contribution margin, utilisasi kapasitas teknisi, inspeksi quality control, serta kesiapan stok bahan baku dengan perlindungan privasi pelanggan secara otomatis. ${
      webResult.sources.length > 0
        ? `Sumber eksternal dilengkapi oleh ${webResult.sources.length} referensi web terindeks melalui pencarian Google Search grounding yang dicatat beserta domain dan waktu aksesnya pada daftar sumber di bawah.`
        : `Pada sesi analisis ini belum terdapat tambahan rujukan halaman web eksternal sehingga seluruh angka mengacu murni pada fakta internal workshop.`
    } Setiap rekomendasi dan draf kampanye yang dihasilkan berstatus menunggu persetujuan Owner dan tidak akan mengubah harga layanan atau mengirim pesan keluar tanpa otorisasi langsung dari Owner.`
  );

  const lines: string[] = [];
  lines.push(`# Laporan Intelijen Pemasaran ReShoes Banjarbaru untuk ${focusTopic}`);
  lines.push('');
  lines.push('## 1. Executive Insight');
  lines.push('');
  lines.push(executiveInsightProse);
  lines.push('');
  lines.push('## 2. Business Context');
  lines.push('');
  lines.push(businessContextProse);
  lines.push('');
  lines.push('| Indikator Kinerja Utama | Nilai Terukur Periode Ini | Konteks Operasional dan Keuangan |');
  lines.push('| --- | --- | --- |');
  lines.push(`| Volume Order dan Pasang Sepatu | ${cov.periodOrdersCount} order dan ${cov.periodShoesCount} pasang | Riwayat akumulasi ${cov.totalOrdersAllTime} order dalam ${cov.distinctOrderDays} hari aktif |`);
  lines.push(`| Recognized Revenue dan Average Order Value | ${fmtRp(tx.recognizedRevenueRp)} dan AOV ${fmtRp(tx.averageOrderValueRp)} | Nilai pendapatan terakui dan rata-rata belanja per nota |`);
  lines.push(`| Contribution Profit dan Margin | ${fmtRp(tx.contributionProfitRp)} atau ${tx.contributionMarginPct !== null ? `${tx.contributionMarginPct}%` : 'Belum tersedia'} | Laba kontribusi setelah biaya bahan kimia dan upah teknisi |`);
  lines.push(`| Retention Rate dan Pelanggan Pasif | ${cust.repeatRatePct !== null ? `${cust.repeatRatePct}%` : 'Belum tersedia'} dan ${cust.churnRiskOver45dCount} profil pasif | Dari total ${cust.totalCustomers} profil pelanggan dengan privasi terlindungi |`);
  lines.push(`| Utilization Kapasitas dan Rework Rate | Utilization ${ops.utilizationPct}% dan Rework ${ops.reworkRatePct}% | Order melewati tenggat waktu tercatat ${ops.overdueOrdersCount} order |`);
  lines.push(`| OPEX Marketing dan Customer Acquisition Cost | ${fmtRp(tx.marketingPromoOpexRp)} dan CAC ${tx.estimatedCacRp !== null ? fmtRp(tx.estimatedCacRp) : 'Data belum tersedia'} | Biaya akuisisi rata-rata untuk setiap pelanggan baru |`);
  lines.push('');
  lines.push('## 3. Research Findings');
  lines.push('');
  lines.push(researchFindingsProse);
  lines.push('');
  lines.push('## 4. Descriptive Analysis');
  lines.push('');
  lines.push(descSec);
  lines.push('');
  lines.push('## 5. Diagnostic Analysis');
  lines.push('');
  lines.push(diagSec);
  lines.push('');
  lines.push('## 6. Predictive Analysis');
  lines.push('');
  lines.push(predSec);
  lines.push('');
  lines.push('## 7. Prescriptive Analysis');
  lines.push('');
  lines.push(prescSec);
  lines.push('');
  lines.push('## 8. Strategic Insights for Owner');
  lines.push('');
  lines.push(strategicInsightsProse);
  lines.push('');
  lines.push('## 9. Priority Action Plan');
  lines.push('');
  lines.push('| Skala Prioritas | Langkah Tindakan Strategis | Skor ICE | Estimasi Biaya | Kesiapan Kapasitas | Status Persetujuan |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  recommendations.forEach((r, idx) => {
    lines.push(
      `| P${idx + 1} | ${r.title} | ${r.iceScore} | ${fmtRp(r.estimatedCostRp)} | ${r.operationalFeasibility} | Menunggu Persetujuan Owner |`
    );
  });
  lines.push('');
  lines.push('## 10. KPI and Evaluation');
  lines.push('');
  lines.push('| Metrik Evaluasi Utama | Posisi Saat Ini | Sasaran Perbaikan Terukur | Metode Evaluasi di Sistem ReShoes |');
  lines.push('| --- | --- | --- | --- |');
  lines.push(`| Average Order Value | ${fmtRp(tx.averageOrderValueRp)} | Menaikkan nilai belanja per transaksi lewat paket dua pasang | Pantau rata-rata nilai nota mingguan di kasir POS |`);
  lines.push(`| Repeat Order dan Retention Rate | ${cust.repeatRatePct !== null ? `${cust.repeatRatePct}%` : '0%'} | Mengaktifkan kembali sebagian dari ${cust.churnRiskOver45dCount} pelanggan pasif | Evaluasi jumlah transaksi dari pelanggan lama setiap akhir minggu |`);
  lines.push(`| Contribution Margin | ${tx.contributionMarginPct !== null ? `${tx.contributionMarginPct}%` : 'Belum tersedia'} | Menjaga margin kontribusi tetap sehat di atas target Owner | Bandingkan pendapatan layanan terhadap pemakaian bahan dan upah |`);
  lines.push(`| Utilization dan Ketepatan SLA | Utilization ${ops.utilizationPct}% dan Rework ${ops.reworkRatePct}% | Menjaga utilization di bawah 85% dan menekan rework | Pantau papan antrean produksi dan hasil inspeksi quality control |`);
  lines.push('');
  lines.push('## 11. Limitations');
  lines.push('');
  lines.push(limitationsProse);
  lines.push('');
  lines.push('## 12. Sources');
  lines.push('');
  lines.push(sourcesProse);

  return lines.join('\n');
}

async function synthesizeExecutiveProseWithGemini(params: {
  focusTopic: string;
  queryText: string;
  internal: InternalMarketingSnapshot;
  webResult: WebSearchResult;
  sections: MarketingReportSection[];
  recommendations: MarketingRecommendation[];
  fallbackMarkdown: string;
}): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) return params.fallbackMarkdown;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const compactContext = {
      focusTopic: params.focusTopic,
      queryText: params.queryText,
      brandProfile: {
        brandName: 'ReShoes',
        positioning: 'REGLUE SPECIALIST',
        tagline: 'Refresh Your Shoes',
        campaignLine: 'Sol Lepas Sambungkan Kembali',
        location: 'Banjarbaru Kalimantan Selatan',
        coreServices: ['Cuci Deep Clean', 'Reglue', 'Repaint', 'Reparasi'],
        technicalMaterials: ['upper', 'midsole', 'outsole', 'EVA', 'rubber', 'leather', 'foxing', 'sliwer welt', 'Vibram'],
      },
      periodLabel: params.internal.periodLabel,
      dataCoverage: params.internal.dataCoverage,
      transactionsAndRevenue: params.internal.transactionsAndRevenue,
      topServices: params.internal.servicesPerformance.slice(0, 6),
      customerSegments: params.internal.customerSegments,
      capacityAndOperations: params.internal.capacityAndOperations,
      reviewsAndFeedback: params.internal.reviewsAndFeedback,
      inventoryReadiness: params.internal.inventoryReadiness,
      triggers: params.internal.triggers,
      webConnector: {
        status: params.webResult.connectorStatus,
        sourcesCount: params.webResult.sources.length,
        sources: params.webResult.sources.slice(0, 5).map((s) => ({
          title: s.title,
          url: s.url,
          domain: s.domain,
          accessedAt: new Date(s.accessedAt).toISOString(),
        })),
        groundedSummary: params.webResult.groundedSummary.slice(0, 1200),
      },
      recommendations: params.recommendations.map((r) => ({
        title: r.title,
        iceScore: r.iceScore,
        estimatedCostRp: r.estimatedCostRp,
        operationalFeasibility: r.operationalFeasibility,
        rationale: r.rationale,
      })),
    };

    const prompt = `Anda adalah Chief Marketing Strategist, Market Researcher, Growth Analyst, dan Operational-Aware Business Advisor eksklusif untuk Owner ReShoes Banjarbaru Kalimantan Selatan dengan positioning REGLUE SPECIALIST, tagline Refresh Your Shoes, dan layanan utama Cuci Deep Clean, Reglue, Repaint, serta Reparasi.

Susun Laporan Intelijen Pemasaran Eksekutif lengkap mengikuti 12 bagian standar berikut secara berurutan:
## 1. Executive Insight
## 2. Business Context
## 3. Research Findings
## 4. Descriptive Analysis
## 5. Diagnostic Analysis
## 6. Predictive Analysis
## 7. Prescriptive Analysis
## 8. Strategic Insights for Owner
## 9. Priority Action Plan
## 10. KPI and Evaluation
## 11. Limitations
## 12. Sources

ATURAN GAYA PENULISAN WAJIB:
1. Tulis seluruh penjelasan dalam bentuk paragraf mengalir dalam bahasa Indonesia persuasif sederhana yang mudah dipahami Owner tetapi tetap mempertahankan istilah teknis secara alami seperti positioning, conversion rate, customer acquisition, retention, gross margin, contribution margin, average order value, customer lifetime value, customer acquisition cost, search intent, funnel, AARRR, CRO, SEO, ROI, first pass yield, utilization, dan SLA beserta penjelasan singkat yang menyatu di dalam kalimat.
2. JANGAN gunakan tanda baca yang tidak perlu di dalam paragraf narasi. Jangan gunakan tanda kurung siku seperti [FACT] atau [INFERENCE], jangan gunakan tanda hubung panjang em dash, jangan gunakan garis miring, jangan gunakan tanda kurung bertumpuk, jangan gunakan tanda kutip, jangan gunakan titik dua atau titik koma di tengah kalimat narasi, dan jangan gunakan daftar bullet di bagian narasi. Gunakan kalimat utuh yang bersih dan mengalir hanya dengan koma dan titik standar.
3. Tabel Markdown hanya boleh digunakan pada bagian Business Context untuk ringkasan metrik, bagian Priority Action Plan untuk tabel prioritas P1 sampai P4 beserta skor ICE, dan bagian KPI and Evaluation.
4. DILARANG mengarang angka pendapatan, jumlah order, nama kompetitor, harga kompetitor, atau klaim pasar yang tidak ada pada data JSON terverifikasi di bawah.
5. Jika dataCoverage.predictiveReady bernilai false, wajib cantumkan kalimat ini di dalam bagian Predictive Analysis: Predictive analysis belum dapat dilakukan secara bertanggung jawab karena data historis belum mencukupi. Agent merekomendasikan pengumpulan data transaksi harian, sumber inquiry, dan ulasan pelanggan selama minimal empat belas hari pengamatan aktif.

DATA KONTEKS TERVERIFIKASI JSON
${JSON.stringify(compactContext)}`;

    const response = await ai.models.generateContent({
      model: SYNTHESIS_MODEL,
      contents: prompt,
    });
    const rawText = (response.text ?? '').trim();
    if (rawText.length >= 240) {
      return cleanFlowingIndonesianProse(rawText);
    }
    return params.fallbackMarkdown;
  } catch {
    return params.fallbackMarkdown;
  }
}

export async function runMarketingResearchAnalysis(
  params: RunMarketingResearchParams
): Promise<RunMarketingResearchResult> {
  const {
    engine,
    actorId,
    actorName,
    focusTopic: rawTopic,
    queryText: rawQuery,
    jobType = 'MANUAL_QUERY',
    includeWebResearch = true,
    periodFilter = 'THIS_MONTH',
    webProvider = defaultWebResearchProvider,
  } = params;

  const settings = engine.getMarketingAgentSettings(actorId);
  const snap = engine.getFullSnapshot();
  const internal = collectInternalMarketingData(snap, settings, { periodFilter });
  const now = Date.now();

  const focusTopic = (rawTopic || '').trim() || 'Strategi Pertumbuhan dan Retensi ReShoes Banjarbaru';
  const queryText =
    (rawQuery || '').trim() ||
    `tren pasar layanan cuci sepatu reglue shoe care dan strategi promosi lokal ${settings.marketRegion}`;

  const jobId = generateId('mjob');
  const reportId = generateId('mrpt');
  const idempotencyKey = `mkt:${actorId}:${jobType}:${periodFilter}:${includeWebResearch ? 'web' : 'int'}:${focusTopic.toLowerCase().slice(0, 60)}`;

  const webStatus = webProvider.getStatus(settings);
  const webResult: WebSearchResult =
    includeWebResearch && settings.webResearchEnabled
      ? await webProvider.search(queryText, jobId, settings)
      : {
          connectorStatus: settings.webResearchEnabled ? webStatus.status : 'DISABLED_BY_OWNER',
          query: queryText,
          groundedSummary: '',
          sources: [],
          errorMessage: settings.webResearchEnabled
            ? webStatus.reason
            : 'Riset web tidak disertakan pada sesi ini.',
        };

  const internalSource: MarketingResearchSource = {
    id: generateId('msrc'),
    jobId,
    sourceType: 'INTERNAL_DB',
    title: `Database Internal Workshop ReShoes Periode ${internal.periodLabel}`,
    url: null,
    domain: 'internal://reshoes-sqlite',
    snippet: `Tercatat ${internal.dataCoverage.periodOrdersCount} order periode ini dan ${internal.dataCoverage.totalOrdersAllTime} order total dalam ${internal.dataCoverage.distinctOrderDays} hari aktif dengan skor kelengkapan data ${internal.dataCoverage.coverageScorePct}% serta utilization workshop ${internal.capacityAndOperations.utilizationPct}%.`,
    accessedAt: now,
    verificationStatus: 'VERIFIED',
    trustTier: 'PRIMARY_DATA',
    relevanceNotes: 'Agregasi langsung transaksi kasir POS, laporan keuangan, antrean produksi, profil pelanggan terproteksi, dan persediaan bahan.',
  };

  const allSources = [internalSource, ...webResult.sources];
  const sections = buildFourLayerSections(internal, webResult, focusTopic);
  const insights = buildInsights(reportId, jobId, internal, webResult, [internalSource.id], now);
  const recommendations = buildRecommendations(reportId, insights, internal, webResult, now);
  const starterCampaigns = buildStarterCampaigns(recommendations, internal, now);

  const fallbackMarkdown = buildDeterministicIndonesianMarkdown({
    focusTopic,
    internal,
    webResult,
    sections,
    recommendations,
  });

  const narrativeMarkdown = await synthesizeExecutiveProseWithGemini({
    focusTopic,
    queryText,
    internal,
    webResult,
    sections,
    recommendations,
    fallbackMarkdown,
  });

  const confidenceLevel: MarketingConfidenceLevel =
    internal.dataCoverage.coverageScorePct >= 75 && webResult.connectorStatus === 'OK'
      ? 'HIGH'
      : internal.dataCoverage.coverageScorePct >= 40 || internal.dataCoverage.totalOrdersAllTime > 0
        ? 'MEDIUM'
        : 'LOW';

  const predictiveStatus = internal.dataCoverage.predictiveReady ? 'READY' : 'INSUFFICIENT_HISTORY';

  const report: MarketingReport = {
    id: reportId,
    jobId,
    title: `${focusTopic} pada Periode ${internal.periodLabel}`,
    periodLabel: internal.periodLabel,
    reportType: mapJobTypeToReportType(jobType),
    confidenceLevel,
    dataCoverageScore: internal.dataCoverage.coverageScorePct,
    predictiveStatus,
    narrativeMarkdown,
    sections,
    metricsSummary: {
      periodOrdersCount: internal.dataCoverage.periodOrdersCount,
      periodShoesCount: internal.dataCoverage.periodShoesCount,
      recognizedRevenueRp: internal.transactionsAndRevenue.recognizedRevenueRp,
      averageOrderValueRp: internal.transactionsAndRevenue.averageOrderValueRp,
      contributionMarginPct: internal.transactionsAndRevenue.contributionMarginPct,
      repeatRatePct: internal.customerSegments.repeatRatePct,
      churnRiskOver45dCount: internal.customerSegments.churnRiskOver45dCount,
      utilizationPct: internal.capacityAndOperations.utilizationPct,
      reworkRatePct: internal.capacityAndOperations.reworkRatePct,
      marketingPromoOpexRp: internal.transactionsAndRevenue.marketingPromoOpexRp,
      estimatedCacRp: internal.transactionsAndRevenue.estimatedCacRp,
      webSourcesCount: webResult.sources.length,
    },
    sourceIds: allSources.map((s) => s.id),
    createdByName: actorName,
    createdAt: now,
  };

  const hasWebIssues =
    includeWebResearch &&
    settings.webResearchEnabled &&
    (webResult.connectorStatus === 'UNCONFIGURED' ||
      webResult.connectorStatus === 'ERROR' ||
      webResult.connectorStatus === 'NO_RESULTS');

  const job: MarketingResearchJob = {
    id: jobId,
    jobType,
    focusTopic,
    queryText,
    status: internal.dataCoverage.totalOrdersAllTime === 0 || hasWebIssues ? 'PARTIAL_DATA' : 'COMPLETED',
    webResearchRequested: Boolean(includeWebResearch && settings.webResearchEnabled),
    webResearchUsed: webResult.connectorStatus === 'OK',
    internalConnectorStatus: internal.dataCoverage.totalOrdersAllTime > 0 ? 'OK' : 'EMPTY_DB',
    webConnectorStatus: webResult.connectorStatus,
    summary: `Berhasil menyusun ${insights.length} temuan insight dan ${recommendations.length} rekomendasi prioritas ICE dari ${allSources.length} sumber data dengan status prediktif ${predictiveStatus}.`,
    idempotencyKey,
    triggeredById: actorId,
    triggeredByName: actorName,
    createdAt: now,
    completedAt: Date.now(),
    errorMessage: webResult.errorMessage ?? null,
  };

  const log: MarketingAgentLog = {
    id: generateId('mlog'),
    jobId,
    actorId,
    actorName,
    action: `MKT_RUN_${jobType}`,
    status: job.status === 'COMPLETED' ? 'SUCCESS' : 'PARTIAL',
    message: `Riset intelijen pemasaran untuk topik ${focusTopic} selesai dijalankan dengan status ${job.status} dan cakupan data ${internal.dataCoverage.coverageScorePct}%.`,
    createdAt: Date.now(),
  };

  const saved = engine.saveMarketingResearchBundle(actorId, {
    job,
    sources: allSources,
    report,
    insights,
    recommendations,
    starterCampaigns,
    log,
  });

  return {
    job,
    report,
    insights,
    recommendations,
    sources: allSources,
    triggers: internal.triggers,
    webStatus,
    snapshot: saved.snapshot,
    deduplicated: saved.deduplicated,
    existingReportId: saved.existingReportId,
  };
}
