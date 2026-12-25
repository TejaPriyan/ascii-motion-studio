/**
 * A small MP4 writer: H.264 video plus optional AAC or Opus audio, with the
 * index (`moov`) ahead of the data so files start playing immediately.
 */
import type { EncodedAudio, EncodedPacket } from '../audioProcessor';

export interface Mp4Video {
  width: number;
  height: number;
  /** AVCDecoderConfigurationRecord. */
  description: Uint8Array;
  colorSpace?: VideoColorSpaceInit | null;
  /** In decode order. */
  packets: EncodedPacket[];
}

const VIDEO_SCALE = 90000;
const MOVIE_SCALE = 1000;
const CHUNK_SECONDS = 0.5;

/* ── byte helpers ───────────────────────────────────────────────────────── */

type Bytes = Uint8Array;

function concat(parts: Bytes[]): Bytes {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const u8 = (...values: number[]) => new Uint8Array(values);
const u16 = (v: number) => u8((v >>> 8) & 255, v & 255);
const u24 = (v: number) => u8((v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const u32 = (v: number) => u8((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
const zeros = (n: number) => new Uint8Array(n);
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function words(values: number[]): Bytes {
  const out = new Uint8Array(values.length * 4);
  const view = new DataView(out.buffer);
  values.forEach((v, i) => view.setUint32(i * 4, v >>> 0));
  return out;
}

function box(type: string, ...parts: Bytes[]): Bytes {
  const body = concat(parts);
  return concat([u32(body.length + 8), ascii(type), body]);
}

const fullBox = (type: string, version: number, flags: number, ...parts: Bytes[]) =>
  box(type, u8(version), u24(flags), ...parts);

const IDENTITY = words([0x00010000, 0, 0, 0, 0x00010000, 0, 0, 0, 0x40000000]);

/* ── sample tables ──────────────────────────────────────────────────────── */

interface Sample {
  data: Bytes;
  /** Decode duration in track ticks. */
  delta: number;
  /** Presentation minus decode time, in track ticks. */
  offset: number;
  /** Decode time in seconds, for interleaving. */
  at: number;
  key: boolean;
}

interface Chunk {
  track: number;
  samples: Sample[];
  at: number;
}

function videoSamples(packets: EncodedPacket[]): Sample[] {
  const pts = packets.map((p) => Math.round((p.timestamp * VIDEO_SCALE) / 1e6));
  // The k-th packet in decode order gets the k-th earliest presentation time as
  // its decode time, which keeps decode times monotonic if frames are reordered.
  const dts = [...pts].sort((a, b) => a - b);
  const last = packets.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
  const tail =
    Math.round((last.duration * VIDEO_SCALE) / 1e6) ||
    (dts.length > 1 ? dts[dts.length - 1]! - dts[dts.length - 2]! : VIDEO_SCALE / 30);
  return packets.map((packet, i) => ({
    data: packet.data,
    delta: i + 1 < dts.length ? dts[i + 1]! - dts[i]! : tail,
    offset: pts[i]! - dts[i]!,
    at: (dts[i]! - dts[0]!) / VIDEO_SCALE,
    key: packet.key,
  }));
}

function audioSamples(audio: EncodedAudio): Sample[] {
  const rate = audio.sampleRate;
  const usual = audio.codec === 'opus' ? 960 : 1024;
  let at = 0;
  return audio.packets.map((packet) => {
    const delta = Math.round((packet.duration * rate) / 1e6) || usual;
    const sample = { data: packet.data, delta, offset: 0, at: at / rate, key: true };
    at += delta;
    return sample;
  });
}

function chunksOf(track: number, samples: Sample[]): Chunk[] {
  const out: Chunk[] = [];
  for (const sample of samples) {
    const current = out[out.length - 1];
    if (!current || sample.at - current.at >= CHUNK_SECONDS) {
      out.push({ track, samples: [sample], at: sample.at });
    } else {
      current.samples.push(sample);
    }
  }
  return out;
}

function runs(values: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const v of values) {
    const last = out[out.length - 1];
    if (last && last[1] === v) last[0]++;
    else out.push([1, v]);
  }
  return out;
}

function sampleTable(entry: Bytes, samples: Sample[], chunks: Chunk[], offsets: number[]): Bytes {
  const parts: Bytes[] = [fullBox('stsd', 0, 0, u32(1), entry)];

  const stts = runs(samples.map((s) => s.delta));
  parts.push(fullBox('stts', 0, 0, u32(stts.length), words(stts.flat())));

  if (samples.some((s) => s.offset !== 0)) {
    const ctts = runs(samples.map((s) => s.offset));
    const version = samples.some((s) => s.offset < 0) ? 1 : 0;
    parts.push(fullBox('ctts', version, 0, u32(ctts.length), words(ctts.flat())));
  }
  if (!samples.every((s) => s.key)) {
    const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
    parts.push(fullBox('stss', 0, 0, u32(keys.length), words(keys)));
  }

  const stsc: number[] = [];
  let previous = -1;
  chunks.forEach((chunk, i) => {
    if (chunk.samples.length !== previous) {
      stsc.push(i + 1, chunk.samples.length, 1);
      previous = chunk.samples.length;
    }
  });
  parts.push(fullBox('stsc', 0, 0, u32(stsc.length / 3), words(stsc)));
  parts.push(fullBox('stsz', 0, 0, u32(0), u32(samples.length), words(samples.map((s) => s.data.length))));
  parts.push(fullBox('stco', 0, 0, u32(offsets.length), words(offsets)));
  return box('stbl', ...parts);
}

/* ── sample entries ─────────────────────────────────────────────────────── */

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

function colorBox(space: VideoColorSpaceInit | null | undefined): Bytes[] {
  if (!space) return [];
  const p = PRIMARIES[space.primaries ?? ''];
  const t = TRANSFER[space.transfer ?? ''];
  const m = MATRIX[space.matrix ?? ''];
  if (p === undefined || t === undefined || m === undefined) return [];
  return [box('colr', ascii('nclx'), u16(p), u16(t), u16(m), u8(space.fullRange ? 0x80 : 0))];
}

function avcEntry(video: Mp4Video): Bytes {
  return box(
    'avc1',
    zeros(6),
    u16(1),
    zeros(16),
    u16(video.width),
    u16(video.height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    zeros(32),
    u16(0x0018),
    u16(0xffff),
    box('avcC', video.description),
    ...colorBox(video.colorSpace),
  );
}

function descriptor(tag: number, payload: Bytes): Bytes {
  const length: number[] = [payload.length & 0x7f];
  for (let rest = payload.length >>> 7; rest > 0; rest >>>= 7) length.unshift((rest & 0x7f) | 0x80);
  return concat([u8(tag, ...length), payload]);
}

function audioEntry(audio: EncodedAudio): Bytes {
  const head = [zeros(6), u16(1), zeros(8), u16(audio.channels), u16(16), zeros(4), u32(audio.sampleRate * 65536)];
  if (audio.codec === 'opus') {
    const view = new DataView(audio.description.buffer, audio.description.byteOffset);
    const gain = audio.description.length >= 18 ? view.getUint16(16, true) : 0;
    const dOps = box('dOps', u8(0, audio.channels), u16(audio.preSkip), u32(audio.sampleRate), u16(gain), u8(0));
    return box('Opus', ...head, dOps);
  }
  const bytes = audio.packets.reduce((n, p) => n + p.data.length, 0);
  const seconds = audio.packets.reduce((n, p) => n + p.duration, 0) / 1e6 || 1;
  const bitrate = Math.round((bytes * 8) / seconds);
  const specific = descriptor(0x05, audio.description);
  const config = descriptor(0x04, concat([u8(0x40, 0x15), u24(0), u32(bitrate), u32(bitrate), specific]));
  const es = descriptor(0x03, concat([u16(0), u8(0), config, descriptor(0x06, u8(0x02))]));
  return box('mp4a', ...head, fullBox('esds', 0, 0, es));
}

/* ── tracks ─────────────────────────────────────────────────────────────── */

interface Track {
  id: number;
  kind: 'video' | 'audio';
  scale: number;
  samples: Sample[];
  chunks: Chunk[];
  entry: Bytes;
  width: number;
  height: number;
  /** Ticks to skip at the start (codec delay). */
  skip: number;
}

const ticks = (t: Track) => t.samples.reduce((n, s) => n + s.delta, 0);
const movieDuration = (t: Track) => Math.round(((ticks(t) - t.skip) * MOVIE_SCALE) / t.scale);

function trackBox(track: Track, offsets: number[], limit: number): Bytes {
  const video = track.kind === 'video';
  // Sound is encoded in whole packets; don't let its padding outlast the picture.
  const duration = Math.min(limit, movieDuration(track));
  const tkhd = fullBox(
    'tkhd',
    0,
    3,
    words([0, 0, track.id, 0, duration, 0, 0]),
    u16(0),
    u16(0),
    u16(video ? 0 : 0x0100),
    u16(0),
    IDENTITY,
    u32(track.width * 65536),
    u32(track.height * 65536),
  );
  const parts: Bytes[] = [tkhd];
  // Video presentation starts at zero. Audio gets an edit for codec delay and length.
  if (!video) {
    parts.push(box('edts', fullBox('elst', 0, 0, u32(1), words([duration, track.skip]), u16(1), u16(0))));
  }
  const mdhd = fullBox('mdhd', 0, 0, words([0, 0, track.scale, ticks(track)]), u16(0x55c4), u16(0));
  const hdlr = fullBox(
    'hdlr',
    0,
    0,
    u32(0),
    ascii(video ? 'vide' : 'soun'),
    zeros(12),
    ascii(video ? 'VideoHandler\0' : 'SoundHandler\0'),
  );
  const header = video ? fullBox('vmhd', 0, 1, zeros(8)) : fullBox('smhd', 0, 0, zeros(4));
  const dinf = box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)));
  const stbl = sampleTable(track.entry, track.samples, track.chunks, offsets);
  parts.push(box('mdia', mdhd, hdlr, box('minf', header, dinf, stbl)));
  return box('trak', ...parts);
}

function movie(tracks: Track[], offsets: number[][]): Bytes {
  const duration = movieDuration(tracks[0]!);
  const mvhd = fullBox(
    'mvhd',
    0,
    0,
    words([0, 0, MOVIE_SCALE, duration, 0x00010000]),
    u16(0x0100),
    zeros(10),
    IDENTITY,
    zeros(24),
    u32(tracks.length + 1),
  );
  return box('moov', mvhd, ...tracks.map((t, i) => trackBox(t, offsets[i]!, duration)));
}

export function muxMp4(video: Mp4Video, audio: EncodedAudio | null): Blob {
  if (!video.packets.length) throw new Error('There are no video frames to write.');
  const tracks: Track[] = [];
  const add = (partial: Omit<Track, 'id' | 'chunks'>) => {
    const id = tracks.length + 1;
    tracks.push({ ...partial, id, chunks: chunksOf(id, partial.samples) });
  };
  add({
    kind: 'video',
    scale: VIDEO_SCALE,
    samples: videoSamples(video.packets),
    entry: avcEntry(video),
    width: video.width,
    height: video.height,
    skip: 0,
  });
  if (audio && audio.packets.length) {
    add({
      kind: 'audio',
      scale: audio.sampleRate,
      samples: audioSamples(audio),
      entry: audioEntry(audio),
      width: 0,
      height: 0,
      skip: audio.preSkip,
    });
  }

  const order = tracks.flatMap((t) => t.chunks).sort((a, b) => a.at - b.at || a.track - b.track);
  const chunkBytes = (c: Chunk) => c.samples.reduce((n, s) => n + s.data.length, 0);
  const payload = order.reduce((n, c) => n + chunkBytes(c), 0);

  const brands = audio?.codec === 'opus' ? ['isom', 'iso2', 'avc1', 'iso6', 'mp41'] : ['isom', 'iso2', 'avc1', 'mp41'];
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii(brands.join('')));

  const offsetsFrom = (start: number): number[][] => {
    const table = tracks.map(() => [] as number[]);
    let position = start;
    for (const chunk of order) {
      table[chunk.track - 1]!.push(position);
      position += chunkBytes(chunk);
    }
    return table;
  };
  // Offsets are fixed width, so one dry run gives the exact size of `moov`.
  const size = movie(tracks, offsetsFrom(0)).length;
  const start = ftyp.length + size + 8;
  if (start + payload > 0xffffffff) throw new Error('The video would be larger than 4 GB. Shorten it or lower the quality.');
  const moov = movie(tracks, offsetsFrom(start));

  const parts: BlobPart[] = [ftyp, moov, u32(payload + 8), ascii('mdat')] as BlobPart[];
  for (const chunk of order) for (const sample of chunk.samples) parts.push(sample.data as BlobPart);
  return new Blob(parts, { type: 'video/mp4' });
}
