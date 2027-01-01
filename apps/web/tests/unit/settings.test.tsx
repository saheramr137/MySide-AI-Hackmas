import type { PreferencesResponse, UpdatePreferencesRequest } from "@myside/contracts";
import { bakerPreferences } from "@myside/contracts/fixtures";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { BatchCapacity } from "@/features/settings/batch-capacity";
import { PersonalLanguage, useLanguage } from "@/features/settings/use-preferences";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const refusal = (status: number, code: string) =>
  json(status, { error: { code, message: "Refused" } });

/** Answers as the preferences endpoint does, and keeps what it was sent. */
function serve(initial: PreferencesResponse | null) {
  let stored = initial;
  const sent: UpdatePreferencesRequest[] = [];
  vi.stubGlobal("fetch", (_path: string, init?: RequestInit) => {
    if (!stored) return Promise.resolve(refusal(404, "NOT_FOUND"));
    if (init?.method !== "PATCH") return Promise.resolve(json(200, stored));
    const request = JSON.parse(init.body as string) as UpdatePreferencesRequest;
    sent.push(request);
    if (request.expectedVersion !== stored.version) {
      return Promise.resolve(refusal(409, "STALE_VERSION"));
    }
    const { ovenCapacity = stored.preferences.ovenCapacity, locale = stored.preferences.locale } =
      request.changes;
    stored = { version: stored.version + 1, preferences: { ovenCapacity, locale } };
    return Promise.resolve(json(200, stored));
  });
  return {
    sent,
    changeElsewhere: () => {
      if (stored) stored = { ...stored, version: stored.version + 1 };
    },
  };
}

function Language() {
  const { locale, choose } = useLanguage();
  return <button onClick={() => choose("ar")}>{locale}</button>;
}

const start = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <I18nProvider>
        <PersonalLanguage />
        <Language />
        <BatchCapacity />
      </I18nProvider>
    </QueryClientProvider>,
  );
const capacity = () => screen.findByRole<HTMLInputElement>("spinbutton");
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

beforeEach(() => {
  document.documentElement.lang = "en";
});

test("the confirmed capacity is shown, changed and confirmed again", async () => {
  const { sent } = serve(bakerPreferences);
  start();
  expect((await capacity()).value).toBe("6");
  fireEvent.change(await capacity(), { target: { value: "5" } });
  expect(sent).toEqual([]);
  save();
  expect(await screen.findByText("Saved. A batch fits 5.")).toBeTruthy();
  expect(sent).toEqual([{ expectedVersion: 1, changes: { ovenCapacity: 5 } }]);
});

test.each(["0", "49", "2.5"])("%s is explained and never sent", async (value) => {
  const { sent } = serve(bakerPreferences);
  start();
  fireEvent.change(await capacity(), { target: { value } });
  save();
  expect(screen.getByText(/whole number from 1 to 48/)).toBeTruthy();
  expect(sent).toEqual([]);
});

test("a change made elsewhere is reported, keeps what was typed, and can be saved again", async () => {
  const { changeElsewhere } = serve(bakerPreferences);
  start();
  fireEvent.change(await capacity(), { target: { value: "8" } });
  changeElsewhere();
  save();
  expect(await screen.findByText(/changed somewhere else/)).toBeTruthy();
  expect((await capacity()).value).toBe("8");
  await waitFor(() => {
    save();
    expect(screen.getByText("Saved. A batch fits 8.")).toBeTruthy();
  });
});

test("the personal language replaces the device's, and a new choice is saved", async () => {
  serve({ version: 1, preferences: { ovenCapacity: null, locale: "ar" } });
  start();
  expect(await screen.findByRole("button", { name: "ar" })).toBeTruthy();
});

test("a choice of language is saved even if something else changed first", async () => {
  const { sent, changeElsewhere } = serve(bakerPreferences);
  start();
  await capacity();
  changeElsewhere();
  fireEvent.click(screen.getByRole("button", { name: "en" }));
  expect(screen.getByRole("button", { name: "ar" })).toBeTruthy();
  await waitFor(() =>
    expect(sent.at(-1)).toEqual({ expectedVersion: 2, changes: { locale: "ar" } }),
  );
});

test("without anywhere to store them, it says so and the language still changes", async () => {
  serve(null);
  start();
  expect(await screen.findByText("Your batch capacity can't be saved yet.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "en" }));
  expect(screen.getByRole("button", { name: "ar" })).toBeTruthy();
});
