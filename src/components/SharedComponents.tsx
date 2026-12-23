import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Printer,
  X,
  LayoutGrid,
  Table as TableIcon,
  Clock,
  AlertTriangle,
  PauseCircle,
  CheckCircle2,
  Bluetooth,
  Loader2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Columns2,
} from 'lucide-react';
import {
  ARCHIVE_STATUS_LABELS,
  ASSIGNMENT_STATUS_LABELS,
  OPEX_STATUS_LABELS,
  ORDER_PAYMENT_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  PAYROLL_STATUS_LABELS,
  PrinterReceiptSettings,
  WA_DELIVERY_STATUS_LABELS,
  Shoe,
  ShoeQueueStatus,
} from '../types/models';
import { DeadlineUrgency, formatCompactRupiah, formatDate, formatLiveCountdown, formatRupiah } from '../utils/formatters';
import { printDirectToThermal, useThermalPrinterStatus } from '../services/thermalPrinter';
import { SmartMediaImage } from './SmartMediaImage';
import { registerNativeBackHandler } from '../utils/nativeMotion';

export const ReShoesCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}> = ({ children, className = '', onClick }) => {
  const base =
    'bento-glass rounded-xl p-3 sm:rounded-2xl sm:p-4 transition-colors shadow-[0_2px_10px_rgba(3,24,39,0.06)] dark:shadow-[0_4px_16px_rgba(0,0,0,0.22)]';
  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        className={`${base} rn-pressable cursor-pointer hover:border-[var(--border-strong)] ${className}`}
      >
        {children}
      </div>
    );
  }
  return <div className={`${base} ${className}`}>{children}</div>;
};

export type BadgeTone = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'purple' | 'gold';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]',
  success: 'bg-[var(--success-bg)] text-[var(--success)] border-transparent',
  warning: 'bg-[var(--warning-bg)] text-[var(--warning)] border-transparent',
  error: 'bg-[var(--error-bg)] text-[var(--error)] border-transparent',
  info: 'bg-[var(--info-bg)] text-[var(--info)] border-transparent',
  purple: 'bg-[var(--accent-purple-bg)] text-[var(--accent-purple)] border-transparent',
  gold: 'bg-[var(--primary-tint)] text-[var(--warning)] border-transparent',
};

export const StatusBadge: React.FC<{ label: string; tone?: BadgeTone; className?: string }> = React.memo(
  ({ label, tone = 'neutral', className = '' }) => (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-tight ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  )
);

export function getStatusToneAndLabel(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'APPROVED':
    case 'COMPLETED':
    case 'PAID':
    case 'RESET_EXECUTED':
    case 'OPENED_IN_WHATSAPP':
    case 'SENT_AUTO':
    case 'DELIVERED':
    case 'READ':
      return {
        label:
          ASSIGNMENT_STATUS_LABELS[status as keyof typeof ASSIGNMENT_STATUS_LABELS] ??
          ORDER_PAYMENT_STATUS_LABELS[status as keyof typeof ORDER_PAYMENT_STATUS_LABELS] ??
          ARCHIVE_STATUS_LABELS[status as keyof typeof ARCHIVE_STATUS_LABELS] ??
          WA_DELIVERY_STATUS_LABELS[status as keyof typeof WA_DELIVERY_STATUS_LABELS] ??
          status,
        tone: 'success',
      };
    case 'PENDING_QC':
    case 'DP':
    case 'PARTIALLY_PAID':
    case 'PENDING_APPROVAL':
    case 'QUEUED_AGENT':
    case 'SKIPPED_UNCONFIGURED':
    case 'REVIEWED':
    case 'VERIFIED':
      return {
        label:
          ASSIGNMENT_STATUS_LABELS[status as keyof typeof ASSIGNMENT_STATUS_LABELS] ??
          ORDER_PAYMENT_STATUS_LABELS[status as keyof typeof ORDER_PAYMENT_STATUS_LABELS] ??
          PAYROLL_STATUS_LABELS[status as keyof typeof PAYROLL_STATUS_LABELS] ??
          ARCHIVE_STATUS_LABELS[status as keyof typeof ARCHIVE_STATUS_LABELS] ??
          WA_DELIVERY_STATUS_LABELS[status as keyof typeof WA_DELIVERY_STATUS_LABELS] ??
          status,
        tone: 'warning',
      };
    case 'REWORK':
    case 'REJECTED':
    case 'UNPAID':
    case 'FAILED':
    case 'FAILED_AUTO':
    case 'HOLD':
    case 'BLOCKED':
      return {
        label:
          ASSIGNMENT_STATUS_LABELS[status as keyof typeof ASSIGNMENT_STATUS_LABELS] ??
          OPEX_STATUS_LABELS[status as keyof typeof OPEX_STATUS_LABELS] ??
          ORDER_PAYMENT_STATUS_LABELS[status as keyof typeof ORDER_PAYMENT_STATUS_LABELS] ??
          WA_DELIVERY_STATUS_LABELS[status as keyof typeof WA_DELIVERY_STATUS_LABELS] ??
          status,
        tone: 'error',
      };
    case 'IN_PROGRESS':
    case 'CLAIMED':
    case 'OPEN':
    case 'READY':
      return {
        label:
          ASSIGNMENT_STATUS_LABELS[status as keyof typeof ASSIGNMENT_STATUS_LABELS] ??
          ORDER_STATUS_LABELS[status as keyof typeof ORDER_STATUS_LABELS] ??
          status,
        tone: 'info',
      };
    case 'WAITING':
      return { label: ASSIGNMENT_STATUS_LABELS.WAITING, tone: 'purple' };
    case 'LOCKED':
      return { label: ASSIGNMENT_STATUS_LABELS.LOCKED, tone: 'neutral' };
    default:
      return {
        label:
          ASSIGNMENT_STATUS_LABELS[status as keyof typeof ASSIGNMENT_STATUS_LABELS] ??
          ORDER_STATUS_LABELS[status as keyof typeof ORDER_STATUS_LABELS] ??
          PAYROLL_STATUS_LABELS[status as keyof typeof PAYROLL_STATUS_LABELS] ??
          status,
        tone: 'neutral',
      };
  }
}

