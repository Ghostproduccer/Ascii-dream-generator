import { CELLS_FS, FULLSCREEN_VS, GLYPHS_FS, GLYPHS_VS } from "./shaders";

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

// Glyph index readGlyphIndices() gives cells outside the image.
export const EMPTY_CELL = 255;

/**
 * GPU ASCII renderer on a WebGL2 canvas.
 *
 * Throws if WebGL2 is unavailable or a shader fails to build.
 */
export function createAsciiRenderer(canvas) {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    premultipliedAlpha: false,
    // Exports read the canvas right after drawing, in the same task.
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL2 is not supported on this device");

  const cells = createProgram(gl, FULLSCREEN_VS, CELLS_FS);
  const glyphs = createProgram(gl, GLYPHS_VS, GLYPHS_FS);
  // All geometry comes from gl_VertexID / gl_InstanceID; WebGL still wants a VAO.
  const vao = gl.createVertexArray();

  const imageTexture = createTexture(gl, gl.NEAREST);
  const atlasTexture = createTexture(gl, gl.LINEAR);
  const cellTexture = createTexture(gl, gl.NEAREST);
  const framebuffer = gl.createFramebuffer();

  let hasImage = false;
  let atlas = null; // { count, tilePx }
  let cellSize = [0, 0];

  const ensureCellTarget = (cols, rows) => {
    if (cellSize[0] === cols && cellSize[1] === rows) return;
    cellSize = [cols, rows];
    gl.bindTexture(gl.TEXTURE_2D, cellTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cellTexture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  return {
    get ready() {
      return hasImage && atlas !== null;
    },

    // Source image (canvas or ImageBitmap), already at its sampling size.
    setImage(source) {
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      hasImage = true;
    },

    // Glyph atlas: `count` square tiles of `tilePx`, side by side, white on transparent.
    setAtlas(source, count, tilePx) {
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      atlas = { count, tilePx };
    },

    /**
     * @param {object} s
     * @param {number} s.cols
     * @param {number} s.rows
     * @param {number} s.threshold   brightness mapped to the last glyph (0-255)
     * @param {boolean} s.invert
     * @param {number} s.strength    glitch 0..1
     * @param {number} s.seed        uint32 glitch pattern
     * @param {number} s.phase       0..1 position in the motion loop
     * @param {boolean} s.live       glitch moves with `phase`
     * @param {Float32Array} s.viewProj
     * @param {number} s.depth       3D lift for full brightness (0 = flat)
     */
    draw(s) {
      if (!this.ready) return;
      ensureCellTarget(s.cols, s.rows);
      gl.bindVertexArray(vao);

      // Pass 1: one fragment per cell -> glyph index + brightness.
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, s.cols, s.rows);
      gl.disable(gl.BLEND);
      gl.useProgram(cells.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, imageTexture);
      const cu = cells.uniforms;
      gl.uniform1i(cu.uImage, 0);
      gl.uniform2i(cu.uGrid, s.cols, s.rows);
      gl.uniform1i(cu.uCount, atlas.count);
      gl.uniform1f(cu.uThreshold, s.threshold);
      gl.uniform1i(cu.uInvert, s.invert ? 1 : 0);
      gl.uniform1f(cu.uStrength, s.strength);
      gl.uniform1ui(cu.uSeed, s.seed >>> 0);
      gl.uniform1f(cu.uPhase, s.phase);
      gl.uniform1i(cu.uLive, s.live ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: one textured quad per cell.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(glyphs.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cellTexture);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
      const gu = glyphs.uniforms;
      gl.uniform1i(gu.uCells, 0);
      gl.uniform1i(gu.uAtlas, 1);
      gl.uniform2i(gu.uGrid, s.cols, s.rows);
      gl.uniform1i(gu.uCount, atlas.count);
      gl.uniform1f(gu.uTilePx, atlas.tilePx);
      gl.uniformMatrix4fv(gu.uViewProj, false, s.viewProj);
      gl.uniform1f(gu.uDepth, s.depth);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.cols * s.rows);
      gl.activeTexture(gl.TEXTURE0);
    },

    // Glyph index of every cell from the last draw, row by row from the top;
    // EMPTY_CELL where the cell is outside the image.
    readGlyphIndices() {
      const [cols, rows] = cellSize;
      const rgba = new Uint8Array(cols * rows * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const indices = new Uint8Array(cols * rows);
      for (let i = 0; i < indices.length; i++) {
        indices[i] = rgba[i * 4 + 2] > 127 ? EMPTY_CELL : rgba[i * 4];
      }
      return { cols, rows, indices };
    },

    destroy() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
