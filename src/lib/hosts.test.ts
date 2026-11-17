import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hostConfig, neverCached, neverIndexed, publicOriginFrom, routeHost } from "./hosts.ts";

const config = hostConfig("https://identicuz.com", "https://studio.identicuz.com");
const route = (host: string, path: string, method = "GET", search = "") =>
  routeHost({ host, path, search, method, config });

describe("routeHost", () => {
  it("keeps public pages on the main domain and indexable", () => {
    for (const path of ["/l/abc", "/c/abc", "/h/abc", "/@cozimo", "/api/vcard/abc", "/api/e"]) {
      assert.deepEqual(route("identicuz.com", path), { kind: "pass", noindex: false });
    }
  });

  it("moves public pages off the studio host, keeping the query", () => {
    assert.deepEqual(route("studio.identicuz.com", "/l/abc", "GET", "?s=q"), {
      kind: "redirect",
      status: 301,
      location: "https://identicuz.com/l/abc?s=q",
    });
    assert.deepEqual(route("studio.identicuz.com", "/@cozimo"), {
      kind: "redirect",
      status: 301,
      location: "https://identicuz.com/@cozimo",
    });
  });

  it("never redirects what both hosts serve", () => {
    for (const host of ["identicuz.com", "studio.identicuz.com"]) {
      for (const path of ["/i/abc", "/api/qr", "/_serverFn/x", "/_app/a.js", "/flags/US.svg", "/favicon.svg"]) {
        assert.equal(route(host, path).kind, "pass", `${host}${path}`);
      }
    }
  });

  it("moves studio pages to the studio host for good", () => {
    assert.deepEqual(route("identicuz.com", "/library"), {
      kind: "redirect",
      status: 301,
      location: "https://studio.identicuz.com/library",
    });
  });

  it("sends the rest of the main domain to the studio only temporarily", () => {
    assert.deepEqual(route("identicuz.com", "/", "GET", "?template=a"), {
      kind: "redirect",
      status: 302,
      location: "https://studio.identicuz.com/?template=a",
    });
    assert.deepEqual(route("identicuz.com", "/pricing"), {
      kind: "redirect",
      status: 302,
      location: "https://studio.identicuz.com/",
    });
  });

  it("keeps the studio out of search engines", () => {
    assert.deepEqual(route("studio.identicuz.com", "/"), { kind: "pass", noindex: true });
  });

  it("sends www to the main domain", () => {
    assert.deepEqual(route("www.identicuz.com", "/l/abc", "GET", "?s=q"), {
      kind: "redirect",
      status: 301,
      location: "https://identicuz.com/l/abc?s=q",
    });
  });

  it("doesn't redirect a POST on the wrong host", () => {
    assert.equal(route("identicuz.com", "/library", "POST").kind, "pass");
    assert.equal(route("studio.identicuz.com", "/api/e", "POST").kind, "pass");
  });

  it("serves everything on any other host", () => {
    for (const host of ["localhost:8080", "identicuz-staging.example.workers.dev"]) {
      assert.equal(route(host, "/").kind, "pass");
      assert.equal(route(host, "/l/abc").kind, "pass");
      assert.equal(route(host, "/library").kind, "pass");
    }
  });

  it("serves everything when the hosts aren't configured", () => {
    const decision = routeHost({
      host: "identicuz.com",
      path: "/library",
      search: "",
      method: "GET",
      config: hostConfig(undefined, undefined),
    });
    assert.equal(decision.kind, "pass");
  });

  it("doesn't mistake a look-alike path for a public one", () => {
    assert.equal(route("identicuz.com", "/api/events").kind, "redirect");
    assert.equal(route("studio.identicuz.com", "/api/events").kind, "pass");
    assert.equal(route("identicuz.com", "/libraryish").kind, "redirect");
  });
});

describe("publicOriginFrom", () => {
  it("shares the main domain from the studio", () => {
    assert.equal(publicOriginFrom("https://studio.identicuz.com"), "https://identicuz.com");
    assert.equal(publicOriginFrom("https://studio.staging.identicuz.com"), "https://staging.identicuz.com");
  });
  it("leaves any other host alone", () => {
    assert.equal(publicOriginFrom("http://localhost:8080"), "http://localhost:8080");
    assert.equal(publicOriginFrom("https://identicuz.com"), "https://identicuz.com");
  });
});

describe("neverIndexed", () => {
  it("hides contact pages and vCards, which hold phone numbers and emails", () => {
    assert.equal(neverIndexed("/c/abcdefghijklmnop"), true);
    assert.equal(neverIndexed("/api/vcard/abcdefghijklmnop"), true);
  });
  it("leaves Link Hubs and other pages to the usual rules", () => {
    for (const path of ["/l/abc", "/h/abc", "/@cozimo", "/", "/contact", "/i/abc"]) {
      assert.equal(neverIndexed(path), false, path);
    }
  });
});

describe("neverCached", () => {
  it("keeps username and code pages out of every cache", () => {
    assert.equal(neverCached("/@cozimo"), true);
    assert.equal(neverCached("/h/k7m2x9pd"), true);
  });
  it("leaves pages with their own address alone", () => {
    for (const path of ["/l/abc", "/c/abc", "/i/abc", "/", "/library", "/home"]) {
      assert.equal(neverCached(path), false, path);
    }
  });
});
