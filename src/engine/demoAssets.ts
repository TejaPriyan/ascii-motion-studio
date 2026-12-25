/**
 * Built-in sample media. Everything is generated here in the browser, so trying the
 * studio needs no download and no upload. The files go through the normal loader.
 */
import { canEncodeAudio, encodeAudio, type PcmClip } from './audioProcessor';
import { addWebmDuration, muxWebm } from './muxers/webmMuxer';
import type { EncodedPacket } from './audioProcessor';

export type DemoId = 'bust' | 'bloom' | 'reel';

export interface DemoInfo {
  id: DemoId;
  kind: 'image' | 'video';
  name: string;
  note: string;
  filename: string;
}

export const DEMOS: readonly DemoInfo[] = [
  { id: 'bust', kind: 'image', name: 'Studio bust', note: 'A portrait lit in red, cyan and violet', filename: 'studio-bust.png' },
  { id: 'bloom', kind: 'image', name: 'Bloom', note: 'A flower in saturated color on black', filename: 'bloom.png' },
  { id: 'reel', kind: 'video', name: 'Turntable reel', note: 'A three-second loop with sound', filename: 'turntable-reel.webm' },
];

/* ── the bust ───────────────────────────────────────────────────────────── */

const VERTEX = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uRot;
uniform vec2 uLight;
uniform float uHue;
out vec4 outColor;

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float ell(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-5);
}
float cap(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}
vec3 turn(vec3 v) {
  float c = cos(uRot), s = sin(uRot);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

// x: distance, y: material (0 skin, 1 hair, 2 eye, 3 lips)
vec2 map(vec3 p) {
  vec3 q = vec3(abs(p.x), p.y, p.z);
  float d = smin(ell(p - vec3(0.0, 0.56, 0.0), vec3(0.45, 0.52, 0.47)),
                 ell(p - vec3(0.0, 0.25, 0.07), vec3(0.31, 0.3, 0.34)), 0.3);
  d = smin(d, ell(p - vec3(0.0, 0.1, 0.27), vec3(0.12, 0.085, 0.1)), 0.1);
  d = smin(d, ell(p - vec3(0.0, 0.52, 0.44), vec3(0.045, 0.13, 0.09)), 0.08);
  d = smin(d, ell(p - vec3(0.0, 0.4, 0.5), vec3(0.07, 0.05, 0.07)), 0.06);
  d = smin(d, ell(q - vec3(0.068, 0.39, 0.46), vec3(0.04, 0.035, 0.04)), 0.04);
  d = smin(d, ell(q - vec3(0.22, 0.45, 0.28), vec3(0.14, 0.09, 0.12)), 0.14);
  d = smin(d, ell(q - vec3(0.17, 0.7, 0.38), vec3(0.15, 0.03, 0.07)), 0.06);
  d = smax(d, -(length(q - vec3(0.17, 0.62, 0.43)) - 0.075), 0.05);
  d = smax(d, -ell(p - vec3(0.0, 0.255, 0.43), vec3(0.085, 0.008, 0.05)), 0.015);
  d = smin(d, ell(q - vec3(0.45, 0.52, -0.02), vec3(0.05, 0.11, 0.075)), 0.05);
  d = smin(d, cap(p, vec3(0.0, 0.14, -0.03), vec3(0.0, -0.5, -0.03), 0.19), 0.14);
  d = smin(d, ell(p - vec3(0.0, -0.66, 0.0), vec3(0.82, 0.3, 0.4)), 0.22);
  vec2 res = vec2(d, 0.0);

  float lips = min(ell(p - vec3(0.0, 0.278, 0.425), vec3(0.085, 0.022, 0.05)),
                   ell(p - vec3(0.0, 0.232, 0.418), vec3(0.075, 0.026, 0.05)));
  if (lips < res.x) res = vec2(lips, 3.0);
  float eye = ell(q - vec3(0.17, 0.62, 0.385), vec3(0.052, 0.04, 0.045));
  if (eye < res.x) res = vec2(eye, 2.0);

  float hair = ell(p - vec3(0.0, 0.7, -0.08), vec3(0.49, 0.52, 0.54));
  hair = smax(hair, -ell(p - vec3(0.0, 0.4, 0.5), vec3(0.5, 0.4, 0.46)), 0.1);
  hair = smin(hair, ell(q - vec3(0.42, 0.4, -0.1), vec3(0.1, 0.36, 0.24)), 0.1);
  if (hair < res.x) res = vec2(hair, 1.0);
  return res;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.002, -0.002);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x +
                   e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 col = vec3(0.004, 0.003, 0.008) + vec3(0.03, 0.012, 0.075) * smoothstep(0.7, 0.0, length(uv - vec2(-0.26, 0.3)));

  vec3 ro = vec3(0.0, 0.2, 3.5);
  vec3 rd = normalize(vec3(uv * 0.74, -1.0));
  vec3 oc = ro - vec3(0.0, 0.15, 0.0);
  float b = dot(oc, rd);
  float h = b * b - (dot(oc, oc) - 2.4);
  if (h > 0.0) {
    h = sqrt(h);
    float t = -b - h;
    float tEnd = -b + h;
    float mat = -1.0;
    for (int i = 0; i < 96; i++) {
      vec2 s = map(turn(ro + rd * t));
      if (s.x < 0.0012) { mat = s.y; break; }
      t += s.x * 0.9;
      if (t > tEnd) break;
    }
    if (mat >= 0.0) {
      vec3 p = turn(ro + rd * t);
      vec3 n = normalAt(p);
      vec3 v = turn(-rd);

      vec3 keyDir = turn(normalize(vec3(-0.9 + uLight.x * 1.5, 0.45 + uLight.y * 1.2, 0.8)));
      vec3 fillDir = turn(normalize(vec3(0.95, 0.05, 0.55)));
      vec3 rimDir = turn(normalize(vec3(0.0, 0.7, -0.9)));
      vec3 kickDir = turn(normalize(vec3(0.1, -0.8, 0.5)));
      vec3 keyCol = mix(vec3(1.0, 0.14, 0.3), vec3(1.0, 0.42, 0.12), uHue) * 1.5;

      vec3 albedo = vec3(0.88, 0.8, 0.8);
      float gloss = 22.0;
      if (mat > 0.5 && mat < 1.5) { albedo = vec3(0.1, 0.06, 0.08); gloss = 40.0; }
      else if (mat > 1.5 && mat < 2.5) { albedo = vec3(0.02, 0.02, 0.035); gloss = 90.0; }
      else if (mat > 2.5) { albedo = vec3(0.9, 0.2, 0.32); gloss = 30.0; }

      float ao = 1.0;
      for (int i = 1; i <= 4; i++) {
        float hh = 0.045 * float(i);
        ao -= (hh - map(p + n * hh).x) * (0.9 / float(i + 1));
      }
      ao = clamp(ao, 0.0, 1.0);

      vec3 lit = vec3(0.02, 0.02, 0.05);
      lit += keyCol * clamp(dot(n, keyDir) * 0.85 + 0.15, 0.0, 1.0);
      lit += vec3(0.08, 0.72, 1.0) * 1.1 * clamp(dot(n, fillDir) * 0.85 + 0.15, 0.0, 1.0);
      lit += vec3(0.6, 0.3, 1.0) * clamp(dot(n, rimDir), 0.0, 1.0);
      lit += vec3(0.1, 1.0, 0.5) * 0.35 * clamp(dot(n, kickDir), 0.0, 1.0);
      vec3 c = albedo * lit * ao;
      c += keyCol * 0.5 * pow(max(dot(n, normalize(keyDir + v)), 0.0), gloss);
      c += vec3(0.3, 0.8, 1.0) * 0.4 * pow(max(dot(n, normalize(fillDir + v)), 0.0), gloss);
      c += vec3(0.5, 0.25, 1.0) * 0.5 * pow(1.0 - max(dot(n, v), 0.0), 3.0) * ao;
      col = c / (1.0 + 0.3 * c);
    }
  }
  outColor = vec4(pow(col, vec3(0.4545)), 1.0);
}`;

export interface BustPose {
  /** Turn around the vertical axis, radians. */
  rotation: number;
  /** Key light offset, roughly -1 … 1. */
  lightX: number;
  lightY: number;
  /** 0 = crimson key light, 1 = amber. */
  hue: number;
}

export const STILL_POSE: BustPose = { rotation: -0.28, lightX: 0, lightY: 0, hue: 0.05 };

/** A lit 3D portrait, drawn with a shader (or a flat 2D drawing where WebGL 2 is missing). */
export class BustRenderer {
  readonly canvas = document.createElement('canvas');
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private uniforms: Record<'res' | 'rot' | 'light' | 'hue', WebGLUniformLocation | null> | null = null;
  private lost = false;

  constructor(width: number, height: number) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    try {
      this.gl = this.canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
      if (this.gl) this.build(this.gl);
    } catch {
      this.gl = null;
    }
    if (!this.program) this.gl = null;
  }

  get mode(): 'webgl' | '2d' {
    return this.gl && !this.lost ? 'webgl' : '2d';
  }

  private build(gl: WebGL2RenderingContext): void {
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? 'shader failed');
      }
      return shader;
    };
    const program = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    try {
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
    } finally {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    this.program = program;
    this.uniforms = {
      res: gl.getUniformLocation(program, 'uRes'),
      rot: gl.getUniformLocation(program, 'uRot'),
      light: gl.getUniformLocation(program, 'uLight'),
      hue: gl.getUniformLocation(program, 'uHue'),
    };
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  render(pose: BustPose): void {
    const gl = this.gl;
    if (gl && this.uniforms && !this.lost) {
      const { width, height } = this.canvas;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(this.uniforms.res, width, height);
      gl.uniform1f(this.uniforms.rot, pose.rotation);
      gl.uniform2f(this.uniforms.light, pose.lightX, pose.lightY);
      gl.uniform1f(this.uniforms.hue, pose.hue);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    drawBust2D(this.canvas, pose);
  }

  dispose(): void {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
    this.program = null;
  }
}

/** Flat stand-in used when WebGL 2 is unavailable. It still responds to the pose. */
function drawBust2D(canvas: HTMLCanvasElement, pose: BustPose): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const sway = Math.sin(pose.rotation) * w * 0.07;
  const cx = w / 2 + sway;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#05030a';
  ctx.fillRect(0, 0, w, h);

  const shade = (path: () => void, base: string, lx: number, ly: number) => {
    ctx.save();
    ctx.beginPath();
    path();
    ctx.clip();
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    const key = ctx.createRadialGradient(lx, ly, 0, lx, ly, w * 0.55);
    key.addColorStop(0, 'rgba(255,40,80,0.75)');
    key.addColorStop(1, 'rgba(255,40,80,0)');
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, w, h);
    const fill = ctx.createRadialGradient(cx + w * 0.3, h * 0.45, 0, cx + w * 0.3, h * 0.45, w * 0.5);
    fill.addColorStop(0, 'rgba(20,190,255,0.6)');
    fill.addColorStop(1, 'rgba(20,190,255,0)');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  };
  const lx = cx - w * (0.22 - pose.lightX * 0.2);
  const ly = h * (0.36 - pose.lightY * 0.15);
  shade(() => ctx.ellipse(cx, h * 0.98, w * 0.46, h * 0.2, 0, 0, Math.PI * 2), '#3a2a30', lx, ly);
  shade(() => ctx.rect(cx - w * 0.09, h * 0.55, w * 0.18, h * 0.3), '#3a2a30', lx, ly);
  shade(() => ctx.ellipse(cx, h * 0.38, w * 0.22, h * 0.2, 0, 0, Math.PI * 2), '#3d2e34', lx, ly);
  ctx.fillStyle = '#0c070c';
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.27, w * 0.24, h * 0.14, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#05030a';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * w * 0.09, h * 0.37, w * 0.025, h * 0.012, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#d93a56';
  ctx.lineWidth = Math.max(2, w * 0.012);
  ctx.beginPath();
  ctx.arc(cx, h * 0.43, w * 0.07, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();
}

/* ── the flower ─────────────────────────────────────────────────────────── */

function drawBloom(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#020204';
  g.fillRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  g.globalCompositeOperation = 'lighter';
  for (let layer = 0; layer < 6; layer++) {
    const count = 7 + layer * 2;
    const length = size * (0.12 + layer * 0.062);
    const width = size * (0.05 + layer * 0.013);
    for (let i = 0; i < count; i++) {
      g.save();
      g.rotate((i / count) * Math.PI * 2 + layer * 0.37);
      const hue = (320 + (i / count) * 120 + layer * 48) % 360;
      const fill = g.createRadialGradient(0, length * 0.2, 0, 0, length * 0.55, length * 0.72);
      fill.addColorStop(0, `hsla(${hue}, 95%, 60%, 0.42)`);
      fill.addColorStop(0.6, `hsla(${(hue + 25) % 360}, 95%, 48%, 0.24)`);
      fill.addColorStop(1, `hsla(${(hue + 50) % 360}, 95%, 40%, 0)`);
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(width, length * 0.25, width * 0.8, length * 0.86, 0, length);
      g.bezierCurveTo(-width * 0.8, length * 0.86, -width, length * 0.25, 0, 0);
      g.fill();
      g.restore();
    }
  }
  const core = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.07);
  core.addColorStop(0, 'rgba(255,230,160,0.9)');
  core.addColorStop(0.5, 'rgba(255,150,50,0.5)');
  core.addColorStop(1, 'rgba(255,90,40,0)');
  g.fillStyle = core;
  g.beginPath();
  g.arc(0, 0, size * 0.07, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

/* ── the reel ───────────────────────────────────────────────────────────── */

const REEL = { width: 288, height: 384, fps: 24, seconds: 3 } as const;

export function reelPose(t: number): BustPose {
  const phase = (t / REEL.seconds) * Math.PI * 2;
  return {
    rotation: Math.sin(phase) * 0.5,
    lightX: Math.cos(phase) * 0.85,
    lightY: Math.sin(phase * 2) * 0.35,
    hue: 0.5 + 0.5 * Math.sin(phase + 1),
  };
}

async function synthAudio(seconds: number): Promise<PcmClip> {
  const rate = 48000;
  const AudioCtor =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!AudioCtor) throw new Error('OfflineAudioContext is not available in this browser');
  const context = new AudioCtor(2, Math.ceil(rate * seconds), rate);
  const master = context.createGain();
  master.gain.value = 0.5;
  master.connect(context.destination);

  const sweep = context.createBiquadFilter();
  sweep.type = 'lowpass';
  sweep.Q.value = 4;
  sweep.frequency.setValueAtTime(500, 0);
  sweep.frequency.linearRampToValueAtTime(1800, seconds / 2);
  sweep.frequency.linearRampToValueAtTime(500, seconds);
  const pad = context.createGain();
  pad.gain.value = 0.16;
  sweep.connect(pad).connect(master);
  [110, 130.81, 164.81, 220].forEach((frequency, i) => {
    const osc = context.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency;
    osc.detune.value = (i % 2 ? 1 : -1) * 7;
    osc.connect(sweep);
    osc.start(0);
  });

  // One beat every 0.375 s (160 bpm) so the loop is an exact eight beats.
  const beat = seconds / 8;
  for (let n = 0; n < 8; n++) {
    const at = n * beat;
    const kick = context.createOscillator();
    const kickGain = context.createGain();
    kick.frequency.setValueAtTime(150, at);
    kick.frequency.exponentialRampToValueAtTime(42, at + 0.16);
    kickGain.gain.setValueAtTime(0.9, at);
    kickGain.gain.exponentialRampToValueAtTime(0.001, at + 0.22);
    kick.connect(kickGain).connect(master);
    kick.start(at);
    kick.stop(at + 0.25);

    const note = [440, 523.25, 659.25, 783.99][n % 4]!;
    const pluck = context.createOscillator();
    const pluckGain = context.createGain();
    pluck.type = 'triangle';
    pluck.frequency.value = note;
    pluckGain.gain.setValueAtTime(0, at + beat / 2);
    pluckGain.gain.linearRampToValueAtTime(0.22, at + beat / 2 + 0.01);
    pluckGain.gain.exponentialRampToValueAtTime(0.001, at + beat / 2 + 0.22);
    pluck.connect(pluckGain).connect(master);
    pluck.start(at + beat / 2);
    pluck.stop(at + beat / 2 + 0.25);
  }
  const buffer = await context.startRendering();
  return {
    channels: [buffer.getChannelData(0).slice(), buffer.getChannelData(1).slice()],
    frames: buffer.length,
  };
}

async function encodeReel(renderer: BustRenderer, progress: Progress): Promise<Blob> {
  const { width, height, fps, seconds } = REEL;
  const frames = Math.round(fps * seconds);
  let config: VideoEncoderConfig | null = null;
  for (const codec of ['vp09.00.10.08', 'vp8']) {
    const candidate: VideoEncoderConfig = { codec, width, height, bitrate: 1_400_000, framerate: fps };
    try {
      if ((await VideoEncoder.isConfigSupported(candidate)).supported) {
        config = candidate;
        break;
      }
    } catch {
      // Try the next codec.
    }
  }
  if (!config) throw new Error('no video encoder');

  const packets: EncodedPacket[] = [];
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({ data, timestamp: chunk.timestamp, duration: chunk.duration ?? Math.round(1e6 / fps), key: chunk.type === 'key' });
    },
    error: (error) => (failure = error),
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < frames; i++) {
      if (failure) throw failure;
      renderer.render(reelPose(i / fps));
      const timestamp = Math.round((i * 1e6) / fps);
      const frame = new VideoFrame(renderer.canvas, { timestamp, duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();
      if (encoder.encodeQueueSize > 4) await new Promise((resolve) => setTimeout(resolve, 0));
      progress('Rendering the reel', 0.1 + (i / frames) * 0.7);
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }

  let audio = null;
  progress('Mixing the sound', 0.84);
  if (await canEncodeAudio('opus')) {
    try {
      audio = await encodeAudio(await synthAudio(seconds), 'opus', new AbortController().signal);
    } catch {
      audio = null;
    }
  }
  progress('Writing the file', 0.96);
  return muxWebm(
    { width, height, codec: config.codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8', fps, packets },
    audio,
  );
}

/** For browsers without WebCodecs: record the canvas as it plays, without sound. */
async function recordReel(renderer: BustRenderer, progress: Progress): Promise<Blob> {
  const { fps, seconds } = REEL;
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((t) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
  );
  if (!type || typeof renderer.canvas.captureStream !== 'function') {
    throw new Error("this browser can't create video files");
  }
  renderer.render(reelPose(0));
  const stream = renderer.canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_400_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(250);
  const began = performance.now();
  for (;;) {
    const elapsed = (performance.now() - began) / 1000;
    if (elapsed >= seconds) break;
    renderer.render(reelPose(elapsed));
    progress('Recording the reel', 0.1 + (elapsed / seconds) * 0.8);
    await new Promise((resolve) => setTimeout(resolve, 1000 / fps));
  }
  recorder.stop();
  await stopped;
  for (const track of stream.getTracks()) track.stop();
  return addWebmDuration(new Blob(chunks, { type: 'video/webm' }), seconds);
}

/* ── entry point ────────────────────────────────────────────────────────── */

export type Progress = (stage: string, fraction: number) => void;

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("couldn't encode the sample image"))), 'image/png'),
  );
}

export async function createDemoFile(id: DemoId, progress: Progress = () => undefined): Promise<File> {
  const info = DEMOS.find((d) => d.id === id)!;
  progress('Drawing the sample', 0.05);
  if (id === 'bloom') {
    return new File([await canvasBlob(drawBloom(1000))], info.filename, { type: 'image/png' });
  }
  const size = id === 'bust' ? { w: 720, h: 960 } : { w: REEL.width, h: REEL.height };
  const renderer = new BustRenderer(size.w, size.h);
  try {
    if (id === 'bust') {
      renderer.render(STILL_POSE);
      return new File([await canvasBlob(renderer.canvas)], info.filename, { type: 'image/png' });
    }
    let blob: Blob;
    if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
      try {
        blob = await encodeReel(renderer, progress);
      } catch {
        blob = await recordReel(renderer, progress);
      }
    } else {
      blob = await recordReel(renderer, progress);
    }
    return new File([blob], info.filename, { type: 'video/webm' });
  } finally {
    renderer.dispose();
  }
}
