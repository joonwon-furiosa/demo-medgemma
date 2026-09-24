import { chromium } from "playwright";
// A synthetic camera: Chromium generates a moving test pattern, so getUserMedia,
// the preview, the shutter and the capture -> resize -> send path all run for real.
const b = await chromium.launch({
  args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});
const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 }, permissions: ["camera"] });
const p = await ctx.newPage();
p.on("console", (m) => { if (m.type() === "error") console.log("  console error:", m.text()); });
await p.goto("http://127.0.0.1:3000", { waitUntil: "networkidle" });
const ack = p.getByRole("button", { name: "I understand" });
if (await ack.isVisible().catch(() => false)) await ack.click();
await p.getByRole("tab", { name: "Camera" }).click();
await p.getByRole("button", { name: "Start camera" }).click();
await p.waitForTimeout(2500);
await p.screenshot({ path: "/root/shots/out/14-camera-live.png" });
console.log("  camera preview rendered");
await p.getByRole("button", { name: "Capture" }).click();
// The Crop control only exists once a captured image is in the preview pane.
await p.getByRole("button", { name: "Crop" }).waitFor({ timeout: 15000 });
console.log("  frame captured and moved into the preview");
await p.screenshot({ path: "/root/shots/out/15-camera-captured.png" });
await p.getByPlaceholder(/Ask about the image/).fill("What do you see in this image? One sentence.");
await p.keyboard.press("Enter");
await p.getByRole("button", { name: "Regenerate" }).waitFor({ timeout: 120000 });
const answer = await p.locator(".prose-medical").last().textContent();
console.log("  answer:", (answer || "").trim().slice(0, 130));
await p.screenshot({ path: "/root/shots/out/16-camera-answer.png" });
await ctx.close();
await b.close();
console.log("WEBCAM PATH: PASS");
