import { useState } from "react";
import {
  EmojiPicker,
  type EmojiPickerListCategoryHeaderProps,
  type EmojiPickerListEmojiProps,
  type EmojiPickerListRowProps,
  type SkinTone,
} from "frimousse";
import { cn } from "@/lib/utils";

/**
 * The emoji picker's panel (frimousse, headless, styled here). Loaded only
 * when an emoji button is first pressed. Its emoji list is served by Identicuz
 * itself (scripts/static-assets.mjs, copied whenever Vite starts), not a CDN.
 */
const EMOJI_DATA_URL = "/emoji";
const TONE_KEY = "imprint-emoji-tone";
const RECENT_KEY = "imprint-emoji-recent";
const RECENT_MAX = 16;
const TONES: readonly SkinTone[] = ["none", "light", "medium-light", "medium", "medium-dark", "dark"];
/** Every emoji the same size (frimousse needs equal rows for its virtual list). */
const CELL =
  "flex size-9 items-center justify-center rounded-md text-xl leading-none hover:bg-well focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[active]:bg-well";

function readTone(): SkinTone {
  try {
    const stored = localStorage.getItem(TONE_KEY) as SkinTone | null;
    return stored && TONES.includes(stored) ? stored : "none";
  } catch {
    return "none";
  }
}

function readRecent(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((value): value is string => typeof value === "string").slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice just isn't remembered
  }
}

export default function EmojiPanel({
  onPick,
  className,
}: {
  onPick: (emoji: string) => void;
  className?: string;
}) {
  const [tone, setTone] = useState<SkinTone>(readTone);
  const [recent, setRecent] = useState<string[]>(readRecent);

  function pick(emoji: string) {
    const next = [emoji, ...recent.filter((value) => value !== emoji)].slice(0, RECENT_MAX);
    setRecent(next);
    store(RECENT_KEY, JSON.stringify(next));
    onPick(emoji);
  }

  return (
    <EmojiPicker.Root
      // --emoji-bg: the surface it sits on (sticky headers cover the list with it).
      className={cn("isolate flex h-[22rem] w-full flex-col [--emoji-bg:var(--color-card)]", className)}
      columns={8}
      skinTone={tone}
      emojibaseUrl={EMOJI_DATA_URL}
      onEmojiSelect={({ emoji }) => pick(emoji)}
    >
      <div className="flex items-center gap-2 p-1">
        <EmojiPicker.Search
          aria-label="Search emoji"
          placeholder="Search emoji"
          className="emoji-search h-10 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        <EmojiPicker.SkinTone emoji="✋">
          {({ skinTone, setSkinTone, skinToneVariations }) => {
            const index = TONES.indexOf(skinTone);
            const next = TONES[(index + 1) % TONES.length] ?? "none";
            const current = skinToneVariations.find((variation) => variation.skinTone === skinTone);
            return (
              <button
                type="button"
                className="pressable flex size-10 shrink-0 items-center justify-center rounded-md border border-input bg-card text-lg hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`Skin tone: ${skinTone === "none" ? "default" : skinTone.replace("-", " ")}. Change`}
                title="Skin tone"
                onClick={() => {
                  setSkinTone(next);
                  setTone(next);
                  store(TONE_KEY, next);
                }}
              >
                {current?.emoji ?? "✋"}
              </button>
            );
          }}
        </EmojiPicker.SkinTone>
      </div>

      {recent.length > 0 ? (
        <div className="flex flex-col gap-1 px-1 pb-1">
          <p className="px-1 text-xs font-medium text-muted-foreground">Recent</p>
          <div className="flex px-1">
            {recent.slice(0, 8).map((emoji) => (
              <button
                key={emoji}
                type="button"
                className={CELL}
                aria-label={emoji}
                onClick={() => pick(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <EmojiPicker.Viewport className="relative min-h-0 flex-1 outline-none">
        <EmojiPicker.Loading className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          Loading emoji…
        </EmojiPicker.Loading>
        <EmojiPicker.Empty className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-muted-foreground">
          {({ search }) => `No emoji for “${search}”`}
        </EmojiPicker.Empty>
        <EmojiPicker.List
          className="select-none pb-1"
          components={{ CategoryHeader, Row, Emoji }}
        />
      </EmojiPicker.Viewport>
    </EmojiPicker.Root>
  );
}

function CategoryHeader({ category, ...props }: EmojiPickerListCategoryHeaderProps) {
  return (
    <div
      {...props}
      className="bg-(--emoji-bg) px-2 pb-1 pt-2 text-xs font-medium text-muted-foreground"
    >
      {category.label}
    </div>
  );
}

function Row({ children, ...props }: EmojiPickerListRowProps) {
  return (
    <div {...props} className="scroll-my-1 px-1">
      {children}
    </div>
  );
}

function Emoji({ emoji, ...props }: EmojiPickerListEmojiProps) {
  return (
    <button {...props} className={CELL} data-active={emoji.isActive ? "" : undefined}>
      {emoji.emoji}
    </button>
  );
}
