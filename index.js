import express from "express";
import { chromium } from "playwright";

const app = express();
const PORT = process.env.PORT || 3000;

// Tunable constants — Optimized to eliminate Out-Of-Memory Tab Crashes
const NAV_TIMEOUT_MS = 60000; // Max time to wait for page navigation / networkidle
const SETTLE_DELAY_MS = 8000;  // Reduced from 20s to 8s to prevent software rendering memory bloat
const VIEWPORT = { width: 1280, height: 720 }; // Optimized HD resolution (drastically lowers RAM footprint)

/**
 * GET /api/screenshot?url=<target>&fullPage=<true|false>&settle=<ms>
 *
 * Captures a PNG screenshot of the given URL using headless Chromium.
 */
app.get("/api/screenshot", async (req, res) => {
  const { url, fullPage, settle } = req.query;

  if (!url) {
    return res.status(400).json({ error: "Missing required query parameter: url" });
  }

  let targetUrl;
  try {
    targetUrl = new URL(url);
  } catch (err) {
    return res.status(400).json({ error: "Invalid URL provided" });
  }

  // CRITICAL FIX: Default fullPage to false. 
  // Stitching a 3D scroll layer causes rapid memory exhaustion.
  const captureFullPage = fullPage === "true";
  
  // Allow dynamic settle overrides if an n8n node occasionally needs more time
  const dynamicSettleMs = settle ? parseInt(settle, 10) : SETTLE_DELAY_MS;

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage", // Force disk memory over restrictive container shared memory bounds
        "--disable-gpu-sandbox",
        "--use-gl=swiftshader",    // Software WebGL renderer
        "--enable-webgl",
        "--ignore-gpu-blocklist",
        "--disable-audio-output",   // Disable overhead audio background threads
        "--disable-speech-api",     // Shut down speech engine structures
        '--js-flags="--max-old-space-size=512"', // Force aggressive V8 engine garbage collection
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

    // Lower settle window stops the browser tab from accumulating unsafe memory levels
    console.log(`[screenshot] Waiting ${dynamicSettleMs}ms for dynamic content to settle...`);
    await page.waitForTimeout(dynamicSettleMs);

    console.log("[screenshot] Capturing screenshot...");
    const buffer = await page.screenshot({
      type: "png",
      fullPage: captureFullPage,
      timeout: 30000,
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
