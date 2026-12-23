import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, Info, Package, Plus, RefreshCw } from 'lucide-react';
import {
  EmptyStateCard,
  FilterChipRow,
  KpiMetricCard,
  ModalDialog,
  NumericInput,
  PaginationBar,
  ReShoesCard,
  SectionHeader,
  StatusBadge,
} from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import {
  INVENTORY_MOVEMENT_LABELS,
  InventoryItem,
  InventoryMovementType,
  PAIR_INVENTORY_USAGE_LABELS,
} from '../types/models';
import { formatDateTime, formatRupiah, sanitizeCode } from '../utils/formatters';

export const InventoryScreen: React.FC = () => {
  const { state, isManager, saveInventoryItem, recordInventoryMovement, showToast } = useReShoes();
  const [tab, setTab] = useState<'STOCK' | 'REORDER' | 'PAIR_USAGE' | 'HISTORY'>('STOCK');
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(6);
  const [editingSku, setEditingSku] = useState<InventoryItem | null>(null);
  const [movementModal, setMovementModal] = useState<{ item: InventoryItem; type: InventoryMovementType } | null>(null);
  const [movQty, setMovQty] = useState(1);
  const [movCost, setMovCost] = useState(0);
  const [movNotes, setMovNotes] = useState('');

  const reorderItems = useMemo(
    () => state.inventoryItems.filter((i) => i.active && i.currentStock <= i.reorderLevel),
    [state.inventoryItems]
  );

  const totalInventoryValueRp = state.inventoryItems.reduce(
    (sum, item) => sum + Math.max(0, item.currentStock) * item.unitCostRp,
    0
  );

  const displayedItems = tab === 'REORDER' ? reorderItems : state.inventoryItems;

  const openNewSku = () => {
    setEditingSku({
      id: '',
      skuCode: '',
      name: '',
      category: 'Custom Sole',
      unit: 'pasang',
      currentStock: 0,
      reorderLevel: 2,
      reorderTargetQty: 5,
      unitCostRp: 80_000,
      supplierName: '',
      notes: '',
      active: true,
      updatedAt: Date.now(),
    });
  };

  const activeTotal =
    tab === 'PAIR_USAGE'
      ? state.pairInventoryUsage.length
      : tab === 'HISTORY'
        ? state.inventoryMovements.length
        : displayedItems.length;
  const safeInvPage = Math.min(Math.max(1, invPage), Math.max(1, Math.ceil(activeTotal / invPageSize)));
  const invStart = (safeInvPage - 1) * invPageSize;
  const pagedPairUsage = state.pairInventoryUsage.slice(invStart, invStart + invPageSize);
  const pagedMovements = state.inventoryMovements.slice(invStart, invStart + invPageSize);
  const pagedItems = displayedItems.slice(invStart, invStart + invPageSize);

  return (
    <div className="space-y-3">
      <SectionHeader
        title="Persediaan Bahan & Custom Sole"
        subtitle="Stok otomatis berkurang saat order POS dibuat dengan layanan terkait"
        action={
          isManager ? (
            <button
              type="button"
              onClick={openNewSku}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
            >
              <Plus className="h-4 w-4" />
              Tambah SKU
            </button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <KpiMetricCard
          title="Total SKU Aktif"
          value={String(state.inventoryItems.filter((i) => i.active).length)}
          accent="info"
          icon={<Package className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Perlu Reorder"
          value={String(reorderItems.length)}
          subtitle="Stok di bawah / sama dengan batas aman"
          accent={reorderItems.length > 0 ? 'error' : 'success'}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <KpiMetricCard
          title="Nilai Aset Stok Saat Ini"
          value={formatRupiah(totalInventoryValueRp)}
          subtitle="Aset persediaan (bukan HPP sebelum dipakai)"
          accent="gold"
        />
      </div>

      <ReShoesCard className="flex items-start gap-2.5 border-[var(--info)]/30 bg-[var(--info-bg)]/40 text-xs">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--info)]" />
        <div className="text-[var(--text-secondary)]">
          <span className="font-bold text-[var(--text-primary)]">Aturan Akuntansi Persediaan &amp; HPP:</span> Pembelian atau restock bahan (<span className="font-mono-num font-semibold">STOCK_IN</span>) menambah <span className="font-semibold">Nilai Aset Persediaan</span> dan <span className="font-bold text-[var(--info)]">TIDAK langsung dicatat sebagai HPP</span>. Biaya bahan hanya masuk ke HPP setelah digunakan per pasang sepatu (<span className="font-semibold">Pemakaian per Pasang • CONSUMED</span>).
        </div>
      </ReShoesCard>

      <FilterChipRow
        options={[
          { value: 'STOCK' as const, label: 'Semua Stok Bahan', count: state.inventoryItems.length },
          { value: 'REORDER' as const, label: 'Perlu Reorder', count: reorderItems.length },
          { value: 'PAIR_USAGE' as const, label: 'Pemakaian per Pasang', count: state.pairInventoryUsage.length },
          { value: 'HISTORY' as const, label: 'Riwayat Mutasi', count: state.inventoryMovements.length },
        ]}
        selected={tab}
        onSelect={(val) => {
          setTab(val);
          setInvPage(1);
        }}
      />

      {tab === 'PAIR_USAGE' ? (
        state.pairInventoryUsage.length === 0 ? (
          <EmptyStateCard
            icon={<Package className="h-6 w-6" />}
            title="Belum Ada Pemakaian Bahan per Pasang"
            subtitle="Catat pemakaian bahan dari detail pasang sepatu di POS, Antrean Produksi, atau Tugas Teknisi."
          />
        ) : (
          <div className="space-y-2.5">
            {pagedPairUsage.map((u) => (
              <ReShoesCard key={u.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-extrabold">{u.shoeCode}</span>
                    <span className="font-bold">{u.inventoryItemName}</span>
                    <StatusBadge
                      label={PAIR_INVENTORY_USAGE_LABELS[u.status]}
                      tone={u.status === 'CONSUMED' ? 'success' : u.status === 'RETURNED' || u.status === 'REVERSED' ? 'neutral' : 'info'}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    Order {u.orderNumber} • Qty {u.quantityUsed} {u.unit} × {formatRupiah(u.unitCostRp)} • Oleh {u.actorName}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">
                    Stok: {u.stockBefore} → {u.stockAfter} • {formatDateTime(u.updatedAt)}
                  </div>
                </div>
                <div className="font-mono-num text-sm font-extrabold">{formatRupiah(u.totalCostRp)}</div>
              </ReShoesCard>
            ))}
            <PaginationBar
              currentPage={safeInvPage}
              totalItems={state.pairInventoryUsage.length}
              pageSize={invPageSize}
              onPageChange={setInvPage}
              onPageSizeChange={(s) => {
                setInvPageSize(s);
                setInvPage(1);
              }}
              pageSizeOptions={[6, 10, 20]}
              itemLabel="pemakaian"
            />
          </div>
        )
      ) : tab === 'HISTORY' ? (
        state.inventoryMovements.length === 0 ? (
          <EmptyStateCard
            icon={<RefreshCw className="h-6 w-6" />}
            title="Belum Ada Riwayat Mutasi"
            subtitle="Mutasi masuk, keluar otomatis dari order POS, dan restock akan tercatat di sini."
          />
        ) : (
          <div className="space-y-2.5">
            {pagedMovements.map((m) => (
              <ReShoesCard key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold">{m.itemName}</span>
                    <StatusBadge
                      label={INVENTORY_MOVEMENT_LABELS[m.movementType]}
                      tone={m.quantityDelta >= 0 ? 'success' : 'warning'}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {m.notes || '-'} • Oleh {m.actorName}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)]">{formatDateTime(m.createdAt)}</div>
                </div>
                <div className="text-right">
                  <div
                    className={`font-mono-num text-sm font-extrabold ${
                      m.quantityDelta >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'
                    }`}
                  >
                    {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {m.stockBefore} → {m.stockAfter}
                  </div>
                </div>
              </ReShoesCard>
            ))}
            <PaginationBar
              currentPage={safeInvPage}
              totalItems={state.inventoryMovements.length}
              pageSize={invPageSize}
              onPageChange={setInvPage}
              onPageSizeChange={(s) => {
                setInvPageSize(s);
                setInvPage(1);
              }}
              pageSizeOptions={[6, 10, 20]}
              itemLabel="mutasi"
            />
          </div>
        )
      ) : (
        <div className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
          {pagedItems.map((item) => {
            const isOut = item.currentStock <= 0;
            const low = item.currentStock <= item.reorderLevel;
            return (
              <ReShoesCard key={item.id} className="flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {item.category}
                    </span>
                    <StatusBadge
                      label={isOut ? 'Habis' : low ? 'Perlu Reorder' : 'Aman'}
                      tone={isOut ? 'error' : low ? 'warning' : 'success'}
                    />
                  </div>
                  <h3 className="mt-1 text-sm font-bold">{item.name}</h3>
                  <div className="mt-2 flex items-baseline justify-between">
                    <div>
                      <span className="font-mono-num text-2xl font-extrabold">{item.currentStock}</span>
                      <span className="ml-1 text-xs text-[var(--text-muted)]">{item.unit}</span>
                    </div>
                    <div className="text-right text-[11px] text-[var(--text-secondary)]">
                      <div>Min: {item.reorderLevel} • Target: {item.reorderTargetQty}</div>
                      <div className="font-mono-num font-semibold">HPP: {formatRupiah(item.unitCostRp)}</div>
                    </div>
                  </div>
                </div>

                {isManager && (
                  <div className="flex flex-wrap gap-2 border-t border-[var(--divider-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMovementModal({ item, type: 'STOCK_IN' });
                        setMovQty(Math.max(1, item.reorderTargetQty - item.currentStock));
                        setMovCost(item.unitCostRp);
                        setMovNotes('');
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#167942] px-2.5 py-1.5 text-xs font-bold text-white"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      Stok Masuk
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovementModal({ item, type: 'STOCK_OUT_MANUAL' });
                        setMovQty(1);
                        setMovCost(item.unitCostRp);
                        setMovNotes('');
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5" />
                      Keluar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSku({ ...item })}
                      className="rounded-xl border border-[var(--border-default)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
                    >
                      Edit
                    </button>
                  </div>
                )}
              </ReShoesCard>
            );
          })}
        </div>
        <PaginationBar
          currentPage={safeInvPage}
          totalItems={displayedItems.length}
          pageSize={invPageSize}
          onPageChange={setInvPage}
          onPageSizeChange={(s) => {
            setInvPageSize(s);
            setInvPage(1);
          }}
          pageSizeOptions={[6, 9, 15]}
          itemLabel="SKU bahan"
        />
        </div>
      )}

      {/* Stock Movement Modal */}
      <ModalDialog
        open={Boolean(movementModal)}
        onClose={() => setMovementModal(null)}
        title={
          movementModal
            ? `${INVENTORY_MOVEMENT_LABELS[movementModal.type]} • ${movementModal.item.name}`
            : ''
        }
        maxWidthClass="max-w-sm"
      >
        {movementModal && (
          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-bold">Jumlah ({movementModal.item.unit})</label>
              <NumericInput
                min={0.1}
                allowDecimal
                emptyFallback={1}
                value={movQty}
                onChange={setMovQty}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">HPP Satuan (Rp)</label>
              <NumericInput
                min={0}
                emptyFallback={0}
                value={movCost}
                onChange={setMovCost}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">Catatan</label>
              <input
                type="text"
                value={movNotes}
                onChange={(e) => setMovNotes(e.target.value)}
                placeholder="Supplier / alasan mutasi..."
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const qty = movQty || 0;
                if (qty <= 0) {
                  showToast('Jumlah mutasi harus lebih dari 0.', 'warning');
                  return;
                }
                recordInventoryMovement({
                  itemId: movementModal.item.id,
                  movementType: movementModal.type,
                  quantity: qty,
                  unitCostRp: movCost > 0 ? movCost : movementModal.item.unitCostRp,
                  notes: movNotes,
                });
                setMovementModal(null);
              }}
              className="w-full rounded-xl bg-[var(--primary)] py-2.5 font-bold text-[var(--text-inverted)]"
            >
              Simpan Mutasi Stok
            </button>
          </div>
        )}
      </ModalDialog>

      {/* Edit/Create SKU Modal */}
      <ModalDialog
        open={Boolean(editingSku)}
        onClose={() => setEditingSku(null)}
        title={editingSku?.id ? `Edit SKU • ${editingSku.name}` : 'Tambah SKU Persediaan'}
        maxWidthClass="max-w-md"
      >
        {editingSku && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingSku.name.trim()) {
                showToast('Nama bahan wajib diisi.', 'warning');
                return;
              }
              const id = editingSku.id || sanitizeCode(editingSku.name, 'INV');
              saveInventoryItem({ ...editingSku, id, skuCode: editingSku.skuCode || id });
              setEditingSku(null);
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label className="mb-1 block font-bold">Nama Bahan *</label>
              <input
                type="text"
                required
                value={editingSku.name}
                onChange={(e) => setEditingSku({ ...editingSku, name: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-bold">Kategori</label>
                <input
                  type="text"
                  value={editingSku.category}
                  onChange={(e) => setEditingSku({ ...editingSku, category: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Satuan</label>
                <input
                  type="text"
                  value={editingSku.unit}
                  onChange={(e) => setEditingSku({ ...editingSku, unit: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Stok Awal</label>
                <NumericInput
                  min={0}
                  allowDecimal
                  emptyFallback={0}
                  value={editingSku.currentStock}
                  onChange={(val) => setEditingSku({ ...editingSku, currentStock: val })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">HPP Satuan (Rp)</label>
                <NumericInput
                  min={0}
                  emptyFallback={0}
                  value={editingSku.unitCostRp}
                  onChange={(val) => setEditingSku({ ...editingSku, unitCostRp: val })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Batas Reorder</label>
                <NumericInput
                  min={0}
                  allowDecimal
                  emptyFallback={0}
                  value={editingSku.reorderLevel}
                  onChange={(val) => setEditingSku({ ...editingSku, reorderLevel: val })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">Target Stok</label>
                <NumericInput
                  min={0}
                  allowDecimal
                  emptyFallback={0}
                  value={editingSku.reorderTargetQty}
                  onChange={(val) => setEditingSku({ ...editingSku, reorderTargetQty: val })}
                  className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSku(null)}
                className="rounded-xl border border-[var(--border-default)] px-4 py-2 font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[var(--primary)] px-4 py-2 font-bold text-[var(--text-inverted)]"
              >
                Simpan SKU
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
};
