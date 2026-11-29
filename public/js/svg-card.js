// Pure, self-contained SVG Support Card generator (browser + Node).
// Uses zero external fonts or images and escapes every dynamic text value.

const XML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const BASELINE_META = {
  widely: { label: "Baseline: Widely available", bg: "#dcfce7", fg: "#166534", dot: "#16a34a" },
  newly: { label: "Baseline: Newly available", bg: "#dbeafe", fg: "#1e40af", dot: "#2563eb" },
  limited: { label: "Baseline: Limited availability", bg: "#f1f5f9", fg: "#334155", dot: "#64748b" },
  none: { label: "Baseline: Universal (no extras)", bg: "#f1f5f9", fg: "#334155", dot: "#64748b" },
};

const DEVICE_LABELS = {
  all: "All users",
  desktop: "Desktop users",
  mobile: "Mobile users",
};

/** Escapes XML/SVG text and attribute special characters. */
export function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => XML_ESCAPES[ch]);
}

function wrapLines(items, maxChars = 76, maxLines = 2) {
  if (items.length === 0) return ["No extra features selected — 100% baseline compatibility"];
  const lines = [];
  let current = "";
  let consumed = 0;

  for (let i = 0; i < items.length; i++) {
    const token = (current ? ", " : "") + items[i];
    if (current && current.length + token.length > maxChars) {
      lines.push(current);
      current = items[i];
      if (lines.length === maxLines - 1) {
        // Fill final line and append "+N more" if remaining items don't fit.
        for (let j = i + 1; j < items.length; j++) {
          const next = `${current}, ${items[j]}`;
          const remaining = items.length - j - 1;
          const suffix = remaining > 0 ? ` (+${remaining} more)` : "";
          if (next.length + suffix.length <= maxChars) {
            current = next;
            consumed = j + 1;
          } else {
            const left = items.length - j;
            current = `${current} (+${left} more)`;
            consumed = items.length;
            break;
          }
        }
        if (consumed === 0) consumed = i + 1;
        lines.push(current.length > maxChars ? `${current.slice(0, maxChars - 1)}…` : current);
        return lines;
      }
    } else {
      current += token;
      consumed = i + 1;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

/**
 * Generates a self-contained SVG support badge/card for the selected features.
 * @param {object} opts
 * @param {string[]} opts.ids
 * @param {import("./audience.js").Engine} opts.engine
 * @param {"all"|"desktop"|"mobile"} [opts.deviceType]
 * @param {string} [opts.origin]
 * @returns {string}
 */
export function generateSupportCardSvg({
  ids = [],
  engine,
  deviceType = "all",
  origin = "https://iwanttouse.com",
}) {
  const validIds = [...new Set(ids)].filter((id) => Boolean(engine.getFeature(id)));
  const pct = engine.audienceShare(validIds, deviceType);
  const fallbackPct = Math.max(0, 100 - pct);
  const baseline = engine.combinedBaseline(validIds);
  const browsers = engine.perBrowserShare(validIds, deviceType);

  const meta = BASELINE_META[baseline.status] ?? BASELINE_META.none;
  const year = baseline.date ? ` (${new Date(baseline.date).getUTCFullYear()})` : "";
  const statusText = `${meta.label}${year}`;
  const scopeLabel = DEVICE_LABELS[deviceType] ?? DEVICE_LABELS.all;
  const featureNames = validIds.map((id) => engine.getFeature(id).name);
  const featureLines = wrapLines(featureNames, 76, 2);

  const barPct = Math.max(0, Math.min(100, pct));
  const barWidth = Math.round((700 * barPct) / 100);
  const barColor = pct >= 90 ? "#16a34a" : pct >= 75 ? "#2563eb" : "#d97706";

  const shareUrl = validIds.length > 0 ? `${origin}/#${validIds.join(",")}` : `${origin}/`;
  const displayUrl = shareUrl.length > 68 ? `${shareUrl.slice(0, 67)}…` : shareUrl;

  const title = validIds.length > 0
    ? `iwanttouse.com: ${pct.toFixed(2)}% of ${scopeLabel.toLowerCase()} (${featureNames.join(", ")})`
    : `iwanttouse.com: ${pct.toFixed(2)}% of ${scopeLabel.toLowerCase()}`;

  const badgeWidth = Math.min(340, Math.max(190, statusText.length * 7.2 + 34));
  const badgeX = 730 - badgeWidth;

  const browserCells = browsers.slice(0, 8).map((row, idx) => {
    const col = idx % 2;
    const r = Math.floor(idx / 2);
    const x = 30 + col * 358;
    const y = 236 + r * 28;
    const ver = row.since === null ? "Unsupported" : `>= ${row.since}`;
    const verColor = row.since === null ? "#b91c1c" : "#151821";
    return `<g>
      <rect x="${x}" y="${y}" width="342" height="22" rx="4" fill="#f8fafc" stroke="#e2e8f0"/>
      <text x="${x + 10}" y="${y + 15}" font-size="12" font-weight="600" fill="#1e293b">${escapeXml(row.name)}</text>
      <text x="${x + 232}" y="${y + 15}" font-size="12" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" text-anchor="end" fill="${verColor}">${escapeXml(ver)}</text>
      <text x="${x + 332}" y="${y + 15}" font-size="12" font-weight="600" text-anchor="end" fill="#475569">${escapeXml(row.share.toFixed(1))}%</text>
    </g>`;
  }).join("\n  ");

  const featureTextSvg = featureLines.map((line, i) =>
    `<text x="30" y="${178 + i * 18}" font-size="13" fill="#334155">${escapeXml(line)}</text>`
  ).join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="392" viewBox="0 0 760 392" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <desc>Generated by iwanttouse.com using web-features and caniuse-db support data.</desc>
  <rect x="0.5" y="0.5" width="759" height="391" rx="14" fill="#ffffff" stroke="#d8dee9"/>
  <rect x="1" y="1" width="758" height="54" rx="13" fill="#f8fafc"/>
  <line x1="1" y1="55" x2="759" y2="55" stroke="#e2e8f0"/>
  <text x="30" y="34" font-size="17" font-weight="800" fill="#0f172a" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">iwanttouse.com</text>
  <rect x="184" y="17" width="96" height="22" rx="11" fill="#e2e8f0"/>
  <text x="232" y="32" font-size="11" font-weight="600" text-anchor="middle" fill="#334155" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">${escapeXml(scopeLabel)}</text>
  <rect x="${badgeX}" y="15" width="${badgeWidth}" height="26" rx="13" fill="${meta.bg}"/>
  <circle cx="${badgeX + 15}" cy="28" r="4.5" fill="${meta.dot}"/>
  <text x="${badgeX + 26}" y="32" font-size="12" font-weight="600" fill="${meta.fg}" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">${escapeXml(statusText)}</text>
  <text x="30" y="108" font-size="44" font-weight="800" fill="${barColor}" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">${escapeXml(pct.toFixed(2))}%</text>
  <text x="206" y="96" font-size="15" font-weight="600" fill="#0f172a" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">of ${escapeXml(scopeLabel.toLowerCase())} can use your site</text>
  <text x="206" y="114" font-size="13" fill="#475569" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">${escapeXml(fallbackPct.toFixed(2))}% would need a fallback or polyfill</text>
  <rect x="30" y="126" width="700" height="10" rx="5" fill="#e2e8f0"/>
  ${barWidth > 0 ? `<rect x="30" y="126" width="${barWidth}" height="10" rx="5" fill="${barColor}"/>` : ""}
  <text x="30" y="158" font-size="11" font-weight="700" letter-spacing="0.04em" fill="#64748b" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">FEATURES (${validIds.length})</text>
  ${featureTextSvg}
  <text x="30" y="224" font-size="11" font-weight="700" letter-spacing="0.04em" fill="#64748b" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">MINIMUM BROWSER VERSIONS &amp; AUDIENCE SHARE</text>
  ${browserCells}
  <line x1="30" y1="356" x2="730" y2="356" stroke="#e2e8f0"/>
  <text x="30" y="376" font-size="11" fill="#475569" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">${escapeXml(displayUrl)}</text>
  <text x="730" y="376" font-size="11" text-anchor="end" fill="#64748b" font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">web-features + caniuse-db</text>
</svg>
`;
}
