/**
 * Audio for video export: decode the source file's sound, cut it to the exported
 * range and re-encode it. Everything happens in the browser.
 */

export const AUDIO_RATE = 48000;

export type AudioCodecId = 'aac' | 'opus';

export interface PcmClip {
  /** One or two planes of 32-bit samples at {@link AUDIO_RATE}. */
  channels: Float32Array[];
  frames: number;
}

export interface EncodedPacket {
  data: Uint8Array;
  /** Microseconds. */
  timestamp: number;
  duration: number;
  key: boolean;
}

export interface EncodedAudio {
  codec: AudioCodecId;
  sampleRate: number;
  channels: number;
  /** AudioSpecificConfig for AAC, OpusHead for Opus. */
  description: Uint8Array;
  /** Samples the decoder must throw away at the start. */
  preSkip: number;
  packets: EncodedPacket[];
}

type OfflineContextCtor = typeof OfflineAudioContext;

function offlineContext(): OfflineContextCtor {
  const w = globalThis as unknown as {
    OfflineAudioContext?: OfflineContextCtor;
    webkitOfflineAudioContext?: OfflineContextCtor;
  };
  const Ctor = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Ctor) throw new Error('this browser has no audio decoder');
  return Ctor;
}

/** Fold surround layouts down to stereo (order: L R C LFE Ls Rs). */
function planes(buffer: AudioBuffer): Float32Array[] {
  if (buffer.numberOfChannels <= 2) {
    return Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  }
  const left = Float32Array.from(buffer.getChannelData(0));
  const right = Float32Array.from(buffer.getChannelData(1));
  if (buffer.numberOfChannels >= 6) {
    const center = buffer.getChannelData(2);
    const sl = buffer.getChannelData(4);
    const sr = buffer.getChannelData(5);
    for (let i = 0; i < left.length; i++) {
      left[i] = Math.max(-1, Math.min(1, left[i]! + 0.707 * (center[i]! + sl[i]!)));
      right[i] = Math.max(-1, Math.min(1, right[i]! + 0.707 * (center[i]! + sr[i]!)));
    }
  }
  return [left, right];
}

/** Decode and cut `[start, end)` seconds. Resamples to 48 kHz on the way. */
export async function decodeAudioClip(file: Blob, start: number, end: number): Promise<PcmClip> {
  const Ctor = offlineContext();
  const context = new Ctor(2, 1, AUDIO_RATE);
  let buffer: AudioBuffer;
  try {
    buffer = await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error("the browser couldn't decode the audio track");
  }
  const from = Math.max(0, Math.min(buffer.length, Math.round(start * AUDIO_RATE)));
  const to = Math.max(from, Math.min(buffer.length, Math.round(end * AUDIO_RATE)));
  if (to - from < 1) throw new Error('the audio track is empty over this range');
  return { channels: planes(buffer).map((p) => p.slice(from, to)), frames: to - from };
}

const ENCODER_CODEC: Record<AudioCodecId, string> = { aac: 'mp4a.40.2', opus: 'opus' };

function encoderConfig(codec: AudioCodecId, channels: number): AudioEncoderConfig {
  return {
    codec: ENCODER_CODEC[codec],
    sampleRate: AUDIO_RATE,
    numberOfChannels: channels,
    bitrate: channels > 1 ? 160_000 : 96_000,
  };
}

export async function canEncodeAudio(codec: AudioCodecId, channels = 2): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  try {
    const result = await AudioEncoder.isConfigSupported(encoderConfig(codec, channels));
    return Boolean(result.supported);
  } catch {
    return false;
  }
}

export function opusHead(channels: number, preSkip: number): Uint8Array {
  const head = new Uint8Array(19);
  head.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, channels]);
  const view = new DataView(head.buffer);
  view.setUint16(10, preSkip, true);
  view.setUint32(12, AUDIO_RATE, true);
  return head;
}

/** AudioSpecificConfig for AAC-LC at 48 kHz. */
export function aacConfig(channels: number): Uint8Array {
  const frequencyIndex = 3;
  return new Uint8Array([(2 << 3) | (frequencyIndex >> 1), ((frequencyIndex & 1) << 7) | (channels << 3)]);
}

function copyBytes(source: AllowSharedBufferSource): Uint8Array {
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();
  }
  return new Uint8Array(source).slice();
}

export async function encodeAudio(
  clip: PcmClip,
  codec: AudioCodecId,
  signal: AbortSignal,
): Promise<EncodedAudio> {
  const channels = clip.channels.length;
  const packets: EncodedPacket[] = [];
  let description: Uint8Array | null = null;
  let failure: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data, timestamp: chunk.timestamp, duration: chunk.duration ?? 0, key: true });
      const found = metadata?.decoderConfig?.description;
      if (found && !description) description = copyBytes(found);
    },
    error: (error) => (failure = error),
  });
  try {
    encoder.configure(encoderConfig(codec, channels));
    // Opus delays its output by 312 samples; pad so the tail isn't cut off.
    const pad = codec === 'opus' ? 312 : 0;
    const total = clip.frames + pad;
    const step = 4800;
    for (let offset = 0; offset < total; offset += step) {
      signal.throwIfAborted();
      if (failure) throw failure;
      const frames = Math.min(step, total - offset);
      const data = new Float32Array(frames * channels);
      clip.channels.forEach((plane, c) => {
        data.set(plane.subarray(offset, Math.min(plane.length, offset + frames)), c * frames);
      });
      const audio = new AudioData({
        format: 'f32-planar',
        sampleRate: AUDIO_RATE,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset * 1e6) / AUDIO_RATE),
        data,
      });
      encoder.encode(audio);
      audio.close();
      while (encoder.encodeQueueSize > 12 && !failure) {
        // Wait for the encoder itself: timers are throttled in background tabs.
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 100);
          encoder.addEventListener(
            'dequeue',
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (!packets.length) throw new Error('the audio encoder produced nothing');

  let head: Uint8Array = description ?? (codec === 'opus' ? opusHead(channels, 312) : aacConfig(channels));
  let preSkip = 0;
  if (codec === 'opus') {
    const isHead = head.length >= 19 && head[0] === 0x4f && head[1] === 0x70;
    if (!isHead) head = opusHead(channels, 312);
    preSkip = head[10]! | (head[11]! << 8);
  }
  return { codec, sampleRate: AUDIO_RATE, channels, description: head, preSkip, packets };
}
