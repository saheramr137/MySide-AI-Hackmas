import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { WelcomePage } from "@/app/welcome-page";
import { I18nProvider } from "@/i18n/i18n";

beforeEach(() => {
  document.documentElement.lang = "en";
  vi.stubGlobal("fetch", () => Promise.reject(new Error("There is no server here")));
});

test("the page about one person's own data keeps its examples and its ways on", () => {
  render(
    <MemoryRouter>
      <I18nProvider>
        <WelcomePage />
      </I18nProvider>
    </MemoryRouter>,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your data.Your answers.");
  expect(screen.getByRole("main").textContent).not.toMatch(/bak(e|ing)|cookie|oven|tray/i);
  expect(screen.getByText("Example")).toBeTruthy();
  expect(screen.queryByText("Orion Labs")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clients" }));
  expect(screen.getByText("Orion Labs")).toBeTruthy();
  const leadsTo = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
  expect(leadsTo("See how a bakery works like this")).toBe("/bakery");
  expect(leadsTo("Open the workspace")).toBe("/data");
});
