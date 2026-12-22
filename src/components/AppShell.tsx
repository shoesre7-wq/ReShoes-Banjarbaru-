import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Coffee,
  Compass,
  Crown,
  DollarSign,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Home,
  Layers,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Sun,
  Monitor,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react';
import { useReShoes } from '../store/ReShoesContext';
import {
  APP_ROLE_LABELS,
  AppScreenId,
  PRODUCTION_NOTIFICATION_LABELS,
  ProductionNotification,
} from '../types/models';
import { formatCompactNotificationTime } from '../utils/formatters';
import { PWAInstallButton } from './PWAInstall';
import { QuickAttendanceFab } from './QuickAttendanceFab';
import { ModuleSystemInfoBanner } from './VisionMissionSystemShowcase';
import { registerNativeBackHandler } from '../utils/nativeMotion';

interface NavEntry {
  id: AppScreenId;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  ownerOnly?: boolean;
  managerOnly?: boolean;
}

interface NavGroup {
  key: string;
  label: string;
  items: NavEntry[];
  ownerOnly?: boolean;
  managerOnly?: boolean;
  defaultOpen?: boolean;
}

const NAV_GROUP_STORAGE_KEY = 'reshoes_sidebar_groups_v1';
const NAV_FOCUS_MODE_STORAGE_KEY = 'reshoes_nav_focus_mode_v1';

const FOCUS_CORE_SCREENS_TECH = new Set<AppScreenId>([
  'dashboard',
  'production_queue',
  'waiting_list',
  'tasks',
  'absensi_saya',
  'kas_dapur',
  'finance',
  'sop_library',
  'audit_profile',
]);

