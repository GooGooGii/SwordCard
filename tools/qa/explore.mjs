// 場景探索 QA：新遊戲 → 序章餘杭客棧探索。截圖：開場後的場景、點鎖住的主線（提示）、看過兩處後、主線解鎖；
// 之後自動把序章三個探索場景走完，記錄每個場景點了什麼、銅錢與錯誤。
// 先 npm run dev，再 node tools/qa/explore.mjs [輸出資料夾] [寬x高]
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [outDir = "capture_out/explore", size = "1280x720"] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 1000 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.addInitScript(() => {
  localStorage.setItem("xiaoyao.settings", JSON.stringify({ animSpeed: 0, textSpeed: 0, partyStyle: "2d", artVersion: 2 }));
  for (const k of ["xiaoyao.save.0", "xiaoyao.save.1", "xiaoyao.save.2"]) localStorage.removeItem(k);
});
await page.goto("http://localhost:5173/");
await page.locator(".new-story").click();
await page.locator(".slot").first().click();
await page.locator(".game-root").waitFor();

const advanceStory = async () => {
  for (let i = 0; i < 80 && (await page.locator(".story").count()); i++) {
    const choice = page.locator(".story-choice-btn");
    if (await choice.count()) await choice.first().click();
    else await page.locator(".story").click({ position: { x: width / 2, y: height * 0.4 } });
    await page.waitForTimeout(60);
  }
};
const shot = (name) => page.screenshot({ path: join(outDir, `${name}.png`) });
const report = { scenes: [], errors };

// 標題卡 → 地圖 → 餘杭客棧
await page.locator(".chapter-intro").click();
await page.locator(".map-node.open").first().click();
await advanceStory();
await page.locator(".explore").waitFor();
await page.waitForTimeout(400);
await shot("1_inn_start");
await page.locator(".spot-main").click();
await page.waitForTimeout(200);
await shot("2_locked_hint");
report.lockedHint = await page.locator(".explore-hint").innerText().catch(() => null);
for (const id of ["guests", "taoist"]) {
  await page.locator(`[data-spot="${id}"]`).click();
  await advanceStory();
  await page.locator(".explore").waitFor();
}
await page.waitForTimeout(300);
await shot("3_inn_unlocked");

// 自動走完序章（戰鬥用最單純的打法；遇到探索就點完再走主線）
let scene = null;
for (let step = 0; step < 600; step++) {
  if (await page.locator(".ending, .chapter-intro").count() && step > 5 && (await page.locator(".chapter-intro").count())) break;
  if (await page.locator(".explore").count()) {
    const title = await page.locator(".explore-title h1").innerText();
    if (title !== scene) {
      scene = title;
      report.scenes.push({ title, clicked: [] });
      await page.waitForTimeout(300);
      await shot(`scene_${report.scenes.length}`);
    }
    const side = page.locator(".spot:not(.seen):not(.locked):not(.spot-main)");
    const target = (await side.count()) ? side.first() : page.locator(".spot-main:not(.locked)").first();
    report.scenes.at(-1).clicked.push(await target.getAttribute("aria-label"));
    await target.click();
  } else if (await page.locator(".story").count()) await advanceStory();
  else if (await page.locator(".map").count()) await page.locator(".map-node.open").first().click();
  else if (await page.locator(".bt-tips button").count()) await page.locator(".bt-tips button").click();
  else if (await page.locator(".bt-result button").count()) await page.locator(".bt-result button").click();
  else if (await page.locator(".bt").count()) {
    const card = page.locator(".bt-card:not(.unaffordable)").first();
    if (await card.count()) {
      await card.click();
      const zone = page.locator(".drop-zone.active, .bt-field.active").first();
      if (await zone.count()) await zone.click({ force: true }).catch(() => {});
      else await card.click().catch(() => {});
    } else if (await page.locator(".bt-end").isEnabled().catch(() => false)) await page.locator(".bt-end").click();
  } else if (await page.locator(".rw").count()) {
    const groups = page.locator(".rw-group");
    for (let g = 0; g < (await groups.count()); g++) await groups.nth(g).locator(".rw-card").first().click();
    await page.locator(".rw-confirm").click();
  } else if (await page.locator(".lost").count()) await page.locator(".lost-actions button").last().click();
  else if (await page.locator(".inn").count()) await page.locator(".inn-leave").click();
  await page.waitForTimeout(80);
}
report.coins = await page.evaluate(() => JSON.parse(localStorage.getItem("xiaoyao.save.0") ?? "null")?.run?.coins ?? null);
writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ scenes: report.scenes.map((s) => `${s.title}:${s.clicked.length}`), lockedHint: report.lockedHint, errors: errors.length }));
await browser.close();
