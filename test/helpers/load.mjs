// Loads the app's TypeScript modules for the tests, without a build step in the way.
//
// Node 22 and 24 differ on whether they strip types by themselves, so the modules are transpiled here with the project's
// own TypeScript and written to a temporary folder. The tests then import exactly the code the app ships, with the same
// relative imports and the same TypeScript settings (ES2020, ES modules, no emit-time helpers).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const MODULES = ["balance", "view", "screen", "back", "sample", "weather", "art"];
const ROOT = process.cwd();

let outDir = null;

function transpile(name) {
  const src = fs.readFileSync(path.join(ROOT, "src", `${name}.ts`), "utf8");
  const out = ts.transpileModule(src, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      // The sources import "./balance.ts" by its real name; the emitted file is balance.mjs.
      allowImportingTsExtensions: true,
      verbatimModuleSyntax: true,
    },
    fileName: `${name}.ts`,
  }).outputText;
  // The emitted code keeps .ts in its imports; point them at the .mjs files written here.
  return out.replace(/from "\.\/([a-z]+)\.ts"/g, 'from "./$1.mjs"');
}

/** Writes the transpiled modules once, and imports one by name. */
export async function load(name) {
  if (!MODULES.includes(name)) throw new Error(`load: unknown module ${name}`);
  if (outDir === null) {
    outDir = fs.mkdtempSync(path.join(os.tmpdir(), "thirsty-test-"));
    for (const mod of MODULES) fs.writeFileSync(path.join(outDir, `${mod}.mjs`), transpile(mod));
  }
  return import(pathToFileURL(path.join(outDir, `${name}.mjs`)).href);
}

/** The four modules the screen tests need, loaded together. */
export async function loadAll() {
  const names = ["balance", "view", "screen", "back", "sample", "art"];
  const mods = await Promise.all(names.map((n) => load(n)));
  return Object.fromEntries(names.map((n, i) => [n, mods[i]]));
}
