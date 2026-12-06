// Keep in sync with the media queries in the CSS.
export const DESKTOP_MEDIA_QUERY = "(min-width: 900px) and (min-height: 600px)";
export const LANDSCAPE_PHONE_MEDIA_QUERY = "(orientation: landscape) and (max-height: 599px)";

// The 4:3 base canvas in logical px (the unit of the character size). Other
// formats keep its area.
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 600;
// The preview's highest pixel density; below it, it follows the screen.
export const PIXEL_DENSITY = 3;

// ratio = width / height; null: the source's own shape.
export const FORMATS = [
  { name: "4:3", value: "4:3", ratio: 4 / 3 },
  { name: "16:9", value: "16:9", ratio: 16 / 9 },
  { name: "9:16", value: "9:16", ratio: 9 / 16 },
  { name: "1:1", value: "1:1", ratio: 1 },
  { name: "Source", value: "source", ratio: null },
];

export const FONT_URL = `${import.meta.env.BASE_URL}fonts/SourceCodePro-Bold.otf`;

// Mirror --color-accent and --color-canvas in base.css.
export const ACCENT_COLOR = "#ff7a1a";
export const CANVAS_COLOR = "#000000";
export const INK_COLOR = "#ffffff";

// Glyphs are ordered by measured ink at render time; the order here is the
// preview's, densest first.
//   dither: Bayer-dither between glyphs
//   accent: glyphs drawn in ACCENT_COLOR
//   tile: glyphs cut out of an ACCENT_COLOR block
export const CHARSETS = [
  { name: "Ascii Dreams", value: "@%#*+=-:. " },
  { name: "1-Bit", value: "■ ", dither: true },
  { name: "Stipple", value: "•:·. ", dither: true },
  { name: "Halftone", value: "█◉●•· ", dither: true },
  { name: "Hatch", value: "▓#╳X×/-· " },
  { name: "Specimen", value: "█▓M▚N▞@Ø#0▒o¦~_· ", tile: "▚", dither: true },
  { name: "Tagged", value: "M●◉@0ONo:· ", accent: "·" },
  { name: "Blocks", value: "█▓▒░▙▛▜▟▚▞▖▗▘▝ " },
  { name: "Circuit", value: "╬╋╪┼╂├┤┬┴═─│┄┈ " },
  { name: "Chinese", value: "龘鬱靈龍夢墨雲電風雨字木水人十一丶 " },
];

export const CONTRAST_RANGE = { min: 0, max: 100 };
export const BLACK_POINT_RANGE = { min: 0, max: 100 };
// 4px = 200 columns, 48px = 16.
export const CHAR_SIZE_RANGE = { min: 4, max: 48 };
export const GLITCH_RANGE = { min: 0, max: 100 };
export const DEPTH_RANGE = { min: 0, max: 100 };

export const DEFAULT_SETTINGS = Object.freeze({
  contrast: 50,
  blackPoint: 10,
  invert: false,
  stretch: true,
  charSize: 10,
  charSet: CHARSETS[0].value,
  glitch: 0,
  format: FORMATS[0].value,
  relief: false,
  depth: 25,
  motion: false,
  scale: false,
  color: false,
});

// Every animation loops over this length, so a recorded loop repeats seamlessly.
export const MOTION_LOOP_SECONDS = 4;

// First supported wins: MP4 shares best (iOS Photos).
export const VIDEO_TYPES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
];

export const EXPORT_FORMATS = [
  { value: "png", name: "PNG", ext: "png" },
  { value: "jpg", name: "JPG", ext: "jpg" },
  { value: "svg", name: "SVG", ext: "svg" },
  { value: "video", name: "Video", ext: "mp4", motion: true },
  { value: "frames", name: "Frames", ext: "zip", motion: true },
  { value: "txt", name: "TXT", ext: "txt" },
];
export const EXPORT_SIZES = { hd: 1920, k4: 3840 };
export const EXPORT_FPS = [24, 30, 60];

export const ARROW_STEP = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
