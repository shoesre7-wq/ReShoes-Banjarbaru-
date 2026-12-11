import assert from 'node:assert/strict';
import test from 'node:test';
import { ProductionQueueEngine, QueueEngineError } from '../server/queueEngine.ts';
import { collectInternalMarketingData, maskCustomerLabel } from '../server/marketing/internalDataConnector.ts';
import {
  GeminiGroundedWebResearchProvider,
  isPrivateOrReservedIp,
  validatePublicResearchUrl,
  type WebResearchProvider,
} from '../server/marketing/webResearchConnector.ts';
import { runMarketingResearchAnalysis } from '../server/marketing/marketingAnalysisEngine.ts';
import { WORKSHOP_CLOUD_CONSTANTS } from '../src/data/masterData.ts';
import type { NewShoeInput, PosOrderBillingInput } from '../src/types/models.ts';

function setupWorkshopWithOwnerAndStaff() {
  const engine = new ProductionQueueEngine(':memory:');
  const ownerAuth = engine.authenticateWithEmail(WORKSHOP_CLOUD_CONSTANTS.OWNER_BOOTSTRAP_EMAIL, 'uid_owner');
  const ownerId = ownerAuth.member.id;

  const admin = engine.upsertVerifiedCloudMember({
    id: 'acc_admin_test',
    firebaseUid: 'uid_admin_test',
    email: 'admin.test@reshoes.id',
    displayName: 'Admin Uji',
    role: 'ADMIN',
    slotCode: 'ADM-1',
    active: true,
  });
  const tech = engine.upsertVerifiedCloudMember({
    id: 'acc_tech_test',
    firebaseUid: 'uid_tech_test',
    email: 'tech.test@reshoes.id',
    displayName: 'Teknisi Uji',
    role: 'TECHNICIAN',
    slotCode: 'TEK-1',
    linkedTechnicianId: 'tech_01',
    active: true,
  });
  const qc = engine.upsertVerifiedCloudMember({
    id: 'acc_qc_test',
    firebaseUid: 'uid_qc_test',
    email: 'qc.test@reshoes.id',
    displayName: 'QC Uji',
    role: 'QC_INSPECTOR',
    slotCode: 'QC-1',
    active: true,
  });

  return { engine, ownerId, adminId: admin.id, techId: tech.id, qcId: qc.id };
}

function createSampleOrder(engine: ProductionQueueEngine, ownerId: string, customerName: string, phone: string, priceRp = 120_000) {
  const shoe: NewShoeInput = {
    brand: 'Nike',
    model: 'Air Force 1',
    color: 'Putih',
    material: 'Leather',
    serviceCode: 'DEEP_CLEAN',
    initialConditionNotes: 'Kotor harian',
    serviceCatalogCode: 'DEEP_CLEAN_STD',
    catalogDisplayName: 'Deep Clean Standard',
    financialCategory: 'DEEP_CLEANING',
    posPriceRp: priceRp,
    directMaterialCostRp: 12_000,
    inventoryUsageQty: 0,
  };
  const billing: PosOrderBillingInput = {
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    amountPaidRp: priceRp,
    paymentMethod: 'QRIS',
    orderSource: 'WHATSAPP',
  };
  return engine.createOrderWithShoes(ownerId, {
    customerName,
    customerPhone: phone,
    deadlineDays: 2,
    shoes: [shoe],
    billing,
  });
}

