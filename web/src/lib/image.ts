/**
 * Prepares a photo in the browser before upload:
 *  - decodes it (including iPhone HEIC on Safari, which the server can't read),
 *  - applies the camera's rotation,
 *  - shrinks it to at most 1600 px on the long side,
 *  - re-encodes it as JPEG (~200-500 KB instead of 3-10 MB).
 * The result uploads fast on mobile data. Location (GPS) data is dropped here too,
 * and the server strips metadata again as a second layer.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.85;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export class PhotoError extends Error {}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // fall through to <img>, which Safari uses for HEIC
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function looksLikeImage(file: File) {
  if (file.type.startsWith("image/")) return true;
  // Some Android galleries and Windows give HEIC files an empty type
  return /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(file.name);
}

export async function preparePhoto(file: File, name = "photo"): Promise<File> {
  if (!looksLikeImage(file)) throw new PhotoError(`"${file.name}" is not a photo. Choose a JPG, PNG or HEIC image.`);

  let decoded;
  try {
    decoded = await decode(file);
  } catch {
    if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
      throw new PhotoError(
        "This browser can't open HEIC photos. On iPhone, use Safari, or set Camera > Formats > Most Compatible. You can also take the photo here with Take photo."
      );
    }
    throw new PhotoError(`"${file.name}" could not be opened. Try another photo.`);
  }

  const scale = Math.min(1, MAX_SIDE / Math.max(decoded.width, decoded.height));
  const w = Math.max(1, Math.round(decoded.width * scale));
  const h = Math.max(1, Math.round(decoded.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("Your browser could not process the photo.");
  ctx.fillStyle = "#ffffff"; // transparent PNGs get a white background, not black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(decoded.source, 0, 0, w, h);
  decoded.close?.();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  if (!blob) throw new PhotoError("Your browser could not process the photo.");
  if (blob.size > MAX_UPLOAD_BYTES) throw new PhotoError("This photo is too large. Try a smaller one.");
  return new File([blob], `${name}-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

/** Grabs the current frame of a playing <video> as a prepared JPEG file. */
export async function captureFrame(video: HTMLVideoElement, name = "camera"): Promise<File> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) throw new PhotoError("The camera isn't ready yet. Try again in a second.");
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("Your browser could not take the photo.");
  ctx.drawImage(video, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new PhotoError("Your browser could not take the photo.");
  return preparePhoto(new File([blob], `${name}.jpg`, { type: "image/jpeg" }), name);
}
