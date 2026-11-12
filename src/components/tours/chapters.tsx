import type { TourStep } from "@/components/ui/product-tour";
import { SESSION_DAYS } from "@/lib/library";

/**
 * The walkthrough, in chapters. Each one runs once, the first time its screen
 * appears (see useTourChapter), and "How it works" on that screen replays it.
 * Targets carry a matching data-tour attribute; a step whose target isn't on
 * screen is left out.
 */
export type TourChapter = {
  /** localStorage flag, set once the chapter is finished or skipped. */
  storageKey: string;
  steps: readonly TourStep[];
  finishLabel: string;
  /** Wait for the screen's entry animation before the spotlight moves in. */
  delay: number;
};

const Term = ({ children }: { children: string }) => (
  <strong className="font-medium text-foreground">{children}</strong>
);

/** 1 · First visit to the studio. */
export const STUDIO_CHAPTER: TourChapter = {
  storageKey: "imprint-tour-done",
  finishLabel: "Start building",
  delay: 600,
  steps: [
    {
      target: '[data-tour="kind"]',
      title: "Pick what to build",
      content: (
        <>
          A <Term>Link Hub</Term> puts all your links on one page. A <Term>Contact</Term> page lets
          people save your details in one tap. <Term>Text</Term> turns anything into a QR code.
        </>
      ),
    },
    {
      target: '[data-tour="dock-tabs"]',
      title: "Fill it in, make it yours",
      placement: "top",
      content: (
        <>
          <Term>Content</Term> is what's on the page, <Term>Style</Term> sets colours and fonts,{" "}
          <Term>QR code</Term> changes how the code looks. Not sure where to start? Try a template.
        </>
      ),
    },
    {
      target: '[data-tour="preview"]',
      title: "Watch it come together",
      placement: "left",
      content:
        "Switch between your QR code and the page your visitors will see. The page updates as you type, and the QR code appears once you save.",
    },
    {
      target: '[data-tour="dock-save"]',
      title: "Save to go live",
      placement: "top",
      content:
        "Choose a username and you'll get a passcode. No email needed. Your page gets its own link and QR code. Edit it any time, and printed codes keep working.",
    },
    {
      target: '[data-tour="dock-actions"]',
      title: "Everything else",
      placement: "top",
      content: (
        <>
          Once your page is saved, <Term>Actions</Term> opens it live, shows its analytics, starts a
          new page and takes you to <Term>My creations</Term>.
        </>
      ),
    },
  ],
};

/** 2 · Right after the first save: the account and the page now exist. */
export const LIVE_CHAPTER: TourChapter = {
  storageKey: "imprint-tour-live",
  finishLabel: "Got it",
  delay: 900,
  steps: [
    {
      target: '[data-tour="passcode"]',
      title: "Save your passcode and recovery key",
      content:
        "The passcode unlocks your pages. The recovery key sets a new passcode if you lose it. Save each one somewhere different, then tick the box. Identicuz can't show them again.",
    },
    {
      target: '[data-tour="preview"]',
      title: "Your page is live",
      placement: "left",
      content:
        "This QR code opens it anywhere. Download a PNG for screens, or an SVG for print at any size. Edit the page any time and the code stays the same.",
    },
    {
      target: '[data-tour="library"]',
      title: "Your pages and your account",
      content: (
        <>
          <Term>My creations</Term> lists every page you save, with its analytics. Under Security
          you can replace your passcode or recovery key.
        </>
      ),
    },
  ],
};

/** 3 · My creations, unlocked, with at least one page. */
export const LIBRARY_CHAPTER: TourChapter = {
  storageKey: "imprint-tour-library",
  finishLabel: "Got it",
  delay: 600,
  steps: [
    {
      target: '[data-tour="creation"]',
      title: "Your pages",
      content: (
        <>
          Every Link Hub and contact page you've saved. <Term>Edit</Term> opens it in the studio,{" "}
          <Term>Open</Term> shows it live. Its QR code never changes, so edit freely.
        </>
      ),
    },
    {
      target: '[data-tour="analytics"]',
      title: "See who's visiting",
      content:
        "Views, visitors and clicks for each page, with QR scans told apart from shared links. The week's views show on every card.",
    },
    {
      target: '[data-tour="recovery"]',
      title: "Don't get locked out",
      content:
        "If you lose your passcode, your recovery key and username set a new one. Lost the key? Make a new one here, and keep it apart from your passcode.",
    },
    {
      target: '[data-tour="lock"]',
      title: "Lock shared devices",
      content: `You stay unlocked on this device for ${SESSION_DAYS} days. On a computer that isn't yours, Lock signs it out.`,
    },
  ],
};

/** 4 · The first time a page's analytics open. */
export const ANALYTICS_CHAPTER: TourChapter = {
  storageKey: "imprint-tour-analytics",
  finishLabel: "Got it",
  delay: 700,
  steps: [
    {
      target: '[data-tour="stats-kpis"]',
      title: "Your numbers",
      content:
        "Views, visitors, clicks (taps, on a contact page), and the share of visitors who clicked. Each compares with the period before.",
    },
    {
      target: '[data-tour="stats-range"]',
      title: "Change the view",
      content: (
        <>
          Look back 7, 30 or 90 days. <Term>Insights</Term> shows where visits come from, which
          devices they use and the busiest hours, and exports every visit as a CSV.
        </>
      ),
    },
  ],
};
