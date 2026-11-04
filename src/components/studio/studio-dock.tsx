import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  m,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import {
  ChartColumn,
  Check,
  CircleEllipsis,
  ExternalLink,
  FolderOpen,
  LoaderCircle,
  Palette,
  PenLine,
  Plus,
  QrCode,
  Save,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { Popover } from "@/components/ui/popover";
import type { SaveStatus } from "@/components/studio/use-creation-save";
import { panelId, tabId, type FormTab } from "@/components/studio/studio-tabs";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

const TABS: readonly { value: FormTab; label: string; Icon: LucideIcon }[] = [
  { value: "content", label: "Content", Icon: PenLine },
  { value: "style", label: "Style", Icon: Palette },
  { value: "qr", label: "QR code", Icon: QrCode },
];

const NOT_TYPED = new Set(["checkbox", "radio", "range", "button", "submit", "reset", "file", "color", "image"]);

function isTextField(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !NOT_TYPED.has(element.type);
}

/**
 * True while a text field has focus on a touch screen: the on-screen keyboard
 * is up, and the dock steps aside so it never covers what's being typed.
 */
function useTypingOnTouch(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const update = () => setTyping(coarse.matches && isTextField(document.activeElement));
    // Between two fields focus briefly leaves both: check once it has landed.
    const settle = () => window.requestAnimationFrame(update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", settle);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", settle);
    };
  }, []);
  return typing;
}

/**
 * The studio's floating dock (the Aceternity pattern): Content, Style and QR
 * code are tabs; Save saves the page (a dot means unsaved edits); Actions
 * opens the page's actions above it. Each item is a big icon with its name
 * underneath. On a mouse the icons swell as the pointer nears; on phones it
 * is a bar along the bottom.
 */
export function StudioDock({
  baseId,
  tab,
  onTab,
  pageUrl,
  pageId,
  status,
  dirty,
  onSave,
  onDiscard,
  onNewPage,
}: {
  baseId: string;
  tab: FormTab;
  onTab: (tab: FormTab) => void;
  pageUrl: string | null;
  pageId: string | null;
  status: SaveStatus;
  /** Edits not saved yet. */
  dirty: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onNewPage: () => void;
}) {
  const mouseX = useMotionValue(Infinity);
  const reduced = useReducedMotion();
  const magnify = useMedia("(hover: hover) and (pointer: fine) and (min-width: 640px)") && !reduced;
  const typing = useTypingOnTouch();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const navRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  /** While the actions are open the icons hold still, so the popover above them does too. */
  function openMenu(open: boolean) {
    setMenuOpen(open);
    if (open) mouseX.set(Infinity);
  }

  // Fields reached with Tab scroll clear of the dock.
  useEffect(() => {
    const root = document.documentElement;
    root.style.scrollPaddingBottom = "7.5rem";
    return () => {
      root.style.scrollPaddingBottom = "";
    };
  }, []);

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const target = TABS[next];
    if (!target) return;
    onTab(target.value);
    tabRefs.current[next]?.focus();
  }

  return (
    <div className="studio-dock-wrap" data-hidden={typing ? "" : undefined} inert={typing}>
      <nav
        ref={navRef}
        aria-label="Studio"
        className="studio-dock"
        onMouseMove={(event) => {
          if (magnify && !menuOpen) mouseX.set(event.clientX);
        }}
        onMouseLeave={() => mouseX.set(Infinity)}
      >
        <div role="tablist" aria-label="Edit" className="studio-dock-group" data-tour="dock-tabs">
          {TABS.map((item, index) => {
            const selected = item.value === tab;
            return (
              <DockItem
                key={item.value}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                mouseX={mouseX}
                Icon={item.Icon}
                label={item.label}
                active={selected}
                role="tab"
                id={tabId(baseId, item.value)}
                aria-selected={selected}
                aria-controls={panelId(baseId)}
                tabIndex={selected ? 0 : -1}
                onClick={() => onTab(item.value)}
                onKeyDown={(event) => onTabKey(event, index)}
              />
            );
          })}
        </div>
        <span aria-hidden className="studio-dock-divider" />
        <SaveItem mouseX={mouseX} status={status} dirty={dirty} saved={Boolean(pageUrl)} onSave={onSave} />
        <ActionsMenu
          anchor={navRef}
          open={menuOpen}
          onOpenChange={openMenu}
          mouseX={mouseX}
          pageUrl={pageUrl}
          pageId={pageId}
          status={status}
          dirty={dirty}
          onDiscard={onDiscard}
          onNewPage={onNewPage}
        />
      </nav>
    </div>
  );
}

