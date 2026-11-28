import { expect, test, type Locator, type Page } from "@playwright/test";

function cardAt(page: Page, index: number) {
  return page.locator(`[data-card-index="${index}"]`);
}

function operatorAt(page: Page, index: number, operator: string) {
  return page.locator(`[data-source-index="${index}"][data-operator="${operator}"]`);
}

async function mergeWithClick(page: Page, sourceIndex: number, targetIndex: number, operator: string) {
  await cardAt(page, sourceIndex).hover();
  await operatorAt(page, sourceIndex, operator).click();
  await cardAt(page, targetIndex).click();
}

async function enableUnsolvableSetting(page: Page) {
  await page.getByRole("button", { name: "设置" }).click();
  await page
    .getByRole("checkbox", { name: "允许出现无解题目" })
    .check({ force: true });
  await page.getByRole("button", { name: "应用并换题" }).click();
}

async function dismissTutorial(page: Page) {
  const closeButton = page.getByRole("button", { name: "关闭帮助" });
  await closeButton.waitFor({ state: "visible" });
  await closeButton.click();
}

async function shadowColor(locator: Locator): Promise<string | null> {
  return locator.evaluate((element) => {
    const shadow = getComputedStyle(element).boxShadow;
    return shadow.match(/rgba?\([^)]+\)/)?.[0] ?? null;
  });
}

test("comedy is the default sound for the regular game entry", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  await expect(page).toHaveTitle("Blocky 24");

  const state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({
    style: "comedy",
    muted: false,
    lastCue: null,
  });
});

test("tactile audio preview is available from its own URL", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4&sound=tactile");
  await expect(page).toHaveTitle("Blocky 24");

  let state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({
    style: "tactile",
    muted: false,
    lastCue: null,
  });
  await expect(page.getByRole("button", { name: "静音" })).toBeVisible();
  await mergeWithClick(page, 0, 1, "+");
  state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({
    style: "tactile",
    supported: true,
    lastCue: "merge",
  });
  await expect
    .poll(async () => {
      const current = await page.evaluate(() =>
        JSON.parse(window.render_game_to_text()),
      );
      return current.audio.contextState;
    })
    .toBe("running");
});

test("comedy audio preview is available from its own URL", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4&sound=comedy");
  await expect(page).toHaveTitle("Blocky 24");

  let state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({
    style: "comedy",
    muted: false,
    lastCue: null,
  });
  await page.getByRole("button", { name: "提示" }).click();
  state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({
    style: "comedy",
    lastCue: "hint",
  });
});

test("audio mute persists without changing the selected sound style", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4&sound=comedy");
  await page.getByRole("button", { name: "静音" }).click();

  await expect(page.getByRole("button", { name: "开启音效" })).toBeVisible();
  let state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio).toMatchObject({ style: "comedy", muted: true });

  await page.reload();
  state = await page.evaluate(() => JSON.parse(window.render_game_to_text()));
  expect(state.audio).toMatchObject({ style: "comedy", muted: true });
});

test("comedy solution check plays success for no solution and failure for solvable", async ({
  page,
}) => {
  await page.goto(
    "/?puzzle=6,2,8,4&sound=comedy&allowUnsolvable=1",
  );
  await page.locator('[data-action="solution"]').click();

  let state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio.lastCue).toBe("check-fail");
  await expect(page.locator(".game-frame")).toHaveClass(/is-guess-wrong/);

  await page.goto(
    "/?puzzle=1,1,1,1&sound=comedy&allowUnsolvable=1",
  );
  await page.locator('[data-action="solution"]').click();
  state = await page.evaluate(() => JSON.parse(window.render_game_to_text()));
  expect(state.audio.lastCue).toBe("check-success");
});

test("retry keeps a revealed solvable or unsolvable status", async ({
  page,
}) => {
  await page.goto(
    "/?puzzle=6,2,8,4&sound=tactile&allowUnsolvable=1",
  );
  let solution = page.locator('[data-action="solution"]');
  await solution.click();
  await expect(solution).toHaveText("此题有解");
  await page.getByRole("button", { name: "重来本题" }).click();
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();

  await page.goto(
    "/?puzzle=1,1,1,1&sound=tactile&allowUnsolvable=1",
  );
  solution = page.locator('[data-action="solution"]');
  await solution.click();
  await expect(solution).toHaveText("此题无解");
  await expect(page.getByRole("button", { name: "下一题" })).toBeVisible();
  await page.getByRole("button", { name: "重来本题" }).click();
  await expect(solution).toHaveText("此题无解");
  await expect(solution).toBeDisabled();
  await expect(page.getByRole("button", { name: "下一题" })).toBeVisible();
  const state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.timer.running).toBe(false);
});

