import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeContact, sanitizeLinksPage, type ItemDraft } from "./creations.ts";
import { FREE_ENTITLEMENTS } from "./entitlements.ts";
import { isSocialPlatform } from "./socials.ts";
import { CONTACT_TEMPLATES, LINK_HUB_TEMPLATES } from "./templates.ts";
import { PRESETS } from "./theme.ts";

describe("Link Hub templates", () => {
  it("use real presets, real platforms, and fit the free plan", () => {
    const ids = new Set<string>();
    for (const template of LINK_HUB_TEMPLATES) {
      assert.ok(!ids.has(template.id), template.id);
      ids.add(template.id);
      assert.ok(PRESETS[template.preset], template.id);
      assert.ok(template.socials.every(isSocialPlatform), template.id);
      const count = (type: string) => template.items.filter((item) => item.type === type).length;
      assert.ok(count("link") <= FREE_ENTITLEMENTS.maxLinks, template.id);
      assert.ok(count("header") <= FREE_ENTITLEMENTS.maxHeaders, template.id);
      assert.ok(count("text") <= FREE_ENTITLEMENTS.maxTextBlocks, template.id);
      assert.ok(template.socials.length <= FREE_ENTITLEMENTS.maxSocials, template.id);
      const featured = template.items.filter((item) => item.type === "link" && item.featured);
      assert.ok(featured.length <= FREE_ENTITLEMENTS.maxFeatured, template.id);
    }
  });

  it("publish nothing until the creator fills them in", () => {
    for (const template of LINK_HUB_TEMPLATES) {
      // As the studio builds the draft: headers are text, the rest starts empty.
      const items: ItemDraft[] = template.items.map((item) =>
        item.type === "header"
          ? { type: "header", text: item.text }
          : item.type === "text"
            ? { type: "text", text: "" }
            : { type: "link", label: "", url: "", featured: item.featured },
      );
      const socials = template.socials.map((platform) => ({ platform, value: "" }));
      assert.deepEqual(
        sanitizeLinksPage({ title: "", items, socials }),
        { state: "empty" },
        template.id,
      );
    }
  });
});

describe("contact templates", () => {
  it("use real presets and platforms, and fit the free plan", () => {
    for (const template of CONTACT_TEMPLATES) {
      assert.ok(PRESETS[template.preset], template.id);
      assert.ok(template.socials.every(isSocialPlatform), template.id);
      assert.ok(
        template.phones.length >= 1 && template.phones.length <= FREE_ENTITLEMENTS.maxPhones,
      );
      assert.ok(
        template.emails.length >= 1 && template.emails.length <= FREE_ENTITLEMENTS.maxEmails,
      );
      assert.ok(template.links.length <= FREE_ENTITLEMENTS.maxContactLinks);
    }
  });

  it("publish nothing until a name is added", () => {
    for (const template of CONTACT_TEMPLATES) {
      const result = sanitizeContact({
        name: "",
        phones: template.phones.map((label) => ({ label, value: "" })),
        emails: template.emails.map((label) => ({ label, value: "" })),
        links: template.links.map(() => ({ label: "", url: "" })),
        socials: template.socials.map((platform) => ({ platform, value: "" })),
      });
      assert.deepEqual(result, { state: "empty" }, template.id);
    }
  });
});
