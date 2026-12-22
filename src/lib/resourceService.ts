import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  type ResourceFolder,
  type ResourceRecord,
  type ResourceSourceKind,
  type ResourceType,
  type ResourceVersion,
} from '../types/kmax';
import { db, handleFirestoreError, OperationType, storage } from './firebase';
import { logActivity } from './firestoreService';

function clip(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

function sanitizeIdPart(raw: string | undefined): string {
  return (raw ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function clipTags(tags: string[], maxCount = 15, maxLen = 40): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().slice(0, maxLen);
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      out.push(t);
    }
    if (out.length >= maxCount) break;
  }
  return out;
}

function sanitizeUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().slice(0, 2000);
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeIdList(ids: string[], maxCount = 15): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = sanitizeIdPart(raw);
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
    if (out.length >= maxCount) break;
  }
  return out;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 160) || 'file';
}

export function isTextReadableFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type.startsWith('text/') ||
    lower.endsWith('.md') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.json') ||
    lower.endsWith('.html')
  );
}

export function inferResourceTypeFromFile(file: File): ResourceType {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (lower.endsWith('.docx') || lower.endsWith('.doc')) return 'docx';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lower)) return 'image';
  if (isTextReadableFile(file)) return 'text';
  return 'other';
}

// ---------------------------------------------------------------------------
// Firebase Storage Upload / Delete (real cloud upload with clear error msg)
// ---------------------------------------------------------------------------

export async function uploadResourceFile(
  uid: string,
  workspaceId: string,
  resourceId: string,
  file: File
): Promise<{ storagePath: string; url: string; fileName: string; mimeType: string; fileSizeBytes: number }> {
  const safeName = sanitizeFileName(file.name);
  const path = `users/${uid}/workspaces/${workspaceId}/resources/${resourceId}/${Date.now()}_${safeName}`;
  const ref = storageRef(storage, path);
  try {
    await uploadBytes(ref, file, {
      contentType: file.type || 'application/octet-stream',
    });
    const url = await getDownloadURL(ref);
    return {
      storagePath: path,
      url,
      fileName: clip(file.name, 255),
      mimeType: clip(file.type || 'application/octet-stream', 150),
      fileSizeBytes: Math.min(file.size, 104857600),
    };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    if (
      code.includes('storage/unauthorized') ||
      code.includes('storage/bucket-not-found') ||
      code.includes('storage/unknown') ||
      code.includes('storage/retry-limit-exceeded')
    ) {
      throw new Error(
        'Binary file upload requires Firebase Storage to be enabled with the provided storage.rules in Firebase Console. You can still attach external links (Google Drive, PDF URLs, NotebookLM) or save text/markdown notes directly right now.'
      );
    }
    throw err instanceof Error ? err : new Error('File upload failed.');
  }
}

export async function deleteStorageFileSafe(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(storageRef(storage, storagePath));
  } catch {
    // Ignore missing object or unconfigured storage on cleanup
  }
}

// ---------------------------------------------------------------------------
// Folders CRUD
// ---------------------------------------------------------------------------

