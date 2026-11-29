// Build-time generator for public/llms.txt.
// Documents the site, URL hash format, curated presets, JSON data endpoints,
// and sibling Web Platform Observatory sites.

import { Engine } from "./audience.js";
import { OBSERVATORY_SITES, PRESETS } from "./presets.js";

const BASELINE_LABELS = {
  widely: "Widely available",
  newly: "Newly available",
  limited: "Limited availability",
  none: "Universal",
};

/**
 * Generates the Markdown/plain-text contents for public/llms.txt.
 * @param {object} opts
 * @param {Record<string, object>} opts.features
 * @param {Record<string, object>} opts.usage
 * @param {string} [opts.origin]
 * @returns {string}
 */
export function buildLlmsTxt({
  features,
  usage,
  origin = "https://iwanttouse.com",
}) {
  const engine = new Engine(features, usage);
  const featureCount = Object.keys(features).length;
  const agentCount = Object.keys(usage).length;

  const presetLines = PRESETS.map((preset) => {
    const share = engine.audienceShare(preset.features, "all").toFixed(2);
    const baseline = engine.combinedBaseline(preset.features);
    const statusLabel = BASELINE_LABELS[baseline.status] ?? baseline.status;
    const hashUrl = `${origin}/#${preset.features.join(",")}`;
    return [
      `- **${preset.title}** ([${hashUrl}](${hashUrl})) — ${preset.description}`,
      `  - Features (${preset.features.length}): \`${preset.features.join("`, `")}\``,
      `  - Combined Baseline: ${statusLabel}${baseline.date ? ` (${baseline.date})` : ""} · Global audience share: ${share}%`,
    ].join("\n");
  });

  const observatoryLines = OBSERVATORY_SITES.map(
    (site) => `- [${site.name}](${site.url}): ${site.summary}`,
  );

  return `# iwanttouse.com

> Pick web platform features from W3C WebDX \`web-features\` and see their combined Baseline status, minimum required browser versions, and global/device audience share from \`caniuse-db\`.

## URL Hash Format

- Selections are encoded in the URL hash as comma-separated \`web-features\` IDs:
  - Example: \`${origin}/#grid,has\`
  - Single feature deep link: \`${origin}/#<web-feature-id>\` (e.g. \`${origin}/#subgrid\`, \`${origin}/#anchor-positioning\`)
- Device-scoped subdomains filter the audience share calculation:
  - \`https://onmobile.iwanttouse.com/#grid,has\` — mobile browsers only (\`and_chr\`, \`and_ff\`, \`ios_saf\`)
  - \`https://ondesktop.iwanttouse.com/#grid,has\` — desktop browsers only (\`chrome\`, \`edge\`, \`firefox\`, \`safari\`)

## Curated Preset Bundles

${presetLines.join("\n")}

## JSON Data Endpoints

- [Feature Catalog JSON](${origin}/data/features.json): ${featureCount} \`web-features\` entries keyed by feature ID (\`name\`, \`description\`, \`baseline\`, \`baselineLowDate\`, \`baselineHighDate\`, \`support\`, \`group\`, \`caniuse\`).
- [Browser Usage JSON](${origin}/data/usage.json): Global per-version usage shares for ${agentCount} tracked browser engines (\`chrome\`, \`and_chr\`, \`edge\`, \`firefox\`, \`and_ff\`, \`safari\`, \`ios_saf\`).

## Web Platform Observatory

${observatoryLines.join("\n")}
`;
}
