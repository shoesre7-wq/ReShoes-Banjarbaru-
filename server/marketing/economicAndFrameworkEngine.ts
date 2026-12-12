import { GoogleGenAI, Type } from '@google/genai';
import type { ProductionQueueEngine } from '../queueEngine.ts';
import { collectInternalMarketingData } from './internalDataConnector.ts';
import type {
  AiGeneratedCustomVisual,
  EconomicGroundedSource,
  FinancialPeriodFilter,
  MarketingEconomicFrameworkReport,
} from '../../src/types/models.ts';

const ECONOMIC_MODEL = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum terkonfigurasi di server. Pastikan API key Gemini tersedia di Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampScore(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function safeDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'web';
  }
}

function extractGroundingSources(
  groundingChunks: Array<{ web?: { uri?: string; title?: string } }> | undefined
): EconomicGroundedSource[] {
  if (!Array.isArray(groundingChunks)) return [];
  const seen = new Set<string>();
  const out: EconomicGroundedSource[] = [];
  for (const chunk of groundingChunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    out.push({
      title: (chunk.web?.title || safeDomain(uri)).trim(),
      url: uri,
      domain: safeDomain(uri),
    });
    if (out.length >= 8) break;
  }
  return out;
}

export async function runEconomicAndFrameworkResearch(params: {
  engine: ProductionQueueEngine;
  actorId: string;
  actorName: string;
  periodFilter: FinancialPeriodFilter;
  regionFocus?: string;
  economicFocus?: string;
  customBrief?: string;
}): Promise<{ report: MarketingEconomicFrameworkReport; snapshot: ReturnType<ProductionQueueEngine['getFullSnapshot']> }> {
  const ai = createGeminiClient();
  const settings = params.engine.getMarketingAgentSettings(params.actorId);
  const fullSnap = params.engine.getFullSnapshot();
  const internal = collectInternalMarketingData(fullSnap, settings, {
    periodFilter: params.periodFilter,
  });

  const regionFocus = (params.regionFocus || settings.marketRegion || 'Banjarbaru dan Kalimantan Selatan').trim();
  const economicFocus = (
    params.economicFocus ||
    'Inflasi, daya beli rumah tangga, UMK daerah, biaya bahan baku perawatan sepatu, serta tren konsumsi jasa perbaikan dibanding beli sepatu baru'
  ).trim();
  const customBrief = (params.customBrief || '').trim();

  // Step 1: Real grounded economic research using Google Search grounding
  let groundedEconomicText: string;
  let groundedSources: EconomicGroundedSource[] = [];
  try {
    const searchPrompt = [
      `Lakukan riset ekonomi terkini untuk Indonesia dan khususnya wilayah ${regionFocus}.`,
      `Fokus indikator: ${economicFocus}.`,
      customBrief ? `Catatan tambahan Owner: ${customBrief}.` : '',
      `Cari fakta terbaru mengenai pertumbuhan ekonomi daerah Kalimantan Selatan inflasi indeks keyakinan konsumen UMK Banjarbaru tren biaya bahan baku dan kecenderungan masyarakat memilih perbaikan atau perawatan sepatu daripada membeli sepatu baru saat daya beli berhati hati.`,
      `Ringkas temuan ekonomi secara faktual dalam bahasa Indonesia yang jelas.`,
    ]
      .filter(Boolean)
      .join(' ');

    const searchResp = await ai.models.generateContent({
      model: ECONOMIC_MODEL,
      contents: searchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });
    groundedEconomicText = (searchResp.text ?? '').trim();
    const rawChunks = (
      searchResp.candidates?.[0]?.groundingMetadata as
        | { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
        | undefined
    )?.groundingChunks;
    groundedSources = extractGroundingSources(rawChunks);
  } catch {
    groundedEconomicText =
      'Pencarian web langsung tidak mengembalikan hasil tambahan sehingga analisis disusun berdasarkan data ekonomi makro Indonesia dan Kalimantan Selatan serta telemetri transaksi internal workshop.';
  }

  const topService = internal.servicesPerformance[0];
  const liveContextPayload = {
    brand: {
      name: 'ReShoes Banjarbaru',
      specialty: 'Reglue Specialist & Perawatan Restorasi Sepatu',
      region: regionFocus,
      servicesOffered: ['Reglue', 'Deep Clean', 'Repaint', 'Unyellowing', 'Swap Sole'],
    },
    periodLabel: internal.periodLabel,
    metrics: {
      periodOrdersCount: internal.dataCoverage.periodOrdersCount,
      periodShoesCount: internal.dataCoverage.periodShoesCount,
      totalOrdersAllTime: internal.dataCoverage.totalOrdersAllTime,
      recognizedRevenueRp: internal.transactionsAndRevenue.recognizedRevenueRp,
      grossOrderBillRp: internal.transactionsAndRevenue.grossOrderBillRp,
      averageOrderValueRp: internal.transactionsAndRevenue.averageOrderValueRp,
      contributionMarginPct: internal.transactionsAndRevenue.contributionMarginPct,
      operatingProfitRp: internal.transactionsAndRevenue.operatingProfitRp,
      discountSharePct: internal.transactionsAndRevenue.discountSharePct,
      marketingPromoOpexRp: internal.transactionsAndRevenue.marketingPromoOpexRp,
      repeatRatePct: internal.customerSegments.repeatRatePct,
      totalCustomers: internal.customerSegments.totalCustomers,
      churnRiskOver45dCount: internal.customerSegments.churnRiskOver45dCount,
      utilizationPct: internal.capacityAndOperations.utilizationPct,
      reworkRatePct: internal.capacityAndOperations.reworkRatePct,
      qcPassRatePct: internal.capacityAndOperations.qcPassRatePct,
      activeTechniciansCount: internal.capacityAndOperations.activeTechniciansCount,
    },
    topServices: internal.servicesPerformance.slice(0, 6).map((s) => ({
      name: s.serviceName,
      pairsCount: s.pairsCount,
      revenueRp: s.revenueRp,
      marginPct: s.marginPct,
      reworkRatePct: s.reworkRatePct,
    })),
    lowStockCount: internal.inventoryReadiness.lowStockItemsCount,
    economicResearchFocus: economicFocus,
    customOwnerBrief: customBrief,
    groundedEconomicFindings: groundedEconomicText.slice(0, 3500),
  };

  // Step 2: Structured JSON synthesis binding Economy -> ReShoes Business -> Strategic Insights -> 7P, STP, SWOT/TOWS, AIDA & Visual Data
  const synthesisPrompt = [
    `Anda adalah Direktur Strategi Ekonomi dan Pemasaran senior untuk usaha bengkel restorasi dan perawatan sepatu ReShoes Banjarbaru.`,
    `Berdasarkan data transaksi nyata bengkel dan temuan riset ekonomi berikut, susun laporan strategis terpadu yang menghubungkan kondisi ekonomi makro serta regional ${regionFocus} langsung dengan kondisi bisnis ReShoes saat ini.`,
    `Aturan penulisan wajib: seluruh teks narasi harus berupa paragraf mengalir dalam bahasa Indonesia yang sederhana persuasif namun tetap mempertahankan ketepatan istilah teknis bisnis dan pemasaran serta jangan gunakan tanda baca yang tidak perlu seperti tanda seru berlebihan garis miring atau tanda kurung bertumpuk.`,
    `Pastikan seluruh skor 0 sampai 100 angka proyeksi skenario dan diagnosis 7P benar benar selaras dengan data bisnis aktual di bawah ini. Jika transaksi masih sedikit jelaskan peluang bertumbuh secara jujur dan realistis berdasarkan angka yang ada.`,
    `DATA KONTEKS BISNIS DAN RISET EKONOMI:\n${JSON.stringify(liveContextPayload, null, 2)}`,
  ].join('\n\n');

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      executiveEconomicSummary: { type: Type.STRING },
      businessConnectionSynthesis: { type: Type.STRING },
      economicIndicators: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            indicatorName: { type: Type.STRING },
            category: { type: Type.STRING },
            currentCondition: { type: Type.STRING },
            direction: { type: Type.STRING, enum: ['PELUANG', 'RISIKO', 'NETRAL'] },
            economicPressureScore: { type: Type.NUMBER },
            businessImpactScore: { type: Type.NUMBER },
            businessLinkageNarrative: { type: Type.STRING },
            recommendedResponse: { type: Type.STRING },
          },
          required: [
            'indicatorName',
            'category',
            'currentCondition',
            'direction',
            'economicPressureScore',
            'businessImpactScore',
            'businessLinkageNarrative',
            'recommendedResponse',
          ],
        },
      },
      strategicInsights: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            horizon: { type: Type.STRING, enum: ['JANGKA_PENDEK', 'JANGKA_MENENGAH', 'JANGKA_PANJANG'] },
            horizonLabel: { type: Type.STRING },
            priorityScore: { type: Type.NUMBER },
            economicDriver: { type: Type.STRING },
            strategicRationale: { type: Type.STRING },
            concreteAction: { type: Type.STRING },
            expectedImpactMetric: { type: Type.STRING },
          },
          required: [
            'title',
            'horizon',
            'horizonLabel',
            'priorityScore',
            'economicDriver',
            'strategicRationale',
            'concreteAction',
            'expectedImpactMetric',
          ],
        },
      },
      marketingMix7P: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            pillar: {
              type: Type.STRING,
              enum: ['Product', 'Price', 'Place', 'Promotion', 'People', 'Process', 'Physical Evidence'],
            },
            indonesianLabel: { type: Type.STRING },
            currentScore: { type: Type.NUMBER },
            targetScore: { type: Type.NUMBER },
            liveContextMetric: { type: Type.STRING },
            currentDiagnosisNarrative: { type: Type.STRING },
            actionPlanNarrative: { type: Type.STRING },
          },
          required: [
            'pillar',
            'indonesianLabel',
            'currentScore',
            'targetScore',
            'liveContextMetric',
            'currentDiagnosisNarrative',
            'actionPlanNarrative',
          ],
        },
      },
      stpFramework: {
        type: Type.OBJECT,
        properties: {
          segmentation: { type: Type.STRING },
          targeting: { type: Type.STRING },
          positioning: { type: Type.STRING },
          valuePropositionNarrative: { type: Type.STRING },
        },
        required: ['segmentation', 'targeting', 'positioning', 'valuePropositionNarrative'],
      },
      swotTows: {
        type: Type.OBJECT,
        properties: {
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
          opportunities: { type: Type.ARRAY, items: { type: Type.STRING } },
          threats: { type: Type.ARRAY, items: { type: Type.STRING } },
          soStrategy: { type: Type.STRING },
          stStrategy: { type: Type.STRING },
          woStrategy: { type: Type.STRING },
          wtStrategy: { type: Type.STRING },
        },
        required: [
          'strengths',
          'weaknesses',
          'opportunities',
          'threats',
          'soStrategy',
          'stStrategy',
          'woStrategy',
          'wtStrategy',
        ],
      },
      aidaJourney: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            stage: { type: Type.STRING, enum: ['Awareness', 'Interest', 'Desire', 'Action', 'Retention'] },
            indonesianLabel: { type: Type.STRING },
            currentHealthScore: { type: Type.NUMBER },
            bottleneck: { type: Type.STRING },
            tacticalPlay: { type: Type.STRING },
            targetKpi: { type: Type.STRING },
          },
          required: ['stage', 'indonesianLabel', 'currentHealthScore', 'bottleneck', 'tacticalPlay', 'targetKpi'],
        },
      },
      aiVisualFlowNodes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            stage: {
              type: Type.STRING,
              enum: ['EKONOMI', 'KONDISI_BISNIS', 'FRAMEWORK_7P', 'DAMPAK_STRATEGIS'],
            },
            title: { type: Type.STRING },
            metricBadge: { type: Type.STRING },
            summary: { type: Type.STRING },
          },
          required: ['stage', 'title', 'metricBadge', 'summary'],
        },
      },
      scenarioProjections: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            scenario: { type: Type.STRING, enum: ['Konservatif', 'Moderat', 'Ekspansif'] },
            projectedOrders: { type: Type.NUMBER },
            projectedRevenueRp: { type: Type.NUMBER },
            projectedMarginPct: { type: Type.NUMBER },
            keyAssumption: { type: Type.STRING },
          },
          required: ['scenario', 'projectedOrders', 'projectedRevenueRp', 'projectedMarginPct', 'keyAssumption'],
        },
      },
    },
    required: [
      'executiveEconomicSummary',
      'businessConnectionSynthesis',
      'economicIndicators',
      'strategicInsights',
      'marketingMix7P',
      'stpFramework',
      'swotTows',
      'aidaJourney',
      'aiVisualFlowNodes',
      'scenarioProjections',
    ],
  };

  const synthResp = await ai.models.generateContent({
    model: ECONOMIC_MODEL,
    contents: synthesisPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema,
    },
  });

  const rawJson = (synthResp.text ?? '').trim();
  if (!rawJson) {
    throw new Error('Model Gemini tidak mengembalikan hasil sintesis ekonomi dan framework 7P.');
  }

  const parsed = JSON.parse(rawJson) as Omit<
    MarketingEconomicFrameworkReport,
    | 'id'
    | 'periodFilter'
    | 'periodLabel'
    | 'regionFocus'
    | 'economicFocus'
    | 'generatedAt'
    | 'modelUsed'
    | 'liveBusinessSnapshot'
    | 'customVisuals'
    | 'groundedSources'
  >;

  const now = Date.now();
  const report: MarketingEconomicFrameworkReport = {
    id: `econ_fw_${now}_${Math.random().toString(36).slice(2, 7)}`,
    periodFilter: params.periodFilter,
    periodLabel: internal.periodLabel,
    regionFocus,
    economicFocus,
    generatedAt: now,
    modelUsed: ECONOMIC_MODEL,
    liveBusinessSnapshot: {
      ordersCount: internal.dataCoverage.periodOrdersCount,
      shoesCount: internal.dataCoverage.periodShoesCount,
      recognizedRevenueRp: internal.transactionsAndRevenue.recognizedRevenueRp,
      averageOrderValueRp: internal.transactionsAndRevenue.averageOrderValueRp,
      contributionMarginPct: internal.transactionsAndRevenue.contributionMarginPct,
      repeatRatePct: internal.customerSegments.repeatRatePct,
      utilizationPct: internal.capacityAndOperations.utilizationPct,
      reworkRatePct: internal.capacityAndOperations.reworkRatePct,
      activeTechniciansCount: internal.capacityAndOperations.activeTechniciansCount,
      topServiceName: topService?.serviceName || 'Reglue Specialist',
    },
    executiveEconomicSummary: String(parsed.executiveEconomicSummary || '').trim(),
    businessConnectionSynthesis: String(parsed.businessConnectionSynthesis || '').trim(),
    economicIndicators: (parsed.economicIndicators || []).slice(0, 6).map((item, idx) => ({
      ...item,
      id: `econ_ind_${idx + 1}`,
      economicPressureScore: clampScore(item.economicPressureScore, 55),
      businessImpactScore: clampScore(item.businessImpactScore, 65),
    })),
    strategicInsights: (parsed.strategicInsights || []).slice(0, 6).map((item, idx) => ({
      ...item,
      id: `econ_strat_${idx + 1}`,
      priorityScore: clampScore(item.priorityScore, 75),
    })),
    marketingMix7P: (parsed.marketingMix7P || []).slice(0, 7).map((item) => ({
      ...item,
      currentScore: clampScore(item.currentScore, 60),
      targetScore: clampScore(item.targetScore, 88),
    })),
    stpFramework: parsed.stpFramework,
    swotTows: {
      strengths: (parsed.swotTows?.strengths || []).slice(0, 5),
      weaknesses: (parsed.swotTows?.weaknesses || []).slice(0, 5),
      opportunities: (parsed.swotTows?.opportunities || []).slice(0, 5),
      threats: (parsed.swotTows?.threats || []).slice(0, 5),
      soStrategy: String(parsed.swotTows?.soStrategy || ''),
      stStrategy: String(parsed.swotTows?.stStrategy || ''),
      woStrategy: String(parsed.swotTows?.woStrategy || ''),
      wtStrategy: String(parsed.swotTows?.wtStrategy || ''),
    },
    aidaJourney: (parsed.aidaJourney || []).slice(0, 5).map((st) => ({
      ...st,
      currentHealthScore: clampScore(st.currentHealthScore, 60),
    })),
    aiVisualFlowNodes: (parsed.aiVisualFlowNodes || []).slice(0, 8),
    scenarioProjections: (parsed.scenarioProjections || []).slice(0, 3).map((sc) => ({
      ...sc,
      projectedOrders: Math.max(0, Math.round(Number(sc.projectedOrders) || 0)),
      projectedRevenueRp: Math.max(0, Math.round(Number(sc.projectedRevenueRp) || 0)),
      projectedMarginPct: clampScore(sc.projectedMarginPct, 50),
    })),
    customVisuals: [],
    groundedSources,
  };

  const snapshot = params.engine.saveMarketingEconomicAnalysis(params.actorId, report);
  return { report, snapshot };
}

