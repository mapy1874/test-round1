import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const base = process.env.DEALFLOW_TEST_URL ?? "http://localhost:80";
const browser = await chromium.launch({ executablePath: "/repl/tools/bin/chromium", args: ["--no-sandbox"], headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", e => errors.push(e.message));
await mkdir("generated-artifacts/dealflow", { recursive: true });
let session;
try {
  await page.goto(base);
  await page.getByTestId("button-explore-demo").click();
  await page.getByTestId("text-workspace-name").waitFor();
  await page.getByTestId("text-open-value").waitFor();
  session = await page.evaluate(() => fetch("/api/auth/session").then(r => r.json()));
  assert.equal(session.demo, true);
  assert.equal(session.workspace.name, "Acme Sales");
  await page.screenshot({ path: "generated-artifacts/dealflow/dashboard.png", fullPage: true });
  await page.getByTestId("link-nav-companies").click();
  await page.getByTestId("button-add-company").click();
  await page.getByTestId("input-name").fill("Browser smoke company");
  await page.getByTestId("input-website").fill("https://smoke.example");
  await page.getByTestId("button-save").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("link", { name: /Browser smoke company/ }).click();
  await page.getByTestId("text-company-name").waitFor();
  await page.getByTestId("button-add-company-contact").click();
  await page.getByTestId("input-name").fill("Browser smoke contact");
  await page.getByTestId("input-email").fill("browser@smoke.example");
  await page.getByTestId("button-save").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.locator('[data-testid^="row-company-contact-"]').filter({hasText:"Browser smoke contact"}).waitFor();
  await page.getByTestId("button-add-company-deal").click();
  await page.getByTestId("input-title").fill("Browser smoke deal");
  await page.getByTestId("input-value").fill("4250");
  await page.getByTestId("button-save").click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.locator('[data-testid^="row-company-deal-"]').filter({hasText:"Browser smoke deal"}).waitFor();
  await page.getByTestId("link-nav-pipeline").click();
  const pipeline = await page.evaluate(() => fetch("/api/pipeline").then(r => r.json()));
  const deal = pipeline.deals.find(d => d.title === "Browser smoke deal");
  assert.ok(deal);
  const target = pipeline.stages.find(s => s.name === "Qualified");
  const card = page.getByTestId(`card-deal-${deal.id}`);
  const column = page.getByTestId(`column-stage-${target.id}`);
  await card.dragTo(column, { targetPosition: { x: 70, y: 80 } });
  await page.waitForFunction(({ id, stage }) => fetch("/api/pipeline").then(r => r.json()).then(p => p.deals.some(d => d.id === id && d.stageId === stage)), { id: deal.id, stage: target.id });
  await page.reload();
  await page.getByTestId(`column-stage-${target.id}`).getByTestId(`card-deal-${deal.id}`).waitFor();
  // A failed save must restore the visual board, not pretend success.
  const third = pipeline.stages.find(s => s.name === "Proposal");
  await page.route(`**/api/deals/${deal.id}/move`, route => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Conflict: the deal was updated by a teammate." }) }));
  await page.getByTestId(`card-deal-${deal.id}`).dragTo(page.getByTestId(`column-stage-${third.id}`), { targetPosition: { x: 70, y: 80 } });
  await page.getByText("Someone else moved this deal", { exact: true }).waitFor();
  await page.getByTestId(`column-stage-${target.id}`).getByTestId(`card-deal-${deal.id}`).waitFor();
  await page.unroute(`**/api/deals/${deal.id}/move`);
  await page.screenshot({ path: "generated-artifacts/dealflow/pipeline.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("link-mnav-companies").click();
  await page.getByTestId("input-search").waitFor();
  await page.screenshot({ path: "generated-artifacts/dealflow/mobile.png", fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "Mobile page must fit viewport");
  assert.deepEqual(errors, []);
  console.log("PASS: demo, company/contact/deal creation, persisted drag move, conflict rollback, mobile layout, no page errors.");
} finally {
  if (session) {
    await page.evaluate(async ({ name, csrf }) => {
      await fetch("/api/workspace", { method: "DELETE", headers: { "Content-Type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify({ confirmation: name }) });
    }, { name: session.workspace.name, csrf: session.csrfToken }).catch(() => {});
  }
  await browser.close();
}
