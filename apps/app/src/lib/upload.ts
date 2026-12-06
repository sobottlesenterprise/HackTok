import {
  type CreatedPost,
  IMAGE_TYPES,
  LIMITS,
  type NewPost,
  type Post,
  type PostDetails,
  type UploadSlot,
  VIDEO_TYPES,
} from '@hacktok/shared';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { ApiError, api } from './api';
import { sessionCookie } from './auth-client';
import { videoThumbnail } from './thumbnail';

/** A picked file, read into memory so its exact size and type are known before upload. */
export type LocalFile = { uri: string; blob: Blob; type: string; size: number };

const MB = 1024 * 1024;
const VIDEO_UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

async function readFile(uri: string, fallbackType?: string | null): Promise<LocalFile> {
  const blob = await (await fetch(uri)).blob();
  let type = (blob.type || fallbackType || '').toLowerCase();
  if (type === 'image/jpg') type = 'image/jpeg';
  return { uri, blob, type, size: blob.size };
}

export class PickError extends Error {}

/** Lets the user pick one video (up to 3 minutes, 50 MB). Returns null if they cancel. */
export async function pickVideo(): Promise<{ video: LocalFile; thumb: LocalFile | null } | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos'],
    videoMaxDuration: LIMITS.videoSeconds,
    quality: 1,
  });
  const asset = res.canceled ? null : res.assets[0];
  if (!asset) return null;
  if (asset.duration && asset.duration / 1000 > LIMITS.videoSeconds + 1) {
    throw new PickError(`Videos can be up to ${LIMITS.videoSeconds / 60} minutes long.`);
  }
  const video = await readFile(asset.uri, asset.mimeType);
  if (!(video.type in VIDEO_TYPES)) throw new PickError('Use an MP4, MOV or WebM video.');
  if (video.size > LIMITS.videoBytes) {
    throw new PickError(
      `That video is ${Math.ceil(video.size / MB)} MB. The limit is ${LIMITS.videoBytes / MB} MB: try a shorter clip.`,
    );
  }
  // The thumbnail is a nice-to-have: the post still works without it.
  const thumbUri = await videoThumbnail(asset.uri).catch(() => null);
  const thumb = thumbUri ? await readFile(thumbUri, 'image/jpeg').catch(() => null) : null;
  return { video, thumb: thumb && thumb.size <= LIMITS.imageBytes ? thumb : null };
}

/** Lets the user pick images for a slideshow, in order. Returns [] if they cancel. */
export async function pickImages(max: number): Promise<LocalFile[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: max,
    // Re-encoding keeps photos under the size limit and turns iPhone HEIC photos into JPEG.
    quality: 0.8,
  });
  if (res.canceled) return [];
  const files = await Promise.all(res.assets.slice(0, max).map((a) => readFile(a.uri, a.mimeType)));
  const bad = files.find((f) => !(f.type in IMAGE_TYPES));
  if (bad) throw new PickError('Use JPEG, PNG or WebP images.');
  const big = files.find((f) => f.size > LIMITS.imageBytes);
  if (big) throw new PickError(`Each image can be up to ${LIMITS.imageBytes / MB} MB.`);
  return files;
}

/** PUTs one file to its upload URL, reporting bytes sent. */
async function putFile(slot: UploadSlot, file: LocalFile, onBytes: (sent: number) => void) {
  const cookie = await sessionCookie();
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', slot.url);
    xhr.timeout = VIDEO_UPLOAD_TIMEOUT_MS;
    xhr.setRequestHeader('content-type', slot.type);
    if (cookie) xhr.setRequestHeader('cookie', cookie);
    xhr.withCredentials = Platform.OS === 'web';
    xhr.upload.onprogress = (e) => onBytes(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = `Upload failed (${xhr.status})`;
      try {
        message = JSON.parse(xhr.responseText).error ?? message;
      } catch {}
      reject(new ApiError(message, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError('Upload failed. Check your connection.', 0));
    xhr.ontimeout = () =>
      reject(new ApiError('Upload timed out. Check your connection and try again.', 0));
    xhr.onabort = () => reject(new ApiError('Upload was canceled. Try again.', 0));
    xhr.send(file.blob);
  });
}

export type Draft =
  | { kind: 'video'; video: LocalFile; thumb: LocalFile | null }
  | { kind: 'slideshow'; slides: LocalFile[] };

/**
 * Creates the post, uploads its files one at a time, then publishes it.
 * `onProgress` gets a number from 0 to 1. If anything fails, the half-made post is deleted.
 */
export async function publish(
  draft: Draft,
  details: PostDetails,
  onProgress: (fraction: number) => void,
): Promise<Post> {
  const files: Record<string, LocalFile> =
    draft.kind === 'video'
      ? { video: draft.video, ...(draft.thumb ? { thumb: draft.thumb } : {}) }
      : Object.fromEntries(draft.slides.map((f, i) => [`slide-${i}`, f]));
  const describe = (f: LocalFile) => ({ type: f.type, size: f.size });

  const body = (
    draft.kind === 'video'
      ? {
          ...details,
          kind: 'video',
          video: describe(draft.video),
          ...(draft.thumb ? { thumb: describe(draft.thumb) } : {}),
        }
      : { ...details, kind: 'slideshow', slides: draft.slides.map(describe) }
  ) as NewPost;

  const created = await api<CreatedPost>('/api/posts', { method: 'POST', json: body });
  try {
    const total = created.uploads.reduce((n, u) => n + u.size, 0) || 1;
    let done = 0;
    for (const slot of created.uploads) {
      const file = files[slot.slot];
      if (!file) throw new ApiError(`Missing file for ${slot.slot}`, 0);
      await putFile(slot, file, (sent) => onProgress(Math.min(1, (done + sent) / total)));
      done += slot.size;
    }
    onProgress(1);
    return (await api<{ post: Post }>(`/api/posts/${created.id}/publish`, { method: 'POST' })).post;
  } catch (e) {
    api(`/api/posts/${created.id}`, { method: 'DELETE' }).catch(() => {});
    throw e;
  }
}
