/**
 * Drives a real Chromium against a running demo and writes the screenshots the
 * README refers to. Run it after `npm start`:
 *
 *   NODE_PATH=/root/shots/node_modules node scripts/screenshots.mjs http://127.0.0.1:3000 ./shots
 *
 * The camera shot is taken with permission denied on purpose — the empty state
 * a visitor sees when the booth laptop has no webcam is part of what has to look
 * finished.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const BASE = process.argv[2] ?? "http://127.0.0.1:3000";
const OUT = process.argv[3] ?? "./shots";
const MOCK = process.argv[4];
const DEAD = process.argv[5];

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--no-sandbox"] });

async function page(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: "dark", ...opts });
  const p = await ctx.newPage();
  return { ctx, p };
}

async function dismiss(p) {
  const btn = p.getByRole("button", { name: "I understand" });
  if (await btn.isVisible().catch(() => false)) await btn.click();
  await p.waitForTimeout(400);
}

const shots = [];
async function shot(p, name, label) {
  await p.screenshot({ path: `${OUT}/${name}.png` });
  shots.push(`${name}.png — ${label}`);
  console.log(`  ${name}.png  ${label}`);
}

// --- desktop -----------------------------------------------------------------
{
  const { ctx, p } = await page({ width: 1600, height: 1000 });
  await p.goto(BASE, { waitUntil: "networkidle" });
  await shot(p, "01-disclaimer", "first-run disclaimer modal");
  await dismiss(p);
  // Let the telemetry track accumulate bars before it is photographed — an
  // empty chart in a screenshot reads as a broken chart.
  await p.waitForTimeout(9000);
  await shot(p, "02-empty", "empty state, sample gallery, live card telemetry");

  await p.getByRole("button", { name: "Chest radiograph" }).click();
  await p.waitForTimeout(1200);
  await shot(p, "03-image-loaded", "sample loaded, radiology preset selected");

  await p.getByRole("button", { name: /Write a structured report/ }).click();
  await p.waitForTimeout(700);
  await shot(p, "04-streaming", "answer streaming, metrics counting up, power rising");
  await p.waitForSelector("text=Regenerate", { timeout: 120000 });
  await p.waitForTimeout(400);
  await shot(p, "05-answer", "completed report with final metrics");

  await p.getByPlaceholder(/Ask about the image/).fill("In one sentence: is the heart size normal?");
  await p.keyboard.press("Enter");
  await p.waitForTimeout(2500);
  await shot(p, "06-followup", "multi-turn follow-up on the same image");

  await ctx.close();
}

// --- camera tab (permission denied on purpose) --------------------------------
{
  const { ctx, p } = await page({ width: 1600, height: 1000 });
  await p.goto(BASE, { waitUntil: "networkidle" });
  await dismiss(p);
  await p.getByRole("tab", { name: "Camera" }).click();
  await p.getByRole("button", { name: "Start camera" }).click();
  await p.waitForTimeout(2500);
  await shot(p, "07-camera-denied", "camera tab with no device / permission refused");
  await ctx.close();
}

// --- mobile ------------------------------------------------------------------
{
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await p.goto(BASE, { waitUntil: "networkidle" });
  await dismiss(p);
  await shot(p, "08-mobile-empty", "390 px width, stacked layout");
  await p.getByRole("button", { name: "Chest radiograph" }).click();
  await p.waitForTimeout(1500);
  await shot(p, "09-mobile-image", "mobile with a study loaded");
  await ctx.close();
}

// --- kiosk -------------------------------------------------------------------
{
  const { ctx, p } = await page({ width: 1920, height: 1080 });
  await p.goto(`${BASE}/?kiosk=1`, { waitUntil: "networkidle" });
  await shot(p, "10-kiosk-disclaimer", "kiosk mode always shows the notice");
  await dismiss(p);
  await shot(p, "11-kiosk", "kiosk mode at 1920x1080");
  await ctx.close();
}

// --- mock and offline --------------------------------------------------------
if (MOCK) {
  const { ctx, p } = await page({ width: 1600, height: 1000 });
  await p.goto(MOCK, { waitUntil: "networkidle" });
  await dismiss(p);
  await p.getByRole("button", { name: "Chest radiograph" }).click();
  await p.waitForTimeout(1200);
  await p.getByRole("button", { name: /Write a structured report/ }).click();
  await p.waitForTimeout(1400);
  await shot(p, "12-mock", "MOCK_MODE badge and scripted stream");
  await ctx.close();
}

if (DEAD) {
  const { ctx, p } = await page({ width: 1600, height: 1000 });
  await p.goto(DEAD, { waitUntil: "networkidle" });
  await dismiss(p);
  await p.getByRole("button", { name: "Chest radiograph" }).click();
  await p.waitForTimeout(1200);
  await p.getByRole("button", { name: /Write a structured report/ }).click();
  await p.waitForTimeout(3000);
  await shot(p, "13-offline-error", "inference server unreachable: badge red, error card with retry");
  await ctx.close();
}

await browser.close();
console.log("\n" + shots.length + " screenshots written to " + OUT);
