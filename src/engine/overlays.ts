/** Titles, handles, watermark, progress bar, intro and outro, drawn over the finished art. */
import type { FrameSettings } from '../types';

export interface Timeline {
  time: number;
  duration: number;
}

const SANS = '"Fira Sans", system-ui, sans-serif';
const MONO = '"Anonymous Pro", ui-monospace, monospace';

export function hasOverlays(frame: FrameSettings): boolean {
  return Boolean(
    frame.watermark ||
      frame.title.trim() ||
      frame.username.trim() ||
      frame.caption.trim() ||
      frame.progressBar ||
      frame.intro ||
      frame.outro,
  );
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] += '…';
  }
  return lines;
}

/** Text with a red/cyan misregistration shadow. */
function rgbText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  offset: number,
  maxWidth: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = offset * 5;
  ctx.fillStyle = 'rgba(255,64,88,0.85)';
  ctx.fillText(text, x - offset, y, maxWidth);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(47,211,240,0.85)';
  ctx.fillText(text, x + offset, y, maxWidth);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y, maxWidth);
  ctx.restore();
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, h * 0.22);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: FrameSettings,
  timeline: Timeline,
): void {
  if (!hasOverlays(frame)) return;
  const u = Math.min(width, height * 0.5625) / 100;
  const { time, duration } = timeline;
  ctx.save();
  ctx.textBaseline = 'middle';

  const title = frame.title.trim();
  if (title) {
    ctx.font = `700 ${u * 7}px ${SANS}`;
    ctx.textAlign = 'center';
    const lines = wrap(ctx, title, width * 0.86, 3);
    lines.forEach((line, i) =>
      rgbText(ctx, line, width / 2, height * 0.085 + i * u * 8.2, u * 0.35, width * 0.9),
    );
  }

  const caption = frame.caption.trim();
  if (caption) {
    ctx.font = `500 ${u * 4.2}px ${SANS}`;
    ctx.textAlign = 'center';
    const lines = wrap(ctx, caption, width * 0.8, 3);
    const lineHeight = u * 6.2;
    const startY = height * 0.8 - (lines.length - 1) * lineHeight;
    lines.forEach((line, i) => {
      const w = ctx.measureText(line).width + u * 4;
      const y = startY + i * lineHeight;
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      pill(ctx, width / 2 - w / 2, y - u * 2.8, w, u * 5.6);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, width / 2, y);
    });
  }

  const footerY = height - u * 7;
  const username = frame.username.trim().replace(/^@+/, '');
  if (username) {
    ctx.font = `700 ${u * 4}px ${MONO}`;
    ctx.textAlign = 'left';
    rgbText(ctx, `@${username}`, u * 4.5, footerY, u * 0.18, width * 0.6);
  }
  if (frame.watermark) {
    ctx.font = `700 ${u * 2.7}px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.globalAlpha = 0.78;
    rgbText(ctx, 'ASCII MOTION STUDIO', width - u * 4.5, footerY, u * 0.16, width * 0.5);
    ctx.globalAlpha = 1;
  }

  if (frame.progressBar && duration > 0) {
    const h = Math.max(3, u * 1.1);
    const p = Math.max(0, Math.min(1, time / duration));
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(0, height - h, width, h);
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#ff4058');
    gradient.addColorStop(0.5, '#8f6bff');
    gradient.addColorStop(1, '#2fd3f0');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, height - h, width * p, h);
  }

  if (duration > 0) {
    const span = Math.min(1.8, duration * 0.3);
    if (frame.intro && time < span) {
      const t = time / span;
      const fade = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      const text = frame.introText.trim() || title || 'ASCII MOTION';
      const typed = Array.from(text).slice(0, Math.ceil(Array.from(text).length * Math.min(1, t / 0.5))).join('');
      ctx.fillStyle = `rgba(0,0,0,${0.86 * fade})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = fade;
      ctx.font = `700 ${u * 9}px ${SANS}`;
      ctx.textAlign = 'center';
      const jitter = Math.sin(time * 47) > 0.82 ? u * 1.6 : u * 0.45;
      const lines = wrap(ctx, typed || ' ', width * 0.84, 3);
      lines.forEach((line, i) =>
        rgbText(ctx, line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * u * 11, jitter, width * 0.9),
      );
      ctx.globalAlpha = 1;
    }
    if (frame.outro && time > duration - span) {
      const t = Math.min(1, (time - (duration - span)) / (span * 0.45));
      const text = frame.outroText.trim() || 'Made with ASCII Motion Studio';
      ctx.fillStyle = `rgba(0,0,0,${0.9 * t})`;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = t;
      ctx.font = `700 ${u * 6.5}px ${SANS}`;
      ctx.textAlign = 'center';
      const lines = wrap(ctx, text, width * 0.82, 3);
      lines.forEach((line, i) =>
        rgbText(ctx, line, width / 2, height / 2 + (i - (lines.length - 1) / 2) * u * 8.5, u * 0.35, width * 0.9),
      );
      if (username) {
        ctx.font = `700 ${u * 4.4}px ${MONO}`;
        ctx.fillStyle = '#2fd3f0';
        ctx.fillText(`@${username}`, width / 2, height / 2 + (lines.length / 2 + 0.9) * u * 8.5);
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}
