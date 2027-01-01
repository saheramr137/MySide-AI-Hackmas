import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./app";

const TITLE = "AI that worksthe way you do.";
const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The opening comes first. The chapters and the footer follow when its picture is there. */
const expectWholePage = (page: Page) => expect(page.getByRole("contentinfo")).toBeVisible();
/** Presses what a person would press: the words of a choice, not the small input that they belong to. */
const choose = (within: Locator, name: string | RegExp) =>
  within.locator("label").filter({ hasText: name }).click();
/** Animations that run by themselves. Those that follow the scrolling stand still with the page. */
const moving = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((one) => one.timeline instanceof DocumentTimeline && one.playState === "running")
        .length,
  );

/** How far the page still has to scroll until a chapter is where a link leads to. */
const distanceTo = (page: Page, selector: string) =>
  page.locator(selector).evaluate((chapter) => {
    const { scrollMarginBlockStart } = getComputedStyle(chapter);
    return Math.round(chapter.getBoundingClientRect().top - parseFloat(scrollMarginBlockStart));
  });

test("the page explains the risk with counts, and leads to the workspace", async ({ page }) => {
  await page.goto("/");
  await expect(title(page)).toHaveText(TITLE);

  const example = page.getByRole("region", { name: "What would you stop seeing?" });
  const steps = example.getByRole("group", { name: "Steps of the example" });
  await expect(example.getByText("12 of 14 visible — 2 hidden")).toBeVisible();
  await expect(example.getByText("This view can't be kept.")).toBeVisible();
  await expect(example.getByRole("listitem").filter({ hasText: "Out of sight" })).toHaveCount(1);
  await choose(steps, /^Safer version/);
  await expect(steps.getByRole("radio", { name: /^Safer version/ })).toBeChecked();
  await expect(example.getByText("14 of 14 visible")).toBeVisible();
  await expect(example.getByRole("listitem").filter({ hasText: "Batch 3" })).toContainText("John");
  await expect(example.getByText("Out of sight")).toHaveCount(0);
  await choose(steps, /^Today/);
  await expect(example.getByRole("figure").getByText("Everything is in sight")).toBeVisible();

  const opening = page.getByRole("region", { name: "AI that works the way you do." });
  await opening.getByRole("link", { name: "See how it works" }).click();
  await expect(page).toHaveURL(/\/#how$/);
  await expect(page.getByRole("heading", { name: /^Say it/ })).toBeInViewport();
  await opening.getByRole("link", { name: "Open workspace" }).click();
  await expect(page).toHaveURL(/\/data$/);
  await expect(title(page)).toHaveText("Your workspace");
});

test("the address that the page had for a while leads to it", async ({ page }) => {
  await page.goto("/");
  await expectWholePage(page);
  const words = await page.locator("main").innerText();
  await page.goto("/bakery?next=https://elsewhere.example");
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:\d+\/$/);
  await expectWholePage(page);
  await expect(title(page)).toHaveText(TITLE);
  expect(await page.locator("main").innerText()).toBe(words);
  await page.getByRole("link", { name: "Open workspace" }).last().click();
  await expect(page).toHaveURL(/\/data$/);
});

