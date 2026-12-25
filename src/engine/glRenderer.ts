/** WebGL 2 renderer: glyph grid first, then only the effect passes that are switched on. */
import type { Rect } from '../types';
import type { GlyphSet } from './charsets';
import type { RGB } from './colorEngine';
import type { PixelFx } from './effectsEngine';
import { atlasKey, buildAtlas, type AtlasRequest } from './glyphAtlas';
import * as src from './shaders';

export interface RenderInput {
  grid: Uint8Array;
  cols: number;
  rows: number;
  width: number;
  height: number;
  content: Rect;
  glyphs: GlyphSet;
  font: Omit<AtlasRequest, 'set' | 'cellW' | 'cellH'>;
  background: RGB;
  backdrop: number;
  transparent: boolean;
  fx: PixelFx;
}

export interface AsciiBackend {
  readonly canvas: HTMLCanvasElement;
  readonly pixelEffects: boolean;
  render(input: RenderInput): void;
  /** Forget temporal state (datamosh history). */
  reset(): void;
  dispose(): void;
}

interface Target {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface Program {
  program: WebGLProgram;
  locations: Map<string, WebGLUniformLocation | null>;
}

type UniformValue = number | number[];

const PROGRAMS = {
  glyphs: src.GLYPHS,
  geometry: src.GEOMETRY,
  datamosh: src.DATAMOSH,
  color: src.COLOR,
  bright: src.BRIGHT,
  blur: src.BLUR,
  final: src.FINAL,
};
type ProgramName = keyof typeof PROGRAMS;

export class GLRenderer implements AsciiBackend {
  readonly canvas: HTMLCanvasElement;
  readonly pixelEffects = true;
  private gl: WebGL2RenderingContext;
  private programs = new Map<ProgramName, Program>();
  private targets = new Map<string, Target>();
  private gridTex: WebGLTexture | null = null;
  private atlasTex: WebGLTexture | null = null;
  private gridSize = '';
  private atlasId = '';
  private atlasMeta = { pitchW: 1, pitchH: 1, glyphW: 1, glyphH: 1, w: 1, h: 1 };
  private vao: WebGLVertexArrayObject | null = null;
  private historySlot = 0;
  private historyValid = false;
  private historyTime = 0;
  private lost = false;
  private maxSize = 4096;

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL 2 is not available');
    this.gl = gl;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.init();
    });
    this.init();
  }

  private init(): void {
    const gl = this.gl;
    this.programs.clear();
    this.targets.clear();
    this.gridSize = '';
    this.atlasId = '';
    this.historyValid = false;
    this.maxSize = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    this.vao = gl.createVertexArray();
    this.gridTex = this.createTexture(gl.NEAREST);
    this.atlasTex = this.createTexture(gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  private createTexture(filter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private program(name: ProgramName): Program {
    const existing = this.programs.get(name);
    if (existing) return existing;
    const gl = this.gl;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader "${name}" failed: ${gl.getShaderInfoLog(shader)}`);
      }
      return shader;
    };
    const program = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, src.VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, PROGRAMS[name]);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program "${name}" failed: ${gl.getProgramInfoLog(program)}`);
    }
    const entry: Program = { program, locations: new Map() };
    this.programs.set(name, entry);
    return entry;
  }

  private target(name: string, w: number, h: number): Target {
    const gl = this.gl;
    const existing = this.targets.get(name);
    if (existing && existing.w === w && existing.h === h) return existing;
    if (existing) {
      gl.deleteFramebuffer(existing.fbo);
      gl.deleteTexture(existing.tex);
    }
    const tex = this.createTexture(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const entry = { fbo, tex, w, h };
    this.targets.set(name, entry);
    if (name.startsWith('history')) this.historyValid = false;
    return entry;
  }

  private draw(
    name: ProgramName,
    output: Target | null,
    textures: Record<string, WebGLTexture>,
    uniforms: Record<string, UniformValue>,
  ): void {
    const gl = this.gl;
    const { program, locations } = this.program(name);
    gl.useProgram(program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, output ? output.fbo : null);
    gl.viewport(0, 0, output ? output.w : this.canvas.width, output ? output.h : this.canvas.height);
    const loc = (key: string) => {
      let l = locations.get(key);
      if (l === undefined) {
        l = gl.getUniformLocation(program, key);
        locations.set(key, l);
      }
      return l;
    };
    let unit = 0;
    for (const [key, tex] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(loc(key), unit);
      unit++;
    }
    for (const [key, value] of Object.entries(uniforms)) {
      const l = loc(key);
      if (l === null) continue;
      if (typeof value === 'number') gl.uniform1f(l, value);
      else if (value.length === 2) gl.uniform2f(l, value[0]!, value[1]!);
      else if (value.length === 3) gl.uniform3f(l, value[0]!, value[1]!, value[2]!);
      else gl.uniform4f(l, value[0]!, value[1]!, value[2]!, value[3]!);
    }
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private uploadAtlas(input: RenderInput): void {
    const req: AtlasRequest = {
      ...input.font,
      set: input.glyphs,
      cellW: input.content.w / input.cols,
      cellH: input.content.h / input.rows,
    };
    const key = atlasKey(req);
    if (key === this.atlasId) return;
    const atlas = buildAtlas(req);
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
    this.atlasMeta = {
      pitchW: atlas.pitchW,
      pitchH: atlas.pitchH,
      glyphW: atlas.glyphW,
      glyphH: atlas.glyphH,
      w: atlas.canvas.width,
      h: atlas.canvas.height,
    };
    this.atlasId = key;
  }

  private uploadGrid(input: RenderInput): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.gridTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const size = `${input.cols}x${input.rows}`;
    if (size !== this.gridSize) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, input.cols, input.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, input.grid);
      this.gridSize = size;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, input.cols, input.rows, gl.RGBA, gl.UNSIGNED_BYTE, input.grid);
    }
  }

  render(input: RenderInput): void {
    if (this.lost) return;
    const gl = this.gl;
    const width = Math.min(this.maxSize, input.width);
    const height = Math.min(this.maxSize, input.height);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.disable(gl.BLEND);

    this.uploadAtlas(input);
    this.uploadGrid(input);

    const bg = [input.background[0] / 255, input.background[1] / 255, input.background[2] / 255];
    const transparent = input.transparent ? 1 : 0;
    const { fx, content } = input;
    const res = [width, height];
    const scaleX = width / input.width;
    const scaleY = height / input.height;

    const a = this.target('a', width, height);
    const b = this.target('b', width, height);
    const m = this.atlasMeta;
    this.draw(
      'glyphs',
      a,
      { uGrid: this.gridTex!, uAtlas: this.atlasTex! },
      {
        uOutSize: res,
        uRect: [content.x * scaleX, content.y * scaleY, content.w * scaleX, content.h * scaleY],
        uGridSize: [input.cols, input.rows],
        uAtlasPitch: [m.pitchW, m.pitchH],
        uAtlasGlyph: [m.glyphW, m.glyphH],
        uAtlasSize: [m.w, m.h],
        uBg: bg,
        uBackdrop: input.backdrop,
        uTransparent: transparent,
      },
    );

    // Passes ping-pong between a and b.
    let current = a;
    const other = () => (current === a ? b : a);

    if (fx.geometryActive) {
      const next = other();
      this.draw('geometry', next, { uTex: current.tex }, {
        uRes: res,
        uBg: bg,
        uTransparent: transparent,
        uZoom: fx.zoom,
        uShake: fx.shake,
        uDrift: fx.drift,
        uWave: fx.wave,
        uRipple: fx.ripple,
        uGlitch: fx.glitch,
        uVhs: fx.vhs,
        uInterf: fx.interference,
      });
      current = next;
    }

    if (fx.datamosh[0] > 0) {
      const h0 = this.target('history0', width, height);
      const h1 = this.target('history1', width, height);
      const read = this.historySlot === 0 ? h0 : h1;
      const write = this.historySlot === 0 ? h1 : h0;
      const jumped = Math.abs(fx.datamosh[1] - this.historyTime) > 0.75;
      this.draw('datamosh', write, { uTex: current.tex, uPrev: read.tex }, {
        uMosh: fx.datamosh,
        uHasPrev: this.historyValid && !jumped ? 1 : 0,
      });
      this.historySlot = 1 - this.historySlot;
      this.historyValid = true;
      this.historyTime = fx.datamosh[1];
      // Later passes read the history texture and write into a or b.
      current = write;
    } else {
      this.historyValid = false;
    }

    if (fx.colorActive) {
      const next = other();
      this.draw('color', next, { uTex: current.tex }, {
        uRes: res,
        uSplit: fx.split,
        uChroma: fx.chromatic,
        uShift: fx.shift,
        uCWave: fx.colorWave,
        uWaveA: fx.waveA,
        uWaveB: fx.waveB,
        uNeon: fx.neon,
        uNeonA: fx.neonA,
        uNeonB: fx.neonB,
        uVhs: fx.vhs,
      });
      current = next;
    }

    const gw = Math.max(2, Math.round(width / 4));
    const gh = Math.max(2, Math.round(height / 4));
    const glowA = this.target('glowA', gw, gh);
    if (fx.glow > 0) {
      const glowB = this.target('glowB', gw, gh);
      this.draw('bright', glowA, { uTex: current.tex }, { uTexel: [1 / width, 1 / height] });
      const spread = Math.max(0.6, gh / 300);
      for (const step of [1, 2.2]) {
        this.draw('blur', glowB, { uTex: glowA.tex }, { uDir: [(step * spread) / gw, 0] });
        this.draw('blur', glowA, { uTex: glowB.tex }, { uDir: [0, (step * spread) / gh] });
      }
    }

    this.draw('final', null, { uTex: current.tex, uGlowTex: glowA.tex }, {
      uRes: res,
      uTransparent: transparent,
      uGlow: fx.glow,
      uGlowTint: fx.glowTint,
      uGlowSplit: fx.glowSplit,
      uScan: fx.scan,
      uNoise: fx.noise,
      uFlicker: fx.flicker,
      uInterf: fx.interference,
      uVhs: fx.vhs,
    });
  }

  reset(): void {
    this.historyValid = false;
  }

  dispose(): void {
    const gl = this.gl;
    for (const t of this.targets.values()) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    for (const p of this.programs.values()) gl.deleteProgram(p.program);
    gl.deleteTexture(this.gridTex);
    gl.deleteTexture(this.atlasTex);
    gl.deleteVertexArray(this.vao);
    this.targets.clear();
    this.programs.clear();
    this.lost = true;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
