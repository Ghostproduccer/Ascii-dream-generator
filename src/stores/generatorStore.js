import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";
import { DEFAULT_SETTINGS } from "@/constants";

/**
 * What the generator converts:
 *   { kind: "image" | "video", url }      an uploaded file (object URL)
 *   { kind: "webcam", stream, mirrored }  the live camera
 */
export const useGeneratorStore = defineStore("generator", () => {
  // Shallow: a MediaStream must not be wrapped in a reactive proxy.
  const source = shallowRef(null);
  const contrast = ref(DEFAULT_SETTINGS.contrast);
  const blackPoint = ref(DEFAULT_SETTINGS.blackPoint);
  const invert = ref(DEFAULT_SETTINGS.invert);
  const stretch = ref(DEFAULT_SETTINGS.stretch);
  const charSize = ref(DEFAULT_SETTINGS.charSize);
  const charSet = ref(DEFAULT_SETTINGS.charSet);
  const glitch = ref(DEFAULT_SETTINGS.glitch);
  const format = ref(DEFAULT_SETTINGS.format);
  const relief = ref(DEFAULT_SETTINGS.relief);
  const depth = ref(DEFAULT_SETTINGS.depth);
  const motion = ref(DEFAULT_SETTINGS.motion);
  const scale = ref(DEFAULT_SETTINGS.scale);
  const color = ref(DEFAULT_SETTINGS.color);

  // Releases the current source: revokes a file's URL, turns the camera off.
  function stopSource() {
    const current = source.value;
    if (!current) return;
    if (current.url) URL.revokeObjectURL(current.url);
    current.stream?.getTracks().forEach((track) => track.stop());
    source.value = null;
  }

  // An image or a video file. Returns false for anything else.
  function setFile(file) {
    const kind = file.type.startsWith("video/")
      ? "video"
      : file.type.startsWith("image/")
        ? "image"
        : null;
    if (!kind) return false;
    stopSource();
    source.value = { kind, url: URL.createObjectURL(file) };
    return true;
  }

  // Call it straight from a tap: browsers want a user gesture for the camera.
  // Throws if there is no camera or permission is denied.
  async function startWebcam() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera not supported");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    // Front cameras (and desktop webcams, which report nothing) are mirrored.
    const facing = stream.getVideoTracks()[0]?.getSettings().facingMode;
    stopSource();
    source.value = { kind: "webcam", stream, mirrored: facing !== "environment" };
  }

  return {
    source,
    contrast,
    blackPoint,
    invert,
    stretch,
    charSize,
    charSet,
    glitch,
    format,
    relief,
    depth,
    motion,
    scale,
    color,
    setFile,
    startWebcam,
    stopSource,
  };
});