test("a shadow in the first picture leads to what that person sees", async ({ page }) => {
  await page.goto("/");
  const roles = page.getByRole("region", { name: /Everyone thinks in something else/ });
  const role = (name: string) => roles.getByRole("radio", { name, exact: true });
  const picture = roles.locator(".roles-pictures img");
  await expect(role("Accountant")).toBeChecked();

  await page
    .getByRole("navigation", { name: "See the page through somebody's eyes" })
    .getByRole("link", { name: "Developer" })
    .click();
  await expect(page).toHaveURL(/#roles$/);
  await expect(role("Developer")).toBeChecked();
  await expect(roles.getByText("A developer thinks in code.")).toBeInViewport();
  await expect(roles.getByRole("listitem")).toHaveCount(5);
  // The picture before it is only there until the new one has opened.
  await expect(picture).toHaveCount(1);
  await expect(picture).toHaveAttribute("src", /\/code-/);

  // As fast as somebody can press: the last one counts.
  for (const name of ["Project manager", "Marketer", "Operations", "Real estate"]) {
    await choose(roles, name);
  }
  await expect(roles.getByText("Real estate thinks in places.")).toBeVisible();
  await expect(roles.getByText("كام شقة ٣ غرف في المعادي؟")).toHaveAttribute("lang", "ar");
  await expect(picture).toHaveCount(1);
  await expect(picture).toHaveAttribute("src", /\/room-/);
});

test("the address of a chapter leads to it", async ({ page }) => {
  for (const [id, name] of [
    ["pilot", "See your side of it."],
    ["safety", "What would you stop seeing?"],
  ] as const) {
    await page.goto("about:blank");
    await page.goto(`/#${id}`);
    await expect(page.getByRole("heading", { name })).toBeInViewport();
  }
});

test("going back from the workspace leads to where the reader was", async ({ page }) => {
  // The address names another chapter. Where the reader was matters more.
  await page.goto("/#how");
  await expectWholePage(page);
  const way = page
    .getByRole("region", { name: "See your side of it." })
    .getByRole("link", { name: "Open workspace" });
  await way.click();
  await expect(title(page)).toHaveText("Your workspace");
  await page.goBack();
  await expect(way).toBeInViewport();
});

test("the opening doesn't wait for the chapters, and a link to one of them does", async ({
  page,
}) => {
  let send: () => void = () => undefined;
  const isSent = new Promise<void>((resolve) => (send = resolve));
  await page.route(/landing-chapters/, async (route) => {
    await isSent;
    await route.continue();
  });
  await page.goto("/");
  await expect(page.locator(".scene")).toHaveAttribute("data-lights", /true|passing/);
  await expect(page.getByRole("contentinfo")).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "See the page through somebody's eyes" })
    .getByRole("link", { name: "Marketer" })
    .click();
  await expect(title(page)).toBeInViewport();
  send();
  await expect(page.getByText("A marketer thinks in audiences.")).toBeInViewport();
});

test("a link that is pressed while the rest of the page is being drawn leads to its chapter", async ({
  page,
}) => {
  await page.addInitScript(() => {
    new MutationObserver((_, watching) => {
      // "Your role" is there now, and most of what follows it isn't.
      if (!document.getElementById("roles")) return;
      watching.disconnect();
      document.querySelector<HTMLElement>("header a[href='#roles']")?.click();
      // Two pictures later the page is busy for a while, as it is on a slow phone.
      requestAnimationFrame(() =>
        requestAnimationFrame((now) => {
          while (performance.now() - now < 250);
        }),
      );
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await expectWholePage(page);
  await expect.poll(() => distanceTo(page, "#roles")).toBe(0);
});

test("in the window of a laptop, the eight roles are in sight with the answer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1536, height: 730 });
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Your role" }).click();
  const roles = page.getByRole("region", { name: /Everyone thinks in something else/ });
  const names = roles.getByRole("group", { name: "Choose a role" });
  // The names are in sight a moment before the page has stopped moving.
  await expect.poll(() => distanceTo(page, "#roles")).toBe(0);
  await expect(names).toBeInViewport({ ratio: 0.99 });
  // Choosing changes the picture, the word and the answer. The names stay where they are.
  const before = await names.boundingBox();
  for (const label of await names.locator("label").all()) {
    await label.click();
    await expect(roles.getByRole("figure")).toBeInViewport({ ratio: 0.99 });
    expect(await names.boundingBox()).toEqual(before);
  }
});

test("the page ends with the whole name in sight, in a low window too", async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1536, 730],
    [1366, 650],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    // Pictures that load on the way down make the page longer, so it may take more than one attempt.
    await expect(async () => {
      await page.evaluate(() => {
        scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      });
      const header = await page.getByRole("banner").boundingBox();
      const name = await page.locator(".site-footer .name").boundingBox();
      expect(name?.y).toBeGreaterThan((header?.y ?? 0) + (header?.height ?? Infinity));
      expect((name?.y ?? 0) + (name?.height ?? Infinity)).toBeLessThan(height);
    }).toPass({ timeout: 10_000 });
  }
});

