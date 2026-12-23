import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Link2,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PaginationBar } from '../components/SharedComponents';
import { useReShoes } from '../store/ReShoesContext';
import type {
  AppRole,
  SopDocumentCategory,
  SopDriveFileType,
  SopLibraryDocument,
} from '../types/models';
import {
  parseAndValidateGoogleDriveUrl,
  SOP_CATEGORY_LABELS,
  SOP_DRIVE_TYPE_LABELS,
  SOP_TARGET_ROLE_LABELS,
} from '../utils/googleDriveSop';
import { uploadSopFileToGoogleDrive } from '../services/googleWorkspace';

const CATEGORY_ORDER: SopDocumentCategory[] = [
  'OPERASIONAL',
  'QC_KUALITAS',
  'KASIR_POS',
  'LAYANAN_PELANGGAN',
  'KEUANGAN_ADMIN',
  'UMUM_K3',
];

const SPECIFIC_ROLES: AppRole[] = ['OWNER', 'ADMIN', 'QC_INSPECTOR', 'TECHNICIAN'];

function formatDateTimeId(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('id-ID');
  }
}

function formatTargetRolesLabel(roles: Array<AppRole | 'ALL'>): string {
  if (!roles || roles.length === 0 || roles.includes('ALL')) {
    return SOP_TARGET_ROLE_LABELS.ALL;
  }
  return roles.map((r) => SOP_TARGET_ROLE_LABELS[r] || r).join(', ');
}

function DriveTypeIcon({ type, className = 'h-4 w-4' }: { type: SopDriveFileType; className?: string }) {
  switch (type) {
    case 'GOOGLE_SHEETS':
      return <FileSpreadsheet className={className} />;
    case 'GOOGLE_SLIDES':
      return <Presentation className={className} />;
    case 'DRIVE_FOLDER':
      return <FolderOpen className={className} />;
    case 'GOOGLE_DOCS':
    case 'DRIVE_FILE':
    default:
      return <FileText className={className} />;
  }
}

interface SopFormState {
  id?: string;
  code: string;
  title: string;
  category: SopDocumentCategory;
  targetRoles: Array<AppRole | 'ALL'>;
  version: string;
  summary: string;
  driveUrl: string;
  fileName: string;
  mimeType: string;
}

function createEmptyFormState(): SopFormState {
  return {
    code: '',
    title: '',
    category: 'OPERASIONAL',
    targetRoles: ['ALL'],
    version: 'v1.0',
    summary: '',
    driveUrl: '',
    fileName: '',
    mimeType: '',
  };
}

