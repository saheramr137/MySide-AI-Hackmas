import type { DatasetListResponse } from "@myside/contracts";
import type { Page } from "@playwright/test";
import { bakeryWordsIn } from "../../../api/tests/bakery-words";
import { expect, test } from "./app";

/*
 * MySide is for people of any trade. Here every page is read as people see and hear it, in both languages: the text, the names that a
 * screen reader says, and the descriptions of pictures. What people import may hold any word, and is shown as they wrote it.
 */

const LOCALES = { "en-US": "en", "ar-EG": "ar" } as const;

/** Everything that a page says, whether it can be seen, heard, or appears with the mouse over it. */
const saidOn = (page: Page) =>
  page.evaluate(() => {
    const names = ["aria-label", "aria-description", "title", "alt", "placeholder", "content"];
    const said = [...document.querySelectorAll("*")].flatMap((element) =>
      names.flatMap((name) => element.getAttribute(name) ?? []),
    );
    return [document.title, document.body.innerText, ...said].join("\n");
  });

async function expectNeutral(page: Page, language: "en" | "ar") {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Nothing is still on its way.
  await expect(page.getByText(/…$/).filter({ visible: true })).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", language);
  if (language === "ar") {
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  }
  const said = await saidOn(page);
  expect(said.length).toBeGreaterThan(100);
  expect(bakeryWordsIn(said), page.url()).toEqual([]);
}

