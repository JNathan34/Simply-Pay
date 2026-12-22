// Run with node scripts/render-icons.cjs after editing icons/simply-pay-logo.svg.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8"));
const svg = fs.readFileSync(path.join(root, "icons/simply-pay-logo.svg"), "utf8");

async function render() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    for (const icon of manifest.icons.filter(icon => icon.type === "image/png")) {
      const [width, height] = icon.sizes.split("x").map(Number);
      await page.setViewportSize({ width, height });
      await page.setContent('<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>' + svg);
      if (icon.purpose === "maskable") {
        // Keep the S inside the central 80% circle while the background stays full bleed.
        await page.locator("#mark").evaluate(mark =>
          mark.setAttribute("transform", "translate(256 256) scale(.86) translate(-256 -256)"));
      }
      await page.screenshot({ path: path.join(root, icon.src.split("?")[0]) });
    }
  } finally {
    await browser.close();
  }
}

render().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
