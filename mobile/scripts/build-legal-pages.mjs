// Builds the public policy pages (/privacy, /terms, /delete-account, /help) as plain HTML
// from src/content/legal.json — the same text the app shows on its Legal screen.
// Plain HTML so the pages load without JavaScript or sign-in (Google and crawlers read them).
// Usage: node scripts/build-legal-pages.mjs [outDir=dist]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, process.argv[2] ?? "dist");
const c = JSON.parse(readFileSync(join(root, "src/content/legal.json"), "utf8"));
const ORDER = ["help", "privacy", "terms", "delete"];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const host = c.site.replace(/^https?:\/\//, "");
// Escape first, then turn the contact email and the site name into links.
const rich = (s) => esc(s)
  .replaceAll(c.contact.email, `<a href="mailto:${c.contact.email}">${c.contact.email}</a>`)
  .replaceAll(host, `<a href="${c.site}">${host}</a>`);

function section(s) {
  const id = s.h.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  const steps = s.steps ? `<ol>${s.steps.map((t) => `<li>${rich(t)}</li>`).join("")}</ol>` : "";
  const bullets = s.p ? `<ul>${s.p.map((t) => `<li>${rich(t)}</li>`).join("")}</ul>` : "";
  return `<section id="${id}"><h2>${esc(s.h)}</h2>${steps}${bullets}</section>`;
}

function page(key) {
  const d = c.docs[key];
  const nav = ORDER.map((k) => `<a href="/${c.docs[k].path}"${k === key ? ' aria-current="page"' : ""}>${esc(c.docs[k].title)}</a>`).join("");
  const updated = key === "help" ? "" : `<p class="updated">Last updated ${esc(c.updated)}</p>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(d.title)} · CampCart</title>
<meta name="description" content="${esc(d.intro)}">
<link rel="canonical" href="${c.site}/${d.path}">
<meta property="og:title" content="${esc(d.title)} · CampCart">
<meta property="og:description" content="${esc(d.intro)}">
<meta name="theme-color" content="#0F766E">
<link rel="icon" href="/favicon.ico">
<style>
:root{--brand:#0F766E;--brand-soft:#E6F4F1;--ink:#0F172A;--muted:#475569;--line:#E2E8F0;--bg:#F8FAFC}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif}
a{color:var(--brand)}
header{background:#fff;border-bottom:1px solid var(--line)}
.bar{max-width:760px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{display:flex;flex-direction:column;text-decoration:none;color:var(--ink)}
.brand b{font-size:20px;letter-spacing:-.01em}.brand b span{color:var(--brand)}
.brand small{color:var(--muted);font-size:12.5px}
.open{background:var(--brand);color:#fff;text-decoration:none;font-weight:600;padding:9px 16px;border-radius:10px;font-size:14.5px}
nav{max-width:760px;margin:0 auto;padding:0 20px 12px;display:flex;gap:6px;flex-wrap:wrap}
nav a{font-size:14px;text-decoration:none;padding:6px 12px;border-radius:999px;color:var(--muted);border:1px solid var(--line);background:#fff}
nav a[aria-current]{background:var(--brand-soft);border-color:transparent;color:var(--brand);font-weight:600}
main{max-width:760px;margin:0 auto;padding:28px 20px 48px}
h1{font-size:30px;line-height:1.2;margin:0 0 6px;letter-spacing:-.02em}
.updated{color:var(--muted);font-size:14px;margin:0 0 14px}
.intro{font-size:17px;color:#1E293B;margin:0 0 8px}
section{background:#fff;border:1px solid var(--line);border-radius:14px;padding:6px 22px 10px;margin-top:16px}
h2{font-size:18.5px;margin:14px 0 4px}
ul,ol{padding-left:22px;margin:6px 0 10px}li{margin:6px 0}
ol li::marker{color:var(--brand);font-weight:700}
footer{max-width:760px;margin:0 auto;padding:0 20px 40px;color:var(--muted);font-size:14px}
@media (max-width:520px){h1{font-size:25px}section{padding:4px 16px 8px}}
</style>
</head>
<body>
<header>
<div class="bar"><a class="brand" href="/help"><b>Camp<span>Cart</span></b><small>Gnanamani College of Technology</small></a><a class="open" href="/">Open CampCart</a></div>
<nav aria-label="CampCart policies">${nav}</nav>
</header>
<main>
<h1>${esc(d.title)}</h1>
${updated}
<p class="intro">${rich(d.intro)}</p>
${d.sections.map(section).join("\n")}
</main>
<footer>CampCart is operated by ${esc(c.operator)}. Questions: ${esc(c.contact.name)}, <a href="mailto:${c.contact.email}">${c.contact.email}</a>.</footer>
</body>
</html>
`;
}

mkdirSync(out, { recursive: true });
for (const key of ORDER) {
  const file = join(out, `${c.docs[key].path}.html`);
  writeFileSync(file, page(key));
  console.log(`wrote ${file}`);
}
