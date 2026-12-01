// GLSL for the two passes of the ASCII renderer (WebGL2 / GLSL ES 3.00).
//
// Pass 1 (cells): one fragment per character cell. Samples the source image
// exactly like the original CPU algorithm (the cell's top-left pixel, plain
// RGB average, equal buckets per char), after tracing that pixel back through
// the glitch passes. Writes the glyph index (R), brightness (G) and whether
// the cell is empty (B): outside the image, where the source is transparent.
//
// Pass 2 (glyphs): one instanced quad per cell, textured from a glyph atlas.
// Flat mode uses an identity camera; 3D lifts each quad by its brightness and
// views it through a moving perspective camera.

// Glitch passes at full strength.
export const MAX_OPS = 48;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
void main() {
  // One triangle covering the viewport.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const CELLS_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uImage;
uniform ivec2 uGrid;
uniform int uCount;
uniform float uThreshold;
uniform bool uInvert;
uniform float uStrength;   // glitch 0..1
uniform uint uSeed;
uniform float uPhase;      // 0..1 position in the motion loop
uniform bool uLive;        // glitch re-rolls over time

out vec4 outColor;

const int MAX_OPS = ${MAX_OPS};
// Each glitch pass re-rolls ROLLS times per loop, at its own offset.
const float ROLLS = 16.0;

uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}

float rnd(uint pass, uint k, uint roll) {
  uint h = hash(uSeed ^ hash((pass * 977u + k) ^ hash(roll * 7919u + 13u)));
  return float(h) / 4294967296.0;
}

void shiftRow(inout vec2 p, float y0, float y1, float dx, float w) {
  if (p.y >= y0 && p.y < y1) p.x = mod(p.x - dx, w);
}

void unBlock(inout vec2 p, vec2 dst, vec2 size, vec2 src) {
  if (all(greaterThanEqual(p, dst)) && all(lessThan(p, dst + size))) p = p - dst + src;
}

void unSmear(inout vec2 p, float y0, float y1) {
  if (p.y > y0 && p.y < y1) p.y = y0;
}

