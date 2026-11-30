import { loadData } from "./audience.js";
import { PRESETS, sameFeatureSet } from "./presets.js";
import { generateSupportCardSvg } from "./svg-card.js";

const $ = (id) => document.getElementById(id);

// onmobile.* / ondesktop.* subdomains scope the audience to one device class.
const host = location.host;
const deviceType = host.startsWith("onmobile") ? "mobile" : host.startsWith("ondesktop") ? "desktop" : "all";

const BASELINE_CLASS = { high: "widely", low: "newly", false: "limited", undefined: "limited" };
const BASELINE_LABEL = { widely: "Widely available", newly: "Newly available", limited: "Limited availability" };

const baselineClassOf = (feature) => BASELINE_CLASS[String(feature?.baseline)] ?? "limited";
// 0% -> red, 100% -> green.
const hueFor = (pct) => Math.max(0, Math.min(120, pct * 1.2));
const fmtDate = (iso) => (iso ? new Date(iso).getUTCFullYear() : "");

const FREE_PREVIEW_LIMIT = 24;

let engine;
let activeFilter = "all";
let searchQuery = "";
let currentSvg = "";
let showAllFree = false;
let lastFreeKey = "";

function selectedIds() {
  const raw = decodeURIComponent(location.hash.slice(1)).trim();
  if (!raw) return [];
  return [...new Set(raw.split(",").filter((id) => engine.getFeature(id)))];
}

function setSelected(ids) {
  const unique = [...new Set(ids)].filter((id) => engine.getFeature(id));
  const nextHash = unique.join(",");
  if (location.hash.slice(1) === nextHash) {
    render();
    return;
  }
  location.hash = nextHash;
}

// --- Theme toggle (System vs pinned opposite, per modern-web-guidance) --- //

function systemPrefersDark() {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function applyThemePreference(saved) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const root = document.documentElement;
  root.classList.remove("theme-light", "theme-dark");

  if (saved === "light" || saved === "dark") {
    if (meta) meta.content = saved;
    root.classList.add(`theme-${saved}`);
  } else {
    if (meta) meta.content = "light dark";
  }

  const btn = $("themeToggle");
  if (!btn) return;
  const isPinned = saved === "light" || saved === "dark";
  btn.setAttribute("aria-pressed", String(isPinned));
  if (saved === "dark") btn.textContent = "Theme: Dark";
  else if (saved === "light") btn.textContent = "Theme: Light";
  else btn.textContent = "Theme: System";
}

function initThemeToggle() {
  const btn = $("themeToggle");
  if (!btn) return;
  let saved = null;
  try {
    saved = localStorage.getItem("color-scheme");
  } catch {}
  applyThemePreference(saved);

  btn.addEventListener("click", () => {
    let current = null;
    try {
      current = localStorage.getItem("color-scheme");
    } catch {}
    const next = current === "light" || current === "dark"
      ? null
      : systemPrefersDark() ? "light" : "dark";
    try {
      if (next) localStorage.setItem("color-scheme", next);
      else localStorage.removeItem("color-scheme");
    } catch {}
    applyThemePreference(next);
  });

  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", () => {
    let current = null;
    try {
      current = localStorage.getItem("color-scheme");
    } catch {}
    if (!current) applyThemePreference(null);
  });
}

// --- Renderers ---------------------------------------------------------- //

function renderPresets(ids) {
  const container = $("presets");
  if (!container) return;
  container.innerHTML = PRESETS.map((preset) => {
    const pct = engine.audienceShare(preset.features, deviceType).toFixed(0);
    const baseline = engine.combinedBaseline(preset.features);
    const cls = baseline.status === "none" ? "limited" : baseline.status;
    const active = sameFeatureSet(ids, preset.features);
    return `<button type="button" class="preset-btn" data-preset="${escapeHtml(preset.id)}" aria-pressed="${active}">
      <span class="preset-top">
        <span class="dot ${cls}" aria-hidden="true"></span>
        <span class="preset-title">${escapeHtml(preset.title)}</span>
        <span class="preset-pct">${pct}%</span>
      </span>
      <span class="preset-desc">${escapeHtml(preset.description)}</span>
    </button>`;
  }).join("");

  const clearBtn = $("clearSelection");
  if (clearBtn) clearBtn.disabled = ids.length === 0;
}

