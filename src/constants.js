// Matches the desktop breakpoint used in the CSS. Below it (incl. landscape
// phones, hence the height check) the app uses the mobile layout.
export const DESKTOP_MEDIA_QUERY = "(min-width: 900px) and (min-height: 600px)";
// Phones turned sideways: too short for a bottom drawer, so the controls become
// a side panel. Disjoint from DESKTOP_MEDIA_QUERY (max-height vs min-height).
export const LANDSCAPE_PHONE_MEDIA_QUERY = "(orientation: landscape) and (max-height: 599px)";

export const CANVAS_SIZE = 700;
// Fixed instead of the screen's devicePixelRatio, so PNG/JPG exports are
// CANVAS_SIZE * PIXEL_DENSITY px on every machine.
export const PIXEL_DENSITY = 2;

export const FONT_URL =
  "https://cdnjs.cloudflare.com/ajax/libs/topcoat/0.8.0/font/SourceCodePro-Bold.otf";

export const CHARSETS = [
  { name: "Ascii Dreams", value: "@%#*+=-:. " },
  { name: "Blocks", value: "█▓▒░▚▞▖ " },
  { name: "Blocks Extended", value: "█▓▒░▚▞▖▗▘▙▛▜▝▟ " },
  { name: "1993", value: "!@#$%^&*()_+-=[]{}|;:'\",.<>/? " },
  { name: "Symbol", value: "☀☁☂☃☄★☆☎✈✉✌ " },
  { name: "Numbers", value: "9876543210 " },
  { name: "Letters", value: "ABCDEFGHIJKLMNOPQRSTUVWXYZ " },
];

export const THRESHOLD_RANGE = { min: 10, max: 255 };
// Character size in px. min = finest detail (right end of the Definition slider).
export const CHAR_SIZE_RANGE = { min: 6, max: 40 };
// 0 = off; 100 = many oversized chars.
export const GLITCH_RANGE = { min: 0, max: 100 };

export const DEFAULT_SETTINGS = {
  brightnessThreshold: 200,
  invert: false,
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
