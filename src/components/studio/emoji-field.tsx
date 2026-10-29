import {
  lazy,
  Suspense,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type RefObject,
} from "react";
import { SmilePlus } from "lucide-react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { graphemeCount, limitText } from "@/lib/text";
import { cn } from "@/lib/utils";

const EmojiPanel = lazy(() => import("@/components/studio/emoji-picker"));

/** Phones and touch screens get a bottom sheet; mouse screens, a popover. */
const SHEET = "(max-width: 639px), (pointer: coarse)";

function subscribeSheet(listener: () => void) {
  const media = window.matchMedia(SHEET);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * A smiley inside a text field that opens the emoji picker. The emoji goes
 * where the caret was (or replaces the selection), and the caret lands
 * after it. At the limit nothing is added and the button says so.
 */
function EmojiButton({
  fieldRef,
  value,
  max,
  onValueChange,
  label,
  className,
}: {
  fieldRef: RefObject<Field | null>;
  value: string;
  max: number;
  onValueChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const statusId = useId();
  const sheet = useSyncExternalStore(
    subscribeSheet,
    () => window.matchMedia(SHEET).matches,
    () => false,
  );
  // Set when an emoji went in: focus goes back to the field, not the button.
  const inserted = useRef(false);

  function insert(emoji: string) {
    const field = fieldRef.current;
    // A field keeps its selection after losing focus.
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (graphemeCount(next) > max) {
      setFull(true);
      window.setTimeout(() => setFull(false), 1600);
      return;
    }
    onValueChange(next);
    inserted.current = true;
    setOpen(false);
    const caret = start + emoji.length;
    // After React has written the new value and the picker has closed.
    window.requestAnimationFrame(() => {
      if (!field) return;
      // On touch screens focusing would bring the keyboard back up.
      if (!sheet) field.focus({ preventScroll: true });
      field.setSelectionRange(caret, caret);
    });
  }

  const trigger = (
    <button
      type="button"
      aria-label={`Add emoji to ${label}`}
      aria-describedby={full ? statusId : undefined}
      title="Add emoji"
      data-full={full ? "" : undefined}
      className={cn(
        "emoji-trigger pressable absolute flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-well hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        open && "bg-well text-foreground",
        className,
      )}
      onClick={sheet ? () => setOpen(true) : undefined}
    >
      <SmilePlus className="size-4" aria-hidden />
    </button>
  );

  const panel = (
    <Suspense
      fallback={
        <p className="flex h-[22rem] items-center justify-center text-sm text-muted-foreground">
          Loading emoji…
        </p>
      }
    >
      <EmojiPanel
        onPick={insert}
        className={sheet ? "[--emoji-bg:var(--color-background)]" : undefined}
      />
    </Suspense>
  );

  return (
    <span>
      <span id={statusId} className="sr-only" role="status">
        {full ? `${label} is full: ${max} characters.` : ""}
      </span>
      {sheet ? (
        <>
          {trigger}
          <Drawer open={open} onOpenChange={setOpen}>
            <DrawerContent className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <DrawerTitle className="px-1 pb-1 pt-2 text-sm font-medium text-foreground">
                Emoji for {label.toLowerCase()}
              </DrawerTitle>
              {panel}
            </DrawerContent>
          </Drawer>
        </>
      ) : (
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger={trigger}
          side="bottom"
          align="end"
          sideOffset={8}
          aria-label={`Emoji for ${label.toLowerCase()}`}
          className="w-[min(21rem,calc(100vw-2rem))]"
          onCloseAutoFocus={(event) => {
            if (inserted.current) {
              inserted.current = false;
              event.preventDefault();
            }
          }}
        >
          {panel}
        </Popover>
      )}
    </span>
  );
}

type EmojiFieldProps = {
  value: string;
  /** Characters as people count them (an emoji is one). */
  max: number;
  onValueChange: (value: string) => void;
  /** Names the field for the emoji button ("Page title"). */
  label: string;
};

/** A one-line text field with an emoji button at its end. */
export function EmojiInput({
  value,
  max,
  onValueChange,
  label,
  className,
  ...props
}: EmojiFieldProps & Omit<ComponentProps<"input">, "value" | "onChange" | "maxLength">) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <Input
        {...props}
        ref={ref}
        value={value}
        onChange={(event) => onValueChange(limitText(value, event.target.value, max))}
        className={cn("pr-11", className)}
      />
      <EmojiButton
        fieldRef={ref}
        value={value}
        max={max}
        onValueChange={onValueChange}
        label={label}
        className="right-1.5 top-1.5"
      />
    </div>
  );
}

/** A text area with an emoji button in its top corner. */
export function EmojiTextarea({
  value,
  max,
  onValueChange,
  label,
  className,
  ...props
}: EmojiFieldProps & Omit<ComponentProps<"textarea">, "value" | "onChange" | "maxLength">) {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <div className="relative">
      <Textarea
        {...props}
        ref={ref}
        value={value}
        onChange={(event) => onValueChange(limitText(value, event.target.value, max))}
        className={cn("pr-11", className)}
      />
      <EmojiButton
        fieldRef={ref}
        value={value}
        max={max}
        onValueChange={onValueChange}
        label={label}
        className="right-1.5 top-1.5"
      />
    </div>
  );
}
