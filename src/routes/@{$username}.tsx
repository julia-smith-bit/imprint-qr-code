import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { HomeMissingPage, LinkHubPage } from "@/components/link-hub-page";
import { getHomeByUsername, type HomeView } from "@/lib/creations.functions";
import { homeHead, homeHref, trackingSearch, type TrackingSearch } from "@/lib/home-head";
import { NOINDEX, NOT_FOUND_TITLE } from "@/lib/page-meta";

/**
 * identicuz.com/@name: the account's Home page (plans/usernames.md). Looked up
 * by key, so another spelling ("/@John_Doe", "/@johndoe") is sent to the stored
 * one ("/@john-doe") with a 301 that keeps only the QR marker and campaign
 * tags. Never cached (src/server.ts), so a name changing hands or an account
 * going offline shows at once.
 */
export const Route = createFileRoute("/@{$username}")({
  validateSearch: (search: Record<string, unknown>): TrackingSearch => trackingSearch(search),
  loaderDeps: ({ search }) => ({ search }),
  loader: async ({ params, deps }) => {
    const view = await getHomeByUsername({ data: { username: params.username } });
    if (view.state === "redirect") {
      // Built here from the stored name and the kept parameters only: the
      // router would otherwise carry every other query parameter along.
      throw redirect({ href: homeHref(view.username, deps.search), statusCode: 301 });
    }
    if (view.state === "missing") throw notFound({ data: view });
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
      profile: true,
    });
  },
  component: HomeByUsername,
  notFoundComponent: ({ data }) => {
    const view = data as Extract<HomeView, { state: "missing" }> | undefined;
    return <HomeMissingPage reason={view?.reason ?? "unknown"} username={view?.username ?? null} />;
  },
});

function HomeByUsername() {
  const view = Route.useLoaderData();
  if (view.state !== "home") return null;
  return (
    <LinkHubPage
      id={view.id}
      page={view.page}
      entry="username"
      newOwner={
        view.newOwnerSince && view.username
          ? { username: view.username, since: view.newOwnerSince }
          : null
      }
    />
  );
}
