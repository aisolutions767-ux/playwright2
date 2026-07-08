import express from "express";
import { chromium } from "playwright";

const app = express();
const PORT = process.env.PORT || 3000;

// Optimized constants for low-memory container instances
const NAV_TIMEOUT_MS = 60000; 
const SETTLE_DELAY_MS = 15000; // Settle delay optimized to minimize streaming tile bloat
const VIEWPORT = { width: 1280, height: 720 }; // Standard HD layout drastically reduces RAM overhead

/**
 * GET /api/screenshot?url=<target>&fullPage=<true|false>
 */
app.get("/api/screenshot", async (req, res) => {
  const { url, fullPage } = req.query;

  if (!url) {
    return res.status(400).json({ error: "Missing required query parameter: url" });
  }

  let targetUrl;
  try {
    targetUrl = new URL(url);
  } catch (err) {
    return res.status(400).json({ error: "Invalid URL provided" });
  }

  const captureFullPage = fullPage !== "false";
  let browser;

  try {
    console.log(`[screenshot] Launching browser instance...`);
    browser = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",     // Forces Chrome to utilize disk space instead of limited shared memory
        "--disable-gpu-sandbox",
        "--use-gl=swiftshader",        // Stable CPU-bound software WebGL engine
        "--enable-webgl",
        "--ignore-gpu-blocklist",
        "--js-flags=--max-old-space-size=300", // Strictly limits browser V8 heap to trigger aggressive GC
        "--disable-extensions",
        "--mute-audio"
      ],
    });

    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1, // Keeps pixel density normal to prevent RAM multiplication
    });

    const page = await context.newPage();

    console.log(`[screenshot] Navigating to ${targetUrl.href}`);
    await page.goto(targetUrl.href, {
      waitUntil: "networkidle",
      timeout: NAV_TIMEOUT_MS,
    });

    console.log(`[screenshot] Waiting ${SETTLE_DELAY_MS}ms for 3D map assets to settle...`);
    await page.waitForTimeout(SETTLE_DELAY_MS);

    console.log("[screenshot] Capturing visual buffer...");
    const buffer = await page.screenshot({
      type: "png",
      fullPage: captureFullPage,
    });

    res.set("Content-Type", "image/png");
    return res.send(buffer);
  } catch (err) {
    console.error("[screenshot] Caught Error:", err);
    return res.status(500).json({
      error: "Failed to capture screenshot",
      details: err.message,
    });
  } finally {
    if (browser) {
      await browser.close();
      console.log("[screenshot] Browser process closed cleanly.");
    }
  }
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`Playwright screenshot service listening on port ${PORT}`);
});