export const SopLibraryScreen: React.FC = () => {
  const { state, activeMember, saveSopDocument, deleteSopDocument, showToast } = useReShoes();

  const documents = useMemo<SopLibraryDocument[]>(() => {
    const raw = state.sopDocuments ?? [];
    return [...raw].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
  }, [state.sopDocuments]);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SopDocumentCategory | 'ALL'>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'MY_ROLE' | AppRole>('ALL');
  const [docPage, setDocPage] = useState(1);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add/Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [driveInputMode, setDriveInputMode] = useState<'LINK' | 'UPLOAD'>('LINK');
  const [form, setForm] = useState<SopFormState>(createEmptyFormState);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<SopLibraryDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const myRole = activeMember?.role;
    return documents.filter((doc) => {
      if (categoryFilter !== 'ALL' && doc.category !== categoryFilter) {
        return false;
      }
      if (roleFilter === 'MY_ROLE' && myRole) {
        const applies = doc.targetRoles.includes('ALL') || doc.targetRoles.includes(myRole);
        if (!applies) return false;
      } else if (roleFilter !== 'ALL' && roleFilter !== 'MY_ROLE') {
        const applies = doc.targetRoles.includes('ALL') || doc.targetRoles.includes(roleFilter);
        if (!applies) return false;
      }
      if (!q) return true;
      const haystack = [
        doc.title,
        doc.code,
        doc.summary,
        doc.fileName ?? '',
        doc.createdByName,
        doc.updatedByName,
        SOP_CATEGORY_LABELS[doc.category] ?? doc.category,
        SOP_DRIVE_TYPE_LABELS[doc.driveFileType] ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [documents, searchQuery, categoryFilter, roleFilter, activeMember?.role]);

  const selectedDoc = useMemo(
    () => filteredDocuments.find((d) => d.id === selectedDocId) ?? filteredDocuments[0] ?? null,
    [filteredDocuments, selectedDocId]
  );

  // Defense-in-depth validation for iframe src & external links
  const verifiedSelectedDrive = useMemo(() => {
    if (!selectedDoc) return null;
    const check = parseAndValidateGoogleDriveUrl(selectedDoc.driveUrl);
    return check.valid ? check : null;
  }, [selectedDoc]);

  const liveUrlCheck = useMemo(() => {
    if (!form.driveUrl.trim()) return null;
    return parseAndValidateGoogleDriveUrl(form.driveUrl);
  }, [form.driveUrl]);

  const summaryStats = useMemo(() => {
    const activeCategories = new Set(documents.map((d) => d.category)).size;
    const myRole = activeMember?.role;
    const relevantForMe = myRole
      ? documents.filter((d) => d.targetRoles.includes('ALL') || d.targetRoles.includes(myRole)).length
      : documents.length;
    return {
      total: documents.length,
      activeCategories,
      relevantForMe,
    };
  }, [documents, activeMember?.role]);

  const openCreateModal = () => {
    setForm(createEmptyFormState());
    setDriveInputMode('LINK');
    setFormError(null);
    setUploadNotice(null);
    setModalOpen(true);
  };

  const openEditModal = (doc: SopLibraryDocument) => {
    setForm({
      id: doc.id,
      code: doc.code,
      title: doc.title,
      category: doc.category,
      targetRoles: doc.targetRoles.length > 0 ? [...doc.targetRoles] : ['ALL'],
      version: doc.version || 'v1.0',
      summary: doc.summary || '',
      driveUrl: doc.driveUrl,
      fileName: doc.fileName || '',
      mimeType: doc.mimeType || '',
    });
    setDriveInputMode('LINK');
    setFormError(null);
    setUploadNotice(null);
    setModalOpen(true);
  };

  const toggleTargetRole = (role: AppRole | 'ALL') => {
    setForm((prev) => {
      if (role === 'ALL') {
        return { ...prev, targetRoles: ['ALL'] };
      }
      const withoutAll = prev.targetRoles.filter((r): r is AppRole => r !== 'ALL');
      const exists = withoutAll.includes(role);
      const next = exists ? withoutAll.filter((r) => r !== role) : [...withoutAll, role];
      if (next.length === 0 || next.length === SPECIFIC_ROLES.length) {
        return { ...prev, targetRoles: ['ALL'] };
      }
      return { ...prev, targetRoles: next };
    });
  };

  const handleUploadToGoogleDrive = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setUploadNotice(null);
    setUploadingDrive(true);
    try {
      const uploaded = await uploadSopFileToGoogleDrive(file, form.title.trim() || undefined);
      const suggestedTitle =
        form.title.trim() ||
        file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setForm((prev) => ({
        ...prev,
        title: prev.title.trim() ? prev.title : suggestedTitle,
        driveUrl: uploaded.webViewLink,
        fileName: uploaded.name,
        mimeType: uploaded.mimeType,
      }));
      setUploadNotice(
        uploaded.sharedPublicReadable
          ? `File "${uploaded.name}" berhasil diunggah ke Google Drive dan siap dibaca semua role.`
          : `File "${uploaded.name}" berhasil diunggah ke Google Drive. Pastikan izin berbagi di Drive disetel ke Viewer agar semua role bisa membuka.`
      );
      showToast('File SOP berhasil diunggah ke Google Drive.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah file ke Google Drive.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingDrive(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const title = form.title.trim();
    if (title.length < 3) {
      setFormError('Judul SOP wajib diisi minimal 3 karakter.');
      return;
    }

    const parsedDrive = parseAndValidateGoogleDriveUrl(form.driveUrl);
    if (!parsedDrive.valid) {
      setFormError(parsedDrive.error || 'Link Google Drive tidak valid.');
      return;
    }

    setSaving(true);
    try {
      const res = await saveSopDocument({
        id: form.id,
        code: form.code.trim() || undefined,
        title,
        category: form.category,
        targetRoles: form.targetRoles.length > 0 ? form.targetRoles : ['ALL'],
        version: form.version.trim() || 'v1.0',
        summary: form.summary.trim(),
        driveUrl: parsedDrive.canonicalUrl,
        fileName: form.fileName.trim() || null,
        mimeType: form.mimeType.trim() || null,
      });
      if (!res.ok) {
        setFormError(res.error || 'Gagal menyimpan dokumen SOP.');
        return;
      }
      if (res.document?.id) {
        setSelectedDocId(res.document.id);
        setPreviewNonce((n) => n + 1);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await deleteSopDocument(deleteTarget.id);
      if (res.ok) {
        setDeleteTarget(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyLink = async (doc: SopLibraryDocument) => {
    try {
      await navigator.clipboard.writeText(doc.driveUrl);
      setCopiedId(doc.id);
      showToast('Link Google Drive SOP disalin ke clipboard.', 'info');
      setTimeout(() => {
        setCopiedId((prev) => (prev === doc.id ? null : prev));
      }, 2000);
    } catch {
      showToast('Tidak dapat menyalin otomatis. Gunakan tombol Buka di Google Drive.', 'warning');
    }
  };

  const docPageSize = 5;
  const docTotalPages = Math.max(1, Math.ceil(filteredDocuments.length / docPageSize));
  const safeDocPage = Math.min(Math.max(1, docPage), docTotalPages);
  const pagedDocuments = filteredDocuments.slice(
    (safeDocPage - 1) * docPageSize,
    safeDocPage * docPageSize
  );

  return (
    <div className="space-y-3">
      {/* Header Bar */}
      <div className="flex flex-col gap-2.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            <BookOpen className="h-3.5 w-3.5 text-[var(--brand-gold)]" />
            <span>Dokumen Standar Operasional · Semua Role</span>
          </div>
          <h1 className="mt-0.5 text-lg font-bold tracking-tight text-[var(--text-primary)] sm:text-xl">
            SOP Perusahaan (Google Drive)
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Pusat dokumen SOP berbasis Google Drive untuk seluruh tim (Owner, Admin, QC Inspector, dan Teknisi).
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{summaryStats.total}</strong> Dokumen SOP
            </span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{summaryStats.activeCategories}</strong> Kategori Aktif
            </span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>
              <strong className="font-semibold text-[var(--text-primary)]">{summaryStats.relevantForMe}</strong> Berlaku untuk Role Anda
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] transition hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          <span>Tambah SOP</span>
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setDocPage(1);
              }}
              placeholder="Cari judul SOP, kode (mis. SOP-OPS-01), kategori, ringkasan, atau penyusun..."
              className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] py-2 pl-9 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDocPage(1);
                }}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sop-role-filter" className="shrink-0 text-xs font-medium text-[var(--text-secondary)]">
              Target Role:
            </label>
            <select
              id="sop-role-filter"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as 'ALL' | 'MY_ROLE' | AppRole);
                setDocPage(1);
              }}
              className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
            >
              <option value="ALL">Semua Dokumen</option>
              <option value="MY_ROLE">Relevan untuk Role Saya</option>
              <option value="OWNER">Owner</option>
              <option value="ADMIN">Admin / Kasir</option>
              <option value="QC_INSPECTOR">QC Inspector</option>
              <option value="TECHNICIAN">Teknisi</option>
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-default)] pt-2.5">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('ALL');
              setDocPage(1);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              categoryFilter === 'ALL'
                ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Semua ({documents.length})
          </button>
          {CATEGORY_ORDER.map((cat) => {
            const count = documents.filter((d) => d.category === cat).length;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setDocPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition tabular-nums ${
                  active
                    ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {SOP_CATEGORY_LABELS[cat]} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Master-Detail Workspace */}
      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-secondary)] text-[var(--text-secondary)]">
            <BookOpen className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-[var(--text-primary)]">
            {documents.length === 0 ? 'Belum Ada Dokumen SOP Tersimpan' : 'Tidak Ada SOP yang Cocok dengan Filter'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
            {documents.length === 0
              ? 'Mulai bangun perpustakaan SOP ReShoes dengan menempelkan tautan Google Drive, Google Docs, Google Sheets, atau mengunggah file PDF/DOCX langsung ke Google Drive.'
              : 'Coba ubah kata kunci pencarian atau pilih kategori lain untuk melihat dokumen SOP yang tersedia.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {documents.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-bold text-[var(--text-inverted)] transition hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah SOP Pertama</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('ALL');
                  setRoleFilter('ALL');
                  setDocPage(1);
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
          {/* Left Panel: Document Directory */}
          <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] px-4 py-2.5">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                Daftar Dokumen SOP
              </span>
              <span className="text-[11px] font-medium text-[var(--text-tertiary)] tabular-nums">
                {filteredDocuments.length} dokumen
              </span>
            </div>

            <div className="divide-y divide-[var(--border-default)]">
              {pagedDocuments.map((doc) => {
                const isSelected = selectedDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setSelectedDocId(doc.id);
                      setPreviewNonce(0);
                    }}
                    className={`block w-full px-4 py-3 text-left transition ${
                      isSelected
                        ? 'bg-[var(--surface-secondary)]'
                        : 'bg-transparent hover:bg-[var(--surface-secondary)]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={`mt-0.5 shrink-0 ${
                            isSelected ? 'text-[var(--primary)]' : 'text-[var(--text-tertiary)]'
                          }`}
                        >
                          <DriveTypeIcon type={doc.driveFileType} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`line-clamp-2 text-xs leading-snug sm:text-sm ${
                              isSelected
                                ? 'font-bold text-[var(--text-primary)]'
                                : 'font-semibold text-[var(--text-primary)]'
                            }`}
                          >
                            {doc.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                            <span className="font-semibold text-[var(--text-primary)]">{doc.code}</span>
                            <span className="text-[var(--text-tertiary)]">·</span>
                            <span>{SOP_CATEGORY_LABELS[doc.category] ?? doc.category}</span>
                            <span className="text-[var(--text-tertiary)]">·</span>
                            <span>{doc.version}</span>
                          </div>
                          {doc.summary && (
                            <p className="mt-1 line-clamp-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                              {doc.summary}
                            </p>
                          )}
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-[var(--text-tertiary)]">
                            <span>{formatTargetRolesLabel(doc.targetRoles)}</span>
                            <span>·</span>
                            <span>Diperbarui {doc.updatedByName}</span>
                            <span>·</span>
                            <span className="tabular-nums">{formatDateTimeId(doc.updatedAt)}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <PaginationBar
              className="rounded-none border-x-0 border-b-0 border-t border-[var(--border-default)]"
              currentPage={safeDocPage}
              totalItems={filteredDocuments.length}
              pageSize={docPageSize}
              onPageChange={setDocPage}
              itemLabel="dokumen"
            />
          </div>

          {/* Right Panel: Inline Google Drive Reader & Details */}
          {selectedDoc && (
            <div className="overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
              {/* Document Header & Actions */}
              <div className="border-b border-[var(--border-default)] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)] tabular-nums">
                      <span className="font-bold text-[var(--text-primary)]">{selectedDoc.code}</span>
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <span>{SOP_CATEGORY_LABELS[selectedDoc.category] ?? selectedDoc.category}</span>
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <span>Versi {selectedDoc.version}</span>
                      <span className="text-[var(--text-tertiary)]">·</span>
                      <span>{SOP_DRIVE_TYPE_LABELS[selectedDoc.driveFileType]}</span>
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold leading-snug text-[var(--text-primary)]">
                      {selectedDoc.title}
                    </h2>
                    {selectedDoc.summary && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {selectedDoc.summary}
                      </p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-tertiary)]">
                      <span>
                        Target pembaca:{' '}
                        <strong className="font-semibold text-[var(--text-secondary)]">
                          {formatTargetRolesLabel(selectedDoc.targetRoles)}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Dibuat oleh {selectedDoc.createdByName}
                      </span>
                      <span>·</span>
                      <span className="tabular-nums">
                        Terakhir diubah {selectedDoc.updatedByName} ({formatDateTimeId(selectedDoc.updatedAt)})
                      </span>
                      {selectedDoc.fileName && (
                        <>
                          <span>·</span>
                          <span className="truncate max-w-[260px]" title={selectedDoc.fileName}>
                            File: {selectedDoc.fileName}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {verifiedSelectedDrive && (
                    <a
                      href={verifiedSelectedDrive.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3.5 py-2 text-xs font-bold text-[var(--text-inverted)] transition hover:opacity-90"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Buka di Google Drive</span>
                    </a>
                  )}

                  {verifiedSelectedDrive && selectedDoc.driveFileType !== 'DRIVE_FOLDER' && (
                    <a
                      href={verifiedSelectedDrive.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:opacity-90"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Unduh</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopyLink(selectedDoc)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-secondary)]"
                  >
                    {copiedId === selectedDoc.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreviewNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-secondary)]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Muat Ulang Pratinjau</span>
                  </button>

                  <div className="flex items-center gap-2 sm:ml-auto">
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedDoc)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--surface-secondary)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit Judul / File</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(selectedDoc)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 px-3 py-2 text-xs font-semibold text-[var(--error)] transition hover:bg-[var(--error)]/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Embedded Google Drive Viewer */}
              <div className="bg-[var(--surface-secondary)]">
                {verifiedSelectedDrive ? (
                  <iframe
                    key={`${selectedDoc.id}-${previewNonce}`}
                    src={verifiedSelectedDrive.previewUrl}
                    title={`Pratinjau SOP: ${selectedDoc.title}`}
                    referrerPolicy="no-referrer"
                    allow="autoplay"
                    className="h-[440px] w-full border-0 lg:h-[500px]"
                  />
                ) : (
                  <div className="flex h-[320px] flex-col items-center justify-center p-6 text-center">
                    <p className="text-sm font-semibold text-[var(--error)]">
                      Tautan Google Drive untuk dokumen ini tidak valid atau rusak.
                    </p>
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedDoc)}
                      className="mt-3 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)]"
                    >
                      Perbaiki Tautan SOP
                    </button>
                  </div>
                )}
              </div>

              <div className="border-t border-[var(--border-default)] bg-[var(--surface-primary)] px-5 py-3 text-[11px] leading-relaxed text-[var(--text-tertiary)]">
                Tips akses Google Drive: Jika area pratinjau meminta login atau menampilkan pesan izin terbatas, pastikan setelan berbagi file di Google Drive adalah{' '}
                <strong className="font-semibold text-[var(--text-secondary)]">
                  Siapa saja yang memiliki link (Pelihat / Viewer)
                </strong>{' '}
                atau klik tombol <strong className="font-semibold text-[var(--text-secondary)]">Buka di Google Drive</strong> di atas.
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit SOP Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sop-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] px-5 py-4">
              <div>
                <h2 id="sop-modal-title" className="text-base font-bold text-[var(--text-primary)]">
                  {form.id ? 'Edit Dokumen SOP' : 'Tambah Dokumen SOP Baru'}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Dokumen SOP yang disimpan langsung dapat dibaca oleh seluruh tim di semua perangkat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="rounded-lg p-1.5 text-[var(--text-tertiary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)]"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4 p-5">
              {formError && (
                <div className="rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--error)]">
                  {formError}
                </div>
              )}

              {/* Title */}
              <div>
                <label htmlFor="sop-title" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Judul SOP <span className="text-[var(--error)]">*</span>
                </label>
                <input
                  id="sop-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Contoh: SOP Deep Cleaning Sepatu Suede & Nubuck"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              {/* Code, Category, Version */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="sop-code" className="block text-xs font-semibold text-[var(--text-primary)]">
                    Kode SOP <span className="font-normal text-[var(--text-tertiary)]">(Opsional)</span>
                  </label>
                  <input
                    id="sop-code"
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm((prev) => ({ ...prev, code: e.target.value }))}
                    placeholder="Otomatis: SOP-OPS-01"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sop-category" className="block text-xs font-semibold text-[var(--text-primary)]">
                    Kategori
                  </label>
                  <select
                    id="sop-category"
                    value={form.category}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, category: e.target.value as SopDocumentCategory }))
                    }
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    {CATEGORY_ORDER.map((cat) => (
                      <option key={cat} value={cat}>
                        {SOP_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sop-version" className="block text-xs font-semibold text-[var(--text-primary)]">
                    Versi Dokumen
                  </label>
                  <input
                    id="sop-version"
                    type="text"
                    value={form.version}
                    onChange={(e) => setForm((prev) => ({ ...prev, version: e.target.value }))}
                    placeholder="v1.0"
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Target Roles */}
              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Target Role Pembaca
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--text-tertiary)]">
                  Semua user tetap dapat membaca SOP ini; penanda role memudahkan penyaringan sesuai divisi kerja.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => toggleTargetRole('ALL')}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      form.targetRoles.includes('ALL')
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                        : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Semua Role
                  </button>
                  {SPECIFIC_ROLES.map((role) => {
                    const checked = !form.targetRoles.includes('ALL') && form.targetRoles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleTargetRole(role)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          checked
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--text-inverted)]'
                            : 'border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {SOP_TARGET_ROLE_LABELS[role]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Google Drive Attachment Source */}
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    File SOP Berbasis Google Drive <span className="text-[var(--error)]">*</span>
                  </span>
                  <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-0.5">
                    <button
                      type="button"
                      onClick={() => setDriveInputMode('LINK')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                        driveInputMode === 'LINK'
                          ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Tempel Link Drive</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDriveInputMode('UPLOAD')}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                        driveInputMode === 'UPLOAD'
                          ? 'bg-[var(--primary)] text-[var(--text-inverted)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload ke Google Drive</span>
                    </button>
                  </div>
                </div>

                {driveInputMode === 'UPLOAD' && (
                  <div className="mt-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-primary)] p-4 text-center">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.png,.jpg,.jpeg"
                      onChange={handleUploadToGoogleDrive}
                      disabled={uploadingDrive}
                      className="hidden"
                      id="sop-gdrive-file-upload"
                    />
                    <label
                      htmlFor="sop-gdrive-file-upload"
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] transition hover:opacity-90 ${
                        uploadingDrive ? 'pointer-events-none opacity-60' : ''
                      }`}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>{uploadingDrive ? 'Mengunggah ke Google Drive...' : 'Pilih File untuk Diunggah ke Drive'}</span>
                    </label>
                    <p className="mt-2 text-[11px] text-[var(--text-tertiary)]">
                      Mendukung PDF, DOCX, XLSX, PPTX, TXT, atau gambar hingga 25 MB. File diunggah ke Google Drive akun Anda dan tautannya otomatis terisi di bawah.
                    </p>
                    {uploadNotice && (
                      <p className="mt-2 text-xs font-medium text-[var(--success)]">{uploadNotice}</p>
                    )}
                  </div>
                )}

                <div className="mt-3">
                  <label htmlFor="sop-drive-url" className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Tautan Google Drive / Google Docs / Sheets / Slides / Folder
                  </label>
                  <input
                    id="sop-drive-url"
                    type="url"
                    required
                    value={form.driveUrl}
                    onChange={(e) => setForm((prev) => ({ ...prev, driveUrl: e.target.value }))}
                    placeholder="https://drive.google.com/file/d/.../view atau https://docs.google.com/document/d/.../edit"
                    className="mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
                  />

                  {liveUrlCheck && (
                    <div
                      className={`mt-1.5 text-[11px] font-medium ${
                        liveUrlCheck.valid ? 'text-[var(--success)]' : 'text-[var(--error)]'
                      }`}
                    >
                      {liveUrlCheck.valid
                        ? `Terverifikasi: ${SOP_DRIVE_TYPE_LABELS[liveUrlCheck.driveFileType]} (ID: ${liveUrlCheck.driveFileId})`
                        : liveUrlCheck.error}
                    </div>
                  )}
                </div>
              </div>

              {/* Summary */}
              <div>
                <label htmlFor="sop-summary" className="block text-xs font-semibold text-[var(--text-primary)]">
                  Ringkasan / Catatan SOP <span className="font-normal text-[var(--text-tertiary)]">(Opsional)</span>
                </label>
                <textarea
                  id="sop-summary"
                  rows={3}
                  value={form.summary}
                  onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                  placeholder="Tuliskan ringkasan singkat tujuan SOP, poin kritis, atau perubahan terbaru pada versi ini..."
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--primary)] focus:outline-none"
                />
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-end gap-2 border-t border-[var(--border-default)] pt-4">
                <button
                  type="button"
                  disabled={saving || uploadingDrive}
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingDrive}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--text-inverted)] transition hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : form.id ? 'Simpan Perubahan' : 'Simpan SOP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sop-delete-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-5 shadow-xl">
            <h3 id="sop-delete-title" className="text-base font-bold text-[var(--text-primary)]">
              Hapus Dokumen SOP?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              Anda akan menghapus entri SOP{' '}
              <strong className="font-semibold text-[var(--text-primary)]">
                {deleteTarget.code} — {deleteTarget.title}
              </strong>{' '}
              dari perpustakaan SOP ReShoes. File asli di Google Drive Anda tetap aman dan tidak ikut terhapus.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--error)] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleting ? 'Menghapus...' : 'Hapus SOP'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