test("the header takes the light of the chapter under it, down the page and back up", async ({
  page,
}) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  const now = header.getByRole("navigation", { name: "On this page" }).locator("[aria-current]");
  const goTo = (selector: string) =>
    page
      .locator(selector)
      .evaluate((part) => part.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(header).toHaveAttribute("data-tone", "night");
  await expect(now).toHaveCount(0);
  // The picture is a part of "How it works": passing it changes the light, and not the chapter.
  for (const [selector, tone] of [
    ["#how", "paper"],
    [".how-stage", "night"],
    ["#how", "paper"],
  ] as const) {
    await goTo(selector);
    await expect(header).toHaveAttribute("data-tone", tone);
    await expect(now).toHaveText("How it works");
  }
});

test("one record is lit in the views of two people, each with what they may see", async ({
  page,
}) => {
  await page.goto("/");
  const truth = page.getByRole("region", { name: "Different views. The same truth." });
  const board = truth.getByRole("group", { name: /^People lead/ });
  const list = truth.locator("[lang=ar]");
  await expect(board.getByRole("radio")).toHaveCount(15);
  await expect(list.getByRole("listitem")).toHaveCount(15);

  await choose(board, /^Candidate 09/);
  await expect(truth.getByRole("heading", { name: "Candidate 09" })).toBeVisible();
  await expect(list.locator(".is-lit")).toHaveCount(1);
  await expect(list.locator(".is-lit")).toContainText("Candidate 09");
  // One of them has phone numbers. Nobody has a single salary.
  await expect(board).toContainText("01000000009");
  await expect(list).not.toContainText(/0100000|٠١٠/);
  await expect(truth.getByText("only as an average")).toBeVisible();
});

test("the light and the language of the page can be changed at its start and at its end", async ({
  page,
}) => {
  await page.goto("/");
  const start = page.getByRole("banner");
  const end = page.getByRole("contentinfo");
  const html = page.locator("html");
  await start.getByRole("button", { name: "Use dark theme" }).click();
  await expect(html).toHaveClass(/dark/);
  await end.getByRole("button", { name: "Use light theme" }).click();
  await expect(html).not.toHaveClass(/dark/);
  await expect(start.getByRole("button", { name: "Use dark theme" })).toBeVisible();

  await end.getByRole("button", { name: "العربية" }).click();
  await expect(html).toHaveAttribute("dir", "rtl");
  await expect(title(page)).toHaveText("ذكاء اصطناعييعمل بطريقتك.");
  await start.getByRole("button", { name: "English" }).click();
  await expect(html).toHaveAttribute("dir", "ltr");
  await expect(title(page)).toHaveText(TITLE);
});

test("on a phone, the menu leads to a chapter and closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = page.getByRole("banner").getByRole("button", { name: "Menu" });
  const menu = page.getByRole("dialog", { name: "Menu" });
  await button.click();
  await expect(menu.getByRole("link")).toHaveText([
    ...["How it works", "Your role", "Safety", "Pilot price", "Questions"],
    "Open workspace",
  ]);
  // It can be left without going anywhere.
  await menu.getByRole("button", { name: "Close" }).click();
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(title(page)).toBeInViewport();

  await button.click();
  await menu.getByRole("link", { name: "Pilot price" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/#pilot$/);
  await expect(page.getByRole("heading", { name: "See your side of it." })).toBeInViewport();
});

test("the header has a ground of its own as soon as words come under it", async ({ page }) => {
  await page.goto("/");
  await expectWholePage(page);
  const ground = () =>
    page
      .getByRole("banner")
      .evaluate((header) => Number(getComputedStyle(header, "::before").opacity));
  const scrollTo = (top: number) =>
    page.evaluate((to) => window.scrollTo({ top: to, behavior: "instant" }), top);
  expect(await ground()).toBe(0);
  const words = await title(page).boundingBox();
  await scrollTo((words?.y ?? 0) - 40);
  await expect.poll(ground).toBe(1);
  await scrollTo(0);
  await expect.poll(ground).toBe(0);
  // One long jump past all of the opening counts as well.
  await page.locator("#pilot").evaluate((part) => part.scrollIntoView({ behavior: "instant" }));
  await expect.poll(ground).toBe(1);
});

test("on a phone, the way into the workspace goes from the opening into the header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expectWholePage(page);
  const way = page.getByRole("banner").getByRole("link", { name: "Open workspace" });
  const first = page.locator("#top").getByRole("link", { name: "Open workspace" });
  await expect(first).toBeInViewport();
  await expect(way).toBeHidden();
  const top = (await first.boundingBox())?.y ?? 0;
  await page.evaluate((to) => scrollTo({ top: to, behavior: "instant" }), top - 20);
  await expect(way).toBeVisible();
  await page.locator("#truth").evaluate((part) => part.scrollIntoView({ behavior: "instant" }));
  await way.click();
  await expect(page).toHaveURL(/\/data$/);
});

