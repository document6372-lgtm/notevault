import React, { useState } from 'react';
import { HardDrive, Trash2, X, AlertCircle } from 'lucide-react';
import { DriveQuota, VaultRecord } from '../types/vault';
import { DriveClient, DriveFileMeta } from '../lib/drive';
import { StorageFolders } from '../types/vault';

interface StorageDashboardModalProps {
  quota: DriveQuota | null;
  records: VaultRecord[];
  drive: DriveClient;
  folders: StorageFolders;
  onClose: () => void;
  onToast: (type: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

export const StorageDashboardModal: React.FC<StorageDashboardModalProps> = ({
  quota,
  records,
  drive,
  folders,
  onClose,
  onToast,
}) => {
  const [orphans, setOrphans] = useState<DriveFileMeta[] | null>(null);
  const [scanning, setScanning] = useState(false);

  const usageBytes = Number(quota?.usage ?? 0);
  const limitBytes = Number(quota?.limit ?? 15 * 1024 * 1024 * 1024);
  const percent = Math.min(100, Math.round((usageBytes / limitBytes) * 100));

  const cardCount = records.filter((r) => r.kind === 'card' && !r.deleted).length;
  const sectionCount = records.filter((r) => r.kind === 'section' && !r.deleted).length;
  const attachmentRefs = records
    .filter((r): r is Extract<VaultRecord, { kind: 'card' }> => r.kind === 'card')
    .flatMap((c) => c.attachments);

  const totalAttachmentBytes = attachmentRefs.reduce((acc, a) => acc + (a.size || 0), 0);

  const scanOrphans = async () => {
    setScanning(true);
    try {
      const refIds = new Set(attachmentRefs.map((a) => a.id));
      const found = await drive.listOrphanedAttachments(folders, refIds);
      setOrphans(found);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Failed to scan orphaned attachments');
    } finally {
      setScanning(false);
    }
  };

  const cleanupOrphans = async () => {
    if (!orphans?.length) return;
    setScanning(true);
    try {
      for (const f of orphans) {
        await drive.trashFile(f.id);
      }
      onToast('success', `Moved ${orphans.length} orphaned attachment(s) to Google Drive Trash.`);
      setOrphans([]);
    } catch (e) {
      onToast('error', e instanceof Error ? e.message : 'Cleanup failed');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-semibold">Storage & Quota Dashboard</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <div className="flex justify-between text-sm mb-1.5">
              <span className="font-medium">Google Account Storage (Shared)</span>
              <span className="text-slate-500">
                {(usageBytes / 1e9).toFixed(2)} GB / {(limitBytes / 1e9).toFixed(2)} GB ({percent}%)
              </span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
              <div
                className={`h-2.5 rounded-full ${
                  percent > 85 ? 'bg-rose-500' : percent > 65 ? 'bg-amber-500' : 'bg-indigo-600'
                }`}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              Shared across Google Drive, Gmail, and Google Photos.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xl font-bold text-indigo-600">{cardCount}</div>
              <div className="text-xs text-slate-500">Notes</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xl font-bold text-indigo-600">{sectionCount}</div>
              <div className="text-xs text-slate-500">Sections</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xl font-bold text-indigo-600">
                {(totalAttachmentBytes / (1024 * 1024)).toFixed(1)} MB
              </div>
              <div className="text-xs text-slate-500">Attachments</div>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-medium">Orphaned Attachment Cleanup</h3>
                <p className="text-xs text-slate-500">
                  Find uploaded files in Drive no longer referenced by any note.
                </p>
              </div>
              <button
                onClick={scanOrphans}
                disabled={scanning}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                {scanning ? 'Scanning...' : 'Scan Drive'}
              </button>
            </div>

            {orphans !== null && (
              <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs">
                {orphans.length === 0 ? (
                  <p className="text-emerald-600 dark:text-emerald-400">No orphaned attachments found.</p>
                ) : (
                  <div className="flex items-center justify-between">
                    <span>Found {orphans.length} unreferenced file(s).</span>
                    <button
                      onClick={cleanupOrphans}
                      disabled={scanning}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 text-white hover:bg-rose-700"
                    >
                      <Trash2 className="w-3 h-3" /> Move to Trash
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
