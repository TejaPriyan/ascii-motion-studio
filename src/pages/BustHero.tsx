import { useEffect, useRef } from 'react';
import { buildConvertParams, glyphSetFor } from '../engine/conversion';
import { Converter } from '../engine/converter';
import { BustRenderer, STILL_POSE, type BustPose } from '../engine/demoAssets';
import { FrameComposer } from '../engine/frameComposer';
import { computeLayout } from '../engine/layout';
import { useReducedMotion } from '../hooks/useRuntime';
import { defaultFrame } from '../presets/defaults';
import { BUILT_IN_PRESETS } from '../store/store';

const SOURCE = { width: 264, height: 352 };
const COLUMNS = 104;

/**
 * The home page portrait: a lit 3D bust, converted to characters by the same engine the
 * studio uses, and re-lit by the pointer. Nothing here is a video or an image file.
 */
export function BustHero() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    const settings = { ...BUILT_IN_PRESETS[0]!.settings, columns: COLUMNS, autoRows: true, background: '#000000' };
    const frame = defaultFrame();
    const layout = computeLayout(SOURCE.width, SOURCE.height, settings, frame, { longSide: 760, snap: true }, COLUMNS);
    const glyphs = glyphSetFor(settings);
    const params = buildConvertParams(settings, layout.cols, layout.rows, glyphs);

    const bust = new BustRenderer(SOURCE.width, SOURCE.height);
    const stable = document.createElement('canvas');
    stable.width = SOURCE.width;
    stable.height = SOURCE.height;
    const stableCtx = stable.getContext('2d')!;
    const converter = new Converter();
    const composer = new FrameComposer();

    let raf = 0;
    let alive = true;
    let busy = false;
    let visible = true;
    let last = 0;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    const draw = async (pose: BustPose, time: number) => {
      bust.render(pose);
      // The conversion reads the picture a moment later, so hand it a copy that stays put.
      stableCtx.drawImage(bust.canvas, 0, 0);
      const grid = await converter.convert(stable, layout.crop, params);
      if (!alive) return;
      composer.compose(canvas, { grid, layout, settings, glyphs, time, frame, timeline: null, transparent: false });
    };

    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer.tx = Math.max(-1.2, Math.min(1.2, ((e.clientX - rect.left) / rect.width - 0.5) * 2.4));
      pointer.ty = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (busy || !visible || document.hidden || now - last < 1000 / 24) return;
      last = now;
      busy = true;
      pointer.x += (pointer.tx - pointer.x) * 0.14;
      pointer.y += (pointer.ty - pointer.y) * 0.14;
      const t = now / 1000;
      void draw(
        {
          rotation: -0.28 + Math.sin(t * 0.55) * 0.34,
          lightX: pointer.x,
          lightY: pointer.y * 0.8,
          hue: 0.5 + 0.5 * Math.sin(t * 0.35 + 1),
        },
        t,
      )
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
    });
    observer.observe(host);

    if (reduced) {
      void draw(STILL_POSE, 0.4).catch(() => undefined);
    } else {
      window.addEventListener('pointermove', onMove);
      raf = requestAnimationFrame(tick);
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      observer.disconnect();
      converter.dispose();
      composer.dispose();
      bust.dispose();
    };
  }, [reduced]);

  return (
    <div className="bust" ref={hostRef}>
      <canvas
        ref={canvasRef}
        width={608}
        height={808}
        role="img"
        aria-label="A portrait bust drawn in colorful ASCII characters. Move the pointer to move the light."
      />
    </div>
  );
}
