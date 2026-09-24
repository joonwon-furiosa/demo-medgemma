/**
 * Everything here runs in the browser. The server never sees a file — it sees a
 * data URL that this module produced, already downscaled, and it forwards the
 * bytes without writing them anywhere.
 */

export const MAX_EDGE = 1024;
export const JPEG_QUALITY = 0.85;
/** Refuse before the browser tries: a 40 MP phone photo will hang the canvas. */
export const MAX_INPUT_BYTES = 40 * 1024 * 1024;

export type Prepared = { dataUrl: string; width: number; height: number; bytes: number };

function canvasToJpeg(canvas: HTMLCanvasElement): Prepared {
  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  // A data URL is 4/3 of the bytes it carries, plus the header.
  const bytes = Math.round(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);
  return { dataUrl, width: canvas.width, height: canvas.height, bytes };
}

export function drawScaled(
  src: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxEdge = MAX_EDGE,
): HTMLCanvasElement {
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(srcW * scale));
  canvas.height = Math.max(1, Math.round(srcH * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser would not give us a 2D canvas.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function prepareFromBlob(blob: Blob): Promise<Prepared> {
  if (blob.size > MAX_INPUT_BYTES) {
    throw new Error(
      `That file is ${(blob.size / 1024 / 1024).toFixed(1)} MB. The limit is ${
        MAX_INPUT_BYTES / 1024 / 1024
      } MB.`,
    );
  }
  const bitmap = await createImageBitmap(blob);
  try {
    return canvasToJpeg(drawScaled(bitmap, bitmap.width, bitmap.height));
  } finally {
    bitmap.close();
  }
}

export function prepareFromVideo(video: HTMLVideoElement, mirrored: boolean): Prepared {
  const w = video.videoWidth;
  const h = video.videoHeight;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  if (mirrored) {
    // The preview is mirrored so it behaves like a mirror; the capture has to
    // match what the person saw, or the demo looks broken.
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas);
}

/** Crop rect is in fractions of the source image (0..1). */
export async function cropDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; w: number; h: number },
): Promise<Prepared> {
  const img = await loadImage(dataUrl);
  const sx = Math.round(rect.x * img.width);
  const sy = Math.round(rect.y * img.height);
  const sw = Math.max(1, Math.round(rect.w * img.width));
  const sh = Math.max(1, Math.round(rect.h * img.height));
  const scale = Math.min(1, MAX_EDGE / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvasToJpeg(canvas);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The browser could not decode that image."));
    img.src = src;
  });
}

export function isDicom(file: File) {
  return /\.dcm$/i.test(file.name) || file.type === "application/dicom";
}

/**
 * Best-effort DICOM rendering, in the browser, with no server round trip.
 *
 * Uncompressed monochrome (the common case for a plain CR/DX export) works.
 * JPEG/JPEG2000-encapsulated transfer syntaxes do not — decoding those needs a
 * codec bundle several times the size of this whole app, so the honest move is
 * to say which file it was and ask for a PNG.
 */
export async function dicomToPrepared(file: File): Promise<Prepared> {
  const dicomParser = (await import("dicom-parser")).default;
  const buf = new Uint8Array(await file.arrayBuffer());
  let ds: any;
  try {
    ds = dicomParser.parseDicom(buf);
  } catch (e: any) {
    throw new Error(`Not a readable DICOM file (${e?.message ?? "parse failed"}).`);
  }

  const transferSyntax: string = ds.string("x00020010") ?? "1.2.840.10008.1.2.1";
  if (!/^1\.2\.840\.10008\.1\.2(\.1|\.2)?$/.test(transferSyntax)) {
    throw new Error(
      `This DICOM is ${transferSyntax} (compressed). Export it as PNG or JPEG and drop that instead.`,
    );
  }

  const rows = ds.uint16("x00280010")!;
  const cols = ds.uint16("x00280011")!;
  const bitsAllocated = ds.uint16("x00280100") ?? 16;
  const pixelRepresentation = ds.uint16("x00280103") ?? 0;
  const samplesPerPixel = ds.uint16("x00280002") ?? 1;
  const photometric: string = ds.string("x00280004") ?? "MONOCHROME2";
  const slope = parseFloat(ds.string("x00281053") ?? "1") || 1;
  const intercept = parseFloat(ds.string("x00281052") ?? "0") || 0;
  const el = ds.elements.x7fe00010;
  if (!el) throw new Error("This DICOM has no pixel data element.");
  if (samplesPerPixel !== 1) {
    throw new Error("Colour DICOM is not handled here — export it as PNG.");
  }

  const n = rows * cols;
  const raw =
    bitsAllocated === 8
      ? new Uint8Array(buf.buffer, el.dataOffset, n)
      : pixelRepresentation === 1
        ? new Int16Array(buf.buffer, el.dataOffset, n)
        : new Uint16Array(buf.buffer, el.dataOffset, n);

  // Window from the file when it has one; otherwise from the data itself, which
  // is what a viewer does when WindowCenter is absent.
  let center = parseFloat((ds.string("x00281050") ?? "").split("\\")[0]);
  let width = parseFloat((ds.string("x00281051") ?? "").split("\\")[0]);
  if (!isFinite(center) || !isFinite(width) || width <= 0) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = raw[i] * slope + intercept;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    center = (hi + lo) / 2;
    width = Math.max(1, hi - lo);
  }

  const lo = center - width / 2;
  const inv = photometric === "MONOCHROME1";
  const rgba = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    let g = ((raw[i] * slope + intercept - lo) / width) * 255;
    g = g < 0 ? 0 : g > 255 ? 255 : g;
    if (inv) g = 255 - g;
    const o = i * 4;
    rgba[o] = rgba[o + 1] = rgba[o + 2] = g;
    rgba[o + 3] = 255;
  }

  const full = document.createElement("canvas");
  full.width = cols;
  full.height = rows;
  full.getContext("2d")!.putImageData(new ImageData(rgba, cols, rows), 0, 0);
  const scaled = drawScaled(full, cols, rows);
  const out = scaled.toDataURL("image/jpeg", JPEG_QUALITY);
  return {
    dataUrl: out,
    width: scaled.width,
    height: scaled.height,
    bytes: Math.round(((out.length - out.indexOf(",") - 1) * 3) / 4),
  };
}
