import { Briefcase, Globe, Mail } from "lucide-react";
import {
  siBandcamp,
  siBehance,
  siDribbble,
  siFacebook,
  siGithub,
  siInstagram,
  siPinterest,
  siSnapchat,
  siSoundcloud,
  siSpotify,
  siSubstack,
  siTelegram,
  siThreads,
  siTiktok,
  siTwitch,
  siWhatsapp,
  siX,
  siYoutube,
} from "simple-icons";
import type { SocialPlatform } from "@/lib/socials";
import { cn } from "@/lib/utils";

/**
 * Brand marks from Simple Icons (CC0 icon data), drawn in the page's own text
 * color rather than brand colors, so every row matches its theme. LinkedIn
 * asked Simple Icons to drop its mark, so it gets a neutral glyph like
 * Email and Website.
 */
const PATHS: Partial<Record<SocialPlatform, string>> = {
  instagram: siInstagram.path,
  tiktok: siTiktok.path,
  youtube: siYoutube.path,
  x: siX.path,
  threads: siThreads.path,
  facebook: siFacebook.path,
  github: siGithub.path,
  twitch: siTwitch.path,
  pinterest: siPinterest.path,
  behance: siBehance.path,
  dribbble: siDribbble.path,
  snapchat: siSnapchat.path,
  soundcloud: siSoundcloud.path,
  bandcamp: siBandcamp.path,
  substack: siSubstack.path,
  spotify: siSpotify.path,
  telegram: siTelegram.path,
  whatsapp: siWhatsapp.path,
};

export function SocialIcon({
  platform,
  className,
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  const path = PATHS[platform];
  if (path) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className={cn("size-[1.125rem]", className)}
        aria-hidden
      >
        <path d={path} />
      </svg>
    );
  }
  const Icon = platform === "email" ? Mail : platform === "linkedin" ? Briefcase : Globe;
  return <Icon className={cn("size-[1.125rem]", className)} aria-hidden />;
}
