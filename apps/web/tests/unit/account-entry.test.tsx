import type { SignInOptions } from "@myside/contracts";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, MemoryRouter } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { DataHomePage } from "@/app/data-home-page";
import { SearchProvider } from "@/app/search";
import { datasetsQuery, savedViewsQuery } from "@/features/datasets/queries";
import { SessionProvider } from "@/features/session/session";
import { SignIn } from "@/features/session/sign-in";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient, signInOptionsQuery } from "@/lib/queries";

beforeEach(() => {
  document.documentElement.lang = "en";
  vi.stubGlobal("fetch", () => Promise.reject(new Error("No live service")));
});

function entry(enabled: boolean, more: Partial<SignInOptions> = {}, address = "/data") {
  const client = createQueryClient();
  client.setQueryData(signInOptionsQuery.queryKey, {
    workos: true,
    visitorDemo: false,
    demoUsers: [],
    ...(enabled && { signUp: true as const }),
    ...more,
  });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[address]}>
          <SignIn onConsider={() => undefined} />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

test.each([
  ["en", "Create an account"],
  ["ar", "إنشاء حساب"],
])("the %s registration action uses the server route", (lang, label) => {
  document.documentElement.lang = lang;
  entry(true);
  expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(
    "/api/session/sign-up",
  );
  expect(
    screen
      .getAllByRole("link")
      .some((link) => link.getAttribute("href") === "/api/session/sign-in"),
  ).toBe(true);
});

test("no registration link when only login is enabled", () => {
  entry(false);
  expect(screen.queryByRole("link", { name: "Create an account" })).toBeNull();
  expect(screen.getByRole("link").getAttribute("href")).toBe("/api/session/sign-in");
});

test.each([
  ["en", /^Access is by invitation/, /^Anyone can register, without an invitation/],
  ["ar", /^الدخول متاح بدعوة/, /^التسجيل متاح للجميع دون دعوة/],
])("in %s, people read whether they need an invitation", (lang, invited, open) => {
  document.documentElement.lang = lang;
  entry(true);
  expect(screen.getByText(invited)).toBeDefined();
  expect(screen.queryByText(open)).toBeNull();
  cleanup();
  entry(true, { openSignUp: true });
  expect(screen.getByText(open)).toBeDefined();
  expect(screen.queryByText(invited)).toBeNull();
});

test.each([
  ["en", "denied", "This account has no access to MySide."],
  ["en", "unverified", "Your email address isn't confirmed yet."],
  ["en", "full", "New accounts aren't available right now."],
  ["en", "failed", "Signing in didn't work."],
  // Whatever somebody writes into the address, no other text appears.
  ["en", "constructor", "Signing in didn't work."],
  ["ar", "denied", "لا يملك هذا الحساب صلاحية الدخول إلى MySide."],
  ["ar", "unverified", "لم يتأكد بريدك الإلكتروني بعد."],
  ["ar", "full", "لا تتوفر حسابات جديدة الآن."],
])("in %s, somebody who comes back with %s reads why", (lang, outcome, title) => {
  document.documentElement.lang = lang;
  entry(true, { openSignUp: true }, `/data?signin=${outcome}`);
  expect(screen.getByRole("alert").textContent).toContain(title);
  // Each of them can go on from here. Nobody is asked to register where there is no room.
  const ways = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
  const register = outcome === "full" ? [] : ["/api/session/sign-up"];
  expect(ways).toEqual(["/api/session/sign-in", ...register]);
});

test.each([
  ["en", "Import a CSV file"],
  ["ar", "استيراد ملف CSV"],
])("a new personal account in %s offers import without sample records", (lang, label) => {
  document.documentElement.lang = lang;
  const client = createQueryClient();
  client.setQueryData(datasetsQuery.queryKey, { datasets: [], canImport: true, canAsk: false });
  client.setQueryData(savedViewsQuery.queryKey, { views: [] });
  const router = createMemoryRouter([{ path: "/data", element: <DataHomePage /> }], {
    initialEntries: ["/data"],
  });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <SessionProvider
          me={{
            user: { id: "user_test", name: "Example" },
            role: "personal",
            permissions: ["datasets.import"],
          }}
        >
          <SearchProvider>
            <RouterProvider router={router} />
          </SearchProvider>
        </SessionProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );
  expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe("/data/import");
  expect(screen.queryByText(/made-up|أمثلة|غير حقيقي/i)).toBeNull();
});