function renderHeadline(ids) {
  const pct = engine.audienceShare(ids, deviceType);
  const share = $("share");
  share.textContent = `${pct.toFixed(2)}%`;
  share.style.color = `light-dark(hsl(${hueFor(pct)} 65% 32%), hsl(${hueFor(pct)} 70% 62%))`;
  $("unusableShare").textContent = (100 - pct).toFixed(2);

  const chip = $("baselineChip");
  const { status, date, gatingId } = engine.combinedBaseline(ids);
  chip.className = `baseline baseline-big ${status === "none" ? "none" : status}`;
  if (status === "none") {
    chip.innerHTML = '<span class="baseline-text">Baseline: pick a feature</span>';
  } else {
    const label = BASELINE_LABEL[status];
    const since = date ? ` since ${fmtDate(date)}` : "";
    const gate = gatingId ? ` · gated by ${engine.getFeature(gatingId).name}` : "";
    chip.innerHTML = `<span class="baseline-text">${escapeHtml(label)}<span class="date">${escapeHtml(since + gate)}</span></span>`;
  }
}

function renderUsed(ids) {
  const ul = $("usedFeatures");
  if (ids.length === 0) {
    ul.innerHTML = `<li class="muted">Nothing special yet — pick a bundle or add a feature below.</li>`;
  } else {
    ul.innerHTML = ids
      .map((id) => {
        const f = engine.getFeature(id);
        const cls = baselineClassOf(f);
        return `<li><button type="button" class="chip" data-remove="${escapeHtml(id)}" aria-label="Remove ${escapeHtml(f.name)}">
          <span class="dot ${cls}" aria-hidden="true"></span>${escapeHtml(f.name)}</button></li>`;
      })
      .join("");
  }

  const deepLinks = $("featureDeepLinks");
  if (!deepLinks) return;
  if (ids.length === 0) {
    deepLinks.hidden = true;
    deepLinks.innerHTML = "";
    return;
  }
  const shown = ids.slice(0, 4);
  const linksHtml = shown
    .map((id) => {
      const f = engine.getFeature(id);
      return `<a href="https://timetostable.com/feature/${encodeURIComponent(id)}" target="_blank" rel="noopener">${escapeHtml(f.name)} timeline ↗</a>`;
    })
    .join("");
  deepLinks.innerHTML = `<span>Time to Stable:</span> ${linksHtml}`;
  deepLinks.hidden = false;
}