test("opens the animated tutorial before a playable board", async ({ page }) => {
  await page.goto("/");

  const tutorial = page.getByRole("dialog", { name: "帮助" });
  await expect(tutorial).toBeVisible();
  await expect(tutorial.getByText("第一次来？")).toHaveCount(0);
  await expect(tutorial.locator(".tutorial-demo")).toBeVisible();
  await expect(tutorial.locator(".tutorial-goal")).toHaveCount(0);
  const summary = tutorial.locator(".tutorial-demo .help-summary");
  await expect(summary).toHaveText("用四张数字牌算出 24");
  await expect(tutorial.locator(".tutorial-caption")).toHaveCount(0);
  await expect(tutorial.locator(".tutorial-source")).toHaveText("4");
  await expect(tutorial.locator(".tutorial-operator")).toHaveText("×");
  await expect(tutorial.locator(".tutorial-target")).toHaveText("6");
  await expect(tutorial.locator(".tutorial-result")).toHaveText("24");
  expect(
    await tutorial
      .locator(".tutorial-target")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(244, 91, 154)");
  expect(
    await tutorial
      .locator(".tutorial-result")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgb(36, 217, 125)");
  const features = tutorial.locator(".tutorial-feature");
  await expect(features).toHaveCount(3);
  const checkFeature = features.nth(2);
  await expect(features.nth(0).locator("strong")).toHaveText("提示");
  await expect(checkFeature.locator("strong")).toHaveText("无解");
  await expect(checkFeature.locator(":scope > span")).toHaveText("认为本题无解");
  await expect(checkFeature.locator(".feature-check-blue-label")).toHaveText(
    "无解",
  );
  await expect(checkFeature.locator(".feature-check-green-label")).toHaveText(
    "此题无解",
  );
  await expect(checkFeature.locator(".feature-check-result")).toHaveCount(0);
  for (const selector of [
    ".feature-hint-demo",
    ".feature-undo-demo",
    ".feature-check-demo",
  ]) {
    expect(
      await tutorial
        .locator(selector)
        .evaluate((element) => getComputedStyle(element).animationName),
    ).not.toBe("none");
  }
  const tutorialState = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(tutorialState.timer.running).toBe(true);

  await page.getByRole("button", { name: "关闭帮助" }).click();
  await expect(tutorial).toBeHidden();
  await expect(page.getByTestId("timer")).toHaveText(/^00:0[0-2]$/);
  await expect
    .poll(async () =>
      page.evaluate(
        () => JSON.parse(window.render_game_to_text()).timer.running,
      ),
    )
    .toBe(true);

  const audioButton = page.getByRole("button", { name: "静音" });
  const helpButton = page.getByRole("button", { name: "帮助" });
  const settingsButton = page.getByRole("button", { name: "设置" });
  const audioBox = await audioButton.boundingBox();
  const helpBox = await helpButton.boundingBox();
  const settingsBox = await settingsButton.boundingBox();
  if (!audioBox || !helpBox || !settingsBox) {
    throw new Error("Topbar controls are not visible");
  }
  expect(helpBox.x).toBeGreaterThan(audioBox.x);
  expect(settingsBox.x).toBeGreaterThan(helpBox.x);

  await helpButton.click();
  await expect(tutorial).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).timer.running,
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(tutorial).toBeHidden();
  await expect
    .poll(async () =>
      page.evaluate(
        () => JSON.parse(window.render_game_to_text()).timer.running,
      ),
    )
    .toBe(true);

  await expect(page.getByRole("heading", { name: "Blocky 24" })).toBeVisible();
  await expect(
    page.getByText("按住一张牌，拖到另一张牌旁边的运算符"),
  ).toHaveCount(0);
  await expect(page.getByTestId("timer")).toHaveText(/^00:0[0-2]$/);
  await expect(page.locator("[data-card-index]")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "撤销" })).toBeVisible();
  await expect(page.getByRole("button", { name: "提示" })).toBeVisible();
  await expect(page.locator('[data-action="solution"]')).toHaveText("此题有解");
  await expect(page.locator('[data-action="solution"]')).toBeDisabled();
  await expect(page.getByRole("button", { name: "重来本题" })).toBeVisible();
  await expect(page.getByRole("button", { name: "换一题" })).toBeVisible();
  const settingsBackground = await page
    .getByRole("button", { name: "设置" })
    .evaluate((button) => getComputedStyle(button).backgroundColor);
  expect(
    await page
      .getByRole("button", { name: "换一题" })
      .evaluate((button) => getComputedStyle(button).backgroundColor),
  ).toBe(settingsBackground);
  expect(
    await page
      .getByRole("button", { name: "重来本题" })
      .evaluate((button) => getComputedStyle(button).backgroundColor),
  ).toBe(settingsBackground);
  await expect(page.getByRole("button", { name: "设置" })).toBeVisible();
  await expect(page.getByRole("button", { name: /声音/ })).toHaveCount(0);
});

test("remembers the previous puzzle solution without persisting it", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,6,6,6");
  await expect(page.locator("[data-previous-solution]")).toBeHidden();

  await page.getByRole("button", { name: "换一题" }).click();
  await expect(page.locator("[data-previous-solution]")).toBeVisible();
  await expect(page.locator("[data-previous-solution]")).toHaveText(
    "上一题：6+6+6+6=24",
  );

  await page.getByRole("button", { name: "重来本题" }).click();
  await expect(page.locator("[data-previous-solution]")).toHaveText(
    "上一题：6+6+6+6=24",
  );

  await page.reload();
  await expect(page.locator("[data-previous-solution]")).toBeHidden();

  await page.goto("/?puzzle=1,1,1,1&allowUnsolvable=1");
  await page.getByRole("button", { name: "换一题" }).click();
  await expect(page.locator("[data-previous-solution]")).toHaveText(
    "上一题：1、1、1、1无解",
  );
});

test("undo and hint controls sit in the game panel", async ({ page }) => {
  await page.goto("/");
  await dismissTutorial(page);

  await expect(
    page.locator('.game-frame [data-action="undo"]'),
  ).toBeVisible();
  await expect(page.locator('[data-action="hint"]')).toBeVisible();
  await expect(
    page.locator('.game-controls [data-action="undo"]'),
  ).toHaveCount(0);
});

