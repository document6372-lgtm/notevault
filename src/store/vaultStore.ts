import { create } from 'zustand';
import { DriveClient } from '../lib/drive';
import {
  CardRecord,
  DriveQuota,
  LayoutMode,
  SortMode,
  StorageFolders,
  VaultRecord,
  ViewFilter,
} from '../types/vault';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

interface VaultState {
  drive: DriveClient | null;
  folders: StorageFolders | null;
  records: VaultRecord[];
  activeWorkspaceId: string | null;
  view: ViewFilter;
  query: string;
  layout: LayoutMode;
  sortMode: SortMode;
  selectedIds: Set<string>;
  draft: VaultRecord | null;
  hasUnsavedDraft: boolean;
  isOnline: boolean;
  busy: boolean;
  uploadProgress: number | null;
  status: string;
  quota: DriveQuota | null;
  darkMode: boolean;
  sidebarOpen: boolean;
  toasts: ToastMessage[];

  setAuth: (drive: DriveClient, folders: StorageFolders, records: VaultRecord[], quota: DriveQuota) => void;
  clearAuth: () => void;
  setRecords: (records: VaultRecord[]) => void;
  upsertRecord: (record: VaultRecord) => void;
  removeRecord: (id: string) => void;
  setActiveWorkspaceId: (id: string | null) => void;
  setView: (view: ViewFilter) => void;
  setQuery: (query: string) => void;
  setLayout: (layout: LayoutMode) => void;
  setSortMode: (mode: SortMode) => void;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  setDraft: (draft: VaultRecord | null, dirty?: boolean) => void;
  setIsOnline: (online: boolean) => void;
  setBusy: (busy: boolean) => void;
  setUploadProgress: (progress: number | null) => void;
  setStatus: (status: string) => void;
  setQuota: (quota: DriveQuota | null) => void;
  toggleDarkMode: () => void;
  setSidebarOpen: (open: boolean) => void;
  addToast: (type: ToastMessage['type'], message: string) => void;
  dismissToast: (id: string) => void;
}

export const useVaultStore = create<VaultState>((set) => ({
  drive: null,
  folders: null,
  records: [],
  activeWorkspaceId: null,
  view: 'all',
  query: '',
  layout: 'grid',
  sortMode: 'pinned-position',
  selectedIds: new Set(),
  draft: null,
  hasUnsavedDraft: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  busy: false,
  uploadProgress: null,
  status: 'Not connected',
  quota: null,
  darkMode: false,
  sidebarOpen: true,
  toasts: [],

  setAuth: (drive, folders, records, quota) => {
    const firstWorkspace = records.find((r) => r.kind === 'workspace' && !r.deleted);
    set({
      drive,
      folders,
      records,
      quota,
      activeWorkspaceId: firstWorkspace?.id ?? null,
      status: 'Connected to Google Drive',
    });
  },

  clearAuth: () =>
    set((state) => {
      state.drive?.clearToken();
      return {
        drive: null,
        folders: null,
        records: [],
        activeWorkspaceId: null,
        selectedIds: new Set(),
        draft: null,
        hasUnsavedDraft: false,
        quota: null,
        uploadProgress: null,
        status: 'Signed out',
      };
    }),

  setRecords: (records) => set({ records }),

  upsertRecord: (record) =>
    set((state) => ({
      records: [...state.records.filter((r) => r.id !== record.id), record],
    })),

  removeRecord: (id) =>
    set((state) => ({
      records: state.records.filter((r) => r.id !== id),
    })),

  setActiveWorkspaceId: (activeWorkspaceId) => set({ activeWorkspaceId, view: 'all', selectedIds: new Set() }),
  setView: (view) => set({ view, selectedIds: new Set() }),
  setQuery: (query) => set({ query }),
  setLayout: (layout) => set({ layout }),
  setSortMode: (sortMode) => set({ sortMode }),

  toggleSelect: (id) =>
    set((state) => {
      const next = new Set(state.selectedIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selectedIds: next };
    }),

  clearSelection: () => set({ selectedIds: new Set() }),

  setDraft: (draft, dirty = false) => set({ draft, hasUnsavedDraft: Boolean(draft && dirty) }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setBusy: (busy) => set({ busy }),
  setUploadProgress: (uploadProgress) => set({ uploadProgress }),
  setStatus: (status) => set({ status }),
  setQuota: (quota) => set({ quota }),
  toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),

  addToast: (type, message) =>
    set((state) => {
      const id = crypto.randomUUID();
      return {
        toasts: [...state.toasts.slice(-4), { id, type, message }],
      };
    }),

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));

export function getVisibleCards(
  records: VaultRecord[],
  activeWorkspaceId: string | null,
  view: ViewFilter
): CardRecord[] {
  return records.filter((r): r is CardRecord => {
    if (r.kind !== 'card') return false;
    if (activeWorkspaceId && r.workspaceId && r.workspaceId !== activeWorkspaceId) return false;

    if (view === 'trash') return r.deleted;
    if (r.deleted) return false;

    if (view === 'archive') return r.archived;
    if (r.archived) return false;

    if (view === 'all') return true;
    if (view === 'favorites') return r.favorite;
    if (view === 'inbox') return !r.sectionId;
    return r.sectionId === view;
  });
}
