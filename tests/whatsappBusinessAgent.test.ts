import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { ProductionQueueEngine } from '../server/queueEngine.ts';
import {
  buildInboundStatusReply,
  buildOrderCompletedAgentMessage,
  createDefaultWhatsAppAgentConfig,
  createPartnerPortalToken,
  extractWebhookInboundMessages,
  extractWebhookStatusEvents,
  getWhatsAppAgentEnvStatus,
  normalizeE164Phone,
  parseOrderNumberFromInboundText,
  sendWhatsAppCloudMessage,
  verifyMetaWebhookSignature,
  verifyMetaWebhookToken,
  verifyPartnerPortalToken,
} from '../server/whatsappBusinessAgent.ts';
import type { Order, Shoe } from '../src/types/models.ts';

function makeOrder(overrides: Partial<Order> = {}): Order {
  const now = Date.now();
  return {
    id: 'ord_test_1',
    orderNumber: 'ORD-7777',
    customerName: 'Andi Wijaya',
    customerPhone: '0812-3456-7890',
    notes: '',
    status: 'COMPLETED',
    totalShoes: 2,
    archived: false,
    deadlineMillis: now + 86_400_000,
    createdAt: now,
    updatedAt: now,
    posSubtotalRp: 200_000,
    expressFeeRp: 0,
    deliveryFeeRp: 0,
    discountRp: 0,
    totalBillRp: 200_000,
    downPaymentRp: 50_000,
    amountPaidRp: 50_000,
    paymentStatus: 'PARTIALLY_PAID',
    paymentMethod: 'Transfer',
    orderSource: 'POS_COUNTER',
    ...overrides,
  };
}

function makeShoe(id: string, overrides: Partial<Shoe> = {}): Shoe {
  const now = Date.now();
  return {
    id,
    orderId: 'ord_test_1',
    orderNumber: 'ORD-7777',
    shoeCode: `SH-7777-${id}`,
    customerName: 'Andi Wijaya',
    brand: 'Nike',
    model: 'Dunk Low',
    color: 'Hitam',
    material: 'Leather',
    serviceCode: 'REGLUE',
    serviceName: 'Reglue Total',
    templateId: 'tpl_reglue',
    templateVersion: 1,
    qrPayload: `RESHOES|ORD-7777|${id}`,
    status: 'COMPLETED',
    currentStageIndex: 3,
    totalStages: 3,
    archived: false,
    deadlineMillis: now + 86_400_000,
    createdAt: now,
    updatedAt: now,
    serviceCatalogCode: 'REGLUE_TOTAL',
    financialCategory: 'REPAIR_STRUCTURAL',
    posPriceRp: 100_000,
    directMaterialCostRp: 20_000,
    ...overrides,
  };
}

