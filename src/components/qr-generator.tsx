import { useCallback, useEffect, useId, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  Check,
  FileCode2,
  FolderOpen,
  Link2,
  QrCode,
  Shuffle,
  UserRound,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  COLOR_PRESETS,
  ERROR_LEVELS,
  PAYLOAD_KINDS,
  SIZE_DEFAULT,
  SIZE_MAX,
  SIZE_MIN,
  SIZE_STEP,
  TEXT_MAX,
  WIFI_SECURITIES,
  type ErrorLevel,
  type ExportFormat,
  type PayloadKind,
  type WifiPayload,
  contrastRatio,
  filenameFromKind,
  isLowContrast,
  normalizeHex,
  payloadText,
} from "@/lib/qr";
import {
  blobForFormat,
  composeQrPng,
  composeQrSvg,
  isEmbeddedPreview,
  postDownloadForm,
  saveBlob,
} from "@/lib/qr-client";
import { creationPath, type CreationKind } from "@/lib/creations";
import { getCreationForEdit, getLibrary } from "@/lib/creations.functions";
import {
  checkContactDraft,
  checkLinksDraft,
  contactRequest,
  draftsFromCreation,
  emptyContactDraft,
  emptyLinksDraft,
  linksRequest,
  mergeContactResult,
  mergeLinksResult,
  type ContactDraft,
  type LinksDraft,
} from "@/components/studio/drafts";
import { useCreationSync } from "@/components/studio/use-creation-sync";
import { LinkFields } from "@/components/studio/link-fields";
import { ContactFields } from "@/components/studio/contact-fields";
import { PageStatus, PasscodeCallout } from "@/components/studio/page-status";

const DEFAULT_CONTENT = "https://example.com";
const DEFAULT_FG = "#1A1814";
const DEFAULT_BG = "#FFFFFF";
const EMPTY_WIFI: WifiPayload = {
  ssid: "",
  password: "",
  security: "WPA",
  hidden: false,
};
const HAD_LIBRARY_KEY = "imprint-had-library";

type PreviewStatus = "empty" | "ready" | "error";

/** Where scanned codes should land: the deployed site, never a dev host. */
function publicOrigin(): string {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined;
  return configured?.trim().replace(/\/+$/, "") || window.location.origin;
}

function isLocalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname;
    return (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      /^(10|192\.168)\./.test(host)
    );
  } catch {
    return false;
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // storage blocked: the hint simply won't show next time
  }
}

/** Payload tab → the page kind it saves, if it makes a page. */
function pageKindOf(kind: PayloadKind): CreationKind | null {
  return kind === "links" ? "links" : kind === "vcard" ? "contact" : null;
}

