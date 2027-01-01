import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./app";

/*
 * The voice, from a recording to what is heard. The server, the rules and the browser's sound are real. What the model, the
 * recognition and the voices "say" is scripted by stand-ins, so nothing here shows how well a provider understands or sounds.
 */

test.use({
  hasModel: true,
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
});

const byCarrier = {
  kind: "summary",
  groupBy: [{ field: "Carrier" }],
  measures: [{ as: "shipments", op: "count" }],
  sort: [{ by: "shipments", direction: "desc" }],
};
/** "شركة" is no name of a column, so the model has to say what it means. */
const byCarrierInArabic = {
  ...byCarrier,
  groupBy: [{ field: "Carrier", said: "لكل شركة", names: ["carrier", "شركة"], orElse: [] }],
};
const total = {
  kind: "summary",
  measures: [{ as: "total", op: "sum", field: "Cost (EGP)" }],
};

async function ask(page: Page, text: string) {
  await page.getByRole("textbox").fill(text);
  await page.getByRole("textbox").press("Enter");
}
const listen = (page: Page) => page.getByRole("button", { name: "Listen", exact: true });
const stop = (page: Page) => page.getByRole("main").getByRole("button", { name: "Stop" });
/** What this page asks the server for sound. */
function soundsAsked(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/speech/audio")) asked.push(request.postData() ?? "");
  });
  return asked;
}
const expectAccessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
};

/** Voices as a browser lists them: one that works on the device, and one that sends the text to its maker. */
const withDeviceVoices = (page: Page) =>
  page.addInitScript(() => {
    const voice = (name: string, localService: boolean) => ({
      ...{ name, voiceURI: name, lang: "en-US", localService, default: false },
    });
    const said: string[] = [];
    Object.assign(window, {
      said,
      SpeechSynthesisUtterance: class {
        constructor(readonly text: string) {}
      },
    });
    Object.assign(speechSynthesis, {
      getVoices: () => [voice("Online Olivia", false), voice("Home Henry - English", true)],
      cancel: () => undefined,
      speak: (utterance: { text: string; voice: { name: string }; onend: () => void }) => {
        said.push(`${utterance.voice.name}: ${utterance.text}`);
        setTimeout(() => utterance.onend(), 300);
      },
    });
  });
/** A device without any voice, whatever the computer has on which this runs. */
const withoutDeviceVoices = (page: Page) =>
  page.addInitScript(() => {
    Object.assign(speechSynthesis, { getVoices: () => [] });
  });
const saidOnDevice = (page: Page) =>
  page.evaluate(() => (window as unknown as { said: string[] }).said);

test.describe("with voices of providers", () => {
  test.use({ voices: "deepgram,gemini" });

  test("an answer is heard only after a click, with its words, and can be stopped", async ({
    page,
    providers,
  }) => {
    const asked = soundsAsked(page);
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    await expect(page.getByRole("region", { name: "Answer" })).toContainText("Nile Express");
    // Nothing speaks on its own.
    await expect(listen(page)).toBeVisible();
    expect(asked).toEqual([]);

    await listen(page).click();
    await expect(page.getByText("Speaking", { exact: true })).toBeVisible();
    await expect(page.getByText("Athena, by Deepgram")).toBeVisible();
    const words = "Nile Express, 5; Delta Cargo, 4; Swift Post, 3.";
    await expect(page.getByText(words)).toBeVisible();
    // It ends by itself, and the words stay until somebody closes them.
    await expect(page.getByText("What MySide said")).toBeVisible();
    expect(providers.voices.read).toHaveLength(1);
    expect(providers.voices.read[0]?.text).toContain(words);
    expect(asked[0]).not.toContain("Nile");
    await expect(listen(page)).toBeFocused();

    providers.voices.seconds = 60;
    await listen(page).click();
    await expect(page.getByText("Speaking", { exact: true })).toBeVisible();
    await stop(page).click();
    await expect(page.getByText(words)).toHaveCount(0);
    await expect(listen(page)).toBeFocused();
  });

  test("what is private stays on the page, and no voice gets it", async ({ page, providers }) => {
    const asked = soundsAsked(page);
    await page.goto("/data/example-shipments");
    providers.will("plan_query", total);
    await ask(page, "What did they cost?");
    await expect(page.getByRole("region", { name: "What did they cost?" })).toContainText("3,147");
    await listen(page).click();
    await expect(page.getByText("This can hold something private")).toBeVisible();
    expect(asked).toEqual([]);
    expect(providers.voices.read).toEqual([]);
  });

  test("a kept view and a proposal can be heard too", async ({ page, providers }) => {
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    await page.getByRole("button", { name: "Keep this view" }).click();
    await page.getByRole("textbox", { name: /name/i }).fill("Carriers");
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: /Open/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Carriers");
    await listen(page).click();
    await expect(page.getByText("Athena, by Deepgram")).toBeVisible();
    await expect(page.getByText("What MySide said")).toBeVisible();

    await page.goto("/orders");
    providers.will("propose_view", {
      workspace: "orders",
      component: "table",
      filter: "all",
      sort: "original",
      groupSize: null,
    });
    await ask(page, "Only show full batches");
    const proposal = page.getByRole("group", { name: "Proposed view" });
    await expect(proposal).toBeVisible();
    await listen(page).click();
    await expect(page.getByText("Athena, by Deepgram")).toBeVisible();
    expect(providers.voices.read).toHaveLength(2);
  });

  test("while it speaks, everybody can use the page", async ({ page, providers }) => {
    providers.voices.seconds = 60;
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    await listen(page).click();
    await expect(page.getByText("Speaking", { exact: true })).toBeVisible();
    await expectAccessible(page);
  });
});

