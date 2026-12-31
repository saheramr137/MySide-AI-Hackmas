import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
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

function entry(enabled: boolean) {
  const client = createQueryClient();
  client.setQueryData(signInOptionsQuery.queryKey, {
    workos: true,
    visitorDemo: false,
    demoUsers: [],
    ...(enabled && { signUp: true as const }),
  });
  render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>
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
