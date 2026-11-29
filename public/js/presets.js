// Curated feature preset bundles and sibling Web Platform Observatory sites.
// Shared between the browser UI, build-time llms.txt generator, and unit tests.

export const PRESETS = [
  {
    id: "css-2026-essentials",
    title: "CSS 2026 Essentials",
    description: "Modern selectors, nesting, container queries, subgrid, light-dark(), and color-mix().",
    features: ["has", "nesting", "container-queries", "subgrid", "light-dark", "color-mix"],
  },
  {
    id: "local-first-storage",
    title: "Local-First & Storage",
    description: "OPFS, IndexedDB, Web Locks, BroadcastChannel, and Storage Manager for offline-first apps.",
    features: ["origin-private-file-system", "indexeddb", "web-locks", "broadcast-channel", "storage-manager"],
  },
  {
    id: "zero-js-baseline",
    title: "Zero-JS Baseline",
    description: "Native HTML Popover, <dialog>, <details>, exclusive accordions, inert, and lazy loading.",
    features: ["popover", "dialog", "details", "details-name", "inert", "loading-lazy"],
  },
  {
    id: "webgpu-media",
    title: "WebGPU & Media",
    description: "WebGPU compute/rendering, WebCodecs, OffscreenCanvas, AudioWorklet, AVIF, and Media Capabilities.",
    features: ["webgpu", "webcodecs", "offscreen-canvas", "audio-worklet", "avif", "media-capabilities"],
  },
];

export const OBSERVATORY_SITES = [
  {
    name: "ChromeStatusLite",
    url: "https://chromestatuslite.com",
    summary: "Fast zero-JS reader over Chrome Platform Status & webstatus.dev.",
  },
  {
    name: "Time to Stable",
    url: "https://timetostable.com",
    summary: "Empirical cross-browser convergence timelines & Kaplan–Meier survival stats.",
  },
  {
    name: "gendn",
    url: "https://gendn.dev",
    summary: "Generated API reference docs for Chrome features not yet on MDN.",
  },
  {
    name: "Chrome Platform Showcase",
    url: "https://chrome-platform-showcase.com",
    summary: "Interactive live demos and conformance suites for Chrome platform features.",
  },
];

/** Returns true when two feature ID lists contain the exact same set of IDs. */
export function sameFeatureSet(a, b) {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== setB.size) return false;
  for (const id of setA) {
    if (!setB.has(id)) return false;
  }
  return true;
}