export function QrGenerator({ editId = null }: { editId?: string | null }) {
  const navigate = useNavigate();
  const contentId = useId();
  const sizeLabelId = useId();
  const eccLegendId = useId();
  const kindLegendId = useId();
  const fgId = useId();
  const bgId = useId();
  const fgHexId = useId();
  const bgHexId = useId();
  const statusId = useId();
  const contrastId = useId();

  const [kind, setKind] = useState<PayloadKind>("text");
  const [text, setText] = useState(DEFAULT_CONTENT);
  const [wifi, setWifi] = useState<WifiPayload>(EMPTY_WIFI);
  const [fg, setFg] = useState(DEFAULT_FG);
  const [bg, setBg] = useState(DEFAULT_BG);
  const [fgDraft, setFgDraft] = useState(DEFAULT_FG);
  const [bgDraft, setBgDraft] = useState(DEFAULT_BG);
  const [size, setSize] = useState(SIZE_DEFAULT);
  const [level, setLevel] = useState<ErrorLevel>("M");
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [svgMarkup, setSvgMarkup] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewStatus>("empty");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState<ExportFormat | null>(null);

  // Pages (Links, Contact): each tab keeps its own draft and saved id.
  const [linksDraft, setLinksDraft] = useState<LinksDraft>(emptyLinksDraft);
  const [contactDraft, setContactDraft] = useState<ContactDraft>(emptyContactDraft);
  const [linksId, setLinksId] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [linksGen, setLinksGen] = useState(0);
  const [contactGen, setContactGen] = useState(0);
  const [passcode, setPasscode] = useState<string | null>(null);
  const [origin, setOrigin] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [hadLibrary, setHadLibrary] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const onPasscode = useCallback((code: string) => {
    setPasscode(code);
    setUnlocked(true);
    writeFlag(HAD_LIBRARY_KEY);
  }, []);

  const linksSync = useCreationSync({
    active: kind === "links",
    draft: linksDraft,
    setDraft: setLinksDraft,
    id: linksId,
    setId: setLinksId,
    generation: linksGen,
    check: checkLinksDraft,
    request: linksRequest,
    merge: mergeLinksResult,
    onPasscode,
  });
  const contactSync = useCreationSync({
    active: kind === "vcard",
    draft: contactDraft,
    setDraft: setContactDraft,
    id: contactId,
    setId: setContactId,
    generation: contactGen,
    check: checkContactDraft,
    request: contactRequest,
    merge: mergeContactResult,
    onPasscode,
  });

  const pageKind = pageKindOf(kind);
  const pageId = pageKind === "links" ? linksId : pageKind === "contact" ? contactId : null;
  const pageUrl =
    pageKind && pageId && origin ? `${origin}${creationPath(pageKind, pageId)}` : null;
  const content = pageKind ? (pageUrl ?? "") : payloadText(kind, text, wifi);
  const lowContrast = isLowContrast(fg, bg);
  const ratio = contrastRatio(fg, bg);
  const canDownload =
    status === "ready" && Boolean(dataUrl) && Boolean(svgMarkup) && !lowContrast;
  const nameInput = {
    text,
    ssid: wifi.ssid,
    name: contactDraft.name,
    title: linksDraft.title,
  };
  const pngName = filenameFromKind(kind, nameInput, "png");
  const svgName = filenameFromKind(kind, nameInput, "svg");

  useEffect(() => {
    setOrigin(publicOrigin());
    setHadLibrary(readFlag(HAD_LIBRARY_KEY));
    void getLibrary()
      .then((library) => {
        setUnlocked(library.unlocked);
        if (library.unlocked) writeFlag(HAD_LIBRARY_KEY);
      })
      .catch(() => setUnlocked(false));
  }, []);

  // /?edit=<id> (from My creations): load that page into its tab.
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    setLoadError(null);
    void getCreationForEdit({ data: { id: editId } })
      .then((creation) => {
        if (cancelled) return;
        const loaded = draftsFromCreation(creation);
        if (loaded.kind === "links") {
          setLinksGen((value) => value + 1);
          setLinksDraft(loaded.draft);
          setLinksId(creation.id);
          setKind("links");
        } else {
          setContactGen((value) => value + 1);
          setContactDraft(loaded.draft);
          setContactId(creation.id);
          setKind("vcard");
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(
          error instanceof Error && error.message
            ? error.message
            : "Could not open that page for editing.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [editId]);

  useEffect(() => {
    const payload = content;
    let cancelled = false;

    if (!payload) {
      setDataUrl(null);
      setSvgMarkup(null);
      setStatus("empty");
      setErrorMessage(null);
      return;
    }

    if (payload.length > TEXT_MAX) {
      setDataUrl(null);
      setSvgMarkup(null);
      setStatus("error");
      setErrorMessage("This text is too long for a QR code. Shorten it.");
      return;
    }

    void (async () => {
      try {
        const options = { text: payload, fg, bg, size, level };
        const [png, svg] = await Promise.all([
          composeQrPng(options),
          composeQrSvg(options),
        ]);
        if (cancelled) return;
        setDataUrl(png);
        setSvgMarkup(svg);
        setStatus("ready");
        setErrorMessage(null);
      } catch {
        if (cancelled) return;
        setDataUrl(null);
        setSvgMarkup(null);
        setStatus("error");
        setErrorMessage(
          "This text is too long for a QR code. Shorten it or choose a lower error-correction level.",
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [content, fg, bg, size, level]);

  useEffect(() => {
    if (!downloaded) return;
    const timer = window.setTimeout(() => setDownloaded(null), 1800);
    return () => window.clearTimeout(timer);
  }, [downloaded]);

  function applyFg(next: string) {
    const hex = normalizeHex(next);
    if (!hex) return;
    setFg(hex);
    setFgDraft(hex);
  }

  function applyBg(next: string) {
    const hex = normalizeHex(next);
    if (!hex) return;
    setBg(hex);
    setBgDraft(hex);
  }

  function swapColors() {
    const nextFg = bg;
    const nextBg = fg;
    setFg(nextFg);
    setBg(nextBg);
    setFgDraft(nextFg);
    setBgDraft(nextBg);
  }

  function startNewPage() {
    if (pageKind === "links") {
      setLinksGen((value) => value + 1);
      setLinksDraft(emptyLinksDraft());
      setLinksId(null);
    } else if (pageKind === "contact") {
      setContactGen((value) => value + 1);
      setContactDraft(emptyContactDraft());
      setContactId(null);
    }
    if (editId) void navigate({ to: "/", search: {} });
  }

  function download(format: ExportFormat) {
    if (!canDownload || !dataUrl || !svgMarkup) return;
    setDownloaded(format);
    const filename = format === "png" ? pngName : svgName;
    if (isEmbeddedPreview()) {
      postDownloadForm({
        text: content,
        fg,
        bg,
        size: String(size),
        level,
        format,
        filename,
      });
      return;
    }
    saveBlob(blobForFormat(format, dataUrl, svgMarkup), filename);
  }

  const sync = pageKind === "links" ? linksSync : contactSync;
  const showWelcomeBack =
    pageKind !== null && !pageId && unlocked === false && hadLibrary && !passcode;

  return (
    <div className="page-shell mx-auto flex w-full max-w-5xl flex-col gap-10 sm:gap-12">
      <header className="stagger-in flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">
            QR studio
          </p>
          <Button asChild variant="ghost" size="sm" className="-mr-2 text-muted-foreground">
            <Link to="/library">
              <FolderOpen />
              My creations
            </Link>
          </Button>
        </div>
        <h1 className="font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          Imprint
        </h1>
        <p className="max-w-md text-base text-muted-foreground">
          Type a URL or Wi-Fi network, or build a contact or links page. The
          mark updates as you go — then download a PNG or SVG.
        </p>
      </header>

      <div className="studio-grid">
        <form
          className="studio-form flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            download("png");
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend
              id={kindLegendId}
              className="text-sm font-medium text-foreground"
            >
              Payload
            </legend>
            <div
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              role="radiogroup"
              aria-labelledby={kindLegendId}
            >
              {PAYLOAD_KINDS.map((option) => {
                const selected = option.value === kind;
                const Icon =
                  option.value === "wifi"
                    ? Wifi
                    : option.value === "vcard"
                      ? UserRound
                      : option.value === "links"
                        ? Link2
                        : QrCode;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "pressable flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium duration-quick ease-out",
                      selected
                        ? "border-foreground bg-card text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="payload-kind"
                      value={option.value}
                      checked={selected}
                      onChange={() => setKind(option.value)}
                      className="sr-only"
                    />
                    <Icon className="size-4" aria-hidden />
                    {option.label}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {loadError ? (
            <p className="rounded-lg bg-card px-4 py-3 text-sm text-destructive shadow-border" role="alert">
              {loadError}{" "}
              <Link to="/library" className="underline underline-offset-4">
                Open My creations
              </Link>
            </p>
          ) : null}

          {passcode && pageKind ? (
            <PasscodeCallout passcode={passcode} onDone={() => setPasscode(null)} />
          ) : null}

          {showWelcomeBack ? (
            <p className="rounded-lg bg-card px-4 py-3 text-sm text-muted-foreground shadow-border">
              Made pages here before?{" "}
              <Link
                to="/library"
                className="text-foreground underline decoration-border underline-offset-4"
              >
                Unlock My creations
              </Link>{" "}
              first, so this page joins the rest. Otherwise you'll get a new passcode.
            </p>
          ) : null}

          {kind === "text" ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor={contentId}>Content</Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {text.length} characters
                </span>
              </div>
              <Textarea
                id={contentId}
                name="content"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="https://example.com or any text"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                autoComplete="off"
                aria-describedby={statusId}
                aria-invalid={status === "error"}
              />
            </div>
          ) : null}

          {kind === "wifi" ? (
            <WifiFields wifi={wifi} onChange={setWifi} />
          ) : null}

          {kind === "vcard" ? (
            <ContactFields draft={contactDraft} onChange={setContactDraft} />
          ) : null}

          {kind === "links" ? (
            <LinkFields draft={linksDraft} onChange={setLinksDraft} status={linksSync.status} />
          ) : null}

          {pageKind ? (
            <PageStatus
              status={sync.status}
              error={sync.error}
              note={sync.note}
              pageUrl={pageUrl}
              localOnly={pageUrl ? isLocalOrigin(pageUrl) : false}
              idleHint={
                pageKind === "links"
                  ? "Add a label and address. The mark opens one page with every link."
                  : "Add a name. The mark opens a contact page with a Save contact button."
              }
              onNewPage={startNewPage}
            />
          ) : null}

          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-foreground">Colors</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={swapColors}
                className="h-9 px-2 text-muted-foreground"
              >
                <Shuffle />
                Swap
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <ColorField
                colorId={fgId}
                hexId={fgHexId}
                label="Foreground"
                value={fg}
                draft={fgDraft}
                onDraftChange={setFgDraft}
                onCommit={applyFg}
              />
              <ColorField
                colorId={bgId}
                hexId={bgHexId}
                label="Background"
                value={bg}
                draft={bgDraft}
                onDraftChange={setBgDraft}
                onCommit={applyBg}
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {COLOR_PRESETS.map((preset) => {
                const active = preset.fg === fg && preset.bg === bg;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      applyFg(preset.fg);
                      applyBg(preset.bg);
                    }}
                    aria-pressed={active}
                    aria-label={`${preset.name} colors, foreground ${preset.fg}, background ${preset.bg}`}
                    className={cn(
                      "pressable inline-flex h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium duration-quick ease-out",
                      active
                        ? "border-foreground bg-card text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    <span
                      className="size-4 rounded-sm ring-1 ring-foreground/15"
                      style={{ backgroundColor: preset.fg }}
                      aria-hidden
                    />
                    {preset.name}
                  </button>
                );
              })}
            </div>

            {lowContrast ? (
              <p
                id={contrastId}
                className="text-sm text-destructive"
                role="status"
              >
                Foreground and background are too close in contrast (
                {ratio.toFixed(1)}:1). Scanners may fail.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3">
              <Label id={sizeLabelId}>Size</Label>
              <span className="text-sm tabular-nums text-muted-foreground">
                {size} px
              </span>
            </div>
            <Slider
              min={SIZE_MIN}
              max={SIZE_MAX}
              step={SIZE_STEP}
              value={[size]}
              onValueChange={(values) => {
                const next = values[0];
                if (typeof next === "number") setSize(next);
              }}
              aria-labelledby={sizeLabelId}
              aria-valuetext={`${size} pixels`}
            />
            <p className="text-xs text-muted-foreground">
              Pixel size for PNG. SVG stays sharp at any scale.
            </p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend
              id={eccLegendId}
              className="text-sm font-medium text-foreground"
            >
              Error correction
            </legend>
            <div
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              role="radiogroup"
              aria-labelledby={eccLegendId}
            >
              {ERROR_LEVELS.map((option) => {
                const selected = option.value === level;
                return (
                  <label
                    key={option.value}
                    className={cn(
                      "pressable flex min-h-11 cursor-pointer flex-col justify-center rounded-md border px-3 py-2 duration-quick ease-out",
                      selected
                        ? "border-foreground bg-card text-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="error-correction"
                      value={option.value}
                      checked={selected}
                      onChange={() => setLevel(option.value)}
                      className="sr-only"
                    />
                    <span className="text-sm font-medium">{option.label}</span>
                    <span className="text-xs">{option.hint}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Higher levels survive scratches and smudges, but hold less data.
            </p>
          </fieldset>
        </form>

        <aside className="studio-preview flex flex-col gap-4 lg:sticky lg:top-8">
          <div className="rounded-2xl bg-card p-4 text-card-foreground shadow-border">
            <div
              className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-well"
              style={status === "ready" ? { backgroundColor: bg } : undefined}
            >
              {status === "ready" && dataUrl ? (
                <img
                  src={dataUrl}
                  alt="Generated QR code"
                  width={size}
                  height={size}
                  className="qr-image"
                  draggable={false}
                />
              ) : (
                <EmptyPreview status={status} />
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2 px-1">
            <p id={statusId} className="sr-only" aria-live="polite">
              {status === "ready"
                ? "QR code updated"
                : status === "error"
                  ? errorMessage
                  : "Enter text to generate a QR code"}
            </p>
            {errorMessage ? (
              <p className="text-sm text-destructive" role="alert">
                {errorMessage}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {pageKind ? "Page" : "Specimen"} · {size} px · Level {level}
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2">
              <DownloadButton
                format="png"
                ready={canDownload}
                saved={downloaded === "png"}
                contrastId={lowContrast ? contrastId : undefined}
                onDownload={download}
              />
              <DownloadButton
                format="svg"
                ready={canDownload}
                saved={downloaded === "svg"}
                contrastId={lowContrast ? contrastId : undefined}
                onDownload={download}
              />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function DownloadButton({
  format,
  ready,
  saved,
  contrastId,
  onDownload,
}: {
  format: ExportFormat;
  ready: boolean;
  saved: boolean;
  contrastId?: string;
  onDownload: (format: ExportFormat) => void;
}) {
  const label = format === "png" ? "PNG" : "SVG";
  const Icon = format === "png" ? ArrowDownToLine : FileCode2;
  return (
    <Button
      type="button"
      size="lg"
      variant={format === "png" ? "default" : "outline"}
      className="w-full"
      disabled={!ready}
      aria-describedby={contrastId}
      onClick={() => onDownload(format)}
    >
      {saved ? <Check /> : <Icon />}
      {saved ? `Saved ${label}` : `Download ${label}`}
    </Button>
  );
}


function WifiFields({
  wifi,
  onChange,
}: {
  wifi: WifiPayload;
  onChange: (next: WifiPayload) => void;
}) {
  const ssidId = useId();
  const passwordId = useId();
  const securityId = useId();
  const hiddenId = useId();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor={ssidId}>Network name</Label>
        <Input
          id={ssidId}
          value={wifi.ssid}
          onChange={(event) =>
            onChange({ ...wifi, ssid: event.target.value })
          }
          placeholder="Cafe Guest"
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend
          id={securityId}
          className="text-sm font-medium text-foreground"
        >
          Security
        </legend>
        <div
          className="grid grid-cols-3 gap-2"
          role="radiogroup"
          aria-labelledby={securityId}
        >
          {WIFI_SECURITIES.map((option) => {
            const selected = option.value === wifi.security;
            return (
              <label
                key={option.value}
                className={cn(
                  "pressable flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-sm font-medium duration-quick ease-out",
                  selected
                    ? "border-foreground bg-card text-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="wifi-security"
                  value={option.value}
                  checked={selected}
                  onChange={() =>
                    onChange({ ...wifi, security: option.value })
                  }
                  className="sr-only"
                />
                {option.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {wifi.security !== "nopass" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={passwordId}>Password</Label>
          <Input
            id={passwordId}
            type="password"
            value={wifi.password}
            onChange={(event) =>
              onChange({ ...wifi, password: event.target.value })
            }
            autoComplete="off"
            spellCheck={false}
          />
          <p className="text-xs text-muted-foreground">
            The code stores this password in plain text. Anyone who scans it
            can join.
          </p>
        </div>
      ) : null}
      <label
        htmlFor={hiddenId}
        className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"
      >
        <input
          id={hiddenId}
          type="checkbox"
          checked={wifi.hidden}
          onChange={(event) =>
            onChange({ ...wifi, hidden: event.target.checked })
          }
          className="size-4 accent-foreground"
        />
        Hidden network
      </label>
    </div>
  );
}


function ColorField({
  colorId,
  hexId,
  label,
  value,
  draft,
  onDraftChange,
  onCommit,
}: {
  colorId: string;
  hexId: string;
  label: string;
  value: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  const invalid = draft !== value && normalizeHex(draft) === null;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={colorId}>{label}</Label>
      <div className="flex gap-2">
        <input
          id={colorId}
          type="color"
          value={value}
          onChange={(event) => onCommit(event.target.value)}
          className="size-11 shrink-0 rounded-md shadow-border"
          aria-label={`${label} color picker`}
        />
        <Input
          id={hexId}
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            onDraftChange(next);
            const hex = normalizeHex(next, { short: false });
            if (hex) onCommit(hex);
          }}
          onBlur={() => {
            const hex = normalizeHex(draft);
            if (hex) onCommit(hex);
            else onDraftChange(value);
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label={`${label} hex value`}
          aria-invalid={invalid}
          className="font-mono uppercase"
        />
      </div>
    </div>
  );
}

function EmptyPreview({ status }: { status: PreviewStatus }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 text-center text-muted-foreground">
      <QrCode className="size-8" strokeWidth={1.5} aria-hidden />
      <p className="text-sm">
        {status === "error"
          ? "Could not build this mark"
          : "Your mark will appear here"}
      </p>
    </div>
  );
}
