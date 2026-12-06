// Nearest even integer: video encoders want even dimensions.
const even = (v) => Math.max(2, 2 * Math.round(v / 2));

export function pixelSize(longSide, aspect) {
  return aspect >= 1
    ? { width: even(longSide), height: even(longSide / aspect) }
    : { width: even(longSide * aspect), height: even(longSide) };
}

const pad = (n) => String(n).padStart(2, "0");

export const timestamp = (d) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-` +
  `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

export function exportName({ format, width, height, ext, date = new Date() }) {
  const shape = String(format).replace(/:/g, "x");
  return `ascii-dream_${shape}_${width}x${height}_${timestamp(date)}.${ext}`;
}
