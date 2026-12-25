import { LuAtSign } from 'react-icons/lu';

/** An @ printed three times, slightly out of register: the look the app produces. */
export function Logo({ size = 28 }: { size?: number }) {
  const glyph = Math.round(size * 0.74);
  return (
    <span className="logo-mark" style={{ width: size, height: size }} aria-hidden="true">
      <LuAtSign className="logo-r" size={glyph} strokeWidth={2.4} />
      <LuAtSign className="logo-v" size={glyph} strokeWidth={2.4} />
      <LuAtSign className="logo-c" size={glyph} strokeWidth={2.4} />
    </span>
  );
}
