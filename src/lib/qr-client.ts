import {
  LOGO_FILE_MAX_BYTES,
  QR_MARGIN,
  dataUrlToPngBlob,
  type ErrorLevel,
  type ExportFormat,
} from "@/lib/qr";

export function isEmbeddedPreview(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export function postDownloadForm(fields: Record<string, string>) {
  let iframe = document.getElementById(
    "qr-download-frame",
  ) as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "qr-download-frame";
    iframe.name = "qr-download-frame";
    iframe.setAttribute("aria-hidden", "true");
    iframe.setAttribute("tabindex", "-1");
    iframe.style.position = "absolute";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    document.body.appendChild(iframe);
  }

  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/qr";
  form.target = "qr-download-frame";
  form.style.display = "none";
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read image"));
    image.src = src;
  });
}

/**
 * An uploaded logo or link cover, ready to store: rasterized (SVG never leaves
 * the browser), capped at `max` px on its long side, and encoded small enough
 * to fit `maxChars` — WebP first, JPEG on browsers that can't encode WebP
 * (flattened onto the page's card color).
 */
export async function readImageFile(
  file: File,
  options: { max: number; maxChars: number },
): Promise<string> {
  if (file.size > LOGO_FILE_MAX_BYTES * 8) {
    throw new Error("Image must be under 8 MB.");
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("Choose a PNG, JPG, WebP, or SVG image.");
  }
  const objectUrl = URL.createObjectURL(file);
  let image: HTMLImageElement;
  try {
    image = await loadImage(objectUrl);
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error("Could not read that image.");
  }
  try {
    const steps = [options.max, Math.round(options.max * 0.75), Math.round(options.max * 0.5)];
    for (const max of steps) {
      const scale = Math.min(1, max / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not prepare the image.");
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL("image/webp", 0.86);
      if (webp.startsWith("data:image/webp") && webp.length <= options.maxChars) {
        return webp;
      }
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#faf8f4";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL("image/jpeg", 0.84);
      if (jpeg.length <= options.maxChars) return jpeg;
    }
    throw new Error("That image is too detailed. Try a smaller one.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export type RenderOptions = {
  text: string;
  fg: string;
  bg: string;
  size: number;
  level: ErrorLevel;
};

export async function composeQrPng(options: RenderOptions): Promise<string> {
  const { default: QRCode } = await import("qrcode");
  return QRCode.toDataURL(options.text, {
    errorCorrectionLevel: options.level,
    width: options.size,
    margin: QR_MARGIN,
    color: { dark: options.fg, light: options.bg },
  });
}

export async function composeQrSvg(options: RenderOptions): Promise<string> {
  const { default: QRCode } = await import("qrcode");
  return QRCode.toString(options.text, {
    type: "svg",
    errorCorrectionLevel: options.level,
    width: options.size,
    margin: QR_MARGIN,
    color: { dark: options.fg, light: options.bg },
  });
}

export function blobForFormat(
  format: ExportFormat,
  pngDataUrl: string,
  svgMarkup: string,
): Blob {
  if (format === "svg") {
    return new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  }
  return dataUrlToPngBlob(pngDataUrl);
}