test('normalizeE164Phone converts Indonesian formats and rejects invalid values', () => {
  assert.equal(normalizeE164Phone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeE164Phone('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeE164Phone('81234567890'), '6281234567890');
  assert.equal(normalizeE164Phone('006281234567890'), '6281234567890');
  assert.equal(normalizeE164Phone('12345'), null);
  assert.equal(normalizeE164Phone(''), null);
});

test('getWhatsAppAgentEnvStatus reports readiness without exposing raw secrets', () => {
  const statusMissing = getWhatsAppAgentEnvStatus({});
  assert.equal(statusMissing.configured, false);
  assert.deepEqual(statusMissing.missingEnvVars, [
    'WHATSAPP_CLOUD_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
  ]);

  const statusReady = getWhatsAppAgentEnvStatus({
    WHATSAPP_CLOUD_ACCESS_TOKEN: 'EAAG_SECRET_SHOULD_NOT_LEAK',
    WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
    WHATSAPP_GRAPH_API_VERSION: 'v21.0',
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: 'verify_xyz',
    WHATSAPP_APP_SECRET: 'secret_abc',
  });
  assert.equal(statusReady.configured, true);
  assert.equal(statusReady.phoneNumberIdMasked, '***2345');
  assert.equal(statusReady.hasWebhookVerifyToken, true);
  assert.equal(statusReady.hasAppSecret, true);
  assert.equal(JSON.stringify(statusReady).includes('EAAG_SECRET_SHOULD_NOT_LEAK'), false);
  assert.equal(JSON.stringify(statusReady).includes('verify_xyz'), false);
  assert.equal(JSON.stringify(statusReady).includes('secret_abc'), false);
});

test('buildOrderCompletedAgentMessage respects pricePending and never outputs LUNAS/Rp0', () => {
  const order = makeOrder({
    partnerId: 'partner_1',
    partnerName: 'Mitra Sneaker BJB',
    pricePending: true,
    totalBillRp: 0,
    amountPaidRp: 0,
    paymentStatus: 'UNPAID',
  });
  const shoes = [makeShoe('1'), makeShoe('2')];
  const built = buildOrderCompletedAgentMessage({
    order,
    shoes,
    shopName: 'ReShoes Banjarbaru',
    trackingBaseUrl: 'https://reshoesbanjarbaru.ai.studio',
  });
  assert.match(built.messageBody, /BELUM DITENTUKAN/i);
  assert.doesNotMatch(built.messageBody, /\*LUNAS\*/i);
  assert.match(built.messageBody, /\/\?track=ORD-7777/);
  assert.match(built.billingSummary, /Belum Ditentukan/i);
});

test('webhook signature and verify token validation enforce constant-time checks', () => {
  const rawBody = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account' }));
  const secret = 'test-app-secret-123';
  const validSig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyMetaWebhookSignature(rawBody, `${validSig.slice(0, -1)}0`, secret), false);
  assert.equal(verifyMetaWebhookSignature(rawBody, undefined, secret), false);
  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, 'wrong-secret'), false);

  assert.equal(verifyMetaWebhookToken('my-token', 'my-token'), true);
  assert.equal(verifyMetaWebhookToken('wrong', 'my-token'), false);
  assert.equal(verifyMetaWebhookToken(undefined, 'my-token'), false);

  const parsed = extractWebhookStatusEvents({
    entry: [
      {
        changes: [
          {
            value: {
              statuses: [
                { id: 'wamid.123', status: 'delivered', timestamp: '1700000000' },
                { id: 'wamid.123', status: 'read', timestamp: '1700000050' },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].status, 'delivered');
  assert.equal(parsed[1].status, 'read');
  assert.equal(parsed[0].timestampMillis, 1700000000000);
});

test('sendWhatsAppCloudMessage skips cleanly when unconfigured and handles mocked Meta API', async () => {
  const cfg = createDefaultWhatsAppAgentConfig();
  const unconf = await sendWhatsAppCloudMessage({
    toPhone: '081234567890',
    bodyText: 'Halo!',
    orderNumber: 'ORD-7777',
    customerName: 'Andi',
    billingSummary: 'LUNAS',
    trackingUrl: 'https://reshoesbanjarbaru.ai.studio/?track=ORD-7777',
    config: cfg,
    envOverride: {},
  });
  assert.equal(unconf.outcome, 'SKIPPED_UNCONFIGURED');

  let capturedUrl = '';
  let capturedAuth = '';
  const okRes = await sendWhatsAppCloudMessage({
    toPhone: '081234567890',
    bodyText: 'Order selesai!',
    orderNumber: 'ORD-7777',
    customerName: 'Andi',
    billingSummary: 'LUNAS',
    trackingUrl: 'https://reshoesbanjarbaru.ai.studio/?track=ORD-7777',
    config: cfg,
    envOverride: {
      accessToken: 'tok_test',
      phoneNumberId: '99887766',
      graphApiVersion: 'v21.0',
    },
    fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      return new Response(
        JSON.stringify({ messages: [{ id: 'wamid.TEST123', message_status: 'accepted' }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch,
  });
  assert.equal(okRes.outcome, 'SENT');
  assert.equal(okRes.providerMessageId, 'wamid.TEST123');
  assert.equal(capturedUrl, 'https://graph.facebook.com/v21.0/99887766/messages');
  assert.equal(capturedAuth, 'Bearer tok_test');

  const failRes = await sendWhatsAppCloudMessage({
    toPhone: '081234567890',
    bodyText: 'Order selesai!',
    orderNumber: 'ORD-7777',
    customerName: 'Andi',
    billingSummary: 'LUNAS',
    trackingUrl: 'https://reshoesbanjarbaru.ai.studio/?track=ORD-7777',
    config: cfg,
    envOverride: {
      accessToken: 'tok_test',
      phoneNumberId: '99887766',
    },
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({ error: { message: 'Invalid token', code: 190 } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
  });
  assert.equal(failRes.outcome, 'FAILED');
  assert.equal(failRes.providerStatus, 'ERROR_190');
});

function completeShoeViaQc(engine: ProductionQueueEngine, ownerId: string, shoeId: string): void {
  const afterEdit = engine.updateShoeStages(ownerId, shoeId, [
    {
      serviceCode: 'CLEANING',
      serviceName: 'Deep Clean',
      stageCode: 'INSPECT',
      stageName: 'Inspeksi Akhir',
      requiredSkill: 'CLEANING',
      estimatedMinutes: 15,
      wageSnapshotRp: 20_000,
      requireQc: true,
      requirePhotoBefore: false,
      requirePhotoProcess: false,
      requirePhotoAfter: false,
    },
  ]);
  const asg = afterEdit.assignments.find((a) => a.shoeId === shoeId && a.status !== 'APPROVED');
  assert.ok(asg, `Expected pending assignment for ${shoeId}`);
  engine.claimStageTask({ actorId: ownerId, assignmentId: asg.id });
  engine.startStageTask({ actorId: ownerId, assignmentId: asg.id });
  engine.completeStageTask({ actorId: ownerId, assignmentId: asg.id, workNotes: 'Selesai uji otomatis' });
  engine.qcDecision({ actorId: ownerId, assignmentId: asg.id, approved: true, notes: 'OK lolos QC' });
}

test('ProductionQueueEngine enqueues WA agent only once all shoes complete and updates webhook status', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER') ?? snap.members[0];
  assert.ok(owner, 'owner member should exist');

  // Enable agent
  engine.updateWhatsAppAgentConfig(owner.id, {
    enabled: true,
    autoSendOnAllCompleted: true,
    sendToPartners: true,
  });

  const created = engine.createOrderWithShoes(owner.id, {
    customerName: 'Siti Aminah',
    customerPhone: '081299998888',
    notes: 'Order 2 pasang',
    billing: {
      entityType: 'CUSTOMER',
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      initialPaidRp: 0,
      paymentMethod: 'Tunai',
    },
    shoes: [
      {
        brand: 'Nike',
        model: 'AF1',
        color: 'Putih',
        material: 'Leather',
        serviceCode: 'REGLUE',
        serviceCatalogCode: 'REGLUE_TOTAL',
        catalogDisplayName: 'Reglue Total',
        financialCategory: 'REPAIR_STRUCTURAL',
        initialConditionNotes: '',
        posPriceRp: 100_000,
        directMaterialCostRp: 20_000,
        inventoryUsageQty: 0,
        templateId: snap.templates[0]?.id ?? null,
      },
      {
        brand: 'Adidas',
        model: 'Samba',
        color: 'Hitam',
        material: 'Suede',
        serviceCode: 'CLEANING',
        serviceCatalogCode: 'DEEP_CLEAN',
        catalogDisplayName: 'Deep Clean',
        financialCategory: 'CLEANING',
        initialConditionNotes: '',
        posPriceRp: 50_000,
        directMaterialCostRp: 10_000,
        inventoryUsageQty: 0,
        templateId: snap.templates[0]?.id ?? null,
      },
    ],
  });

  // Complete only shoe #1 -> order must NOT enqueue WA auto-agent yet
  const shoe1 = created.shoes[0];
  completeShoeViaQc(engine, owner.id, shoe1.id);
  let overview = engine.getWhatsAppAgentOverview(owner.id);
  assert.equal(overview.recentLogs.length, 0);

  // Now complete shoe #2 -> ALL shoes done -> MUST enqueue exactly 1 QUEUED_AGENT entry
  const shoe2 = created.shoes[1];
  completeShoeViaQc(engine, owner.id, shoe2.id);
  overview = engine.getWhatsAppAgentOverview(owner.id);
  assert.equal(overview.recentLogs.length, 1);
  assert.equal(overview.recentLogs[0].status, 'QUEUED_AGENT');
  assert.equal(overview.recentLogs[0].recipientPhone, '6281299998888');

  // Record simulated Meta send & webhook read receipt
  engine.recordAutoWhatsAppAttempt({
    orderId: created.order.id,
    orderNumber: created.order.orderNumber,
    recipientPhone: '6281299998888',
    messageBody: overview.recentLogs[0].messageBody,
    status: 'SENT_AUTO',
    providerMessageId: 'wamid.AUTO_1',
    providerStatus: 'accepted',
  });

  // Re-running candidate scan without force should NOT re-queue already-sent order
  const candidates = engine.getWhatsAppAgentCandidateOrderIds(true);
  assert.equal(candidates.includes(created.order.id), false);

  // Webhook marks delivered -> read
  const updated = engine.applyWhatsAppWebhookStatuses([
    { providerMessageId: 'wamid.AUTO_1', status: 'delivered', timestampMillis: Date.now(), errorMessage: null },
    { providerMessageId: 'wamid.AUTO_1', status: 'read', timestampMillis: Date.now(), errorMessage: null },
  ]);
  assert.equal(updated.updatedCount, 2);

  overview = engine.getWhatsAppAgentOverview(owner.id);
  assert.equal(overview.recentLogs[0].status, 'READ');
  assert.equal(overview.counts.read, 1);
});

test('sendToPartners=false skips automatic WhatsApp enqueue for partner orders', () => {
  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER') ?? snap.members[0];

  engine.updateWhatsAppAgentConfig(owner.id, {
    enabled: true,
    autoSendOnAllCompleted: true,
    sendToPartners: false,
  });

  const partnerRes = engine.upsertPartner(owner.id, {
    partnerName: 'Toko Mitra A',
    phone: '081377776666',
  });

  const created = engine.createOrderWithShoes(owner.id, {
    customerName: 'Toko Mitra A',
    customerPhone: '081377776666',
    notes: 'Order mitra',
    billing: {
      entityType: 'PARTNER',
      partnerId: partnerRes.partner.id,
      pricePending: true,
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      initialPaidRp: 0,
      paymentMethod: 'Tempo',
    },
    shoes: [
      {
        brand: 'Vans',
        model: 'Old Skool',
        color: 'Hitam',
        material: 'Canvas',
        serviceCode: 'CLEANING',
        serviceCatalogCode: 'DEEP_CLEAN',
        catalogDisplayName: 'Deep Clean',
        financialCategory: 'CLEANING',
        initialConditionNotes: '',
        posPriceRp: 0,
        directMaterialCostRp: 10_000,
        inventoryUsageQty: 0,
        templateId: snap.templates[0]?.id ?? null,
      },
    ],
  });

  completeShoeViaQc(engine, owner.id, created.shoes[0].id);
  const overview = engine.getWhatsAppAgentOverview(owner.id);
  assert.equal(overview.recentLogs.length, 0);
  assert.equal(engine.getWhatsAppAgentCandidateOrderIds(true).includes(created.order.id), false);
});

test('inbound WhatsApp auto-reply parses messages, respects pricePending, and deduplicates by wamid', () => {
  const inbound = extractWebhookInboundMessages({
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id: 'wamid.IN_1',
                  from: '6281299991111',
                  type: 'text',
                  timestamp: '1700000000',
                  text: { body: 'Halo kak cek status ord 0123 dong' },
                },
                {
                  id: 'wamid.IN_2',
                  from: '6281299991111',
                  type: 'interactive',
                  timestamp: '1700000010',
                  interactive: { button_reply: { id: 'btn_status', title: 'Cek Status' } },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(inbound.length, 2);
  assert.equal(parseOrderNumberFromInboundText(inbound[0].textBody), 'ORD-0123');
  assert.equal(parseOrderNumberFromInboundText(inbound[1].textBody), null);

  const replyPending = buildInboundStatusReply({
    matches: [
      {
        orderNumber: 'ORD-0123',
        customerName: 'Mitra X',
        partnerName: 'Mitra X',
        status: 'IN_PROGRESS',
        pricePending: true,
        totalBillRp: 0,
        amountPaidRp: 0,
        completedShoes: 0,
        totalShoes: 1,
        shoeSummaries: [{ label: 'Nike Dunk', stageLabel: 'Bonding (1/3)', status: 'IN_PROGRESS' }],
      },
    ],
    requestedOrderNumber: 'ORD-0123',
    shopName: 'ReShoes Banjarbaru',
    trackingBaseUrl: 'https://reshoesbanjarbaru.ai.studio',
  });
  assert.match(replyPending, /BELUM DITENTUKAN/i);
  assert.doesNotMatch(replyPending, /\*LUNAS\*/i);
  assert.match(replyPending, /\/\?track=ORD-0123/);

  const replyEmpty = buildInboundStatusReply({
    matches: [],
    requestedOrderNumber: 'ORD-9999',
    shopName: 'ReShoes Banjarbaru',
  });
  assert.match(replyEmpty, /ORD-9999/);
  assert.match(replyEmpty, /belum ditemukan/i);

  const engine = new ProductionQueueEngine(':memory:');
  assert.equal(engine.hasProcessedInboundWhatsAppMessage('wamid.IN_1'), false);
  engine.recordInboundAutoReplyLog({
    inboundMessageId: 'wamid.IN_1',
    senderPhone: '6281299991111',
    orderNumber: 'ORD-0123',
    replyBody: replyPending,
    status: 'SENT_AUTO',
    providerMessageId: 'wamid.OUT_1',
  });
  assert.equal(engine.hasProcessedInboundWhatsAppMessage('wamid.IN_1'), true);
});

test('Partner Portal HMAC token verifies strictly and isolates partner orders safely', () => {
  const secret = 'portal-test-secret';
  const token = createPartnerPortalToken('partner_abc', secret);
  assert.equal(verifyPartnerPortalToken(token, secret), 'partner_abc');
  assert.equal(verifyPartnerPortalToken(`${token}x`, secret), null);
  assert.equal(verifyPartnerPortalToken(token, 'other-secret'), null);
  assert.equal(verifyPartnerPortalToken('invalid', secret), null);

  const engine = new ProductionQueueEngine(':memory:');
  const snap = engine.getFullSnapshot();
  const owner = snap.members.find((m) => m.role === 'OWNER') ?? snap.members[0];

  const p1 = engine.upsertPartner(owner.id, { partnerName: 'Mitra Satu', phone: '081211112222' }).partner;
  const p2 = engine.upsertPartner(owner.id, { partnerName: 'Mitra Dua', phone: '081233334444' }).partner;

  engine.createOrderWithShoes(owner.id, {
    customerName: p1.partnerName,
    customerPhone: p1.phone,
    notes: 'Order mitra 1 pending price',
    billing: {
      entityType: 'PARTNER',
      partnerId: p1.id,
      pricePending: true,
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      initialPaidRp: 0,
      paymentMethod: 'Tempo',
    },
    shoes: [
      {
        brand: 'Converse',
        model: 'Chuck 70',
        color: 'Hitam',
        material: 'Canvas',
        serviceCode: 'CLEANING',
        serviceCatalogCode: 'DEEP_CLEAN',
        catalogDisplayName: 'Deep Clean',
        financialCategory: 'CLEANING',
        initialConditionNotes: '',
        posPriceRp: 0,
        directMaterialCostRp: 10_000,
        inventoryUsageQty: 0,
        templateId: snap.templates[0]?.id ?? null,
      },
    ],
  });

  engine.createOrderWithShoes(owner.id, {
    customerName: p2.partnerName,
    customerPhone: p2.phone,
    notes: 'Order mitra 2',
    billing: {
      entityType: 'PARTNER',
      partnerId: p2.id,
      expressFeeRp: 0,
      deliveryFeeRp: 0,
      discountRp: 0,
      initialPaidRp: 0,
      paymentMethod: 'Tempo',
    },
    shoes: [
      {
        brand: 'Nike',
        model: 'Cortez',
        color: 'Putih',
        material: 'Leather',
        serviceCode: 'CLEANING',
        serviceCatalogCode: 'DEEP_CLEAN',
        catalogDisplayName: 'Deep Clean',
        financialCategory: 'CLEANING',
        initialConditionNotes: '',
        posPriceRp: 75_000,
        directMaterialCostRp: 15_000,
        inventoryUsageQty: 0,
        templateId: snap.templates[0]?.id ?? null,
      },
    ],
  });

  const portal1 = engine.getPublicPartnerPortal(p1.id);
  assert.ok(portal1);
  assert.equal(portal1.partnerName, 'Mitra Satu');
  assert.equal(portal1.summary.totalOrders, 1);
  assert.equal(portal1.summary.pricePendingOrders, 1);
  assert.equal(portal1.orders[0].pricePending, true);
  assert.equal(portal1.orders[0].totalBillRp, null);
  assert.equal(portal1.orders[0].remainingRp, null);
  assert.equal(portal1.orders[0].paymentStatus, 'PRICE_PENDING');

  // Strict isolation: portal1 does NOT contain Mitra Dua's order
  assert.equal(portal1.orders.some((o) => o.shoes[0]?.brand === 'Nike'), false);
  // Unknown partner returns null
  assert.equal(engine.getPublicPartnerPortal('partner_nonexistent'), null);
});
