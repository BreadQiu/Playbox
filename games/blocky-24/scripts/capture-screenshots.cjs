const { mkdirSync } = require("node:fs");
const { chromium } = require("playwright");

const outputDir = "test-results/screenshots";

function cardAt(page, slot) {
  return page.locator(`[data-card-index="${slot}"]`);
}

async function selectOperator(page, source, operator) {
  await cardAt(page, source).tap();
  await page.locator(`[data-source-index="${source}"][data-operator="${operator}"]`).tap();
}

async function merge(page, source, target, operator) {
  await selectOperator(page, source, operator);
  await cardAt(page, target).tap();
}

async function main() {
  mkdirSync(outputDir, { recursive: true });
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("http://127.0.0.1:4173/?puzzle=6,2,8,4");
  await selectOperator(page, 0, "-");
  await page.screenshot({
    path: `${outputDir}/operator-selected-phone.png`,
    animations: "disabled",
  });
  await cardAt(page, 1).tap();
  await page.screenshot({
    path: `${outputDir}/merged-phone.png`,
    fullPage: true,
  });

  await page.goto("http://127.0.0.1:4173/?puzzle=6,6,6,6");
  await merge(page, 0, 1, "×");
  await merge(page, 2, 3, "+");
  await merge(page, 1, 3, "-");
  await page.screenshot({
    path: `${outputDir}/victory-phone.png`,
    fullPage: true,
  });

  await page.goto("http://127.0.0.1:4173/?puzzle=1,1,1,1");
  await merge(page, 0, 1, "+");
  await merge(page, 2, 3, "+");
  await merge(page, 1, 3, "+");
  await page.screenshot({
    path: `${outputDir}/failure-phone.png`,
    fullPage: true,
  });

  console.log(
    JSON.stringify({
      errors,
      state: await page.evaluate(() => window.render_game_to_text()),
    }),
  );
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
