/** A page's editor: what it says, how it looks, and its QR code. */
export type FormTab = "content" | "style" | "qr";

/** The dock's tab for each part of the editor (StudioDock). */
export function tabId(baseId: string, tab: FormTab): string {
  return `${baseId}-tab-${tab}`;
}

/** The editor panel the dock's tabs control. */
export function panelId(baseId: string): string {
  return `${baseId}-panel`;
}
