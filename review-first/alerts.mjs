import { homedir } from "node:os";
import { join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";

const dir = join(homedir(), "Library/Application Support/Review First");
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(join(dir, "preview-until"), String(Date.now() + 120000), { mode: 0o600 });
console.log("Requested a two-minute preview on unfiltered Home. Tap each sample to dismiss it. Real alerts take priority.");
