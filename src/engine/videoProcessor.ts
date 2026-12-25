/** Small helpers around HTMLVideoElement: loading, accurate seeking, frame-rate measurement. */

let host: HTMLDivElement | null = null;

/** Videos stay in the document (invisibly) so frame callbacks keep firing. */
function hiddenHost(): HTMLDivElement {
  if (!host || !host.isConnected) {
    host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText =
      'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1';
    document.body.appendChild(host);
  }
  return host;
}

export function createVideoElement(url: string): HTMLVideoElement {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.disablePictureInPicture = true;
  video.style.cssText = 'width:2px;height:2px';
  video.src = url;
  hiddenHost().appendChild(video);
  return video;
}

export function destroyVideoElement(video: HTMLVideoElement): void {
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.remove();
}

export class VideoDecodeError extends Error {}

export function waitForVideoData(video: HTMLVideoElement, timeoutMs = 25000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 2) {
      resolve();
      return;
    }
    const done = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener('loadeddata', onData);
      video.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    };
    const onData = () => done();
    const onError = () => done(new VideoDecodeError(video.error?.message || 'decode error'));
    const timer = setTimeout(() => done(new VideoDecodeError('timed out')), timeoutMs);
    video.addEventListener('loadeddata', onData);
    video.addEventListener('error', onError);
    video.load();
  });
}

/** Resolve once the frame at `time` is available to draw. */
export function seekTo(video: HTMLVideoElement, time: number, timeoutMs = 10000): Promise<void> {
  const limit = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.001) : time;
  const target = Math.max(0, Math.min(limit, time));
  if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - target) < 0.0005) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const done = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    };
    const onSeeked = () => done();
    const onError = () => done(new VideoDecodeError('The video failed while seeking'));
    const timer = setTimeout(() => done(new Error('Seeking timed out')), timeoutMs);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = target;
  });
}

/** Recorded WebM files often report an infinite duration until you seek past the end. */
export async function resolveDuration(video: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      video.removeEventListener('durationchange', onChange);
      resolve();
    };
    const onChange = () => {
      if (Number.isFinite(video.duration)) finish();
    };
    const timer = setTimeout(finish, 5000);
    video.addEventListener('durationchange', onChange);
    video.currentTime = 1e7;
  });
  const duration = Number.isFinite(video.duration) ? video.duration : video.currentTime;
  await seekTo(video, 0).catch(() => undefined);
  return duration;
}

/** Estimate the frame rate from frame timestamps, for containers that don't state it. */
export async function measureFps(video: HTMLVideoElement): Promise<number | null> {
  if (!('requestVideoFrameCallback' in video)) return null;
  const stamps: number[] = [];
  let active = true;
  const onFrame = (_: number, meta: VideoFrameCallbackMetadata) => {
    stamps.push(meta.mediaTime);
    if (active && stamps.length < 24) video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
  try {
    await video.play();
    const started = performance.now();
    while (stamps.length < 24 && performance.now() - started < 1500 && !video.ended) {
      await new Promise((r) => setTimeout(r, 50));
    }
  } catch {
    return null;
  } finally {
    active = false;
    video.pause();
    await seekTo(video, 0).catch(() => undefined);
  }
  const deltas = stamps
    .slice(1)
    .map((s, i) => s - stamps[i]!)
    .filter((d) => d > 0.001)
    .sort((a, b) => a - b);
  if (deltas.length < 4) return null;
  // The smallest typical gap: skipped frames only make gaps longer.
  const gap = deltas[Math.floor(deltas.length * 0.25)]!;
  const fps = 1 / gap;
  const common = [12, 15, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60];
  return common.find((c) => Math.abs(c - fps) / c < 0.03) ?? Math.round(fps * 100) / 100;
}
