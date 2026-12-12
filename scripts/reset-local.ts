// Deletes the local D1/R2 state so `npm run setup` starts from scratch.
// Only touches .wrangler/state in this folder; never remote resources.
import fs from "node:fs";

const dir = ".wrangler/state";
if (fs.existsSync(dir)) {
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`Removed ${dir}`);
} else {
  console.log("Nothing to reset.");
}
