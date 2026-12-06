import {
  CELLS_FS,
  FULLSCREEN_VS,
  GLYPHS_FS,
  GLYPHS_VS,
  MAX_GLYPHS,
  SUB,
  SUBCELL_FS,
} from "./shaders";

export { MAX_GLYPHS };

const compile = (gl, type, source) => {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile error: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
};

const createProgram = (gl, vs, fs) => {
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(program)}`);
  }
  // Uniform locations by name, looked up once.
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const { name } = gl.getActiveUniform(program, i);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
};

const createTexture = (gl, filter) => {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
};

// Glyph index readCells() gives cells outside the image.
export const EMPTY_CELL = 255;

/**
 * GPU ASCII renderer on a WebGL2 canvas.
 *
 * Throws if WebGL2 is unavailable or a shader fails to build.
 */
export function createAsciiRenderer(canvas) {
  const gl = canvas.getContext("webgl2", {
    // Alpha only for the 3D bleed around the frame; inside it stays opaque.
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    // Exports read the canvas right after drawing, in the same task.
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL2 is not supported on this device");

  const subcells = createProgram(gl, FULLSCREEN_VS, SUBCELL_FS);
  const cells = createProgram(gl, FULLSCREEN_VS, CELLS_FS);
  const glyphs = createProgram(gl, GLYPHS_VS, GLYPHS_FS);
  // All geometry comes from gl_VertexID / gl_InstanceID; WebGL still wants a VAO.
  const vao = gl.createVertexArray();

  // Mipmapped: pass 1 reads area averages from the level matching a sub-cell.
  const imageTexture = createTexture(gl, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const atlasTexture = createTexture(gl, gl.LINEAR);
  const subTexture = createTexture(gl, gl.NEAREST);
  const subFramebuffer = gl.createFramebuffer();
  const cellTexture = createTexture(gl, gl.NEAREST);
  const tintTexture = createTexture(gl, gl.NEAREST); // each cell's average colour
  const framebuffer = gl.createFramebuffer();

  let hasImage = false;
  let atlas = null; // { count, tilePx, coverage: Float32Array(MAX_GLYPHS) }
  let cellSize = [0, 0];

  const ensureCellTarget = (cols, rows) => {
    if (cellSize[0] === cols && cellSize[1] === rows) return;
    cellSize = [cols, rows];
    gl.bindTexture(gl.TEXTURE_2D, subTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      cols * SUB,
      rows * SUB,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, subFramebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, subTexture, 0);
    gl.bindTexture(gl.TEXTURE_2D, cellTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTexture, 0);
    gl.bindTexture(gl.TEXTURE_2D, tintTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, tintTexture, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  const maxSize = Math.min(
    gl.getParameter(gl.MAX_TEXTURE_SIZE),
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    ...gl.getParameter(gl.MAX_VIEWPORT_DIMS),
  );

  return {
    maxSize: () => maxSize,

    // Browsers may silently give a smaller drawing buffer than asked.
    bufferSize: () => [gl.drawingBufferWidth, gl.drawingBufferHeight],

    get ready() {
      return hasImage && atlas !== null;
    },

    // Source image (canvas or ImageBitmap), already at its sampling size.
    setImage(source) {
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      // Premultiplied, so mipmaps average colour by coverage (no dark fringes).
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      hasImage = true;
    },

    // Glyph atlas: `count` square tiles of `tilePx`, side by side, white on
    // transparent, ordered from least ink; `coverage` is each one's ink, 0..1.
    setAtlas(source, count, tilePx, coverage) {
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      const table = new Float32Array(MAX_GLYPHS).fill(1);
      table.set(coverage.slice(0, MAX_GLYPHS));
      atlas = { count: Math.min(count, MAX_GLYPHS), tilePx, coverage: table };
    },

    /**
     * @param {object} s
     * @param {number} s.cols
     * @param {number} s.rows
     * @param {{lo: number, hi: number}} s.levels  luma mapped to black and white
     * @param {number} s.contrast    0..1, 0.5 = neutral
     * @param {number} s.blackPoint  0..1 of ink that stays empty
     * @param {number} s.dither      0..1 Bayer strength
     * @param {boolean} s.scale      glyphs shrink with their ink
     * @param {boolean} s.color      glyphs take their cell's colour
     * @param {number} [s.accentFrom]  glyph index from which glyphs use accentColor
     * @param {number[]} [s.accentColor] rgb 0..1
     * @param {boolean} s.invert
     * @param {number} s.strength    glitch 0..1
     * @param {number} s.seed        uint32 glitch pattern
     * @param {number} s.phase       0..1 position in the motion loop
     * @param {boolean} s.live       glitch moves with `phase`
     * @param {Float32Array} s.viewProj
     * @param {number} s.depth       3D lift for full brightness (0 = flat)
     * @param {number} [s.bleed]     transparent margin around the frame, per side
     * @param {number} [s.spillLift] lift a glyph needs to show in that margin
     */
    draw(s) {
      if (!this.ready) return;
      ensureCellTarget(s.cols, s.rows);
      gl.bindVertexArray(vao);

      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0);

      // Pass 1: SUB x SUB fragments per cell -> glitched area-average luma.
      gl.bindFramebuffer(gl.FRAMEBUFFER, subFramebuffer);
      gl.viewport(0, 0, s.cols * SUB, s.rows * SUB);
      gl.useProgram(subcells.program);
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      const su = subcells.uniforms;
      gl.uniform1i(su.uImage, 0);
      gl.uniform2i(su.uSubGrid, s.cols * SUB, s.rows * SUB);
      gl.uniform1f(su.uStrength, s.strength);
      gl.uniform1ui(su.uSeed, s.seed >>> 0);
      gl.uniform1f(su.uPhase, s.phase);
      gl.uniform1i(su.uLive, s.live ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: one fragment per cell -> glyph index + tone.
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, s.cols, s.rows);
      gl.useProgram(cells.program);
      gl.bindTexture(gl.TEXTURE_2D, subTexture);
      const cu = cells.uniforms;
      gl.uniform1i(cu.uSub, 0);
      gl.uniform1i(cu.uCount, atlas.count);
      gl.uniform1fv(cu["uCoverage[0]"], atlas.coverage);
      gl.uniform2f(cu.uLevels, s.levels.lo, s.levels.hi);
      gl.uniform1f(cu.uContrast, s.contrast);
      gl.uniform1f(cu.uBlackPoint, s.blackPoint);
      gl.uniform1f(cu.uDither, s.dither);
      gl.uniform1i(cu.uInvert, s.invert ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 3: one textured quad per cell.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const bleed = s.bleed ?? 0;
      const x = Math.round((canvas.width * bleed) / (1 + 2 * bleed));
      const y = Math.round((canvas.height * bleed) / (1 + 2 * bleed));
      if (bleed > 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x, y, canvas.width - 2 * x, canvas.height - 2 * y);
      }
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(glyphs.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cellTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, tintTexture);
      const gu = glyphs.uniforms;
      gl.uniform1i(gu.uCells, 0);
      gl.uniform1i(gu.uAtlas, 1);
      gl.uniform1i(gu.uTint, 2);
      gl.uniform1i(gu.uScale, s.scale ? 1 : 0);
      gl.uniform1i(gu.uColor, s.color ? 1 : 0);
      gl.uniform2i(gu.uGrid, s.cols, s.rows);
      gl.uniform1i(gu.uCount, atlas.count);
      gl.uniform1f(gu.uTilePx, atlas.tilePx);
      gl.uniformMatrix4fv(gu.uViewProj, false, s.viewProj);
      gl.uniform1f(gu.uDepth, s.depth);
      gl.uniform1i(gu.uAccentFrom, s.accentFrom ?? atlas.count);
      gl.uniform3fv(gu.uAccent, s.accentColor ?? [1, 1, 1]);
      gl.uniform4f(gu.uFrame, x, y, canvas.width - x, canvas.height - y);
      gl.uniform1f(gu.uSpillLift, s.spillLift ?? 1e9);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.cols * s.rows);
      gl.activeTexture(gl.TEXTURE0);
    },

    // Every cell from the last draw, row by row from the top: glyph index
    // (EMPTY_CELL outside the image), ink (0..255) and colour (rgb, 3 bytes).
    readCells() {
      const [cols, rows] = cellSize;
      const rgba = new Uint8Array(cols * rows * 4);
      const tint = new Uint8Array(cols * rows * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.readBuffer(gl.COLOR_ATTACHMENT1);
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, tint);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const n = cols * rows;
      const indices = new Uint8Array(n);
      const inks = new Uint8Array(n);
      const colors = new Uint8Array(n * 3);
      for (let i = 0; i < n; i++) {
        indices[i] = rgba[i * 4 + 2] > 127 ? EMPTY_CELL : rgba[i * 4];
        inks[i] = rgba[i * 4 + 3];
        colors.set(tint.subarray(i * 4, i * 4 + 3), i * 3);
      }
      return { cols, rows, indices, inks, colors };
    },

    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
