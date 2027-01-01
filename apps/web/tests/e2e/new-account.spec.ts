import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * An installation that has just been set up, where people register: by invitation, or without one. The real integration with its
 * SDK runs against a stand-in for WorkOS, on which a person is chosen in place of proving who they are. It is no proof that WorkOS
 * agrees.
 */

const LESSONS = [
  "Lesson,Subject,Hours",
  "2026-10-05,Physics,1.5",
  "2026-10-12,Music,2",
  "2026-11-02,Physics,1",
  "2026-12-14,Music,1.5",
].join("\n");

const WORDS = {
  en: {
    signIn: "Continue to sign in",
    create: "Create an account",
    open: "Open workspace",
    who: {
      new: /^Access is by invitation\./,
      open: /^Anyone can register, without an invitation\./,
    },
    both: /for individuals and teams/,
    denied: "This account has no access to MySide.",
    unverified: "Your email address isn't confirmed yet.",
    full: "New accounts aren't available right now.",
    workspace: "Your workspace",
    nothing: "Nothing of your own here yet.",
    importFile: "Import a CSV file",
    submit: "Import this data",
    keep: "Keep this view",
    name: "Name of the view",
    confirm: "Keep",
    kept: "Kept in your workspace.",
    signOut: "Sign out",
    notLoaded: "Your data could not be loaded.",
    noOrders: "No orders yet.",
  },
  ar: {
    signIn: "المتابعة إلى تسجيل الدخول",
    create: "إنشاء حساب",
    open: "افتح مساحة العمل",
    who: { new: /^الدخول متاح بدعوة\./, open: /^التسجيل متاح للجميع دون دعوة\./ },
    both: /للأفراد والفرق/,
    denied: "لا يملك هذا الحساب صلاحية الدخول إلى MySide.",
    unverified: "لم يتأكد بريدك الإلكتروني بعد.",
    full: "لا تتوفر حسابات جديدة الآن.",
    workspace: "مساحة عملك",
    nothing: "لا توجد بيانات خاصة بك هنا بعد.",
    importFile: "استيراد ملف CSV",
    submit: "استورد هذه البيانات",
    keep: "احتفظ بهذا العرض",
    name: "اسم العرض",
    confirm: "احتفظ به",
    kept: "محفوظ في مساحة عملك.",
    signOut: "تسجيل الخروج",
    notLoaded: "تعذّر تحميل بياناتك.",
    noOrders: "لا توجد طلبات بعد.",
  },
} as const;
type Words = (typeof WORDS)["en" | "ar"];

test.use({ as: null, hasBox: true });

