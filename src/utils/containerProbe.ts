/**
 * Reads just enough of an MP4/MOV or WebM header to learn the codecs, the real
 * frame rate and whether there is an audio track. Browsers don't expose these.
 */

export interface ContainerInfo {
  container: 'mp4' | 'webm' | 'unknown';
  videoCodec: string;
  audioCodec: string;
  hasAudio: boolean | null;
  hasVideo: boolean | null;
  fps: number | null;
}

const empty = (): ContainerInfo => ({
  container: 'unknown',
  videoCodec: '',
  audioCodec: '',
  hasAudio: null,
  hasVideo: null,
  fps: null,
});

async function read(blob: Blob, start: number, length: number): Promise<DataView> {
  return new DataView(await blob.slice(start, start + length).arrayBuffer());
}

const fourcc = (v: DataView, o: number) =>
  String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

/* ── MP4 / MOV ──────────────────────────────────────────────────────────── */

interface Box {
  type: string;
  start: number;
  end: number;
}

function boxes(v: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  let o = start;
  while (o + 8 <= end) {
    let size = v.getUint32(o);
    const type = fourcc(v, o + 4);
    let header = 8;
    if (size === 1 && o + 16 <= end) {
      size = v.getUint32(o + 8) * 2 ** 32 + v.getUint32(o + 12);
      header = 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < header) break;
    out.push({ type, start: o + header, end: Math.min(end, o + size) });
    o += size;
  }
  return out;
}

const child = (v: DataView, parent: Box, type: string) =>
  boxes(v, parent.start, parent.end).find((b) => b.type === type);

function parseMoov(v: DataView, info: ContainerInfo): void {
  info.hasAudio = false;
  info.hasVideo = false;
  for (const trak of boxes(v, 0, v.byteLength).filter((b) => b.type === 'trak')) {
    const mdia = child(v, trak, 'mdia');
    if (!mdia) continue;
    const hdlr = child(v, mdia, 'hdlr');
    const mdhd = child(v, mdia, 'mdhd');
    const minf = child(v, mdia, 'minf');
    const stbl = minf && child(v, minf, 'stbl');
    if (!hdlr || hdlr.start + 12 > hdlr.end) continue;
    const handler = fourcc(v, hdlr.start + 8);
    const stsd = stbl && child(v, stbl, 'stsd');
    const codec = stsd && stsd.start + 16 <= stsd.end ? fourcc(v, stsd.start + 12) : '';
    if (handler === 'soun') {
      info.hasAudio = true;
      info.audioCodec = codec;
    } else if (handler === 'vide') {
      info.hasVideo = true;
      info.videoCodec = codec;
      const stts = stbl && child(v, stbl, 'stts');
      if (mdhd && stts && mdhd.start < mdhd.end && stts.start + 8 <= stts.end) {
        const version = v.getUint8(mdhd.start);
        const tsOffset = version === 1 ? 20 : 12;
        if (mdhd.start + tsOffset + 4 > mdhd.end) continue;
        const timescale = v.getUint32(mdhd.start + tsOffset);
        if (timescale === 0) continue;
        const entries = v.getUint32(stts.start + 4);
        let samples = 0;
        let ticks = 0;
        for (let i = 0; i < entries && stts.start + 16 + i * 8 <= stts.end; i++) {
          const count = v.getUint32(stts.start + 8 + i * 8);
          const delta = v.getUint32(stts.start + 12 + i * 8);
          samples += count;
          ticks += count * delta;
        }
        // Fragmented files keep their samples elsewhere, so this can be empty.
        if (samples > 1 && ticks > 0) info.fps = samples / (ticks / timescale);
      }
    }
  }
}

async function probeMp4(blob: Blob, info: ContainerInfo): Promise<void> {
  info.container = 'mp4';
  let offset = 0;
  for (let i = 0; i < 64 && offset + 8 <= blob.size; i++) {
    const head = await read(blob, offset, 16);
    let size = head.getUint32(0);
    const type = fourcc(head, 4);
    let header = 8;
    if (size === 1) {
      size = head.getUint32(8) * 2 ** 32 + head.getUint32(12);
      header = 16;
    } else if (size === 0) {
      size = blob.size - offset;
    }
    if (size < header) return;
    if (type === 'moov') {
      if (size > 64 * 1024 ** 2) return;
      parseMoov(await read(blob, offset + header, size - header), info);
      return;
    }
    offset += size;
  }
}

/* ── WebM / Matroska ────────────────────────────────────────────────────── */