for (const [locale, language] of Object.entries(LOCALES) as ["en-US" | "ar-EG", "en" | "ar"][]) {
  const words = {
    en: {
      ...{ accounts: "Choose an account", operator: "Team operator", batch: "Batch 1" },
      ...{ demo: "Try the live demo", about: /Everything here is made up/, keep: "Keep this view" },
      ...{ full: "Only show full batches", hidden: "2 units for John would be out of sight" },
      ...{ complete: "Mark as completed", confirm: "Record as completed", empty: "No orders yet." },
      done: "Just completed: 4 units for Sarah and 2 units for John.",
      ...{ create: "Create an account", nothing: "Nothing of your own here yet." },
      submit: "Import this data",
    },
    ar: {
      ...{ accounts: "اختر حسابًا", operator: "مسؤول التشغيل", batch: "الدفعة ١" },
      ...{ demo: "جرّب MySide الآن", about: /كل ما هنا خيالي/, keep: "الاحتفاظ بهذا العرض" },
      ...{ full: "اعرض الدفعات الممتلئة فقط", hidden: "لن ترى وحدتين لـ John" },
      ...{ complete: "تسجيل كمنجزة", confirm: "تأكيد الإنجاز", empty: "لا توجد طلبات بعد." },
      done: /تم إنجاز: ٤ وحدات لـ Sarah ووحدتين لـ John/,
      ...{ create: "إنشاء حساب", nothing: "لا توجد بيانات خاصة بك هنا بعد." },
      submit: "استورد هذه البيانات",
    },
  }[language];

  test.describe(`before anybody signs in, ${locale}`, () => {
    test.use({ as: null, locale });

    test("the first page and the accounts are of no trade", async ({ page }) => {
      await page.goto("/");
      for (let end = 0; end < 40; end++) await page.mouse.wheel(0, 900);
      await expectNeutral(page, language);

      await page.goto("/orders");
      await expect(page.getByRole("heading", { name: words.accounts })).toBeVisible();
      for (const role of await page.getByRole("list").getByRole("button").all()) {
        await role.focus();
        await expectNeutral(page, language);
      }
      await expect(page.getByRole("button", { name: words.operator })).toBeVisible();
    });
  });

  test.describe(`the demonstration of a visitor, ${locale}`, () => {
    test.use({ as: null, visitorDemos: true, locale });

    test("says that it is made up, and is of no trade on any page", async ({ page }) => {
      test.slow();
      await page.goto("/");
      await page.getByRole("button", { name: words.demo }).first().click();
      await expect(page).toHaveURL(/\/data$/);
      await expect(page.getByText(words.about)).toBeVisible();
      const { datasets } = await page.evaluate(async () => {
        const answer = await fetch("/api/datasets", { headers: { "x-myside-demo": "owner" } });
        return (await answer.json()) as DatasetListResponse;
      });
      expect(datasets.length).toBeGreaterThan(5);
      const examples = datasets.map(({ id }) => `/data/${id}`);
      for (const path of ["/data", ...examples, "/orders", "/tasks", "/settings"]) {
        await page.goto(path);
        await expectNeutral(page, language);
        await expect(page.getByText(words.about)).toBeVisible();
      }
      for (const path of ["/data", "/orders", "/tasks", "/settings"]) {
        await page.goto(`${path}?demo=baker`);
        await expectNeutral(page, language);
      }
    });

    test("plans and completes work in units and batches, up to what was hidden", async ({
      page,
    }) => {
      await page.goto("/");
      await page.getByRole("button", { name: words.demo }).first().click();
      await expect(page).toHaveURL(/\/data$/);
      await page.goto("/orders?demo=baker");
      for (const request of [language === "en" ? "batches of 6" : "دفعات سعتها 6", words.full]) {
        await page.getByRole("textbox").fill(request);
        await page.getByRole("textbox").press("Enter");
        await expect(page.getByText(request).first()).toBeVisible();
        if (request === words.full) break;
        await page.getByRole("button", { name: words.keep }).click();
      }
      // The engine found it in the records: nothing is prepared.
      await expect(page.getByText(words.hidden, { exact: false }).first()).toBeVisible();
      await expectNeutral(page, language);

      await page.goto("/orders");
      await expect(page.getByRole("heading", { name: words.batch })).toBeVisible();
      await page.getByRole("button", { name: words.complete }).first().click();
      await page.getByRole("button", { name: words.confirm }).click();
      await expect(page.getByText(words.done)).toBeVisible();
      await expectNeutral(page, language);
    });
  });

  test.describe(`a new account, ${locale}`, () => {
    test.use({ as: null, hasBox: true, account: "new", locale });

    /** Leaves for the page of the service, chooses a person there, and comes back. */
    const enter = async (page: Page, person: string) => {
      await page.goto("/data");
      await page.getByRole("link", { name: words.create }).click();
      await page.getByRole("link", { name: person, exact: true }).click();
      await expect(page).toHaveURL(/\/data$/);
    };

    test("of one person starts empty, and shows what they bring as they wrote it", async ({
      page,
    }) => {
      await enter(page, "Salma");
      await expect(page.getByText(words.nothing)).toBeVisible();
      await expect(page.locator('main a[href^="/data/example"]')).toHaveCount(0);
      for (const path of ["/data", "/data/import", "/settings"]) {
        await page.goto(path);
        await expectNeutral(page, language);
      }

      // These words are the person's own, and so is the trade.
      const file = [
        "Date,Baker's shop,Trays",
        "2026-10-02,Bakery on 5th,3",
        "2026-10-09,مخبز النيل,12",
        "2026-11-06,Cookies & ovens,7",
        "2026-11-20,Bakery on 5th,4",
        "2026-12-04,مخبز النيل,9",
        "2026-12-11,Cookies & ovens,2",
      ].join("\n");
      await page.goto("/data/import");
      await page.locator('input[type="file"]').setInputFiles({
        ...{ name: "Bakery visits.csv", mimeType: "text/csv", buffer: Buffer.from(file) },
      });
      await page.getByRole("button", { name: words.submit }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Bakery visits");
      await page
        .getByRole("button", { name: /Baker's shop/ })
        .first()
        .click();
      for (const name of ["Bakery on 5th", "مخبز النيل", "Cookies & ovens"]) {
        await expect(page.getByRole("row", { name })).toBeVisible();
      }
    });

    test("of an owner has no order or task, and no capacity that nobody gave", async ({ page }) => {
      await enter(page, "Nadia");
      for (const path of ["/orders", "/tasks", "/orders/import", "/orders/report", "/settings"]) {
        await page.goto(path);
        await expectNeutral(page, language);
        if (path === "/orders") await expect(page.getByText(words.empty)).toBeVisible();
      }
      await expect(page.getByRole("spinbutton")).toHaveValue("");
    });
  });
}
