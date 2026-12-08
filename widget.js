/*!
 * Sincere Network — free house-ads widget
 * Shows ads for your other websites/businesses on each of your sites.
 *
 * Usage (paste where the ad should appear):
 *   <div data-sincere-ad data-format="card"></div>
 *   <script src="https://YOUR-HOST/widget.js" defer></script>
 *
 * Options on the <div>:
 *   data-format   "card" (default) | "banner"
 *   data-count    how many ads to show in this slot (default 1)
 *   data-ads      URL of ads.json (default: ads.json next to widget.js)
 *   data-site     short name of this site, used in tracking (default: the domain)
 *   data-new-tab  "true" to open ads in a new tab
 *
 * No cookies, no tracking scripts. Each link gets UTM tags so your
 * analytics (Google Analytics, WordPress Site Kit, Carrd analytics) show
 * which site sent the visitor and which ad they clicked.
 */
(function () {
  "use strict";

  var SCRIPT = document.currentScript;
  var BASE = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/[^/]*$/, "") : "";
  var CACHE = {};

  function host(u) {
    try { return new URL(u, location.href).hostname.replace(/^www\./, ""); }
    catch (e) { return ""; }
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  // An ad is eligible if active, in its date window, allowed on this site,
  // and not pointing at the site the visitor is already on.
  function eligible(ad, here) {
    if (!ad || ad.active === false || !ad.url || !ad.title) return false;
    var t = todayStr();
    if (ad.start && t < ad.start) return false;
    if (ad.end && t > ad.end) return false;
    if (host(ad.url) === here) return false;
    if (Array.isArray(ad.onlyOn) && ad.onlyOn.length && ad.onlyOn.indexOf(here) === -1) return false;
    if (Array.isArray(ad.notOn) && ad.notOn.indexOf(here) !== -1) return false;
    return true;
  }

  // Weighted random pick without repeats.
  function pick(ads, n) {
    var pool = ads.slice(), out = [];
    while (pool.length && out.length < n) {
      var total = pool.reduce(function (s, a) { return s + (Number(a.weight) > 0 ? Number(a.weight) : 1); }, 0);
      var r = Math.random() * total, i = 0;
      for (; i < pool.length; i++) {
        r -= Number(pool[i].weight) > 0 ? Number(pool[i].weight) : 1;
        if (r <= 0) break;
      }
      out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0]);
    }
    return out;
  }

  function tracked(ad, site, format) {
    try {
      var u = new URL(ad.url, location.href);
      if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", site);
      if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", "house_ad");
      if (!u.searchParams.has("utm_campaign")) u.searchParams.set("utm_campaign", ad.id || "house_ad");
      if (!u.searchParams.has("utm_content")) u.searchParams.set("utm_content", format);
      return u.toString();
    } catch (e) { return ad.url; }
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function safeColor(c, fallback) {
    return /^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : fallback;
  }

  var CSS = [
    ":host{all:initial;display:block;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#1d232b}",
    ".lab{font-size:12px;color:#6b7280;margin:0 0 6px}",
    ".wrap{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}",
    "a{color:inherit;text-decoration:none;display:block}",
    "a:focus-visible{outline:3px solid var(--ac);outline-offset:2px;border-radius:14px}",
    ".card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;box-shadow:0 1px 2px rgba(0,0,0,.05);transition:transform .15s,box-shadow .15s;height:100%}",
    ".card:hover{transform:translateY(-2px);box-shadow:0 6px 18px rgba(0,0,0,.08)}",
    ".img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:var(--ac)}",
    ".body{padding:14px 16px 16px;border-top:4px solid var(--ac)}",
    ".adv{font-size:12px;font-weight:600;color:var(--ac);margin:0 0 4px}",
    ".t{font-size:17px;font-weight:700;line-height:1.25;margin:0 0 6px}",
    ".d{font-size:14px;line-height:1.5;color:#4b5563;margin:0 0 12px}",
    ".cta{display:inline-block;background:var(--ac);color:var(--on);font-size:14px;font-weight:600;padding:9px 14px;border-radius:999px}",
    ".ban{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:var(--ac);color:var(--on);border-radius:12px;padding:12px 16px}",
    ".ban .t{font-size:15px;margin:0;flex:1 1 220px}",
    ".ban .d{display:none}",
    ".ban .cta{background:var(--on);color:var(--ac);padding:7px 12px}",
    "@media (prefers-reduced-motion:reduce){.card{transition:none}.card:hover{transform:none}}"
  ].join("");

  // Pick black or white text for a background colour.
  function onColor(hex) {
    var h = hex.replace("#", "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    var r = parseInt(h.substr(0, 2), 16), g = parseInt(h.substr(2, 2), 16), b = parseInt(h.substr(4, 2), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111" : "#fff";
  }

  function renderAd(ad, site, format, newTab) {
    var ac = safeColor(ad.accent, "#1B2A4A");
    var style = "--ac:" + ac + ";--on:" + onColor(ac);
    var target = newTab ? ' target="_blank" rel="noopener"' : "";
    var dir = ' dir="auto"';
    var href = esc(tracked(ad, site, format));
    if (format === "banner") {
      return '<a class="ban" style="' + style + '" href="' + href + '"' + target + dir + ">" +
        '<p class="t">' + esc(ad.title) + "</p>" +
        '<span class="cta">' + esc(ad.cta || "Learn more") + " \u2192</span></a>";
    }
    var img = ad.image ? '<img class="img" alt="" loading="lazy" src="' + esc(ad.image) + '">' : "";
    return '<a class="card" style="' + style + '" href="' + href + '"' + target + dir + ">" + img +
      '<div class="body">' +
      (ad.advertiser ? '<p class="adv">' + esc(ad.advertiser) + "</p>" : "") +
      '<p class="t">' + esc(ad.title) + "</p>" +
      (ad.text ? '<p class="d">' + esc(ad.text) + "</p>" : "") +
      '<span class="cta">' + esc(ad.cta || "Learn more") + " \u2192</span></div></a>";
  }

  function render(slot, data) {
    var here = (slot.getAttribute("data-preview-host") || host(location.href)).replace(/^www\./, "");
    var format = slot.getAttribute("data-format") === "banner" ? "banner" : "card";
    var count = Math.max(1, Math.min(6, parseInt(slot.getAttribute("data-count"), 10) || 1));
    var site = (slot.getAttribute("data-site") || here || "unknown").toLowerCase().replace(/[^a-z0-9._-]/g, "-");
    var newTab = slot.getAttribute("data-new-tab") === "true";
    var ads = (data && Array.isArray(data.ads) ? data.ads : []).filter(function (a) { return eligible(a, here); });
    var chosen = pick(ads, count);
    if (!chosen.length) { slot.style.display = "none"; return; }

    slot.style.display = "";
    var root = slot.shadowRoot || slot.attachShadow({ mode: "open" });
    var label = data.label ? '<p class="lab">' + esc(data.label) + "</p>" : "";
    root.innerHTML = "<style>" + CSS + "</style>" + label +
      '<div class="wrap">' + chosen.map(function (a) { return renderAd(a, site, format, newTab); }).join("") + "</div>";
  }

  function load(url) {
    if (!CACHE[url]) {
      CACHE[url] = fetch(url, { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error("ads.json " + r.status);
        return r.json();
      });
    }
    return CACHE[url];
  }

  function init() {
    var slots = document.querySelectorAll("[data-sincere-ad]:not([data-sn-done])");
    Array.prototype.forEach.call(slots, function (slot) {
      slot.setAttribute("data-sn-done", "1");
      if (window.SINCERE_ADS) { render(slot, window.SINCERE_ADS); return; }
      var url = slot.getAttribute("data-ads") || BASE + "ads.json";
      load(url).then(function (d) { render(slot, d); })
        .catch(function () { slot.style.display = "none"; });
    });
  }

  window.SincereNetwork = { refresh: init };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
