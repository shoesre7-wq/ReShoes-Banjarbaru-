import type {
  AuditReport,
  AuditReportSection,
  DimensionAuditResult,
  DimensionIntelligenceInsight,
  StrategicOption,
} from './types.ts';

function buildStrategicOptions(dim: DimensionAuditResult, targetModules: string[]): StrategicOption[] {
  const modLabel = targetModules[0] ?? 'modul terkait';
  return [
    {
      tier: 'Quick Fix',
      title: `Mitigasi Cepat pada ${dim.label}`,
      description: `Menutup temuan prioritas tertinggi pada ${modLabel} tanpa mengubah kontrak API atau struktur data.`,
      pros: ['Waktu pengerjaan singkat (< 1 jam)', 'Risiko regresi rendah'],
      cons: ['Tidak menyentuh akar masalah struktural jika modul terlalu besar'],
      risk: 'Rendah — perubahan terisolasi dan dapat langsung di-retest.',
      whenToUse: 'Saat butuh pengamanan cepat sebelum rilis mendesak.',
    },
    {
      tier: 'Standard Engineering Fix',
      title: `Perbaikan Terstandar & Penambahan Test Regresi ${dim.label}`,
      description: `Memperbaiki seluruh temuan pada ${dim.label} disertai penambahan test otomatis agar kasus berulang terdeteksi.`,
      pros: ['Menutup celah sekaligus mengunci kualitas via test suite', 'Dapat direproduksi lintas lingkungan'],
      cons: ['Memerlukan koordinasi uji regresi lengkap'],
      risk: 'Rendah–Menengah — divalidasi ulang oleh UWSAE fase retest.',
      whenToUse: 'Direkomendasikan sebagai standar perbaikan sprint reguler.',
    },
    {
      tier: 'Structural Refactoring',
      title: `Pemisahan Modul & Hardening Arsitektur ${dim.label}`,
      description: `Memecah komponen/handler monolitik di ${modLabel} dan menerapkan middleware/guard terpusat.`,
      pros: ['Mengurangi kompleksitas jangka panjang', 'Meningkatkan readability dan maintainability'],
      cons: ['Membutuhkan waktu lebih lama dan cakupan QA menyeluruh'],
      risk: 'Menengah — butuh validasi E2E pada seluruh alur pengguna terkait.',
      whenToUse: 'Saat ukuran file > 1.200 baris atau temuan berulang di area yang sama.',
    },
    {
      tier: 'Long-Term Architectural Improvement',
      title: `Otomatisasi CI Quality Gate untuk ${dim.label}`,
      description: `Mengintegrasikan eksekusi UWSAE ke pipeline CI/CD untuk memblokir regresi sebelum merge.`,
      pros: ['Mencegah temuan baru masuk ke cabang utama', 'Skor audit historis terpantau otomatis'],
      cons: ['Membutuhkan setup CI runner dan durasi pipeline tambahan'],
      risk: 'Rendah setelah pipeline terkonfigurasi dengan baik.',
      whenToUse: 'Untuk operasional jangka panjang multi-developer dan rilis berkala.',
    },
  ];
}

