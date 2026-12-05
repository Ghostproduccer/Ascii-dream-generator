// Matches the desktop breakpoint used in the CSS. Below it (incl. landscape
// phones, hence the height check) the app uses the mobile layout.
export const DESKTOP_MEDIA_QUERY = "(min-width: 900px) and (min-height: 600px)";
// Phones turned sideways: too short for a bottom drawer, so the controls become
// a side panel. Disjoint from DESKTOP_MEDIA_QUERY (max-height vs min-height).
export const LANDSCAPE_PHONE_MEDIA_QUERY = "(orientation: landscape) and (max-height: 599px)";

// 4:3 canvas, in logical px (the unit of the character size). The image is
// fitted inside it or stretched to fill it (the Stretch toggle). On screen,
// CSS scales it to the space available.
export const CANVAS_WIDTH = 800;
export const CANVAS_HEIGHT = 600;
export const CANVAS_ASPECT = CANVAS_WIDTH / CANVAS_HEIGHT;
// Fixed instead of the screen's devicePixelRatio, so PNG/JPG/video exports are
// the same big size on every machine: 2400x1800.
export const PIXEL_DENSITY = 3;

export const FONT_URL =
  "https://cdnjs.cloudflare.com/ajax/libs/topcoat/0.8.0/font/SourceCodePro-Bold.otf";

// Glyphs are measured and ordered by ink at render time, so the order here
// only matters for the charset preview (densest first reads best).
export const CHARSETS = [
  { name: "Ascii Dreams", value: "@%#*+=-:. " },
  // A fine 70-step ramp: smooth, detailed tone (photos, portraits).
  {
    name: "Dense",
    value: "$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  },
  // Few, bold glyphs: 0 fills, 1 / = draw the edges, dots fade out.
  { name: "Binary", value: "01=/. " },
  // Round and heavy capitals, like a type specimen.
  { name: "Specimen", value: "M@NOo. " },
  // Dots that grow with the tone, solid squares in the light.
  { name: "Halftone", value: "█●•· " },
  { name: "Blocks", value: "█▓▒░▙▛▜▟▚▞▖▗▘▝ " },
  { name: "1993", value: "!@#$%^&*()_+-=[]{}|;:'\",.<>/? " },
  { name: "Circuit", value: "╬╋╪┼╂├┤┬┴═─│┄┈ " },
  // Chinese: from the most strokes (densest) to the fewest. 夢 = dream.
  { name: "Chinese", value: "龘鬱靈龍夢墨雲電風雨字木水人十一丶 " },
  { name: "Symbol", value: "☀☁☂☃☄★☆☎✈✉✌ " },
];

// Tone: contrast 50 = neutral; black point = how much of the quiet end stays
// empty; tones = how many glyphs of the charset are used, TONES_ALL = all of
// them. Fewer tones than the charset has switch Bayer dithering on between them.
export const CONTRAST_RANGE = { min: 0, max: 100 };
export const BLACK_POINT_RANGE = { min: 0, max: 100 };
export const TONES_MIN = 2;
// Above any charset's length (MAX_GLYPHS is 96), so "all" survives a charset change.
export const TONES_ALL = 99;
// Character size in px. min = finest detail (right end of the Definition slider).
export const CHAR_SIZE_RANGE = { min: 6, max: 40 };
// 0 = off; 100 = many oversized chars.
export const GLITCH_RANGE = { min: 0, max: 100 };

export const DEFAULT_SETTINGS = {
  contrast: 50,
  blackPoint: 10,
  tones: TONES_ALL,
  invert: false,
  // true: stretched to fill the canvas; false: the whole image fits, undistorted.
  stretch: true,
  charSize: 10,
  charSet: CHARSETS[0].value,
  glitch: 0,
  motion: "off",
};

// Motion: every animation is a loop of this length; a video records one loop,
// so it repeats seamlessly.
export const MOTION_LOOP_SECONDS = 4;
export const MOTIONS = [
  { name: "Off", value: "off" },
  { name: "Glitch", value: "glitch" },
  { name: "3D", value: "relief" },
];
export const VIDEO_FPS = 60;
// First supported wins: MP4 shares best (iOS Photos); WebM elsewhere.
export const VIDEO_TYPES = [
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm",
];

export const DOWNLOAD_FORMATS = [
  { name: "PNG", value: "png" },
  { name: "JPG", value: "jpg" },
  { name: "SVG", value: "svg" },
  { name: "TXT", value: "txt" },
  { name: "Video", value: "video" },
];