test("round operators remain reachable when the pointer leaves the card face", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  await cardAt(page, 0).hover();
  const operator = operatorAt(page, 0, "+");
  const bounds = await operator.boundingBox();
  if (!bounds) throw new Error("Missing visible operator");

  await page.mouse.move(bounds.x + 8, bounds.y + 13, { steps: 12 });
  await expect(page.locator("[data-operator]:hover")).toHaveCount(1);
  await operator.click();
  await expect(operator).toHaveAttribute("aria-pressed", "true");
  await cardAt(page, 1).click();
  await expect(cardAt(page, 1)).toHaveText("8");
  await expect(page.locator('[data-source-index="1"]:visible')).toHaveCount(4);
  await expect(page.locator('[data-operator][aria-pressed="true"]')).toHaveCount(0);
  await page.locator(".timer").hover();
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
});

test("opens settings with range and unsolvable choices", async ({ page }) => {
  await page.goto("/");
  await dismissTutorial(page);
  await page.getByRole("button", { name: "设置" }).click();

  await expect(page.getByRole("dialog", { name: "设置" })).toBeVisible();
  await expect(page.getByText("出题方式")).toHaveCount(0);
  await expect(page.getByLabel("1-9")).toBeChecked();
  await expect(page.getByText("简单")).toBeVisible();
  await expect(page.getByText("困难")).toBeVisible();
  await expect(page.getByLabel("允许出现无解题目")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "应用并换题" })).toBeVisible();
  expect(
    await page
      .getByRole("button", { name: "应用并换题" })
      .evaluate((button) => getComputedStyle(button).backgroundColor),
  ).toBe("rgb(159, 224, 180)");
  expect(await shadowColor(page.getByRole("button", { name: "应用并换题" }))).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
});

test("settings controls grow when hovered", async ({ page }) => {
  await page.goto("/");
  await dismissTutorial(page);
  await page.getByRole("button", { name: "设置" }).click();

  for (const control of [
    page.locator(".settings-dialog .dialog-close"),
    page.locator(".choice-card").nth(0),
    page.locator(".choice-card").nth(1),
    page.locator(".toggle-ui"),
    page.getByRole("button", { name: "应用并换题" }),
  ]) {
    const before = await control.boundingBox();
    if (!before) throw new Error("Settings control is not visible");
    await control.hover();
    await page.waitForTimeout(180);
    const after = await control.boundingBox();
    if (!after) throw new Error("Settings control disappeared");
    expect(after.width).toBeGreaterThan(before.width + 1);
    await page.mouse.move(2, 2);
    await page.waitForTimeout(180);
  }
});

test("hint shows the first operation from the original cards", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  const hint = page.getByRole("button", { name: "提示" });
  const bubble = page.locator("[data-hint-bubble]");

  await expect(bubble).toBeHidden();
  await hint.click();
  await expect(bubble).toBeVisible();
  await bubble.evaluate(async (element) => {
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
  });
  await expect(bubble).toHaveText(/^\d+ [+−×÷] \d+$/);
  const bubbleBox = await bubble.boundingBox();
  const hintBox = await hint.boundingBox();
  if (!bubbleBox || !hintBox) throw new Error("Hint UI is not visible");
  expect(
    Math.abs(
      bubbleBox.y +
        bubbleBox.height / 2 -
        (hintBox.y + hintBox.height / 2),
    ),
  ).toBeLessThanOrEqual(3);
  expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(hintBox.x);

  await page.getByRole("heading", { name: "Blocky 24" }).click();
  await expect(bubble).toBeHidden();

  await hint.click();
  await page.mouse.wheel(0, 20);
  await expect(bubble).toBeHidden();

  await hint.click();
  await page.keyboard.press("Escape");
  await expect(bubble).toBeHidden();

  await hint.click();
  await hint.click();
  await expect(bubble).toBeHidden();
});

test("hint shows reversed subtraction in its actual operand order", async ({
  page,
}) => {
  await page.goto("/?puzzle=3,5,6,8");
  await page.getByRole("button", { name: "提示" }).click();

  await expect(page.locator("[data-hint-bubble]")).toHaveText("5 − 3");
  await expect(page.locator("[data-hint-bubble]")).not.toHaveText("3 − 5");
});

test("hint avoids a negative subtraction when a valid alternative exists", async ({
  page,
}) => {
  await page.goto("/?puzzle=1,1,3,13");
  await page.getByRole("button", { name: "提示" }).click();

  await expect(page.locator("[data-hint-bubble]")).toHaveText("3 − 1");
  await expect(page.locator("[data-hint-bubble]")).not.toHaveText("1 − 3");
});

test("gameplay controls do not add post-click animations", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4&allowUnsolvable=1");

  const hint = page.getByRole("button", { name: "提示", exact: true });
  await hint.click();
  expect(
    await hint.evaluate((button) => getComputedStyle(button).animationName),
  ).toBe("none");
  expect(
    await page
      .locator("[data-hint-bubble]")
      .evaluate((bubble) => getComputedStyle(bubble).animationName),
  ).toBe("none");

  await mergeWithClick(page, 0, 1, "-");
  const undo = page.getByRole("button", { name: "撤销" });
  await undo.click();
  expect(
    await undo.evaluate((button) => getComputedStyle(button).animationName),
  ).toBe("none");

  await page.goto("/?puzzle=6,2,8,4&allowUnsolvable=1");
  const solution = page.locator('[data-action="solution"]');
  await expect(solution).toHaveText("无解");
  await solution.click();
  expect(
    await solution.evaluate((button) => getComputedStyle(button).animationName),
  ).toBe("none");
  await expect(solution).toHaveText("此题有解");
});

