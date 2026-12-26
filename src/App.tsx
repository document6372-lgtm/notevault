import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Search,
  Plus,
  LogOut,
  RefreshCw,
  Sun,
  Moon,
  LayoutGrid,
  List,
  Columns3,
  Image as ImageIcon,
  Star,
  Pin,
  Trash2,
  RotateCcw,
  FolderPlus,
  HardDrive,
  Menu,
  X,
  WifiOff,
  CheckSquare,
  Folder,
  Inbox,
  Archive,
  ExternalLink,
  FileText,
  Eye,
  Copy,
  Download,
} from 'lucide-react';
import { DriveClient, DriveError } from './lib/drive';
import {
  buildSearchIndex,
  canMoveSection,
  duplicateCard,
  makeCard,
  makeSection,
  makeWorkspace,
  matchesRecord,
  sortCards,
} from './lib/model';
import { compressImage, computeFileHash, safeUrl, sanitizeHtml, validateFile } from './lib/security';
import { getVisibleCards, useVaultStore } from './store/vaultStore';
import { AttachmentRef, CardRecord, LayoutMode, SectionRecord, SortMode, VaultRecord } from './types/vault';
import { NoteModal } from './components/NoteModal';
import { StorageDashboardModal } from './components/StorageDashboardModal';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (res: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
          revoke: (token: string, cb: () => void) => void;
        };
      };
    };
  }
}

const COLOR_MAP: Record<string, string> = {
  default: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800',
  indigo: 'bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-900',
  emerald: 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900',
  amber: 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900',
  rose: 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900',
  sky: 'bg-sky-50/80 dark:bg-sky-950/30 border-sky-200 dark:border-sky-900',
};

