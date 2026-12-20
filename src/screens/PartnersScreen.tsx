import React, { useMemo, useState } from 'react';
import {
  Building2,
  Edit2,
  FileText,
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
import { buildPartnerDocumentText, formatDateTime, formatRupiah, generateId } from '../utils/formatters';

export const PartnersScreen: React.FC = () => {
  const { state, activeMember, upsertPartner, deletePartner, showToast } = useReShoes();

  const [tab, setTab] = useState<'PARTNERS' | 'ORDERS' | 'SHOES'>('PARTNERS');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Partial<Partner> | null>(null);
  const [printDoc, setPrintDoc] = useState<{
    docType: 'INVOICE' | 'NOTA' | 'KWITANSI';
    order: Order;
  } | null>(null);

  const partnerOrders = useMemo(
    () => state.orders.filter((o) => o.entityType === 'PARTNER'),
    [state.orders]
  );

  const partnerShoes = useMemo(() => {
    const pOrderIds = new Set(partnerOrders.map((o) => o.id));
    return state.shoes.filter((s) => s.entityType === 'PARTNER' || pOrderIds.has(s.orderId));
  }, [state.shoes, partnerOrders]);

  const filteredPartners = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.partners.filter((p) => {
      if (!q) return true;
      return `${p.partnerCode} ${p.partnerName} ${p.contactPerson} ${p.phone}`.toLowerCase().includes(q);
    });
  }, [state.partners, search]);

  const totalPartnerRevenueRp = partnerOrders.reduce((a, o) => a + o.totalBillRp, 0);
  const totalPartnerCashRp = partnerOrders.reduce((a, o) => a + o.amountPaidRp, 0);
  const totalPartnerReceivableRp = partnerOrders.reduce(
    (a, o) => a + Math.max(0, o.totalBillRp - o.amountPaidRp),
    0
  );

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
          subtitle="Sisa tagihan aktif"
          accent={totalPartnerReceivableRp > 0 ? 'warning' : 'neutral'}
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
              header: 'Tarif Khusus',
              render: (p) => (
                <span className="font-mono-num font-bold text-[var(--info)]">
                  {p.pricingRules.length} layanan khusus
                </span>
              ),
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
              render: (p) => (
                <div className="flex justify-end gap-1.5">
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
              ),
            },
          ]}
          renderMobileCard={(p) => (
            <ReShoesCard className="space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">{p.partnerCode}</div>
                  <div className="text-sm font-bold">{p.partnerName}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {PARTNER_TYPE_LABELS[p.partnerType]} • {p.paymentTerms}
                  </div>
                </div>
                <StatusBadge label={p.status} tone={p.status === 'ACTIVE' ? 'success' : 'neutral'} />
              </div>
              <div className="flex items-center justify-between border-t border-[var(--divider-subtle)] pt-2 text-xs">
                <span>{p.pricingRules.length} tarif khusus</span>
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="font-bold text-[var(--brand-gold)]"
                >
                  Kelola
                </button>
              </div>
            </ReShoesCard>
          )}
        />
      )}

      {tab === 'ORDERS' && (
        <ResponsiveDataView
          data={partnerOrders}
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
              header: 'Tagihan / Kas Diterima',
              align: 'right',
              render: (o) => (
                <div className="font-mono-num">
                  <div className="font-bold">{formatRupiah(o.totalBillRp)}</div>
                  <div className="text-[11px] text-[var(--success)]">Diterima: {formatRupiah(o.amountPaidRp)}</div>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Pembayaran',
              render: (o) => (
                <StatusBadge
                  label={ORDER_PAYMENT_STATUS_LABELS[o.paymentStatus]}
                  tone={o.paymentStatus === 'PAID' ? 'success' : o.paymentStatus === 'UNPAID' ? 'error' : 'warning'}
                />
              ),
            },
            {
              key: 'docs',
              header: 'Cetak Dokumen Mitra',
              align: 'right',
              render: (o) => (
                <div className="flex justify-end gap-1.5">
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
              ),
            },
          ]}
          renderMobileCard={(o) => (
            <ReShoesCard className="space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-num font-bold">{o.orderNumber}</div>
                  <div className="text-xs font-semibold text-[var(--brand-gold)]">{o.partnerName || o.customerName}</div>
                </div>
                <StatusBadge label={ORDER_PAYMENT_STATUS_LABELS[o.paymentStatus]} tone="info" />
              </div>
              <div className="flex justify-between text-xs">
                <span>Tagihan: {formatRupiah(o.totalBillRp)}</span>
                <span className="text-[var(--success)]">Kas: {formatRupiah(o.amountPaidRp)}</span>
              </div>
              <div className="flex gap-1.5 pt-1">
                {(['INVOICE', 'NOTA', 'KWITANSI'] as const).map((docType) => (
                  <button
                    key={docType}
                    type="button"
                    onClick={() => setPrintDoc({ docType, order: o })}
                    className="flex-1 rounded-lg border border-[var(--border-default)] py-1 text-[11px] font-bold"
                  >
                    {docType}
                  </button>
                ))}
              </div>
            </ReShoesCard>
          )}
        />
      )}

      {tab === 'SHOES' && (
        <ResponsiveDataView
          data={partnerShoes}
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
              render: (s) => <span className="font-mono-num font-bold">{formatRupiah(s.posPriceRp)}</span>,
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
