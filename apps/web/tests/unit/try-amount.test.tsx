import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { TryAmount } from "@/features/focus/views/try-amount";
import { I18nProvider } from "@/i18n/i18n";

/*
 * Pulling another target. In a browser the place of a hand on the scale decides the amount, so the scale must not change under it: if it grows by what
 * is tried, every pause carries the amount further away.
 */

let ask: (amount: string | null) => void = () => {};

/** Like a page on which everything depends on what is tried, also how far it makes sense to go. */
function Page({ isGrowing = true }: { isGrowing?: boolean }) {
  const [value, setValue] = useState<string | null>(null);
  const [saved, setSaved] = useState("300");
  ask = setValue;
  return (
    <TryAmount
      title="What if"
      help="Only a try."
      label="Try"
      unit="EGP"
      saved={saved}
      value={value}
      most={Math.max(Number(saved), 315, isGrowing ? Number(value ?? 0) : 0) * 2}
      onTry={setValue}
      saveLabel="Keep it"
      isSaving={false}
      hasFailed={false}
      onSave={(amount) => {
        setSaved(amount);
        setValue(null);
      }}
    />
  );
}
const slider = () => screen.getByRole<HTMLInputElement>("slider");
const typed = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Try" });
const end = () => Number(slider().max);
/** Long enough for the page to be calculated again. */
const pause = () => void act(() => void vi.advanceTimersByTime(400));
const pull = (to: number) => {
  fireEvent.change(slider(), { target: { value: String(to) } });
  pause();
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("another amount", () => {
  test("is the one under the hand, however slowly somebody pulls", () => {
    render(<Page />, { wrapper: I18nProvider });
    const before = [slider().min, slider().max, slider().step];
    expect(end()).toBe(630);
    for (const amount of [320, 330, 340, 350, 400, 630, 350]) {
      pull(amount);
      expect([slider().min, slider().max, slider().step]).toEqual(before);
      expect([slider().value, typed().value]).toEqual([String(amount), String(amount)]);
    }
  });

  test("makes room if it is typed beyond the end, and gives it back", () => {
    render(<Page isGrowing={false} />, { wrapper: I18nProvider });
    fireEvent.change(typed(), { target: { value: "900" } });
    pause();
    expect(end()).toBeGreaterThan(900);
    expect(slider().value).toBe("900");
    const wide = end();
    pull(1000);
    expect(end()).toBe(wide);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    pause();
    expect([typed().value, end()]).toEqual(["300", 630]);
  });

  test("makes room as well if it was asked for in words", () => {
    render(<Page isGrowing={false} />, { wrapper: I18nProvider });
    void act(() => ask("900"));
    expect([typed().value, slider().value]).toEqual(["900", "900"]);
    expect(end()).toBeGreaterThan(900);
    // And taken back on the page.
    void act(() => ask(null));
    expect([typed().value, end()]).toEqual(["300", 630]);
  });

  test("that is kept begins with a scale of its own", () => {
    render(<Page />, { wrapper: I18nProvider });
    pull(600);
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, change it" }));
    pause();
    expect([typed().value, end()]).toEqual(["600", 1200]);
  });
});
