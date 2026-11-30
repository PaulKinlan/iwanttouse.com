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

const SCOPE_NARROW = new Set("ilItfrj1():.,|!");
const SCOPE_WIDE = new Set("WMmw@");

function estimateTextWidth(text, fontSize = 12) {
  let width = 0;
  for (const ch of String(text)) {
    if (ch === " ") width += 3.5;
    else if (SCOPE_NARROW.has(ch)) width += 4.1;
    else if (SCOPE_WIDE.has(ch)) width += 9.5;
    else if (ch >= "A" && ch <= "Z") width += 8.2;
    else width += 6.8;
  }
  return (width * fontSize) / 12;
}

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

  const scopeWidth = Math.max(72, Math.ceil(estimateTextWidth(scopeLabel, 11)) + 24);
  const scopeX = 176;
  const badgeWidth = Math.min(340, Math.max(170, Math.ceil(estimateTextWidth(statusText, 12)) + 42));
  const badgeX = 730 - badgeWidth;

  const browserCells = browsers.slice(0, 8).map((row, idx) => {
    const col = idx % 2;
    const r = Math.floor(idx / 2);
    const x = 30 + col * 358;
    const y = 234 + r * 28;
    let ver = "Unsupported";
    let verFill = "#b91c1c";
    let verAttrs = 'font-weight="600"';
    if (row.since === 0) {
      ver = "Any version";
      verFill = "#64748b";
      verAttrs = "";
    } else if (row.since !== null) {
      ver = `>= ${row.since}`;
      verFill = "#0f172a";
      verAttrs = 'class="mono"';
    }
    return `<g>
      <rect x="${x}" y="${y}" width="342" height="24" rx="4" fill="#f8fafc" stroke="#e2e8f0"/>
      <text x="${x + 10}" y="${y + 16}" font-size="12" font-weight="600" fill="#1e293b">${escapeXml(row.name)}</text>
      <text x="${x + 258}" y="${y + 16}" font-size="12" text-anchor="end" fill="${verFill}"${verAttrs ? ` ${verAttrs}` : ""}>${escapeXml(ver)}</text>
      <text x="${x + 332}" y="${y + 16}" font-size="12" font-weight="600" text-anchor="end" fill="#475569" class="num">${escapeXml(row.share.toFixed(1))}%</text>
    </g>`;
  }).join("\n  ");

  const featureTextSvg = featureLines.map((line, i) =>
    `<text x="30" y="${178 + i * 18}" font-size="13" fill="#334155">${escapeXml(line)}</text>`
  ).join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="392" viewBox="0 0 760 392" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <desc>Generated by iwanttouse.com using web-features and caniuse-db support data.</desc>
  <style>
    text { font-family: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .num { font-variant-numeric: tabular-nums; }
  </style>
  <rect x="0.5" y="0.5" width="759" height="391" rx="14" fill="#ffffff" stroke="#d8dee9"/>
  <path d="M 1 14 A 13 13 0 0 1 14 1 H 746 A 13 13 0 0 1 759 14 V 55 H 1 Z" fill="#f8fafc"/>
  <line x1="1" y1="55" x2="759" y2="55" stroke="#e2e8f0"/>
  <g font-family="system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
    <text x="30" y="34" font-size="17" font-weight="800" fill="#0f172a">iwanttouse.com</text>
    <rect x="${scopeX}" y="17" width="${scopeWidth}" height="22" rx="11" fill="#e2e8f0"/>
    <text x="${scopeX + scopeWidth / 2}" y="32" font-size="11" font-weight="600" text-anchor="middle" fill="#334155">${escapeXml(scopeLabel)}</text>
    <rect x="${badgeX}" y="15" width="${badgeWidth}" height="26" rx="13" fill="${meta.bg}"/>
    <circle cx="${badgeX + 15}" cy="28" r="4.5" fill="${meta.dot}"/>
    <text x="${badgeX + 27}" y="32" font-size="12" font-weight="600" fill="${meta.fg}">${escapeXml(statusText)}</text>
    <text x="30" y="108" font-size="42" font-weight="800" fill="${barColor}" class="num">${escapeXml(pct.toFixed(2))}%</text>
    <text x="248" y="94" font-size="15" font-weight="600" fill="#0f172a">of ${escapeXml(scopeLabel.toLowerCase())} can use your site</text>
    <text x="248" y="112" font-size="13" fill="#475569">${escapeXml(fallbackPct.toFixed(2))}% would need a fallback or polyfill</text>
    <rect x="30" y="126" width="700" height="10" rx="5" fill="#e2e8f0"/>
    ${barWidth > 0 ? `<rect x="30" y="126" width="${barWidth}" height="10" rx="5" fill="${barColor}"/>` : ""}
    <text x="30" y="158" font-size="11" font-weight="700" letter-spacing="0.04em" fill="#64748b">FEATURES (${validIds.length})</text>
    ${featureTextSvg}
    <text x="30" y="222" font-size="11" font-weight="700" letter-spacing="0.04em" fill="#64748b">MINIMUM BROWSER VERSIONS &amp; AUDIENCE SHARE</text>
    ${browserCells}
    <line x1="30" y1="356" x2="730" y2="356" stroke="#e2e8f0"/>
    <text x="30" y="376" font-size="11" fill="#475569" class="mono">${escapeXml(displayUrl)}</text>
    <text x="730" y="376" font-size="11" text-anchor="end" fill="#64748b">web-features + caniuse-db</text>
  </g>
</svg>
`;
}
