/** Test-only page: loads files through the app's own path and runs real exports. */
import regular from '../src/assets/fonts/AnonymousPro-400.woff';
import bold from '../src/assets/fonts/AnonymousPro-700.woff';
import { createDemoFile, type DemoId } from '../src/engine/demoAssets';
import { defaultExportOptions, detectExportSupport, runExport, type ExportOptions } from '../src/engine/exportEngine';
import { loadMedia, releaseMedia, type LoadedMedia } from '../src/engine/media';
import { defaultProject } from '../src/presets/defaults';
import { classifyFile } from '../src/utils/fileUtils';
import type { EffectId, FrameSettings, Settings } from '../src/types';

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  pdf: 'application/pdf',
};

let media: LoadedMedia | null = null;

const base64 = (blob: Blob) =>
  new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]!);
    reader.readAsDataURL(blob);
  });

const api = {
  async init() {
    for (const [data, weight] of [
      [regular, '400'],
      [bold, '700'],
    ] as const) {
      const face = new FontFace('Anonymous Pro', `url(${data})`, { weight });
      await face.load();
      document.fonts.add(face);
    }
  },
  support: () => detectExportSupport(),
  async load(name: string) {
    const blob = await (await fetch(`fixtures/${name}`)).blob();
    const file = new File([blob], name, { type: TYPES[name.split('.').pop()!] ?? '' });
    const kind = classifyFile(file);
    if (!kind.ok) return { error: kind.error };
    try {
      if (media) releaseMedia(media);
      media = null;
      const stages: string[] = [];
      media = await loadMedia(file, name, kind.kind, (stage) => stages.push(stage));
      return { info: { ...media.info, thumbnail: media.info.thumbnail.length }, stages };
    } catch (error) {
      return { error: (error as Error).message };
    }
  },
  async loadDemo(id: DemoId) {
    const began = performance.now();
    const file = await createDemoFile(id);
    const made = Math.round(performance.now() - began);
    const kind = classifyFile(file);
    if (!kind.ok) return { error: kind.error };
    if (media) releaseMedia(media);
    media = await loadMedia(file, file.name, kind.kind, () => undefined, true);
    return { info: { ...media.info, thumbnail: media.info.thumbnail.length }, made, type: file.type, size: file.size, data: await base64(file) };
  },
  async export(
    patch: Partial<ExportOptions> & { cancelAfterMs?: number },
    extra: { settings?: Partial<Settings>; frame?: Partial<FrameSettings>; effects?: EffectId[]; time?: number } = {},
  ) {
    if (!media) return { error: 'nothing loaded' };
    const project = defaultProject();
    Object.assign(project.settings, extra.settings ?? {});
    Object.assign(project.frame, extra.frame ?? {});
    for (const id of extra.effects ?? []) project.settings.effects[id] = { ...project.settings.effects[id], on: true };
    const options = { ...defaultExportOptions(), end: media.info.duration, ...patch };
    const controller = new AbortController();
    if (patch.cancelAfterMs) setTimeout(() => controller.abort(), patch.cancelAfterMs);
    const stages = new Set<string>();
    let last = 0;
    const began = performance.now();
    try {
      const result = await runExport({
        media,
        project,
        options,
        time: extra.time ?? 0,
        signal: controller.signal,
        onProgress: (p) => {
          stages.add(p.stage);
          if (p.fraction + 1e-9 < last) stages.add(`WENT BACKWARDS ${last} -> ${p.fraction}`);
          last = p.fraction;
        },
      });
      const { blob, ...rest } = result;
      return {
        ...rest,
        type: blob.type,
        size: blob.size,
        data: await base64(blob),
        ms: Math.round(performance.now() - began),
        stages: [...stages],
      };
    } catch (error) {
      return { error: `${(error as Error).name}: ${(error as Error).message}`, ms: Math.round(performance.now() - began) };
    }
  },
};

(window as unknown as { harness: typeof api }).harness = api;
