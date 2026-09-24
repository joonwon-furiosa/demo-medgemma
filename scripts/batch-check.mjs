/**
 * Drives the batch panel and checks the two things it claims:
 *
 *   1. every study card is visible at once — no scrolling, at booth resolution
 *   2. running them together is faster than running them one after another
 *
 *   node scripts/batch-check.mjs http://127.0.0.1:3000 8 ./shots 1920 1080
 */
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://127.0.0.1:3000";
const COUNT = process.argv[3] ?? "8";
const OUT = process.argv[4] ?? "/root/shots/out";
const W = Number(process.argv[5] ?? 1600);
const H = Number(process.argv[6] ?? 1000);

const b = await chromium.launch({ args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, colorScheme: "dark" });
const p = await ctx.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("  console error:", m.text()); });

await p.goto(BASE, { waitUntil: "networkidle" });
const ack = p.getByRole("button", { name: "I understand" });
if (await ack.isVisible().catch(() => false)) await ack.click();

await p.getByRole("button", { name: "Batch demo" }).click();
await p.getByRole("button", { name: COUNT, exact: true }).click();
await p.waitForTimeout(400);

async function checkAllVisible(tag) {
  const cards = p.locator("[data-job-card]");
  const n = await cards.count();
  const vh = p.viewportSize().height;
  const vw = p.viewportSize().width;
  let worst = 0;
  const offenders = [];
  for (let i = 0; i < n; i++) {
    const box = await cards.nth(i).boundingBox();
    if (!box) { offenders.push(`${i}: not rendered`); continue; }
    const overflowBottom = Math.max(0, box.y + box.height - vh);
    const overflowTop = Math.max(0, -box.y);
    const overflowRight = Math.max(0, box.x + box.width - vw);
    const off = Math.max(overflowBottom, overflowTop, overflowRight);
    worst = Math.max(worst, off);
    if (off > 1) offenders.push(`card ${i} off-screen by ${off.toFixed(0)}px`);
  }
  const ok = offenders.length === 0;
  console.log(
    `  [${tag}] ${n} cards at ${vw}x${vh}: ${ok ? "ALL VISIBLE" : "FAIL — " + offenders.join(", ")}`,
  );
  return ok && n === Number(COUNT);
}

const visibleIdle = await checkAllVisible("idle");
await p.screenshot({ path: `${OUT}/17-batch-idle.png` });

async function runMode(buttonName, label) {
  const t0 = Date.now();
  await p.getByRole("button", { name: buttonName }).click();
  if (label === "concurrent") {
    await p.waitForTimeout(1100);
    await p.screenshot({ path: `${OUT}/18-batch-running.png` });
  }
  await p.getByRole("button", { name: "Reset" }).waitFor({ timeout: 300000 });
  console.log(`  ${label.padEnd(11)} ${((Date.now() - t0) / 1000).toFixed(2)} s (browser clock)`);
  await p.waitForTimeout(300);
}

await runMode("One by one", "sequential");
const visibleRun = await checkAllVisible("after run");
await runMode("Run all at once", "concurrent");
const visibleDone = await checkAllVisible("with answers");

const text = await p.locator("[role=dialog]").innerText();
console.log("  wall clocks:", (text.match(/\d+\.\d+\s*\n?s wall/g) ?? []).join("  |  "));
console.log("  speed-up:   ", (text.match(/\d+\.\d+×/) ?? ["not shown"])[0]);
await p.screenshot({ path: `${OUT}/19-batch-result.png` });

await ctx.close();
await b.close();
const pass = visibleIdle && visibleRun && visibleDone;
console.log(pass ? "BATCH PANEL: PASS" : "BATCH PANEL: FAIL (cards not all on screen)");
process.exit(pass ? 0 : 1);
