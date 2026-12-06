import { defineStore } from "pinia";
import { reactive, ref, shallowRef } from "vue";
import { DEFAULT_SETTINGS } from "@/constants";

const kindOf = (file) => ["image", "video"].find((kind) => file.type.startsWith(`${kind}/`));

export const useGeneratorStore = defineStore("generator", () => {
  // { kind: "image" | "video", url } | { kind: "webcam", stream, mirrored }.
  // Shallow: a MediaStream must not be wrapped in a reactive proxy.
  const source = shallowRef(null);
  const settings = reactive({ ...DEFAULT_SETTINGS });
  const facing = ref("user");
  const cameraCount = ref(0);

  function stopSource() {
    const current = source.value;
    if (!current) return;
    if (current.url) URL.revokeObjectURL(current.url);
    current.stream?.getTracks().forEach((track) => track.stop());
    source.value = null;
  }

  // Returns false for anything but an image or a video.
  function setFile(file) {
    const kind = kindOf(file);
    if (!kind) return false;
    stopSource();
    source.value = { kind, url: URL.createObjectURL(file) };
    return true;
  }

  // Call it straight from a tap: browsers want a user gesture for the camera.
  async function startWebcam(mode = "user") {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera not supported");
    // Many phones can't open a second camera while one is still running.
    source.value?.stream?.getTracks().forEach((track) => track.stop());
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    // Desktop webcams report no facingMode; they're mirrored like front cameras.
    const actual = stream.getVideoTracks()[0]?.getSettings().facingMode ?? mode;
    stopSource();
    facing.value = mode;
    source.value = { kind: "webcam", stream, mirrored: actual !== "environment" };
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    cameraCount.value = devices.filter((device) => device.kind === "videoinput").length;
  }

  async function flipCamera() {
    const previous = facing.value;
    try {
      await startWebcam(previous === "user" ? "environment" : "user");
    } catch (e) {
      await startWebcam(previous).catch(() => {});
      throw e;
    }
  }

  return {
    source,
    settings,
    facing,
    cameraCount,
    setFile,
    startWebcam,
    flipCamera,
    stopSource,
  };
});
