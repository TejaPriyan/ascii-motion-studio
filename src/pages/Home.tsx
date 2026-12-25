import { LuArrowLeftRight, LuClapperboard, LuShieldCheck } from 'react-icons/lu';
import { PresetCarousel } from './PresetCarousel';
import { navigate } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { BustHero } from './BustHero';

const STEPS = [
  {
    title: 'Open a picture or a clip',
    body: 'Drop in a JPG, PNG, WEBP or BMP, or an MP4, MOV or WEBM. No file handy? The samples are generated right here.',
  },
  {
    title: 'Shape the look',
    body: 'Pick a character set and a color mode, then layer any of 27 effects, from RGB split and glitch to Matrix rain. Or start from one of 12 presets.',
  },
  {
    title: 'Export what you made',
    body: 'Save an MP4, WebM or GIF, a PNG or JPG at any size, or the art itself as an HTML page or plain text. Reels mode gives you a 1080 × 1920 vertical video.',
  },
];

const FACTS = [
  {
    title: 'Every character is measured',
    body: 'Each cell is picked from the pixels it replaces, using real brightness (0.299 red, 0.587 green, 0.114 blue) and corrected for the shape of a character.',
  },
  {
    title: 'Built to stay smooth',
    body: 'Conversion runs in Web Workers, drawing runs on the GPU, and finished frames are cached, so sliders and playback keep up.',
  },
  {
    title: 'Exports are real files',
    body: 'MP4 is encoded as MP4, never a renamed WebM. Sound is kept, or you are told why it could not be.',
  },
  {
    title: 'Private by design',
    body: 'Files are read and converted on this device. Nothing is uploaded, and there is no account, backend or API key.',
  },
];

export function Home() {
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-copy">
          <h1>Turn any picture or clip into living ASCII art</h1>
          <p className="lead">
            Drop in a photo or a video and the studio rebuilds it from characters, in color, then animates it with effects you can tune. It all happens in your browser.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-lg" href="#studio">
              <LuClapperboard size={18} aria-hidden="true" />
              Open the studio
            </a>
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => {
                navigate('studio');
                void runtime.loadDemo('bust');
              }}
            >
              Try a sample
            </button>
          </div>
          <p className="hero-note">
            <LuShieldCheck size={15} aria-hidden="true" />
            Your files stay on this device. No upload, no account, no key.
          </p>
        </div>
        <div className="hero-art">
          <BustHero />
          <p className="hero-caption">
            <LuArrowLeftRight size={13} aria-hidden="true" /> Move your pointer over it. This is the same engine the studio uses.
          </p>
        </div>
      </section>

      <div className="rgb-rule" aria-hidden="true" />

      <section className="home-section" aria-labelledby="home-looks">
        <div className="section-head">
          <h2 id="home-looks">Start from a look</h2>
          <a className="link" href="#presets">
            See all presets
          </a>
        </div>
        <PresetCarousel />
      </section>

      <section className="home-section" aria-labelledby="home-how">
        <h2 id="home-how">How it works</h2>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="step-no" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-section" aria-labelledby="home-facts">
        <h2 id="home-facts">Under the hood</h2>
        <dl className="facts">
          {FACTS.map((fact) => (
            <div key={fact.title}>
              <dt>{fact.title}</dt>
              <dd>{fact.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="home-foot">
        <p>
          ASCII Motion Studio runs entirely in your browser. Read the <a href="#docs">documentation</a> or open the <a href="#studio">studio</a>.
        </p>
      </footer>
    </div>
  );
}
