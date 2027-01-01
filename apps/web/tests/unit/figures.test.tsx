import { render as renderBare } from "@testing-library/react";
import type { ReactElement } from "react";
import type { DatasetFigure } from "@myside/contracts";
import { describe, expect, test } from "vitest";
import { CellText, FigureText } from "@/features/datasets/figure";
import { SignedFigure } from "@/features/focus/figures";
import { I18nProvider } from "@/i18n/i18n";

const textOf = (ui: ReactElement) =>
  renderBare(ui, { wrapper: I18nProvider }).container.textContent;
const figure = (value: string, more: Partial<DatasetFigure> = {}): DatasetFigure => ({
  ...{ value, unit: null },
  ...more,
});

describe("a result", () => {
  test.each<[string, Partial<DatasetFigure>, string]>([
    // What was rounded already says so, and is as long as the sentence beside it.
    ["14.633333", { rounded: true }, "14.63 rounded"],
    ["14.6", { rounded: true }, "14.6 rounded"],
    ["-33.335", { rounded: true, unit: "%" }, "-33.34% rounded"],
    ["1234.566667", { rounded: true, unit: "EGP" }, "1,234.57 EGP rounded"],
    ["1234.500001", { rounded: true, unit: "EGP" }, "1,234.50 EGP rounded"],
    ["0.000456789", { rounded: true }, "0.00046 rounded"],
    ["9007199254740993.123456", { rounded: true }, "9,007,199,254,740,993.12 rounded"],
    // An exact one stays exact, however long it is.
    ["14.125", {}, "14.125"],
    ["0.000456789", {}, "0.000456789"],
    ["120.5", { unit: "EGP" }, "120.50 EGP"],
  ])("%s with %j is written as %s", (value, more, text) => {
    expect(textOf(<FigureText figure={figure(value, more)} />)).toBe(text);
  });

  test("that is a change is as short, with its sign", () => {
    expect(textOf(<SignedFigure figure={figure("-2.366667", { rounded: true })} />)).toBe("−2.37");
    expect(textOf(<SignedFigure figure={figure("2.3666")} />)).toBe("+2.3666");
  });
});

test("words of a cell stay whole, and only what nobody could read anyway may break anywhere", () => {
  const classOf = (value: string) =>
    renderBare(<CellText value={value} />, { wrapper: I18nProvider }).container.querySelector("bdi")
      ?.className;
  expect(classOf("Alexandria")).toBe("wrap-break-word");
  expect(classOf("Partner and some other words")).toBe("wrap-break-word");
  expect(classOf("https://example.com/a/very/long/address")).toBe("wrap-anywhere");
});
