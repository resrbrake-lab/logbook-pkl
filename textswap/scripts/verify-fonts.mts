// Checks every catalog family/weight/italic against Google Fonts (needs network).
// Run: npm run verify:fonts
import { FONT_CATALOG } from "../src/lib/fonts/catalog";
import { googleFontsUrl } from "../src/lib/fonts/google";

const bad: string[] = [];
let ok = 0;

async function check(url: string, label: string) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36" } });
  if (res.ok) ok++;
  else bad.push(`${label} -> ${res.status}`);
}

const queue = FONT_CATALOG.map((e) => async () => {
  const variants = e.weights.flatMap((w) => (e.italic ? [{ weight: w }, { weight: w, italic: true }] : [{ weight: w }]));
  await check(googleFontsUrl(e, variants), e.family);
});

const workers = Array.from({ length: 8 }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await job();
});
await Promise.all(workers);

console.log(`${ok}/${FONT_CATALOG.length} families OK`);
if (bad.length) {
  console.log("Failures:\n" + bad.sort().join("\n"));
  process.exit(1);
}