export const KpiMetricCard: React.FC<{
  title: string;
  value: string;
  subtitle?: string;
  accent?: BadgeTone;
  icon?: React.ReactNode;
  onClick?: () => void;
}> = React.memo(({ title, value, subtitle, accent = 'neutral', icon, onClick }) => (
  <ReShoesCard onClick={onClick} className="flex min-w-0 flex-col justify-between gap-1.5">
    <div className="flex items-start justify-between gap-1.5">
      <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] sm:text-[11px]">
        {title}
      </span>
      {icon && (
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 sm:rounded-xl ${TONE_CLASSES[accent]}`}>
          {icon}
        </span>
      )}
    </div>
    <div className="font-mono-num truncate text-base font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
      {value}
    </div>
    {subtitle && <p className="truncate text-[11px] text-[var(--text-secondary)] sm:text-xs">{subtitle}</p>}
  </ReShoesCard>
));

export const EmptyStateCard: React.FC<{
  icon?: React.ReactNode;
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}> = ({ icon, title, subtitle, action }) => (
  <ReShoesCard className="flex flex-col items-center justify-center py-7 text-center sm:py-10">
    {icon && (
      <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-secondary)] text-[var(--text-muted)] sm:mb-3 sm:h-12 sm:w-12 sm:rounded-2xl">
        {icon}
      </div>
    )}
    <h3 className="text-sm font-bold text-[var(--text-primary)]">{title}</h3>
    <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">{subtitle}</p>
    {action && <div className="mt-3.5">{action}</div>}
  </ReShoesCard>
);

export const SectionHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="min-w-0">
      <h2 className="text-sm font-bold tracking-tight text-[var(--text-primary)] sm:text-base">{title}</h2>
      {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] sm:text-xs">{subtitle}</p>}
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const NumericInput: React.FC<{
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  allowNegative?: boolean;
  emptyFallback?: number;
  placeholder?: string;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
}> = ({
  value,
  onChange,
  min = 0,
  max,
  allowDecimal = false,
  allowNegative = false,
  emptyFallback,
  placeholder = '0',
  className = '',
  required,
  disabled,
  id,
  'aria-label': ariaLabel,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => (Number.isFinite(value) ? String(value) : ''));

  const externalStr = Number.isFinite(value) ? String(value) : '';
  const displayValue = focused ? draft : externalStr;

  const sanitize = (raw: string): string => {
    const isNeg = allowNegative && raw.trimStart().startsWith('-');
    const unsigned = raw.replace(/-/g, '');
    let cleaned: string;
    if (allowDecimal) {
      const normalized = unsigned.replace(',', '.').replace(/[^0-9.]/g, '');
      const parts = normalized.split('.');
      cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : normalized;
    } else {
      cleaned = unsigned.replace(/\D+/g, '');
    }
    return isNeg ? `-${cleaned}` : cleaned;
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={allowDecimal || allowNegative ? 'text' : 'numeric'}
      value={displayValue}
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      onFocus={(e) => {
        setFocused(true);
        setDraft(value === 0 ? '' : externalStr);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const clean = sanitize(e.target.value);
        setDraft(clean);
        if (clean === '' || clean === '.' || clean === '-' || clean === '-.') {
          if ((allowNegative || min <= 0) && emptyFallback === undefined) {
            onChange(0);
          }
          return;
        }
        const num = Number(clean);
        if (Number.isFinite(num)) {
          onChange(num);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const fallback = emptyFallback ?? (allowNegative ? 0 : min);
        if (draft.trim() === '' || draft === '.' || draft === '-' || draft === '-.') {
          onChange(fallback);
          return;
        }
        let num = Number(draft);
        if (!Number.isFinite(num)) num = fallback;
        if (!allowNegative && min !== undefined) num = Math.max(min, num);
        if (allowNegative && min !== undefined && min < 0) num = Math.max(min, num);
        if (max !== undefined) num = Math.min(max, num);
        onChange(num);
      }}
      className={`font-mono-num ${className}`}
    />
  );
};

export function FilterChipRow<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: Array<{ value: T; label: string; count?: number }>;
  selected: T;
  onSelect: (val: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) => {
        const active = opt.value === selected;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelect(opt.value)}
            className={`inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-xs ${
              active
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className={`font-mono-num text-[10px] sm:text-[11px] ${active ? 'opacity-85' : 'text-[var(--text-muted)]'}`}>
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
}

export function ResponsiveDataView<T>({
  data,
  columns,
  renderMobileCard,
  emptyState,
  defaultMode = 'table',
  paginate = true,
  defaultPageSize = 8,
  pageSizeOptions = [6, 8, 15, 25],
  itemLabel = 'data',
}: {
  data: T[];
  columns: TableColumn<T>[];
  renderMobileCard: (row: T) => React.ReactNode;
  emptyState: React.ReactNode;
  defaultMode?: 'table' | 'cards';
  paginate?: boolean;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  itemLabel?: string;
}) {
  const [mode, setMode] = React.useState<'table' | 'cards'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'cards';
    }
    return defaultMode;
  });
  const [currentPage, setCurrentPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(defaultPageSize);

  if (data.length === 0) return <>{emptyState}</>;

  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(data.length / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const visibleData = paginate
    ? data.slice((safePage - 1) * safeSize, safePage * safeSize)
    : data;
  const minThreshold = Math.min(safeSize, pageSizeOptions[0] ?? 6);
  const showPagination = paginate && data.length > minThreshold;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {paginate ? (
          <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
            Total {data.length} {itemLabel}
          </span>
        ) : (
          <span />
        )}
        <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-0.5">
          <button
            type="button"
            onClick={() => setMode('table')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'table'
                ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <TableIcon className="h-3.5 w-3.5" />
            Tabel
          </button>
          <button
            type="button"
            onClick={() => setMode('cards')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
              mode === 'cards'
                ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Kartu
          </button>
        </div>
      </div>

      {mode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] sm:rounded-2xl">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`whitespace-nowrap px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] sm:px-3.5 sm:py-2 sm:text-[11px] ${
                      col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--divider-subtle)]">
              {visibleData.map((row, idx) => (
                <tr key={idx} className="hover:bg-[var(--surface-secondary)]/50">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-2.5 py-2 align-middle sm:px-3.5 sm:py-2 ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {visibleData.map((row, idx) => (
            <React.Fragment key={idx}>{renderMobileCard(row)}</React.Fragment>
          ))}
        </div>
      )}

      {showPagination && (
        <PaginationBar
          currentPage={safePage}
          totalItems={data.length}
          pageSize={safeSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          pageSizeOptions={pageSizeOptions}
          itemLabel={itemLabel}
        />
      )}
    </div>
  );
}

export const ModalDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidthClass = 'max-w-xl', children }) => {
  useEffect(() => {
    if (!open) return;
    return registerNativeBackHandler(() => {
      onClose();
      return true;
    });
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="rn-backdrop-enter no-print fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`rn-sheet-enter flex max-h-[92dvh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-t-3xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-2xl sm:max-w-[calc(100vw-1.5rem)] sm:rounded-2xl`}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--border-strong)] sm:hidden" />
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] px-4 py-2.5 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">{title}</h3>
            {subtitle && <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)] sm:text-xs">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">{children}</div>
      </div>
    </div>
  );
};

