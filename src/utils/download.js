export const downloadUrl = (href, filename) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
};

// Some browsers (Firefox, Safari) read the blob after click() returns, so
// revoking immediately can cancel the download. 40s is the delay FileSaver.js uses.
const REVOKE_DELAY_MS = 40_000;

export const downloadBlob = (content, type, filename) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  downloadUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
};
