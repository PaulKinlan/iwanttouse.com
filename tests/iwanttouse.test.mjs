import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Engine } from "../public/js/audience.js";
import { OBSERVATORY_SITES, PRESETS, sameFeatureSet } from "../public/js/presets.js";
import { escapeXml, generateSupportCardSvg } from "../public/js/svg-card.js";
import { buildLlmsTxt } from "../public/js/llms.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const features = JSON.parse(readFileSync(join(root, "public", "data", "features.json"), "utf8"));
const usage = JSON.parse(readFileSync(join(root, "public", "data", "usage.json"), "utf8"));
const engine = new Engine(features, usage);

test("curated presets match required bundles and map to real web-features IDs", () => {
  const titles = PRESETS.map((p) => p.title);
  assert.deepEqual(titles, [
    "CSS 2026 Essentials",
    "Local-First & Storage",
    "Zero-JS Baseline",
    "WebGPU & Media",
  ]);

  for (const preset of PRESETS) {
    assert.ok(preset.features.length >= 4, `${preset.id} has at least 4 features`);
    for (const id of preset.features) {
      assert.ok(features[id], `preset "${preset.id}" feature "${id}" exists in public/data/features.json`);
    }
  }

  assert.equal(sameFeatureSet(["grid", "has"], ["has", "grid", "has"]), true);
  assert.equal(sameFeatureSet(["grid"], ["grid", "has"]), false);
});

test("Engine audience math handles empty, single, combined, and unsupported selections", () => {
  assert.equal(engine.audienceShare([], "all").toFixed(2), "100.00");
  assert.equal(engine.audienceShare([], "desktop").toFixed(2), "100.00");
  assert.equal(engine.audienceShare([], "mobile").toFixed(2), "100.00");
  assert.deepEqual(engine.combinedBaseline([]), { status: "none", date: null, gatingId: null });

  const split = engine.deviceSplit(["grid", "has"]);
  const splitSum = split.reduce((sum, row) => sum + row.share, 0);
  const total = engine.audienceShare(["grid", "has"], "all");
  assert.ok(Math.abs(splitSum - total) < 1e-6, `deviceSplit (${splitSum}) sums to total (${total})`);

  const baseline = engine.combinedBaseline(["grid", "webgpu"]);
  assert.equal(baseline.status, "limited");
  assert.equal(baseline.gatingId, "webgpu");

  const miniFeatures = {
    a: {
      name: "Feature A",
      baseline: "high",
      baselineHighDate: "2022-01-01",
      support: { chrome: "100", chrome_android: "100", edge: "100", firefox: "100", firefox_android: "100", safari: "15", safari_ios: "15" },
    },
    b: {
      name: "Feature B",
      baseline: "low",
      baselineLowDate: "2024-06-01",
      support: { chrome: "110", chrome_android: "110", edge: "110", firefox: "110", firefox_android: "110", safari: "16", safari_ios: "16" },
    },
    c: {
      name: "Feature C (Free with B)",
      baseline: "high",
      baselineHighDate: "2021-01-01",
      support: { chrome: "90", chrome_android: "90", edge: "90", firefox: "90", firefox_android: "90", safari: "14", safari_ios: "14" },
    },
    d: {
      name: "Feature D (Missing Safari)",
      baseline: false,
      support: { chrome: "120", chrome_android: "120", edge: "120", firefox: "120", firefox_android: "120" },
    },
  };
  const miniUsage = {
    chrome: { name: "Chrome", type: "desktop", usage: { "90": 10, "100": 10, "110": 10, "120": 20 } },
    and_chr: { name: "Chrome Android", type: "mobile", usage: { "100": 25, "120": 25 } },
    edge: { name: "Edge", type: "desktop", usage: {} },
    firefox: { name: "Firefox", type: "desktop", usage: {} },
    and_ff: { name: "Firefox Android", type: "mobile", usage: {} },
    safari: { name: "Safari", type: "desktop", usage: {} },
    ios_saf: { name: "Safari on iOS", type: "mobile", usage: {} },
  };
  const mini = new Engine(miniFeatures, miniUsage);
  // Desktop denom = 50, mobile denom = 50 -> total 100.
  // Feature B requires chrome>=110 (30) and and_chr>=110 (25) => 55%.
  assert.equal(mini.audienceShare(["b"], "all").toFixed(2), "55.00");
  assert.equal(mini.audienceShare(["b"], "desktop").toFixed(2), "60.00");
  assert.equal(mini.audienceShare(["b"], "mobile").toFixed(2), "50.00");
  // Feature D has no Safari support; Chrome & Android still count, Safari=0.
  assert.equal(mini.requiredVersions(["d"]).safari, Infinity);
  // Free features with B includes A and C, excludes B and D.
  assert.deepEqual(
    mini.freeFeatures(["b"]).map(([id]) => id),
    ["a", "c"],
  );
});