function renderDeviceSplit(ids) {
  const rows = engine.deviceSplit(ids);
  $("deviceSplit").innerHTML = table(
    ["device", "share"],
    rows,
    (col, row) => {
      if (col === "device") {
        const url = `https://on${row.name}.iwanttouse.com/${location.hash}`;
        const label = row.name.charAt(0).toUpperCase() + row.name.slice(1);
        return `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
      }
      return `${row.share.toFixed(2)}%`;
    },
    (col) => col === "share",
  );
}

function renderBrowserShare(ids) {
  const rows = engine.perBrowserShare(ids, deviceType);
  $("browserShare").innerHTML = table(
    ["browser", "min version", "share"],
    rows,
    (col, row) => {
      if (col === "browser") return escapeHtml(row.name);
      if (col === "min version") {
        if (row.since === null) return '<span class="muted" title="Unsupported" aria-label="Unsupported">—</span>';
        if (row.since === 0) return '<span class="muted">Any</span>';
        return escapeHtml(String(row.since));
      }
      return `${row.share.toFixed(2)}%`;
    },
    (col) => col === "share" || col === "min version",
  );
}

function renderSupportCard(ids) {
  currentSvg = generateSupportCardSvg({
    ids,
    engine,
    deviceType,
    origin: "https://iwanttouse.com",
  });
  const img = $("svgPreviewImg");
  if (img) {
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(currentSvg)}`;
    img.alt = ids.length > 0
      ? `Support card for ${ids.length} selected feature${ids.length === 1 ? "" : "s"}`
      : "Support card for baseline compatibility (100%)";
  }
}

function renderFree(ids) {
  const key = ids.join(",");
  if (key !== lastFreeKey) {
    lastFreeKey = key;
    showAllFree = false;
  }

  const free = engine.freeFeatures(ids);
  const list = $("freeList");
  const countEl = $("freeCount");
  const toggleBtn = $("toggleFreeBtn");

  if (countEl) {
    countEl.textContent = ids.length > 0 && free.length > 0 ? `(${free.length})` : "";
  }

  if (ids.length === 0) {
    list.innerHTML = `<li class="muted">Select some features to see what comes for free.</li>`;
    if (toggleBtn) toggleBtn.hidden = true;
    return;
  }
  if (free.length === 0) {
    list.innerHTML = `<li class="muted">Nothing extra is universally covered by this selection.</li>`;
    if (toggleBtn) toggleBtn.hidden = true;
    return;
  }

  const visible = showAllFree ? free : free.slice(0, FREE_PREVIEW_LIMIT);
  list.innerHTML = visible
    .map(
      ([, f]) =>
        `<li><span class="dot ${baselineClassOf(f)}" aria-hidden="true"></span>${escapeHtml(f.name)}</li>`,
    )
    .join("");

  if (toggleBtn) {
    if (free.length > FREE_PREVIEW_LIMIT) {
      toggleBtn.hidden = false;
      toggleBtn.textContent = showAllFree ? "Show fewer" : `Show all ${free.length} free features`;
      toggleBtn.setAttribute("aria-expanded", String(showAllFree));
    } else {
      toggleBtn.hidden = true;
    }
  }
}

function matchesSearch(id, feature, query) {
  if (!query) return true;
  const needle = query.toLowerCase();
  if (id.toLowerCase().includes(needle)) return true;
  if (feature.name.toLowerCase().includes(needle)) return true;
  if (feature.description?.toLowerCase().includes(needle)) return true;
  if (Array.isArray(feature.group)) {
    return feature.group.some((g) => String(g).toLowerCase().includes(needle));
  }
  return typeof feature.group === "string" && feature.group.toLowerCase().includes(needle);
}

function visibleFeatures() {
  const q = searchQuery.trim();
  return engine
    .allFeatures()
    .filter(([id, f]) =>
      (activeFilter === "all" || baselineClassOf(f) === activeFilter) &&
      matchesSearch(id, f, q),
    );
}

function renderGrid(ids) {
  const selected = new Set(ids);
  const allCount = engine.allFeatures().length;
  const shown = visibleFeatures();

  const html = shown
    .map(([id, f]) => {
      const pct = engine.audienceShare([...ids, id], deviceType);
      const cls = baselineClassOf(f);
      const checked = selected.has(id) ? " checked" : "";
      const tint = `hsl(${hueFor(pct)} 75% 55% / 0.14)`;
      return `<li>
        <input type="checkbox" id="f-${escapeHtml(id)}" data-feature="${escapeHtml(id)}"${checked}>
        <label for="f-${escapeHtml(id)}" style="--chip:${tint}" title="${escapeHtml(f.description || f.name)}">
          <span class="dot ${cls}" aria-hidden="true"></span>
          <span class="name">${escapeHtml(f.name)}</span>
          <span class="pct">${pct.toFixed(0)}%</span>
        </label>
      </li>`;
    })
    .join("");
  $("features").innerHTML = html;

  const statusEl = $("gridStatus");
  const q = searchQuery.trim();
  if (statusEl) {
    if (q || activeFilter !== "all") {
      statusEl.textContent = `Showing ${shown.length} of ${allCount} features${q ? ` matching “${q}”` : ""}`;
    } else {
      statusEl.textContent = `${allCount} web features`;
    }
  }
  const emptyEl = $("gridEmpty");
  if (emptyEl) emptyEl.hidden = shown.length > 0;
}

function renderDatalist(ids) {
  const html = engine
    .allFeatures()
    .filter(([id]) => !ids.includes(id))
    .map(([id, f]) => {
      const pct = engine.audienceShare([...ids, id], deviceType);
      return `<option value="${escapeHtml(f.name)}">${pct.toFixed(0)}% · ${BASELINE_LABEL[baselineClassOf(f)]}</option>`;
    })
    .join("");
  $("featureList").innerHTML = html;
}

// --- Helpers ------------------------------------------------------------ //

function table(columns, rows, cell, isNum) {
  const head = columns.map((c) => `<th scope="col" class="${isNum(c) ? "num" : ""}">${escapeHtml(c)}</th>`).join("");
  const body = rows
    .map(
      (row) =>
        `<tr>${columns.map((c) => `<td class="${isNum(c) ? "num" : ""}">${cell(c, row)}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Build a lookup from feature name to id for the search box.
let nameToId;
function nameLookup(value) {
  const v = value.trim();
  if (engine.getFeature(v)) return v; // exact id
  return nameToId.get(v.toLowerCase()) ?? null;
}

function setStatusNotice(text) {
  const el = $("svgStatus");
  if (el) el.textContent = text;
}

// --- Wiring ------------------------------------------------------------- //

function render() {
  const ids = selectedIds();
  renderPresets(ids);
  renderHeadline(ids);
  renderUsed(ids);
  renderDeviceSplit(ids);
  renderBrowserShare(ids);
  renderSupportCard(ids);
  renderFree(ids);
  renderGrid(ids);
  renderDatalist(ids);
}

function clearSearchInput(refocus = false) {
  const search = $("search");
  const clearBtn = $("clearSearch");
  searchQuery = "";
  if (search) search.value = "";
  if (clearBtn) clearBtn.hidden = true;
  renderGrid(selectedIds());
  if (refocus && search) search.focus();
}

function init() {
  initThemeToggle();

  if (deviceType !== "all") {
    $("usertype").textContent = deviceType;
    $("usertype2").textContent = deviceType;
  }

  nameToId = new Map(engine.allFeatures().map(([id, f]) => [f.name.toLowerCase(), id]));

  // Preset bundle buttons.
  $("presets")?.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-preset]");
    if (!btn) return;
    const preset = PRESETS.find((p) => p.id === btn.dataset.preset);
    if (!preset) return;
    const current = selectedIds();
    setSelected(sameFeatureSet(current, preset.features) ? [] : preset.features);
  });

  $("clearSelection")?.addEventListener("click", () => setSelected([]));

  // Toggle a feature from the grid.
  $("features").addEventListener("change", (e) => {
    const id = e.target.dataset?.feature;
    if (!id) return;
    const ids = selectedIds();
    setSelected(e.target.checked ? [...ids, id] : ids.filter((x) => x !== id));
  });

  // Remove a used-feature chip.
  $("usedFeatures").addEventListener("click", (e) => {
    const id = e.target.closest("[data-remove]")?.dataset.remove;
    if (!id) return;
    setSelected(selectedIds().filter((x) => x !== id));
  });

  // Live search filter + datalist quick-add + keyboard shortcuts.
  const search = $("search");
  const clearSearchBtn = $("clearSearch");

  search.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    if (clearSearchBtn) clearSearchBtn.hidden = !searchQuery.trim();
    // If user selected an exact datalist entry, add it immediately & reset filter.
    const exactId = nameToId.get(searchQuery.trim().toLowerCase());
    if (exactId && e.inputType === "insertReplacementText") {
      setSelected([...selectedIds(), exactId]);
      clearSearchInput(false);
      return;
    }
    renderGrid(selectedIds());
  });

  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && search.value) {
      e.preventDefault();
      clearSearchInput(true);
      return;
    }
    if (e.key === "Enter") {
      const exactId = nameLookup(search.value);
      const matches = exactId ? [[exactId]] : visibleFeatures();
      if (exactId || matches.length === 1) {
        e.preventDefault();
        const picked = exactId || matches[0][0];
        setSelected([...selectedIds(), picked]);
        clearSearchInput(false);
      }
    }
  });

  clearSearchBtn?.addEventListener("click", () => clearSearchInput(true));

  $("resetFiltersBtn")?.addEventListener("click", () => {
    activeFilter = "all";
    for (const b of $("filters").querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(b.dataset.filter === "all"));
    }
    clearSearchInput(true);
  });

  // Global "/" shortcut focuses search.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) {
      return;
    }
    e.preventDefault();
    search.focus();
    search.select();
  });

  // Baseline filter buttons.
  $("filters").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-filter]");
    if (!btn) return;
    activeFilter = btn.dataset.filter;
    for (const b of $("filters").querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(b === btn));
    }
    renderGrid(selectedIds());
  });

  // Shareable SVG card actions.
  $("copySvgBtn")?.addEventListener("click", async () => {
    if (!currentSvg) return;
    try {
      await navigator.clipboard.writeText(currentSvg);
      setStatusNotice("Copied SVG markup to clipboard.");
    } catch {
      setStatusNotice("Clipboard unavailable — use Download SVG instead.");
    }
  });

  $("downloadSvgBtn")?.addEventListener("click", () => {
    if (!currentSvg) return;
    const ids = selectedIds();
    const slug = ids.length > 0 ? ids.slice(0, 3).join("-") : "baseline";
    const blob = new Blob([currentSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iwanttouse-${slug.replace(/[^a-z0-9_-]+/gi, "-")}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNotice("Downloaded SVG support card.");
  });

  $("copyUrlBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setStatusNotice("Copied shareable URL to clipboard.");
    } catch {
      setStatusNotice("Clipboard unavailable — copy the URL from your address bar.");
    }
  });

  $("toggleFreeBtn")?.addEventListener("click", () => {
    showAllFree = !showAllFree;
    renderFree(selectedIds());
  });

  window.addEventListener("hashchange", render);
  render();
}

loadData()
  .then((e) => {
    engine = e;
    init();
  })
  .catch((err) => {
    console.error(err);
    document.querySelector(".hero").innerHTML = `<p class="muted">Couldn't load feature data.</p>`;
  });
