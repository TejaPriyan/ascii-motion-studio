import { LuImage } from 'react-icons/lu';
import { Button } from '../components/controls';
import { PresetGallery } from '../components/PresetGallery';
import { navigate, useMediaInfo } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';

export function Explore() {
  const info = useMediaInfo();
  return (
    <div className="explore">
      <header className="explore-head">
        <h1>Explore presets</h1>
        <p className="lead">
          Twelve complete looks, plus any you have saved. Every preview below is drawn by the real engine on {info ? `your file, ${info.name}` : 'the built-in portrait'}.
        </p>
        {!info && (
          <div className="explore-actions">
            <Button
              icon={LuImage}
              onClick={() => {
                navigate('studio');
                void runtime.loadDemo('bust');
              }}
            >
              Open the sample in the studio
            </Button>
            <span className="field-hint">Or open your own file in the studio and come back to see the presets on it.</span>
          </div>
        )}
      </header>
      <PresetGallery size="large" actionLabel="Use in the studio" onChosen={() => navigate('studio')} />
    </div>
  );
}
