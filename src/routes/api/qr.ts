import { createFileRoute } from "@tanstack/react-router";
import QRCode from "qrcode";
import { QR_MARGIN, parseQrExportInput } from "@/lib/qr";
import { DOWNLOAD_MAX, allowRequest, clientKey } from "@/lib/rate-limit";

const METHOD_HEADERS = { Allow: "POST" };

async function readFields(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return {};
    return body as Record<string, unknown>;
  }
  const form = await request.formData();
  const fields: Record<string, unknown> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

function attachment(filename: string, type: string, body: Uint8Array | string) {
  const payload: BodyInit =
    typeof body === "string" ? body : new Uint8Array(body);
  return new Response(payload, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-RateLimit-Limit": String(DOWNLOAD_MAX),
    },
  });
}

async function handlePost(request: Request) {
  const limited = allowRequest(clientKey(request));
  if (!limited.ok) {
    return new Response("Too many downloads. Try again in a minute.", {
      status: 429,
      headers: {
        "Retry-After": String(limited.retryAfterSec),
        "Cache-Control": "no-store",
      },
    });
  }

  let fields: Record<string, unknown>;
  try {
    fields = await readFields(request);
  } catch {
    return new Response("Invalid request", { status: 400 });
  }

  const parsed = parseQrExportInput(fields);
  if (!parsed.ok) {
    return new Response(parsed.error, { status: parsed.status });
  }

  const { text, fg, bg, size, level, format, filename } = parsed.value;

  try {
    if (format === "svg") {
      const svg = await QRCode.toString(text, {
        type: "svg",
        errorCorrectionLevel: level,
        width: size,
        margin: QR_MARGIN,
        color: { dark: fg, light: bg },
      });
      return attachment(filename, "image/svg+xml;charset=utf-8", svg);
    }

    const buffer = await QRCode.toBuffer(text, {
      errorCorrectionLevel: level,
      width: size,
      margin: QR_MARGIN,
      type: "png",
      color: { dark: fg, light: bg },
    });
    return attachment(filename, "image/png", new Uint8Array(buffer));
  } catch {
    return new Response("Could not generate QR code", { status: 400 });
  }
}

export const Route = createFileRoute("/api/qr")({
  server: {
    handlers: {
      GET: async () =>
        new Response("Use POST to download a QR code", {
          status: 405,
          headers: METHOD_HEADERS,
        }),
      POST: async ({ request }) => handlePost(request),
    },
  },
});