/** Leaves for the page of the service, chooses a person there, and comes back. */
async function enter(page: Page, link: string, person: string) {
  await page.getByRole("link", { name: link }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Stand-in for WorkOS");
  await page.getByRole("link", { name: person, exact: true }).click();
}
const signOut = async (page: Page, words: Words) => {
  await page.goto("/settings");
  await page.getByRole("button", { name: words.signOut }).first().click();
  await expect(page.getByRole("link", { name: words.create })).toBeVisible();
};
const expectWellMade = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
  for (const width of [390, 320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${width}`).toBe(0);
  }
};
const records = async (page: Page, path: string) =>
  (await page.request.get(path)).json() as Promise<Record<string, unknown>>;

for (const [locale, words, account] of [
  ["en-US", WORDS.en, "new"],
  ["ar-EG", WORDS.ar, "new"],
  ["en-US", WORDS.en, "open"],
  ["ar-EG", WORDS.ar, "open"],
] as const) {
  test.describe(`${locale}, ${account === "open" ? "anyone" : "by invitation"}`, () => {
    test.use({ locale, account, contextOptions: { reducedMotion: "reduce" } });

    test("somebody registers, starts with nothing, and finds their own work again", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(page.locator("#top")).toContainText(words.both);
      await page.getByRole("link", { name: words.open }).first().click();
      await expect(page.getByText(words.who[account])).toBeVisible();
      await expect(page).toHaveURL(/\/data$/);
      await expectWellMade(page);
      await page.getByRole("link", { name: words.create }).click();
      expect(new URL(page.url()).searchParams.get("screen_hint")).toBe("sign-up");
      await page.goBack();
      await enter(page, words.create, "Salma");

      // Back on the same address, with nothing that anybody made up.
      await expect(page).toHaveURL(/\/data$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(words.workspace);
      await expect(page.getByText(words.nothing)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/made-up|غير حقيقي/);
      await expect(page.locator('main a[href^="/data/example"]')).toHaveCount(0);
      expect(await records(page, "/api/datasets")).toMatchObject({ datasets: [], canImport: true });
      expect(await records(page, "/api/me")).toMatchObject({
        ...{ user: { name: "Salma" }, role: "personal", permissions: ["datasets.import"] },
      });
      for (const path of ["/api/orders", "/api/tasks"]) {
        expect((await page.request.get(path)).status(), path).toBe(403);
      }
      await expectWellMade(page);

      await page.getByRole("link", { name: words.importFile }).first().click();
      await page.locator('input[type="file"]').setInputFiles({
        ...{ name: "Lessons.csv", mimeType: "text/csv", buffer: Buffer.from(LESSONS) },
      });
      await page.getByRole("button", { name: words.submit }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lessons");
      const address = page.url();
      await page
        .getByRole("button", { name: /Subject/ })
        .first()
        .click();
      await expect(page.getByRole("row", { name: /Physics/ })).toBeVisible();
      await page.getByRole("button", { name: words.keep }).click();
      await page.getByRole("textbox", { name: words.name }).fill("By subject");
      await page.getByRole("button", { name: words.confirm, exact: true }).click();
      await expect(page.getByText(words.kept)).toBeVisible();

      // Another account finds neither the file nor the view.
      await signOut(page, words);
      await enter(page, words.create, "Omar");
      await expect(page.getByText(words.nothing)).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/Lessons|By subject/);
      await page.goto(address);
      await expect(page.getByText(words.notLoaded)).toBeVisible();

      // The first one signs in and goes on.
      await signOut(page, words);
      await enter(page, words.signIn, "Salma");
      await page.getByRole("link", { name: /By subject/ }).click();
      await expect(page.getByRole("row", { name: /Physics/ })).toBeVisible();
    });

    for (const [person, reason] of [
      ["Hana", "a role that this app does not know"],
      ["Ziad", "another organization"],
    ] as const) {
      test(`nobody comes in with ${reason}`, async ({ page }) => {
        await page.goto("/data");
        await enter(page, words.create, person);
        await expect(page.getByRole("alert")).toContainText(words.denied);
        expect((await page.request.get("/api/me")).status()).toBe(401);
      });
    }

    if (account === "open") {
      test("somebody who can't come in reads why, and others are not kept from it", async ({
        page,
      }) => {
        await page.goto("/data");
        await enter(page, words.create, "Adam");
        await expect(page.getByRole("alert")).toContainText(words.unverified);
        await expectWellMade(page);
        for (const person of ["Salma", "Omar"]) {
          await enter(page, words.create, person);
          await expect(page.getByText(words.nothing)).toBeVisible();
          await signOut(page, words);
        }
        // This installation has room for two. People read it before they register for nothing, and after.
        await page.goto("/data");
        await page.getByRole("link", { name: words.create }).click();
        await expect(page.getByRole("alert")).toContainText(words.full);
        await expect(page.getByRole("link", { name: words.create })).toHaveCount(0);
        await enter(page, words.signIn, "Yara");
        await expect(page.getByRole("alert")).toContainText(words.full);
        expect((await page.request.get("/api/me")).status()).toBe(401);
        await expectWellMade(page);
        await enter(page, words.signIn, "Omar");
        await expect(page.getByText(words.nothing)).toBeVisible();
      });
    }

    test("an owner has no order, task or example before the first real one", async ({ page }) => {
      await page.goto("/data");
      await enter(page, words.create, "Nadia");
      await expect(page.getByText(words.nothing)).toBeVisible();
      expect(await records(page, "/api/orders")).toMatchObject({ orders: [] });
      for (const path of ["/orders", "/tasks", "/settings"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("main")).not.toContainText(/made-up|غير حقيقي/);
        await expect(page.getByRole("button", { name: /Reset|إعادة/ })).toHaveCount(0);
        if (path === "/orders") await expect(page.getByText(words.noOrders)).toBeVisible();
        await expectWellMade(page);
      }
    });
  });
}
