import { formatCount } from "@/lib/analytics";
import type { LibraryStats } from "@/lib/analytics.functions";

/** This week across every page, above the list in My creations. */
export function LibrarySummary({
  totals,
  pageCount,
}: {
  totals: LibraryStats["totals"] | null;
  pageCount: number;
}) {
  const items = [
    { label: "Views", value: totals?.views },
    { label: "QR scans", value: totals?.qr },
    { label: "Clicks", value: totals?.clicks },
  ];
  return (
    <section
      className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:p-5"
      aria-label="This week across your pages"
    >
      <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">
        This week · {pageCount} {pageCount === 1 ? "page" : "pages"}
      </p>
      <dl className="grid grid-cols-3 gap-3">
        {items.map((item) => (
          <div key={item.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="truncate text-sm text-muted-foreground">{item.label}</dt>
            <dd className="text-2xl font-medium text-foreground">
              {item.value === undefined ? (
                <span className="inline-block h-7 w-12 animate-pulse rounded-md bg-well align-middle" />
              ) : (
                formatCount(item.value)
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
