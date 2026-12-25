import type { IconType } from 'react-icons';
import { LuImage, LuLayoutGrid, LuPalette, LuSparkles, LuType, LuUpload, LuVideo } from 'react-icons/lu';
import type { SectionId } from '../store/store';

export const SECTIONS: { id: SectionId; label: string; icon: IconType }[] = [
  { id: 'media', label: 'Media', icon: LuUpload },
  { id: 'image', label: 'Image', icon: LuImage },
  { id: 'video', label: 'Video', icon: LuVideo },
  { id: 'characters', label: 'Characters', icon: LuType },
  { id: 'color', label: 'Color', icon: LuPalette },
  { id: 'effects', label: 'Effects', icon: LuSparkles },
  { id: 'presets', label: 'Presets', icon: LuLayoutGrid },
];