test.describe("what somebody has imported", () => {
  test.use({ voices: "deepgram,gemini" });

  const LESSONS = "Lesson,Subject\n2026-10-05,Physics\n2026-10-12,Music\n2026-11-02,Physics\n";
  async function bring(page: Page) {
    await page.goto("/data/import");
    await page.locator('input[type="file"]').setInputFiles({
      ...{ name: "Lessons.csv", mimeType: "text/csv", buffer: Buffer.from(LESSONS) },
    });
    await page.getByRole("button", { name: "Import this data" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lessons");
  }
  const bySubject = {
    kind: "summary",
    groupBy: [{ field: "Subject" }],
    measures: [{ as: "lessons", op: "count" }],
    sort: [{ by: "lessons", direction: "desc" }],
  };

  test("is read only after a press, and only by a voice of the device", async ({
    page,
    providers,
  }) => {
    const asked = soundsAsked(page);
    await withDeviceVoices(page);
    await page.goto("/settings");
    await page.getByRole("switch", { name: "Read new answers aloud" }).click();
    await bring(page);
    providers.will("plan_query", bySubject);
    await ask(page, "Lessons for each subject");
    await expect(page.getByText("never read aloud on its own")).toBeVisible();
    expect(await saidOnDevice(page)).toEqual([]);

    await listen(page).click();
    await expect(page.getByText("Home Henry, a voice of this device")).toBeVisible();
    await expect(page.getByText("What MySide said")).toBeVisible();
    expect(await saidOnDevice(page)).toEqual([
      expect.stringMatching(/^Home Henry.*Physics, 2; Music, 1/),
    ]);
    expect(asked).toEqual([]);
    expect(providers.voices.read).toEqual([]);
    await expectAccessible(page);
  });

  test("stays on the page without such a voice, also if providers could read it", async ({
    page,
    providers,
  }) => {
    const asked = soundsAsked(page);
    await withoutDeviceVoices(page);
    await bring(page);
    providers.will("plan_query", bySubject);
    await ask(page, "Lessons for each subject");
    await listen(page).click();
    await expect(
      page.getByText("Only a voice of this device may read what you imported"),
    ).toBeVisible();
    expect(asked).toEqual([]);
    expect(providers.voices.read).toEqual([]);
  });
});

test.describe("speaking and listening by turns", () => {
  test.use({ voices: "deepgram,gemini", hasSpeech: true });

  test("a recording ends the sound, and nothing starts before it is over", async ({
    page,
    providers,
  }) => {
    providers.voices.seconds = 60;
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    await listen(page).click();
    await expect(page.getByText("Speaking", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Speak", exact: true }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(page.getByText("Speaking", { exact: true })).toHaveCount(0);
    await expect(listen(page)).toBeDisabled();
    await page.getByRole("button", { name: "Discard" }).click();
    await expect(listen(page)).toBeEnabled();
    expect(providers.speech.recordings).toEqual([]);
  });

  test("turning a recording into text can be stopped, and nothing is sent", async ({
    page,
    providers,
  }) => {
    await page.route("**/api/agent/transcribe?*", () => undefined);
    await page.goto("/data/example-shipments");
    await page.getByRole("textbox").fill("How many");
    await page.getByRole("button", { name: "Speak", exact: true }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("Turning your recording into text…")).toBeVisible();
    await expectAccessible(page);
    await page.getByRole("button", { name: "Stop, and forget this recording" }).click();
    await expect(page.getByRole("textbox")).toHaveValue("How many");
    await expect(page.getByRole("textbox")).toBeFocused();
    // A press that ends on the button for sending, which comes into the same place, would have asked by now.
    await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
    await expect(page.getByRole("log").getByText("How many")).toHaveCount(0);
    expect(providers.requests).toEqual([]);
  });

  test("an answer to a question in Arabic is heard in Arabic, also on an English page", async ({
    page,
    providers,
  }) => {
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrierInArabic);
    await ask(page, "كام شحنة لكل شركة؟");
    await listen(page).click();
    await expect(page.getByText("Advisor, by Google")).toBeVisible();
    expect(providers.voices.read[0]?.text).toMatch(/\p{Script=Arabic}/u);
    await page.goto("/settings");
    await page.getByRole("combobox", { name: "Language of the voice" }).selectOption("English");
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrierInArabic);
    await ask(page, "كام شحنة لكل شركة؟");
    await listen(page).click();
    await expect(page.getByText("Athena, by Deepgram")).toBeVisible();
  });
});

test.describe("in Arabic, on a phone", () => {
  test.use({
    voices: "gemini",
    hasSpeech: true,
    viewport: { width: 390, height: 844 },
  });

  test("speak, check the text, and hear the answer without another press", async ({
    page,
    providers,
  }) => {
    await page.addInitScript(() => localStorage.setItem("myside-locale", "ar"));
    await page.goto("/settings");
    const automatic = page.getByRole("switch", { name: "قراءة الإجابات الجديدة بصوت عالٍ" });
    await expect(automatic).not.toBeChecked();
    await automatic.click();
    await expect(automatic).toBeChecked();
    await expectAccessible(page);

    await page.goto("/data/example-shipments");
    providers.speech.transcript = "كام شحنة لكل شركة؟";
    await page.getByRole("button", { name: "اسأل عن هذه البيانات" }).click();
    await page.getByRole("button", { name: "تحدث" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await page.getByRole("button", { name: "تم", exact: true }).click();
    const box = page.getByRole("textbox");
    await expect(box).toHaveValue("كام شحنة لكل شركة؟");
    // Nothing is sent before the person has read it.
    expect(providers.requests).toEqual([]);
    providers.will("plan_query", byCarrierInArabic);
    await box.press("Enter");

    await expect(page.getByText("Advisor، من Google")).toBeVisible();
    await expect(page.getByText("ما قاله MySide")).toBeVisible();
    expect(providers.voices.read).toHaveLength(1);
    const [heard] = providers.voices.read;
    expect(heard?.text).toMatch(/\p{Script=Arabic}/u);
    await expect(page.getByText(heard?.text ?? "nothing")).toHaveAttribute("dir", "rtl");
  });
});

test.describe("without any provider", () => {
  test("a voice of the device reads, and nothing is sent anywhere", async ({ page, providers }) => {
    const asked = soundsAsked(page);
    await withDeviceVoices(page);
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    await listen(page).click();
    await expect(page.getByText("Home Henry, a voice of this device")).toBeVisible();
    await expect(page.getByText("What MySide said")).toBeVisible();
    expect(await saidOnDevice(page)).toEqual([
      expect.stringMatching(/^Home Henry.*Nile Express, 5; Delta Cargo, 4/),
    ]);
    expect(asked).toEqual([]);

    // One that works over the internet is not offered either.
    await page.goto("/settings");
    const voice = page.getByRole("combobox", { name: "English voice" });
    await expect(voice.getByRole("option")).toHaveText(["Best available", "Home Henry"]);
    await expect(page.getByRole("combobox", { name: "Arabic voice" })).toBeDisabled();
    await expect(page.getByText("so nothing is sent anywhere")).toBeVisible();
  });

  test("the sound can be switched off, and stays off on this device", async ({
    page,
    providers,
  }) => {
    await withDeviceVoices(page);
    await page.goto("/settings");
    await page.getByRole("switch", { name: "Sound" }).click();
    await expect(page.getByRole("switch", { name: "Read new answers aloud" })).toBeDisabled();
    await page.goto("/data/example-shipments");
    providers.will("plan_query", byCarrier);
    await ask(page, "How many shipments does each carrier have?");
    const muted = page.getByRole("button", { name: /^Muted/ });
    await expect(muted).toBeVisible();
    await expect(listen(page)).toHaveCount(0);
    expect(await saidOnDevice(page)).toEqual([]);
    // The first press only brings the sound back.
    await muted.click();
    await expect(listen(page)).toBeVisible();
    expect(await saidOnDevice(page)).toEqual([]);
  });
});
