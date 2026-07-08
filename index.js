import express from "express";
import { chromium } from "playwright";

const app = express();
const PORT = process.env.PORT || 3000;

// Tunable constants — adjust here if you need to tweak behavior
// without hunting through the route handler.
const NAV_TIMEOUT_MS = 60000; // Max time to wait for page navigation / networkidle
const SETTLE_DELAY_MS = 20000; // Mandatory settle time for WebGL/map tiles/animations
const VIEWPORT = { width: 1920, height: 1080 }; // Standard desktop resolution

/**
 * GET /api/screenshot?url=<target>&fullPage=<true|false>
 *
 * Captures a PNG screenshot of the given URL using headless Chromium,
 * with extra settle time built in for heavy, dynamic pages (CesiumJS,
 * WebGL dashboards, animated canvases, etc.) that render progressively
 * after the initial network-idle event.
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

  // fullPage defaults to true unless explicitly set to "false"
  const captureFullPage = fullPage !== "false";

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu-sandbox",
        "--use-gl=swiftshader", // software WebGL rendering, important in headless/container environments
        "--enable-webgl",
        "--ignore-gpu-blocklist",
      ],
    });

    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
    });

    const page = await context.newPage();

    console.log(`[screenshot] Navigating to ${targetUrl.href}`);
    await page.goto(targetUrl.href, {
      waitUntil: "networkidle",
      timeout: NAV_TIMEOUT_MS,
    });

    // CRITICAL STEP: give heavy 3D/WebGL/map content time to finish
    // rendering after the network has gone idle. Network idle only tells
    // us requests have stopped — it says nothing about whether canvas
    // layers, tile pyramids, or shader-based animations have settled.
    console.log(`[screenshot] Waiting ${SETTLE_DELAY_MS}ms for dynamic content to settle...`);
    await page.waitForTimeout(SETTLE_DELAY_MS);

    console.log("[screenshot] Capturing screenshot...");
    const buffer = await page.screenshot({
      type: "png",
      fullPage: captureFullPage,
    });

    res.set("Content-Type", "image/png");
    return res.send(buffer);
  } catch (err) {
    console.error("[screenshot] Error:", err);
    return res.status(500).json({
      error: "Failed to capture screenshot",
      details: err.message,
    });
  } finally {
    // Guarantee the browser is closed every time, success or failure,
    // to prevent memory leaks accumulating on Railway.
    if (browser) {
      await browser.close();
      console.log("[screenshot] Browser closed.");
    }
  }
});

// Simple health check for Railway
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`Playwright screenshot service listening on port ${PORT}`);
});