test("hint shows reversed division in its actual operand order", async ({
  page,
}) => {
  await page.goto("/?puzzle=3,6,13,9");
  await page.getByRole("button", { name: "提示" }).click();

  await expect(page.locator("[data-hint-bubble]")).toHaveText("6 ÷ 3");
  await expect(page.locator("[data-hint-bubble]")).not.toHaveText("3 ÷ 6");
});

test("hint prefers dividing the larger number by the smaller number", async ({
  page,
}) => {
  await page.goto("/?puzzle=2,1,5,10");
  await page.getByRole("button", { name: "提示" }).click();

  await expect(page.locator("[data-hint-bubble]")).toHaveText("5 ÷ 2");
  await expect(page.locator("[data-hint-bubble]")).not.toHaveText("2 ÷ 5");
});

test("an unsolvable hint pauses and prepares the next puzzle", async ({
  page,
}) => {
  await page.goto("/?puzzle=1,1,1,1");

  await page.getByRole("button", { name: "提示" }).click();
  await expect(page.locator("[data-hint-bubble]")).toHaveText("此题无解");
  await expect(page.locator('[data-action="solution"]')).toHaveText("此题无解");
  await expect(page.locator('[data-action="solution"]')).toBeDisabled();
  await expect(page.getByRole("button", { name: "下一题" })).toBeVisible();
  const state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.timer.running).toBe(false);
});

test("solution checking follows settings and puzzle solvability", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  const solution = page.locator('[data-action="solution"]');
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();
  await expect(solution).toHaveCSS("opacity", "0.45");

  await enableUnsolvableSetting(page);
  await expect(solution).toHaveText("无解");
  await expect(solution).toBeEnabled();
  await expect(solution).toHaveCSS("background-color", "rgb(76, 127, 232)");
  expect(await shadowColor(solution)).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
  await page.getByRole("button", { name: "提示" }).click();
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();
  await expect(solution).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(await shadowColor(solution)).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
  await expect(page.getByRole("button", { name: "换一题" })).toBeVisible();
  let state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.timer.running).toBe(true);

  await page.getByRole("button", { name: "重来本题" }).click();
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();
  await expect(solution).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("manual solvable check after a wrong merge keeps the timer running", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  await enableUnsolvableSetting(page);
  await mergeWithClick(page, 0, 1, "-");

  const solution = page.locator('[data-action="solution"]');
  await expect(solution).toHaveText("无解");
  await solution.click();
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();
  await expect(solution).toHaveCSS("background-color", "rgb(255, 140, 114)");
  await expect(page.getByRole("button", { name: "提示" })).toBeEnabled();
  await page.getByRole("button", { name: "提示" }).click();
  await expect(page.locator("[data-hint-bubble]")).toBeVisible();
  await expect(solution).toHaveText("此题有解");
  await page.getByRole("heading", { name: "Blocky 24" }).click();
  await expect(page.locator("[data-hint-bubble]")).toBeHidden();
  expect(await shadowColor(solution)).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
  const state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.status).toBe("playing");
  expect(state.timer.running).toBe(true);
  await expect(page.locator("[data-hint-bubble]")).toBeHidden();
});

test("a wrong final result keeps timing until next or undo", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  await enableUnsolvableSetting(page);
  await mergeWithClick(page, 0, 1, "+");
  await mergeWithClick(page, 2, 3, "+");
  await mergeWithClick(page, 1, 3, "+");

  let state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.status).toBe("lost");
  expect(state.timer.running).toBe(true);

  await page.locator('[data-action="solution"]').click();
  await expect(page.locator('[data-action="solution"]')).toHaveText("此题有解");
  state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.timer.running).toBe(true);
});

test("an unsolvable check stops the timer and shows next", async ({ page }) => {
  await page.goto("/?puzzle=1,1,1,1");
  await enableUnsolvableSetting(page);

  const unsolvable = page.locator('[data-action="solution"]');
  await expect(unsolvable).toHaveText("无解");
  await unsolvable.click();
  await expect(unsolvable).toHaveText("此题无解");
  await expect(unsolvable).toBeDisabled();
  await expect(unsolvable).toHaveCSS("background-color", "rgb(159, 224, 180)");
  expect(await shadowColor(unsolvable)).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
  await expect(page.getByRole("button", { name: "提示" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "下一题" })).toHaveClass(
    /is-next/,
  );
  const state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.timer.running).toBe(false);
  await page.getByRole("button", { name: "下一题" }).click();
  await expect(page.locator('[data-action="solution"]')).toHaveText("无解");
  await expect(page.locator('[data-action="solution"]')).toBeEnabled();
  await expect(page.getByRole("button", { name: "提示" })).toBeEnabled();
});

