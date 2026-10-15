import type { EmailLabel, PageLayout, PhoneLabel, SocialsPosition } from "./creations.ts";
import type { SocialPlatform } from "./socials.ts";
import type { PresetId } from "./theme.ts";

/**
 * Starting points: a theme plus the outline of a page. Section headers are
 * real text (a creator rarely keeps "Section 1"); everything a visitor would
 * act on (links, texts, profiles) starts empty, with the template's
 * suggestion shown only as a placeholder. So nothing goes public until the
 * creator fills it in. Pure: the studio turns these into drafts.
 */

/** A suggestion shown in an empty field. */
export type Hint = { label?: string; url?: string; text?: string };

export type TemplateItem =
  | { type: "link"; hint: Hint; featured?: boolean }
  | { type: "header"; text: string }
  | { type: "text"; hint: Hint };

export type LinkHubTemplate = {
  id: string;
  kind: "links";
  name: string;
  description: string;
  preset: PresetId;
  layout: PageLayout;
  items: TemplateItem[];
  socials: SocialPlatform[];
  socialsAt: SocialsPosition;
};

export type ContactTemplate = {
  id: string;
  kind: "contact";
  name: string;
  description: string;
  preset: PresetId;
  phones: PhoneLabel[];
  emails: EmailLabel[];
  links: Hint[];
  socials: SocialPlatform[];
  /** Placeholders for the job title and address. */
  hints: { jobTitle?: string; address?: string };
};

export type Template = LinkHubTemplate | ContactTemplate;

const link = (label: string, url: string, featured = false): TemplateItem => ({
  type: "link",
  hint: { label, url },
  featured,
});
const header = (text: string): TemplateItem => ({ type: "header", text });
const text = (hint: string): TemplateItem => ({ type: "text", hint: { text: hint } });

export const LINK_HUB_TEMPLATES: readonly LinkHubTemplate[] = [
  {
    id: "creator",
    kind: "links",
    name: "Creator",
    description: "Profiles up top, then your latest work",
    preset: "riso",
    layout: "simple",
    items: [
      header("Latest"),
      link("My newest video", "youtube.com/watch?v=…"),
      header("Shop"),
      link("Merch store", "yourshop.com"),
      header("Work with me"),
      link("Media kit", "yoursite.com/media-kit.pdf"),
    ],
    socials: ["instagram", "tiktok", "youtube"],
    socialsAt: "top",
  },
  {
    id: "cafe",
    kind: "links",
    name: "Café / Restaurant",
    description: "Ordering first, the menu, and where to find you",
    preset: "terracotta",
    layout: "simple",
    items: [
      link("Order online", "yourcafe.com/order", true),
      header("Menu"),
      link("Breakfast menu", "yourcafe.com/breakfast.pdf"),
      link("Lunch menu", "yourcafe.com/lunch.pdf"),
      header("Visit us"),
      text("Open Tuesday to Sunday, 8 am to 4 pm. 12 Queen St W."),
    ],
    socials: ["instagram"],
    socialsAt: "bottom",
  },
  {
    id: "event",
    kind: "links",
    name: "Event",
    description: "Tickets, the schedule, and the venue",
    preset: "ink",
    layout: "simple",
    items: [
      link("Get tickets", "yourevent.com/tickets", true),
      header("Schedule"),
      link("Full program", "yourevent.com/program"),
      header("Venue"),
      text("Doors at 7 pm. Step-free access from the side entrance."),
      link("Directions", "maps.google.com/…"),
    ],
    socials: ["instagram"],
    socialsAt: "bottom",
  },
  {
    id: "portfolio",
    kind: "links",
    name: "Portfolio",
    description: "Projects as covers, and a short about",
    preset: "gallery",
    layout: "visual",
    items: [
      header("Work"),
      link("Project one", "yoursite.com/project-one"),
      link("Project two", "yoursite.com/project-two"),
      link("Project three", "yoursite.com/project-three"),
      header("About"),
      text("Designer in Toronto. Available for new projects from June."),
    ],
    socials: ["behance", "dribbble", "linkedin"],
    socialsAt: "bottom",
  },
  {
    id: "musician",
    kind: "links",
    name: "Musician",
    description: "The new release, shows, and where to listen",
    preset: "blueprint",
    layout: "simple",
    items: [
      link("New release", "open.spotify.com/album/…", true),
      header("Shows"),
      link("Tour dates", "yourband.com/tour"),
      link("Merch", "yourband.com/merch"),
    ],
    socials: ["spotify", "youtube", "instagram"],
    socialsAt: "top",
  },
  {
    id: "shop",
    kind: "links",
    name: "Small shop",
    description: "Shop now, collections, and help",
    preset: "forest",
    layout: "simple",
    items: [
      link("Shop now", "yourshop.com", true),
      header("Collections"),
      link("New arrivals", "yourshop.com/new"),
      link("Best sellers", "yourshop.com/best"),
      header("Help"),
      link("Shipping & returns", "yourshop.com/shipping"),
      link("Contact us", "yourshop.com/contact"),
    ],
    socials: ["instagram", "pinterest"],
    socialsAt: "bottom",
  },
];

export const CONTACT_TEMPLATES: readonly ContactTemplate[] = [
  {
    id: "business-card",
    kind: "contact",
    name: "Business card",
    description: "Title, work phone and email, website",
    preset: "paper",
    phones: ["work"],
    emails: ["work"],
    links: [],
    socials: [],
    hints: { jobTitle: "Head of design" },
  },
  {
    id: "freelancer",
    kind: "contact",
    name: "Freelancer",
    description: "Portfolio and booking links, profiles",
    preset: "navy",
    phones: ["mobile"],
    emails: ["work"],
    links: [
      { label: "Portfolio", url: "yoursite.com" },
      { label: "Book a call", url: "cal.com/yourname" },
    ],
    socials: ["linkedin", "instagram"],
    hints: { jobTitle: "Illustrator" },
  },
  {
    id: "real-estate",
    kind: "contact",
    name: "Real estate",
    description: "Mobile, office address, listings",
    preset: "newsprint",
    phones: ["mobile", "work"],
    emails: ["work"],
    links: [{ label: "Listings", url: "youragency.com/listings" }],
    socials: [],
    hints: { jobTitle: "Sales representative", address: "Office address" },
  },
];

export function templatesFor(kind: "links" | "contact"): readonly Template[] {
  return kind === "links" ? LINK_HUB_TEMPLATES : CONTACT_TEMPLATES;
}