void main() {
  vec2 size = vec2(textureSize(uImage, 0));
  float W = size.x;
  float H = size.y;
  ivec2 cell = ivec2(gl_FragCoord.xy);

  // The cell's top-left source pixel, as the original algorithm sampled it.
  vec2 p0 = floor(vec2(cell) * size / vec2(uGrid));
  vec2 pr = p0, pg = p0, pb = p0;

  int ops = uStrength > 0.0 ? max(1, int(floor(float(MAX_OPS) * uStrength + 0.5))) : 0;

  // Trace the pixel back through the passes, last pass first.
  for (int i = MAX_OPS - 1; i >= 0; i--) {
    if (i >= ops) continue;
    uint ui = uint(i);
    float offset = rnd(ui, 15u, 0u);
    uint roll = uLive ? uint(floor(uPhase * ROLLS + offset * ROLLS)) % uint(ROLLS) : 0u;

    float kind = rnd(ui, 0u, roll);
    float y0 = floor(rnd(ui, 1u, roll) * H);
    float bandH = ceil((2.0 + rnd(ui, 2u, roll) * rnd(ui, 3u, roll) * H * 0.25) * (0.4 + uStrength));
    float y1 = min(H, y0 + bandH);
    float dx = floor((rnd(ui, 4u, roll) - 0.5) * W * (0.15 + uStrength * 0.85) + 0.5);
    // Live: bands also drift smoothly between re-rolls.
    if (uLive) dx += floor(sin(6.2831853 * (uPhase + offset)) * W * 0.04 * uStrength + 0.5);

    if (kind < 0.45) {
      shiftRow(pr, y0, y1, dx, W);
      shiftRow(pg, y0, y1, dx, W);
      shiftRow(pb, y0, y1, dx, W);
    } else if (kind < 0.7) {
      // RGB split: one channel only, which reads as ghosting in ASCII.
      int ch = int(rnd(ui, 5u, roll) * 3.0);
      if (ch == 0) shiftRow(pr, y0, y1, dx, W);
      else if (ch == 1) shiftRow(pg, y0, y1, dx, W);
      else shiftRow(pb, y0, y1, dx, W);
    } else if (kind < 0.9) {
      // Datamosh: a block copied somewhere else.
      vec2 bs = vec2(
        min(W, floor(16.0 + rnd(ui, 6u, roll) * max(0.0, W * (0.1 + uStrength * 0.3) - 16.0))),
        min(H, floor(8.0 + rnd(ui, 7u, roll) * max(0.0, H * (0.05 + uStrength * 0.2) - 8.0)))
      );
      vec2 src = floor(vec2(rnd(ui, 8u, roll), rnd(ui, 9u, roll)) * (size - bs));
      vec2 dst = vec2(src.x + dx, floor(rnd(ui, 10u, roll) * H) - floor(bs.y * 0.5));
      unBlock(pr, dst, bs, src);
      unBlock(pg, dst, bs, src);
      unBlock(pb, dst, bs, src);
    } else {
      // Smear: one row stretched down, like a frozen scanline.
      unSmear(pr, y0, y1);
      unSmear(pg, y0, y1);
      unSmear(pb, y0, y1);
    }
  }

  ivec2 maxP = ivec2(size) - 1;
  // Outside the fitted image (the empty bands around it): no glyph.
  if (texelFetch(uImage, clamp(ivec2(pr), ivec2(0), maxP), 0).a < 0.5) {
    outColor = vec4(0.0, 0.0, 1.0, 1.0);
    return;
  }
  float r = texelFetch(uImage, clamp(ivec2(pr), ivec2(0), maxP), 0).r;
  float g = texelFetch(uImage, clamp(ivec2(pg), ivec2(0), maxP), 0).g;
  float b = texelFetch(uImage, clamp(ivec2(pb), ivec2(0), maxP), 0).b;
  float brightness = (r + g + b) / 3.0 * 255.0;

  // Equal buckets per char, as brightnessToChar did.
  float ratio = clamp(brightness / uThreshold, 0.0, 1.0);
  int index = min(uCount - 1, int(floor(ratio * float(uCount))));
  if (uInvert) index = uCount - 1 - index;

  outColor = vec4(float(index) / 255.0, brightness / 255.0, 0.0, 1.0);
}`;

export const GLYPHS_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uCells;
uniform ivec2 uGrid;
uniform mat4 uViewProj;
uniform float uDepth;

out vec2 vUv;
flat out float vGlyph;

void main() {
  int col = gl_InstanceID % uGrid.x;
  int row = gl_InstanceID / uGrid.x;
  vec4 cell = texelFetch(uCells, ivec2(col, row), 0);
  if (cell.b > 0.5) {
    // Empty cell: collapse the quad outside the clip volume.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vGlyph = 0.0;
    return;
  }

  // Triangle strip corners: (0,0) (1,0) (0,1) (1,1), y down.
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 cellSize = 2.0 / vec2(uGrid);
  vec2 xy = vec2(-1.0 + (float(col) + corner.x) * cellSize.x, 1.0 - (float(row) + corner.y) * cellSize.y);

  gl_Position = uViewProj * vec4(xy, cell.g * uDepth, 1.0);
  vUv = corner;
  vGlyph = floor(cell.r * 255.0 + 0.5);
}`;

export const GLYPHS_FS = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uAtlas;
uniform int uCount;
uniform float uTilePx;

in vec2 vUv;
flat in float vGlyph;
out vec4 outColor;

void main() {
  // Half a texel in from the tile edges, so neighbouring glyphs never bleed in.
  float inset = 0.5 / uTilePx;
  vec2 local = clamp(vUv, inset, 1.0 - inset);
  float a = texture(uAtlas, vec2((vGlyph + local.x) / float(uCount), local.y)).a;
  if (a <= 0.0) discard;
  // Additive blend: order-independent, and overlapping glyphs glow in 3D.
  outColor = vec4(vec3(a), a);
}`;
