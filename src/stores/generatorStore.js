import { defineStore } from "pinia";
import { reactive, shallowRef } from "vue";
import { DEFAULT_SETTINGS } from "@/constants";

const kindOf = (file) => ["image", "video"].find((kind) => file.type.startsWith(`${kind}/`));

export const useGeneratorStore = defineStore("generator", () => {
  // { kind: "image" | "video", url } | { kind: "webcam", stream, mirrored }.
  // Shallow: a MediaStream must not be wrapped in a reactive proxy.
  const source = shallowRef(null);
  const settings = reactive({ ...DEFAULT_SETTINGS });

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
  async function startWebcam() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera not supported");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    // Desktop webcams report no facingMode; they're mirrored like front cameras.
    const facing = stream.getVideoTracks()[0]?.getSettings().facingMode;
    stopSource();
    source.value = { kind: "webcam", stream, mirrored: facing !== "environment" };
  }

  return { source, settings, setFile, startWebcam, stopSource };
});