export const ShoeQrCodeModal: React.FC<{
  shoe: Shoe | null;
  onClose: () => void;
  printerSettings?: Partial<PrinterReceiptSettings>;
}> = ({ shoe, onClose, printerSettings }) => {
  const printerStatus = useThermalPrinterStatus();
  const [feedback, setFeedback] = useState<string | null>(null);

  const handlePrintThermalTag = async () => {
    if (!shoe) return;
    const tagText = [
      'RESHOES BANJARBARU',
      'TAG PRODUKSI SEPATU',
      '--------------------------------',
      `Kode   : ${shoe.shoeCode}`,
      shoe.queueCode ? `Antre  : ${shoe.queueCode}` : '',
      `Order  : ${shoe.orderNumber}`,
      `Nama   : ${shoe.customerName}`,
      `Sepatu : ${shoe.brand}${shoe.model ? ` ${shoe.model}` : ''}`,
      `Layanan: ${shoe.serviceName}`,
      `Deadline: ${formatDate(shoe.deadlineMillis)}`,
      '--------------------------------',
      `QR: ${shoe.qrPayload || shoe.shoeCode}`,
    ]
      .filter(Boolean)
      .join('\n');
    const res = await printDirectToThermal(
      tagText,
      printerSettings ?? { paperWidthMm: 58, fontSize: 'NORMAL', copies: 1 },
      {
        title: `Tag ${shoe.shoeCode}`,
      }
    );
    setFeedback(res.message);
  };

  return (
    <ModalDialog
      open={Boolean(shoe)}
      onClose={onClose}
      title={`QR Tag Sepatu • ${shoe?.shoeCode ?? ''}`}
      subtitle={shoe ? `${shoe.brand}${shoe.model ? ` ${shoe.model}` : ''} — ${shoe.serviceName}` : ''}
      maxWidthClass="max-w-sm"
    >
      {shoe && (
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="rounded-2xl border border-[var(--border-default)] bg-white p-4">
            <QRCodeSVG value={shoe.qrPayload || shoe.shoeCode} size={200} level="M" />
          </div>
          <div className="w-full rounded-xl bg-[var(--surface-secondary)] p-3 text-left text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Order</span>
              <span className="font-mono-num font-bold">{shoe.orderNumber}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-[var(--text-muted)]">Pelanggan</span>
              <span className="font-semibold">{shoe.customerName}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-[var(--text-muted)]">Deadline</span>
              <span>{formatDate(shoe.deadlineMillis)}</span>
            </div>
          </div>
          {feedback && (
            <p className="w-full rounded-lg bg-[var(--info-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--info)]">
              {feedback}
            </p>
          )}
          <div className="flex w-full gap-2">
            <button
              type="button"
              disabled={printerStatus.busy}
              onClick={handlePrintThermalTag}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-60"
            >
              {printerStatus.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
              {printerStatus.connected ? 'Print Thermal' : 'Konek & Print Thermal'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              PDF
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
};

export interface LightboxGalleryItem {
  url: string;
  photoId?: string | null;
  recordId?: string | null;
  entityKind?: 'ORDER_PHOTO' | 'WORK_PHOTO' | null;
  uploadedById?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  driveFileId?: string | null;
  caption?: string;
  label?: string;
}

const FullScreenPhotoViewer: React.FC<{
  imageUrl: string | null;
  photoId?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  driveFileId?: string | null;
  caption?: string;
  gallery?: LightboxGalleryItem[];
  activeIndex?: number;
  onNavigate?: (nextIndex: number) => void;
  canDelete?: boolean;
  deleting?: boolean;
  onDelete?: () => Promise<boolean | void> | boolean | void;
  onClose: () => void;
}> = ({
  imageUrl,
  photoId,
  thumbnailUrl,
  mediumUrl,
  originalUrl,
  driveFileId,
  caption,
  gallery,
  activeIndex = 0,
  onNavigate,
  canDelete,
  deleting,
  onDelete,
  onClose,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingLocal, setDeletingLocal] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIndex, setCompareIndex] = useState<number>(() => {
    const len = gallery?.length ?? 0;
    if (len < 2) return 0;
    return activeIndex === 0 ? len - 1 : 0;
  });

  const galleryLength = gallery?.length ?? 0;
  const hasGallery = galleryLength > 1 && Boolean(onNavigate);
  const safeCompareIndex = galleryLength > 1 ? Math.min(Math.max(0, compareIndex), galleryLength - 1) : 0;
  const compareItem = compareMode && gallery && gallery[safeCompareIndex] ? gallery[safeCompareIndex] : null;

  const goPrev = () => {
    if (!hasGallery || !onNavigate) return;
    setZoom(1);
    setConfirmDelete(false);
    onNavigate((activeIndex - 1 + galleryLength) % galleryLength);
  };

  const goNext = () => {
    if (!hasGallery || !onNavigate) return;
    setZoom(1);
    setConfirmDelete(false);
    onNavigate((activeIndex + 1) % galleryLength);
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft' && hasGallery && onNavigate) {
        setZoom(1);
        setConfirmDelete(false);
        onNavigate((activeIndex - 1 + galleryLength) % galleryLength);
      } else if (e.key === 'ArrowRight' && hasGallery && onNavigate) {
        setZoom(1);
        setConfirmDelete(false);
        onNavigate((activeIndex + 1) % galleryLength);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))));
      } else if (e.key === '0') {
        setZoom(1);
      }
    };

    const handleFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    const unregisterBack = registerNativeBackHandler(() => {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
      onClose();
      return true;
    });
    return () => {
      unregisterBack();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [activeIndex, galleryLength, hasGallery, onClose, onNavigate]);

  const handleToggleFullscreen = async () => {
    const el = overlayRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
    } catch {
      // Browser/iframe may block native fullscreen; modal already fills viewport
    }
  };

  const canUseFullscreenApi =
    typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);

  const fallbackSrc = imageUrl || originalUrl || mediumUrl || thumbnailUrl || '';

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={caption || 'Tampilan foto layar penuh'}
      className="rn-backdrop-enter no-print fixed inset-0 z-[100] flex h-dvh w-screen flex-col bg-black/95 text-white"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black/85 px-3 py-2.5 sm:px-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {hasGallery && (
            <span className="font-mono-num shrink-0 rounded-lg bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
              {activeIndex + 1}/{galleryLength}
            </span>
          )}
          <p className="min-w-0 flex-1 truncate text-xs font-semibold text-white/90 sm:text-sm">
            {caption || 'Dokumentasi Foto'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {hasGallery && (
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setCompareMode((prev) => {
                  const next = !prev;
                  if (next && compareIndex === activeIndex) {
                    setCompareIndex((activeIndex + 1) % galleryLength);
                  }
                  return next;
                });
              }}
              className={`inline-flex h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-bold ${
                compareMode
                  ? 'bg-[var(--brand-gold)] text-[#031827]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
              aria-label="Bandingkan foto Before/After"
              title="Bandingkan dua foto"
            >
              <Columns2 className="h-4 w-4" />
              <span className="hidden sm:inline">Banding</span>
            </button>
          )}
          {!compareMode && (
            <>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                disabled={zoom <= 1}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
                aria-label="Perkecil foto"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="font-mono-num min-w-[3.1rem] rounded-xl bg-white/10 px-2 py-2 text-[11px] font-bold text-white hover:bg-white/20"
                aria-label="Reset zoom"
                title="Reset zoom (0)"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
                disabled={zoom >= 4}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40"
                aria-label="Perbesar foto"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
            </>
          )}
          {!compareMode && zoom > 1 && (
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
              aria-label="Kembalikan ukuran normal"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          {canUseFullscreenApi && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="hidden h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 sm:flex"
              aria-label={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              title={isNativeFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            >
              {isNativeFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}
          {onDelete && canDelete !== false && (
            <button
              type="button"
              disabled={deleting || deletingLocal}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600/90 px-2.5 text-xs font-bold text-white hover:bg-rose-600 disabled:opacity-50"
              aria-label="Hapus foto"
              title="Hapus foto"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">Hapus</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                void document.exitFullscreen?.().catch(() => {});
              }
              onClose();
            }}
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/30"
            aria-label="Tutup foto"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {confirmDelete && onDelete && (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-950/90 px-3 py-2.5 text-xs text-rose-100 sm:px-5"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="font-semibold">
            Hapus foto ini dari semua perangkat? Tindakan ini tidak dapat dibatalkan.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={deleting || deletingLocal}
              onClick={() => setConfirmDelete(false)}
              className="rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/20 disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting || deletingLocal}
              onClick={async () => {
                setDeletingLocal(true);
                try {
                  const res = await onDelete();
                  if (res !== false) {
                    setConfirmDelete(false);
                    onClose();
                  }
                } finally {
                  setDeletingLocal(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              {deleting || deletingLocal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              <span>{deleting || deletingLocal ? 'Menghapus...' : 'Ya, Hapus'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Fullscreen Image Stage / Compare Mode */}
      {compareMode && compareItem && gallery ? (
        <div
          className="grid min-h-0 flex-1 grid-cols-1 gap-2 p-2 sm:grid-cols-2 sm:gap-3 sm:p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/15 bg-black/50">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-[11px]">
              <span className="truncate font-bold text-[var(--brand-gold)]">
                Foto A ({activeIndex + 1}/{galleryLength})
              </span>
              <span className="truncate text-white/75">{caption || 'Pilihan 1'}</span>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-2">
              <SmartMediaImage
                photoId={photoId}
                src={fallbackSrc}
                thumbnailUrl={thumbnailUrl}
                mediumUrl={mediumUrl}
                originalUrl={originalUrl}
                driveFileId={driveFileId}
                variant="MEDIUM"
                transparentBackground
                alt={caption || 'Foto A'}
                className="max-h-full max-w-full rounded-lg object-contain"
              />
            </div>
          </div>
          <div className="relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-white/15 bg-black/50">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-2 py-1 text-[11px]">
              <span className="truncate pl-1 font-bold text-emerald-400">
                Foto B ({safeCompareIndex + 1}/{galleryLength})
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCompareIndex((i) => (i - 1 + galleryLength) % galleryLength)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
                  aria-label="Foto pembanding sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCompareIndex((i) => (i + 1) % galleryLength)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20"
                  aria-label="Foto pembanding berikutnya"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center p-2">
              <SmartMediaImage
                photoId={compareItem.photoId}
                src={compareItem.url || compareItem.originalUrl || compareItem.mediumUrl || compareItem.thumbnailUrl || ''}
                thumbnailUrl={compareItem.thumbnailUrl}
                mediumUrl={compareItem.mediumUrl}
                originalUrl={compareItem.originalUrl}
                driveFileId={compareItem.driveFileId}
                variant="MEDIUM"
                transparentBackground
                alt={compareItem.caption || 'Foto B'}
                className="max-h-full max-w-full rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`relative flex min-h-0 flex-1 overflow-auto p-2 sm:p-4 ${
            zoom > 1 ? 'items-start justify-start' : 'items-center justify-center'
          }`}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setZoom((z) => Math.max(1, Math.min(4, Number((z + (e.deltaY < 0 ? 0.25 : -0.25)).toFixed(2)))));
            }
          }}
          onTouchStart={(e) => {
            if (zoom <= 1 && hasGallery && e.touches.length === 1) {
              touchStartXRef.current = e.touches[0].clientX;
            }
          }}
          onTouchEnd={(e) => {
            const startX = touchStartXRef.current;
            touchStartXRef.current = null;
            if (startX === null || zoom > 1 || !hasGallery || e.changedTouches.length === 0) return;
            const deltaX = e.changedTouches[0].clientX - startX;
            if (deltaX > 55) goPrev();
            else if (deltaX < -55) goNext();
          }}
        >
          {hasGallery && zoom <= 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                aria-label="Foto sebelumnya"
                className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 sm:left-4"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                aria-label="Foto berikutnya"
                className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 sm:right-4"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}
          <div
            className={`flex items-center justify-center transition-transform duration-150 ${
              zoom > 1 ? 'cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in'
            }`}
            style={
              zoom > 1
                ? {
                    width: `${zoom * 100}%`,
                    minWidth: `${zoom * 100}%`,
                    minHeight: `${zoom * 100}%`,
                  }
                : undefined
            }
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
          >
            <SmartMediaImage
              photoId={photoId}
              src={fallbackSrc}
              thumbnailUrl={thumbnailUrl}
              mediumUrl={mediumUrl}
              originalUrl={originalUrl}
              driveFileId={driveFileId}
              variant="ORIGINAL"
              transparentBackground
              alt={caption || 'Dokumentasi'}
              className={
                zoom > 1
                  ? 'h-auto w-full rounded-lg object-contain'
                  : 'max-h-[calc(100dvh-5.5rem)] max-w-[calc(100vw-1rem)] rounded-lg object-contain sm:max-w-[calc(100vw-2rem)]'
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const FullScreenPhotoModal: React.FC<{
  imageUrl: string | null;
  photoId?: string | null;
  thumbnailUrl?: string | null;
  mediumUrl?: string | null;
  originalUrl?: string | null;
  driveFileId?: string | null;
  caption?: string;
  gallery?: LightboxGalleryItem[];
  activeIndex?: number;
  onNavigate?: (nextIndex: number) => void;
  canDelete?: boolean;
  deleting?: boolean;
  onDelete?: () => Promise<boolean | void> | boolean | void;
  onClose: () => void;
}> = ({
  imageUrl,
  photoId,
  thumbnailUrl,
  mediumUrl,
  originalUrl,
  driveFileId,
  caption,
  gallery,
  activeIndex,
  onNavigate,
  canDelete,
  deleting,
  onDelete,
  onClose,
}) => {
  const hasMedia = Boolean(imageUrl || photoId || originalUrl || mediumUrl || thumbnailUrl || driveFileId);
  if (!hasMedia) return null;

  const viewerKey = gallery && gallery.length > 0 ? 'gallery-viewer' : `${photoId ?? ''}|${originalUrl ?? ''}|${mediumUrl ?? ''}|${thumbnailUrl ?? ''}|${driveFileId ?? ''}|${imageUrl ?? ''}`;
  const content = (
    <FullScreenPhotoViewer
      key={viewerKey}
      imageUrl={imageUrl}
      photoId={photoId}
      thumbnailUrl={thumbnailUrl}
      mediumUrl={mediumUrl}
      originalUrl={originalUrl}
      driveFileId={driveFileId}
      caption={caption}
      gallery={gallery}
      activeIndex={activeIndex}
      onNavigate={onNavigate}
      canDelete={canDelete}
      deleting={deleting}
      onDelete={onDelete}
      onClose={onClose}
    />
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

export const PrintableDocumentModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  thermalText?: string;
  printerSettings?: Partial<PrinterReceiptSettings>;
  children: React.ReactNode;
}> = ({ open, onClose, title, thermalText, printerSettings, children }) => {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const printerStatus = useThermalPrinterStatus();
  const [printMessage, setPrintMessage] = useState<string | null>(null);

  if (!open) return null;

  const handleClose = () => {
    setPrintMessage(null);
    onClose();
  };

  const handleDirectThermalPrint = async () => {
    setPrintMessage(null);
    const rawText = (thermalText?.trim() || contentRef.current?.innerText?.trim() || title).trim();
    const res = await printDirectToThermal(rawText, printerSettings, {
      allowBrowserFallback: true,
      title,
    });
    setPrintMessage(res.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-white text-slate-900 shadow-2xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-slate-900">{title}</h3>
            {printerStatus.connected && (
              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <Bluetooth className="h-3 w-3" />
                Terhubung: {printerStatus.deviceName}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={printerStatus.busy}
              onClick={handleDirectThermalPrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {printerStatus.busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Printer className="h-4 w-4" />
              )}
              {printerStatus.connected ? 'Print Thermal' : 'Konek & Print Thermal'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Simpan PDF
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-200"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        {printMessage && (
          <div className="no-print border-b border-emerald-200 bg-emerald-50 px-5 py-2 text-xs font-medium text-emerald-800">
            {printMessage}
          </div>
        )}
        <div ref={contentRef} className="overflow-y-auto p-6 sm:p-8">
          {children}
        </div>
      </div>
    </div>
  );
};

export const LiveDeadlineBadge: React.FC<{
  deadlineMillis: number;
  queueStatus?: ShoeQueueStatus | string;
  warningHours?: number;
  nearHours?: number;
  criticalHours?: number;
  isCompleted?: boolean;
  slaIncludeHoldTime?: boolean;
  nowMillis?: number;
}> = React.memo(
  ({
    deadlineMillis,
    queueStatus,
    warningHours = 120,
    nearHours = 72,
    criticalHours = 24,
    isCompleted = false,
    slaIncludeHoldTime,
    nowMillis: externalNowMillis,
  }) => {
    const [internalNowMillis, setInternalNowMillis] = useState(() => Date.now());

    useEffect(() => {
      if (isCompleted || externalNowMillis !== undefined) return;
      const timer = setInterval(() => setInternalNowMillis(Date.now()), 60_000);
      return () => clearInterval(timer);
    }, [externalNowMillis, isCompleted]);

    const effectiveNow = externalNowMillis ?? internalNowMillis;

    const info = formatLiveCountdown(
      deadlineMillis,
      effectiveNow,
      queueStatus,
      warningHours,
      criticalHours,
      isCompleted,
      slaIncludeHoldTime,
      nearHours
    );

    const styleMap: Record<DeadlineUrgency, string> = {
      NORMAL: 'border-[var(--success)]/30 bg-[var(--success-bg)] text-[var(--success)]',
      WARNING: 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300',
      NEAR_DEADLINE: 'border-orange-500/50 bg-orange-500/15 text-orange-700 dark:text-orange-300',
      CRITICAL: 'border-[var(--error)]/45 bg-[var(--error-bg)] text-[var(--error)] animate-pulse',
      OVERDUE: 'border-[var(--error)]/60 bg-[var(--error-bg)] text-[var(--error)]',
      ON_HOLD: 'border-[var(--info)]/35 bg-[var(--info-bg)] text-[var(--info)]',
    };

    const Icon =
      info.urgency === 'ON_HOLD'
        ? PauseCircle
        : info.urgency === 'OVERDUE' || info.urgency === 'CRITICAL'
          ? AlertTriangle
          : isCompleted
            ? CheckCircle2
            : Clock;

    const tierLabel =
      info.urgency === 'CRITICAL'
        ? 'Deadline'
        : info.urgency === 'NEAR_DEADLINE'
          ? 'Mendekati Deadline'
          : info.urgency === 'WARNING'
            ? 'Perhatian'
            : undefined;

    return (
      <span
        className={`font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${styleMap[info.urgency]}`}
        title={
          info.urgency === 'ON_HOLD' && slaIncludeHoldTime !== undefined
            ? slaIncludeHoldTime
              ? 'Kebijakan SLA: waktu hold tetap dihitung'
              : 'Kebijakan SLA: waktu hold dikecualikan dari SLA'
            : tierLabel
        }
      >
        <Icon className="h-3 w-3 shrink-0" />
        <span>{info.label}</span>
      </span>
    );
  }
);

export const TransitionFlagDot: React.FC<{ active?: boolean; label?: string }> = React.memo(
  ({ active, label = 'Perpindahan tahap — siap diambil' }) => {
    if (!active) return null;
    return (
      <span
        className="inline-flex items-center gap-1 rounded-md border border-[var(--error)]/40 bg-[var(--error-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--error)]"
        title={label}
      >
        <span className="h-2 w-2 rounded-full bg-[var(--error)]" />
        Transisi Tahap
      </span>
    );
  }
);

export const GoogleWriteConfirmModal: React.FC<{
  open: boolean;
  title: string;
  description: string;
  targetName: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ open, title, description, targetName, busy = false, onCancel, onConfirm }) => (
  <ModalDialog open={open} onClose={onCancel} title={title} maxWidthClass="max-w-md">
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] p-3 text-xs text-[var(--warning)]">
        <div className="font-bold">Konfirmasi Penulisan Google Workspace</div>
        <p className="mt-1 opacity-90">{description}</p>
      </div>
      <div className="rounded-xl bg-[var(--surface-secondary)] px-3.5 py-2.5 text-xs">
        <div className="text-[11px] text-[var(--text-muted)]">Target Dokumen / Sheet</div>
        <div className="mt-0.5 font-bold text-[var(--text-primary)]">{targetName}</div>
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="rounded-xl border border-[var(--border-default)] px-4 py-2 text-xs font-semibold hover:bg-[var(--surface-secondary)]"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] disabled:opacity-50"
        >
          {busy ? 'Mengirim...' : 'Konfirmasi & Kirim'}
        </button>
      </div>
    </div>
  </ModalDialog>
);

export interface SvgChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export const ResponsiveSvgChart: React.FC<{
  title: string;
  subtitle?: string;
  type: 'line' | 'bar' | 'donut' | 'horizontal_bar';
  data: SvgChartDatum[];
  primaryLabel?: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  isCurrency?: boolean;
}> = ({
  title,
  subtitle,
  type,
  data,
  primaryLabel = 'Nilai',
  secondaryLabel = 'Pembanding',
  primaryColor = '#FACC15',
  secondaryColor = '#38BDF8',
  isCurrency = true,
}) => {
  const fmt = (v: number) => (isCurrency ? formatCompactRupiah(v) : v.toLocaleString('id-ID'));
  const fmtFull = (v: number) => (isCurrency ? formatRupiah(v) : v.toLocaleString('id-ID'));
  const hasAnyPositive = data.some((d) => Math.abs(d.value) > 0 || Math.abs(d.secondaryValue ?? 0) > 0);

  if (data.length === 0 || !hasAnyPositive) {
    return (
      <ReShoesCard className="flex flex-col justify-between">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{title}</h4>
          {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        <div className="my-6 rounded-xl border border-dashed border-[var(--border-default)] py-6 text-center text-xs text-[var(--text-muted)]">
          Belum ada data transaksi tercatat pada periode ini.
        </div>
      </ReShoesCard>
    );
  }

  if (type === 'donut') {
    const total = data.reduce((a, b) => a + Math.max(0, b.value), 0) || 1;
    const palette = ['#FACC15', '#38BDF8', '#22C55E', '#A78BFA', '#F59E0B', '#EF4444'];
    let cumulative = 0;
    const radius = 44;
    const circumference = 2 * Math.PI * radius;

    return (
      <ReShoesCard>
        <div className="mb-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{title}</h4>
          {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0 -rotate-90">
            <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--surface-secondary)" strokeWidth="14" />
            {data.map((d, idx) => {
              const val = Math.max(0, d.value);
              const frac = val / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={d.label}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={d.color || palette[idx % palette.length]}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                />
              );
            })}
          </svg>
          <div className="min-w-0 flex-1 space-y-1.5 text-xs">
            {data.map((d, idx) => {
              const pct = total > 0 ? ((Math.max(0, d.value) / total) * 100).toFixed(1) : '0.0';
              return (
                <div key={d.label} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{ backgroundColor: d.color || palette[idx % palette.length] }}
                    />
                    <span className="truncate text-[var(--text-secondary)]">{d.label}</span>
                  </span>
                  <span className="font-mono-num shrink-0 font-bold">
                    {fmtFull(d.value)} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </ReShoesCard>
    );
  }

  if (type === 'horizontal_bar') {
    const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
    return (
      <ReShoesCard>
        <div className="mb-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{title}</h4>
          {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        <div className="space-y-2.5">
          {data.map((d) => {
            const pct = Math.min(100, Math.round((Math.max(0, d.value) / maxVal) * 100));
            return (
              <div key={d.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[var(--text-secondary)]">{d.label}</span>
                  <span className="font-mono-num shrink-0 font-bold">{fmtFull(d.value)}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-secondary)]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: d.color || primaryColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </ReShoesCard>
    );
  }

  // Line or Bar SVG (responsive 420x170 viewBox)
  const w = 420;
  const h = 165;
  const padL = 44;
  const padR = 12;
  const padT = 14;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const allVals = data.flatMap((d) => [d.value, d.secondaryValue ?? 0]);
  const maxV = Math.max(1, ...allVals);
  const minV = Math.min(0, ...allVals);
  const span = Math.max(1, maxV - minV);
  const yFor = (val: number) => padT + ((maxV - val) / span) * plotH;
  const zeroY = yFor(0);

  return (
    <ReShoesCard>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">{title}</h4>
          {subtitle && <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-3 text-[10px] font-semibold text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: primaryColor }} />
            {primaryLabel}
          </span>
          {data.some((d) => d.secondaryValue !== undefined) && (
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: secondaryColor }} />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
        {[0, 0.5, 1].map((frac) => {
          const val = minV + frac * span;
          const y = yFor(val);
          return (
            <g key={frac}>
              <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="var(--divider-subtle)" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--text-muted)">
                {fmt(val)}
              </text>
            </g>
          );
        })}

        {type === 'line' && (
          <>
            <polyline
              fill="none"
              stroke={primaryColor}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={data
                .map((d, i) => {
                  const x = padL + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
                  return `${x},${yFor(d.value)}`;
                })
                .join(' ')}
            />
            {data.map((d, i) => {
              const x = padL + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
              const showLabel = data.length <= 8 || i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 6) === 0;
              return (
                <g key={`${d.label}-${i}`}>
                  <circle cx={x} cy={yFor(d.value)} r="3" fill={primaryColor} />
                  {showLabel && (
                    <text x={x} y={h - 6} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
                      {d.label.slice(0, 7)}
                    </text>
                  )}
                </g>
              );
            })}
          </>
        )}

        {type === 'bar' &&
          data.map((d, i) => {
            const slotW = plotW / Math.max(1, data.length);
            const hasSec = d.secondaryValue !== undefined;
            const barW = Math.min(20, hasSec ? slotW * 0.34 : slotW * 0.56);
            const cx = padL + i * slotW + slotW / 2;
            const y1 = yFor(Math.max(0, d.value));
            const h1 = Math.max(2, zeroY - y1);
            const x1 = hasSec ? cx - barW - 1 : cx - barW / 2;
            const showLabel = data.length <= 8 || i === 0 || i === data.length - 1 || i % Math.ceil(data.length / 6) === 0;

            return (
              <g key={`${d.label}-${i}`}>
                <rect x={x1} y={y1} width={barW} height={h1} rx="3" fill={d.color || primaryColor} />
                {hasSec && (
                  <rect
                    x={cx + 1}
                    y={yFor(Math.max(0, d.secondaryValue ?? 0))}
                    width={barW}
                    height={Math.max(2, zeroY - yFor(Math.max(0, d.secondaryValue ?? 0)))}
                    rx="3"
                    fill={secondaryColor}
                  />
                )}
                {showLabel && (
                  <text x={cx} y={h - 6} textAnchor="middle" fontSize="9" fill="var(--text-muted)">
                    {d.label.slice(0, 7)}
                  </text>
                )}
              </g>
            );
          })}
      </svg>
    </ReShoesCard>
  );
};

export interface CompactTabOption<T extends string> {
  id: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export function CompactTabBar<T extends string>({
  tabs,
  activeTab,
  onChange,
  className = '',
  ariaLabel = 'Navigasi tab',
}: {
  tabs: Array<CompactTabOption<T>>;
  activeTab: T;
  onChange: (tabId: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-1 ${className}`}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] ${
              isActive
                ? 'bg-[var(--primary)] text-[var(--text-inverted)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-primary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.icon && <span className="shrink-0">{tab.icon}</span>}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono-num text-[11px] tabular-nums ${
                  isActive ? 'opacity-85' : 'text-[var(--text-muted)]'
                }`}
              >
                · {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const PaginationBar: React.FC<{
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  className?: string;
}> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 15, 25, 50],
  itemLabel = 'item',
  className = '',
}) => {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  if (totalItems <= 0) return null;

  const startIdx = (safePage - 1) * safeSize + 1;
  const endIdx = Math.min(totalItems, safePage * safeSize);

  const pageNumbers: Array<number | 'ellipsis-l' | 'ellipsis-r'> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i += 1) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    const left = Math.max(2, safePage - 1);
    const right = Math.min(totalPages - 1, safePage + 1);
    if (left > 2) pageNumbers.push('ellipsis-l');
    for (let i = left; i <= right; i += 1) pageNumbers.push(i);
    if (right < totalPages - 1) pageNumbers.push('ellipsis-r');
    pageNumbers.push(totalPages);
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
        <span className="font-mono-num tabular-nums">
          <strong className="text-[var(--text-primary)]">
            {startIdx}–{endIdx}
          </strong>{' '}
          dari <strong className="text-[var(--text-primary)]">{totalItems}</strong> {itemLabel}
        </span>
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>/ hal</span>
            <select
              value={safeSize}
              onChange={(e) => {
                const next = Number(e.target.value) || safeSize;
                onPageSizeChange(next);
                onPageChange(1);
              }}
              aria-label={`Jumlah ${itemLabel} per halaman`}
              className="font-mono-num rounded-md border border-[var(--border-default)] bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--primary)]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <nav aria-label="Pagination" className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Halaman sebelumnya"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        {pageNumbers.map((token) =>
          typeof token === 'number' ? (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-current={token === safePage ? 'page' : undefined}
              className={`font-mono-num inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg px-2 text-[11px] font-bold tabular-nums transition-colors ${
                token === safePage
                  ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                  : 'border border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:border-[var(--primary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {token}
            </button>
          ) : (
            <span key={token} className="px-1 text-[11px] text-[var(--text-muted)]" aria-hidden="true">
              …
            </span>
          )
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Halaman berikutnya"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </nav>
    </div>
  );
};


