// deno test: DRAFT_READER_TEST=1 deno test --no-check --allow-env tests/agent-photo-server.test.ts
import { assertEquals } from "jsr:@std/assert@1";
import { findPhotos, photoUrlCheck } from "../supabase/functions/draft-reader/index.ts";

Deno.test("links: own sites ok, portals and private addresses refused", () => {
  assertEquals(!!photoUrlCheck("jennarosshomes.com/about").url, true);
  assertEquals(photoUrlCheck("https://www.zillow.com/profile/jenna").error, "blocked_site");
  assertEquals(photoUrlCheck("https://www.realtor.com/realestateagents/x").error, "blocked_site");
  assertEquals(photoUrlCheck("https://m.facebook.com/x").error, "blocked_site");
  assertEquals(photoUrlCheck("http://localhost/x").error, "bad_link");
  assertEquals(photoUrlCheck("http://169.254.169.254/latest").error, "bad_link");
  assertEquals(photoUrlCheck("https://example.com:8443/x").error, "bad_link");
  assertEquals(photoUrlCheck("ftp://example.com/x").error, "bad_link");
});

Deno.test("photos: headshot first, logos last, svg and portals dropped", () => {
  const html = `<html><head><meta property="og:image" content="/img/share.jpg"></head><body>
    <img src="/img/logo.png" alt="Peak Realty logo">
    <img src="data:image/gif;base64,AAA">
    <img src="/img/icon.svg">
    <img class="lazy" data-src="https://cdn.peak.com/team/jenna-ross.jpg" alt="Jenna Ross headshot">
    <img src="https://photos.zillowstatic.com/x.jpg" alt="x">
    <img src="/img/house-1.jpg" alt="Listing at 12 Main St" width="400">
  </body></html>`;
  const p = findPhotos(html, "https://peak.com/agents/jenna", "Jenna Ross");
  assertEquals(p[0], "https://cdn.peak.com/team/jenna-ross.jpg");
  assertEquals(p[1], "https://peak.com/img/share.jpg");
  assertEquals(p.includes("https://peak.com/img/icon.svg"), false);
  assertEquals(p.some((u) => u.startsWith("data:")), false);
  assertEquals(p.indexOf("https://peak.com/img/logo.png") > p.indexOf("https://peak.com/img/share.jpg") || !p.includes("https://peak.com/img/logo.png"), true);
});
