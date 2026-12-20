import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildSearchIndex,
  canMoveSection,
  duplicateCard,
  makeCard,
  makeSection,
  makeWorkspace,
  matchesRecord,
  migrateRecord,
  sortCards,
} from '../src/lib/model';
import { extractUrls, safeUrl, sanitizeHtml, validateFile } from '../src/lib/security';
import { DriveClient, DriveError } from '../src/lib/drive';
import { useVaultStore, getVisibleCards } from '../src/store/vaultStore';

describe('NoteVault Model & Search', () => {
  it('searches across title, description, text, tags, links, attachments, and section name', () => {
    const sec = makeSection(null, null, 'University');
    const card = makeCard(sec.id);
    card.title = 'Cloud Architecture';
    card.description = 'Distributed systems notes';
    card.text = 'CAP theorem and consensus';
    card.tags = ['distributed', 'exam'];
    card.links = ['https://raft.github.io'];
    card.attachments = [{ id: 'f1', name: 'lecture-video.mp4', mimeType: 'video/mp4', size: 1024 }];

    const sectionMap = new Map([[sec.id, sec.title]]);
    expect(matchesRecord(card, 'distributed', sectionMap)).toBe(true);
    expect(matchesRecord(card, 'lecture-video', sectionMap)).toBe(true);
    expect(matchesRecord(card, 'raft.github', sectionMap)).toBe(true);
    expect(matchesRecord(card, 'University', sectionMap)).toBe(true);
    expect(matchesRecord(card, 'nonexistent', sectionMap)).toBe(false);

    const index = buildSearchIndex([sec, card]);
    expect(index.search('consensus').length).toBe(1);
    expect(index.search('lecture').length).toBe(1);
  });

  it('prevents circular section hierarchies', () => {
    const a = { id: 'a', sectionId: null };
    const b = { id: 'b', sectionId: 'a' };
    const c = { id: 'c', sectionId: 'b' };
    expect(canMoveSection([a, b, c], 'a', 'c')).toBe(false);
    expect(canMoveSection([a, b, c], 'a', 'a')).toBe(false);
    expect(canMoveSection([a, b, c], 'c', null)).toBe(true);
  });

  it('duplicates a card without copying driveId or modifiedTime', () => {
    const card = makeCard();
    card.title = 'Original';
    card.driveId = 'drive-123';
    card.modifiedTime = '2026-01-01T00:00:00Z';
    card.pinned = true;

    const copy = duplicateCard(card);
    expect(copy.id).not.toBe(card.id);
    expect(copy.title).toBe('Original (Copy)');
    expect(copy.driveId).toBeUndefined();
    expect(copy.modifiedTime).toBeUndefined();
    expect(copy.pinned).toBe(false);
  });

  it('migrates v1 records to v2 safely', () => {
    const raw = { id: '1', kind: 'card', title: 'Legacy' };
    const migrated = migrateRecord(raw);
    expect(migrated).not.toBeNull();
    expect(migrated?.schemaVersion).toBe(2);
    expect(migrated?.title).toBe('Legacy');
  });

  it('sorts pinned cards first', () => {
    const c1 = makeCard();
    c1.title = 'Unpinned';
    c1.position = 1;
    const c2 = makeCard();
    c2.title = 'Pinned';
    c2.pinned = true;
    c2.position = 100;

    const sorted = sortCards([c1, c2], 'pinned-position');
    expect(sorted[0].title).toBe('Pinned');
  });
});

describe('Security & Validation', () => {
  it('validates safe URLs and rejects javascript/data schemes', () => {
    expect(safeUrl('https://example.com')).toBe('https://example.com/');
    expect(safeUrl('http://localhost:5173')).toBe('http://localhost:5173/');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
  });

  it('sanitizes XSS payloads from rich text HTML', () => {
    const dirty = '<p>Hello</p><script>alert("xss")</script><img src=x onerror=alert(1)>';
    const clean = sanitizeHtml(dirty);
    expect(clean).toContain('<p>Hello</p>');
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('onerror');
  });

  it('extracts valid URLs from text', () => {
    const urls = extractUrls('Check https://google.com and http://example.org/docs.');
    expect(urls.length).toBe(2);
  });

  it('blocks dangerous executables and warns on large files', () => {
    expect(validateFile({ name: 'malware.exe', size: 1000 }).valid).toBe(false);
    expect(validateFile({ name: 'huge.zip', size: 600 * 1024 * 1024 }).valid).toBe(false);
    const large = validateFile({ name: 'video.mp4', size: 30 * 1024 * 1024 });
    expect(large.valid).toBe(true);
    expect(large.warning).toBeDefined();
  });
});

describe('Zustand Store & Account Isolation', () => {
  beforeEach(() => {
    useVaultStore.getState().clearAuth();
  });

  it('clears all sensitive state and token on logout', () => {
    const client = new DriveClient('secret-token');
    const card = makeCard();
    useVaultStore.getState().setAuth(
      client,
      {
        rootId: 'r',
        workspacesId: 'w',
        sectionsId: 's',
        cardsId: 'c',
        attachmentsId: 'a',
        indexesId: 'i',
        versionsId: 'v',
        backupsId: 'b',
      },
      [card],
      { usage: '1000', limit: '15000000000' }
    );

    expect(useVaultStore.getState().records.length).toBe(1);
    useVaultStore.getState().clearAuth();

    const state = useVaultStore.getState();
    expect(state.drive).toBeNull();
    expect(state.records.length).toBe(0);
    expect(state.quota).toBeNull();
    expect(client.getToken()).toBe('');
  });

  it('filters visible cards by view (all, inbox, favorites, archive, trash)', () => {
    const ws = makeWorkspace('Work');
    const inboxCard = makeCard(null, ws.id);
    const favCard = { ...makeCard('sec-1', ws.id), favorite: true };
    const archivedCard = { ...makeCard('sec-1', ws.id), archived: true };
    const trashedCard = { ...makeCard('sec-1', ws.id), deleted: true };

    const all = [ws, inboxCard, favCard, archivedCard, trashedCard];
    expect(getVisibleCards(all, ws.id, 'all').length).toBe(2);
    expect(getVisibleCards(all, ws.id, 'inbox').length).toBe(1);
    expect(getVisibleCards(all, ws.id, 'favorites').length).toBe(1);
    expect(getVisibleCards(all, ws.id, 'archive').length).toBe(1);
    expect(getVisibleCards(all, ws.id, 'trash').length).toBe(1);
  });
});

describe('DriveClient (Mocked Fetch)', () => {
  it('throws DriveError with isAuthError on 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), {
        status: 401,
        statusText: 'Unauthorized',
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new DriveClient('expired-token');
    await expect(client.getQuota()).rejects.toThrow(DriveError);
    vi.unstubAllGlobals();
  });
});
