/**
 * Search engines skip a page with this. Contact pages always carry it (they
 * hold phone numbers and emails), and so does every missing page.
 */
export const NOINDEX = { name: "robots", content: "noindex, nofollow" };

/** The title of a page that isn't there (a removed page or a wrong address). */
export const NOT_FOUND_TITLE = { title: "Page not found · Identicuz" };