test("SVG support card escapes untrusted text, avoids external assets, and renders valid SVG", () => {
  assert.equal(escapeXml(`<a & "b" 'c'>`), "&lt;a &amp; &quot;b&quot; &#39;c&#39;&gt;");

  const emptySvg = generateSupportCardSvg({ ids: [], engine });
  assert.ok(emptySvg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(emptySvg.trimEnd().endsWith("</svg>"));
  assert.match(emptySvg, /100\.00%/);
  assert.ok(emptySvg.includes("Any version"), "empty selection renders 'Any version' instead of '>= 0'");
  assert.equal(emptySvg.includes(">= 0"), false, "empty selection must not show '>= 0'");
  assert.match(emptySvg, /<style>[\s\S]*font-family:\s*system-ui[\s\S]*\.mono[\s\S]*\.num[\s\S]*<\/style>/);
  assert.equal(emptySvg.includes('<rect x="1" y="1" width="758" height="54" rx="13"'), false, "header strip uses top-only rounded path");
  assert.ok(emptySvg.includes('<path d="M 1 14 A 13 13 0 0 1 14 1 H 746 A 13 13 0 0 1 759 14 V 55 H 1 Z"'));

  const descMatch = emptySvg.match(/<text x="(\d+)"[^>]*>of all users can use your site<\/text>/);
  assert.ok(descMatch && Number(descMatch[1]) >= 240, "hero description sits >= 240px to avoid colliding with 100.00%");

  for (const [label, ids, expectedText] of [
    ["none", [], "Baseline: Universal (no extras)"],
    ["widely", ["grid"], "Baseline: Widely available"],
    ["newly", ["has"], "Baseline: Newly available"],
    ["limited", ["webgpu"], "Baseline: Limited availability"],
  ]) {
    const stateSvg = generateSupportCardSvg({ ids, engine });
    assert.ok(stateSvg.includes(expectedText), `baseline state "${label}" renders expected badge`);
    assert.equal(/<image\b|@import|url\(/i.test(stateSvg), false, `baseline state "${label}" has no external assets`);
  }

  const syntheticEngine = new Engine(
    {
      xss: {
        name: `<script>alert("x")</script> & 'test'`,
        baseline: "low",
        baselineLowDate: "2025-02-01",
        support: { chrome: "120", chrome_android: "120", edge: "120", firefox: "120", firefox_android: "120", safari: "17", safari_ios: "17" },
      },
      ...Object.fromEntries(
        Array.from({ length: 8 }, (_, i) => [
          `f${i}`,
          {
            name: `Extra Feature Number ${i}`,
            baseline: "high",
            baselineHighDate: "2022-01-01",
            support: { chrome: "100", chrome_android: "100", edge: "100", firefox: "100", firefox_android: "100", safari: "15", safari_ios: "15" },
          },
        ]),
      ),
    },
    usage,
  );
  const svg = generateSupportCardSvg({
    ids: ["xss", "f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7"],
    engine: syntheticEngine,
    deviceType: "desktop",
  });
  assert.equal(svg.includes("<script>"), false, "no raw <script> tag allowed");
  assert.ok(svg.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;test&#39;"));
  assert.ok(svg.includes("more)"), "long feature lists summarize remaining count");
  assert.equal(/<image\b|@import|url\(/i.test(svg), false, "no external image or CSS url()");
});

test("buildLlmsTxt and generated public/llms.txt document hash format, presets, data endpoints, and Observatory siblings", () => {
  const generated = readFileSync(join(root, "public", "llms.txt"), "utf8");
  const expected = buildLlmsTxt({ features, usage });
  assert.equal(generated, expected);

  assert.match(generated, /\/#grid,has/);
  assert.match(generated, /\/data\/features\.json/);
  assert.match(generated, /\/data\/usage\.json/);

  for (const preset of PRESETS) {
    assert.ok(generated.includes(preset.title), `llms.txt includes preset "${preset.title}"`);
    assert.ok(
      generated.includes(`https://iwanttouse.com/#${preset.features.join(",")}`),
      `llms.txt includes preset URL for ${preset.id}`,
    );
  }

  for (const site of OBSERVATORY_SITES) {
    assert.ok(generated.includes(site.url), `llms.txt includes sibling ${site.url}`);
  }
});

test("generated public/index.html and wrangler.jsonc satisfy Observatory and CF Static Assets config", () => {
  const html = readFileSync(join(root, "public", "index.html"), "utf8");
  for (const preset of PRESETS) {
    assert.ok(html.includes(`data-preset="${preset.id}"`), `index.html prerenders preset ${preset.id}`);
  }
  for (const site of OBSERVATORY_SITES) {
    assert.ok(html.includes(site.url), `index.html links sibling ${site.url}`);
  }
  assert.ok(html.includes('href="/llms.txt"'), "index.html links /llms.txt");
  assert.match(html, /<span class="pct" id="share">[^<]*%<\/span>/, "index.html #share includes % sign");
  assert.match(html, /<span class="dot widely" aria-hidden="true"><\/span>Widely available/, "index.html filters use semantic .dot spans");
  assert.match(html, /<span class="dot newly" aria-hidden="true"><\/span>Newly available/);
  assert.match(html, /<span class="dot limited" aria-hidden="true"><\/span>Limited/);

  const wranglerRaw = readFileSync(join(root, "wrangler.jsonc"), "utf8");
  const wrangler = JSON.parse(wranglerRaw);
  assert.equal(wrangler.compatibility_date, "2026-11-29");
  assert.equal(wrangler.workers_dev, true);
  assert.equal(wrangler.assets?.directory, "./public");
  assert.equal(wrangler.observability?.enabled, true);
});