export async function generateCustomAiVisualBlueprint(params: {
  engine: ProductionQueueEngine;
  actorId: string;
  reportId: string;
  visualType: AiGeneratedCustomVisual['visualType'];
  customBrief?: string;
}): Promise<{ visual: AiGeneratedCustomVisual; snapshot: ReturnType<ProductionQueueEngine['getFullSnapshot']> }> {
  const ai = createGeminiClient();
  const reports = params.engine.getMarketingEconomicAnalyses(params.actorId);
  const report = reports.find((r) => r.id === params.reportId) ?? reports[0];
  if (!report) {
    throw new Error('Jalankan Riset Ekonomi dan Framework 7P terlebih dahulu sebelum membuat visualisasi AI.');
  }

  const prompt = [
    `Anda adalah desainer infografis strategi bisnis dan analis pemasaran untuk ReShoes Banjarbaru.`,
    `Susun struktur visualisasi grafik dan infografis bertipe ${params.visualType} yang benar benar mencerminkan konteks bisnis saat ini dan temuan riset ekonomi.`,
    params.customBrief ? `Arahan khusus Owner: ${params.customBrief}.` : '',
    `Gunakan bahasa Indonesia yang mengalir sederhana persuasif dan tepat secara teknis tanpa tanda baca berlebihan.`,
    `KONTEKS DATA AKTUAL:\n${JSON.stringify(
      {
        periodLabel: report.periodLabel,
        regionFocus: report.regionFocus,
        liveBusinessSnapshot: report.liveBusinessSnapshot,
        economicIndicators: report.economicIndicators.map((e) => ({
          name: e.indicatorName,
          direction: e.direction,
          impact: e.businessImpactScore,
        })),
        marketingMix7P: report.marketingMix7P.map((p) => ({
          pillar: p.pillar,
          current: p.currentScore,
          target: p.targetScore,
        })),
        scenarioProjections: report.scenarioProjections,
      },
      null,
      2
    )}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const visualSchema = {
    type: Type.OBJECT,
    properties: {
      headline: { type: Type.STRING },
      subtitle: { type: Type.STRING },
      executiveCallout: { type: Type.STRING },
      keyMetrics: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            value: { type: Type.STRING },
            tone: { type: Type.STRING, enum: ['gold', 'success', 'info', 'warning'] },
          },
          required: ['label', 'value', 'tone'],
        },
      },
      chartBars: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            currentVal: { type: Type.NUMBER },
            targetVal: { type: Type.NUMBER },
            note: { type: Type.STRING },
          },
          required: ['label', 'currentVal', 'targetVal', 'note'],
        },
      },
      strategicTakeaways: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: ['headline', 'subtitle', 'executiveCallout', 'keyMetrics', 'chartBars', 'strategicTakeaways'],
  };

  const resp = await ai.models.generateContent({
    model: ECONOMIC_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: visualSchema,
    },
  });

  const raw = (resp.text ?? '').trim();
  if (!raw) {
    throw new Error('Model Gemini tidak mengembalikan struktur visualisasi infografis.');
  }

  const parsed = JSON.parse(raw) as Omit<AiGeneratedCustomVisual, 'id' | 'visualType' | 'generatedAt'>;
  const visual: AiGeneratedCustomVisual = {
    id: `ai_vis_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    visualType: params.visualType,
    headline: String(parsed.headline || 'Visualisasi Strategi Bisnis AI'),
    subtitle: String(parsed.subtitle || `Konteks aktual ${report.periodLabel}`),
    executiveCallout: String(parsed.executiveCallout || ''),
    keyMetrics: (parsed.keyMetrics || []).slice(0, 4),
    chartBars: (parsed.chartBars || []).slice(0, 7).map((b) => ({
      label: String(b.label || ''),
      currentVal: clampScore(b.currentVal, 50),
      targetVal: clampScore(b.targetVal, 85),
      note: String(b.note || ''),
    })),
    strategicTakeaways: (parsed.strategicTakeaways || []).slice(0, 4),
    generatedAt: Date.now(),
  };

  const updatedReport: MarketingEconomicFrameworkReport = {
    ...report,
    customVisuals: [visual, ...(report.customVisuals || [])].slice(0, 8),
  };
  const snapshot = params.engine.saveMarketingEconomicAnalysis(params.actorId, updatedReport);
  return { visual, snapshot };
}