export async function createResourceFolder(
  uid: string,
  workspaceId: string,
  name: string,
  subjectId = '',
  order = 0
): Promise<string> {
  const ref = doc(collection(db, 'resourceFolders'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      workspaceId,
      subjectId: sanitizeIdPart(subjectId),
      name: clip(name, 100),
      order: Math.max(0, Math.min(10000, Math.round(order))),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(uid, workspaceId, 'Created folder', 'folder', name, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resourceFolders/${ref.id}`);
  }
}

export async function updateResourceFolder(
  folderId: string,
  updates: Partial<{ name: string; subjectId: string; order: number; archived: boolean }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = clip(updates.name, 100);
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.order !== undefined) payload.order = Math.max(0, Math.min(10000, Math.round(updates.order)));
  if (updates.archived !== undefined) payload.archived = updates.archived;
  try {
    await updateDoc(doc(db, 'resourceFolders', folderId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `resourceFolders/${folderId}`);
  }
}

export async function deleteResourceFolder(uid: string, folder: ResourceFolder): Promise<void> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'resources'),
        where('ownerId', '==', uid),
        where('folderId', '==', folder.id)
      )
    );
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.update(d.ref, { folderId: '', updatedAt: serverTimestamp() });
    }
    batch.delete(doc(db, 'resourceFolders', folder.id));
    await batch.commit();
    await logActivity(uid, folder.workspaceId, 'Deleted folder', 'folder', folder.name, folder.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `resourceFolders/${folder.id}`);
  }
}

// ---------------------------------------------------------------------------
// Resources CRUD + Versioning
// ---------------------------------------------------------------------------

export interface CreateResourceInput {
  id?: string;
  subjectId: string;
  chapterId?: string;
  topicId?: string;
  folderId?: string;
  additionalChapterIds?: string[];
  title: string;
  description?: string;
  comments?: string;
  resourceType: ResourceType;
  sourceKind: ResourceSourceKind;
  url?: string;
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  tags?: string[];
  softCopy?: boolean;
  hardCopy?: boolean;
  reviewed?: boolean;
  printed?: boolean;
}

export function allocateResourceId(): string {
  return doc(collection(db, 'resources')).id;
}

export async function createResource(
  uid: string,
  workspaceId: string,
  input: CreateResourceInput
): Promise<string> {
  const ref = input.id ? doc(db, 'resources', input.id) : doc(collection(db, 'resources'));
  const cleanUrl = sanitizeUrl(input.url);
  const contentText = (input.contentText ?? '').slice(0, 100000);
  const primaryChapter = sanitizeIdPart(input.chapterId);
  const extras = sanitizeIdList(input.additionalChapterIds ?? []).filter(
    (cid) => cid !== primaryChapter
  );

  const payload = {
    ownerId: uid,
    workspaceId,
    subjectId: sanitizeIdPart(input.subjectId),
    chapterId: primaryChapter,
    topicId: sanitizeIdPart(input.topicId),
    folderId: sanitizeIdPart(input.folderId),
    additionalChapterIds: extras,
    title: clip(input.title, 160),
    description: clip(input.description, 2000),
    comments: clip(input.comments, 4000),
    resourceType: input.resourceType,
    sourceKind: input.sourceKind,
    url: cleanUrl,
    storagePath: clip(input.storagePath, 500),
    fileName: clip(input.fileName, 255),
    mimeType: clip(input.mimeType, 150),
    fileSizeBytes: Math.max(0, Math.min(104857600, Math.round(input.fileSizeBytes ?? 0))),
    contentText,
    tags: clipTags(input.tags ?? [], 15, 40),
    softCopy: input.softCopy ?? input.sourceKind !== 'link',
    hardCopy: input.hardCopy ?? false,
    reviewed: input.reviewed ?? false,
    printed: input.printed ?? false,
    version: 1,
    archived: false,
    lastOpenedAt: new Date().toISOString(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    await logActivity(uid, workspaceId, 'Added resource', 'resource', input.title, ref.id);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `resources/${ref.id}`);
  }
}

export async function updateResource(
  resourceId: string,
  updates: Partial<{
    subjectId: string;
    chapterId: string;
    topicId: string;
    folderId: string;
    additionalChapterIds: string[];
    title: string;
    description: string;
    comments: string;
    resourceType: ResourceType;
    sourceKind: ResourceSourceKind;
    url: string;
    storagePath: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    contentText: string;
    tags: string[];
    softCopy: boolean;
    hardCopy: boolean;
    reviewed: boolean;
    printed: boolean;
    archived: boolean;
  }>
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.subjectId !== undefined) payload.subjectId = sanitizeIdPart(updates.subjectId);
  if (updates.chapterId !== undefined) payload.chapterId = sanitizeIdPart(updates.chapterId);
  if (updates.topicId !== undefined) payload.topicId = sanitizeIdPart(updates.topicId);
  if (updates.folderId !== undefined) payload.folderId = sanitizeIdPart(updates.folderId);
  if (updates.additionalChapterIds !== undefined) {
    payload.additionalChapterIds = sanitizeIdList(updates.additionalChapterIds, 15);
  }
  if (updates.title !== undefined) payload.title = clip(updates.title, 160);
  if (updates.description !== undefined) payload.description = clip(updates.description, 2000);
  if (updates.comments !== undefined) payload.comments = clip(updates.comments, 4000);
  if (updates.resourceType !== undefined) payload.resourceType = updates.resourceType;
  if (updates.sourceKind !== undefined) payload.sourceKind = updates.sourceKind;
  if (updates.url !== undefined) payload.url = sanitizeUrl(updates.url);
  if (updates.storagePath !== undefined) payload.storagePath = clip(updates.storagePath, 500);
  if (updates.fileName !== undefined) payload.fileName = clip(updates.fileName, 255);
  if (updates.mimeType !== undefined) payload.mimeType = clip(updates.mimeType, 150);
  if (updates.fileSizeBytes !== undefined) {
    payload.fileSizeBytes = Math.max(0, Math.min(104857600, Math.round(updates.fileSizeBytes)));
  }
  if (updates.contentText !== undefined) {
    payload.contentText = (updates.contentText ?? '').slice(0, 100000);
  }
  if (updates.tags !== undefined) payload.tags = clipTags(updates.tags, 15, 40);
  if (updates.softCopy !== undefined) payload.softCopy = updates.softCopy;
  if (updates.hardCopy !== undefined) payload.hardCopy = updates.hardCopy;
  if (updates.reviewed !== undefined) payload.reviewed = updates.reviewed;
  if (updates.printed !== undefined) payload.printed = updates.printed;
  if (updates.archived !== undefined) payload.archived = updates.archived;

  try {
    await updateDoc(doc(db, 'resources', resourceId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `resources/${resourceId}`);
  }
}

export async function touchResourceOpened(resourceId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'resources', resourceId), {
      lastOpenedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `resources/${resourceId}`);
  }
}

/**
 * Preserves the current resource state as an immutable snapshot in resourceVersions,
 * then advances the live resource to version + 1 with the new content/link/file.
 */
export async function saveNewResourceVersion(
  uid: string,
  current: ResourceRecord,
  next: {
    title?: string;
    description?: string;
    url?: string;
    storagePath?: string;
    fileName?: string;
    mimeType?: string;
    fileSizeBytes?: number;
    contentText?: string;
    note?: string;
  }
): Promise<number> {
  const verRef = doc(collection(db, 'resourceVersions'));
  const resRef = doc(db, 'resources', current.id);
  const nextVersion = Math.min(1000, Math.max(1, (current.version || 1) + 1));

  const batch = writeBatch(db);
  batch.set(verRef, {
    ownerId: uid,
    workspaceId: current.workspaceId,
    resourceId: current.id,
    version: current.version || 1,
    title: clip(current.title, 160),
    description: clip(current.description, 2000),
    url: sanitizeUrl(current.url),
    storagePath: clip(current.storagePath, 500),
    fileName: clip(current.fileName, 255),
    mimeType: clip(current.mimeType, 150),
    fileSizeBytes: Math.max(0, Math.min(104857600, Math.round(current.fileSizeBytes ?? 0))),
    contentText: (current.contentText ?? '').slice(0, 100000),
    note: clip(next.note, 300),
    createdAt: serverTimestamp(),
  });

  const updatePayload: Record<string, unknown> = {
    version: nextVersion,
    updatedAt: serverTimestamp(),
  };
  if (next.title !== undefined) updatePayload.title = clip(next.title, 160);
  if (next.description !== undefined) updatePayload.description = clip(next.description, 2000);
  if (next.url !== undefined) updatePayload.url = sanitizeUrl(next.url);
  if (next.storagePath !== undefined) updatePayload.storagePath = clip(next.storagePath, 500);
  if (next.fileName !== undefined) updatePayload.fileName = clip(next.fileName, 255);
  if (next.mimeType !== undefined) updatePayload.mimeType = clip(next.mimeType, 150);
  if (next.fileSizeBytes !== undefined) {
    updatePayload.fileSizeBytes = Math.max(0, Math.min(104857600, Math.round(next.fileSizeBytes)));
  }
  if (next.contentText !== undefined) {
    updatePayload.contentText = (next.contentText ?? '').slice(0, 100000);
  }

  batch.update(resRef, updatePayload);

  try {
    await batch.commit();
    await logActivity(
      uid,
      current.workspaceId,
      `Saved v${nextVersion}`,
      'resource',
      next.title ?? current.title,
      current.id
    );
    return nextVersion;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `resources/${current.id}`);
  }
}

export async function restoreResourceVersion(
  uid: string,
  current: ResourceRecord,
  snapshot: ResourceVersion
): Promise<number> {
  return saveNewResourceVersion(uid, current, {
    title: snapshot.title,
    description: snapshot.description ?? '',
    url: snapshot.url ?? '',
    storagePath: snapshot.storagePath ?? '',
    fileName: snapshot.fileName ?? '',
    mimeType: snapshot.mimeType ?? '',
    fileSizeBytes: snapshot.fileSizeBytes ?? 0,
    contentText: snapshot.contentText ?? '',
    note: `Restored from v${snapshot.version}`,
  });
}

export async function duplicateResource(
  uid: string,
  resource: ResourceRecord
): Promise<string> {
  return createResource(uid, resource.workspaceId, {
    subjectId: resource.subjectId,
    chapterId: resource.chapterId,
    topicId: resource.topicId,
    folderId: resource.folderId,
    additionalChapterIds: resource.additionalChapterIds ?? [],
    title: `${resource.title} (Copy)`.slice(0, 160),
    description: resource.description,
    comments: resource.comments,
    resourceType: resource.resourceType,
    sourceKind: resource.sourceKind,
    url: resource.url,
    storagePath: '', // do not share destructive storage pointer across copies
    fileName: resource.fileName,
    mimeType: resource.mimeType,
    fileSizeBytes: resource.fileSizeBytes,
    contentText: resource.contentText,
    tags: resource.tags,
    softCopy: resource.softCopy,
    hardCopy: resource.hardCopy,
    reviewed: false,
    printed: false,
  });
}

export async function deleteResource(uid: string, resource: ResourceRecord): Promise<void> {
  try {
    const versionsSnap = await getDocs(
      query(
        collection(db, 'resourceVersions'),
        where('ownerId', '==', uid),
        where('resourceId', '==', resource.id)
      )
    );
    const batch = writeBatch(db);
    for (const d of versionsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'resources', resource.id));
    await batch.commit();
    if (resource.storagePath) {
      await deleteStorageFileSafe(resource.storagePath);
    }
    await logActivity(uid, resource.workspaceId, 'Deleted resource', 'resource', resource.title, resource.id);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `resources/${resource.id}`);
  }
}

export async function bulkUpdateResources(
  uid: string,
  workspaceId: string,
  items: ResourceRecord[],
  updates: Partial<{
    softCopy: boolean;
    hardCopy: boolean;
    reviewed: boolean;
    printed: boolean;
    archived: boolean;
    folderId: string;
  }>,
  actionLabel: string
): Promise<number> {
  if (items.length === 0) return 0;
  try {
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of items.slice(i, i + 400)) {
        const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (updates.softCopy !== undefined) payload.softCopy = updates.softCopy;
        if (updates.hardCopy !== undefined) payload.hardCopy = updates.hardCopy;
        if (updates.reviewed !== undefined) payload.reviewed = updates.reviewed;
        if (updates.printed !== undefined) payload.printed = updates.printed;
        if (updates.archived !== undefined) payload.archived = updates.archived;
        if (updates.folderId !== undefined) payload.folderId = sanitizeIdPart(updates.folderId);
        batch.update(doc(db, 'resources', r.id), payload);
      }
      await batch.commit();
    }
    await logActivity(
      uid,
      workspaceId,
      actionLabel,
      'resource',
      items.length === 1 ? items[0].title : `${items.length} resources`
    );
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'resources');
  }
}

export async function bulkDeleteResources(
  uid: string,
  workspaceId: string,
  items: ResourceRecord[]
): Promise<number> {
  if (items.length === 0) return 0;
  try {
    const idSet = new Set(items.map((r) => r.id));
    const versionsSnap = await getDocs(
      query(
        collection(db, 'resourceVersions'),
        where('ownerId', '==', uid),
        where('workspaceId', '==', workspaceId)
      )
    );
    const refs = [
      ...versionsSnap.docs
        .filter((d) => idSet.has((d.data() as { resourceId?: string }).resourceId ?? ''))
        .map((d) => d.ref),
      ...items.map((r) => doc(db, 'resources', r.id)),
    ];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    for (const r of items) {
      if (r.storagePath) await deleteStorageFileSafe(r.storagePath);
    }
    await logActivity(
      uid,
      workspaceId,
      `Deleted ${items.length} resource${items.length === 1 ? '' : 's'}`,
      'resource',
      items.length === 1 ? items[0].title : `${items.length} resources`
    );
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'resources');
  }
}

// ---------------------------------------------------------------------------
// Export / Download / Print Helpers (pure client, zero fake success)
// ---------------------------------------------------------------------------

export function triggerBlobDownload(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadResourceContent(resource: ResourceRecord, format: 'native' | 'md' | 'json' = 'native') {
  const baseName = sanitizeFileName(resource.title || 'resource');
  if (format === 'json') {
    const meta = {
      title: resource.title,
      description: resource.description ?? '',
      resourceType: resource.resourceType,
      sourceKind: resource.sourceKind,
      url: resource.url ?? '',
      tags: resource.tags,
      softCopy: resource.softCopy,
      hardCopy: resource.hardCopy,
      reviewed: resource.reviewed,
      printed: resource.printed,
      version: resource.version,
      comments: resource.comments ?? '',
      contentText: resource.contentText ?? '',
    };
    triggerBlobDownload(`${baseName}_v${resource.version}.json`, JSON.stringify(meta, null, 2), 'application/json');
    return;
  }
  if (format === 'md' || resource.contentText) {
    const md = [
      `# ${resource.title}`,
      resource.description ? `\n${resource.description}` : '',
      resource.tags.length > 0 ? `\nTags: ${resource.tags.join(', ')}` : '',
      resource.url ? `\nSource: ${resource.url}` : '',
      `\n---\n`,
      resource.contentText ?? '',
    ]
      .filter(Boolean)
      .join('\n');
    triggerBlobDownload(
      resource.fileName && format === 'native' && !resource.contentText
        ? resource.fileName
        : `${baseName}_v${resource.version}.md`,
      md,
      'text/markdown;charset=utf-8'
    );
    return;
  }
  if (resource.url) {
    const a = document.createElement('a');
    a.href = resource.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  }
}

export function printResourceInWindow(resource: ResourceRecord, subjectName?: string, chapterTitle?: string) {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const docObj = iframe.contentWindow?.document;
  if (!docObj) {
    document.body.removeChild(iframe);
    return;
  }
  docObj.open();
  docObj.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${esc(resource.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #292723; padding: 32px; line-height: 1.55; max-width: 820px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 6px; }
  .meta { font-size: 13px; color: #665F54; margin-bottom: 18px; border-bottom: 1px solid #DDD4C3; padding-bottom: 12px; }
  pre { white-space: pre-wrap; word-wrap: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; background: #F5F0E6; padding: 16px; border-radius: 8px; }
  .desc { margin: 12px 0; }
  .url { font-size: 13px; word-break: break-all; color: #292723; }
</style>
</head>
<body>
  <h1>${esc(resource.title)}</h1>
  <div class="meta">
    ${subjectName ? esc(subjectName) : ''}${chapterTitle ? ` · ${esc(chapterTitle)}` : ''} · v${resource.version}
    ${resource.tags.length ? ` · Tags: ${esc(resource.tags.join(', '))}` : ''}
  </div>
  ${resource.description ? `<p class="desc">${esc(resource.description)}</p>` : ''}
  ${resource.url ? `<p class="url"><strong>Link:</strong> ${esc(resource.url)}</p>` : ''}
  ${resource.contentText ? `<pre>${esc(resource.contentText)}</pre>` : ''}
  ${resource.comments ? `<p class="desc"><strong>Comments:</strong> ${esc(resource.comments)}</p>` : ''}
</body>
</html>`);
  docObj.close();

  window.setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    window.setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe);
    }, 1000);
  }, 150);
}
