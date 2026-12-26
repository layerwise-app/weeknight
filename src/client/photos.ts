import { useEffect, useState } from 'react';
import type { LocalState } from '~/kitchen/local';
import type { Change } from '~/kitchen/records';
import { uploadPhotoFn } from '~/lib/kitchen.functions';
import { config } from '~/weeknight.config';

// Photos people add. Without an account they stay in this browser's database;
// with one they go to the kitchen's private storage. Sample photos are files
// in public/photos.

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('weeknight-photos', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const r = work(db.transaction('photos', mode).objectStore('photos'));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
export const getLocalPhoto = (id: string) => run<Blob | undefined>('readonly', (s) => s.get(id));
export const putLocalPhoto = (id: string, blob: Blob) => run('readwrite', (s) => s.put(blob, id));

/** Makes a photo smaller. Drawing it again leaves location data behind. */
export async function resizePhoto(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Use a JPEG, PNG, or WebP photo.');
  if (file.size > config.limits.photoBytes) throw new Error('That photo is larger than 10 MB. Choose a smaller one.');
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('We couldn’t open that photo. Try saving it as a JPEG first.');
  }
  const scale = Math.min(1, config.limits.photoPixels / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.82));
  if (!blob) throw new Error('We couldn’t resize that photo.');
  return blob;
}

async function upload(kitchenId: string, blob: Blob): Promise<string> {
  const form = new FormData();
  form.set('file', new File([blob], 'photo.webp', { type: blob.type }));
  form.set('kitchenId', kitchenId);
  const r = await uploadPhotoFn({ data: form });
  if (!r.ok) throw new Error(r.message);
  return r.value.photo;
}

/** Saves a photo where this kitchen keeps them, and returns its name. */
export async function addPhoto(file: File, kitchenId: string | null): Promise<string> {
  const blob = await resizePhoto(file);
  if (kitchenId) return upload(kitchenId, blob);
  const id = crypto.randomUUID();
  await putLocalPhoto(id, blob);
  return `local:${id}`;
}

/** After signing up, photos follow their recipes. */
export async function uploadLocalPhotos(state: LocalState, edit: (c: Change[]) => void) {
  if (!state.kitchen) return;
  for (const r of Object.values(state.tables.recipe)) {
    if (r.deleted || !r.photo?.startsWith('local:')) continue;
    const blob = await getLocalPhoto(r.photo.slice(6)).catch(() => undefined);
    if (!blob) continue;
    try {
      edit([{ kind: 'recipe', id: r.id, fields: { photo: await upload(state.kitchen.id, blob) } }]);
    } catch (e) {
      console.warn('A photo stays in this browser for now.', e);
    }
  }
}

/** The address of someone's own photo, or null while it's being found. */
export function useOwnPhoto(photo: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const local = photo?.startsWith('local:') ? photo.slice(6) : null;
  useEffect(() => {
    if (!local) return;
    let made: string | null = null;
    let gone = false;
    void getLocalPhoto(local)
      .then((b) => {
        if (!b || gone) return;
        made = URL.createObjectURL(b);
        setUrl(made);
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [local]);
  if (photo?.startsWith('stored:')) return `/api/photo/${photo.slice(7)}`;
  if (photo?.startsWith('shared:')) return `/api/photo/${photo}`;
  return local ? url : null;
}

export async function photosForBackup(state: LocalState): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const r of Object.values(state.tables.recipe)) {
    if (r.deleted || !r.photo || !/^(local|stored):/.test(r.photo)) continue;
    const id = r.photo.split(':')[1]!;
    const blob = r.photo.startsWith('local:') ? await getLocalPhoto(id).catch(() => undefined) : await fetch(`/api/photo/${id}`).then((x) => (x.ok ? x.blob() : undefined)).catch(() => undefined);
    if (!blob) continue;
    out[id] = await new Promise((resolve) => {
      const f = new FileReader();
      f.onload = () => resolve(String(f.result));
      f.readAsDataURL(blob);
    });
  }
  return out;
}
export async function restorePhotos(photos: Record<string, string>) {
  for (const [id, url] of Object.entries(photos)) await putLocalPhoto(id, await (await fetch(url)).blob());
}
