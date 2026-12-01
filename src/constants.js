export const CANVAS_SIZE = 700;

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
  // Chinese: from the most strokes (densest) to the fewest. 夢 = dream.
  { name: "Chinese", value: "龘鬱靈龍夢墨雲電風雨字木水人十一丶 " },
  { name: "Circuit", value: "╬╋╪┼╂├┤┬┴═─│┄┈ " },
];

export const THRESHOLD_RANGE = { min: 10, max: 255 };
export const CHAR_SIZE_RANGE = { min: 6, max: 20 };

export const DEFAULT_SETTINGS = {
  brightnessThreshold: 200,
  invert: false,
  charSize: 10,
  charSet: CHARSETS[0].value,
};

export const DOWNLOAD_FORMATS = [
  { name: "PNG", value: "png" },
  { name: "JPG", value: "jpg" },
  { name: "SVG", value: "svg" },
  { name: "TXT", value: "txt" },
];
