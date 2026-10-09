import { createFileRoute } from "@tanstack/react-router";
import { QrGenerator } from "@/components/qr-generator";

type StudioSearch = { edit?: string };

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): StudioSearch =>
    typeof search.edit === "string" && /^[a-z0-9]{16}$/.test(search.edit)
      ? { edit: search.edit }
      : {},
  component: Home,
});

function Home() {
  const { edit } = Route.useSearch();
  return (
    <main>
      <QrGenerator editId={edit ?? null} />
    </main>
  );
}
