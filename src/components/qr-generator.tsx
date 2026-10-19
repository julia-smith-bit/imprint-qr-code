import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownToLine,
  Check,
  FileCode2,
  FolderOpen,
  Globe,
  Link2,
  Palette,
  QrCode,
  Shuffle,
  UserRound,
} from "lucide-react";
import { useResolvedTheme } from "@/components/page-theme-context";
import { Button } from "@/components/ui/button";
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
  type ErrorLevel,
  type ExportFormat,
  type PayloadKind,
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
import { qrUrl } from "@/lib/analytics";
import { creationPath, type CreationKind } from "@/lib/creations";
import { getCreationForEdit, getLibrary } from "@/lib/creations.functions";
import {
  checkContactDraft,
  checkLinksDraft,
  contactDraftFromTemplate,
  contactRequest,
  draftsFromCreation,
  emptyContactDraft,
  emptyLinksDraft,
  imagePreview,
  isBlankContactDraft,
  isBlankLinksDraft,
  linksDraftFromTemplate,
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
import { ClaimUsername, type AccountCreated } from "@/components/studio/claim-username";
import { LinkPanel } from "@/components/studio/page-preview";
import { ColorField } from "@/components/studio/color-field";
import { StyleFields } from "@/components/studio/style-fields";
import { TemplatePicker } from "@/components/studio/template-picker";
import type { Template } from "@/lib/templates";
import { ChoiceTiles, type ChoiceOption } from "@/components/studio/choice-tiles";
import { TILE_FOCUS, optionClass } from "@/components/studio/option-styles";
import { FoldSection } from "@/components/studio/fold-section";
import { cardFoldId, setFolds } from "@/components/studio/fold-store";
import { StudioMotion } from "@/components/studio/motion-provider";
import { StudioDock } from "@/components/studio/studio-dock";
import { panelId, tabId, type FormTab } from "@/components/studio/studio-tabs";

const DEFAULT_CONTENT = "https://example.com";
const DEFAULT_FG = "#1A1814";
const DEFAULT_BG = "#FFFFFF";
const HAD_LIBRARY_KEY = "imprint-had-library";

type PreviewStatus = "empty" | "ready" | "error";
/** undefined: still checking. null: signed out. username null: pre-username library. */
type Account = { username: string | null } | null | undefined;
/** Pages (Link Hub, Contact) preview as the mark or as the page its link opens. */
type PreviewTab = "qr" | "link";

const PREVIEW_TABS: readonly ChoiceOption<PreviewTab>[] = [
  { value: "qr", label: "QR", icon: <QrCode /> },
  { value: "link", label: "Page", icon: <Globe /> },
];

/** Every card in a page opened from My creations starts folded, so its sections read at a glance. */
function foldLoadedCards(draft: { items?: { key: string }[]; links?: { key: string }[]; socials: { key: string }[] }) {
  const keys = [...(draft.items ?? []), ...(draft.links ?? []), ...draft.socials].map((row) => row.key);
  setFolds(keys.map(cardFoldId), false);
}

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
  const dockId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  const [kind, setKind] = useState<PayloadKind>("links");
  const [text, setText] = useState(DEFAULT_CONTENT);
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
  const [previewTab, setPreviewTab] = useState<PreviewTab>("qr");
  const [formTab, setFormTab] = useState<FormTab>("content");

  // Pages (Links, Contact): each tab keeps its own draft and saved id.
  const [linksDraft, setLinksDraft] = useState<LinksDraft>(emptyLinksDraft);
  const [contactDraft, setContactDraft] = useState<ContactDraft>(emptyContactDraft);
  const [linksId, setLinksId] = useState<string | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const [linksGen, setLinksGen] = useState(0);
  const [contactGen, setContactGen] = useState(0);
  const [passcode, setPasscode] = useState<{ passcode: string; username: string } | null>(
    null,
  );
  const [origin, setOrigin] = useState<string | null>(null);
  const [account, setAccount] = useState<Account>(undefined);
  const [hadLibrary, setHadLibrary] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const onAccount = useCallback((result: AccountCreated) => {
    setAccount({ username: result.username });
    if (result.passcode) {
      setPasscode({ passcode: result.passcode, username: result.username });
    }
    writeFlag(HAD_LIBRARY_KEY);
  }, []);

  const canSave = Boolean(account?.username);
  const linksSync = useCreationSync({
    active: kind === "links",
    canSave,
    draft: linksDraft,
    setDraft: setLinksDraft,
    id: linksId,
    setId: setLinksId,
    generation: linksGen,
    check: checkLinksDraft,
    request: linksRequest,
    merge: mergeLinksResult,
  });
  const contactSync = useCreationSync({
    active: kind === "vcard",
    canSave,
    draft: contactDraft,
    setDraft: setContactDraft,
    id: contactId,
    setId: setContactId,
    generation: contactGen,
    check: checkContactDraft,
    request: contactRequest,
    merge: mergeContactResult,
  });

  const pageKind = pageKindOf(kind);
  const pageId = pageKind === "links" ? linksId : pageKind === "contact" ? contactId : null;
  const pageTheme = useResolvedTheme(
    pageKind === "links" ? linksDraft.theme : pageKind === "contact" ? contactDraft.theme : null,
  );
  // Text codes have no page: their QR settings always show.
  const showQrSettings = !pageKind || formTab === "qr";

  /** Style shows the page; QR code shows the mark. */
  function chooseFormTab(tab: FormTab) {
    setFormTab(tab);
    if (tab === "style") setPreviewTab("link");
    if (tab === "qr") setPreviewTab("qr");
    // Chosen from the dock far down a long tab: start the new one at its top.
    const panel = panelRef.current;
    if (panel && panel.getBoundingClientRect().top < 0) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      panel.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
    }
  }
  const pageUrl =
    pageKind && pageId && origin ? `${origin}${creationPath(pageKind, pageId)}` : null;
  // The mark carries a scan marker (?s=q) so analytics can tell scans from
  // shared links; the address shown and copied stays the plain page URL.
  const content = pageKind ? (pageUrl ? qrUrl(pageUrl) : "") : payloadText(kind, text);
  const lowContrast = isLowContrast(fg, bg);
  const ratio = contrastRatio(fg, bg);
  const canDownload =
    status === "ready" && Boolean(dataUrl) && Boolean(svgMarkup) && !lowContrast;
  const nameInput = {
    text,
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
        setAccount(library.unlocked ? { username: library.username } : null);
        if (library.unlocked) writeFlag(HAD_LIBRARY_KEY);
      })
      .catch(() => setAccount(null));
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
        foldLoadedCards(loaded.draft);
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

  /** A template for the new page; asks first if anything has been typed. */
  function applyTemplate(template: Template) {
    const blank =
      template.kind === "links" ? isBlankLinksDraft(linksDraft) : isBlankContactDraft(contactDraft);
    if (
      !blank &&
      !window.confirm(
        `Start from the ${template.name} template? What you've added to this page will be replaced.`,
      )
    ) {
      return;
    }
    if (template.kind === "links") setLinksDraft(linksDraftFromTemplate(template));
    else setContactDraft(contactDraftFromTemplate(template));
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
    pageKind !== null && !pageId && account === null && hadLibrary && !passcode;
  const draftReady =
    pageKind === "links"
      ? checkLinksDraft(linksDraft).state === "ready"
      : pageKind === "contact"
        ? checkContactDraft(contactDraft).state === "ready"
        : false;
  // A page is ready to save but there's no account (or no username) yet.
  const claimMode =
    draftReady && account !== undefined && !account?.username
      ? account === null
        ? ("create" as const)
        : ("claim" as const)
      : null;

  return (
    <StudioMotion>
    <div
      className={cn(
        "page-shell studio-shell mx-auto flex w-full max-w-5xl flex-col gap-10 sm:gap-12",
        pageKind && "studio-has-dock",
      )}
    >
      <header className="stagger-in flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">
            QR studio
          </p>
          <Button asChild variant="outline">
            <Link to="/library">
              <FolderOpen />
              My creations
              {account?.username ? (
                <span className="hidden font-normal text-muted-foreground sm:inline">
                  @{account.username}
                </span>
              ) : null}
            </Link>
          </Button>
        </div>
        <h1 className="font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          Imprint
        </h1>
        <p className="max-w-md text-base text-muted-foreground">
          Build a Link Hub or a contact page, or encode any text. The mark
          updates as you go — then download a PNG or SVG.
        </p>
      </header>

      <div className="studio-grid">
        <div className="studio-form flex flex-col gap-6">
          <fieldset className="flex flex-col gap-2">
            <legend
              id={kindLegendId}
              className="text-sm font-medium text-foreground"
            >
              Payload
            </legend>
            <div
              className="grid grid-cols-3 gap-2"
              role="radiogroup"
              aria-labelledby={kindLegendId}
            >
              {PAYLOAD_KINDS.map((option) => {
                const selected = option.value === kind;
                const Icon =
                  option.value === "links"
                    ? Link2
                    : option.value === "vcard"
                      ? UserRound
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
            <PasscodeCallout
              passcode={passcode.passcode}
              username={passcode.username}
              onDone={() => setPasscode(null)}
            />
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
            />
          ) : null}

          <div
            ref={panelRef}
            className="flex scroll-mt-4 flex-col gap-6 focus-visible:outline-none"
            {...(pageKind
              ? {
                  role: "tabpanel",
                  id: panelId(dockId),
                  "aria-labelledby": tabId(dockId, formTab),
                  tabIndex: -1,
                }
              : {})}
          >
          {pageKind && formTab === "content" && !pageId ? (
            <TemplatePicker kind={pageKind} onPick={applyTemplate} />
          ) : null}

          {kind === "vcard" && formTab === "content" ? (
            <ContactFields draft={contactDraft} onChange={setContactDraft} />
          ) : null}

          {kind === "links" && formTab === "content" ? (
            <LinkFields draft={linksDraft} onChange={setLinksDraft} status={linksSync.status} />
          ) : null}

          {kind === "links" && formTab === "style" ? (
            <StyleFields
              style={linksDraft}
              onStyle={(update) =>
                setLinksDraft((current) => ({ ...current, ...update(current) }))
              }
              layout={linksDraft.layout}
              onLayout={(layout) => setLinksDraft((current) => ({ ...current, layout }))}
              logoSrc={imagePreview(linksDraft.logo)}
              sampleTitle={linksDraft.title}
            />
          ) : null}

          {kind === "vcard" && formTab === "style" ? (
            <StyleFields
              style={contactDraft}
              onStyle={(update) =>
                setContactDraft((current) => ({ ...current, ...update(current) }))
              }
              logoSrc={imagePreview(contactDraft.logo)}
              sampleTitle={contactDraft.name}
            />
          ) : null}

          {claimMode && formTab !== "qr" ? (
            <ClaimUsername mode={claimMode} onDone={onAccount} />
          ) : null}

          {showQrSettings ? (
          <div className="flex flex-col">
          <FoldSection
            id="qr:colors"
            title="Colors"
            summary={
              <span className="inline-flex items-center gap-1.5">
                <Swatch color={fg} />
                <Swatch color={bg} />
                {`${fg} on ${bg}`}
              </span>
            }
            problem={lowContrast ? "Too little contrast to scan" : null}
          >
            <div className="flex flex-wrap gap-1">
              {pageKind ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    applyFg(pageTheme.qr.fg);
                    applyBg(pageTheme.qr.bg);
                  }}
                  className="h-9 px-2 text-muted-foreground"
                  title="QR colors that match the page and still scan well"
                >
                  <Palette />
                  Use page colors
                </Button>
              ) : null}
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
                      "pressable inline-flex h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium duration-quick ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
          </FoldSection>

          <FoldSection
            id="qr:size"
            title="Size"
            summary={`${size} px`}
            hint="Pixel size for PNG. SVG stays sharp at any scale."
          >
            <div className="flex items-baseline justify-between gap-3">
              <Label id={sizeLabelId}>PNG size</Label>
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
          </FoldSection>

          <FoldSection
            id="qr:level"
            title="Error correction"
            summary={`Level ${level} · ${ERROR_LEVELS.find((option) => option.value === level)?.hint ?? ""}`}
            hint="Higher levels survive scratches and smudges, but hold less data."
          >
            <fieldset className="flex flex-col gap-2">
              <legend id={eccLegendId} className="sr-only">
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
                        optionClass(selected),
                        TILE_FOCUS,
                        "flex min-h-11 flex-col justify-center px-3 py-2",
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
            </fieldset>
          </FoldSection>
          </div>
          ) : null}
          </div>
        </div>

        <aside className="studio-preview flex flex-col gap-4 lg:sticky lg:top-8">
          {pageKind ? (
            <ChoiceTiles
              legend="Preview"
              hideLegend
              size="sm"
              value={previewTab}
              options={PREVIEW_TABS}
              onChange={setPreviewTab}
            />
          ) : null}

          {pageKind && previewTab === "link" ? (
            <LinkPanel
              pageKind={pageKind}
              linksDraft={linksDraft}
              contactDraft={contactDraft}
              pageUrl={pageUrl}
            />
          ) : (
            <>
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
            </>
          )}
        </aside>
      </div>

      {pageKind ? (
        <StudioDock
          baseId={dockId}
          tab={formTab}
          onTab={chooseFormTab}
          pageUrl={pageUrl}
          pageId={pageId}
          status={sync.status}
          onNewPage={startNewPage}
        />
      ) : null}
    </div>
    </StudioMotion>
  );
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      className="size-3 shrink-0 rounded-sm ring-1 ring-foreground/15"
      style={{ backgroundColor: color }}
      aria-hidden
    />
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
