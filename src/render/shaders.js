// GLSL for the three passes of the ASCII renderer (WebGL2 / GLSL ES 3.00).
//
// Pass 1 (sub-cells): SUB x SUB fragments per character cell. Each traces its
// sample point back through the glitch passes, then reads the source's area
// average there (a mipmap level matching the sample's footprint). Writes the
// colour (RGB) and coverage by the image (A).
//
// Pass 2 (cells): one fragment per cell. Averages its sub-cells, applies auto
// levels, contrast, invert and black point, and picks the glyph whose measured
// ink matches, with optional Bayer dithering between neighbouring glyphs.
// Writes the glyph index (R), tone (G), whether the cell is empty (B: outside
// the image, where the source is transparent) and its ink (A); and, to a second
// target, the cell's average colour. Decode motion scrambles glyphs here.
//
// Pass 3 (glyphs): one instanced quad per cell, textured from a glyph atlas.
// Flat mode uses an identity camera; 3D lifts each quad by its tone and views
// it through a moving perspective camera. Scale shrinks quads by their ink;
// Colour tints them with their cell's colour.

// Glitch passes at full strength.
export const MAX_OPS = 48;
// Sub-samples per cell side in pass 1.
export const SUB = 4;
// Most glyphs a charset can have (size of the coverage table).
export const MAX_GLYPHS = 96;
// Scale mode: size of a glyph with almost no ink (full ink = 1). The quad's
// side follows sqrt(ink), so its area follows the ink. The SVG export mirrors this.
export const SCALE_MIN = 0.2;

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
void main() {
  // One triangle covering the viewport.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const SUBCELL_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uImage; // premultiplied alpha, mipmapped
uniform ivec2 uSubGrid;         // cols * SUB, rows * SUB
uniform float uStrength;        // glitch 0..1
uniform uint uSeed;
uniform float uPhase;           // 0..1 position in the motion loop
uniform bool uLive;             // glitch re-rolls over time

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
  if (p.y > y0 && p.y < y1) p.y = y0 + 0.5;
}

void main() {
  vec2 size = vec2(textureSize(uImage, 0));
  float W = size.x;
  float H = size.y;
  vec2 sub = floor(gl_FragCoord.xy);

  // Centre of this sub-sample, in source pixels.
  vec2 p0 = (sub + 0.5) * size / vec2(uSubGrid);
  vec2 pr = p0, pg = p0, pb = p0;

  int ops = uStrength > 0.0 ? max(1, int(floor(float(MAX_OPS) * uStrength + 0.5))) : 0;

  // Trace the point back through the passes, last pass first.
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

  // The mip level whose texels are about one sub-sample big: an area average.
  float lod = max(0.0, log2(max(W / float(uSubGrid.x), H / float(uSubGrid.y))));
  vec4 sr = textureLod(uImage, pr / size, lod);
  vec4 sg = textureLod(uImage, pg / size, lod);
  vec4 sb = textureLod(uImage, pb / size, lod);
  // Un-premultiply, so the transparent bands around a fit don't darken edges.
  vec3 rgb = vec3(sr.r / max(sr.a, 1e-4), sg.g / max(sg.a, 1e-4), sb.b / max(sb.a, 1e-4));

  outColor = vec4(clamp(rgb, 0.0, 1.0), sr.a);
}`;

export const CELLS_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uSub;
uniform int uCount;
uniform float uCoverage[${MAX_GLYPHS}]; // per glyph, sorted, 0..1
uniform vec2 uLevels;                   // auto-levels: luma mapped to 0 and 1
uniform float uContrast;                // 0..1, 0.5 = neutral
uniform float uBlackPoint;              // 0..1 of ink that becomes empty
uniform float uDither;                  // 0..1 Bayer strength
uniform bool uInvert;
uniform bool uDecode;                   // Decode motion: glyphs scramble and settle
uniform float uPhase;                   // 0..1 position in the motion loop
uniform uint uSeed;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outTint;  // the cell's average colour

const int SUB = ${SUB};
const int MAX_GLYPHS = ${MAX_GLYPHS};
const int BAYER[64] = int[64](
   0, 32,  8, 40,  2, 34, 10, 42,
  48, 16, 56, 24, 50, 18, 58, 26,
  12, 44,  4, 36, 14, 46,  6, 38,
  60, 28, 52, 20, 62, 30, 54, 22,
   3, 35, 11, 43,  1, 33,  9, 41,
  51, 19, 59, 27, 49, 17, 57, 25,
  15, 47,  7, 39, 13, 45,  5, 37,
  63, 31, 55, 23, 61, 29, 53, 21
);

// S-curve around mid-grey: k > 1 adds contrast, k < 1 flattens.
float contrastCurve(float x, float k) {
  return x < 0.5 ? 0.5 * pow(2.0 * x, k) : 1.0 - 0.5 * pow(2.0 - 2.0 * x, k);
}

// Perceptual luma: Rec.709 on linear light, back to gamma space (tone.js luma).
float lumaOf(vec3 rgb) {
  return pow(dot(pow(rgb, vec3(2.2)), vec3(0.2126, 0.7152, 0.0722)), 1.0 / 2.2);
}

uint hash(uint x) {
  x ^= x >> 16; x *= 0x7feb352du;
  x ^= x >> 15; x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}

// 0..1, fixed per cell, seed and key.
float cellRandom(ivec2 cell, uint key) {
  uint h = hash(uSeed ^ hash(uint(cell.x) * 73856093u ^ uint(cell.y) * 19349663u ^ key * 83492791u));
  return float(h) / 4294967296.0;
}

void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);

  // Area average of the cell, weighted by how much of it the image covers.
  float sum = 0.0;
  vec3 rgbSum = vec3(0.0);
  float cover = 0.0;
  for (int y = 0; y < SUB; y++) {
    for (int x = 0; x < SUB; x++) {
      vec4 s = texelFetch(uSub, cell * SUB + ivec2(x, y), 0);
      sum += lumaOf(s.rgb) * s.a;
      rgbSum += s.rgb * s.a;
      cover += s.a;
    }
  }
  // Mostly outside the fitted image (the empty bands around it): no glyph.
  if (cover < float(SUB * SUB) * 0.5) {
    outColor = vec4(0.0, 0.0, 1.0, 0.0);
    outTint = vec4(0.0);
    return;
  }
  float luma = sum / cover;

  // Tone: auto-levels, then contrast.
  float tone = clamp((luma - uLevels.x) / max(uLevels.y - uLevels.x, 1e-3), 0.0, 1.0);
  tone = contrastCurve(tone, exp2((uContrast - 0.5) * 3.0));

  // Ink: how much glyph the cell gets. Dark cells get the dense glyphs unless
  // inverted. Below the black point the cell stays empty.
  float ink = uInvert ? tone : 1.0 - tone;
  ink = max(0.0, (ink - uBlackPoint) / max(1.0 - uBlackPoint, 1e-3));

  // The glyph at or below this ink, then maybe the next one up (dithering).
  int i = 0;
  for (int k = 1; k < MAX_GLYPHS; k++) {
    if (k >= uCount || ink < uCoverage[k]) break;
    i = k;
  }
  int index = i;
  if (i < uCount - 1) {
    float lo = uCoverage[i];
    float hi = uCoverage[i + 1];
    float f = hi > lo ? (ink - lo) / (hi - lo) : 0.0;
    float bayer = (float(BAYER[(cell.y & 7) * 8 + (cell.x & 7)]) + 0.5) / 64.0;
    if (f > mix(0.5, bayer, uDither)) index = i + 1;
  }

  // Decode: every inked cell shows random glyphs, settles into its own glyph
  // (a wave down the image, each cell at its own moment), holds, then
  // scrambles again before the loop ends, so the loop is seamless.
  if (uDecode && ink > 0.02 && uCount > 1) {
    float rows = float(textureSize(uSub, 0).y / SUB);
    float wave = 0.65 * cellRandom(cell, 0u) + 0.35 * float(cell.y) / rows;
    float settle = 0.08 + 0.35 * wave;
    float leave = 0.6 + 0.32 * wave;
    if (uPhase < settle || uPhase >= leave) {
      uint tick = uint(floor(uPhase * 40.0));
      index = min(uCount - 1, 1 + int(cellRandom(cell, tick + 1u) * float(uCount - 1)));
    }
  }

  outColor = vec4(float(index) / 255.0, tone, 0.0, ink);
  outTint = vec4(rgbSum / cover, 1.0);
}`;

