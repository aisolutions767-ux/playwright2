import express from "express";
import { chromium } from "playwright";

const app = express();
const PORT = process.env.PORT || 3000;

// Tunable constants — highly optimized for memory footprint in server containers
const NAV_TIMEOUT_MS = 60000;  // Max time to wait for page navigation
const SETTLE_DELAY_MS = 15000; // Safely brought down from 20s to prevent excessive cache bloat
const VIEWPORT = { width: 1280, height: 720 }; // Standard HD layout (drastically reduces RAM usage)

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

  const captureFullPage = fullPage !== \"false\";
  let browser;

  try {
    console.log(`[screenshot] Launching browser instance...`);
    browser = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",     // CRITICAL: Forces Chrome to use disk instead of small shared memory
        "--disable-gpu-sandbox",
        "--use-gl=swiftshader",        // Enable stable software WebGL rendering
        "--enable-webgl",
        "--ignore-gpu-blocklist",
        "--js-flags=--max-old-space-size=400", // CRITICAL: Restricts V8 engine heap size to trigger early GC
        "--disable-extensions",
        "--disable-default-apps",
        "--disable-component-extensions-with-background-pages",
        "--mute-audio"
      ]
    });

    // Create a strict isolated context with targeted dimensions
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1 // Ensures standard crispness without multiplying RAM allocations
    });

    const page = await context.newPage();

    console.log(`[screenshot] Navigating to ${targetUrl.href}`);
    await page.goto(targetUrl.href, {
      waitUntil: "networkidle",
      timeout: NAV_TIMEOUT_MS,
    });

    console.log(`[screenshot] Waiting ${SETTLE_DELAY_MS}ms for WebGL layer/3D tiles to settle...`);
    await page.waitForTimeout(SETTLE_DELAY_MS);

    console.log("[screenshot] Capturing snapshot buffer...");
    const buffer = await page.screenshot({
      type: "png",
      fullPage: captureFullPage,
    });

    res.set("Content-Type", "image/png");
    return res.send(buffer);

  } catch (err) {
    console.error("[screenshot] Execution Error:", err);
    return res.status(500).json({
      error: "Failed to capture screenshot",
      details: err.message,
    });
  } finally {
    if (browser) {
      await browser.close();
      console.log("[screenshot] Browser closed cleanly.");
    }
  }
});

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`[service] Screenshot microservice active on port ${PORT}`);
});
