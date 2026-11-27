import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:8787";
const PW = process.env.MTC_PASSWORD ?? "foundry123";
const OUT = process.env.OUT_DIR ?? ".";
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const results = [];
const check = (n, ok, d = "") => {
  results.push({ n, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? ` — ${d}` : ""}`);
};

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 } });
const page = await ctx.newPage();

await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
await page.waitForURL(/\/login\/?/);
await page.locator('input[type="password"]').fill(PW);
await page.locator('button:has-text("Sign in")').click();
await page.waitForSelector('a:has-text("New Certificate")', { timeout: 20000 });

await page.goto(`${BASE}/certificates/new/`, { waitUntil: "networkidle" });
await page.waitForSelector(".mtc-sheet");

const part = await page.locator('label:has-text("Part Description") input').first().inputValue();
check("part description defaults to Cast Iron", part === "Cast Iron", part);
check("sheet prints the part name", (await page.locator(".mtc-metastrip").innerText()).includes("Cast Iron"), await page.locator(".mtc-metastrip").innerText());

await page.locator('label:has-text("To M/s (customer)") input').fill("NABHITHA ENGINEERING PVT LTD");
await page.locator('label:has-text("Customer Address") textarea').fill("NO-15 & 16, Unnamed Road, Alivelu Mangamma Poultry Farm, Telangana-501510");
await page.locator('label:has-text("Control Unit No. (Heat No.)") input').fill("227 L 26");
await page.locator('label:has-text("Quantity (tonnes)") input').fill("0.260");
await page.locator('label:has-text("Tensile Test") input').fill("238.2 N/mm²");
await page.locator('label:has-text("Hardness") input').fill("187 BHN");
await page.waitForTimeout(600);

const info = await page.evaluate(() => {
  const sheet = document.querySelector(".mtc-sheet");
  const title = document.querySelector(".mtc-title-main")?.textContent ?? "";
  const isi = document.querySelector(".mtc-isi")?.textContent ?? "";
  const para = document.querySelector(".mtc-cert-para")?.textContent ?? "";
  const scale = document.querySelector(".mtc-body")?.getAttribute("data-scale") ?? "";
  const imgs = [...document.querySelectorAll(".mtc-sign-img")].map((img) => {
    const r = img.getBoundingClientRect();
    const sign = img.closest(".mtc-sign").getBoundingClientRect();
    return { w: img.naturalWidth, h: img.naturalHeight, imgBottom: r.bottom, lineTop: sign.top, imgTop: r.top, signLeft: sign.left, imgLeft: r.left, imgRight: r.right, signRight: sign.right };
  });
  return { title, isi, para, scale, imgs, sheetBottom: sheet.getBoundingClientRect().bottom };
});

check("title matches the house certificate", info.title.trim() === "MATERIAL TEST CERTIFICATE AS PER IS 210-3.1", info.title.trim());
check("header box shows ISO 9001 + certificate number", info.isi.includes("ISO 9001:2015") && info.isi.includes("99 100 22638"), info.isi.replace(/\s+/g, " ").trim());
check("paragraph cites ISO, not CM/L", info.para.includes("ISO 9001:2015") && !info.para.includes("CM/L"), "");
check("two signature images rendered", info.imgs.length === 2 && info.imgs.every((i) => i.w > 0), JSON.stringify(info.imgs.map((i) => `${i.w}x${i.h}`)));
check("signatures sit above the line and inside the sheet", info.imgs.every((i) => i.imgBottom <= i.lineTop + 0.5 && i.imgTop > 0 && i.imgRight <= i.signRight + 0.5), "");
check("sheet still fits at full size", Number(info.scale) >= 0.95, `scale ${info.scale}`);

await page.locator('button:has-text("Save")').first().click();
await page.waitForURL(/\/certificates\/view\/\?id=/, { timeout: 20000 });

const stored = await page.evaluate(async () => {
  const r = await fetch("/api/certificates");
  const j = await r.json();
  return j.certificates?.[0] ?? null;
});
check("saved certificate carries ISO mode + signatures", stored?.data?.issuer?.certMode === "ISO" && stored?.data?.footer?.preparedSignature === true, stored?.data?.issuer?.certMode);

const print = await ctx.newPage();
await print.setViewportSize({ width: 1122, height: 794 });
await print.addInitScript(() => {
  // The print route opens the browser dialog itself; suppress it so headless
  // Chrome can produce the PDF for measuring.
  window.print = () => {};
});
await print.goto(`${BASE}/login/`, { waitUntil: "networkidle" });
await print.evaluate((p) => localStorage.setItem("mtc:print", JSON.stringify(p)), {
  data: stored.data,
  certificateNo: stored.certificate_no,
});
await print.goto(`${BASE}/certificates/print/`, { waitUntil: "networkidle" });
await print.waitForSelector(".mtc-sheet");
await print.waitForTimeout(800);
await print.locator(".mtc-sheet").screenshot({ path: path.join(OUT, "mtc-sheet-new.png") });

const pdf = await print.pdf({ format: "A4", landscape: true, printBackground: true, preferCSSPageSize: true, margin: { top: "0", right: "0", bottom: "0", left: "0" } });
fs.writeFileSync(path.join(OUT, "mtc-print-new.pdf"), pdf);
const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
check("still exactly one A4 landscape page", pages === 1, `${pages} page(s)`);

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
