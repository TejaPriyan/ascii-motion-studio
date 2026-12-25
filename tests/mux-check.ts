/**
 * Checks the MP4 writer with real H.264 + AAC packets from ffmpeg (not every browser
 * can encode AAC). Usage: tsx tests/mux-check.ts <work dir>
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { EncodedAudio, EncodedPacket } from '../src/engine/audioProcessor';
import { muxMp4 } from '../src/engine/muxers/mp4Muxer';

const dir = process.argv[2] ?? '.';
mkdirSync(dir, { recursive: true });
const source = path.join(dir, 'source.mp4');
const output = path.join(dir, 'remuxed.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000:duration=3', '-ac', '2', '-c:v', 'libx264', '-bf', '3', '-g', '30', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source]);

interface Probe {
  streams: { codec_type: string; extradata: string }[];
  packets: { codec_type: string; pts_time: string; duration_time: string; size: string; pos: string; flags: string }[];
}
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_packets', '-show_data', '-of', 'json', source], { maxBuffer: 1 << 28 }).toString()) as Probe;

/** ffprobe prints extradata as an xxd-style dump. */
const hexDump = (dump: string) =>
  Uint8Array.from(
    dump.split('\n').flatMap((line) => (/^[0-9a-f]{8}: /.test(line) ? line.slice(10, 49).replace(/\s/g, '').match(/../g) ?? [] : [])).map((h) => parseInt(h, 16)),
  );

const file = readFileSync(source);
const packets = (type: string): EncodedPacket[] =>
  probe.packets
    .filter((p) => p.codec_type === type)
    .map((p) => ({
      data: new Uint8Array(file.subarray(Number(p.pos), Number(p.pos) + Number(p.size))),
      timestamp: Math.round(Number(p.pts_time) * 1e6),
      duration: Math.round(Number(p.duration_time) * 1e6),
      key: p.flags.includes('K'),
    }));

const video = packets('video');
const start = Math.min(...video.map((p) => p.timestamp));
for (const p of video) p.timestamp -= start;
const audio: EncodedAudio = {
  codec: 'aac',
  sampleRate: 48000,
  channels: 2,
  description: hexDump(probe.streams.find((s) => s.codec_type === 'audio')!.extradata),
  preSkip: 0,
  packets: packets('audio'),
};
const description = hexDump(probe.streams.find((s) => s.codec_type === 'video')!.extradata);
const blob = muxMp4({ width: 320, height: 240, description, colorSpace: null, packets: video }, audio);
writeFileSync(output, Buffer.from(await blob.arrayBuffer()));

const frames = (f: string) =>
  execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-f', 'framemd5', '-'])
    .toString()
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(',').pop()!.trim());
const a = frames(source);
const b = frames(output);
const sound = (f: string) => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:a', '-f', 's16le', '-ac', '2', '-']).length / 4 / 48000;
const info = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,profile,nb_frames,duration', '-of', 'compact', output]).toString();
const errors = execFileSync('ffmpeg', ['-v', 'error', '-i', output, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const reordered = video.some((p, i) => i > 0 && p.timestamp < video[i - 1]!.timestamp);

console.log(info.trim());
console.log({ bFramesReordered: reordered, sourceFrames: a.length, outputFrames: b.length, identicalFrames: a.length === b.length && a.every((h, i) => h === b[i]), audioSeconds: sound(output).toFixed(3), decodeErrors: errors || 'none' });