export function generateIntelligenceInsights(report: Omit<AuditReport, 'intelligence' | 'reportSections'>): DimensionIntelligenceInsight[] {
  return report.dimensions.map((dim) => {
    const dimTests = report.tests.filter((t) => t.dimension === dim.dimension);
    const dimFindings = report.findings.filter((f) => f.dimension === dim.dimension);
    const targetModules = [...new Set(dimFindings.map((f) => f.affectedFile).filter(Boolean) as string[])];
    const failedOrWarn = dimTests.filter((t) => t.status === 'FAIL' || t.status === 'WARNING');
    const blocked = dimTests.filter((t) => t.status === 'BLOCKED');

    const descriptiveAnalysis =
      dim.status === 'NOT_TESTED'
        ? `Dimensi ${dim.label} belum dieksekusi pada sesi audit ini sehingga tidak terdapat hasil pengujian aktual.`
        : `Pada dimensi ${dim.label}, UWSAE menjalankan ${dimTests.length} skenario pemeriksaan dengan hasil ${dim.passedChecks} PASS, ${dim.failedChecks} FAIL, ${dim.warningChecks} WARNING, dan ${dim.blockedChecks} BLOCKED (cakupan ${dim.coveragePercent}%, skor ${dim.score ?? 'N/A'}/100). Komponen yang tercakup meliputi ${targetModules.join(', ') || 'seluruh modul yang terdeteksi oleh repository scanner'}.`;

    const rootCauseLines =
      dimFindings.length > 0
        ? dimFindings.map((f) => `[${f.findingId}] ${f.rootCause}`).join(' ')
        : blocked.length > 0
          ? `Sebagian pemeriksaan berstatus BLOCKED karena keterbatasan lingkungan: ${blocked.map((b) => b.actualResult).join('; ')}.`
          : `Tidak ditemukan penyimpangan kritikal pada pengujian ${dim.label} yang telah dijalankan.`;

    const diagnosticAnalysis =
      dimFindings.length > 0
        ? `Teridentifikasi ${dimFindings.length} temuan teknis pada ${dim.label}. Akar masalah utama: ${rootCauseLines}`
        : `Pemeriksaan ${dim.label} tidak memunculkan temuan kerentanan/kegagalan aktif. ${blocked.length > 0 ? rootCauseLines : 'Kontrol dan kontrak modul bekerja konsisten dengan ekspektasi pengujian.'}`;

    const hasCritOrHigh = dimFindings.some((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH');

    const impactAnalysis = {
      endUserExperience:
        dim.dimension === 'performance' || dim.dimension === 'compatibility' || dim.dimension === 'accessibility'
          ? hasCritOrHigh || failedOrWarn.length > 0
            ? `Berpotensi memengaruhi kecepatan muat, kelancaran interaksi, atau keterbacaan layar pengguna pada kondisi tertentu.`
            : `Pengalaman pengguna akhir terpantau stabil pada metrik dan breakpoint yang diuji.`
          : hasCritOrHigh
            ? `Gangguan atau kegagalan fungsional dapat langsung menghambat alur kerja pengguna.`
            : `Tidak ada dampak degradasi langsung terhadap pengalaman pengguna akhir.`,
      operationalEfficiency:
        dimFindings.length > 0
          ? `Memerlukan alokasi waktu perbaikan terarah pada ${targetModules.slice(0, 3).join(', ') || dim.label}.`
          : `Operasional sistem efisien dan siap menjaga ritme kerja harian.`,
      dataIntegrity:
        dim.dimension === 'functional_integrity' || dim.dimension === 'reliability'
          ? hasCritOrHigh
            ? `Kegagalan validasi atau transaksi berisiko menimbulkan inkonsistensi data.`
            : `Integritas transaksi, validasi input, dan ketahanan data terverifikasi baik.`
          : `Tidak berdampak negatif terhadap konsistensi penyimpanan data.`,
      security:
        dim.dimension === 'security'
          ? dimFindings.length > 0
            ? `Terdapat ${dimFindings.length} temuan keamanan (${dimFindings.map((f) => f.findingId).join(', ')}) yang memengaruhi postur pertahanan aplikasi.`
            : `Pemeriksaan keamanan statis dan header tidak menemukan celah kritikal/tinggi.`
          : `Tidak memicu eksposur keamanan baru secara langsung.`,
      businessContinuity:
        report.productionReadiness === 'BLOCKED' && hasCritOrHigh
          ? `Menjadi penghambat rilis produksi sampai perbaikan terverifikasi ulang.`
          : `Keberlangsungan operasional tetap terjaga.`,
      applicationScalability:
        dim.dimension === 'code_quality' || dim.dimension === 'performance'
          ? dimFindings.length > 0
            ? `Ukuran modul besar atau aset tak teroptimasi dapat memperlambat pengembangan dan kapasitas beban tinggi.`
            : `Struktur kode dan latensi beban terpantau siap berkembang.`
          : `Skalabilitas arsitektur tidak terhambat pada dimensi ini.`,
    };

    const actions =
      dimFindings.length > 0
        ? dimFindings.map((f) => `${f.findingId}: ${f.recommendation.proposedSolution}`)
        : blocked.length > 0
          ? blocked.map((b) => `Lengkapi prasyarat lingkungan untuk membuka pengujian ${b.testId}: ${b.actualResult}`)
          : [`Pertahankan baseline ${dim.label} dengan eksekusi UWSAE berkala sebelum rilis.`];

    return {
      dimension: dim.dimension,
      dimensionLabel: dim.label,
      descriptiveAnalysis,
      diagnosticAnalysis,
      impactAnalysis,
      prescriptiveAnalysis: {
        summary:
          dimFindings.length > 0
            ? `Prioritaskan penyelesaian ${dimFindings.length} temuan pada ${dim.label} secara bertahap dan lakukan retest.`
            : `Pertahankan kontrol kualitas ${dim.label} dan jalankan pengujian manual/lingkungan yang masih berstatus NOT_TESTED/BLOCKED bila tersedia.`,
        recommendedActions: actions,
        executionOrder:
          dimFindings.length > 0
            ? dimFindings
                .slice()
                .sort((a, b) => b.riskScore - a.riskScore)
                .map((f, idx) => `${idx + 1}. Selesaikan ${f.findingId} (${f.riskCategory}, Risk=${f.riskScore}) pada ${f.affectedFile ?? f.module}`)
            : ['1. Jalankan regresi berkala pada lingkungan staging/production.'],
        complexity: hasCritOrHigh ? 'HIGH' : dimFindings.length > 0 ? 'MEDIUM' : 'LOW',
        targetModules: targetModules.length > 0 ? targetModules : [dim.label],
        expectedResult: `Skor dimensi ${dim.label} meningkat >= 90/100 tanpa temuan UNRESOLVED berisiko tinggi.`,
        validationCriteria: `Eksekusi ulang UWSAE pada modul ${dim.label} menghasilkan status PASS dengan evidence terlampir.`,
      },
      strategicRecommendations: buildStrategicOptions(dim, targetModules),
    };
  });
}

export function generateReportSections(report: Omit<AuditReport, 'reportSections'>): AuditReportSection[] {
  const stack = report.repository.technologyStack;
  const fCounts = report.counts;

  const findDim = (id: string) => report.dimensions.find((d) => d.dimension === id);
  const topFindings = report.findings
    .slice()
    .sort((a, b) => b.riskScore - a.riskScore)
    .slice(0, 10);

  return [
    {
      number: 1,
      title: 'Executive Summary',
      summary: `Skor Keseluruhan: ${report.overallScore ?? 'N/A'}/100 (${report.classification}) · Kesiapan Produksi: ${report.productionReadiness}`,
      details: [
        `Cakupan Audit: ${report.coveragePercent}% · Confidence: ${report.confidencePercent}%`,
        `Total Pengujian: ${fCounts.totalTests} (PASS: ${fCounts.passed}, FAIL: ${fCounts.failed}, WARNING: ${fCounts.warnings}, BLOCKED: ${fCounts.blocked}, NOT_TESTED: ${fCounts.notTested})`,
        `Total Temuan: ${fCounts.totalFindings} (Critical: ${fCounts.criticalFindings}, High: ${fCounts.highFindings}, Medium: ${fCounts.mediumFindings}, Low: ${fCounts.lowFindings})`,
        `Catatan Kesiapan Produksi: ${report.productionReadinessReason}`,
      ],
    },
    {
      number: 2,
      title: 'Audit Scope & Methodology',
      summary: `Audit independen berbasis bukti nyata pada target ${report.config.targetPath} (environment: ${report.config.environment}).`,
      details: [
        `Target URL Uji Dinamis: ${report.config.targetUrl ?? 'Tidak tersedia (hanya audit statis)'}`,
        report.weightingMethodology,
        'Seluruh kesimpulan memisahkan secara eksplisit status PASS, FAIL, WARNING, BLOCKED, NOT_TESTED, dan NOT_APPLICABLE.',
      ],
    },
    {
      number: 3,
      title: 'Technology Stack Assessment',
      summary: `Bahasa: ${stack.primaryLanguages.join(', ') || '-'} · Adapter aktif: ${stack.detectedAdapters.join(', ') || '-'}`,
      details: [
        `Frontend: ${stack.frontendFrameworks.join(', ') || 'None'} · Styling: ${stack.stylingSystems.join(', ') || 'None'}`,
        `Backend: ${stack.backendFrameworks.join(', ') || 'None'} · API: ${stack.apiProtocols.join(', ') || 'None'}`,
        `Database: ${stack.databases.join(', ') || 'None'} · Infrastruktur: ${stack.infrastructure.join(', ') || 'None'}`,
      ],
    },
    {
      number: 4,
      title: 'Repository Architecture Analysis',
      summary: `${report.repository.totalFiles} file (${report.repository.totalLines.toLocaleString('en-US')} baris), ${report.repository.routes.length} endpoint API, ${report.repository.dependencyGraph.edgeCount} relasi impor.`,
      details: [
        `Entry Points: ${report.repository.entryPoints.join(', ') || 'None'}`,
        `Broken Imports: ${report.repository.dependencyAnalysis.brokenImports.length} · Circular Dependencies: ${report.repository.dependencyAnalysis.circularDependencies.length}`,
        `Unused Dependencies: ${report.repository.dependencyAnalysis.unusedDependencies.join(', ') || '0'} · Unused Candidate Files: ${report.repository.dependencyAnalysis.unusedCandidateFiles.length}`,
      ],
    },
    {
      number: 5,
      title: 'Functional Testing Results',
      summary: findDim('functional_integrity')?.summary ?? 'Not executed',
      details: report.tests
        .filter((t) => t.dimension === 'functional_integrity')
        .slice(0, 15)
        .map((t) => `[${t.status}] ${t.testId}: ${t.scenario} -> ${t.actualResult}`),
    },
    {
      number: 6,
      title: 'Code Quality Assessment',
      summary: findDim('code_quality')?.summary ?? 'Not executed',
      details: report.tests
        .filter((t) => t.dimension === 'code_quality')
        .map((t) => `[${t.status}] ${t.testId}: ${t.scenario} -> ${t.actualResult}`),
    },
    {
      number: 7,
      title: 'Performance Assessment',
      summary: findDim('performance')?.summary ?? 'Not executed',
      details: [
        `Bundle JS: ${(report.performance.bundleStats.totalJsBytes / 1024).toFixed(1)} KB · CSS: ${(report.performance.bundleStats.totalCssBytes / 1024).toFixed(1)} KB`,
        report.performance.coreWebVitals.measured
          ? `CWV: TTFB=${report.performance.coreWebVitals.ttfbMs}ms, FCP=${report.performance.coreWebVitals.fcpMs}ms, LCP=${report.performance.coreWebVitals.lcpMs}ms, CLS=${report.performance.coreWebVitals.cls}`
          : `CWV: ${report.performance.coreWebVitals.status} (${report.performance.coreWebVitals.reason})`,
        ...report.performance.loadTests.map(
          (l) => `Load c=${l.concurrency} (${l.scenario}): avg=${l.avgLatencyMs}ms, p95=${l.p95LatencyMs}ms, rps=${l.requestsPerSecond}, err=${l.errorRatePercent}% [${l.status}]`
        ),
      ],
    },
    {
      number: 8,
      title: 'Security Assessment',
      summary: findDim('security')?.summary ?? 'Not executed',
      details: report.tests
        .filter((t) => t.dimension === 'security')
        .map((t) => `[${t.status}] ${t.testId}: ${t.scenario} -> ${t.actualResult}`),
    },
    {
      number: 9,
      title: 'Accessibility Assessment',
      summary: `${findDim('accessibility')?.summary ?? 'Not executed'} · Target: ${report.accessibility.wcagTarget}`,
      details: [
        `Scanner: ${report.accessibility.automatedScanner}`,
        `Manual Checks Required: ${report.accessibility.manualChecksRequired.join(' | ')}`,
      ],
    },
    {
      number: 10,
      title: 'Compatibility Assessment',
      summary: `Engine: ${report.compatibility.browserEngine} · ${report.compatibility.viewports.length} breakpoints`,
      details: report.compatibility.viewports.map(
        (v) => `${v.viewportName}: [${v.status}] overflow=${v.horizontalOverflowPx ?? 'N/A'}px, clipped=${v.clippedElementsCount ?? 'N/A'}`
      ),
    },
    {
      number: 11,
      title: 'API & Database Integration Assessment',
      summary: `${report.repository.routes.length} mapped API routes · ${report.repository.databaseArtifacts.length} DB artifact(s)`,
      details: report.tests
        .filter((t) => t.testId.startsWith('ADB-') || t.testId.startsWith('FT-API') || t.testId.startsWith('FT-AUTH'))
        .map((t) => `[${t.status}] ${t.testId}: ${t.actualResult}`),
    },
    {
      number: 12,
      title: 'Reliability Assessment',
      summary: findDim('reliability')?.summary ?? 'Not executed',
      details: report.tests
        .filter((t) => t.dimension === 'reliability')
        .map((t) => `[${t.status}] ${t.testId}: ${t.actualResult}`),
    },
    {
      number: 13,
      title: 'Deployment Readiness',
      summary: findDim('deployment_readiness')?.summary ?? 'Not executed',
      details: report.tests
        .filter((t) => t.dimension === 'deployment_readiness')
        .map((t) => `[${t.status}] ${t.testId}: ${t.actualResult}`),
    },
    {
      number: 14,
      title: 'Root Cause Analysis',
      summary: `Analisis akar masalah terhadap ${report.findings.length} temuan terverifikasi.`,
      details:
        topFindings.length > 0
          ? topFindings.map((f) => `${f.findingId} (${f.affectedFile ?? f.module}): ${f.rootCause}`)
          : ['Tidak ada temuan kegagalan aktif yang memerlukan root cause remediation.'],
    },
    {
      number: 15,
      title: 'Risk Assessment Matrix',
      summary: 'Matriks Risk Score = Likelihood (1–5) × Impact (1–5).',
      details:
        topFindings.length > 0
          ? topFindings.map((f) => `${f.findingId}: L=${f.likelihood} × I=${f.impact} = ${f.riskScore} [${f.riskCategory}] — ${f.riskRationale}`)
          : ['Semua risiko berada pada kategori terkendali (tidak ada temuan terbuka).'],
    },
    {
      number: 16,
      title: 'Prioritized Remediation Roadmap',
      summary: 'Urutan perbaikan berdasarkan Risk Score tertinggi.',
      details:
        topFindings.length > 0
          ? topFindings.map((f, idx) => `${idx + 1}. [${f.recommendation.priority}] ${f.findingId}: ${f.recommendation.proposedSolution} (Effort: ${f.recommendation.estimatedEffort})`)
          : ['Tidak ada item remediation wajib saat ini.'],
    },
    {
      number: 17,
      title: 'Retest Results',
      summary: report.comparison
        ? `Perbandingan terhadap audit ${report.comparison.previousAuditId}: delta skor ${report.comparison.scoreDelta ?? 'N/A'}`
        : 'Belum ada audit pembanding (baseline run).',
      details: report.comparison
        ? [
            `New Findings: ${report.comparison.newFindingTitles.length}`,
            `Resolved Findings: ${report.comparison.resolvedFindingTitles.length}`,
            `Regression Findings: ${report.comparison.regressionFindingTitles.length}`,
          ]
        : ['Jalankan audit ulang setelah perbaikan untuk melihat diff Before vs After.'],
    },
    {
      number: 18,
      title: 'Final Technical Assessment',
      summary: `Kesimpulan Independen: ${report.classification} (${report.overallScore ?? 'N/A'}/100) · Status Rilis: ${report.productionReadiness}`,
      details: [
        report.productionReadinessReason,
        'Laporan ini disusun berbasis eksekusi aktual dengan seluruh evidence tersimpan dan tanpa klaim hasil simulasi.',
      ],
    },
  ];
}