for (const viewport of [
  { name: "phone", width: 390, height: 844 },
  { name: "ipad", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
]) {
  test(`${viewport.name} board has no horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    });
    await page.goto("/");
    await dismissTutorial(page);

    const dimensions = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
    await expect(page.locator("[data-card-index]")).toHaveCount(4);
  });
}

test("choosing a source operator then a card merges in source-op-target order", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  expect(
    await page
      .locator("[data-card-index]")
      .first()
      .evaluate((card) => getComputedStyle(card, "::after").content),
  ).toBe("none");
  await mergeWithClick(page, 0, 1, "-");

  await expect(page.locator('[data-slot-index="0"] [data-card-index]')).toHaveCount(
    0,
  );
  await expect(page.locator('[data-slot-index="0"]')).toHaveClass(/is-empty/);
  await expect(
    page.locator('[data-slot-index="0"] .slot-placeholder'),
  ).toHaveCount(0);
  await expect(page.locator('[data-card-index="1"] .card-value')).toHaveText("4");
  await expect(
    page.locator('[data-card-index="1"] .card-expression'),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "撤销" })).toBeEnabled();
});

test("touch taps switch the visible operators and merge a tile", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await page.goto("/?puzzle=6,2,8,4");
    const readAudio = () => page.evaluate(() => JSON.parse(window.render_game_to_text()).audio);
    await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
    await cardAt(page, 0).tap();
    expect(await readAudio()).toMatchObject({ lastCue: "operator", cueCount: 1 });
    await expect(page.locator('[data-source-index="0"]:visible')).toHaveCount(4);
    await cardAt(page, 2).tap();
    await expect(page.locator('[data-source-index="2"]:visible')).toHaveCount(4);
    await expect(page.locator('[data-source-index="0"]:visible')).toHaveCount(0);
    await operatorAt(page, 2, "÷").tap();
    await expect(operatorAt(page, 2, "÷")).toHaveAttribute("aria-pressed", "true");
    await operatorAt(page, 2, "÷").tap();
    await expect(operatorAt(page, 2, "÷")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('[data-source-index="2"]:visible')).toHaveCount(4);
    await operatorAt(page, 2, "÷").tap();
    await cardAt(page, 2).tap();
    await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
    await expect(page.locator("[data-card-index]")).toHaveCount(4);

    await cardAt(page, 2).tap();
    await operatorAt(page, 2, "÷").tap();
    const beforeMerge = (await readAudio()).cueCount;
    await cardAt(page, 1).tap();
    await expect(cardAt(page, 1)).toHaveText("4");
    expect(await readAudio()).toMatchObject({ lastCue: "merge", cueCount: beforeMerge + 2 });
    await expect(page.locator("[data-operator]:visible")).toHaveCount(4);
    await expect(page.locator('[data-source-index="1"]:visible')).toHaveCount(4);
    await expect(page.locator('[data-operator][aria-pressed="true"]')).toHaveCount(0);
    await operatorAt(page, 1, "+").tap();
    await cardAt(page, 0).tap();
    await expect(cardAt(page, 0)).toHaveText("10");
    await expect(page.locator('[data-source-index="0"]:visible')).toHaveCount(4);
    await operatorAt(page, 0, "-").tap();
    await page.locator(".timer").tap();
    await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test("the game still opens when localStorage access is blocked", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("Storage blocked");
      },
    });
  });
  await page.goto("/");
  await dismissTutorial(page);

  await expect(page.getByRole("heading", { name: "Blocky 24" })).toBeVisible();
  await expect(page.locator("[data-card-index]")).toHaveCount(4);
});

test("all displayed numbers use the A-scheme numeric font", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  await mergeWithClick(page, 0, 1, "+");

  for (const selector of [
    ".brand",
    ".timer",
    ".card-value",
    ".operator-visual",
  ]) {
    const fontFamily = await page
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).fontFamily);
    expect(fontFamily).toContain("Trebuchet MS");
  }
});

test("cards use unique regular colors and keep a stable appearance", async ({
  page,
}) => {
  const allowedColors = [
    "#fadb3d",
    "#ff9e2c",
    "#ff786b",
    "#f45b9a",
    "#c86dd7",
    "#5b8def",
    "#4fc3f7",
    "#8e7cff",
  ];
  const readAppearances = () =>
    page.locator("[data-card-index]").evaluateAll((cards) =>
      Object.fromEntries(
        cards.map((card) => {
          const element = card as HTMLElement;
          const style = getComputedStyle(element);
          return [
            element.dataset.cardIndex,
            {
              color: style.getPropertyValue("--card-color").trim(),
              tilt: Number.parseFloat(
                style.getPropertyValue("--card-tilt").trim(),
              ),
            },
          ];
        }),
      ),
    );

  await page.goto("/?puzzle=6,2,8,4");
  const initial = await readAppearances();
  expect(Object.keys(initial)).toHaveLength(4);
  expect(
    new Set(
      Object.values(initial).map(
        (appearance) => (appearance as { color: string }).color,
      ),
    ).size,
  ).toBe(4);
  for (const appearance of Object.values(initial) as {
    color: string;
    tilt: number;
  }[]) {
    expect(allowedColors).toContain(appearance.color);
    expect(Math.abs(appearance.tilt)).toBeLessThanOrEqual(3.2);
  }

  await mergeWithClick(page, 0, 1, "+");
  const afterMerge = await readAppearances();
  const mergedAppearance = afterMerge["1"] as {
    color: string;
    tilt: number;
  };
  expect(allowedColors).toContain(mergedAppearance.color);
  expect(Math.abs(mergedAppearance.tilt)).toBeLessThanOrEqual(3.2);
  const otherColors = Object.entries(afterMerge)
    .filter(([cardIndex]) => cardIndex !== "1")
    .map(([, appearance]) => (appearance as { color: string }).color);
  expect(otherColors).not.toContain(mergedAppearance.color);
  expect(
    new Set(
      Object.values(afterMerge).map(
        (appearance) => (appearance as { color: string }).color,
      ),
    ).size,
  ).toBe(Object.keys(afterMerge).length);

  await page.getByRole("button", { name: "撤销" }).click();
  expect(await readAppearances()).toEqual(initial);
});

test("hover reveals one card and the selected operator inverts and locks that card", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  const readState = () => page.evaluate(() => JSON.parse(window.render_game_to_text()));
  const visible = page.locator("[data-operator]:visible");
  const initial = await readState();
  await expect(visible).toHaveCount(0);

  await cardAt(page, 0).hover();
  await expect(page.locator('[data-source-index="0"]:visible')).toHaveCount(4);
  await cardAt(page, 1).hover();
  await expect(page.locator('[data-source-index="1"]:visible')).toHaveCount(4);
  await expect(visible).toHaveCount(4);
  await page.locator(".timer").hover();
  await expect(visible).toHaveCount(0);
  expect((await readState()).audio.cueCount).toBe(initial.audio.cueCount);

  await cardAt(page, 0).hover();
  const subtract = operatorAt(page, 0, "-");
  const subtractFace = subtract.locator(".operator-visual");
  await expect(subtractFace).toHaveCSS("background-color", "rgb(45, 36, 22)");
  await subtract.hover();
  await expect(subtractFace).toHaveCSS("scale", "1.2");
  await cardAt(page, 0).hover();
  await expect(subtractFace).toHaveCSS("scale", "none");
  await subtract.click();
  await expect(subtractFace).toHaveCSS("background-color", "rgb(255, 248, 219)");
  await expect(subtractFace).toHaveCSS("color", "rgb(45, 36, 22)");
  expect((await readState()).audio.lastCue).toBe("operator");

  await cardAt(page, 1).hover();
  await expect(cardAt(page, 1)).toHaveClass(/is-hovered/);
  await expect(page.locator('[data-source-index="1"]:visible')).toHaveCount(0);
  await expect(subtract).toHaveAttribute("aria-pressed", "true");
  await operatorAt(page, 0, "+").click();
  await expect(subtract).toHaveAttribute("aria-pressed", "false");
  await expect(operatorAt(page, 0, "+")).toHaveAttribute("aria-pressed", "true");
  await operatorAt(page, 0, "+").click();
  await expect(operatorAt(page, 0, "+")).toHaveAttribute("aria-pressed", "false");
  await expect(visible).toHaveCount(4);
  await operatorAt(page, 0, "+").click();
  await cardAt(page, 0).click();
  await expect(visible).toHaveCount(4);
  expect((await readState()).selectedOperation).toBeNull();
  await page.locator(".timer").hover();
  await expect(visible).toHaveCount(0);
  expect((await readState()).slots).toEqual(initial.slots);
});

test("clearing an operator restores hover while the pointer stays on a card", async ({ page }) => {
  await page.goto("/?puzzle=8,0,2,4");
  await cardAt(page, 0).hover();
  await operatorAt(page, 0, "÷").click();

  const zero = cardAt(page, 1);
  await zero.hover();
  await expect(zero).not.toHaveClass(/is-hovered/);
  await page.keyboard.press("Escape");
  await expect(zero).toHaveClass(/is-hovered/);
  await expect(operatorAt(page, 1, "+")).toBeVisible();
  await expect(page.locator('[data-operator][aria-pressed="true"]')).toHaveCount(0);

  for (const slot of [2, 3, 0]) {
    await cardAt(page, slot).hover();
    await expect(cardAt(page, slot)).toHaveClass(/is-hovered/);
    await expect(operatorAt(page, slot, "+")).toBeVisible();
  }
});

for (const sound of ["tactile", "comedy"]) {
  test(`${sound} plays a hover cue once per enabled control entry`, async ({ page }) => {
    await page.goto(`/?puzzle=8,0,2,4&sound=${sound}`);
    await page.getByRole("button", { name: "提示" }).click();
    const readAudio = () => page.evaluate(() => JSON.parse(window.render_game_to_text()).audio);
    await expect.poll(async () => (await readAudio()).contextState).toBe("running");

    const start = (await readAudio()).cueCount;
    const source = cardAt(page, 0);
    await source.hover();
    expect(await readAudio()).toMatchObject({ lastCue: "hover", cueCount: start + 1 });
    await source.hover({ position: { x: 50, y: 50 } });
    expect((await readAudio()).cueCount).toBe(start + 1);

    await operatorAt(page, 0, "÷").hover();
    expect((await readAudio()).cueCount).toBe(start + 2);
    await operatorAt(page, 0, "÷").click();
    const selected = (await readAudio()).cueCount;
    await source.hover();
    await operatorAt(page, 0, "+").hover();
    await operatorAt(page, 0, "÷").hover();
    await cardAt(page, 1).hover();
    expect((await readAudio()).cueCount).toBe(selected);

    await cardAt(page, 2).hover();
    expect((await readAudio()).cueCount).toBe(selected + 1);
    const settings = page.getByRole("button", { name: "设置" });
    await settings.hover();
    expect((await readAudio()).cueCount).toBe(selected + 2);
    await settings.click();
    const opened = (await readAudio()).cueCount;
    await page.locator(".toggle-row").hover();
    expect((await readAudio()).cueCount).toBe(opened + 1);

    await page.getByRole("button", { name: "关闭设置" }).click();
    await page.getByRole("button", { name: "静音" }).click();
    const muted = (await readAudio()).cueCount;
    await cardAt(page, 0).hover();
    await settings.hover();
    expect((await readAudio()).cueCount).toBe(muted);
  });
}

test("clicking board padding and other controls clears a pending operator", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  const chooseOperator = async () => {
    await cardAt(page, 0).hover();
    await operatorAt(page, 0, "+").click();
  };
  await chooseOperator();
  await page.locator("[data-board]").click();
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
  await chooseOperator();
  await page.getByRole("button", { name: "提示" }).click();
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
});

test("division by zero stays silent and preserves the active operator", async ({ page }) => {
  await page.goto("/?puzzle=8,0,2,3");
  const readState = () => page.evaluate(() => JSON.parse(window.render_game_to_text()));
  await cardAt(page, 0).hover();
  const divide = operatorAt(page, 0, "÷");
  await divide.click();
  const zero = cardAt(page, 1);
  await zero.hover();
  await expect(zero).toBeDisabled();
  await expect(zero).not.toHaveClass(/is-hovered/);
  const before = await readState();
  await zero.click({ force: true });
  const after = await readState();
  expect(after.slots).toEqual(before.slots);
  expect(after.audio.cueCount).toBe(before.audio.cueCount);
  await expect(divide).toHaveAttribute("aria-pressed", "true");

  await operatorAt(page, 0, "+").click();
  await zero.hover();
  await expect(zero).toBeEnabled();
  await expect(zero).toHaveClass(/is-hovered/);
  await divide.click();
  await cardAt(page, 2).click();
  await expect(cardAt(page, 2)).toHaveText("4");
  await expect(page.locator('[data-source-index="2"]:visible')).toHaveCount(4);
});

for (const viewport of [
  { name: "small-phone", width: 320, height: 568 },
  { name: "phone", width: 390, height: 844 },
  { name: "ipad", width: 820, height: 1180 },
  { name: "desktop", width: 1440, height: 900 },
  { name: "landscape-phone", width: 844, height: 390 },
]) {
  test(`${viewport.name} operator hit areas never overlap`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/?puzzle=6,2,8,4");
    await cardAt(page, 0).hover();
    const bounds = await page.locator("[data-operator]:visible").evaluateAll((buttons) =>
      buttons.map((button) => {
        const { left, right, top, bottom, width, height } = button.getBoundingClientRect();
        return { left, right, top, bottom, width, height };
      }),
    );
    expect(bounds).toHaveLength(4);
    for (const [index, box] of bounds.entries()) {
      expect(box.width).toBeGreaterThanOrEqual(48);
      expect(box.height).toBeGreaterThanOrEqual(48);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(viewport.width);
      expect(bounds.slice(index + 1).some((other) =>
        box.left < other.right && other.left < box.right &&
        box.top < other.bottom && other.top < box.bottom,
      )).toBe(false);
    }
  });
}

test("undo, retry, and new puzzle manage game and timer state", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  await mergeWithClick(page, 0, 1, "+");
  await page.getByRole("button", { name: "撤销" }).click();

  await expect(page.locator("[data-card-index]")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "撤销" })).toBeDisabled();

  await page.evaluate(() => {
    (
      window as Window & { advanceTime: (milliseconds: number) => void }
    ).advanceTime(2_000);
  });
  await page.getByRole("button", { name: "重来本题" }).click();
  await page.evaluate(() => {
    (
      window as Window & { advanceTime: (milliseconds: number) => void }
    ).advanceTime(3_000);
  });
  await expect(page.getByTestId("timer")).toHaveText(/00:0[45]/);

  await page.getByRole("button", { name: "换一题" }).click();
  await page.evaluate(() => {
    (
      window as Window & { advanceTime: (milliseconds: number) => void }
    ).advanceTime(1_000);
  });
  await expect(page.getByTestId("timer")).toHaveText(/00:0[01]/);
});

test("settings apply, persist, and start a fresh puzzle", async ({ page }) => {
  await page.goto("/");
  await dismissTutorial(page);
  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("radio", { name: "1-13" }).check({ force: true });
  await page
    .getByRole("checkbox", { name: "允许出现无解题目" })
    .check({ force: true });
  await page.getByRole("button", { name: "应用并换题" }).click();

  const settings = await page.evaluate(() =>
    JSON.parse(
      window.localStorage.getItem("twenty-four.settings.v1") ?? "null",
    ),
  );
  expect(settings).toEqual({ range: "1-13", allowUnsolvable: true });
  await expect(page.getByRole("dialog", { name: "设置" })).toBeHidden();
});

test("settings choices show keyboard focus", async ({ page }) => {
  await page.goto("/");
  await dismissTutorial(page);
  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("radio", { name: "1-13" }).focus();

  const outline = await page
    .locator(".choice-card")
    .nth(1)
    .evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(outline).not.toBe("none");
});

test("keyboard opens the source operators, merges, and cancels with Escape", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  await cardAt(page, 0).press("Space");
  await expect(cardAt(page, 0)).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(operatorAt(page, 0, "+")).toBeFocused();
  await operatorAt(page, 0, "÷").press("Enter");
  await page.keyboard.press("Tab");
  await expect(cardAt(page, 1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cardAt(page, 1)).toBeFocused();
  await expect(cardAt(page, 1)).toHaveText("3");
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);

  await cardAt(page, 1).press("Enter");
  await operatorAt(page, 1, "-").press("Enter");
  await page.keyboard.press("Escape");
  await expect(cardAt(page, 1)).toBeFocused();
  await expect(cardAt(page, 1)).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
});

test("debug text describes the visible board", async ({ page }) => {
  await page.goto("/?puzzle=6,2,8,4");
  const state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );

  expect(state.status).toBe("playing");
  expect(state.slots).toHaveLength(4);
  expect(state.slots.map((card: { expression: string }) => card.expression)).toEqual([
    "6",
    "2",
    "8",
    "4",
  ]);
});

test("operators sit at the four corners in arithmetic order", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,2,8,4");
  await cardAt(page, 0).hover();

  await expect(
    page.locator('[data-source-index="0"][data-operator="+"]'),
  ).toHaveClass(/operator-top-left/);
  await expect(
    page.locator('[data-source-index="0"][data-operator="-"]'),
  ).toHaveClass(/operator-top-right/);
  await expect(
    page.locator('[data-source-index="0"][data-operator="×"]'),
  ).toHaveClass(/operator-bottom-left/);
  await expect(
    page.locator('[data-source-index="0"][data-operator="÷"]'),
  ).toHaveClass(/operator-bottom-right/);
});

test("three merges show the victory state and freeze the timer", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,6,6,6");
  await enableUnsolvableSetting(page);
  await mergeWithClick(page, 0, 1, "×");
  await mergeWithClick(page, 2, 3, "+");
  await mergeWithClick(page, 1, 3, "-");

  await expect(page.getByText("漂亮，刚好 24！")).toHaveCount(0);
  await expect(page.locator("[data-result]")).toHaveCount(0);
  await expect(page.locator('[data-card-index="3"] .card-value')).toHaveText(
    "24",
  );
  await expect(
    page.locator('[data-action="card-next"] .card-next-label'),
  ).toHaveText("下一题");
  await expect(page.locator(".card-expression")).toHaveCount(0);
  expect(
    await page
      .locator('[data-card-index="3"]')
      .evaluate((card) =>
        getComputedStyle(card).getPropertyValue("--card-color").trim(),
      ),
  ).toBe("#24d97d");
  const solution = page.locator('[data-action="solution"]');
  await expect(solution).toHaveText("此题有解");
  await expect(solution).toBeDisabled();
  await expect(solution).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByRole("button", { name: "撤销" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "下一题" })).toHaveClass(
    /is-next/,
  );
  expect(
    await page
      .getByRole("button", { name: "下一题" })
      .evaluate((button) => getComputedStyle(button).backgroundColor),
  ).toBe("rgb(159, 224, 180)");
  expect(await shadowColor(page.getByRole("button", { name: "下一题" }))).toBe(
    await shadowColor(page.getByRole("button", { name: "重来本题" })),
  );
  const wonState = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(wonState.status).toBe("won");
  expect(wonState.selectedOperation).toBeNull();
  await expect(cardAt(page, 3)).toHaveCSS("background-color", "rgb(36, 217, 125)");
  await expect(page.locator("[data-operator]:visible")).toHaveCount(0);
  expect(wonState.timer.running).toBe(false);

  const elapsedWhenWon = wonState.timer.elapsedMs;
  await page.getByRole("button", { name: "撤销" }).click();
  await page.evaluate(() => {
    (
      window as Window & { advanceTime: (milliseconds: number) => void }
    ).advanceTime(2_000);
  });
  const undoneState = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(undoneState.status).toBe("playing");
  expect(undoneState.timer.running).toBe(false);
  expect(undoneState.timer.elapsedMs).toBe(elapsedWhenWon);
  await expect(page.getByRole("button", { name: "下一题" })).toBeVisible();
  await expect(solution).toHaveText("此题有解");

  await page.getByRole("button", { name: "重来本题" }).click();
  const restartedState = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(restartedState.status).toBe("playing");
  expect(restartedState.timer.running).toBe(false);
  await expect(page.getByRole("button", { name: "下一题" })).toBeVisible();
  await expect(solution).toHaveText("此题有解");

  await page.getByRole("button", { name: "下一题" }).click();
  await expect(page.getByRole("button", { name: "换一题" })).toBeVisible();
  await expect(solution).toHaveText("无解");
  await expect(solution).toBeEnabled();
});

test("the winning card starts the next puzzle with the next sound", async ({
  page,
}) => {
  await page.goto("/?puzzle=6,6,6,6");
  await mergeWithClick(page, 0, 1, "×");
  await mergeWithClick(page, 2, 3, "+");
  await mergeWithClick(page, 1, 3, "-");

  const winningCard = page.locator('[data-action="card-next"]');
  await expect(winningCard).toBeVisible();
  await winningCard.click();

  await expect(page.locator('[data-action="card-next"]')).toHaveCount(0);
  await expect(page.locator("[data-previous-solution]")).toHaveText(
    "上一题：6+6+6+6=24",
  );
  const state = await page.evaluate(() =>
    JSON.parse(window.render_game_to_text()),
  );
  expect(state.audio.lastCue).toBe("new");
  expect(state.status).toBe("playing");
});

test("a loss keeps the timer running until next", async ({ page }) => {
  await page.goto("/?puzzle=1,1,1,1");
  await mergeWithClick(page, 0, 1, "+");
  await mergeWithClick(page, 2, 3, "+");
  await mergeWithClick(page, 1, 3, "+");

  await expect(page.getByText(/最后是/)).toHaveCount(0);
  await expect(page.locator("[data-result]")).toHaveCount(0);
  const lostState = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(lostState.status).toBe("lost");
  expect(lostState.timer.running).toBe(true);
  expect(
    await page
      .locator('[data-card-index="3"]')
      .evaluate((card) =>
        getComputedStyle(card).getPropertyValue("--card-color").trim(),
      ),
  ).toBe("#ff3b5c");
  const lossElapsed = lostState.timer.elapsedMs;
  await page.evaluate(() => {
    (
      window as Window & { advanceTime: (milliseconds: number) => void }
    ).advanceTime(2_000);
  });
  const stillLostState = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(stillLostState.timer.running).toBe(true);
  expect(stillLostState.timer.elapsedMs).toBeGreaterThan(lossElapsed);
  await page.getByRole("button", { name: "撤销" }).click();
  await expect(page.getByText(/最后是/)).toHaveCount(0);
  const state = await page.evaluate(() =>
    JSON.parse(
      (
        window as Window & { render_game_to_text: () => string }
      ).render_game_to_text(),
    ),
  );
  expect(state.status).toBe("playing");
  expect(state.timer.running).toBe(true);
});
