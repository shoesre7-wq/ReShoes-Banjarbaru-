import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Link2,
  LogOut,
  MessageCircle,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  CompactTabBar,
  EmptyStateCard,
  FilterChipRow,
  GoogleWriteConfirmModal,
  KpiMetricCard,
  ModalDialog,
  ReShoesCard,
  ResponsiveDataView,
  SectionHeader,
  StatusBadge,
} from '../components/SharedComponents';
import {
  exportCustomerProfileToGoogleDocs,
  getGoogleWorkspaceSession,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  syncCustomersToGoogleSheets,
} from '../services/googleWorkspace';
import { useReShoes } from '../store/ReShoesContext';
import {
  Customer,
  CUSTOMER_SEGMENT_LABELS,
  CustomerSegment,
  Order,
  ORDER_PAYMENT_STATUS_LABELS,
} from '../types/models';
import {
  buildOrderTrackingUrl,
  buildPickupReadyWhatsAppMessage,
  buildWaMeUrl,
  formatDateTime,
  formatRupiah,
  normalizePhoneNumber,
} from '../utils/formatters';

type CustomerListFilter = 'ALL' | 'UNPAID' | 'READY_PICKUP' | CustomerSegment;

export const CustomersScreen: React.FC = () => {
  const {
    state,
    upsertCustomer,
    deleteCustomer,
    updateSystemSettings,
    addGoogleSyncLog,
    recordWhatsAppLog,
    showToast,
  } = useReShoes();

  const [custTab, setCustTab] = useState<'LIST' | 'GOOGLE'>('LIST');
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<CustomerListFilter>('ALL');
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [sheetIdInput, setSheetIdInput] = useState(state.settings.googleSheetId || '');
  const [googleSession, setGoogleSession] = useState(() => getGoogleWorkspaceSession());
  const [googleBusy, setGoogleBusy] = useState(false);

  const [pendingGoogleWrite, setPendingGoogleWrite] = useState<
    | { kind: 'DOCS'; customer: Customer }
    | { kind: 'SHEETS' }
    | null
  >(null);

  const customerOpsStats = useMemo(() => {
    const byCustomerId = new Map<
      string,
      {
        unpaidRp: number;
        unpaidOrdersCount: number;
        readyPickupCount: number;
        priorityOrder: Order | null;
      }
    >();

    for (const o of state.orders) {
      if (o.archived || !o.customerId) continue;
      const existing = byCustomerId.get(o.customerId) ?? {
        unpaidRp: 0,
        unpaidOrdersCount: 0,
        readyPickupCount: 0,
        priorityOrder: null,
      };
      const rem = Math.max(0, o.totalBillRp - o.amountPaidRp);
      if (rem > 0) {
        existing.unpaidRp += rem;
        existing.unpaidOrdersCount += 1;
      }
      if (o.status === 'COMPLETED') {
        existing.readyPickupCount += 1;
      }
      if (!existing.priorityOrder) {
        if (o.status === 'COMPLETED' || rem > 0) existing.priorityOrder = o;
      } else if (o.status === 'COMPLETED' && existing.priorityOrder.status !== 'COMPLETED') {
        existing.priorityOrder = o;
      }
      byCustomerId.set(o.customerId, existing);
    }

    let totalReceivablesRp = 0;
    let unpaidCustomersCount = 0;
    let readyCustomersCount = 0;
    byCustomerId.forEach((stat) => {
      if (stat.unpaidRp > 0) {
        totalReceivablesRp += stat.unpaidRp;
        unpaidCustomersCount += 1;
      }
      if (stat.readyPickupCount > 0) readyCustomersCount += 1;
    });

    return {
      byCustomerId,
      totalReceivablesRp,
      unpaidCustomersCount,
      readyCustomersCount,
    };
  }, [state.orders]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.customers.filter((c) => {
      const stats = customerOpsStats.byCustomerId.get(c.id);
      if (segmentFilter === 'UNPAID' && !(stats && stats.unpaidRp > 0)) return false;
      if (segmentFilter === 'READY_PICKUP' && !(stats && stats.readyPickupCount > 0)) return false;
      if (
        (segmentFilter === 'NEW' || segmentFilter === 'REPEAT' || segmentFilter === 'VIP') &&
        c.segment !== segmentFilter
      ) {
        return false;
      }
      if (!q) return true;
      return `${c.customerCode} ${c.name} ${c.phone} ${c.address || ''}`.toLowerCase().includes(q);
    });
  }, [state.customers, customerOpsStats, search, segmentFilter]);

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing?.name?.trim()) return;
    const res = await upsertCustomer({
      id: editing.id,
      customerCode: editing.customerCode,
      name: editing.name.trim(),
      phone: editing.phone?.trim() || '',
      address: editing.address?.trim() || null,
      segment: editing.segment ?? 'NEW',
      notes: editing.notes?.trim() || null,
    });
    if (res.ok) setEditing(null);
  };

  const handleConnectGoogle = async () => {
    setGoogleBusy(true);
    try {
      const info = await signInWithGoogleWorkspace();
      setGoogleSession(info);
      showToast(`Terhubung ke Google Workspace: ${info.email || 'Akun Google'}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal login Google Workspace.', 'error');
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    await signOutGoogleWorkspace();
    setGoogleSession(getGoogleWorkspaceSession());
    showToast('Sesi Google Workspace diputus.', 'info');
  };

  const handleConfirmGoogleWrite = async () => {
    if (!pendingGoogleWrite) return;
    setGoogleBusy(true);
    try {
      if (pendingGoogleWrite.kind === 'DOCS') {
        const cust = pendingGoogleWrite.customer;
        const result = await exportCustomerProfileToGoogleDocs({
          customer: cust,
          orders: state.orders,
          shoes: state.shoes,
          payments: state.paymentTransactions,
        });
        await addGoogleSyncLog({
          syncType: 'DOCS_CUSTOMER',
          targetLabel: `${cust.customerCode} • ${cust.name}`,
          resourceUrl: result.documentUrl,
          status: 'SUCCESS',
          rowsSynced: 1,
          message: `Profil pelanggan diekspor ke Google Docs (${result.documentId})`,
        });
        showToast('Profil pelanggan berhasil diekspor ke Google Docs.', 'success');
      } else {
        const targetId = sheetIdInput.trim() || state.settings.googleSheetId || '';
        if (targetId && targetId !== state.settings.googleSheetId) {
          updateSystemSettings({ googleSheetId: targetId });
        }
        const result = await syncCustomersToGoogleSheets(targetId, state.customers);
        await addGoogleSyncLog({
          syncType: 'SHEETS_CUSTOMERS',
          targetLabel: `Sheet ${targetId.slice(0, 12)}...`,
          resourceUrl: result.sheetUrl,
          status: 'SUCCESS',
          rowsSynced: result.updatedCount + result.appendedCount,
          message: `Sync selesai: ${result.updatedCount} diperbarui, ${result.appendedCount} ditambahkan (unik by customer_id).`,
        });
        showToast(
          `Sinkronisasi Google Sheets selesai (${result.updatedCount} update, ${result.appendedCount} baru).`,
          'success'
        );
      }
      setGoogleSession(getGoogleWorkspaceSession());
      setPendingGoogleWrite(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi ke Google Workspace.';
      await addGoogleSyncLog({
        syncType: pendingGoogleWrite.kind === 'DOCS' ? 'DOCS_CUSTOMER' : 'SHEETS_CUSTOMERS',
        targetLabel:
          pendingGoogleWrite.kind === 'DOCS'
            ? pendingGoogleWrite.customer.name
            : sheetIdInput.trim() || 'Google Sheets',
        status: 'ERROR',
        message: msg,
      });
      showToast(msg, 'error');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Database Customer Retail"
        subtitle="Entitas pelanggan terpisah (unik by ID, nomor HP boleh berubah/kosong) + sinkronisasi Google Docs & Sheets."
        action={
          <button
            type="button"
            onClick={() => setEditing({ name: '', phone: '', address: '', segment: 'NEW', notes: '' })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
          >
            <Plus className="h-4 w-4" />
            Tambah Customer
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiMetricCard
          title="Total Customer"
          value={String(state.customers.length)}
          subtitle={`${state.customers.filter((c) => c.segment === 'REPEAT' || c.segment === 'VIP').length} Repeat & VIP`}
          icon={<Users className="h-4 w-4" />}
          accent="info"
        />
        <KpiMetricCard
          title="Piutang Pelanggan"
          value={formatRupiah(customerOpsStats.totalReceivablesRp)}
          subtitle={`${customerOpsStats.unpaidCustomersCount} pelanggan belum lunas`}
          icon={<AlertTriangle className="h-4 w-4" />}
          accent={customerOpsStats.totalReceivablesRp > 0 ? 'error' : 'success'}
          onClick={() => {
            setCustTab('LIST');
            setSegmentFilter('UNPAID');
          }}
        />
        <KpiMetricCard
          title="Siap Diambil"
          value={`${customerOpsStats.readyCustomersCount} Orang`}
          subtitle="Ketuk untuk filter & kirim WA"
          icon={<PackageCheck className="h-4 w-4" />}
          accent="success"
          onClick={() => {
            setCustTab('LIST');
            setSegmentFilter('READY_PICKUP');
          }}
        />
        <KpiMetricCard
          title="Akumulasi Belanja"
          value={formatRupiah(state.customers.reduce((a, c) => a + c.totalSpentRp, 0))}
          subtitle={`${state.customers.reduce((a, c) => a + c.totalPairs, 0)} pasang retail`}
          icon={<UserCheck className="h-4 w-4" />}
          accent="purple"
        />
      </div>

      <CompactTabBar
        ariaLabel="Tab database customer"
        activeTab={custTab}
        onChange={setCustTab}
        tabs={[
          { id: 'LIST', label: 'Daftar Customer', icon: <Users className="h-3.5 w-3.5" />, count: filteredCustomers.length },
          { id: 'GOOGLE', label: 'Sync Google Docs & Sheets', icon: <FileSpreadsheet className="h-3.5 w-3.5" />, count: state.googleSyncLogs.length },
        ]}
      />

      {/* Google Workspace OAuth & Sync Panel */}
      {custTab === 'GOOGLE' && (
      <ReShoesCard className="bento-hero-glow space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">Integrasi Google Workspace (Docs & Sheets)</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              {googleSession.signedIn && googleSession.hasToken
                ? `Terhubung sebagai ${googleSession.email || googleSession.displayName}. Token disimpan aman di memori sesi.`
                : 'Hubungkan akun Google Anda via OAuth untuk mengekspor profil ke Google Docs atau sinkronisasi tabel pelanggan ke Google Sheets.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {googleSession.signedIn && googleSession.hasToken ? (
              <button
                type="button"
                onClick={() => void handleDisconnectGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Putuskan Google
              </button>
            ) : (
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => void handleConnectGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brand-gold)] px-3.5 py-2 text-xs font-bold text-[#070D17]"
              >
                {googleBusy ? 'Menghubungkan...' : 'Hubungkan Google Workspace'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-[var(--divider-subtle)] pt-3 md:grid-cols-3">
          <div className="md:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
              Google Spreadsheet ID (untuk Sync Customer by customer_id tanpa duplikasi)
            </label>
            <input
              type="text"
              value={sheetIdInput}
              onChange={(e) => setSheetIdInput(e.target.value)}
              placeholder="Tempel Spreadsheet ID dari URL Google Sheets..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => updateSystemSettings({ googleSheetId: sheetIdInput.trim() || null })}
              className="rounded-xl border border-[var(--border-default)] px-3 py-2 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
            >
              Simpan ID
            </button>
            <button
              type="button"
              disabled={!sheetIdInput.trim() || state.customers.length === 0 || googleBusy}
              onClick={() => setPendingGoogleWrite({ kind: 'SHEETS' })}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--success)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-45"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Sync Sheets ({state.customers.length})
            </button>
          </div>
        </div>

        {state.googleSyncLogs.length > 0 && (
          <div className="border-t border-[var(--divider-subtle)] pt-2.5">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Riwayat Sinkronisasi Terakhir
            </div>
            <div className="space-y-1 text-xs">
              {state.googleSyncLogs.slice(0, 4).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-secondary)]/60 px-3 py-1.5"
                >
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={log.status}
                      tone={log.status === 'SUCCESS' ? 'success' : 'error'}
                    />
                    <span className="font-semibold">{log.targetLabel}</span>
                    <span className="text-[var(--text-secondary)]">{log.message}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>{formatDateTime(log.createdAt)}</span>
                    {log.resourceUrl && (
                      <a
                        href={log.resourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-[var(--info)] hover:underline"
                      >
                        Buka <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </ReShoesCard>
      )}

      {custTab === 'LIST' && (
        <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama, telepon, alamat..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] py-2 pl-9 pr-3 text-xs"
          />
        </div>
        <FilterChipRow
          selected={segmentFilter}
          onSelect={setSegmentFilter}
          options={[
            { value: 'ALL', label: 'Semua', count: state.customers.length },
            { value: 'UNPAID', label: 'Belum Lunas', count: customerOpsStats.unpaidCustomersCount },
            { value: 'READY_PICKUP', label: 'Siap Diambil', count: customerOpsStats.readyCustomersCount },
            { value: 'NEW', label: 'Baru', count: state.customers.filter((c) => c.segment === 'NEW').length },
            { value: 'REPEAT', label: 'Repeat', count: state.customers.filter((c) => c.segment === 'REPEAT').length },
            { value: 'VIP', label: 'VIP', count: state.customers.filter((c) => c.segment === 'VIP').length },
          ]}
        />
      </div>

      <ResponsiveDataView
        data={filteredCustomers}
        defaultPageSize={8}
        itemLabel="customer"
        emptyState={
          <EmptyStateCard
            icon={<Users className="h-6 w-6" />}
            title="Belum Ada Customer Retail"
            subtitle="Tambahkan pelanggan baru atau buat order Retail di halaman POS — data pelanggan akan tercatat otomatis."
          />
        }
        columns={[
          {
            key: 'code',
            header: 'Kode & Nama',
            render: (c) => (
              <button
                type="button"
                onClick={() => setDetailCustomer(c)}
                className="text-left hover:underline"
              >
                <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">{c.customerCode}</div>
                <div className="font-bold text-[var(--text-primary)]">{c.name}</div>
              </button>
            ),
          },
          {
            key: 'phone',
            header: 'Telepon / Alamat',
            render: (c) => (
              <div>
                <div className="font-mono-num">{c.phone || '-'}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{c.address || '-'}</div>
              </div>
            ),
          },
          {
            key: 'segment',
            header: 'Segmen',
            render: (c) => (
              <StatusBadge
                label={CUSTOMER_SEGMENT_LABELS[c.segment]}
                tone={c.segment === 'VIP' ? 'gold' : c.segment === 'REPEAT' ? 'success' : 'info'}
              />
            ),
          },
          {
            key: 'stats',
            header: 'Order / Pasang',
            align: 'right',
            render: (c) => (
              <div className="font-mono-num">
                <div className="font-bold">{c.totalOrders} order</div>
                <div className="text-[11px] text-[var(--text-muted)]">{c.totalPairs} pasang</div>
              </div>
            ),
          },
          {
            key: 'spent',
            header: 'Belanja & Piutang',
            align: 'right',
            render: (c) => {
              const stats = customerOpsStats.byCustomerId.get(c.id);
              return (
                <div className="space-y-0.5 text-right">
                  <div className="font-mono-num font-bold">{formatRupiah(c.totalSpentRp)}</div>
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
            key: 'actions',
            header: 'Aksi',
            align: 'right',
            render: (c) => {
              const stats = customerOpsStats.byCustomerId.get(c.id);
              const priorityOrder = stats?.priorityOrder;
              const normPhone = normalizePhoneNumber(c.phone || priorityOrder?.customerPhone);
              const waBody = priorityOrder
                ? buildPickupReadyWhatsAppMessage(
                    priorityOrder,
                    state.shoes.filter((s) => s.orderId === priorityOrder.id && !s.archived),
                    state.settings.shopName || 'ReShoes Banjarbaru'
                  )
                : '';
              return (
                <div className="flex justify-end gap-1.5">
                  {normPhone && priorityOrder && (
                    <a
                      href={buildWaMeUrl(normPhone, waBody)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        e.stopPropagation();
                        void recordWhatsAppLog({
                          eventKey: `${priorityOrder.id}_CUSTOMER_REMINDER_${Date.now()}`,
                          orderId: priorityOrder.id,
                          orderNumber: priorityOrder.orderNumber,
                          templateKey: 'RECEIPT_POS',
                          recipientPhone: normPhone,
                          messageBody: waBody,
                          status: 'OPENED_IN_WHATSAPP',
                          isResend: true,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#126235]"
                      title="Kirim pengingat ambil / tagihan WA"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WA
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingGoogleWrite({ kind: 'DOCS', customer: c })}
                    className="rounded-lg border border-[var(--border-default)] p-1.5 text-[var(--info)] hover:bg-[var(--surface-secondary)]"
                    title="Ekspor profil & riwayat ke Google Docs"
                  >
                    <FileText className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(c)}
                    className="rounded-lg border border-[var(--border-default)] p-1.5 hover:bg-[var(--surface-secondary)]"
                    title="Edit"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteCustomer(c.id)}
                    className="rounded-lg border border-[var(--error)]/30 p-1.5 text-[var(--error)] hover:bg-[var(--error-bg)]"
                    title="Hapus"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            },
          },
        ]}
        renderMobileCard={(c) => {
          const stats = customerOpsStats.byCustomerId.get(c.id);
          const priorityOrder = stats?.priorityOrder;
          const normPhone = normalizePhoneNumber(c.phone || priorityOrder?.customerPhone);
          const waBody = priorityOrder
            ? buildPickupReadyWhatsAppMessage(
                priorityOrder,
                state.shoes.filter((s) => s.orderId === priorityOrder.id && !s.archived),
                state.settings.shopName || 'ReShoes Banjarbaru'
              )
            : '';
          return (
            <ReShoesCard onClick={() => setDetailCustomer(c)} className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[11px] font-bold text-[var(--brand-gold)]">{c.customerCode}</div>
                  <div className="text-sm font-bold">{c.name}</div>
                  <div className="text-xs text-[var(--text-muted)]">{c.phone || '-'}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <StatusBadge
                    label={CUSTOMER_SEGMENT_LABELS[c.segment]}
                    tone={c.segment === 'VIP' ? 'gold' : c.segment === 'REPEAT' ? 'success' : 'info'}
                  />
                  {stats && stats.readyPickupCount > 0 && (
                    <StatusBadge label={`${stats.readyPickupCount} Siap Ambil`} tone="success" />
                  )}
                  {stats && stats.unpaidRp > 0 && (
                    <StatusBadge label={`Piutang ${formatRupiah(stats.unpaidRp)}`} tone="error" />
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--divider-subtle)] pt-2 text-xs">
                <span>
                  {c.totalOrders} order • {c.totalPairs} pasang •{' '}
                  <strong className="font-mono-num">{formatRupiah(c.totalSpentRp)}</strong>
                </span>
                {normPhone && priorityOrder && (
                  <a
                    href={buildWaMeUrl(normPhone, waBody)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.stopPropagation();
                      void recordWhatsAppLog({
                        eventKey: `${priorityOrder.id}_CUSTOMER_REMINDER_${Date.now()}`,
                        orderId: priorityOrder.id,
                        orderNumber: priorityOrder.orderNumber,
                        templateKey: 'RECEIPT_POS',
                        recipientPhone: normPhone,
                        messageBody: waBody,
                        status: 'OPENED_IN_WHATSAPP',
                        isResend: true,
                      });
                    }}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[#167942] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WA Pengingat
                  </a>
                )}
              </div>
            </ReShoesCard>
          );
        }}
      />
        </div>
      )}

      {/* Add/Edit Customer Modal */}
      <ModalDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Pelanggan' : 'Tambah Pelanggan Baru'}
      >
        {editing && (
          <form onSubmit={handleSaveCustomer} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Nama Pelanggan *</label>
              <input
                type="text"
                required
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">Nomor Telepon (opsional)</label>
                <input
                  type="text"
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Segmen</label>
                <select
                  value={editing.segment ?? 'NEW'}
                  onChange={(e) => setEditing({ ...editing, segment: e.target.value as CustomerSegment })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                >
                  <option value="NEW">Pelanggan Baru</option>
                  <option value="REPEAT">Repeat Customer</option>
                  <option value="VIP">Pelanggan VIP</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Alamat</label>
              <input
                type="text"
                value={editing.address || ''}
                onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Catatan</label>
              <textarea
                rows={2}
                value={editing.notes || ''}
                onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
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
                Simpan Pelanggan
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Customer Detail History Modal */}
      <ModalDialog
        open={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer ? `${detailCustomer.customerCode} • ${detailCustomer.name}` : ''}
        subtitle={detailCustomer ? `Telepon: ${detailCustomer.phone || '-'} | Total: ${formatRupiah(detailCustomer.totalSpentRp)}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {detailCustomer && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] p-3">
              <div>
                <div>Alamat: {detailCustomer.address || '-'}</div>
                <div className="text-[var(--text-muted)]">Catatan: {detailCustomer.notes || '-'}</div>
              </div>
              <button
                type="button"
                onClick={() => setPendingGoogleWrite({ kind: 'DOCS', customer: detailCustomer })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--info)] px-3 py-1.5 font-bold text-white"
              >
                <FileText className="h-3.5 w-3.5" />
                Export ke Google Docs
              </button>
            </div>

            <div className="space-y-2">
              <div className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Riwayat Order & Pembayaran
              </div>
              {state.orders
                .filter((o) => !o.archived && o.customerId === detailCustomer.id)
                .map((order) => {
                  const orderShoes = state.shoes.filter((s) => s.orderId === order.id && !s.archived);
                  const rem = Math.max(0, order.totalBillRp - order.amountPaidRp);
                  const normPhone = normalizePhoneNumber(detailCustomer.phone || order.customerPhone);
                  const waBody = buildPickupReadyWhatsAppMessage(
                    order,
                    orderShoes,
                    state.settings.shopName || 'ReShoes Banjarbaru'
                  );
                  return (
                    <div key={order.id} className="rounded-xl border border-[var(--border-default)] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num font-bold">{order.orderNumber}</span>
                          {order.status === 'COMPLETED' && <StatusBadge label="Siap Diambil" tone="success" />}
                        </div>
                        <StatusBadge
                          label={rem > 0 ? `Sisa ${formatRupiah(rem)}` : ORDER_PAYMENT_STATUS_LABELS[order.paymentStatus]}
                          tone={rem > 0 ? 'warning' : 'success'}
                        />
                      </div>
                      <div className="mt-1 flex justify-between text-[11px] text-[var(--text-secondary)]">
                        <span>{formatDateTime(order.createdAt)}</span>
                        <span className="font-mono-num font-bold">
                          Dibayar {formatRupiah(order.amountPaidRp)} / {formatRupiah(order.totalBillRp)}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1">
                        {orderShoes.map((s) => (
                          <div key={s.id} className="flex justify-between rounded-lg bg-[var(--surface-secondary)]/60 px-2.5 py-1">
                            <span>
                              [{s.queueCode || s.shoeCode}] {s.brand} — {s.serviceName}
                            </span>
                            <span className="font-mono-num font-semibold">{formatRupiah(s.posPriceRp)}</span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--divider-subtle)] pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(buildOrderTrackingUrl(order.orderNumber));
                            showToast(`Link lacak ${order.orderNumber} disalin.`, 'success');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--surface-secondary)]"
                        >
                          <Link2 className="h-3 w-3" />
                          Salin Link Lacak
                        </button>
                        {normPhone && (
                          <a
                            href={buildWaMeUrl(normPhone, waBody)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              void recordWhatsAppLog({
                                eventKey: `${order.id}_CUSTOMER_DETAIL_WA_${Date.now()}`,
                                orderId: order.id,
                                orderNumber: order.orderNumber,
                                templateKey: 'RECEIPT_POS',
                                recipientPhone: normPhone,
                                messageBody: waBody,
                                status: 'OPENED_IN_WHATSAPP',
                                isResend: true,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#167942] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            <MessageCircle className="h-3 w-3" />
                            {order.status === 'COMPLETED' ? 'WA Siap Diambil' : 'WA Update / Tagihan'}
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </ModalDialog>

      <GoogleWriteConfirmModal
        open={Boolean(pendingGoogleWrite)}
        title={
          pendingGoogleWrite?.kind === 'DOCS'
            ? 'Ekspor Profil Customer ke Google Docs'
            : 'Sinkronisasi Customer ke Google Sheets'
        }
        description={
          pendingGoogleWrite?.kind === 'DOCS'
            ? 'Sistem akan membuat dokumen Google Docs baru berisi profil pelanggan beserta riwayat order, layanan sepatu, dan pembayaran.'
            : 'Sistem akan memperbarui baris customer berdasarkan customer_id unik dan menambahkan customer baru tanpa duplikasi.'
        }
        targetName={
          pendingGoogleWrite?.kind === 'DOCS'
            ? `Google Docs • ReShoes Customer - ${pendingGoogleWrite.customer.name}`
            : `Google Spreadsheet ID: ${sheetIdInput.trim() || state.settings.googleSheetId || '-'}`
        }
        busy={googleBusy}
        onCancel={() => setPendingGoogleWrite(null)}
        onConfirm={() => void handleConfirmGoogleWrite()}
      />
    </div>
  );
};