test("on a phone, the eight roles are in sight at once, whole, and the answer follows them", async ({
  page,
}) => {
  for (const [width, height] of [
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const roles = page.getByRole("region", { name: /Everyone thinks in something else/ });
    const names = roles.getByRole("group", { name: "Choose a role" });
    await names.evaluate((part) => part.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(names.locator("label")).toHaveCount(8);
    for (const label of await names.locator("label").all()) {
      await expect(label).toBeInViewport({ ratio: 0.99 });
      expect(await label.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0);
      expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await choose(names, "Business owner");
    await expect(roles.getByText("How much are we waiting to be paid?")).toBeInViewport();
  }
});

test("on a phone, the views of the two people take turns, and the record stays", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const truth = page.getByRole("region", { name: "Different views. The same truth." });
  const whose = truth.getByRole("group", { name: "Whose view" });
  const board = truth.getByRole("group", { name: /^People lead/ });
  const list = truth.locator("[lang=ar]");
  await expect(board).toBeVisible();
  await expect(list).toBeHidden();
  await choose(board, /^Candidate 09/);

  await choose(whose, "Interviewer");
  await expect(board).toBeHidden();
  await expect(list.locator(".is-lit")).toBeVisible();
  await expect(list.locator(".is-lit")).toContainText("Candidate 09");
  await expect(truth.getByRole("heading", { name: "Candidate 09" })).toBeVisible();
  await choose(whose, "People lead");
  await expect(list).toBeHidden();
  await expect(board).toContainText("01000000009");
});

test("the steps lead to every part of the example, and nothing moves below it", async ({
  page,
}) => {
  await page.goto("/");
  await expectWholePage(page);
  const how = page.locator("#how");
  const agent = how.getByRole("group", { name: "MySide agent" });
  const steps = how.locator(".how-steps");
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    const place = () => steps.evaluate((part) => part.getBoundingClientRect().top + scrollY);
    const before = await place();
    for (const [name, said] of [
      ["See it before it's yours", "Your view hasn't changed yet."],
      ["You decide", "Remember this from now on?"],
      ["It remembers, if you agree", "Remembered. You can change this in settings."],
      ["Say what you need", "Show my tasks as cards, urgent ones first"],
    ] as const) {
      const step = steps.getByRole("button", { name });
      await step.click();
      await expect(step).toHaveAttribute("aria-current", "step");
      await expect(agent).toContainText(said);
      expect(await place()).toBeCloseTo(before, 0);
    }
  }
});

test("whoever presses faster than the example moves gets what they pressed last", async ({
  page,
}) => {
  await page.goto("/");
  await expectWholePage(page);
  const steps = page.locator("#how .how-steps");
  await steps.evaluate((part) => part.scrollIntoView({ block: "end", behavior: "instant" }));
  const places = await steps.getByRole("button").evaluateAll((all) =>
    all.map((one) => {
      const { left, top, width, height } = one.getBoundingClientRect();
      return [left + width / 2, top + height / 2] as const;
    }),
  );
  // Where somebody's hand is, whatever the browser holds in front of the page at that moment.
  for (const index of [1, 2, 3, 0, 2]) {
    await page.mouse.click(...(places[index] ?? [0, 0]));
  }
  await expect(steps.getByRole("button", { name: "You decide" })).toHaveAttribute(
    "aria-current",
    "step",
  );
  await expect(page.locator(".how-window")).toHaveAttribute("data-step", "keep");
});

test("the footer leads to MySide AI's own profiles", async ({ page }) => {
  await page.goto("/");
  const profiles = page.getByRole("contentinfo").getByRole("link", { name: /^MySide AI on / });
  await expect(profiles).toHaveCount(3);
  for (const [name, address] of [
    ["X", "https://x.com/MySideAI"],
    ["Instagram", "https://www.instagram.com/mysideai/"],
    ["GitHub", "https://github.com/saheramr137/MySide-AI-Hackmas"],
  ] as const) {
    const profile = page.getByRole("link", { name: `MySide AI on ${name}`, exact: true });
    await expect(profile).toHaveAttribute("href", address);
    // Large enough for a thumb.
    const box = await profile.boundingBox();
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(44);
  }
});

test("the example says its request once, waits for a decision, and nothing keeps moving", async ({
  page,
}) => {
  await page.goto("/");
  // The light passes over the line of people one time.
  await expect(page.locator(".scene")).toHaveAttribute("data-lights", "true", { timeout: 10_000 });
  await expect.poll(() => moving(page)).toBe(0);

  const agent = page.getByRole("group", { name: "MySide agent" });
  await expect(agent.getByRole("button", { name: "Send" })).toBeVisible();
  await agent.evaluate((bar) => bar.scrollIntoView({ block: "center", behavior: "instant" }));
  await expect(agent.getByRole("button", { name: "Keep this view" })).toBeVisible({
    timeout: 10_000,
  });
  await expect.poll(() => moving(page)).toBe(0);
  // It never decides by itself.
  await page.waitForTimeout(2500);
  await expect(agent.getByRole("button", { name: "Keep this view" })).toBeVisible();
});

test("each of the page's files is asked for once, and none of the workspace's", async ({
  page,
  served,
}) => {
  const files: string[] = [];
  const pictures: string[] = [];
  page.on("request", (request) => {
    const file = new URL(request.url()).pathname;
    files.push(file);
    if (request.resourceType() === "image") pictures.push(file);
  });
  await page.goto("/");
  await expect(page.locator(".scene")).toHaveAttribute("data-lights", /true|passing/);
  await expectWholePage(page);
  // The browser is told about the first picture before the page's code. Both have to mean the same file.
  expect(pictures.filter((file) => /\/queue-(phone|1500|2200)/.test(file))).toHaveLength(1);
  // Vite serves every source file by itself, so there is nothing to compare.
  if (served === "production") {
    const built = files.filter((file) => file.startsWith("/assets/"));
    expect(built.toSorted()).toEqual([...new Set(built)].toSorted());
    expect(built.filter((file) => /workspace|orders|data-page/.test(file))).toEqual([]);
  }
});

test.describe("for those who asked for less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("a request becomes a proposal and a preview, and only the reader keeps it", async ({
    page,
  }) => {
    await page.goto("/");
    const agent = page.getByRole("group", { name: "MySide agent" });
    const example = page.getByRole("figure").filter({ has: agent });
    const press = (name: string) => agent.getByRole("button", { name }).click();
    await agent.evaluate((bar) => bar.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect(example.getByRole("table", { name: "Tasks" })).toBeVisible();

    await press("العربية");
    await expect(agent).toContainText("اعرض مهامي كبطاقات، العاجلة أولًا");
    await press("Send");
    await expect(agent).toBeFocused();
    await expect(agent).toContainText("Your view hasn't changed yet.");
    // The same four tasks both times.
    const versions = example.getByRole("group", { name: "Compare versions" });
    await expect(versions.getByText("4 of 4 visible")).toHaveCount(2);
    await expect(example.getByRole("table")).toHaveCount(0);
    await expect(example.getByRole("list", { name: "Tasks" }).getByRole("listitem")).toHaveCount(4);
    await versions.getByRole("radio", { name: /^Your view now/ }).check();
    await expect(example.getByRole("table", { name: "Tasks" })).toBeVisible();

    await press("Cancel");
    await expect(agent).toContainText("Cancelled. Nothing changed.");
    await press("Send");
    await press("Keep this view");
    await expect(agent).toContainText("Remember this from now on?");
    await press("Remember");
    await expect(agent).toContainText("Remembered. You can change this in settings.");
    await expect(agent).toBeFocused();
    await press("Start again");
    await expect(example.getByRole("table", { name: "Tasks" })).toBeVisible();
  });

  test("the example answers a decision in the language that the page has now", async ({ page }) => {
    await page.goto("/");
    await expectWholePage(page);
    const agent = page.locator(".how-bar");
    for (const name of ["Send", "Keep this view", "Remember"]) {
      await agent.getByRole("button", { name }).click();
    }
    await expect(agent).toContainText("Remembered. You can change this in settings.");
    await page.getByRole("contentinfo").getByRole("button", { name: "العربية" }).click();
    await expect(agent).toContainText("تم التذكّر. يمكنك تغيير ذلك من الإعدادات.");
    await expect(agent).toContainText("ستبدأ قائمتك القادمة بهذا الشكل.");
    await expect(agent).not.toContainText("Remembered");
  });
});