/** An icon a dock item shows: a lucide icon, or a mark like the Identicuz one. */
export type DockIcon = ComponentType<{
  className?: string;
  strokeWidth?: number;
  "aria-hidden"?: boolean;
}>;

/** A dock item's look, for a button or a link (the public page's dock). */
export function dockItemClass(active: boolean, className?: string): string {
  return cn(
    "studio-dock-item focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
    className,
  );
}

/**
 * A dock item's icon in its bubble, with its label: the icon nearest the
 * pointer rises out of the fixed-height dock (the Aceternity springs).
 */
export function DockFace({
  mouseX,
  Icon,
  label,
  active = false,
  badge = false,
  spin = false,
}: {
  mouseX: MotionValue<number>;
  Icon: DockIcon;
  label: string;
  active?: boolean;
  /** A dot on the icon (unsaved edits). */
  badge?: boolean;
  spin?: boolean;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const distance = useTransform(mouseX, (x) => {
    const rect = box.current?.getBoundingClientRect();
    return rect && Number.isFinite(x) ? x - (rect.left + rect.width / 2) : Infinity;
  });
  const spring = { mass: 0.1, stiffness: 150, damping: 12 };
  const boxSize = useSpring(useTransform(distance, [-140, 0, 140], [40, 56, 40]), spring);
  const iconSize = useSpring(useTransform(distance, [-140, 0, 140], [22, 30, 22]), spring);
  return (
    <>
      <m.span ref={box} style={{ width: boxSize, height: boxSize }} className="studio-dock-bubble">
        <m.span
          style={{ width: iconSize, height: iconSize }}
          className={cn("flex [&_svg]:size-full", spin && "[&_svg]:animate-spin")}
        >
          <Icon aria-hidden strokeWidth={1.75} />
        </m.span>
        {badge ? <span aria-hidden className="studio-dock-badge" /> : null}
      </m.span>
      <span className={cn("whitespace-nowrap text-xs leading-none", active ? "font-semibold" : "font-medium")}>{label}</span>
    </>
  );
}

export function DockItem({
  mouseX,
  Icon,
  label,
  active,
  badge = false,
  spin = false,
  className,
  ref,
  ...props
}: ComponentProps<"button"> & {
  mouseX: MotionValue<number>;
  Icon: DockIcon;
  label: string;
  active: boolean;
  /** A dot on the icon (unsaved edits). */
  badge?: boolean;
  spin?: boolean;
}) {
  return (
    <button
      ref={ref}
      type="button"
      {...props}
      data-active={active ? "" : undefined}
      className={dockItemClass(active, className)}
    >
      <DockFace mouseX={mouseX} Icon={Icon} label={label} active={active} badge={badge} spin={spin} />
    </button>
  );
}

/**
 * Save, with the page's state in it: a dot for unsaved edits, a spinner while
 * saving, a check once everything is saved (then it has nothing to do).
 */
function SaveItem({
  mouseX,
  status,
  dirty,
  saved,
  onSave,
}: {
  mouseX: MotionValue<number>;
  status: SaveStatus;
  dirty: boolean;
  saved: boolean;
  onSave: () => void;
}) {
  const saving = status === "saving";
  const done = saved && !dirty && !saving;
  return (
    <DockItem
      mouseX={mouseX}
      Icon={saving ? LoaderCircle : done ? Check : Save}
      spin={saving}
      badge={dirty && !saving}
      label={saving ? "Saving" : done ? "Saved" : "Save"}
      active={false}
      aria-label={
        saving ? "Saving" : done ? "Saved, no changes" : dirty && saved ? "Save changes" : "Save page"
      }
      data-tour="dock-save"
      aria-keyshortcuts="Control+S Meta+S"
      aria-disabled={done || saving ? "true" : undefined}
      title="Save (Ctrl+S / ⌘S)"
      className={cn(dirty && !saving && "text-foreground", done && "cursor-default")}
      onClick={() => {
        if (!done && !saving) onSave();
      }}
    />
  );
}

function statusLine(status: SaveStatus, saved: boolean, dirty: boolean): string {
  if (status === "saving") return "Saving…";
  if (status === "error") return "Not saved: see the message above.";
  if (!saved) return "Not saved yet.";
  return dirty ? "Unsaved changes." : "All changes saved. The mark opens this page.";
}

/** Actions for the page, in a popover above the dock. */
function ActionsMenu({
  anchor,
  open,
  onOpenChange,
  mouseX,
  pageUrl,
  pageId,
  status,
  dirty,
  onDiscard,
  onNewPage,
}: {
  /** The dock: the popover sits above it, not above the (growing) Actions icon. */
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mouseX: MotionValue<number>;
  pageUrl: string | null;
  pageId: string | null;
  status: SaveStatus;
  dirty: boolean;
  onDiscard: () => void;
  onNewPage: () => void;
}) {
  const titleId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const saved = Boolean(pageUrl);
  const close = () => onOpenChange(false);

  /** Up / Down / Home / End move between the actions, like a menu. */
  function onListKey(event: KeyboardEvent<HTMLUListElement>) {
    const items = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-action]") ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown"
        ? (index + 1) % items.length
        : event.key === "ArrowUp"
          ? (index - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  }

  return (
    <Popover
      open={open}
      onOpenChange={onOpenChange}
      anchor={anchor}
      align="end"
      aria-labelledby={titleId}
      // Radix skips links when it picks the first focus; start on the first action instead.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        listRef.current?.querySelector<HTMLElement>("[data-action]")?.focus();
      }}
      trigger={
        <DockItem
          mouseX={mouseX}
          Icon={CircleEllipsis}
          label="Actions"
          active={false}
          data-tour="dock-actions"
          // Open, it reads as pressed (aria-expanded), not as a fourth selected tab.
          className={open ? "text-foreground" : undefined}
        />
      }
    >
      <div className="flex flex-col gap-0.5 px-2 pb-2 pt-1.5">
        <p id={titleId} className="text-sm font-medium text-foreground">
          Page actions
        </p>
        <p className="text-xs text-muted-foreground">{statusLine(status, saved, dirty)}</p>
      </div>
      <ul ref={listRef} className="flex flex-col gap-0.5" onKeyDown={onListKey}>
        <li>
          {pageUrl ? (
            <a
              href={pageUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-action=""
              className={ACTION_CLASS}
              onClick={close}
            >
              <ActionBody Icon={ExternalLink} label="Open page" hint="Opens in a new tab" />
            </a>
          ) : (
            <DisabledAction Icon={ExternalLink} label="Open page" />
          )}
        </li>
        <li>
          {pageUrl && pageId ? (
            <Link
              to="/library"
              search={{ stats: pageId }}
              data-action=""
              className={ACTION_CLASS}
              onClick={close}
            >
              <ActionBody Icon={ChartColumn} label="Analytics" hint="Scans and taps for this page" />
            </Link>
          ) : (
            <DisabledAction Icon={ChartColumn} label="Analytics" />
          )}
        </li>
        <li>
          <button
            type="button"
            data-action=""
            className={ACTION_CLASS}
            onClick={() => {
              close();
              onNewPage();
            }}
          >
            <ActionBody Icon={Plus} label="Start new page" hint="Clear the editor for a new page" />
          </button>
        </li>
        <li>
          {dirty && status !== "saving" ? (
            <button
              type="button"
              data-action=""
              className={ACTION_CLASS}
              onClick={() => {
                close();
                onDiscard();
              }}
            >
              <ActionBody
                Icon={Undo2}
                label="Discard changes"
                hint={saved ? "Back to the last saved version" : "Clear what isn't saved"}
              />
            </button>
          ) : (
            <button type="button" data-action="" aria-disabled="true" className={ACTION_CLASS}>
              <ActionBody Icon={Undo2} label="Discard changes" hint="No unsaved changes" disabled />
            </button>
          )}
        </li>
        <li>
          <Link to="/library" data-action="" className={ACTION_CLASS} onClick={close}>
            <ActionBody Icon={FolderOpen} label="My creations" hint="All your pages" />
          </Link>
        </li>
      </ul>
    </Popover>
  );
}

const ACTION_CLASS =
  "pressable flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-foreground hover:bg-well focus-visible:bg-well focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:hover:bg-transparent";

function ActionBody({
  Icon,
  label,
  hint,
  disabled = false,
}: {
  Icon: LucideIcon;
  label: string;
  hint: ReactNode;
  disabled?: boolean;
}) {
  return (
    <>
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg bg-well",
          disabled ? "text-muted-foreground" : "text-foreground",
        )}
      >
        <Icon className="size-5" aria-hidden strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cn("text-sm font-medium", disabled && "text-muted-foreground")}>{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </>
  );
}

/** Listed even before the page is saved, so it's clear what's coming. */
function DisabledAction({ Icon, label }: { Icon: LucideIcon; label: string }) {
  return (
    <button type="button" data-action="" aria-disabled="true" className={ACTION_CLASS}>
      <ActionBody Icon={Icon} label={label} hint="Save the page first" disabled />
    </button>
  );
}
