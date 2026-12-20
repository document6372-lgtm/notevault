import React, { useState } from 'react';
import {
  X,
  Upload,
  Pin,
  Archive,
  Star,
  Copy,
  Trash2,
  Link as LinkIcon,
  FileText,
  AlertTriangle,
} from 'lucide-react';
import { CardRecord, SectionRecord, VaultRecord } from '../types/vault';
import { canMoveSection } from '../lib/model';
import { extractUrls, safeUrl } from '../lib/security';
import { RichTextEditor } from './RichTextEditor';

const CARD_COLORS = [
  { id: 'default', label: 'Default', class: 'bg-white dark:bg-slate-900' },
  { id: 'indigo', label: 'Indigo', class: 'bg-indigo-50 dark:bg-indigo-950/40' },
  { id: 'emerald', label: 'Emerald', class: 'bg-emerald-50 dark:bg-emerald-950/40' },
  { id: 'amber', label: 'Amber', class: 'bg-amber-50 dark:bg-amber-950/40' },
  { id: 'rose', label: 'Rose', class: 'bg-rose-50 dark:bg-rose-950/40' },
  { id: 'sky', label: 'Sky', class: 'bg-sky-50 dark:bg-sky-950/40' },
];

interface NoteModalProps {
  draft: VaultRecord;
  sections: SectionRecord[];
  busy: boolean;
  uploadProgress: number | null;
  onChange: (updated: VaultRecord) => void;
  onSave: (record: VaultRecord, close?: boolean) => Promise<void>;
  onUploadFiles: (files: File[]) => Promise<void>;
  onDuplicate?: (card: CardRecord) => void;
  onClose: () => void;
}

export const NoteModal: React.FC<NoteModalProps> = ({
  draft,
  sections,
  busy,
  uploadProgress,
  onChange,
  onSave,
  onUploadFiles,
  onDuplicate,
  onClose,
}) => {
  const [dragOver, setDragOver] = useState(false);

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData.items);
    const files: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0 && draft.kind === 'card') {
      e.preventDefault();
      await onUploadFiles(files);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (draft.kind !== 'card') return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      await onUploadFiles(files);
    }
  };

  const handleAutoDetectUrls = () => {
    if (draft.kind !== 'card') return;
    const detected = extractUrls(`${draft.description}\n${draft.text}`);
    if (detected.length > 0) {
      const merged = Array.from(new Set([...draft.links, ...detected]));
      onChange({ ...draft, links: merged });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
      onPaste={handlePaste}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.kind === 'section' && !canMoveSection(sections, draft.id, draft.sectionId)) {
            return;
          }
          onSave(draft, true);
        }}
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {draft.kind === 'workspace'
              ? 'Workspace'
              : draft.kind === 'section'
              ? 'Section'
              : draft.driveId
              ? 'Edit Note'
              : 'New Note'}
          </h2>
          <div className="flex items-center gap-2">
            {draft.kind === 'card' && draft.driveId && onDuplicate && (
              <button
                type="button"
                onClick={() => onDuplicate(draft)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Duplicate note"
              >
                <Copy className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Title
            </label>
            <input
              type="text"
              value={draft.title}
              onChange={(e) => onChange({ ...draft, title: e.target.value })}
              placeholder={draft.kind === 'card' ? 'Note title...' : 'Name...'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={draft.description}
              onChange={(e) => onChange({ ...draft, description: e.target.value })}
              placeholder="Short summary or context..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {draft.kind !== 'workspace' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Section
                </label>
                <select
                  value={draft.sectionId || ''}
                  onChange={(e) => onChange({ ...draft, sectionId: e.target.value || null })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="">Root / Inbox</option>
                  {sections
                    .filter((s) => s.id !== draft.id && canMoveSection(sections, draft.id, s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title || 'Untitled section'}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Card Color
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {CARD_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onChange({ ...draft, color: c.id })}
                      className={`w-6 h-6 rounded-full border ${c.class} ${
                        draft.color === c.id
                          ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      title={c.label}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {draft.kind === 'card' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Rich Note Content (Markdown, Checklists, Code)
                </label>
                <RichTextEditor
                  html={draft.htmlContent || (draft.text ? `<p>${draft.text}</p>` : '')}
                  onChange={(htmlContent, text) =>
                    onChange({ ...draft, htmlContent, text })
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Links (one per line)
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoDetectUrls}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      <LinkIcon className="w-3 h-3" /> Detect URLs
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={draft.links.join('\n')}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        links: e.target.value.split('\n'),
                      })
                    }
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  {draft.links.some((l) => l.trim() && !safeUrl(l)) && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Invalid/unsafe URLs will be ignored.
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={draft.tags.join(', ')}
                    onChange={(e) =>
                      onChange({
                        ...draft,
                        tags: e.target.value
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="work, ideas, reference"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-xl p-4 text-center transition-colors ${
                  dragOver
                    ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              >
                <Upload className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                <p className="text-xs text-slate-600 dark:text-slate-400 mb-2">
                  Drag & drop files, paste images from clipboard, or{' '}
                  <label className="text-indigo-600 dark:text-indigo-400 font-medium cursor-pointer hover:underline">
                    browse
                    <input
                      type="file"
                      multiple
                      disabled={busy}
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          onUploadFiles(Array.from(e.target.files));
                        }
                      }}
                    />
                  </label>
                </p>
                {uploadProgress !== null && (
                  <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-1.5 mt-2 overflow-hidden">
                    <div
                      className="bg-indigo-600 h-1.5 transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                )}
                {draft.attachments.length > 0 && (
                  <div className="mt-3 space-y-1.5 text-left">
                    {draft.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span className="truncate">{att.name}</span>
                          <span className="text-slate-400">
                            ({(att.size / 1024).toFixed(1)} KB{att.compressed ? ', compressed' : ''})
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...draft,
                              attachments: draft.attachments.filter((x) => x.id !== att.id),
                            })
                          }
                          className="text-rose-500 hover:text-rose-600 ml-2"
                          title="Remove attachment reference"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.pinned}
                    onChange={(e) => onChange({ ...draft, pinned: e.target.checked })}
                    className="rounded text-indigo-600"
                  />
                  <Pin className="w-4 h-4 text-indigo-500" /> Pinned
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.favorite}
                    onChange={(e) => onChange({ ...draft, favorite: e.target.checked })}
                    className="rounded text-amber-500"
                  />
                  <Star className="w-4 h-4 text-amber-500" /> Favorite
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.archived}
                    onChange={(e) => onChange({ ...draft, archived: e.target.checked })}
                    className="rounded text-slate-500"
                  />
                  <Archive className="w-4 h-4 text-slate-500" /> Archived
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40">
          <span className="text-xs text-slate-500">
            {draft.updatedAt ? `Last updated: ${new Date(draft.updatedAt).toLocaleString()}` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save to Cloud'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
