import type { MediaKind } from '../types';
import { formatBytes } from './format';

export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'bmp'];
export const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm'];
export const ACCEPT = [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS].map((e) => `.${e}`).join(',');

export const LIMITS = {
  imageBytes: 60 * 1024 ** 2,
  videoBytes: 1024 ** 3,
  imagePixels: 120_000_000,
  warnVideoBytes: 200 * 1024 ** 2,
  warnVideoSeconds: 180,
  warnVideoPixels: 1920 * 1088,
};

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'image/x-ms-bmp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(name);
  return match ? match[1]!.toLowerCase() : '';
}

export type Classification = { ok: true; kind: MediaKind } | { ok: false; error: string };

export function classifyFile(file: { name: string; type: string; size: number }): Classification {
  const ext = extensionOf(file.name);
  const kind: MediaKind | null =
    IMAGE_EXTENSIONS.includes(ext) || (!ext && IMAGE_TYPES.includes(file.type))
      ? 'image'
      : VIDEO_EXTENSIONS.includes(ext) || (!ext && VIDEO_TYPES.includes(file.type))
        ? 'video'
        : null;
  if (!kind) {
    return {
      ok: false,
      error: `"${file.name}" isn't a supported type. Use JPG, PNG, WEBP or BMP images, or MP4, MOV or WEBM video.`,
    };
  }
  if (file.size === 0) return { ok: false, error: `"${file.name}" is empty (0 bytes). It may not have finished copying. Choose another file.` };
  const limit = kind === 'image' ? LIMITS.imageBytes : LIMITS.videoBytes;
  if (file.size > limit) {
    return {
      ok: false,
      error: `"${file.name}" is ${formatBytes(file.size)}. The limit for ${kind === 'image' ? 'images' : 'video'} is ${formatBytes(limit)}.`,
    };
  }
  return { ok: true, kind };
}