/** A desktop, a low laptop, a tablet held either way, and three phones. */
const WINDOWS = [
  [1440, 900],
  [1366, 650],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [375, 667],
  [320, 640],
] as const;

for (const locale of ["en-US", "ar-EG"]) {
  test.describe(locale, () => {
    test.use({ locale });

    test("every name in sight in the opening is whole and can be pressed", async ({ page }) => {
      await page.goto("/");
      await expect(title(page)).toBeVisible();
      // Until its own font is there, the title is wider and reaches into the picture.
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height });
        const names = await page.evaluate(() =>
          [...document.querySelectorAll("a.shadow-name")]
            .filter((name) => getComputedStyle(name).visibility === "visible")
            .map((name) => {
              const { left, top, right, bottom } = name.getBoundingClientRect();
              const [x, y] = [(left + right) / 2, (top + bottom) / 2];
              const isInSight = x > 0 && x < innerWidth && y > 0 && y < innerHeight;
              const isFree = name.contains(document.elementFromPoint(x, y));
              const words = document.createRange();
              words.selectNodeContents(name);
              const written = words.getBoundingClientRect();
              const isWhole = written.left >= 0 && written.right <= innerWidth;
              return { text: name.textContent, isInSight, isFree, isWhole };
            })
            .filter(({ isInSight }) => isInSight),
        );
        const size = `${String(width)} × ${String(height)}`;
        expect(names.length, size).toBeGreaterThan(0);
        expect(
          names.filter(({ isFree, isWhole }) => !isFree || !isWhole),
          size,
        ).toEqual([]);
      }
    });

    test("no words of the opening lie on the reader's own figure", async ({ page }) => {
      await page.goto("/");
      await expect(title(page)).toBeVisible();
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height });
        const covering = await page.evaluate(() => {
          const scene = document.querySelector(".scene")?.getBoundingClientRect() ?? new DOMRect();
          // The person in orange, in the units of the picture: it is 2324 wide, and mirrored in Arabic.
          const unit = scene.width / 2324;
          const isMirrored = document.documentElement.dir === "rtl";
          const left = isMirrored ? scene.right - 912 * unit : scene.left + 828 * unit;
          const right = left + 84 * unit;
          const top = scene.top + 836 * unit;
          const bottom = top + 234 * unit;
          const range = document.createRange();
          return [...document.querySelectorAll(".opening-copy > p, .opening-ways > *")]
            .filter((words) => {
              range.selectNodeContents(words);
              return [...range.getClientRects()].some(
                (line) =>
                  line.left < right && line.right > left && line.top < bottom && line.bottom > top,
              );
            })
            .map((words) => words.textContent);
        });
        expect(covering, `${String(width)} × ${String(height)}`).toEqual([]);
      }
    });
  });
}