const FOCUS_CORE_SCREENS_MANAGER = new Set<AppScreenId>([
  'dashboard',
  'production_queue',
  'qc',
  'orders',
  'partners',
  'pos_printer_wa',
  'customers',
  'finance',
  'hr_management',
  'kas_dapur',
  'inventory',
  'owner_financial_center',
  'audit_profile',
]);

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    state,
    activeMember,
    isManager,
    isOwner,
    isOwnerSession,
    switchToMember,
    returnToOwner,
    currentScreen,
    setCurrentScreen,
    setHighlightedShoeId,
    connectionStatus,
    isSyncing,
    refreshFromServer,
    myNotifications,
    unreadNotificationCount,
    markNotificationsRead,
    setAppearanceMode,
    logout,
    toasts,
    dismissToast,
  } = useReShoes();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [ownerSwitchOpen, setOwnerSwitchOpen] = useState(false);
  const [switchingUser, setSwitchingUser] = useState(false);
  const [navSearch, setNavSearch] = useState('');

  useEffect(() => {
    if (!mobileDrawerOpen && !notifOpen && !ownerSwitchOpen) return;
    return registerNativeBackHandler(() => {
      if (mobileDrawerOpen) {
        setMobileDrawerOpen(false);
        return true;
      }
      if (notifOpen) {
        setNotifOpen(false);
        return true;
      }
      if (ownerSwitchOpen) {
        setOwnerSwitchOpen(false);
        return true;
      }
      return false;
    });
  }, [mobileDrawerOpen, notifOpen, ownerSwitchOpen]);
  const [navFocusMode, setNavFocusMode] = useState<boolean>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(NAV_FOCUS_MODE_STORAGE_KEY) : null;
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // Ignore storage read errors
    }
    return true;
  });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(NAV_GROUP_STORAGE_KEY) : null;
      if (saved) return JSON.parse(saved) as Record<string, boolean>;
    } catch {
      // Ignore storage read errors
    }
    return {
      ops: true,
      pos_crm: true,
      hris_kas: true,
      catalog_reports: false,
      system_profile: false,
    };
  });

  const handleOwnerSwitch = async (targetId: string) => {
    setSwitchingUser(true);
    await switchToMember(targetId);
    setSwitchingUser(false);
    setOwnerSwitchOpen(false);
    setMobileDrawerOpen(false);
  };

  const { readyQueueCount, pendingQcCount, activeTaskCount } = useMemo(() => {
    let ready = 0;
    let qc = 0;
    let active = 0;
    for (const a of state.assignments) {
      if (a.archived) continue;
      if (a.status === 'READY') ready += 1;
      else if (a.status === 'PENDING_QC') qc += 1;
      else if (a.status === 'CLAIMED' || a.status === 'IN_PROGRESS' || a.status === 'REWORK') active += 1;
    }
    return { readyQueueCount: ready, pendingQcCount: qc, activeTaskCount: active };
  }, [state.assignments]);

  const reorderCount = useMemo(
    () => state.inventoryItems.reduce((acc, i) => (i.active && i.currentStock <= i.reorderLevel ? acc + 1 : acc), 0),
    [state.inventoryItems]
  );
  const pendingHoldCount = useMemo(
    () => state.holdRequests.reduce((acc, h) => (h.status === 'PENDING' ? acc + 1 : acc), 0),
    [state.holdRequests]
  );
  const openAnomalyCount = useMemo(
    () => (state.anomalyAlerts ?? []).filter((a) => a.status === 'OPEN' || a.status === 'INVESTIGATING').length,
    [state.anomalyAlerts]
  );
  const pendingMarketingCount = useMemo(
    () =>
      (state.marketingRecommendations ?? []).filter((r) => r.status === 'NEED_OWNER_APPROVAL' || r.status === 'PROPOSED')
        .length +
      (state.marketingCampaigns ?? []).filter((c) => c.status === 'PENDING_OWNER_APPROVAL').length,
    [state.marketingCampaigns, state.marketingRecommendations]
  );
  const sopDocumentCount = useMemo(() => (state.sopDocuments ?? []).length, [state.sopDocuments]);
  const pendingHrReviews = useMemo(
    () =>
      (state.attendanceLeaves ?? []).filter((l) => l.status === 'PENDING').length +
      (state.attendanceCorrections ?? []).filter((c) => c.status === 'PENDING').length +
      (state.attendancePenalties ?? []).filter((p) => p.status === 'DISPUTED' || p.status === 'PENDING_REVIEW').length +
      (state.attendanceRecords ?? []).filter((r) => r.approvalStatus === 'PENDING').length,
    [state.attendanceCorrections, state.attendanceLeaves, state.attendancePenalties, state.attendanceRecords]
  );
  const pendingKasRequests = useMemo(
    () => (state.kasDapurExpenseRequests ?? []).filter((r) => r.status === 'PENDING').length,
    [state.kasDapurExpenseRequests]
  );
  const canViewKasDapur =
    isManager ||
    Boolean(state.kasDapurSettings?.technicianCanViewSummary) ||
    Boolean(state.kasDapurSettings?.technicianCanSubmitRequest);

  const primaryBottomTabs: Array<NavEntry & { isMenuTrigger?: boolean }> = isManager
    ? [
        { id: 'dashboard', label: 'Beranda', icon: <Home className="h-[18px] w-[18px]" /> },
        { id: 'orders', label: 'Order', icon: <ShoppingBag className="h-[18px] w-[18px]" /> },
        { id: 'production_queue', label: 'Antrean', icon: <Workflow className="h-[18px] w-[18px]" />, badge: readyQueueCount },
        { id: 'qc', label: 'QC', icon: <CheckCircle2 className="h-[18px] w-[18px]" />, badge: pendingQcCount },
        { id: 'dashboard', label: 'Menu', icon: <Menu className="h-[18px] w-[18px]" />, isMenuTrigger: true },
      ]
    : [
        { id: 'dashboard', label: 'Beranda', icon: <Home className="h-[18px] w-[18px]" /> },
        { id: 'production_queue', label: 'Antrean', icon: <Workflow className="h-[18px] w-[18px]" />, badge: readyQueueCount },
        { id: 'tasks', label: 'Tugas', icon: <ClipboardList className="h-[18px] w-[18px]" />, badge: activeTaskCount },
        { id: 'absensi_saya', label: 'Absen', icon: <MapPin className="h-[18px] w-[18px]" /> },
        { id: 'dashboard', label: 'Menu', icon: <Menu className="h-[18px] w-[18px]" />, isMenuTrigger: true },
      ];

  const navGroups: NavGroup[] = useMemo(() => {
    const groups: NavGroup[] = [
      {
        key: 'ops',
        label: 'Utama & Produksi',
        defaultOpen: true,
        items: [
          { id: 'dashboard', label: 'Beranda', icon: <Home className="h-4 w-4" /> },
          { id: 'production_queue', label: 'Antrean FIFO', icon: <Workflow className="h-4 w-4" />, badge: readyQueueCount },
          { id: 'qc', label: 'QC Inspection', icon: <CheckCircle2 className="h-4 w-4" />, badge: pendingQcCount, managerOnly: true },
          { id: 'tasks', label: 'Daftar Tugas Kerja', icon: <ClipboardList className="h-4 w-4" />, badge: activeTaskCount },
          { id: 'waiting_list', label: 'Waiting List Tahap', icon: <ListChecks className="h-4 w-4" />, badge: readyQueueCount },
          { id: 'production_control_center', label: 'Production Control', icon: <Sliders className="h-4 w-4" />, badge: pendingHoldCount, managerOnly: true },
          ...(!isManager ? [{ id: 'finance' as AppScreenId, label: 'Upah & Riwayat', icon: <Wallet className="h-4 w-4" /> }] : []),
        ],
      },
      {
        key: 'pos_crm',
        label: 'Order, Mitra & WhatsApp',
        managerOnly: true,
        defaultOpen: true,
        items: [
          { id: 'orders', label: 'Order & POS', icon: <ShoppingBag className="h-4 w-4" />, managerOnly: true },
          { id: 'partners', label: 'Mitra B2B / Portal', icon: <Building2 className="h-4 w-4" />, managerOnly: true },
          { id: 'customers', label: 'Database Customer', icon: <UserCheck className="h-4 w-4" />, managerOnly: true },
          { id: 'pos_printer_wa', label: 'Printer & Agent WA', icon: <Printer className="h-4 w-4" />, managerOnly: true },
          { id: 'finance', label: 'Keuangan & Upah', icon: <Wallet className="h-4 w-4" />, managerOnly: true },
        ],
      },
      {
        key: 'hris_kas',
        label: 'SDM, Absensi & Kas Dapur',
        defaultOpen: true,
        items: [
          ...(!isOwner
            ? [{ id: 'absensi_saya' as AppScreenId, label: 'Absensi Saya (GPS)', icon: <MapPin className="h-4 w-4 text-emerald-500" /> }]
            : []),
          {
            id: 'hr_management',
            label: 'HRIS & GPS Center',
            icon: <Users className="h-4 w-4 text-sky-500" />,
            badge: pendingHrReviews,
            managerOnly: true,
          },
          ...(canViewKasDapur
            ? [
                {
                  id: 'kas_dapur' as AppScreenId,
                  label: 'Kas Dapur & Internal',
                  icon: <Coffee className="h-4 w-4 text-amber-500" />,
                  badge: pendingKasRequests,
                },
              ]
            : []),
          {
            id: 'sop_library',
            label: 'SOP Perusahaan',
            icon: <BookOpen className="h-4 w-4 text-[var(--brand-gold)]" />,
            badge: sopDocumentCount > 0 ? sopDocumentCount : undefined,
          },
        ],
      },
      {
        key: 'catalog_reports',
        label: 'Laporan, Katalog & Stok',
        managerOnly: true,
        defaultOpen: false,
        items: [
          {
            id: 'owner_financial_center',
            label: 'Owner Command Center',
            icon: <BarChart3 className="h-4 w-4 text-[var(--brand-gold)]" />,
            badge: openAnomalyCount + pendingMarketingCount,
            ownerOnly: true,
          },
          { id: 'report_center', label: 'Pusat Ekspor (PDF/Excel)', icon: <FileSpreadsheet className="h-4 w-4 text-purple-500" />, managerOnly: true },
          { id: 'payroll_summary', label: 'Ringkasan Payroll', icon: <DollarSign className="h-4 w-4" />, managerOnly: true },
          { id: 'reports', label: 'Laporan Operasional', icon: <FileText className="h-4 w-4" />, managerOnly: true },
          { id: 'services', label: 'Master Layanan & Katalog', icon: <Layers className="h-4 w-4" />, managerOnly: true },
          { id: 'inventory', label: 'Persediaan Bahan', icon: <Package className="h-4 w-4" />, badge: reorderCount, managerOnly: true },
          { id: 'technicians', label: 'Tim Teknisi', icon: <Users className="h-4 w-4" />, managerOnly: true },
        ],
      },
      {
        key: 'system_profile',
        label: 'Sistem, Backup & Profil',
        defaultOpen: false,
        items: [
          { id: 'archive', label: 'Arsip & Reset Bulanan', icon: <Archive className="h-4 w-4" />, managerOnly: true },
          { id: 'audit_profile', label: 'Akun, Backup & Setting', icon: <ShieldCheck className="h-4 w-4" /> },
          { id: 'company_vision_mission', label: 'Visi & Misi Perusahaan', icon: <Compass className="h-4 w-4 text-[var(--brand-gold)]" /> },
          { id: 'system_architecture', label: 'Workflow & Arsitektur', icon: <GitBranch className="h-4 w-4" /> },
          { id: 'uwsae_audit', label: 'UWSAE Audit Engine', icon: <Activity className="h-4 w-4" />, managerOnly: true },
        ],
      },
    ];

    return groups
      .filter((g) => {
        if (g.ownerOnly && !isOwner) return false;
        if (g.managerOnly && !isManager) return false;
        return true;
      })
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          if (item.ownerOnly && !isOwner) return false;
          if (item.managerOnly && !isManager) return false;
          return true;
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [activeTaskCount, canViewKasDapur, isManager, isOwner, openAnomalyCount, pendingHoldCount, pendingHrReviews, pendingKasRequests, pendingMarketingCount, pendingQcCount, readyQueueCount, reorderCount, sopDocumentCount]);

  const toggleNavFocusMode = (nextFocus: boolean) => {
    setNavFocusMode(nextFocus);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(NAV_FOCUS_MODE_STORAGE_KEY, nextFocus ? '1' : '0');
      }
    } catch {
      // Ignore storage write errors
    }
  };

  const activeScreenLabel = useMemo(() => {
    for (const g of navGroups) {
      const found = g.items.find((i) => i.id === currentScreen);
      if (found) return found.label;
    }
    return 'ReShoes';
  }, [currentScreen, navGroups]);

  const { visibleNavGroups, hiddenFocusItemCount } = useMemo(() => {
    const coreSet = isManager ? FOCUS_CORE_SCREENS_MANAGER : FOCUS_CORE_SCREENS_TECH;
    const q = navSearch.trim().toLowerCase();
    let hiddenCount = 0;
    const groups = navGroups
      .map((group) => {
        if (q) {
          const matched = group.items.filter(
            (item) =>
              item.label.toLowerCase().includes(q) || group.label.toLowerCase().includes(q),
          );
          return { ...group, items: matched };
        }
        if (!navFocusMode) return group;
        const filtered = group.items.filter((item) => coreSet.has(item.id) || item.id === currentScreen);
        hiddenCount += group.items.length - filtered.length;
        return { ...group, items: filtered };
      })
      .filter((group) => group.items.length > 0);
    return { visibleNavGroups: groups, hiddenFocusItemCount: hiddenCount };
  }, [currentScreen, isManager, navFocusMode, navGroups, navSearch]);

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [key]: !(prev[key] ?? true) };
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(NAV_GROUP_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const navigate = (id: AppScreenId) => {
    setCurrentScreen(id);
    setMobileDrawerOpen(false);
    const parentGroup = navGroups.find((g) => g.items.some((i) => i.id === id));
    if (parentGroup && !openGroups[parentGroup.key]) {
      setOpenGroups((prev) => ({ ...prev, [parentGroup.key]: true }));
    }
  };

  const handleNotificationClick = (notif: ProductionNotification) => {
    if (!notif.isRead) {
      void markNotificationsRead([notif.id]);
    }
    setHighlightedShoeId(notif.workOrderId);
    setCurrentScreen(notif.deepLinkScreen || 'production_queue');
    setNotifOpen(false);
  };

  const renderNavButton = (entry: NavEntry) => {
    const active = currentScreen === entry.id;
    return (
      <button
        key={entry.id}
        type="button"
        onClick={() => {
          navigate(entry.id);
          setNavSearch('');
        }}
        className={`group relative flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-all ${
          active
            ? 'bg-[var(--primary)] text-[var(--text-inverted)] shadow-sm'
            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5 truncate">
          <span className="shrink-0">{entry.icon}</span>
          <span className="truncate">{entry.label}</span>
        </span>
        {entry.badge !== undefined && entry.badge > 0 && (
          <span
            className={`font-mono-num shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
              active
                ? 'bg-white/25 text-current'
                : 'bg-[var(--brand-gold)]/20 text-[var(--warning)]'
            }`}
          >
            {entry.badge}
          </span>
        )}
      </button>
    );
  };

  const renderNavGroups = () => {
    const searching = navSearch.trim().length > 0;
    return (
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            type="text"
            value={navSearch}
            onChange={(e) => setNavSearch(e.target.value)}
            placeholder="Cari menu cepat..."
            className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] py-1.5 pl-8 pr-7 text-xs outline-none transition-colors focus:border-[var(--primary)] focus:bg-[var(--surface-primary)]"
          />
          {navSearch && (
            <button
              type="button"
              onClick={() => setNavSearch('')}
              className="absolute right-2 top-2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="Hapus pencarian menu"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {!searching && (
          <div className="flex items-center gap-1 rounded-xl bg-[var(--surface-secondary)] p-1">
            <button
              type="button"
              onClick={() => toggleNavFocusMode(true)}
              className={`flex-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                navFocusMode
                  ? 'bg-[var(--surface-primary)] text-[var(--primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Ringkas
            </button>
            <button
              type="button"
              onClick={() => toggleNavFocusMode(false)}
              className={`flex-1 rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                !navFocusMode
                  ? 'bg-[var(--surface-primary)] text-[var(--primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Lengkap
            </button>
          </div>
        )}

        {visibleNavGroups.length === 0 ? (
          <div className="rounded-xl bg-[var(--surface-secondary)] px-3 py-4 text-center text-[11px] text-[var(--text-muted)]">
            Menu tidak ditemukan.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleNavGroups.map((group) => {
              const hasActiveChild = group.items.some((i) => i.id === currentScreen);
              const isOpen = searching || navFocusMode || (openGroups[group.key] ?? group.defaultOpen ?? true) || hasActiveChild;
              const groupBadge = group.items.reduce((s, i) => s + (i.badge ?? 0), 0);
              return (
                <div key={group.key}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <span className="truncate">{group.label}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {!isOpen && groupBadge > 0 && (
                        <span className="font-mono-num rounded-full bg-[var(--brand-gold)]/20 px-1.5 py-px text-[9px] font-bold text-[var(--warning)]">
                          {groupBadge}
                        </span>
                      )}
                      {isOpen ? (
                        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 opacity-70" />
                      )}
                    </span>
                  </button>
                  {isOpen && <div className="mt-1 space-y-0.5">{group.items.map(renderNavButton)}</div>}
                </div>
              );
            })}
          </div>
        )}

        {!searching && navFocusMode && hiddenFocusItemCount > 0 && (
          <button
            type="button"
            onClick={() => toggleNavFocusMode(false)}
            className="w-full rounded-xl border border-dashed border-[var(--border-default)] py-2 text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--primary)] hover:text-[var(--text-primary)]"
          >
            Lihat {hiddenFocusItemCount} menu lainnya
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="bg-grain-canvas min-h-screen overflow-x-hidden bg-[var(--bg)] text-[var(--text-primary)]">
      {toasts.length > 0 && (
        <div className="no-print fixed right-3 top-3 z-50 flex w-72 max-w-[calc(100vw-1.5rem)] flex-col gap-1.5">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rn-toast-enter flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] font-semibold leading-snug shadow-lg ${
                t.tone === 'success'
                  ? 'border-[var(--success)]/30 bg-[var(--success-bg)] text-[var(--success)]'
                  : t.tone === 'error'
                    ? 'border-[var(--error)]/30 bg-[var(--error-bg)] text-[var(--error)]'
                    : t.tone === 'warning'
                      ? 'border-[var(--warning)]/30 bg-[var(--warning-bg)] text-[var(--warning)]'
                      : 'border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]'
              }`}
            >
              <span className="line-clamp-2">{t.message}</span>
              <button type="button" onClick={() => dismissToast(t.id)} className="shrink-0 opacity-70 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="relative z-10 flex min-h-screen">
        <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--surface-primary)] lg:flex">
          <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-3.5 py-3">
            <img
              src="/images/reshoes-logo.png"
              alt="ReShoes Banjarbaru Logo"
              className="h-9 w-9 rounded-xl border border-[var(--border-default)] bg-[#031827] object-cover"
            />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-[var(--brand-gold)]">
                ReShoes Banjarbaru
              </div>
              <div className="truncate text-[11px] font-medium text-[var(--text-muted)]">
                {state.settings.shopName}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 py-3">{renderNavGroups()}</div>

          <div className="border-t border-[var(--border-default)] p-3">
            <PWAInstallButton variant="sidebar" />
            <div className="mb-2.5 flex items-center justify-between rounded-xl bg-[var(--surface-secondary)] px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold">{activeMember?.displayName}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {activeMember ? `${APP_ROLE_LABELS[activeMember.role]} • ${activeMember.slotCode}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--error)]"
                title="Keluar sesi"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-1 rounded-xl border border-[var(--border-default)] p-1">
              {(
                [
                  { mode: 'light', icon: <Sun className="h-3.5 w-3.5" />, label: 'Terang' },
                  { mode: 'dark', icon: <Moon className="h-3.5 w-3.5" />, label: 'Gelap' },
                  { mode: 'system', icon: <Monitor className="h-3.5 w-3.5" />, label: 'Sistem' },
                ] as const
              ).map((item) => (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => setAppearanceMode(item.mode)}
                  className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1 text-[11px] font-semibold ${
                    state.appearanceMode === item.mode
                      ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 text-center text-[10px] font-medium text-[var(--text-muted)]">
              Created by Rio Pratama
            </div>
          </div>
        </aside>

        {mobileDrawerOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div
              className="rn-backdrop-enter fixed inset-0 bg-black/50 backdrop-blur-[1px]"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="rn-drawer-enter relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--surface-primary)] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-3.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/images/reshoes-logo.png"
                    alt="ReShoes Banjarbaru"
                    className="h-8 w-8 rounded-lg bg-[#101C28] object-cover"
                  />
                  <div>
                    <div className="text-sm font-bold text-[var(--brand-gold)]">ReShoes Banjarbaru</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {activeMember?.displayName} ({activeMember ? APP_ROLE_LABELS[activeMember.role] : ''})
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => setMobileDrawerOpen(false)} className="p-1">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">{renderNavGroups()}</div>
              <div className="border-t border-[var(--border-default)] p-3 space-y-2">
                {isOwnerSession && (
                  <div className="space-y-1.5 rounded-xl border border-[var(--brand-gold)]/30 bg-[var(--primary-tint)]/20 p-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--brand-gold)]">
                      <Crown className="h-3 w-3" />
                      Pindah Akun (Akses Owner)
                    </div>
                    <select
                      value={activeMember?.id ?? ''}
                      disabled={switchingUser}
                      onChange={(e) => {
                        if (e.target.value) void handleOwnerSwitch(e.target.value);
                      }}
                      className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 text-xs font-semibold"
                    >
                      {state.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName} ({APP_ROLE_LABELS[m.role]}) {!m.active ? '[Nonaktif]' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <PWAInstallButton variant="drawer" />
                <button
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error-bg)] py-2 text-xs font-bold text-[var(--error)]"
                >
                  <LogOut className="h-4 w-4" />
                  Ganti Akun / Keluar
                </button>
                <div className="text-center text-[10px] text-[var(--text-muted)]">Created by Rio Pratama</div>
              </div>
            </div>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-1.5 border-b border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 py-1.5 sm:gap-2 sm:px-4 sm:py-2 lg:px-6">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-[var(--border-default)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] lg:hidden"
                aria-label="Buka menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-1.5 lg:hidden">
                <Briefcase className="h-4 w-4 shrink-0 text-[var(--brand-gold)]" />
                <span className="truncate text-xs font-extrabold sm:text-sm">{activeScreenLabel}</span>
              </div>
              <div className="hidden items-center gap-2 lg:flex">
                <span className="text-xs font-semibold text-[var(--text-muted)]">Workshop:</span>
                <span className="text-xs font-bold text-[var(--text-primary)]">{state.settings.shopName}</span>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => navigate('owner_financial_center')}
                    className={`ml-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      currentScreen === 'owner_financial_center'
                        ? 'bg-[var(--brand-gold)] text-[#101C28]'
                        : 'bg-[var(--primary-tint)] text-[var(--warning)] hover:opacity-90'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Owner Command Center
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="lg:hidden">
                <PWAInstallButton variant="header" />
              </div>
              {isOwnerSession && (
                <div className="relative">
                  <button
                    type="button"
                    disabled={switchingUser}
                    onClick={() => setOwnerSwitchOpen((prev) => !prev)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--brand-gold)]/45 bg-[var(--primary-tint)]/35 px-2.5 py-1 text-[11px] font-extrabold text-[var(--brand-gold)] hover:opacity-90"
                    title="Owner dapat langsung masuk ke semua akun pengguna tanpa halangan"
                  >
                    <Crown className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[110px] truncate">{activeMember?.displayName ?? 'Owner'}</span>
                  </button>
                  {ownerSwitchOpen && (
                    <div className="absolute right-0 top-11 z-50 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-2xl">
                      <div className="flex items-center justify-between border-b border-[var(--border-default)] px-3 py-2">
                        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--brand-gold)]">
                          <Crown className="h-3.5 w-3.5" />
                          Masuk Sebagai User (Owner)
                        </div>
                        <button
                          type="button"
                          onClick={() => setOwnerSwitchOpen(false)}
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {activeMember?.role !== 'OWNER' && (
                        <div className="border-b border-[var(--divider-subtle)] bg-[var(--primary-tint)]/25 p-1.5">
                          <button
                            type="button"
                            disabled={switchingUser}
                            onClick={async () => {
                              setSwitchingUser(true);
                              await returnToOwner();
                              setSwitchingUser(false);
                              setOwnerSwitchOpen(false);
                            }}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#E5B339] px-3 py-1.5 text-xs font-extrabold text-[#101C28]"
                          >
                            <Crown className="h-3.5 w-3.5" />
                            Kembali ke Akun Owner
                          </button>
                        </div>
                      )}
                      <div className="max-h-72 divide-y divide-[var(--divider-subtle)] overflow-y-auto p-1">
                        {state.members.map((m) => {
                          const isCurrent = m.id === activeMember?.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={switchingUser || isCurrent}
                              onClick={() => void handleOwnerSwitch(m.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                                isCurrent
                                  ? 'bg-[var(--primary-tint)]/40 font-extrabold text-[var(--brand-gold)]'
                                  : 'hover:bg-[var(--surface-secondary)]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-bold">{m.displayName}</div>
                                <div className="truncate text-[10px] text-[var(--text-muted)]">
                                  {m.email} · {APP_ROLE_LABELS[m.role]}
                                </div>
                              </div>
                              <span className="shrink-0 rounded-md bg-[var(--surface-secondary)] px-1.5 py-0.5 text-[10px] font-bold">
                                {isCurrent ? 'Aktif' : 'Masuk'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {connectionStatus !== 'online' ? (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--error)]/40 bg-[var(--error-bg)] px-2 py-1 text-[11px] font-bold text-[var(--error)]">
                  <WifiOff className="h-3.5 w-3.5" />
                  {connectionStatus === 'offline' ? 'Offline' : 'Sinkron...'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void refreshFromServer(true)}
                  disabled={isSyncing}
                  className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1 text-[11px] font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
                  title="Sinkronkan pembaruan data order & tarif terbaru dari server"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[var(--success)] ${isSyncing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{isSyncing ? 'Menyinkron...' : 'Sinkron'}</span>
                </button>
              )}

              {/* In-App Notification Center Trigger */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="relative rounded-xl border border-[var(--border-default)] p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"
                  aria-label="Notifikasi produksi"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationCount > 0 && (
                    <span className="font-mono-num absolute -right-1.5 -top-1.5 rounded-full bg-[var(--error)] px-1.5 text-[10px] font-extrabold text-white">
                      {unreadNotificationCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-2xl sm:w-[360px]">
                    <div className="flex items-center justify-between border-b border-[var(--border-default)] px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold">Notifikasi</span>
                        {unreadNotificationCount > 0 && (
                          <span className="font-mono-num rounded-md bg-[var(--error-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--error)]">
                            {unreadNotificationCount} baru
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {unreadNotificationCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void markNotificationsRead()}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 py-0.5 text-[10px] font-semibold hover:bg-[var(--surface-secondary)]"
                          >
                            <CheckCheck className="h-3 w-3" />
                            Baca semua
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-secondary)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-80 divide-y divide-[var(--divider-subtle)] overflow-y-auto">
                      {myNotifications.length === 0 ? (
                        <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                          Belum ada notifikasi untuk akun ini.
                        </div>
                      ) : (
                        myNotifications.slice(0, 30).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleNotificationClick(n)}
                            className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left transition-colors hover:bg-[var(--surface-secondary)] ${
                              n.isRead ? 'opacity-65' : 'bg-[var(--primary-tint)]/30'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {!n.isRead && (
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--error)]" />
                                )}
                                <span className="truncate text-[11px] font-extrabold text-[var(--text-primary)]">
                                  {n.title}
                                </span>
                                <span className="shrink-0 rounded bg-[var(--surface-secondary)] px-1 py-px text-[9px] font-bold text-[var(--primary)]">
                                  {PRODUCTION_NOTIFICATION_LABELS[n.notificationType]}
                                </span>
                              </div>
                              <span className="font-mono-num shrink-0 text-[10px] text-[var(--text-muted)]">
                                {formatCompactNotificationTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-[11px] leading-snug text-[var(--text-secondary)]">
                              {n.message}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {isManager && currentScreen !== 'orders' && (
                <button
                  type="button"
                  onClick={() => navigate('orders')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-bold text-[var(--text-inverted)] hover:bg-[var(--primary-hover)]"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Order & POS</span>
                  <span className="sm:hidden">POS</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setAppearanceMode(
                    state.appearanceMode === 'dark' ? 'light' : state.appearanceMode === 'light' ? 'system' : 'dark'
                  )
                }
                className="rounded-xl border border-[var(--border-default)] p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] lg:hidden"
                aria-label="Ganti tema"
              >
                {state.appearanceMode === 'dark' ? (
                  <Moon className="h-4 w-4" />
                ) : state.appearanceMode === 'light' ? (
                  <Sun className="h-4 w-4" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
              </button>
            </div>
          </header>

          {isOwnerSession && activeMember?.role !== 'OWNER' && (
            <div className="no-print border-b border-[var(--brand-gold)]/35 bg-[var(--primary-tint)]/40 px-3 py-2 text-xs sm:px-6">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Crown className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
                  Mode Akses Owner aktif — Sedang masuk sebagai{' '}
                  <strong className="text-[var(--brand-gold)]">
                    {activeMember?.displayName} ({activeMember ? APP_ROLE_LABELS[activeMember.role] : ''})
                  </strong>
                </span>
                <button
                  type="button"
                  disabled={switchingUser}
                  onClick={() => void returnToOwner()}
                  className="rounded-lg bg-[#E5B339] px-3 py-1 text-[11px] font-extrabold text-[#101C28] hover:opacity-95"
                >
                  Kembali ke Owner
                </button>
              </div>
            </div>
          )}

          <main
            className={`mx-auto w-full max-w-7xl flex-1 px-2.5 pt-2.5 sm:px-4 sm:pt-4 lg:px-6 lg:pt-5 ${
              currentScreen === 'dashboard' ? 'pb-36 lg:pb-24' : 'pb-20 lg:pb-8'
            }`}
          >
            {currentScreen !== 'company_vision_mission' && (
              <ModuleSystemInfoBanner
                screenId={currentScreen}
                onOpenSystemArchitecture={() => navigate('system_architecture')}
              />
            )}
            {children}
          </main>

          <QuickAttendanceFab />

          <nav className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t border-[var(--border-default)] bg-[var(--surface-primary)]/95 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur-md lg:hidden">
            {primaryBottomTabs.map((tab) => {
              const active = tab.isMenuTrigger ? mobileDrawerOpen : currentScreen === tab.id;
              return (
                <button
                  key={tab.isMenuTrigger ? '__menu__' : tab.id}
                  type="button"
                  onClick={() => (tab.isMenuTrigger ? setMobileDrawerOpen(true) : navigate(tab.id))}
                  className={`relative flex min-h-[46px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors ${
                    active ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="rn-tab-indicator absolute top-0 h-0.5 w-8 rounded-full bg-[var(--primary)]"
                    />
                  )}
                  <div
                    className={`relative flex h-6 w-10 items-center justify-center rounded-full transition-colors ${
                      active ? 'rn-tab-icon-active bg-[var(--primary)]/12' : ''
                    }`}
                  >
                    {tab.icon}
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className="font-mono-num absolute -right-0.5 -top-1 rounded-full bg-[var(--brand-gold)] px-1 text-[9px] font-extrabold text-[#031827]">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="max-w-full truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
};
