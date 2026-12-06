// Matches the desktop breakpoint used in the CSS. Below it (incl. landscape
// phones, hence the height check) the app uses the mobile layout.
export const DESKTOP_MEDIA_QUERY = "(min-width: 900px) and (min-height: 600px)";
// Phones turned sideways: too short for a bottom drawer, so the controls become
// a side panel. Disjoint from DESKTOP_MEDIA_QUERY (max-height vs min-height).
export const LANDSCAPE_PHONE_MEDIA_QUERY = "(orientation: landscape) and (max-height: 599px)";

// The 4:3 base canvas, in logical px (the unit of the character size). Other
// formats keep its area (see utils/frame.js). The image is fitted inside the
// canvas or stretched to fill it (the Stretch toggle). On screen, CSS scales
// it to the space available.
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 600;
// Fixed instead of the screen's devicePixelRatio, so PNG/JPG/video exports are
// the same big size on every machine: 2400x1800 at 4:3.
export const PIXEL_DENSITY = 3;

// Canvas shapes. ratio = width / height; null: the source's own shape.
export const FORMATS = [
  { name: "4:3", value: "4:3", ratio: 4 / 3 },
  { name: "16:9", value: "16:9", ratio: 16 / 9 },
  { name: "9:16", value: "9:16", ratio: 9 / 16 },
  { name: "1:1", value: "1:1", ratio: 1 },
  { name: "Source", value: "source", ratio: null },
];

export const FONT_URL = `${import.meta.env.BASE_URL}fonts/SourceCodePro-Bold.otf`;

// The one accent colour, for charsets with an `accent`.
export const ACCENT_COLOR = "#ff7a1a";
// Mirrors --color-canvas in base.css.
export const INK_COLOR = "#ffffff";
export const CANVAS_COLOR = "#000000";

// Glyphs are measured and ordered by ink at render time, so the order here
// only matters for the preview: densest first.
//   dither: Bayer-dither between the glyphs (few tones, gradients as pattern)
//   accent: how many of the densest glyphs are drawn in ACCENT_COLOR
// Sorted from the fewest tones to the most.
export const CHARSETS = [
  { name: "Ascii Dreams", value: "@%#*+=-:. " },
  // 2 tones: a square or nothing; gradients become a 1-bit pattern.
  { name: "1-Bit", value: "■ ", dither: true },
  // 3 tones: fine stippling, like an engraving.
  { name: "Stipple", value: ":. ", dither: true },
  // Dots that grow with the tone, solid squares in the light.
  { name: "Halftone", value: "█●•· ", dither: true },
  // Hatching: diagonals for the mid-tones, cross-hatch in the dense parts.
  { name: "Hatch", value: "▓#X/· " },
  // Round, heavy capitals like a type specimen; the densest in orange.
  { name: "Specimen", value: "MN@O0o· ", accent: 2 },
  { name: "Blocks", value: "█▓▒░▙▛▜▟▚▞▖▗▘▝ " },
  { name: "Circuit", value: "╬╋╪┼╂├┤┬┴═─│┄┈ " },
  // Chinese: from the most strokes (densest) to the fewest. 夢 = dream.
  { name: "Chinese", value: "龘鬱靈龍夢墨雲電風雨字木水人十一丶 " },
];

// Tone: contrast 50 = neutral; Clean (black point) = how much of the quiet end stays empty.
export const CONTRAST_RANGE = { min: 0, max: 100 };
export const BLACK_POINT_RANGE = { min: 0, max: 100 };
// Character size in px. min = finest detail (right end of the Definition slider):
// 4px = 200 columns, 48px = 16.
export const CHAR_SIZE_RANGE = { min: 4, max: 48 };
// 0 = off; 100 = many oversized chars.
export const GLITCH_RANGE = { min: 0, max: 100 };
// 3D relief: 0 = flat, 100 = deep.
export const DEPTH_RANGE = { min: 0, max: 100 };

export const DEFAULT_SETTINGS = {
  contrast: 50,
  blackPoint: 10,
  invert: false,
  // true: stretched to fill the canvas; false: the whole image fits, undistorted.
  stretch: true,
  charSize: 10,
  charSet: CHARSETS[0].value,
  glitch: 0,
  // Canvas shape (FORMATS).
  format: FORMATS[0].value,
  // 3D relief on/off, and how deep it goes.
  relief: false,
  depth: 25,
  // Animates the effects that are on: glitch re-rolls, 3D breathes.
  motion: false,
  // Glyph size follows its ink (halftone-like).
  scale: false,
  // Glyphs take the image's colour instead of white.
  color: false,
};

// Motion: every animation is a loop of this length; a video records one loop,
// so it repeats seamlessly.
export const MOTION_LOOP_SECONDS = 4;
// First supported wins: MP4 shares best (iOS Photos); WebM elsewhere.
export const VIDEO_TYPES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
];

export const EXPORT_FORMATS = [
  { value: "png", name: "PNG" },
  { value: "jpg", name: "JPG" },
  { value: "svg", name: "SVG" },
  { value: "video", name: "Video" },
  { value: "frames", name: "Frames" },
  { value: "txt", name: "TXT" },
];
export const EXPORT_SIZES = { hd: 1920, k4: 3840 };
export const EXPORT_FPS = [24, 30, 60];
