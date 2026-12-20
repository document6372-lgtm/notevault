import { AttachmentRef, DriveQuota, StorageFolders, VaultRecord } from '../types/vault';
import { migrateRecord } from './model';

const DRIVE_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export class DriveError extends Error {
  status: number;
  isAuthError: boolean;
  isQuotaError: boolean;
  isRateLimit: boolean;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveError';
    this.status = status;
    this.isAuthError = status === 401;
    this.isQuotaError = status === 403 && message.toLowerCase().includes('quota');
    this.isRateLimit = status === 429;
  }
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  appProperties?: Record<string, string>;
  parents?: string[];
}

const SUBFOLDER_NAMES = [
  'workspaces',
  'sections',
  'cards',
  'attachments',
  'indexes',
  'versions',
  'backups',
] as const;

export class DriveClient {
  private token: string;
  private maxRetries = 3;

  constructor(token: string) {
    this.token = token;
  }

  public getToken(): string {
    return this.token;
  }

  public clearToken(): void {
    this.token = '';
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async request(url: string, options: RequestInit = {}, attempt = 0): Promise<Response> {
    if (!this.token) {
      throw new DriveError(401, 'Not signed in. Please connect Google Drive.');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...options.headers,
        },
      });
    } catch (err) {
      if (attempt < this.maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, attempt) + Math.random() * 300, 8000);
        await this.sleep(delay);
        return this.request(url, options, attempt + 1);
      }
      throw new DriveError(0, 'Network error communicating with Google Drive. Check your connection.');
    }

    if (response.status === 429 || (response.status >= 500 && response.status < 600)) {
      if (attempt < this.maxRetries) {
        const retryAfter = response.headers.get('Retry-After');
        const delay = retryAfter
          ? Number(retryAfter) * 1000
          : Math.min(1000 * Math.pow(2, attempt) + Math.random() * 400, 10000);
        await this.sleep(delay);
        return this.request(url, options, attempt + 1);
      }
    }

    if (!response.ok) {
      let detail = response.statusText;
      try {
        const body = await response.json();
        detail = body?.error?.message || detail;
      } catch {
        // ignore JSON parse failure
      }

      if (response.status === 401) {
        throw new DriveError(401, 'Session expired. Please sign in again.');
      }
      if (response.status === 403) {
        throw new DriveError(403, `Drive permission or quota error: ${detail}`);
      }
      if (response.status === 429) {
        throw new DriveError(429, 'Google Drive rate limit reached. Please retry shortly.');
      }
      throw new DriveError(response.status, `Drive ${response.status}: ${detail}`);
    }

    return response;
  }

  async list(q: string): Promise<DriveFileMeta[]> {
    const files: DriveFileMeta[] = [];
    let pageToken: string | undefined;

    do {
      const params = new URLSearchParams({
        q,
        fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,appProperties,size,parents)',
        pageSize: '1000',
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await this.request(`${DRIVE_BASE}/files?${params.toString()}`);
      const data = await res.json();
      if (Array.isArray(data.files)) {
        files.push(...data.files);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    return files;
  }

  private async ensureFolder(
    name: string,
    parentId?: string,
    appProperties?: Record<string, string>
  ): Promise<string> {
    const parentClause = parentId ? `'${parentId}' in parents and ` : '';
    const propClause = appProperties
      ? Object.entries(appProperties)
          .map(([k, v]) => `appProperties has { key='${k}' and value='${v}' }`)
          .join(' and ')
      : `name = '${name}'`;

    const existing = await this.list(
      `${parentClause}trashed = false and mimeType = 'application/vnd.google-apps.folder' and ${propClause}`
    );

    if (existing.length > 1 && !parentId) {
      throw new DriveError(409, 'Multiple NoteVault root folders found in Google Drive. Please resolve duplicates.');
    }
    if (existing.length >= 1) {
      return existing[0].id;
    }

    const res = await this.request(`${DRIVE_BASE}/files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
        ...(appProperties ? { appProperties } : {}),
      }),
    });
    const created = await res.json();
    return created.id;
  }

  async ensureStorageStructure(): Promise<StorageFolders> {
    const rootId = await this.ensureFolder('NoteVault', undefined, { notevault: 'root-v1' });

    const [
      workspacesId,
      sectionsId,
      cardsId,
      attachmentsId,
      indexesId,
      versionsId,
      backupsId,
    ] = await Promise.all(
      SUBFOLDER_NAMES.map((folderName) =>
        this.ensureFolder(folderName, rootId, { notevaultFolder: folderName })
      )
    );

    return {
      rootId,
      workspacesId,
      sectionsId,
      cardsId,
      attachmentsId,
      indexesId,
      versionsId,
      backupsId,
    };
  }

  private getFolderForKind(folders: StorageFolders, kind: VaultRecord['kind']): string {
    switch (kind) {
      case 'workspace':
        return folders.workspacesId;
      case 'section':
        return folders.sectionsId;
      case 'card':
      default:
        return folders.cardsId;
    }
  }

  async listAllRecords(folders: StorageFolders): Promise<DriveFileMeta[]> {
    const parentIds = [folders.workspacesId, folders.sectionsId, folders.cardsId, folders.rootId];
    const results = await Promise.all(
      parentIds.map((pid) =>
        this.list(`'${pid}' in parents and trashed = false and appProperties has { key='kind' and value='record' }`)
      )
    );
    const seen = new Set<string>();
    const merged: DriveFileMeta[] = [];
    for (const list of results) {
      for (const f of list) {
        if (!seen.has(f.id)) {
          seen.add(f.id);
          merged.push(f);
        }
      }
    }
    return merged;
  }

  async loadAllRecords(folders: StorageFolders): Promise<VaultRecord[]> {
    const files = await this.listAllRecords(folders);
    const records: VaultRecord[] = [];
    const batchSize = 8;

    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      const loaded = await Promise.all(
        batch.map(async (f) => {
          try {
            const raw = await this.readJson(f.id);
            const migrated = migrateRecord(raw);
            if (!migrated) return null;
            return {
              ...migrated,
              driveId: f.id,
              modifiedTime: f.modifiedTime,
            };
          } catch {
            return null;
          }
        })
      );
      for (const item of loaded) {
        if (item) records.push(item);
      }
    }

    return records;
  }

  async readJson(fileId: string): Promise<unknown> {
    const res = await this.request(`${DRIVE_BASE}/files/${fileId}?alt=media`);
    return res.json();
  }

  async writeRecord(
    folders: StorageFolders,
    record: VaultRecord,
    existingDriveId?: string
  ): Promise<{ id: string; modifiedTime: string }> {
    const targetFolder = this.getFolderForKind(folders, record.kind);
    const metadata: Record<string, unknown> = {
      name: `${record.id}.json`,
      mimeType: 'application/json',
      appProperties: {
        kind: 'record',
        recordKind: record.kind,
        schemaVersion: String(record.schemaVersion),
      },
      ...(!existingDriveId ? { parents: [targetFolder] } : {}),
    };

    const { driveId: _d, modifiedTime: _m, ...cleanRecord } = record;
    const boundary = crypto.randomUUID();
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(cleanRecord)}\r\n--${boundary}--\r\n`,
    ]);

    const res = await this.request(
      `${DRIVE_UPLOAD}/files${existingDriveId ? '/' + existingDriveId : ''}?uploadType=multipart&fields=id,modifiedTime`,
      {
        method: existingDriveId ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );

    return res.json();
  }

  async findDuplicateAttachment(
    folders: StorageFolders,
    sha256: string
  ): Promise<AttachmentRef | null> {
    const files = await this.list(
      `'${folders.attachmentsId}' in parents and trashed = false and appProperties has { key='sha256' and value='${sha256}' }`
    );
    if (files.length === 0) return null;
    const f = files[0];
    return {
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: Number(f.size ?? 0),
      sha256,
    };
  }

  async uploadAttachment(
    folders: StorageFolders,
    file: File,
    sha256?: string,
    compressed?: boolean,
    onProgress?: (percent: number) => void
  ): Promise<AttachmentRef> {
    if (sha256) {
      const existing = await this.findDuplicateAttachment(folders, sha256);
      if (existing) {
        onProgress?.(100);
        return existing;
      }
    }

    const initRes = await this.request(
      `${DRIVE_UPLOAD}/files?uploadType=resumable&fields=id,name,size,mimeType`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Upload-Content-Type': file.type || 'application/octet-stream',
          'X-Upload-Content-Length': String(file.size),
        },
        body: JSON.stringify({
          name: file.name,
          parents: [folders.attachmentsId],
          appProperties: {
            kind: 'attachment',
            ...(sha256 ? { sha256 } : {}),
          },
        }),
      }
    );

    const location = initRes.headers.get('Location');
    if (!location) {
      throw new DriveError(500, 'Upload session unavailable from Google Drive.');
    }

    const uploaded = await new Promise<{ id: string; name: string; size?: string; mimeType?: string }>(
      (resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', location);
        xhr.setRequestHeader('Authorization', `Bearer ${this.token}`);
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable && onProgress) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch {
              reject(new DriveError(500, 'Invalid JSON response from Drive upload.'));
            }
          } else {
            reject(new DriveError(xhr.status, `Upload failed with status ${xhr.status}`));
          }
        };

        xhr.onerror = () => reject(new DriveError(0, 'Network error during file upload.'));
        xhr.send(file);
      }
    );

    return {
      id: uploaded.id,
      name: uploaded.name,
      mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
      size: Number(uploaded.size ?? file.size),
      sha256,
      compressed,
      createdAt: new Date().toISOString(),
    };
  }

  async downloadBlob(fileId: string): Promise<Blob> {
    const res = await this.request(`${DRIVE_BASE}/files/${fileId}?alt=media`);
    return res.blob();
  }

  async getMetadata(fileId: string): Promise<{ id: string; modifiedTime: string }> {
    const res = await this.request(`${DRIVE_BASE}/files/${fileId}?fields=id,modifiedTime`);
    return res.json();
  }

  async getQuota(): Promise<DriveQuota> {
    const res = await this.request(`${DRIVE_BASE}/about?fields=storageQuota`);
    const data = await res.json();
    return data.storageQuota ?? {};
  }

  async listOrphanedAttachments(
    folders: StorageFolders,
    referencedIds: Set<string>
  ): Promise<DriveFileMeta[]> {
    const allAttachments = await this.list(
      `'${folders.attachmentsId}' in parents and trashed = false and appProperties has { key='kind' and value='attachment' }`
    );
    return allAttachments.filter((f) => !referencedIds.has(f.id));
  }

  async trashFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_BASE}/files/${fileId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.request(`${DRIVE_BASE}/files/${fileId}`, {
      method: 'DELETE',
    });
  }
}
