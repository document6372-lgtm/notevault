import { z } from 'zod';

export const CURRENT_SCHEMA_VERSION = 2;

export const AttachmentRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string().default('application/octet-stream'),
  size: z.number().nonnegative().default(0),
  sha256: z.string().optional(),
  compressed: z.boolean().optional(),
  createdAt: z.string().optional(),
});

export type AttachmentRef = z.infer<typeof AttachmentRefSchema>;

export const ChecklistItemSchema = z.object({
  id: z.string(),
  text: z.string(),
  checked: z.boolean().default(false),
});

export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const ContentBlockSchema = z.object({
  id: z.string(),
  type: z.enum(['text', 'checklist', 'code', 'link', 'attachment']),
  content: z.string().default(''),
  language: z.string().optional(),
  items: z.array(ChecklistItemSchema).optional(),
  attachmentId: z.string().optional(),
  url: z.string().optional(),
});

export type ContentBlock = z.infer<typeof ContentBlockSchema>;

export const BaseRecordSchema = z.object({
  id: z.string(),
  schemaVersion: z.number().int().default(CURRENT_SCHEMA_VERSION),
  title: z.string().default(''),
  description: z.string().default(''),
  color: z.string().default('default'),
  icon: z.string().default('file-text'),
  position: z.number().default(() => Date.now()),
  deleted: z.boolean().default(false),
  version: z.number().int().nonnegative().default(0),
  createdAt: z.string().default(() => new Date().toISOString()),
  updatedAt: z.string().default(() => new Date().toISOString()),
  driveId: z.string().optional(),
  modifiedTime: z.string().optional(),
});

export const WorkspaceRecordSchema = BaseRecordSchema.extend({
  kind: z.literal('workspace'),
});

export type WorkspaceRecord = z.infer<typeof WorkspaceRecordSchema>;

export const SectionRecordSchema = BaseRecordSchema.extend({
  kind: z.literal('section'),
  workspaceId: z.string().nullable().default(null),
  sectionId: z.string().nullable().default(null),
});

export type SectionRecord = z.infer<typeof SectionRecordSchema>;

export const CardRecordSchema = BaseRecordSchema.extend({
  kind: z.literal('card'),
  workspaceId: z.string().nullable().default(null),
  sectionId: z.string().nullable().default(null),
  text: z.string().default(''),
  htmlContent: z.string().default(''),
  blocks: z.array(ContentBlockSchema).default([]),
  links: z.array(z.string()).default([]),
  attachments: z.array(AttachmentRefSchema).default([]),
  tags: z.array(z.string()).default([]),
  favorite: z.boolean().default(false),
  pinned: z.boolean().default(false),
  archived: z.boolean().default(false),
});

export type CardRecord = z.infer<typeof CardRecordSchema>;

export const VaultRecordSchema = z.discriminatedUnion('kind', [
  WorkspaceRecordSchema,
  SectionRecordSchema,
  CardRecordSchema,
]);

export type VaultRecord = z.infer<typeof VaultRecordSchema>;

export type ViewFilter = 'all' | 'inbox' | 'favorites' | 'archive' | 'trash' | string;
export type LayoutMode = 'grid' | 'list' | 'masonry' | 'gallery';
export type SortMode = 'pinned-position' | 'updated-desc' | 'created-desc' | 'title-asc';

export interface DriveQuota {
  limit?: string;
  usage?: string;
  usageInDrive?: string;
  usageInDriveTrash?: string;
}

export interface StorageFolders {
  rootId: string;
  workspacesId: string;
  sectionsId: string;
  cardsId: string;
  attachmentsId: string;
  indexesId: string;
  versionsId: string;
  backupsId: string;
}
