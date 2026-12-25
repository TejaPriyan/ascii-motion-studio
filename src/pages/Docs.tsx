import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Kbd } from '../components/controls';
import { SHORTCUT_GROUPS } from '../components/ShortcutsDialog';
import { CHARSETS } from '../engine/charsets';
import { EFFECT_GROUPS, EFFECTS } from '../engine/effectDefs';
import { PRESETS } from '../presets/presets';
import { COLOR_MODES } from '../presets/ranges';
import { LIMITS } from '../utils/fileUtils';
import { formatBytes } from '../utils/format';
import { takeDocsSection } from './docsTarget';

const SECTIONS = [
  { id: 'start', title: 'Getting started' },
  { id: 'files', title: 'Opening files' },
  { id: 'layout', title: 'The studio layout' },
  { id: 'adjust', title: 'Adjusting the picture' },
  { id: 'characters', title: 'Characters and color' },
  { id: 'effects', title: 'Effects' },
  { id: 'presets', title: 'Presets' },
  { id: 'video', title: 'Working with video' },
  { id: 'reels', title: 'Reels mode' },
  { id: 'export', title: 'Exporting' },
  { id: 'shortcuts', title: 'Keyboard shortcuts' },
  { id: 'privacy', title: 'Privacy' },
  { id: 'support', title: 'Browser support' },
  { id: 'trouble', title: 'Troubleshooting' },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="doc-section" id={`doc-${id}`} data-doc={id}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Docs() {
  const [active, setActive] = useState<string>('start');
  const main = useRef<HTMLDivElement>(null);

  const jump = (id: string) => {
    const el = document.getElementById(`doc-${id}`);
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setActive(id);
  };

  useEffect(() => {
    const target = takeDocsSection();
    if (target) window.setTimeout(() => jump(target), 60);
  }, []);

  useEffect(() => {
    const root = main.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const id = (visible?.target as HTMLElement | undefined)?.dataset.doc;
        if (id) setActive(id);
      },
      { rootMargin: '-12% 0px -75% 0px' },
    );
    root.querySelectorAll('[data-doc]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="docs">
      <nav className="docs-toc" aria-label="On this page">
        <h2>Documentation</h2>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button type="button" aria-current={active === s.id ? 'true' : undefined} onClick={() => jump(s.id)}>
                {s.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <article className="docs-main" ref={main}>
        <h1>How ASCII Motion Studio works</h1>
        <p className="lead">
          A short guide to everything in the studio, written from what the app really does. Nothing here needs an account, a backend or a key.
        </p>

        <Section id="start" title="Getting started">
          <ol>
            <li>
              Open the <a href="#studio">studio</a>.
            </li>
            <li>
              Drop an image or video anywhere on the page, press <strong>Choose a file</strong>, or paste a picture. To try things first, open a sample from the Media panel.
            </li>
            <li>
              Pick a look in <strong>Presets</strong>, or tune the sliders in <strong>Adjust</strong>. The preview updates as you change things.
            </li>
            <li>
              Press <strong>Export</strong> (or <Kbd>Ctrl</Kbd> <Kbd>E</Kbd>), choose a format and save the file.
            </li>
          </ol>
        </Section>

        <Section id="files" title="Opening files">
          <ul>
            <li>
              <strong>Images:</strong> JPG, JPEG, PNG, WEBP and BMP, up to {formatBytes(LIMITS.imageBytes)}.
            </li>
            <li>
              <strong>Video:</strong> MP4, MOV and WEBM, up to {formatBytes(LIMITS.videoBytes)}. Your browser has to be able to decode the video. H.264 in MP4 or MOV and VP8 or VP9 in WEBM normally work.
            </li>
            <li>
              A file with the wrong type, no content, or too large is refused with a message that says why. A file the browser can't decode is reported along with its codec when that can be read.
            </li>
            <li>
              Clips over {formatBytes(LIMITS.warnVideoBytes)}, over {Math.round(LIMITS.warnVideoSeconds / 60)} minutes, or larger than 1920 × 1088 get a warning, and the width can be lowered automatically to 100 columns (Video panel, <em>Lower the width for large videos</em>).
            </li>
            <li>
              The studio holds one file at a time. <strong>Replace</strong> swaps it, <strong>Remove</strong> unloads it, and <strong>Clear project</strong> also resets every setting and empties the history.
            </li>
          </ul>
        </Section>

        <Section id="layout" title="The studio layout">
          <p>
            The icon rail on the left opens one panel at a time: Media, Image, Video, Characters, Color, Effects and Presets. Press the active icon again to collapse the panel. The right side holds <strong>Adjust</strong> (the main sliders) and <strong>Reels</strong>.
          </p>
          <p>
            Above the picture you can switch between <strong>ASCII</strong>, <strong>Original</strong>, <strong>Split</strong> (side by side) and <strong>Compare</strong> (drag a divider across both). You can zoom, fit, switch to a checkerboard background to see transparency, copy the frame as text, save it as a PNG, go fullscreen, hide every panel, and undo or redo. Hold <Kbd>Ctrl</Kbd> and scroll to zoom, and drag a zoomed picture to pan.
          </p>
          <p>
            Under the picture, the timeline has play and pause, stop, loop, previous and next frame, speed, a scrub bar with trim markers, and a sound switch when the video has audio. On a phone the panels move into a tab bar under the preview.
          </p>
        </Section>

        <Section id="adjust" title="Adjusting the picture">
          <dl className="doc-list">
            <dt>Brightness, contrast, saturation, gamma, sharpness</dt>
            <dd>Applied to the pixels before they become characters.</dd>
            <dt>Character density</dt>
            <dd>Moves the balance toward lighter or heavier characters.</dd>
            <dt>Character spacing</dt>
            <dd>Changes the line spacing, and with it how many rows the art has for the same width.</dd>
            <dt>Font size</dt>
            <dd>The size of each character inside its cell. Above 12 they overlap.</dd>
            <dt>Color intensity and background color</dt>
            <dd>How strong the colors are, and the color behind everything.</dd>
            <dt>Animation speed and effect intensity</dt>
            <dd>Scale every effect together. Each effect also has its own controls.</dd>
          </dl>
          <p>
            The Image panel sets the width (60 to 300 characters), automatic or manual height, preview quality, invert and edge detection. Double-click a slider's label to reset it, or type a value into its number box.
          </p>
        </Section>

        <Section id="characters" title="Characters and color">
          <p>
            Brightness is measured as 0.299 × red + 0.587 × green + 0.114 × blue, and the height of each cell is corrected for the shape of a character so the art keeps its proportions.
          </p>
          <p>
            <strong>Character sets:</strong>{' '}
            {Object.values(CHARSETS)
              .map((c) => c.label)
              .join(', ')}
            , or your own characters. Custom and some built-in sets are sorted by how much ink each character uses in the font you chose.
          </p>
          <dl className="doc-list">
            {COLOR_MODES.map((m) => (
              <div key={m.id}>
                <dt>{m.label}</dt>
                <dd>{m.hint}.</dd>
              </div>
            ))}
          </dl>
          <p>Custom gradients take two to five colors and an angle. Palettes take up to 16 colors.</p>
        </Section>

        <Section id="effects" title="Effects">
          <p>
            There are {EFFECTS.length} effects. Each has a switch, an intensity, a speed, colors where they make sense, and a reset. They work on images, which animate continuously, and on video, where they stay in time with playback. Effects marked <em>GPU</em> bend or tint the picture and need WebGL 2. The others change characters and work everywhere.
          </p>
          {EFFECT_GROUPS.map((group) => (
            <div key={group.id}>
              <h3>{group.label}</h3>
              <dl className="doc-list">
                {EFFECTS.filter((e) => e.group === group.id).map((e) => (
                  <div key={e.id}>
                    <dt>
                      {e.name}
                      <span className="tag">{e.stage === 'pixel' ? 'GPU' : 'Characters'}</span>
                    </dt>
                    <dd>{e.hint}.</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          <p>
            <strong>Randomize</strong> (<Kbd>R</Kbd>) switches on a few effects that go well together. <strong>Turn all off</strong> clears them.
          </p>
        </Section>

        <Section id="presets" title="Presets">
          <p>
            The twelve built-in looks are {PRESETS.map((p) => p.name).join(', ')}. Their thumbnails are drawn by the real engine on your media. Choosing one replaces the look and keeps your width, font and preview quality, with a brief glitch on the preview.
          </p>
          <p>
            <strong>Save as preset</strong> stores every setting under a name, in this browser only. Recent presets are listed at the top of the panel, and <strong>Save settings to a file</strong> in the Media panel writes the whole project's settings to a JSON file you can load later.
          </p>
        </Section>

        <Section id="video" title="Working with video">
          <ul>
            <li>Every frame is converted, in sync with the original, at the clip's own timing and shape.</li>
            <li>Speeds from 0.25× to 2×, looping, scrubbing, and frame-by-frame stepping with the arrow keys.</li>
            <li>
              <strong>Trim</strong> sets the range used for looping, caching and export. Drag the markers on the timeline or use the sliders in the Video panel.
            </li>
            <li>
              <strong>Adaptive preview quality</strong> lowers the preview width during playback if it can't keep up, and restores it when you pause. Exports are never affected.
            </li>
            <li>
              <strong>Cache preview frames</strong> converts the trimmed range ahead of time so playback only has to draw. Cached stretches show on the timeline. They are held in memory and dropped when a look setting changes.
            </li>
            <li>Sound plays muted until you turn it on, so a clip never surprises you.</li>
          </ul>
        </Section>

        <Section id="reels" title="Reels mode">
          <p>
            Reels mode sets a 9:16 frame, a black background, stronger color and a light RGB split and glow, and exports at 1080 × 1920 and 30 frames per second. You can add a title, a caption, an @username, a watermark, a progress bar, an animated intro and an outro. The overlays are drawn into the video itself, so the file is the art, not a screenshot of the editor. Other aspect ratios (4:5, 1:1, 16:9) and a choice between filling the frame or showing everything are in the same panel.
          </p>
        </Section>

        <Section id="export" title="Exporting">
          <table className="doc-table">
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col">What you get</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">MP4</th>
                <td>H.264 video, encoded frame by frame with WebCodecs and written as a real MP4. Sound is AAC where the browser can encode it, and Opus inside the MP4 where it can't. If the browser can't encode frame by frame, it records in real time instead.</td>
              </tr>
              <tr>
                <th scope="row">WebM</th>
                <td>VP9 or VP8 video with Opus sound.</td>
              </tr>
              <tr>
                <th scope="row">GIF</th>
                <td>Up to 900 frames, 32 to 256 colors, optional dithering, loops or plays once. GIF can't carry sound.</td>
              </tr>
              <tr>
                <th scope="row">PNG and JPG</th>
                <td>The finished art at the size you choose, up to 5120 pixels on the long side. PNG can have a transparent background.</td>
              </tr>
              <tr>
                <th scope="row">HTML</th>
                <td>One self-contained page with the characters in color on a black background. Text is escaped, and effects that bend or tint the picture are not included.</td>
              </tr>
              <tr>
                <th scope="row">TXT</th>
                <td>The characters of the frame as plain text.</td>
              </tr>
            </tbody>
          </table>
          <p>
            You choose resolution, frame rate, range and quality. A live preview shows the frame being rendered, and you can cancel at any time. A file is only offered for saving once it has really been written, and the result shows its size, dimensions, length and codecs.
          </p>
          <p>
            <strong>Sound is never dropped quietly.</strong> If a format or browser can't keep it, the export screen says so before you start, or the export stops with a message. GIFs are silent, and you are told.
          </p>
          <p>The quick actions above the preview copy a frame as text or save it as a PNG at 1920 pixels.</p>
        </Section>

        <Section id="shortcuts" title="Keyboard shortcuts">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <h3>{group.title}</h3>
              <dl className="doc-keys">
                {group.items.map(([keys, label]) => (
                  <div key={label}>
                    <dt>
                      {keys.map((k, i) => (
                        <span key={k}>
                          {i > 0 && <span className="plus">+</span>}
                          <Kbd>{k}</Kbd>
                        </span>
                      ))}
                    </dt>
                    <dd>{label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </Section>

        <Section id="privacy" title="Privacy">
          <ul>
            <li>Files are read, converted and exported on this device. Nothing is uploaded to any server, and no AI service is involved in the conversion.</li>
            <li>No account, backend or paid key is needed for any feature.</li>
            <li>
              The browser keeps only your settings, saved presets, preferences and a short log of what you opened and exported. It never keeps your media, which is gone when the tab closes or reloads.
            </li>
            <li>
              <strong>Clear project</strong> removes the loaded file and resets everything. <strong>Delete saved settings and presets</strong> (Media panel, Privacy) empties what the app stored in the browser. Temporary frames, object URLs and caches are released whenever media is removed or replaced.
            </li>
            <li>Text you type is only ever drawn onto the canvas or escaped before it is placed in an exported page.</li>
          </ul>
        </Section>

        <Section id="support" title="Browser support">
          <p>
            The studio is built and tested in Chromium-based browsers. It uses WebGL 2, Web Workers, OffscreenCanvas and WebCodecs where they exist, and steps down where they don't:
          </p>
          <ul>
            <li>Without WebGL 2, a basic renderer draws the art and the effects that bend or tint the picture are switched off. Character effects still work.</li>
            <li>Without a worker or OffscreenCanvas, conversion runs on the main thread.</li>
            <li>Without WebCodecs, MP4 and WebM are recorded in real time, if the browser can record them. Otherwise the format is shown as unavailable.</li>
            <li>No FFmpeg download is needed. MP4, WebM and GIF files are written by the app itself.</li>
          </ul>
        </Section>

        <Section id="trouble" title="Troubleshooting">
          <dl className="doc-list">
            <dt>A video won't open</dt>
            <dd>The browser may not decode its codec. Convert it to H.264 MP4 or VP9 WEBM and try again.</dd>
            <dt>The preview is slow</dt>
            <dd>Lower the width in Image, set preview quality to Low, leave adaptive quality on, or cache the preview frames.</dd>
            <dt>Characters look different after export</dt>
            <dd>Fonts other than the built-in one depend on what is installed. Use Anonymous Pro for a result that looks the same everywhere.</dd>
            <dt>An export stops with an error</dt>
            <dd>Try a smaller resolution, a shorter range, the other video format, or switch on real-time recording in the export options.</dd>
            <dt>The Save button says saving isn't available</dt>
            <dd>Some embedded views block downloads. Open the app in its own browser tab and save from there.</dd>
          </dl>
        </Section>
      </article>
    </div>
  );
}
