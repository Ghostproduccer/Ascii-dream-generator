export const downloadUrl = (href, filename) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
};

// Some browsers (Firefox, Safari) read the blob after click() returns, so
// revoking immediately can cancel the download. 40s is the delay FileSaver.js uses.
const REVOKE_DELAY_MS = 40_000;

export const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};

// Synchronous on purpose (unlike canvas.toBlob): navigator.share needs the
// tap's user activation, which Safari drops across async gaps.
export const dataUrlToBlob = (dataUrl) => {
  const comma = dataUrl.indexOf(",");
  const header = dataUrl.slice(0, comma);
  const data = dataUrl.slice(comma + 1);
  const type = /^data:([^;,]+)/.exec(header)?.[1] ?? "application/octet-stream";

  if (!header.endsWith(";base64")) return new Blob([decodeURIComponent(data)], { type });

  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
};

// Touch devices get the share sheet (e.g. "Save Image" to Photos on iOS).
const prefersShare = () =>
  typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

// Shares the file where that's the natural way to save it, downloads otherwise.
// Returns a promise that settles once the share sheet closes (if one opened).
export const saveFile = async (blob, filename) => {
  const file = new File([blob], filename, { type: blob.type });

  if (prefersShare() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      // AbortError: the user closed the sheet, so do nothing.
      if (e?.name !== "AbortError") downloadBlob(blob, filename);
    }
    return;
  }

  downloadBlob(blob, filename);
};