for (const [locale, colorScheme] of [
  ["en-US", "light"],
  ["en-US", "dark"],
  ["ar-EG", "light"],
  ["ar-EG", "dark"],
] as const) {
  test.describe(`${locale} ${colorScheme}`, () => {
    test.use({ locale, colorScheme, contextOptions: { reducedMotion: "reduce" } });

    test("the landing page is still, accessible, and fits every screen", async ({ page }) => {
      await page.goto("/");
      await expect(title(page)).toBeVisible();
      await expect(page.locator(".scene")).toHaveAttribute("data-lights", "true");
      await expectWholePage(page);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      // It has not said anything by itself.
      const agent = page.locator(".how-bar");
      await agent.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await expect(page.locator(".how-window")).toHaveAttribute("data-step", "say");
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);

      for (const [width, height] of [
        [1280, 800],
        [1024, 768],
        [768, 1024],
        [390, 800],
        [320, 800],
        [320, 640],
      ] as const) {
        await page.setViewportSize({ width, height });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBe(0);
        const cutOff = await page
          .locator(".choices label")
          .evaluateAll((labels) =>
            labels.filter((one) => one.scrollWidth > one.clientWidth).map((one) => one.textContent),
          );
        expect(cutOff, `${String(width)} × ${String(height)}`).toEqual([]);
      }
    });
  });
}
