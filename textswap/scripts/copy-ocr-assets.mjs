// Self-host the OCR engine so image text is read in the browser without any CDN.
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const nm = (p) => path.join(root, "node_modules", p);
const out = path.join(root, "public", "tesseract");

const worker = nm("tesseract.js/dist/worker.min.js");
const coreDir = nm("tesseract.js-core");
const lang = nm("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz");

if (![worker, coreDir, lang].every(existsSync)) {
  console.warn("[ocr-assets] OCR packages not installed yet, skipping.");
  process.exit(0);
}

mkdirSync(path.join(out, "core"), { recursive: true });
mkdirSync(path.join(out, "lang"), { recursive: true });
cpSync(worker, path.join(out, "worker.min.js"));
for (const f of readdirSync(coreDir)) {
  if (/^tesseract-core.*-lstm\.wasm\.js$/.test(f) || f === "tesseract-core-lstm.wasm.js") {
    cpSync(path.join(coreDir, f), path.join(out, "core", f));
  }
}
cpSync(lang, path.join(out, "lang", "eng.traineddata.gz"));
console.log("[ocr-assets] copied to public/tesseract");
