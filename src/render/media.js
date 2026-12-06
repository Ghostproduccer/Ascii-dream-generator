import { once, wait } from "@/utils/async";

export const HAS_FRAME_CALLBACK =
  typeof HTMLVideoElement !== "undefined" &&
  "requestVideoFrameCallback" in HTMLVideoElement.prototype;

export const isVideo = (media) => media instanceof HTMLVideoElement;

export const mediaSize = (media) =>
  isVideo(media)
    ? [media.videoWidth, media.videoHeight]
    : [media.naturalWidth, media.naturalHeight];

export async function loadImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

// Muted inline video for a file or webcam stream, appended (invisible) to
// `parent`: some mobile browsers don't decode off-DOM videos.
export async function createVideo(src, parent) {
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.loop = src.kind === "video";
  video.className = "source-video";
  parent.appendChild(video);
  if (src.kind === "webcam") video.srcObject = src.stream;
  else video.src = src.url;
  if (video.readyState < 2) await once(video, "loadeddata", "error");
  if (video.error) {
    video.remove();
    throw video.error;
  }
  if (src.kind === "video" && !Number.isFinite(video.duration)) await resolveDuration(video);
  return video;
}

// Frees the decoder; fires "emptied" for anything awaiting the video.
export function releaseVideo(video) {
  video.pause();
  video.removeAttribute("src");
  video.srcObject = null;
  video.load();
  video.remove();
}

// Chrome reports Infinity for MediaRecorder WebM files until it has seeked to the end.
async function resolveDuration(video) {
  video.currentTime = 1e101;
  await Promise.race([once(video, "seeked", "error"), wait(3000)]);
  video.currentTime = 0;
}