export const GLYPHS_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform highp sampler2D uCells;
uniform highp sampler2D uTint;
uniform ivec2 uGrid;
uniform mat4 uViewProj;
uniform float uDepth;
uniform bool uScale;  // quads shrink with their ink
uniform bool uColor;  // glyphs take their cell's colour

out vec2 vUv;
flat out float vGlyph;
flat out vec3 vTint;

const float SCALE_MIN = ${SCALE_MIN};

void main() {
  int col = gl_InstanceID % uGrid.x;
  int row = gl_InstanceID / uGrid.x;
  vec4 cell = texelFetch(uCells, ivec2(col, row), 0);
  if (cell.b > 0.5) {
    // Empty cell: collapse the quad outside the clip volume.
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = vec2(0.0);
    vGlyph = 0.0;
    vTint = vec3(0.0);
    return;
  }

  // Triangle strip corners: (0,0) (1,0) (0,1) (1,1), y down.
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  // Scale: the quad shrinks around the cell's centre, its area following the ink.
  float size = uScale ? mix(SCALE_MIN, 1.0, sqrt(cell.a)) : 1.0;
  vec2 at = 0.5 + (corner - 0.5) * size;
  vec2 cellSize = 2.0 / vec2(uGrid);
  vec2 xy = vec2(-1.0 + (float(col) + at.x) * cellSize.x, 1.0 - (float(row) + at.y) * cellSize.y);

  // Colour: the cell's hue at full brightness (the glyph's ink carries the tone).
  vec3 tint = texelFetch(uTint, ivec2(col, row), 0).rgb;
  float peak = max(tint.r, max(tint.g, tint.b));
  vTint = uColor && peak > 0.0 ? tint / peak : vec3(1.0);

  gl_Position = uViewProj * vec4(xy, cell.g * uDepth, 1.0);
  vUv = corner;
  vGlyph = floor(cell.r * 255.0 + 0.5);
}`;

export const GLYPHS_FS = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uAtlas;
uniform int uCount;
uniform float uTilePx;
uniform int uAccentFrom; // glyphs from this index up are drawn in uAccent
uniform vec3 uAccent;

in vec2 vUv;
flat in float vGlyph;
flat in vec3 vTint;
out vec4 outColor;

void main() {
  // Half a texel in from the tile edges, so neighbouring glyphs never bleed in.
  float inset = 0.5 / uTilePx;
  vec2 local = clamp(vUv, inset, 1.0 - inset);
  float a = texture(uAtlas, vec2((vGlyph + local.x) / float(uCount), local.y)).a;
  if (a <= 0.0) discard;
  // Additive blend: order-independent, and overlapping glyphs glow in 3D.
  vec3 color = vGlyph >= float(uAccentFrom) ? uAccent : vTint;
  outColor = vec4(color * a, a);
}`;
