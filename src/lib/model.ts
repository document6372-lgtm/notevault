import MiniSearch from 'minisearch';
import {
  CURRENT_SCHEMA_VERSION,
  CardRecord,
  SectionRecord,
  SortMode,
  VaultRecord,
  VaultRecordSchema,
  WorkspaceRecord,
} from '../types/vault';

export function makeWorkspace(title = 'Personal Vault'): WorkspaceRecord {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    kind: 'workspace',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title,
    description: '',
    color: 'default',
    icon: 'folder',
    position: Date.now(),
    deleted: false,
    version: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function makeSection(
  sectionId: string | null = null,
  workspaceId: string | null = null,
  title = ''
): SectionRecord {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    kind: 'section',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title,
    description: '',
    color: 'default',
    icon: 'folder',
    workspaceId,
    sectionId,
    position: Date.now(),
    deleted: false,
    version: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function makeCard(
  sectionId: string | null = null,
  workspaceId: string | null = null
): CardRecord {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    kind: 'card',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    title: '',
    description: '',
    text: '',
    htmlContent: '',
    blocks: [],
    links: [],
    attachments: [],
    tags: [],
    color: 'default',
    icon: 'file-text',
    workspaceId,
    sectionId,
    position: Date.now(),
    favorite: false,
    pinned: false,
    archived: false,
    deleted: false,
    version: 0,
    createdAt: now,
    updatedAt: now,
  };
}

export function duplicateCard(source: CardRecord): CardRecord {
  const now = new Date().toISOString();
  return {
    ...source,
    id: crypto.randomUUID(),
    title: source.title ? `${source.title} (Copy)` : 'Untitled (Copy)',
    position: Date.now(),
    pinned: false,
    version: 0,
    createdAt: now,
    updatedAt: now,
    driveId: undefined,
    modifiedTime: undefined,
  };
}

export function canMoveSection(
  records: Pick<SectionRecord, 'id' | 'sectionId'>[],
  id: string,
  targetParentId: string | null
): boolean {
  const seen = new Set<string>([id]);
  let current = targetParentId;
  while (current) {
    if (seen.has(current)) return false;
    seen.add(current);
    const parent = records.find((r) => r.id === current);
    current = parent?.sectionId ?? null;
  }
  return true;
}

export function matchesRecord(
  record: VaultRecord,
  query: string,
  sectionNameMap?: Map<string, string>
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  if (record.kind === 'card') {
    const sectionName = record.sectionId ? sectionNameMap?.get(record.sectionId) ?? '' : '';
    const haystack = [
      record.title,
      record.description,
      record.text,
      sectionName,
      ...(record.tags ?? []),
      ...(record.links ?? []),
      ...(record.attachments ?? []).map((a) => a.name),
      ...(record.blocks ?? []).map((b) => b.content),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  return `${record.title} ${record.description}`.toLowerCase().includes(q);
}

export function buildSearchIndex(records: VaultRecord[]): MiniSearch {
  const sectionMap = new Map<string, string>();
  for (const r of records) {
    if (r.kind === 'section') sectionMap.set(r.id, r.title);
  }

  const miniSearch = new MiniSearch({
    fields: ['title', 'description', 'text', 'tagsText', 'linksText', 'attachmentsText', 'sectionName'],
    storeFields: ['id', 'kind'],
    searchOptions: {
      boost: { title: 3, tagsText: 2, description: 1.5 },
      fuzzy: 0.2,
      prefix: true,
    },
  });

  const docs = records
    .filter((r) => !r.deleted)
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      description: r.description,
      text: r.kind === 'card' ? r.text : '',
      tagsText: r.kind === 'card' ? r.tags.join(' ') : '',
      linksText: r.kind === 'card' ? r.links.join(' ') : '',
      attachmentsText: r.kind === 'card' ? r.attachments.map((a) => a.name).join(' ') : '',
      sectionName: r.kind === 'card' && r.sectionId ? sectionMap.get(r.sectionId) ?? '' : '',
    }));

  miniSearch.addAll(docs);
  return miniSearch;
}

export function sortCards(cards: CardRecord[], mode: SortMode): CardRecord[] {
  const copy = [...cards];
  switch (mode) {
    case 'updated-desc':
      return copy.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    case 'created-desc':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    case 'title-asc':
      return copy.sort((a, b) => (a.title || 'Untitled').localeCompare(b.title || 'Untitled'));
    case 'pinned-position':
    default:
      return copy.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.position - b.position);
  }
}

export function migrateRecord(raw: unknown): VaultRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const now = new Date().toISOString();

  const normalized = {
    ...obj,
    schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    color: typeof obj.color === 'string' ? obj.color : 'default',
    icon: typeof obj.icon === 'string' ? obj.icon : obj.kind === 'section' ? 'folder' : 'file-text',
  };

  const parsed = VaultRecordSchema.safeParse(normalized);
  if (!parsed.success) {
    return null;
  }
  return {
    ...parsed.data,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}
