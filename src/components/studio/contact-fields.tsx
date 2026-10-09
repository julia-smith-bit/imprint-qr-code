import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EMAIL_MAX, LOGO_UPLOAD, NAME_MAX, ORG_MAX, PHONE_MAX, URL_MAX } from "@/lib/creations";
import { NO_IMAGE, imagePreview, type ContactDraft } from "@/components/studio/drafts";
import { LogoDrop } from "@/components/studio/image-drop";

export function ContactFields({
  draft,
  onChange,
}: {
  draft: ContactDraft;
  onChange: (update: (draft: ContactDraft) => ContactDraft) => void;
}) {
  const nameId = useId();
  const orgId = useId();
  const phoneId = useId();
  const emailId = useId();
  const urlId = useId();

  function set<K extends keyof ContactDraft>(key: K, value: ContactDraft[K]) {
    onChange((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <LogoDrop
          label="Logo"
          hint="Shown above the name on the contact page"
          preview={imagePreview(draft.logo)}
          limits={LOGO_UPLOAD}
          onChange={(upload) => set("logo", upload ? { id: null, upload } : NO_IMAGE)}
        />
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          value={draft.name}
          maxLength={NAME_MAX}
          onChange={(event) => set("name", event.target.value)}
          placeholder="Ada Lovelace"
          autoComplete="name"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={orgId}>Organization</Label>
        <Input
          id={orgId}
          value={draft.org}
          maxLength={ORG_MAX}
          onChange={(event) => set("org", event.target.value)}
          autoComplete="organization"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={phoneId}>Phone</Label>
        <Input
          id={phoneId}
          type="tel"
          value={draft.phone}
          maxLength={PHONE_MAX}
          onChange={(event) => set("phone", event.target.value)}
          autoComplete="tel"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={emailId}>Email</Label>
        <Input
          id={emailId}
          type="email"
          value={draft.email}
          maxLength={EMAIL_MAX}
          onChange={(event) => set("email", event.target.value)}
          autoComplete="email"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={urlId}>Website</Label>
        <Input
          id={urlId}
          value={draft.website}
          maxLength={URL_MAX}
          onChange={(event) => set("website", event.target.value)}
          placeholder="example.com"
          autoComplete="url"
          spellCheck={false}
          autoCapitalize="off"
        />
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        The code opens a contact page with a Save contact button. Anyone who
        scans it can see these details.
      </p>
    </div>
  );
}
