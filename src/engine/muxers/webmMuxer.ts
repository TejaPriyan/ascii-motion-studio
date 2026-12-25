/** A small WebM writer (VP8 or VP9, plus Opus) with duration and seek index. */
import type { EncodedAudio, EncodedPacket } from '../audioProcessor';

export interface WebmVideo {
  width: number;
  height: number;
  codec: 'V_VP8' | 'V_VP9';
  fps: number;
  colorSpace?: VideoColorSpaceInit | null;
  packets: EncodedPacket[];
}

type Bytes = Uint8Array;

const ID = {
  ebml: 0x1a45dfa3,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  info: 0x1549a966,
  tracks: 0x1654ae6b,
  cluster: 0x1f43b675,
  cues: 0x1c53bb6b,
  duration: 0x4489,
  timestampScale: 0x2ad7b1,
};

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

function bigEndian(value: number, width: number): number[] {
  const out = new Array<number>(width);
  let rest = value;
  for (let i = width - 1; i >= 0; i--) {
    out[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return out;
}

function widthOf(value: number): number {
  let width = 1;
  while (value >= 256 ** width) width++;
  return width;
}

const idBytes = (id: number) => bigEndian(id, widthOf(id));

/** Element size as an EBML variable-length integer. */
function sizeBytes(size: number): number[] {
  let width = 1;
  while (size >= 2 ** (7 * width) - 1) width++;
  const out = bigEndian(size, width);
  out[0] = out[0]! | (0x80 >> (width - 1));
  return out;
}

const header = (id: number, size: number): Bytes => new Uint8Array([...idBytes(id), ...sizeBytes(size)]);

function el(id: number, ...parts: Bytes[]): Bytes {
  const body = concat(parts);
  return concat([header(id, body.length), body]);
}

const uint = (id: number, value: number, width = widthOf(value)) =>
  el(id, new Uint8Array(bigEndian(value, width)));

function float(id: number, value: number): Bytes {
  const data = new Uint8Array(8);
  new DataView(data.buffer).setFloat64(0, value);
  return el(id, data);
}

const str = (id: number, value: string) => el(id, new TextEncoder().encode(value));

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };

function colorElements(space: VideoColorSpaceInit | null | undefined): Bytes[] {
  if (!space) return [];
  const p = PRIMARIES[space.primaries ?? ''];
  const t = TRANSFER[space.transfer ?? ''];
  const m = MATRIX[space.matrix ?? ''];
  if (p === undefined || t === undefined || m === undefined) return [];
  return [el(0x55b0, uint(0x55b1, m), uint(0x55b9, space.fullRange ? 2 : 1), uint(0x55ba, t), uint(0x55bb, p))];
}

interface Block {
  track: number;
  time: number;
  key: boolean;
  data: Bytes;
}

interface Cluster {
  time: number;
  blocks: Block[];
  cueTime: number | null;
}

function clustersOf(blocks: Block[]): Cluster[] {
  const out: Cluster[] = [];
  for (const block of blocks) {
    let current = out[out.length - 1];
    const elapsed = current ? block.time - current.time : 0;
    const keyframe = block.track === 1 && block.key;
    if (!current || (keyframe && elapsed >= 900) || elapsed >= 5000) {
      current = { time: block.time, blocks: [], cueTime: null };
      out.push(current);
    }
    if (keyframe && current.cueTime === null) current.cueTime = block.time;
    current.blocks.push(block);
  }
  return out;
}

function clusterParts(cluster: Cluster): Bytes[] {
  const parts: Bytes[] = [uint(0xe7, cluster.time)];
  for (const block of cluster.blocks) {
    const relative = block.time - cluster.time;
    const lead = new Uint8Array(4);
    lead[0] = 0x80 | block.track;
    new DataView(lead.buffer).setInt16(1, relative);
    lead[3] = block.key ? 0x80 : 0;
    parts.push(header(0xa3, lead.length + block.data.length), lead, block.data);
  }
  const length = parts.reduce((n, p) => n + p.length, 0);
  return [header(ID.cluster, length), ...parts];
}

export function muxWebm(video: WebmVideo, audio: EncodedAudio | null): Blob {
  if (!video.packets.length) throw new Error('There are no video frames to write.');
  if (audio && audio.codec !== 'opus') throw new Error('WebM audio has to be Opus.');
  const ms = (us: number) => Math.round(us / 1000);

  const blocks: Block[] = video.packets.map((p) => ({ track: 1, time: ms(p.timestamp), key: p.key, data: p.data }));
  const audioPackets: EncodedPacket[] = audio?.packets ?? [];
  for (const p of audioPackets) blocks.push({ track: 2, time: ms(p.timestamp), key: true, data: p.data });
  blocks.sort((a, b) => a.time - b.time || a.track - b.track);

  const videoEnd = Math.max(
    ...video.packets.map((p) => (p.timestamp + (p.duration || 1e6 / video.fps)) / 1000),
  );

  const info = el(
    ID.info,
    uint(ID.timestampScale, 1_000_000),
    str(0x4d80, 'ASCII Motion Studio'),
    str(0x5741, 'ASCII Motion Studio'),
    // The picture sets the length; audio padding past it is not part of the clip.
    float(ID.duration, videoEnd),
  );

  const entries: Bytes[] = [
    el(
      0xae,
      uint(0xd7, 1),
      uint(0x73c5, 1),
      uint(0x83, 1),
      uint(0x9c, 0),
      str(0x86, video.codec),
      uint(0x23e383, Math.round(1e9 / video.fps)),
      el(0xe0, uint(0xb0, video.width), uint(0xba, video.height), ...colorElements(video.colorSpace)),
    ),
  ];
  if (audio) {
    entries.push(
      el(
        0xae,
        uint(0xd7, 2),
        uint(0x73c5, 2),
        uint(0x83, 2),
        uint(0x9c, 0),
        str(0x86, 'A_OPUS'),
        el(0x63a2, audio.description),
        uint(0x56aa, Math.round((audio.preSkip * 1e9) / audio.sampleRate)),
        uint(0x56bb, 80_000_000),
        el(0xe1, float(0xb5, audio.sampleRate), uint(0x9f, audio.channels)),
      ),
    );
  }
  const tracks = el(ID.tracks, ...entries);

  // Positions are written eight bytes wide so the seek head has a fixed size.
  const seekHead = (positions: [number, number][]) =>
    el(
      ID.seekHead,
      ...positions.map(([id, position]) =>
        el(ID.seek, el(0x53ab, new Uint8Array(idBytes(id))), uint(0x53ac, position, 8)),
      ),
    );
  const placeholder: [number, number][] = [[ID.info, 0], [ID.tracks, 0], [ID.cues, 0]];
  const seekLength = seekHead(placeholder).length;

  const clusters = clustersOf(blocks);
  const encoded = clusters.map(clusterParts);
  let position = seekLength + info.length + tracks.length;
  const cuePoints: Bytes[] = [];
  encoded.forEach((parts, i) => {
    const cueTime = clusters[i]!.cueTime;
    if (cueTime !== null) {
      cuePoints.push(el(0xbb, uint(0xb3, cueTime), el(0xb7, uint(0xf7, 1), uint(0xf1, position))));
    }
    position += parts.reduce((n, p) => n + p.length, 0);
  });
  const cues = el(ID.cues, ...cuePoints);
  const seek = seekHead([
    [ID.info, seekLength],
    [ID.tracks, seekLength + info.length],
    [ID.cues, position],
  ]);

  const ebml = el(
    ID.ebml,
    uint(0x4286, 1),
    uint(0x42f7, 1),
    uint(0x42f2, 4),
    uint(0x42f3, 8),
    str(0x4282, 'webm'),
    uint(0x4287, 4),
    uint(0x4285, 2),
  );
  const segmentSize = position + cues.length;
  const parts = [ebml, header(ID.segment, segmentSize), seek, info, tracks, ...encoded.flat(), cues];
  return new Blob(parts as BlobPart[], { type: 'video/webm' });
}

/* ── repairing recorder output ──────────────────────────────────────────── */

interface Element {
  id: number;
  start: number;
  body: number;
  /** -1 when the size is unknown. */
  size: number;
}

function readElement(data: Bytes, at: number): Element | null {
  const vint = (o: number) => {
    const first = data[o];
    if (!first) return null;
    let width = 1;
    while (!(first & (0x80 >> (width - 1)))) width++;
    if (o + width > data.length) return null;
    return { width, first };
  };
  const id = vint(at);
  if (!id) return null;
  let value = 0;
  for (let i = 0; i < id.width; i++) value = value * 256 + data[at + i]!;
  const length = vint(at + id.width);
  if (!length) return null;
  const o = at + id.width;
  let size = length.first & (0xff >> length.width);
  let unknown = size === 0xff >> length.width;
  for (let i = 1; i < length.width; i++) {
    size = size * 256 + data[o + i]!;
    unknown = unknown && data[o + i] === 0xff;
  }
  return { id: value, start: at, body: o + length.width, size: unknown ? -1 : size };
}

/** MediaRecorder leaves out the duration, which breaks seeking. Add it. */
export async function addWebmDuration(blob: Blob, seconds: number): Promise<Blob> {
  const head = new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer());
  const ebml = readElement(head, 0);
  if (!ebml || ebml.id !== ID.ebml || ebml.size < 0) return blob;
  const segment = readElement(head, ebml.body + ebml.size);
  // With a known segment size or a seek head, inserting bytes would break offsets.
  if (!segment || segment.id !== ID.segment || segment.size !== -1) return blob;
  let at = segment.body;
  while (at < head.length) {
    const child = readElement(head, at);
    if (!child || child.size < 0 || child.id === ID.seekHead || child.id === ID.cluster) return blob;
    if (child.id === ID.info) {
      let scale = 1_000_000;
      for (let o = child.body; o < child.body + child.size; ) {
        const field = readElement(head, o);
        if (!field || field.size < 0) return blob;
        if (field.id === ID.duration) return blob;
        if (field.id === ID.timestampScale) {
          scale = 0;
          for (let i = 0; i < field.size; i++) scale = scale * 256 + head[field.body + i]!;
        }
        o = field.body + field.size;
      }
      const info = el(
        ID.info,
        head.slice(child.body, child.body + child.size),
        float(ID.duration, (seconds * 1e9) / scale),
      );
      return new Blob([blob.slice(0, child.start), info as BlobPart, blob.slice(child.body + child.size)], {
        type: blob.type,
      });
    }
    at = child.body + child.size;
  }
  return blob;
}
