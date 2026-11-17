import { createFileRoute, notFound } from "@tanstack/react-router";
import { HomeMissingPage, LinkHubPage } from "@/components/link-hub-page";
import { getHomeByCode, type HomeView } from "@/lib/creations.functions";
import { homeHead } from "@/lib/home-head";
import { NOINDEX, NOT_FOUND_TITLE } from "@/lib/page-meta";

/**
 * identicuz.com/h/<code>: what a Home page's QR code opens. The code belongs to
 * the account, never to the username, so it always opens the account's current
 * Home page, and an erased account's code says "This page no longer exists"
 * forever. Its canonical is /@name when that's indexable; otherwise noindex.
 */
export const Route = createFileRoute("/h/$code")({
  loader: async ({ params }) => {
    const view = await getHomeByCode({ data: { code: params.code } });
    if (view.state === "missing") throw notFound({ data: view });
    if (view.state !== "home") throw notFound();
    return view;
  },
  head: ({ loaderData }) => {
    if (!loaderData || loaderData.state !== "home") return { meta: [NOT_FOUND_TITLE, NOINDEX] };
    return homeHead({
      title: loaderData.page.title,
      bio: loaderData.page.data.bio,
      username: loaderData.username,
      canonical: loaderData.canonical,
      indexable: loaderData.indexable,
      verifiedOrg: loaderData.page.verifiedOrg ?? null,
      profile: false,
    });
  },
  component: HomeByCode,
  notFoundComponent: ({ data }) => {
    const view = data as Extract<HomeView, { state: "missing" }> | undefined;
    return <HomeMissingPage reason={view?.reason ?? "unknown"} username={view?.username ?? null} />;
  },
});

function HomeByCode() {
  const view = Route.useLoaderData();
  if (view.state !== "home") return null;
  return (
    <LinkHubPage
      id={view.id}
      page={view.page}
      entry="code"
      newOwner={
        view.newOwnerSince && view.username
          ? { username: view.username, since: view.newOwnerSince }
          : null
      }
    />
  );
}