test('Marketing Engine strictly enforces OWNER-only RBAC and blocks ADMIN, QC_INSPECTOR, and TECHNICIAN', () => {
  const { engine, ownerId, adminId, techId, qcId } = setupWorkshopWithOwnerAndStaff();

  for (const forbiddenId of [adminId, techId, qcId, 'unknown_actor']) {
    assert.throws(
      () => engine.getMarketingAgentSettings(forbiddenId),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
    assert.throws(
      () => engine.updateMarketingAgentSettings(forbiddenId, { webResearchEnabled: false }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
    assert.throws(
      () =>
        engine.upsertMarketingCampaign(forbiddenId, {
          title: 'Illegal Promo',
          channel: 'WHATSAPP',
          targetSegment: 'All',
          objective: 'Test',
          headline: 'Test',
          copyText: 'Test',
          ctaText: 'Chat',
        }),
      (err: unknown) => err instanceof QueueEngineError && err.statusCode === 403
    );
  }

  const settings = engine.getMarketingAgentSettings(ownerId);
  assert.equal(settings.piiMaskingEnabled, true);
});

test('Internal data connector masks PII and returns INSUFFICIENT_HISTORY when below predictive thresholds', async () => {
  const { engine, ownerId } = setupWorkshopWithOwnerAndStaff();
  createSampleOrder(engine, ownerId, 'Budi Santoso Rahasia', '081234567899', 150_000);

  assert.equal(maskCustomerLabel('Budi Santoso Rahasia', 0), 'Bu*** (#1)');
  assert.equal(maskCustomerLabel('', 2), 'Pelanggan #3');

  const settings = engine.getMarketingAgentSettings(ownerId);
  const snap = engine.getFullSnapshot();
  const internal = collectInternalMarketingData(snap, settings, { periodFilter: 'THIS_MONTH' });

  // PII must never appear inside the summarized internal marketing snapshot
  const serialized = JSON.stringify(internal);
  assert.equal(serialized.includes('081234567899'), false);
  assert.equal(serialized.includes('Budi Santoso Rahasia'), false);

  // Insufficient history guard
  assert.equal(internal.dataCoverage.predictiveReady, false);
  assert.equal(internal.reviewsAndFeedback.reviewDataState, 'DATA_UNAVAILABLE');
  assert.equal(internal.transactionsAndRevenue.estimatedCacRp, null);
  assert.equal(internal.dataCoverage.periodOrdersCount, 1);

  const disabledProvider: WebResearchProvider = {
    getStatus: () => ({
      ready: false,
      status: 'DISABLED_BY_OWNER',
      provider: 'Disabled',
      region: 'Banjarbaru',
      reason: 'Dinonaktifkan test',
    }),
    search: async (query) => ({
      connectorStatus: 'DISABLED_BY_OWNER',
      query,
      groundedSummary: '',
      sources: [],
      errorMessage: 'Dinonaktifkan test',
    }),
    open: async (url) => ({
      ok: false,
      url,
      domain: null,
      title: 'Disabled',
      excerpt: '',
      accessedAt: Date.now(),
      verificationStatus: 'BLOCKED_OR_FAILED',
      errorMessage: 'Disabled',
    }),
  };

  const res = await runMarketingResearchAnalysis({
    engine,
    actorId: ownerId,
    actorName: 'Owner ReShoes',
    focusTopic: 'Audit Data Awal',
    includeWebResearch: false,
    webProvider: disabledProvider,
  });

  assert.equal(res.report.predictiveStatus, 'INSUFFICIENT_HISTORY');
  assert.match(
    res.report.narrativeMarkdown,
    /Predictive analysis belum dapat dilakukan secara bertanggung jawab karena data historis belum mencukupi/
  );
  assert.match(res.report.narrativeMarkdown, /## 1\. Executive Insight/);
  assert.match(res.report.narrativeMarkdown, /## 12\. Sources/);
  assert.equal(res.report.narrativeMarkdown.includes('[FACT]'), false);
  assert.equal(res.report.narrativeMarkdown.includes('[DATA NEEDED]'), false);
  assert.ok(res.insights.some((i) => i.claimLabel === 'FACT'));
  assert.ok(res.insights.some((i) => i.claimLabel === 'DATA_NEEDED'));
});

test('SSRF guard blocks loopback, RFC1918 private IPs, metadata endpoints, non-http protocols, and disallowed domains', async () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.20.30.40'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('172.16.5.5'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);

  for (const badUrl of [
    'http://127.0.0.1:3000/api/health',
    'http://localhost:3000',
    'http://169.254.169.254/latest/meta-data',
    'http://192.168.1.1/admin',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http://user:pass@example.com/',
    'http://metadata.google.internal/computeMetadata/v1/',
  ]) {
    const check = await validatePublicResearchUrl(badUrl);
    assert.equal(check.ok, false, `Expected SSRF guard to block ${badUrl}`);
  }

  // Domain allowlist enforcement using numeric public IP to avoid external DNS flakiness in unit test
  const disallowedIp = await validatePublicResearchUrl('https://8.8.8.8/test', ['bps.go.id']);
  assert.equal(disallowedIp.ok, false);
  const allowedPublicIp = await validatePublicResearchUrl('https://8.8.8.8/test', []);
  assert.equal(allowedPublicIp.ok, true);
});

test('Web connector reports DISABLED_BY_OWNER or UNCONFIGURED honestly without fabricating external URLs', async () => {
  const { engine, ownerId } = setupWorkshopWithOwnerAndStaff();
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';

  try {
    const provider = new GeminiGroundedWebResearchProvider();
    const settingsEnabled = engine.getMarketingAgentSettings(ownerId);
    const unconfiguredStatus = provider.getStatus(settingsEnabled);
    assert.equal(unconfiguredStatus.ready, false);
    assert.equal(unconfiguredStatus.status, 'UNCONFIGURED');

    const unconfiguredSearch = await provider.search('kompetitor cuci sepatu', 'mjob_1', settingsEnabled);
    assert.equal(unconfiguredSearch.connectorStatus, 'UNCONFIGURED');
    assert.equal(unconfiguredSearch.sources.length, 0);

    engine.updateMarketingAgentSettings(ownerId, { webResearchEnabled: false });
    const settingsDisabled = engine.getMarketingAgentSettings(ownerId);
    const disabledStatus = provider.getStatus(settingsDisabled);
    assert.equal(disabledStatus.status, 'DISABLED_BY_OWNER');
    const disabledSearch = await provider.search('kompetitor cuci sepatu', 'mjob_2', settingsDisabled);
    assert.equal(disabledSearch.connectorStatus, 'DISABLED_BY_OWNER');
    assert.equal(disabledSearch.sources.length, 0);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});

test('Research engine executes 4-layer analysis, deduplicates, requires Owner approval, and preserves operational tables', async () => {
  const { engine, ownerId } = setupWorkshopWithOwnerAndStaff();
  createSampleOrder(engine, ownerId, 'Pelanggan Satu', '08111111111', 120_000);
  createSampleOrder(engine, ownerId, 'Pelanggan Dua', '08222222222', 180_000);

  const ordersBefore = engine.getFullSnapshot().orders.map((o) => ({ id: o.id, totalBillRp: o.totalBillRp }));
  const shoesBefore = engine.getFullSnapshot().shoes.map((s) => ({ id: s.id, posPriceRp: s.posPriceRp }));

  const mockWebProvider: WebResearchProvider = {
    getStatus: () => ({
      ready: true,
      status: 'OK',
      provider: 'Mock Web Grounding',
      region: 'Banjarbaru & Kalimantan Selatan',
      reason: 'Ready',
    }),
    search: async (query, jobId) => ({
      connectorStatus: 'OK',
      query,
      groundedSummary: 'Permintaan perawatan sneakers harian di kota pelajar dan perkantoran stabil.',
      sources: [
        {
          id: 'msrc_mock_web',
          jobId,
          sourceType: 'WEB_SEARCH',
          title: 'Tren Perawatan Sepatu Publik',
          url: 'https://bps.go.id/contoh-riset',
          domain: 'bps.go.id',
          snippet: 'Ringkasan tren konsumsi jasa perawatan rumah tangga.',
          accessedAt: Date.now(),
          verificationStatus: 'REACHABLE',
          trustTier: 'OFFICIAL_MARKET',
          relevanceNotes: 'Mock test source',
        },
      ],
      errorMessage: null,
    }),
    open: async (url) => ({
      ok: true,
      url,
      domain: 'bps.go.id',
      title: 'BPS',
      excerpt: 'Excerpt',
      accessedAt: Date.now(),
      verificationStatus: 'VERIFIED',
      errorMessage: null,
    }),
  };

  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = '';
  try {
    const firstRun = await runMarketingResearchAnalysis({
      engine,
      actorId: ownerId,
      actorName: 'Owner ReShoes',
      focusTopic: 'Strategi Retensi Banjarbaru',
      includeWebResearch: true,
      webProvider: mockWebProvider,
    });

  assert.equal(firstRun.deduplicated, false);
  assert.equal(firstRun.sources.length, 2); // 1 INTERNAL_DB + 1 WEB_SEARCH
  assert.equal(firstRun.report.sections.length, 4);
  assert.ok(firstRun.recommendations.length >= 2);
  assert.ok(firstRun.recommendations.every((r) => r.status === 'NEED_OWNER_APPROVAL' && r.requiresOwnerApproval));

  // Idempotent duplicate trigger inside 120s window
  const dupRun = await runMarketingResearchAnalysis({
    engine,
    actorId: ownerId,
    actorName: 'Owner ReShoes',
    focusTopic: 'Strategi Retensi Banjarbaru',
    includeWebResearch: true,
    webProvider: mockWebProvider,
  });
  assert.equal(dupRun.deduplicated, true);
  assert.equal(dupRun.existingReportId, firstRun.report.id);

  // Owner approval gate on recommendation & starter campaign
  const targetRec = firstRun.recommendations[0];
  const afterApproveRec = engine.decideMarketingRecommendation(ownerId, targetRec.id, {
    status: 'APPROVED',
    ownerNotes: 'Disetujui untuk dijalankan minggu depan',
  });
  const approvedRec = afterApproveRec.marketingRecommendations.find((r) => r.id === targetRec.id);
  assert.equal(approvedRec?.status, 'APPROVED');

  const starterCamp = afterApproveRec.marketingCampaigns[0];
  assert.equal(starterCamp.status, 'PENDING_OWNER_APPROVAL');
  const afterCampApprove = engine.upsertMarketingCampaign(ownerId, {
    ...starterCamp,
    status: 'APPROVED',
  });
  assert.equal(afterCampApprove.marketingCampaigns[0].status, 'APPROVED');

  // Experiment tracking workflow
  const afterExp = engine.upsertMarketingExperiment(ownerId, {
    campaignId: starterCamp.id,
    recommendationId: targetRec.id,
    title: 'Uji WhatsApp Follow-Up H+14',
    hypothesis: 'Pesan personal H+14 menaikkan repeat order.',
    metricTarget: 'Repeat Order Rate (%)',
    baselineValue: '10%',
    targetValue: '20%',
    actualValue: '22%',
    sampleSize: 30,
    status: 'WON',
    learnings: 'Pesan sopan tanpa diskon masif menghasilkan respons positif.',
  });
  assert.equal(afterExp.marketingExperiments[0].status, 'WON');

  // Zero unauthorized mutation of POS orders or shoe pricing
  const ordersAfter = afterExp.orders.map((o) => ({ id: o.id, totalBillRp: o.totalBillRp }));
  const shoesAfter = afterExp.shoes.map((s) => ({ id: s.id, posPriceRp: s.posPriceRp }));
  assert.deepEqual(ordersAfter, ordersBefore);
  assert.deepEqual(shoesAfter, shoesBefore);

  // Full backup & restore roundtrip keeps marketing artifacts intact
  const backup = engine.exportSystemBackupPayload();
  const restoredEngine = new ProductionQueueEngine(':memory:');
  restoredEngine.restoreSystemBackupPayload(backup, 'test roundtrip');
  const restoredSnap = restoredEngine.getFullSnapshot();
    assert.equal(restoredSnap.marketingReports.length, 1);
    assert.equal(restoredSnap.marketingRecommendations.find((r) => r.id === targetRec.id)?.status, 'APPROVED');
    assert.equal(restoredSnap.marketingExperiments[0]?.status, 'WON');
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});