function vint(v: DataView, o: number, keepMarker: boolean): { value: number; length: number } | null {
  if (o >= v.byteLength) return null;
  const first = v.getUint8(o);
  if (first === 0) return null;
  let length = 1;
  while (!(first & (0x80 >> (length - 1)))) length++;
  if (o + length > v.byteLength) return null;
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const b = v.getUint8(o + i);
    value = value * 256 + b;
    allOnes = allOnes && b === 0xff;
  }
  return { value: !keepMarker && allOnes ? -1 : value, length };
}

function walkEbml(
  v: DataView,
  start: number,
  end: number,
  visit: (id: number, from: number, to: number) => boolean | void,
): void {
  let o = start;
  while (o < end) {
    const id = vint(v, o, true);
    if (!id) return;
    const size = vint(v, o + id.length, false);
    if (!size) return;
    const from = o + id.length + size.length;
    const to = size.value < 0 ? end : Math.min(end, from + size.value);
    if (visit(id.value, from, to) === false) return;
    o = to;
  }
}

function uint(v: DataView, from: number, to: number): number {
  let n = 0;
  for (let i = from; i < to; i++) n = n * 256 + v.getUint8(i);
  return n;
}

function text(v: DataView, from: number, to: number): string {
  let s = '';
  for (let i = from; i < to; i++) {
    const c = v.getUint8(i);
    if (c) s += String.fromCharCode(c);
  }
  return s;
}

async function probeWebm(blob: Blob, info: ContainerInfo): Promise<void> {
  info.container = 'webm';
  const v = await read(blob, 0, Math.min(blob.size, 4 * 1024 ** 2));
  walkEbml(v, 0, v.byteLength, (id, from, to) => {
    if (id !== 0x18538067) return; // Segment
    walkEbml(v, from, to, (sid, sfrom, sto) => {
      if (sid === 0x1f43b675) return false; // first Cluster: tracks are behind us
      if (sid !== 0x1654ae6b) return; // Tracks
      info.hasAudio = false;
      info.hasVideo = false;
      walkEbml(v, sfrom, sto, (tid, tfrom, tto) => {
        if (tid !== 0xae) return; // TrackEntry
        let type = 0;
        let codec = '';
        let frameNs = 0;
        walkEbml(v, tfrom, tto, (eid, a, b) => {
          if (eid === 0x83) type = uint(v, a, b);
          else if (eid === 0x86) codec = text(v, a, b);
          else if (eid === 0x23e383) frameNs = uint(v, a, b);
        });
        if (type === 1) {
          info.hasVideo = true;
          info.videoCodec = codec;
          if (frameNs > 0) info.fps = 1e9 / frameNs;
        } else if (type === 2) {
          info.hasAudio = true;
          info.audioCodec = codec;
        }
      });
      return false;
    });
    return false;
  });
}

export async function probeContainer(blob: Blob): Promise<ContainerInfo> {
  const info = empty();
  try {
    if (blob.size < 12) return info;
    const head = await read(blob, 0, 12);
    if (head.getUint32(0) === 0x1a45dfa3) await probeWebm(blob, info);
    else if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(fourcc(head, 4))) {
      await probeMp4(blob, info);
    }
  } catch {
    // A damaged header only means we know less; the video element decides.
  }
  if (info.fps !== null && (info.fps < 1 || info.fps > 240)) info.fps = null;
  return info;
}

const CODEC_NAMES: Record<string, string> = {
  avc1: 'H.264',
  avc3: 'H.264',
  hvc1: 'HEVC (H.265)',
  hev1: 'HEVC (H.265)',
  vp08: 'VP8',
  vp09: 'VP9',
  av01: 'AV1',
  mp4v: 'MPEG-4 Part 2',
  apcn: 'Apple ProRes',
  apch: 'Apple ProRes',
  apcs: 'Apple ProRes',
  apco: 'Apple ProRes',
  ap4h: 'Apple ProRes',
  jpeg: 'Motion JPEG',
  V_VP8: 'VP8',
  V_VP9: 'VP9',
  V_AV1: 'AV1',
  'V_MPEG4/ISO/AVC': 'H.264',
  'V_MPEGH/ISO/HEVC': 'HEVC (H.265)',
  mp4a: 'AAC',
  Opus: 'Opus',
  A_OPUS: 'Opus',
  A_VORBIS: 'Vorbis',
};

export function codecName(code: string): string {
  return CODEC_NAMES[code] ?? code;
}