export function App() {
  const {
    drive,
    folders,
    records,
    activeWorkspaceId,
    view,
    query,
    layout,
    sortMode,
    selectedIds,
    draft,
    hasUnsavedDraft,
    isOnline,
    busy,
    uploadProgress,
    status,
    quota,
    darkMode,
    sidebarOpen,
    toasts,
    setAuth,
    clearAuth,
    setRecords,
    upsertRecord,
    removeRecord,
    setActiveWorkspaceId,
    setView,
    setQuery,
    setLayout,
    setSortMode,
    toggleSelect,
    clearSelection,
    setDraft,
    setIsOnline,
    setBusy,
    setUploadProgress,
    setStatus,
    setQuota,
    toggleDarkMode,
    setSidebarOpen,
    addToast,
    dismissToast,
  } = useVaultStore();

  const [preview, setPreview] = useState<{ url: string; type: string; name: string } | null>(null);
  const [viewCard, setViewCard] = useState<CardRecord | null>(null);
  const [showStorage, setShowStorage] = useState(false);
  const [bulkMoveTarget, setBulkMoveTarget] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const saveLock = useRef(false);
  const authGen = useRef(0);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      addToast('warning', 'You are offline. Unsaved changes may be lost if you close the browser.');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [setIsOnline, addToast]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedDraft) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedDraft]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key.toLowerCase() === 'n' &&
        !draft &&
        drive &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        const sectionId = sections.some((s) => s.id === view) ? view : null;
        setDraft(makeCard(sectionId, activeWorkspaceId), false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const workspaces = useMemo(
    () => records.filter((r) => r.kind === 'workspace' && !r.deleted),
    [records]
  );

  const sections = useMemo(
    () =>
      records.filter(
        (r): r is SectionRecord =>
          r.kind === 'section' &&
          !r.deleted &&
          (!activeWorkspaceId || !r.workspaceId || r.workspaceId === activeWorkspaceId)
      ),
    [records, activeWorkspaceId]
  );

  const sectionNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of sections) m.set(s.id, s.title);
    return m;
  }, [sections]);

  const searchIndex = useMemo(() => buildSearchIndex(records), [records]);

  const visibleCards = useMemo(() => {
    const base = getVisibleCards(records, activeWorkspaceId, view);
    if (!query.trim()) return sortCards(base, sortMode);

    const miniHits = new Set(searchIndex.search(query).map((r) => r.id));
    const filtered = base.filter(
      (c) => miniHits.has(c.id) || matchesRecord(c, query, sectionNameMap)
    );
    return sortCards(filtered, sortMode);
  }, [records, activeWorkspaceId, view, query, sortMode, searchIndex, sectionNameMap]);

  const connectDrive = (prompt?: string) => {
    if (!clientId || clientId.includes('your-client-id')) {
      setStatus('Configure VITE_GOOGLE_CLIENT_ID in .env first.');
      addToast('error', 'Missing VITE_GOOGLE_CLIENT_ID in .env');
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      setStatus('Google Identity Services script is still loading...');
      return;
    }

    const gen = ++authGen.current;
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: async (res) => {
          if (res.error || !res.access_token) {
            setStatus(res.error || 'Authorization cancelled');
            addToast('error', res.error || 'Google authorization failed');
            return;
          }
          setBusy(true);
          setStatus('Connecting to Google Drive...');
          try {
            const client = new DriveClient(res.access_token);
            const driveFolders = await client.ensureStorageStructure();
            const [loadedRecords, driveQuota] = await Promise.all([
              client.loadAllRecords(driveFolders),
              client.getQuota(),
            ]);
            if (gen !== authGen.current) return;
            setAuth(client, driveFolders, loadedRecords, driveQuota);
            addToast('success', 'Connected to Google Drive');
          } catch (e) {
            const msg = e instanceof Error ? e.message : 'Failed to connect';
            setStatus(msg);
            addToast('error', msg);
          } finally {
            setBusy(false);
          }
        },
      })
      .requestAccessToken(prompt ? { prompt } : undefined);
  };

  const handleLogout = () => {
    authGen.current++;
    if (drive?.getToken()) {
      window.google?.accounts?.oauth2?.revoke(drive.getToken(), () => {});
    }
    clearAuth();
    addToast('info', 'Signed out and cleared in-memory session');
  };

  const handleRefresh = async () => {
    if (!drive || !folders || busy) return;
    setBusy(true);
    setStatus('Refreshing from Google Drive...');
    try {
      const [loaded, q] = await Promise.all([
        drive.loadAllRecords(folders),
        drive.getQuota(),
      ]);
      setRecords(loaded);
      setQuota(q);
      setStatus('Synced with Google Drive');
      addToast('success', 'Refreshed from Google Drive');
    } catch (e) {
      if (e instanceof DriveError && e.isAuthError) {
        addToast('warning', 'Session expired. Please sign in again.');
      } else {
        addToast('error', e instanceof Error ? e.message : 'Refresh failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRecord = async (record: VaultRecord, close = true) => {
    if (!drive || !folders || saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    setStatus('Saving to Google Drive...');

    try {
      if (record.driveId) {
        const remote = await drive.getMetadata(record.driveId);
        if (remote.modifiedTime && record.modifiedTime && remote.modifiedTime !== record.modifiedTime) {
          throw new Error(
            'Conflict detected: this record was modified on another device. Copy your changes, refresh, and reapply.'
          );
        }
      }

      const updated: VaultRecord = {
        ...record,
        version: record.version + 1,
        updatedAt: new Date().toISOString(),
      };

      const res = await drive.writeRecord(folders, updated, record.driveId);
      const saved: VaultRecord = {
        ...updated,
        driveId: res.id,
        modifiedTime: res.modifiedTime,
      };

      upsertRecord(saved);
      if (close) setDraft(null, false);
      setStatus('Saved to Google Drive');
      addToast('success', 'Saved to Google Drive');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Save failed';
      setStatus(msg);
      addToast('error', msg);
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    if (!drive || !folders || !draft || draft.kind !== 'card' || saveLock.current) return;
    saveLock.current = true;
    setBusy(true);

    try {
      const uploadedRefs: AttachmentRef[] = [];
      for (const rawFile of files) {
        const validation = validateFile(rawFile);
        if (!validation.valid) {
          addToast('error', validation.error || 'Invalid file');
          continue;
        }
        if (validation.warning) {
          addToast('warning', validation.warning);
        }

        const { file: processedFile, compressed } = await compressImage(rawFile);
        const sha256 = await computeFileHash(processedFile);
        setStatus(`Uploading ${processedFile.name}...`);
        setUploadProgress(0);

        const ref = await drive.uploadAttachment(
          folders,
          processedFile,
          sha256,
          compressed,
          (pct) => setUploadProgress(pct)
        );
        uploadedRefs.push(ref);
      }

      if (uploadedRefs.length > 0) {
        setDraft(
          {
            ...draft,
            attachments: [...draft.attachments, ...uploadedRefs],
          },
          true
        );
        addToast('success', `Uploaded ${uploadedRefs.length} file(s). Click Save to link them.`);
      }
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploadProgress(null);
      saveLock.current = false;
      setBusy(false);
      setStatus('Ready');
    }
  };

  const openAttachment = async (att: AttachmentRef) => {
    if (!drive) return;
    setBusy(true);
    try {
      const blob = await drive.downloadBlob(att.id);
      const url = URL.createObjectURL(blob);
      setPreview({ url, type: att.mimeType, name: att.name });
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Failed to load attachment');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkMove = async () => {
    if (!selectedIds.size) return;
    const targetSectionId = bulkMoveTarget || null;
    const targets = visibleCards.filter((c) => selectedIds.has(c.id));
    for (const card of targets) {
      await handleSaveRecord({ ...card, sectionId: targetSectionId }, false);
    }
    clearSelection();
  };

  const handleBulkTrash = async () => {
    if (!selectedIds.size) return;
    const targets = visibleCards.filter((c) => selectedIds.has(c.id));
    for (const card of targets) {
      await handleSaveRecord({ ...card, deleted: true }, false);
    }
    clearSelection();
  };

  const handleDeleteForever = async (card: CardRecord) => {
    if (!drive || busy) return;
    if (!confirm(`Permanently delete "${card.title || 'Untitled'}" and its unshared attachments from Google Drive? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    try {
      if (card.driveId) {
        await drive.deleteFile(card.driveId);
      }
      // Delete attachments that are not referenced by any other card
      const otherAttachmentIds = new Set(
        records
          .filter((r): r is CardRecord => r.kind === 'card' && r.id !== card.id)
          .flatMap((c) => c.attachments.map((a) => a.id))
      );
      for (const att of card.attachments) {
        if (!otherAttachmentIds.has(att.id)) {
          await drive.deleteFile(att.id);
        }
      }
      removeRecord(card.id);
      addToast('success', 'Note and its attachments permanently deleted from Google Drive');
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const renderSectionTree = (parentId: string | null = null, seen = new Set<string>()) => {
    return sections
      .filter((s) => s.sectionId === parentId && !seen.has(s.id))
      .map((s) => (
        <div key={s.id} className="pl-2">
          <div
            className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm cursor-pointer transition-colors ${
              view === s.id
                ? 'bg-indigo-600 text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
            onClick={() => setView(s.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const draggedId = e.dataTransfer.getData('text/plain');
              const dragged = records.find((r) => r.id === draggedId);
              if (dragged && dragged.kind !== 'workspace' && canMoveSection(sections, dragged.id, s.id)) {
                handleSaveRecord({ ...dragged, sectionId: s.id }, false);
              }
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <Folder className="w-4 h-4 shrink-0" />
              <span className="truncate">{s.title || 'Untitled section'}</span>
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDraft({ ...s }, false);
              }}
              className="opacity-0 group-hover:opacity-100 text-xs px-1.5 py-0.5 rounded hover:bg-black/10"
              title="Edit section"
            >
              ⋯
            </button>
          </div>
          {renderSectionTree(s.id, new Set([...seen, s.id]))}
        </div>
      ));
  };

  const layoutClasses: Record<LayoutMode, string> = {
    grid: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4',
    list: 'flex flex-col gap-3',
    masonry: 'columns-1 sm:columns-2 lg:columns-3 xl:columns-4 gap-4 space-y-4',
    gallery: 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4',
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {!isOnline && (
        <div className="bg-amber-500 text-slate-950 text-xs font-medium px-4 py-1.5 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          Offline mode: Google Drive is unreachable. Unsaved changes may be lost when the browser closes.
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {drive && (
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Toggle sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
            <Cloud className="w-5 h-5 text-indigo-600" />
            <span>NoteVault</span>
          </div>
        </div>

        {drive && (
          <div className="flex-1 max-w-xl relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, notes, tags, links, attachments... (Ctrl+K)"
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            onClick={toggleDarkMode}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Toggle theme"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {drive ? (
            <button
              onClick={handleLogout}
              disabled={busy}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          ) : (
            <button
              onClick={() => connectDrive()}
              disabled={busy}
              className="px-4 py-1.5 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
            >
              Connect Google Drive
            </button>
          )}
        </div>
      </header>

      {!drive ? (
        <main className="flex-1 flex flex-col items-center justify-center px-4 text-center">
          <div className="max-w-lg space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 text-indigo-600 flex items-center justify-center mx-auto">
              <Cloud className="w-8 h-8" />
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              Your personal knowledge vault, stored in your Google Drive.
            </h1>
            <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">
              Rich notes, checklists, code snippets, links, and media. Zero permanent local storage,
              zero third-party servers, and strict <code className="text-xs bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 rounded">drive.file</code> privacy.
            </p>
            <button
              onClick={() => connectDrive()}
              disabled={busy}
              className="px-6 py-3 rounded-xl text-base font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg shadow-indigo-600/20"
            >
              Connect Google Drive
            </button>
            <p className="text-xs text-slate-500">{status}</p>
          </div>
        </main>
      ) : (
        <div className="flex-1 flex overflow-hidden">
          {sidebarOpen && (
            <aside className="w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col gap-3 overflow-y-auto">
              <div className="flex items-center justify-between gap-1">
                <select
                  value={activeWorkspaceId || ''}
                  onChange={(e) => setActiveWorkspaceId(e.target.value || null)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium"
                >
                  <option value="">All Workspaces</option>
                  {workspaces.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title || 'Workspace'}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setDraft(makeWorkspace('New Workspace'), false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="New workspace"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <nav className="space-y-1">
                {[
                  { id: 'all', label: 'All Notes', icon: FileText },
                  { id: 'inbox', label: 'Quick Inbox', icon: Inbox },
                  { id: 'favorites', label: 'Favorites', icon: Star },
                  { id: 'archive', label: 'Archive', icon: Archive },
                  { id: 'trash', label: 'Trash', icon: Trash2 },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setView(id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      view === id
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {label}
                  </button>
                ))}
              </nav>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 flex-1">
                <div className="flex items-center justify-between px-2 mb-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Sections
                  </span>
                  <button
                    onClick={() =>
                      setDraft(
                        makeSection(
                          sections.some((s) => s.id === view) ? view : null,
                          activeWorkspaceId
                        ),
                        false
                      )
                    }
                    className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                    title="New section"
                  >
                    <FolderPlus className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-0.5">{renderSectionTree()}</div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                <button
                  onClick={() => setShowStorage(true)}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  <span className="flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-indigo-500" />
                    Storage
                  </span>
                  <span className="text-slate-500">
                    {quota?.usage ? `${(Number(quota.usage) / 1e9).toFixed(2)} GB` : '—'}
                  </span>
                </button>
                <button
                  onClick={handleRefresh}
                  disabled={busy || hasUnsavedDraft}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Refresh Cloud
                </button>
              </div>
            </aside>
          )}

          <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold capitalize">
                  {sectionNameMap.get(view) || view}
                </h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {visibleCards.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as SortMode)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="pinned-position">Pinned & Manual</option>
                  <option value="updated-desc">Recently Updated</option>
                  <option value="created-desc">Recently Created</option>
                  <option value="title-asc">Title A–Z</option>
                </select>

                <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                  {(
                    [
                      ['grid', LayoutGrid, 'Grid'],
                      ['list', List, 'List'],
                      ['masonry', Columns3, 'Masonry'],
                      ['gallery', ImageIcon, 'Gallery'],
                    ] as const
                  ).map(([mode, Icon, label]) => (
                    <button
                      key={mode}
                      onClick={() => setLayout(mode)}
                      className={`p-1.5 rounded-md ${
                        layout === mode
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                      title={label}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  ))}
                </div>

                <button
                  onClick={() =>
                    setDraft(
                      makeCard(
                        sections.some((s) => s.id === view) ? view : null,
                        activeWorkspaceId
                      ),
                      false
                    )
                  }
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  <Plus className="w-4 h-4" /> Quick Note
                </button>
              </div>
            </div>

            {selectedIds.size > 0 && (
              <div className="mb-4 p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-indigo-600" />
                  {selectedIds.size} selected
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={bulkMoveTarget}
                    onChange={(e) => setBulkMoveTarget(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="">Move to Inbox...</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title || 'Untitled'}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleBulkMove}
                    className="px-3 py-1 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    Move
                  </button>
                  <button
                    onClick={handleBulkTrash}
                    className="px-3 py-1 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                  >
                    Trash
                  </button>
                  <button
                    onClick={clearSelection}
                    className="px-2 py-1 text-xs text-slate-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {visibleCards.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-2xl">
                <p className="text-slate-500 mb-3">No notes in this view yet.</p>
                <button
                  onClick={() =>
                    setDraft(
                      makeCard(
                        sections.some((s) => s.id === view) ? view : null,
                        activeWorkspaceId
                      ),
                      false
                    )
                  }
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Create your first note
                </button>
              </div>
            ) : (
              <div className={layoutClasses[layout]}>
                {visibleCards.map((card: CardRecord) => (
                  <article
                    key={card.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', card.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const draggedId = e.dataTransfer.getData('text/plain');
                      const dragged = records.find((r) => r.id === draggedId);
                      if (dragged && dragged.kind === 'card' && dragged.id !== card.id) {
                        handleSaveRecord(
                          { ...dragged, sectionId: card.sectionId, position: card.position - 0.01 },
                          false
                        );
                      }
                    }}
                    className={`break-inside-avoid rounded-xl border p-4 shadow-xs hover:shadow-md transition-shadow flex flex-col gap-2.5 ${
                      COLOR_MAP[card.color] || COLOR_MAP.default
                    } ${selectedIds.has(card.id) ? 'ring-2 ring-indigo-500' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(card.id)}
                          onChange={() => toggleSelect(card.id)}
                          className="rounded text-indigo-600"
                        />
                        <h3 className="font-semibold text-base truncate">
                          {card.title || 'Untitled'}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {card.pinned && <Pin className="w-3.5 h-3.5 text-indigo-500" />}
                        <button
                          onClick={() =>
                            handleSaveRecord({ ...card, favorite: !card.favorite }, false)
                          }
                          className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5"
                          title="Toggle favorite"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              card.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {card.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {card.description}
                      </p>
                    )}

                    {card.text && (
                      <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap line-clamp-4">
                        {card.text}
                      </p>
                    )}

                    {card.links.length > 0 && (
                      <div className="flex flex-col gap-1">
                        {card.links.slice(0, 3).map((l, idx) => {
                          const valid = safeUrl(l);
                          return valid ? (
                            <a
                              key={idx}
                              href={valid}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 truncate"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">{valid}</span>
                            </a>
                          ) : null;
                        })}
                      </div>
                    )}

                    {card.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {card.attachments.map((att) => (
                          <button
                            key={att.id}
                            onClick={() => openAttachment(att)}
                            className="text-xs px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1 max-w-full"
                          >
                            <FileText className="w-3 h-3 text-indigo-500 shrink-0" />
                            <span className="truncate">{att.name}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {card.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {card.tags.map((tag) => (
                          <span
                            key={tag}
                            className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 mt-auto border-t border-slate-200/60 dark:border-slate-800/60 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => setViewCard(card)}
                          className="font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                        <button
                          onClick={() => setDraft({ ...card }, false)}
                          className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Edit
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() =>
                            handleSaveRecord({ ...card, deleted: !card.deleted }, false)
                          }
                          className="text-slate-500 hover:text-rose-600 flex items-center gap-1"
                        >
                          {card.deleted ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> Restore
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-3.5 h-3.5" /> Trash
                            </>
                          )}
                        </button>
                        {card.deleted && (
                          <button
                            onClick={() => handleDeleteForever(card)}
                            className="text-rose-600 hover:text-rose-700 font-medium flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Delete forever
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </main>
        </div>
      )}

      <footer className="border-t border-slate-200 dark:border-slate-800 px-4 py-1.5 text-xs text-slate-500 flex items-center justify-between bg-white dark:bg-slate-900">
        <span role="status">{status}</span>
        <span>Google Drive-only storage · Zero permanent local data</span>
      </footer>

      {viewCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold truncate">{viewCard.title || 'Untitled'}</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const content = [viewCard.title, viewCard.description, viewCard.text]
                      .filter(Boolean)
                      .join('\n\n');
                    try {
                      await navigator.clipboard.writeText(content);
                      addToast('success', 'Copied note text to clipboard');
                    } catch {
                      addToast('error', 'Failed to copy text');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Text
                </button>
                <button
                  onClick={() => {
                    const target = viewCard;
                    setViewCard(null);
                    setDraft({ ...target }, false);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Edit
                </button>
                <button
                  onClick={() => setViewCard(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              {viewCard.description && (
                <p className="text-sm text-slate-600 dark:text-slate-400">{viewCard.description}</p>
              )}
              {viewCard.text ? (
                <div className="space-y-1.5">
                  {viewCard.text
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean)
                    .map((line, idx) => {
                      const colonIdx = line.indexOf(':');
                      const isUrl = safeUrl(line) !== null;
                      const copyValue =
                        !isUrl && colonIdx > 0 && colonIdx < line.length - 1
                          ? line.slice(colonIdx + 1).trim()
                          : line;
                      const validLineUrl = safeUrl(line);

                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 text-sm"
                        >
                          {validLineUrl ? (
                            <a
                              href={validLineUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-indigo-600 dark:text-indigo-400 hover:underline truncate flex items-center gap-1.5"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{validLineUrl}</span>
                            </a>
                          ) : (
                            <span className="break-all">{line}</span>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(copyValue);
                                addToast('success', 'Copied to clipboard');
                              } catch {
                                addToast('error', 'Failed to copy');
                              }
                            }}
                            className="shrink-0 px-2 py-1 rounded text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1"
                            title={`Copy "${copyValue}"`}
                          >
                            <Copy className="w-3 h-3" /> Copy
                          </button>
                        </div>
                      );
                    })}
                </div>
              ) : (
                viewCard.htmlContent && (
                  <div
                    className="prose prose-sm dark:prose-invert max-w-none"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewCard.htmlContent) }}
                  />
                )
              )}
              {viewCard.links.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-slate-400 uppercase">Links</div>
                  {viewCard.links.map((l, i) => {
                    const valid = safeUrl(l);
                    return valid ? (
                      <div
                        key={i}
                        className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
                      >
                        <a
                          href={valid}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1.5 truncate"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{valid}</span>
                        </a>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(valid);
                              addToast('success', 'Link copied');
                            } catch {
                              addToast('error', 'Failed to copy');
                            }
                          }}
                          className="shrink-0 px-2 py-1 rounded text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                      </div>
                    ) : null;
                  })}
                </div>
              )}
              {viewCard.attachments.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-400 uppercase">Attachments</div>
                  <div className="flex flex-wrap gap-2">
                    {viewCard.attachments.map((att) => (
                      <button
                        key={att.id}
                        onClick={() => openAttachment(att)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-indigo-500" />
                        {att.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {viewCard.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {viewCard.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex justify-between">
              <span>Created: {new Date(viewCard.createdAt).toLocaleString()}</span>
              <span>Updated: {new Date(viewCard.updatedAt).toLocaleString()}</span>
            </div>
          </div>
        </div>
      )}

      {draft && (
        <NoteModal
          draft={draft}
          sections={sections}
          busy={busy}
          uploadProgress={uploadProgress}
          onChange={(updated) => setDraft(updated, true)}
          onSave={handleSaveRecord}
          onUploadFiles={handleUploadFiles}
          onDuplicate={(card) => {
            const copy = duplicateCard(card);
            setDraft(copy, true);
            addToast('info', 'Created duplicate draft. Click Save to Cloud to store it.');
          }}
          onClose={() => {
            if (!hasUnsavedDraft || confirm('Discard unsaved changes?')) {
              setDraft(null, false);
            }
          }}
        />
      )}

      {showStorage && drive && folders && (
        <StorageDashboardModal
          quota={quota}
          records={records}
          drive={drive}
          folders={folders}
          onClose={() => setShowStorage(false)}
          onToast={addToast}
        />
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-semibold truncate">{preview.name}</h3>
              <div className="flex items-center gap-2">
                <a
                  href={preview.url}
                  download={preview.name}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <button
                  onClick={() => setPreview(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex-1 overflow-auto flex items-center justify-center">
              {preview.type.startsWith('image/') && preview.type !== 'image/svg+xml' ? (
                <img src={preview.url} alt={preview.name} className="max-h-[75vh] rounded-lg" />
              ) : preview.type.startsWith('video/') ? (
                <video controls src={preview.url} className="max-h-[75vh] rounded-lg" />
              ) : preview.type.startsWith('audio/') ? (
                <audio controls src={preview.url} className="w-full" />
              ) : preview.type === 'application/pdf' ? (
                <iframe src={preview.url} title={preview.name} className="w-full h-[75vh] rounded-lg" />
              ) : (
                <div className="text-center space-y-3">
                  <p className="text-sm text-slate-500">
                    Inline preview is not available for this file type ({preview.type}).
                  </p>
                  <a
                    href={preview.url}
                    download={preview.name}
                    className="inline-block px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
                  >
                    Download File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="fixed bottom-10 right-4 z-50 flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2.5 rounded-xl shadow-lg text-sm flex items-center justify-between gap-3 border ${
              t.type === 'error'
                ? 'bg-rose-600 text-white border-rose-700'
                : t.type === 'warning'
                ? 'bg-amber-500 text-slate-950 border-amber-600'
                : t.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-slate-800 text-white border-slate-700'
            }`}
          >
            <span>{t.message}</span>
            <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
export default App;
