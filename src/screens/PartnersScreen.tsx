import React, { useMemo, useState } from 'react';
import {
  Building2,
  Edit2,
  FileText,
  Link2,
  MessageCircle,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import {
  EmptyStateCard,
  KpiMetricCard,
  LiveDeadlineBadge,
  ModalDialog,
  NumericInput,
  PrintableDocumentModal,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
  getStatusToneAndLabel,
} from '../components/SharedComponents';
import { printDirectToThermal } from '../services/thermalPrinter';
import { useReShoes } from '../store/ReShoesContext';
import {
  ORDER_ENTITY_TYPE_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
  Order,
  PARTNER_TYPE_LABELS,
  Partner,
  PartnerPricingRule,
  PartnerStatus,
  PartnerType,
} from '../types/models';
import {
  buildOrderTrackingUrl,
  buildPartnerDocumentText,
  buildPickupReadyWhatsAppMessage,
  buildWaMeUrl,
  formatDateTime,
  formatRupiah,
  generateId,
  normalizePhoneNumber,
} from '../utils/formatters';

export const PartnersScreen: React.FC = () => {
  const { state, activeMember, authToken, serverUrl, upsertPartner, deletePartner, recordWhatsAppLog, showToast } = useReShoes();

  const [portalBusyId, setPortalBusyId] = useState<string | null>(null);

  const handleCopyPartnerPortalLink = async (partner: Partner, openWhatsApp = false) => {
    if (!authToken) return;
    setPortalBusyId(partner.id);
    try {
      const apiBase = (serverUrl || '').trim().replace(/\/+$/, '');
      const res = await fetch(`${apiBase}/api/partners/${encodeURIComponent(partner.id)}/portal-link`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || 'Gagal membuat link portal mitra.');
      }
      const portalUrl = json.url;
      try {
        await navigator.clipboard?.writeText(portalUrl);
      } catch {
        // Ignore clipboard denial on restricted WebViews
      }
      if (openWhatsApp) {
        const normPhone = normalizePhoneNumber(partner.phone);
        if (normPhone) {
          const shop = state.settings.shopName || 'ReShoes Banjarbaru';
          const msg = `Halo Kak ${partner.partnerName},\n\nBerikut link *Portal Mitra ${shop}* untuk memantau progres semua order sepatu Anda secara langsung:\n${portalUrl}\n\nTerima kasih atas kerja samanya!`;
          const link = document.createElement('a');
          link.href = buildWaMeUrl(normPhone, msg);
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.click();
          showToast(`Link portal disalin & dibuka di WhatsApp ${partner.partnerName}.`, 'success');
          return;
        }
      }
      showToast(`Link portal ${partner.partnerName} berhasil disalin.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat link portal.', 'error');
    } finally {
      setPortalBusyId(null);
    }
  };

  const [tab, setTab] = useState<'PARTNERS' | 'ORDERS' | 'SHOES'>('PARTNERS');
  const [ordersFilter, setOrdersFilter] = useState<'ALL' | 'UNPAID' | 'READY_PICKUP'>('ALL');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<Partner> | null>(null);
  const [printDoc, setPrintDoc] = useState<{
    docType: 'INVOICE' | 'NOTA' | 'KWITANSI';
    order: Order;
  } | null>(null);

  const partnerOrders = useMemo(
    () => state.orders.filter((o) => !o.archived && o.entityType === 'PARTNER'),
    [state.orders]
  );

  const partnerShoes = useMemo(() => {
    const pOrderIds = new Set(partnerOrders.map((o) => o.id));
    return state.shoes.filter((s) => !s.archived && (s.entityType === 'PARTNER' || pOrderIds.has(s.orderId)));
  }, [state.shoes, partnerOrders]);

  const partnerStatsById = useMemo(() => {
    const map = new Map<
      string,
      {
        ordersCount: number;
        unpaidRp: number;
        readyPickupCount: number;
        priorityOrder: Order | null;
      }
    >();
    for (const o of partnerOrders) {
      if (!o.partnerId) continue;
      const cur = map.get(o.partnerId) ?? {
        ordersCount: 0,
        unpaidRp: 0,
        readyPickupCount: 0,
        priorityOrder: null,
      };
      cur.ordersCount += 1;
      const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
      if (rem > 0) cur.unpaidRp += rem;
      if (o.status === 'COMPLETED') cur.readyPickupCount += 1;
      if (!cur.priorityOrder) {
        if (o.status === 'COMPLETED' || rem > 0) cur.priorityOrder = o;
      } else if (o.status === 'COMPLETED' && cur.priorityOrder.status !== 'COMPLETED') {
        cur.priorityOrder = o;
      }
      map.set(o.partnerId, cur);
    }
    return map;
  }, [partnerOrders]);

  const partnersById = useMemo(() => {
    const map = new Map<string, Partner>();
    for (const p of state.partners) map.set(p.id, p);
    return map;
  }, [state.partners]);

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.partners.filter((p) => {
      if (!q) return true;
      return `${p.partnerCode} ${p.partnerName} ${p.contactPerson} ${p.phone}`.toLowerCase().includes(q);
    });
  }, [state.partners, search]);

  const filteredPartnerOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return partnerOrders.filter((o) => {
      const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
      if (ordersFilter === 'UNPAID' && rem <= 0) return false;
      if (ordersFilter === 'READY_PICKUP' && o.status !== 'COMPLETED') return false;
      if (!q) return true;
      return `${o.orderNumber} ${o.partnerName || ''} ${o.partnerOrderNumber || ''} ${o.customerName}`
        .toLowerCase()
        .includes(q);
    });
  }, [partnerOrders, ordersFilter, search]);

  const filteredPartnerShoes = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return partnerShoes;
    return partnerShoes.filter((s) =>
      `${s.shoeCode} ${s.queueCode || ''} ${s.partnerName || ''} ${s.brand} ${s.serviceName}`
        .toLowerCase()
        .includes(q)
    );
  }, [partnerShoes, search]);

  const totalPartnerRevenueRp = partnerOrders.reduce((a, o) => a + o.totalBillRp, 0);
  const totalPartnerCashRp = partnerOrders.reduce((a, o) => a + o.amountPaidRp, 0);
  const totalPartnerReceivableRp = partnerOrders.reduce(
    (a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp),
    0
  );
  const unpaidPartnerOrdersCount = partnerOrders.filter((o) => !o.pricePending && o.totalBillRp - o.amountPaidRp > 0).length;
  const pricePendingPartnerOrdersCount = partnerOrders.filter((o) => Boolean(o.pricePending)).length;
  const readyPartnerOrdersCount = partnerOrders.filter((o) => o.status === 'COMPLETED').length;

  const handleSavePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.partnerName?.trim()) return;
    const res = await upsertPartner({
      id: editing.id,
      partnerCode: editing.partnerCode,
      partnerName: editing.partnerName.trim(),
      contactPerson: editing.contactPerson?.trim() || '',
      phone: editing.phone?.trim() || '',
      address: editing.address?.trim() || null,
      partnerType: editing.partnerType ?? 'RESELLER',
      paymentTerms: editing.paymentTerms?.trim() || 'Tempo 14 Hari',
      status: editing.status ?? 'ACTIVE',
      notes: editing.notes?.trim() || null,
      pricingRules: editing.pricingRules ?? [],
    });
    if (res.ok) setEditing(null);
  };

  const addPricingRule = () => {
    if (!editing) return;
    const firstCatalog = state.catalogItems.find((c) => c.active);
    const rule: PartnerPricingRule = {
      id: generateId('prule'),
      partnerId: editing.id || 'draft',
      catalogCode: firstCatalog?.catalogCode || 'BASIC_CLEANING_REGULER',
      serviceName: firstCatalog?.displayName || 'Basic Cleaning',
      partnerPriceRp: firstCatalog ? Math.round(firstCatalog.defaultPosPriceRp * 0.85) : 35000,
    };
    setEditing({ ...editing, pricingRules: [...(editing.pricingRules ?? []), rule] });
  };

  const docText = useMemo(() => {
    if (!printDoc) return '';
    const orderShoes = state.shoes.filter((s) => s.orderId === printDoc.order.id);
    const partner = state.partners.find((p) => p.id === printDoc.order.partnerId) ?? null;
    const txs = state.paymentTransactions.filter((t) => t.orderId === printDoc.order.id);
    return buildPartnerDocumentText({
      docType: printDoc.docType,
      order: printDoc.order,
      shoes: orderShoes,
      partner,
      transactions: txs,
      cashierName: activeMember?.displayName || 'Admin ReShoes',
    });
  }, [printDoc, state.shoes, state.partners, state.paymentTransactions, activeMember]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Mitra B2B / Reseller"
        subtitle="Manajemen mitra tanpa batas, kesepakatan harga khusus per katalog, daftar sepatu mitra, serta cetak Invoice, Nota & Kwitansi."
        action={
          <button
            type="button"
            onClick={() =>
              setEditing({
                partnerName: '',
                contactPerson: '',
                phone: '',
                address: '',
                partnerType: 'RESELLER',
                paymentTerms: 'Tempo 14 Hari',
                status: 'ACTIVE',
                pricingRules: [],
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
          >
            <Plus className="h-4 w-4" />
            Tambah Mitra
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiMetricCard
          title="Mitra Terdaftar"
          value={String(state.partners.length)}
          subtitle={`${state.partners.filter((p) => p.status === 'ACTIVE').length} aktif`}
          icon={<Building2 className="h-4 w-4" />}
          accent="info"
        />
        <KpiMetricCard
          title="Order & Sepatu Mitra"
          value={`${partnerOrders.length} / ${partnerShoes.length}`}
          subtitle="Order / Pasang B2B"
          accent="gold"
        />
        <KpiMetricCard
          title="Kas Masuk Mitra"
          value={formatRupiah(totalPartnerCashRp)}
          subtitle={`Total tagihan ${formatRupiah(totalPartnerRevenueRp)}`}
          accent="success"
        />
        <KpiMetricCard
          title="Piutang Mitra"
          value={formatRupiah(totalPartnerReceivableRp)}
          subtitle={`${unpaidPartnerOrdersCount} belum lunas${pricePendingPartnerOrdersCount > 0 ? ` • ${pricePendingPartnerOrdersCount} harga TBD` : ''} • ${readyPartnerOrdersCount} siap ambil`}
          accent={totalPartnerReceivableRp > 0 ? 'warning' : 'neutral'}
          onClick={() => {
            setTab('ORDERS');
            setOrdersFilter('UNPAID');
          }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-1 text-xs font-bold">
          {(
            [
              { id: 'PARTNERS', label: `Daftar Mitra (${state.partners.length})` },
              { id: 'ORDERS', label: `Order Mitra (${partnerOrders.length})` },
              { id: 'SHOES', label: `Daftar Sepatu Mitra (${partnerShoes.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 transition-colors ${
                tab === t.id
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari mitra, kode, kontak..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {tab === 'PARTNERS' && (
        <ResponsiveDataView
          data={filteredPartners}
          emptyState={
            <EmptyStateCard
              icon={<Building2 className="h-6 w-6" />}
              title="Belum Ada Mitra Terdaftar"
              subtitle="Tambahkan mitra reseller, korporat, atau laundry partner beserta tarif kesepakatan khususnya."
            />
          }
          columns={[
            {
              key: 'name',
              header: 'Mitra & PIC',
              render: (p) => (
                <div>
                  <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">{p.partnerCode}</div>
                  <div className="font-bold">{p.partnerName}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    PIC: {p.contactPerson || '-'} ({p.phone || '-'})
                  </div>
                </div>
              ),
            },
            {
              key: 'type',
              header: 'Tipe & Termin',
              render: (p) => (
                <div>
                  <div className="font-semibold">{PARTNER_TYPE_LABELS[p.partnerType]}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{p.paymentTerms}</div>
                </div>
              ),
            },
            {
              key: 'rules',
              header: 'Tarif & Piutang',
              render: (p) => {
                const stats = partnerStatsById.get(p.id);
                return (
                  <div className="space-y-0.5">
                    <div className="font-mono-num font-bold text-[var(--info)]">
                      {p.pricingRules.length} layanan khusus
                    </div>
                    {stats && stats.unpaidRp > 0 && (
                      <div className="font-mono-num text-[11px] font-bold text-[var(--error)]">
                        Piutang {formatRupiah(stats.unpaidRp)}
                      </div>
                    )}
                    {stats && stats.readyPickupCount > 0 && (
                      <div className="text-[10px] font-bold text-[#15803D]">
                        {stats.readyPickupCount} order siap ambil
                      </div>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'status',
              header: 'Status',
              render: (p) => (
                <StatusBadge
                  label={p.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}
                  tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Aksi',
              align: 'right',
              render: (p) => {
                const stats = partnerStatsById.get(p.id);
                const priorityOrder = stats?.priorityOrder;
                const normPhone = normalizePhoneNumber(p.phone || priorityOrder?.customerPhone);
                const waBody = priorityOrder
                  ? buildPickupReadyWhatsAppMessage(
                      priorityOrder,
                      state.shoes.filter((s) => s.orderId === priorityOrder.id && !s.archived),
                      state.settings.shopName || 'ReShoes Banjarbaru'
                    )
                  : '';
                return (
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      disabled={portalBusyId === p.id}
                      onClick={() => void handleCopyPartnerPortalLink(p, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/30 px-2 py-1 text-[11px] font-bold text-[var(--brand-gold)] hover:opacity-90 disabled:opacity-50"
                      title="Salin link portal monitoring semua order mitra"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {portalBusyId === p.id ? '...' : 'Portal'}
                    </button>
                    {normPhone && priorityOrder && (
                      <a
                        href={buildWaMeUrl(normPhone, waBody)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          void recordWhatsAppLog({
                            eventKey: `${priorityOrder.id}_PARTNER_REMINDER_${Date.now()}`,
                            orderId: priorityOrder.id,
                            orderNumber: priorityOrder.orderNumber,
                            templateKey: 'RECEIPT_POS',
                            recipientPhone: normPhone,
                            messageBody: waBody,
                            status: 'OPENED_IN_WHATSAPP',
                            isResend: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#126235]"
                        title="WA tagihan / info siap ambil mitra"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WA
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="rounded-lg border border-[var(--border-default)] p-1.5 hover:bg-[var(--surface-secondary)]"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePartner(p.id)}
                      className="rounded-lg border border-[var(--error)]/30 p-1.5 text-[var(--error)] hover:bg-[var(--error-bg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              },
            },
          ]}
          renderMobileCard={(p) => {
            const stats = partnerStatsById.get(p.id);
            const priorityOrder = stats?.priorityOrder;
            const normPhone = normalizePhoneNumber(p.phone || priorityOrder?.customerPhone);
            const waBody = priorityOrder
              ? buildPickupReadyWhatsAppMessage(
                  priorityOrder,
                  state.shoes.filter((s) => s.orderId === priorityOrder.id && !s.archived),
                  state.settings.shopName || 'ReShoes Banjarbaru'
                )
              : '';
            return (
              <ReShoesCard className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">{p.partnerCode}</div>
                    <div className="text-sm font-bold">{p.partnerName}</div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {PARTNER_TYPE_LABELS[p.partnerType]} • {p.paymentTerms}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge label={p.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'} tone={p.status === 'ACTIVE' ? 'success' : 'neutral'} />
                    {stats && stats.unpaidRp > 0 && (
                      <StatusBadge label={`Piutang ${formatRupiah(stats.unpaidRp)}`} tone="error" />
                    )}
                    {stats && stats.readyPickupCount > 0 && (
                      <StatusBadge label={`${stats.readyPickupCount} Siap Ambil`} tone="success" />
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2 text-xs">
                  <span>{p.pricingRules.length} tarif khusus</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={portalBusyId === p.id}
                      onClick={() => void handleCopyPartnerPortalLink(p, Boolean(normPhone))}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--brand-gold)]/40 bg-[var(--primary-tint)]/30 px-2.5 py-1 text-[11px] font-bold text-[var(--brand-gold)] disabled:opacity-50"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {portalBusyId === p.id ? '...' : 'Link Portal'}
                    </button>
                    {normPhone && priorityOrder && (
                      <a
                        href={buildWaMeUrl(normPhone, waBody)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          void recordWhatsAppLog({
                            eventKey: `${priorityOrder.id}_PARTNER_REMINDER_${Date.now()}`,
                            orderId: priorityOrder.id,
                            orderNumber: priorityOrder.orderNumber,
                            templateKey: 'RECEIPT_POS',
                            recipientPhone: normPhone,
                            messageBody: waBody,
                            status: 'OPENED_IN_WHATSAPP',
                            isResend: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WA Mitra
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="font-bold text-[var(--brand-gold)]"
                    >
                      Kelola
                    </button>
                  </div>
                </div>
              </ReShoesCard>
            );
          }}
        />
      )}

      {tab === 'ORDERS' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: `Semua (${partnerOrders.length})` },
                { id: 'UNPAID', label: `Belum Lunas (${unpaidPartnerOrdersCount})` },
                { id: 'READY_PICKUP', label: `Siap Diambil (${readyPartnerOrdersCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrdersFilter(f.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  ordersFilter === f.id
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <ResponsiveDataView
            data={filteredPartnerOrders}
          emptyState={
            <EmptyStateCard
              icon={<FileText className="h-6 w-6" />}
              title="Belum Ada Order Mitra"
              subtitle="Buat order dengan memilih klasifikasi 'Mitra B2B / Reseller' di halaman Order & POS."
            />
          }
          columns={[
            {
              key: 'ord',
              header: 'Order / Mitra',
              render: (o) => (
                <div>
                  <div className="font-mono-num font-bold">{o.orderNumber}</div>
                  <div className="text-[11px] text-[var(--brand-gold)]">{o.partnerName || o.customerName}</div>
                  {o.partnerOrderNumber && (
                    <div className="text-[10px] text-[var(--text-muted)]">Ref Mitra: {o.partnerOrderNumber}</div>
                  )}
                </div>
              ),
            },
            {
              key: 'shoes',
              header: 'Pasang',
              align: 'right',
              render: (o) => <span className="font-mono-num font-bold">{o.totalShoes} psg</span>,
            },
            {
              key: 'bill',
              header: 'Tagihan / Sisa',
              align: 'right',
              render: (o) => {
                if (o.pricePending) {
                  return <div className="text-xs font-bold text-[var(--brand-gold)]">Belum Ditentukan</div>;
                }
                const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
                return (
                  <div className="font-mono-num">
                    <div className="font-bold">{formatRupiah(o.totalBillRp)}</div>
                    <div className="text-[11px] text-[var(--success)]">Diterima: {formatRupiah(o.amountPaidRp)}</div>
                    {rem > 0 && (
                      <div className="text-[11px] font-bold text-[var(--error)]">Sisa: {formatRupiah(rem)}</div>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'status',
              header: 'Status & Bayar',
              render: (o) => (
                <div className="flex flex-col items-start gap-1">
                  {o.status === 'COMPLETED' && <StatusBadge label="Siap Diambil" tone="success" />}
                  <StatusBadge
                    label={o.pricePending ? 'Harga Belum Ditentukan' : ORDER_PAYMENT_STATUS_LABELS[o.paymentStatus]}
                    tone={
                      o.pricePending
                        ? 'gold'
                        : o.paymentStatus === 'PAID'
                          ? 'success'
                          : o.paymentStatus === 'UNPAID'
                            ? 'error'
                            : 'warning'
                    }
                  />
                </div>
              ),
            },
            {
              key: 'docs',
              header: 'Dokumen & Lacak WA',
              align: 'right',
              render: (o) => {
                const partner = o.partnerId ? partnersById.get(o.partnerId) : undefined;
                const normPhone = normalizePhoneNumber(partner?.phone || o.customerPhone);
                const orderShoes = state.shoes.filter((s) => s.orderId === o.id && !s.archived);
                const waBody = buildPickupReadyWhatsAppMessage(
                  o,
                  orderShoes,
                  state.settings.shopName || 'ReShoes Banjarbaru'
                );
                return (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {normPhone && (
                      <a
                        href={buildWaMeUrl(normPhone, waBody)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          void recordWhatsAppLog({
                            eventKey: `${o.id}_PARTNER_ORDER_WA_${Date.now()}`,
                            orderId: o.id,
                            orderNumber: o.orderNumber,
                            templateKey: 'RECEIPT_POS',
                            recipientPhone: normPhone,
                            messageBody: waBody,
                            status: 'OPENED_IN_WHATSAPP',
                            isResend: true,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2 py-1 text-[10px] font-bold text-white"
                      >
                        <MessageCircle className="h-3 w-3" />
                        WA
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(buildOrderTrackingUrl(o.orderNumber));
                        showToast(`Link lacak ${o.orderNumber} disalin.`, 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 py-1 text-[10px] font-bold hover:bg-[var(--surface-secondary)]"
                      title="Salin link lacak order"
                    >
                      <Link2 className="h-3 w-3" />
                      Lacak
                    </button>
                    {(['INVOICE', 'NOTA', 'KWITANSI'] as const).map((docType) => (
                      <button
                        key={docType}
                        type="button"
                        onClick={() => setPrintDoc({ docType, order: o })}
                        className="rounded-lg border border-[var(--border-default)] px-2 py-1 text-[10px] font-bold hover:bg-[var(--surface-secondary)]"
                      >
                        {docType}
                      </button>
                    ))}
                  </div>
                );
              },
            },
          ]}
          renderMobileCard={(o) => {
            const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
            const partner = o.partnerId ? partnersById.get(o.partnerId) : undefined;
            const normPhone = normalizePhoneNumber(partner?.phone || o.customerPhone);
            const orderShoes = state.shoes.filter((s) => s.orderId === o.id && !s.archived);
            const waBody = buildPickupReadyWhatsAppMessage(
              o,
              orderShoes,
              state.settings.shopName || 'ReShoes Banjarbaru'
            );
            return (
              <ReShoesCard className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-num font-bold">{o.orderNumber}</div>
                    <div className="text-xs font-semibold text-[var(--brand-gold)]">{o.partnerName || o.customerName}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {o.status === 'COMPLETED' && <StatusBadge label="Siap Diambil" tone="success" />}
                    <StatusBadge
                      label={o.pricePending ? 'Harga Belum Ditentukan' : ORDER_PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      tone={
                        o.pricePending
                          ? 'gold'
                          : o.paymentStatus === 'PAID'
                            ? 'success'
                            : o.paymentStatus === 'UNPAID'
                              ? 'error'
                              : 'warning'
                      }
                    />
                  </div>
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-xs">
                  {o.pricePending ? (
                    <span className="font-bold text-[var(--brand-gold)]">Tagihan: Belum Ditentukan</span>
                  ) : (
                    <>
                      <span>Tagihan: {formatRupiah(o.totalBillRp)}</span>
                      <span className="text-[var(--success)]">Kas: {formatRupiah(o.amountPaidRp)}</span>
                      {rem > 0 && <span className="font-bold text-[var(--error)]">Sisa: {formatRupiah(rem)}</span>}
                    </>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {normPhone && (
                    <a
                      href={buildWaMeUrl(normPhone, waBody)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        void recordWhatsAppLog({
                          eventKey: `${o.id}_PARTNER_ORDER_WA_${Date.now()}`,
                          orderId: o.id,
                          orderNumber: o.orderNumber,
                          templateKey: 'RECEIPT_POS',
                          recipientPhone: normPhone,
                          messageBody: waBody,
                          status: 'OPENED_IN_WHATSAPP',
                          isResend: true,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WA Mitra
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(buildOrderTrackingUrl(o.orderNumber));
                      showToast(`Link lacak ${o.orderNumber} disalin.`, 'success');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-bold"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Link Lacak
                  </button>
                  {(['INVOICE', 'NOTA', 'KWITANSI'] as const).map((docType) => (
                    <button
                      key={docType}
                      type="button"
                      onClick={() => setPrintDoc({ docType, order: o })}
                      className="flex-1 rounded-lg border border-[var(--border-default)] px-2 py-1 text-[11px] font-bold"
                    >
                      {docType}
                    </button>
                  ))}
                </div>
              </ReShoesCard>
            );
          }}
        />
        </div>
      )}

      {tab === 'SHOES' && (
        <ResponsiveDataView
          data={filteredPartnerShoes}
          emptyState={
            <EmptyStateCard
              icon={<Building2 className="h-6 w-6" />}
              title="Belum Ada Sepatu Mitra"
              subtitle="Sepatu dari order Mitra B2B akan muncul di sini dalam mode tabel maupun kartu."
            />
          }
          columns={[
            {
              key: 'code',
              header: 'Kode Antrean / Sepatu',
              render: (s) => (
                <div>
                  <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">
                    {s.queueCode || s.shoeCode}
                  </div>
                  <div className="font-mono-num text-xs font-bold">{s.shoeCode}</div>
                </div>
              ),
            },
            {
              key: 'partner',
              header: 'Mitra / Sepatu',
              render: (s) => (
                <div>
                  <div className="font-bold">{s.partnerName || s.customerName}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {s.brand} {s.model || ''} • {s.serviceName}
                  </div>
                </div>
              ),
            },
            {
              key: 'price',
              header: 'Tarif Mitra',
              align: 'right',
              render: (s) =>
                s.pricePending ? (
                  <span className="text-xs font-bold text-[var(--brand-gold)]">Belum Ditentukan</span>
                ) : (
                  <span className="font-mono-num font-bold">{formatRupiah(s.posPriceRp)}</span>
                ),
            },
            {
              key: 'deadline',
              header: 'Deadline & Status',
              render: (s) => {
                const st = getStatusToneAndLabel(s.status);
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge label={st.label} tone={st.tone} />
                    <LiveDeadlineBadge
                      deadlineMillis={s.deadlineMillis}
                      queueStatus={s.queueStatus}
                      warningHours={state.settings.deadlineWarningHours}
                      nearHours={state.settings.deadlineNearHours}
                      criticalHours={state.settings.deadlineCriticalHours}
                      isCompleted={s.status === 'COMPLETED'}
                      slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                    />
                  </div>
                );
              },
            },
          ]}
          renderMobileCard={(s) => {
            const st = getStatusToneAndLabel(s.status);
            return (
              <ReShoesCard className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">
                      {s.queueCode || s.shoeCode} • {s.shoeCode}
                    </div>
                    <div className="text-sm font-bold">{s.partnerName || s.customerName}</div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {s.brand} {s.model || ''} • {s.serviceName}
                    </div>
                  </div>
                  <StatusBadge label={st.label} tone={st.tone} />
                </div>
                <div className="flex items-center justify-between border-t border-[var(--divider-subtle)] pt-2">
                  <span className="font-mono-num text-xs font-bold">{formatRupiah(s.posPriceRp)}</span>
                  <LiveDeadlineBadge
                    deadlineMillis={s.deadlineMillis}
                    queueStatus={s.queueStatus}
                    warningHours={state.settings.deadlineWarningHours}
                    nearHours={state.settings.deadlineNearHours}
                    criticalHours={state.settings.deadlineCriticalHours}
                    isCompleted={s.status === 'COMPLETED'}
                    slaIncludeHoldTime={state.settings.slaIncludeHoldTime}
                  />
                </div>
              </ReShoesCard>
            );
          }}
        />
      )}

      {/* Partner Form + Custom Pricing Rules */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Kelola Mitra • ${editing.partnerName}` : 'Tambah Mitra B2B Baru'}
        maxWidthClass="max-w-2xl"
      >
        {editing && (
          <form onSubmit={handleSavePartner} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">Nama Mitra / Usaha *</label>
                <input
                  type="text"
                  required
                  value={editing.partnerName || ''}
                  onChange={(e) => setEditing({ ...editing, partnerName: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">PIC / Contact Person</label>
                <input
                  type="text"
                  value={editing.contactPerson || ''}
                  onChange={(e) => setEditing({ ...editing, contactPerson: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Nomor Telepon</label>
                <input
                  type="text"
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Tipe Mitra</label>
                <select
                  value={editing.partnerType ?? 'RESELLER'}
                  onChange={(e) => setEditing({ ...editing, partnerType: e.target.value as PartnerType })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  {Object.entries(PARTNER_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Termin Pembayaran</label>
                <input
                  type="text"
                  value={editing.paymentTerms || ''}
                  onChange={(e) => setEditing({ ...editing, paymentTerms: e.target.value })}
                  placeholder="Contoh: Cash / DP 30% / Tempo 14 Hari"
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Status</label>
                <select
                  value={editing.status ?? 'ACTIVE'}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as PartnerStatus })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  <option value="ACTIVE">Aktif</option>
                  <option value="INACTIVE">Nonaktif</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-[var(--border-default)] p-3">
              <div className="flex items-center justify-between">
                <div className="font-bold">Kesepakatan Harga Khusus Mitra (Auto-fill di POS)</div>
                <button
                  type="button"
                  onClick={addPricingRule}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--warning)]"
                >
                  <Plus className="h-3 w-3" />
                  Tambah Tarif Khusus
                </button>
              </div>
              {(editing.pricingRules ?? []).length === 0 ? (
                <div className="text-[11px] text-[var(--text-muted)]">
                  Belum ada tarif khusus — akan memakai tarif katalog standar jika kosong.
                </div>
              ) : (
                <div className="space-y-2">
                  {(editing.pricingRules ?? []).map((rule, idx) => (
                    <div key={rule.id} className="grid grid-cols-12 items-center gap-2">
                      <select
                        value={rule.catalogCode}
                        onChange={(e) => {
                          const cat = state.catalogItems.find((c) => c.catalogCode === e.target.value);
                          const next = [...(editing.pricingRules ?? [])];
                          next[idx] = {
                            ...rule,
                            catalogCode: e.target.value,
                            serviceName: cat?.displayName || rule.serviceName,
                          };
                          setEditing({ ...editing, pricingRules: next });
                        }}
                        className="col-span-6 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1.5"
                      >
                        {state.catalogItems.map((c) => (
                          <option key={c.catalogCode} value={c.catalogCode}>
                            {c.displayName} (Std {formatRupiah(c.defaultPosPriceRp)})
                          </option>
                        ))}
                      </select>
                      <NumericInput
                        min={0}
                        emptyFallback={0}
                        value={rule.partnerPriceRp}
                        onChange={(val) => {
                          const next = [...(editing.pricingRules ?? [])];
                          next[idx] = { ...rule, partnerPriceRp: val };
                          setEditing({ ...editing, pricingRules: next });
                        }}
                        className="col-span-4 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (editing.pricingRules ?? []).filter((_, i) => i !== idx);
                          setEditing({ ...editing, pricingRules: next });
                        }}
                        className="col-span-2 flex justify-center rounded-lg border border-[var(--error)]/30 p-1.5 text-[var(--error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
              >
                Simpan Mitra
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Printable Invoice / Nota / Kwitansi */}
      <PrintableDocumentModal
        open={Boolean(printDoc)}
        onClose={() => setPrintDoc(null)}
        title={printDoc ? `${printDoc.docType} Mitra • ${printDoc.order.orderNumber}` : ''}
        thermalText={printDoc ? docText : undefined}
        printerSettings={state.printerSettings}
      >
        {printDoc && (
          <div className="space-y-4">
            <div className="flex items-start justify-between border-b border-slate-300 pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">RESHOES BANJARBARU</h2>
                <p className="text-xs text-slate-600">
                  {printDoc.docType} {ORDER_ENTITY_TYPE_LABELS.PARTNER}
                </p>
              </div>
              <div className="text-right text-xs">
                <div className="font-mono font-bold">
                  {printDoc.docType.slice(0, 3)}-{printDoc.order.orderNumber}
                </div>
                <div className="text-slate-600">{formatDateTime(printDoc.order.createdAt)}</div>
              </div>
            </div>

            <pre className="whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-900">
              {docText}
            </pre>

            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  const res = await printDirectToThermal(docText, state.printerSettings, {
                    title: `${printDoc.docType} Mitra • ${printDoc.order.orderNumber}`,
                    allowBrowserFallback: true,
                  });
                  showToast(res.message, res.ok ? 'success' : 'error');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-4 w-4" />
                Print Thermal {printDoc.docType}
              </button>
            </div>
          </div>
        )}
      </PrintableDocumentModal>
    </div>
  );
};
