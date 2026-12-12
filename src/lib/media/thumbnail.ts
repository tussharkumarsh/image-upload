"use client";

export type MediaProbe = {
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  thumbnail: Blob | null;
};

const THUMB_MAX = 480;

function drawToJpeg(source: CanvasImageSource, w: number, h: number): Promise<Blob | null> {
  const scale = Math.min(1, THUMB_MAX / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.8));
}

async function probeImage(file: File): Promise<MediaProbe> {
  const bitmap = await createImageBitmap(file);
  try {
    const thumbnail = await drawToJpeg(bitmap, bitmap.width, bitmap.height);
    return { width: bitmap.width, height: bitmap.height, durationSeconds: null, thumbnail };
  } finally {
    bitmap.close();
  }
}

function probeVideo(file: File): Promise<MediaProbe> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    const done = (probe: MediaProbe) => {
      URL.revokeObjectURL(url);
      resolve(probe);
    };
    const timer = setTimeout(() => done({ width: null, height: null, durationSeconds: null, thumbnail: null }), 15000);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(1, (video.duration || 0) / 2);
    };
    video.onseeked = async () => {
      clearTimeout(timer);
      const thumbnail = await drawToJpeg(video, video.videoWidth, video.videoHeight).catch(() => null);
      done({
        width: video.videoWidth || null,
        height: video.videoHeight || null,
        durationSeconds: Number.isFinite(video.duration) ? Math.round(video.duration * 100) / 100 : null,
        thumbnail,
      });
    };
    video.onerror = () => {
      clearTimeout(timer);
      done({ width: null, height: null, durationSeconds: null, thumbnail: null });
    };
    video.src = url;
  });
}

/** Reads dimensions/duration and makes a small JPEG thumbnail, in the browser. Never throws. */
export async function probeMedia(file: File): Promise<MediaProbe> {
  try {
    if (file.type.startsWith("image/")) return await probeImage(file);
    if (file.type.startsWith("video/")) return await probeVideo(file);
  } catch {
    // fall through
  }
  return { width: null, height: null, durationSeconds: null, thumbnail: null };
}
