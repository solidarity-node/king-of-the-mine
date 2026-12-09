// Makes the pictures and fonts of the sign-in email (apps/server/src/accounts/signInEmail.ts)
// in public/email: mail apps show no SVG, so Chrome in headless mode draws the
// crowned name (ui/Logo.tsx) and three drawings of public/art as PNGs with a
// transparent background, twice the size they are shown at, and sips (macOS)
// brings them down from Chrome's window, never narrower than about 500 pixels.
// The fonts are copied for the mail apps that load them (Apple Mail); the
// others fall back to the system's. Run it again after a change to a drawing,
// and commit what it makes:
//   pnpm --filter @kingofthemine/web exec tsx scripts/email-images.ts
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TitleLogo } from "../src/ui/Logo.tsx";

const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(web, "public/email");
const fonts = join(web, "node_modules/@fontsource");
const work = mkdtempSync(join(tmpdir(), "email-images-"));
mkdirSync(out, { recursive: true });

/** Chrome draws `url` in a window of `width` × `height`, then sips makes it `size` (width, height). */
function draw(url: string, width: number, height: number, name: string, size: [number, number]) {
  const big = join(work, name);
  execFileSync(
    chrome,
    [
      "--headless",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--default-background-color=00000000",
      "--virtual-time-budget=3000",
      `--window-size=${width},${height}`,
      `--screenshot=${big}`,
      url,
    ],
    { stdio: "ignore" },
  );
  execFileSync("sips", ["-z", String(size[1]), String(size[0]), big, "--out", join(out, name)], { stdio: "ignore" });
}

// The crowned name, in Lilita One: shown 200 pixels wide.
const page = join(work, "logo.html");
writeFileSync(
  page,
  `<!doctype html><style>
    @font-face { font-family: "Lilita One"; src: url("file://${fonts}/lilita-one/files/lilita-one-latin-400-normal.woff2"); }
    html, body { margin: 0; background: transparent; }
    svg { display: block; width: 840px; height: 260px; }
  </style>${renderToStaticMarkup(createElement(TitleLogo))}`,
);
draw(`file://${page}`, 840, 260, "logo.png", [400, 124]);

// The drawings beside the account's perks: shown 36 pixels wide.
for (const art of ["strongbox", "raid", "prospector"]) {
  draw(`file://${join(web, "public/art", `${art}.svg`)}`, 512, 512, `${art}.png`, [96, 96]);
}

copyFileSync(join(fonts, "lilita-one/files/lilita-one-latin-400-normal.woff2"), join(out, "lilita-one.woff2"));
copyFileSync(join(fonts, "fredoka/files/fredoka-latin-500-normal.woff2"), join(out, "fredoka-500.woff2"));
copyFileSync(join(fonts, "fredoka/files/fredoka-latin-700-normal.woff2"), join(out, "fredoka-700.woff2"));
rmSync(work, { recursive: true, force: true });
console.log(`made in ${out}`);
