import { describe, expect, test } from "vitest";
import {
  askedFor,
  asksToRemember,
  capacitiesIn,
  durationsIn,
} from "../src/modules/agent/wording.js";

const certain = (text: string) => capacitiesIn(text).certain;
const minutes = (text: string) => durationsIn(text).map((duration) => duration.minutes);

describe("capacities", () => {
  test.each<[string, number[]]>([
    ["My oven fits six. Only show full trays.", [6]],
    ["My oven only fits five at a time", [5]],
    ["the oven can take at most 12 cookies", [12]],
    ["oven capacity: twenty four", [24]],
    ["I can only bake eight cookies per batch in my oven", [8]],
    ["Trays of 6, and keep anything due within 30 minutes", [6]],
    ["الفرن بيشيل ٦ قطع", [6]],
    ["عندي فرن سعته ست قطع", [6]],
    ["الفرن بياخد ستة بس، وريني الصواني المليانة", [6]],
    ["فرني يتسع لخمس قطع فقط في المرة", [5]],
    ["الفرن بياخد خمسة عشر قطعة", [15]],
    ["الفرن بياخد خمسة وعشرين", [25]],
    ["الفرن بيشيل اتناشر", [12]],
    ["el forn bysheel 6 pieces", [6]],
    ["el forn byakhod 5 bas, warini kol el sawany", [5]],
    ["el forn byakhod khamsa, w el orders elly fi 30 d2e2a", [5]],
    ["my forn بياخد 6 cookies", [6]],
    // Two stated capacities are both possible: which one is meant is not decided here.
    ["Trays of 5, or full trays of 6?", [5, 6]],
  ])("%s", (text, expected) => {
    expect(certain(text)).toEqual(expected);
  });

  test.each([
    "6",
    "Show orders due in 6 minutes.",
    "Show trays due within 30 minutes",
    "Full trays, and anything due in 30min",
    "Trays that must be ready at 5",
    "Show trays for pickups at 5:00 pm",
    "I have 6 orders, show full trays.",
    "Show 6 full trays",
    "John ordered 10 cookies, show full trays",
    "Put 10 cookies in the oven",
    "My oven fits 5.5",
    "My oven is new, show the first 3",
    "Trays of constructor",
    "عندي ٦ طلبات، وريني الصواني المليانة",
    "وريني الصواني اللي معادها الساعة 5",
    "الصواني الممتلئة وما يستلم خلال ٣٠ دقيقة",
    "3andy 6 orders, warini el sawany el malyana",
    "warini el sawany elly fi 30 d2e2a",
  ])("none in: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
  });

  test.each<[string, number]>([
    ["My oven fits 6, sorry, 5", 5],
    ["My oven fits 6, no 5", 5],
    ["Trays of 6. Actually my oven fits 5", 5],
    ["الفرن بياخد ستة، لا خمسة", 5],
    ["الفرن بياخد ستة قصدي خمسة", 5],
    ["el forn byakhod 6, la2 5", 5],
  ])("a correction replaces the first number: %s", (text, expected) => {
    expect(certain(text)).toEqual([expected]);
  });

  test("a number that may be a capacity is left to the model", () => {
    expect(capacitiesIn("My oven is only just big enough for 6")).toEqual({
      certain: [],
      possible: [6],
    });
  });
});

describe("durations", () => {
  test.each<[string, (number | null)[]]>([
    ["within the hour", [60]],
    ["within half an hour", [30]],
    ["in an hour and a quarter", [75]],
    ["within an hour and 10 minutes", [70]],
    ["due in 30min", [30]],
    ["within 2 hours", [120]],
    ["within 1.5 hours", [null]],
    ["in a few minutes", [null]],
    ["خلال نص ساعة", [30]],
    ["خلال ساعة وربع", [75]],
    ["خلال ساعة ونصف", [90]],
    ["خلال ساعة", [60]],
    ["خلال ساعتين", [120]],
    ["خلال ساعة و١٠ دقايق", [70]],
    ["خلال ٣٠ دقيقة", [30]],
    ["خلال عشر دقايق", [10]],
    ["khelal nos sa3a", [30]],
    ["khelal sa3a w rob3", [75]],
    ["fi 30 d2e2a", [30]],
    ["الساعة 5", []],
    ["at 5:00 pm", []],
    ["My oven fits six at a time", []],
  ])("%s", (text, expected) => {
    expect(minutes(text)).toEqual(expected);
  });

  test("a remark about time is not a condition on what is shown", () => {
    expect(durationsIn("My break is 30 minutes, show full trays")[0]?.aboutPickup).toBe(false);
    expect(durationsIn("ومتخبيش حاجة معادها خلال نص ساعة")[0]?.aboutPickup).toBe(true);
  });
});

test.each([
  ["How many cookies fit in your oven?", "capacity"],
  ["كم قطعة يتسع فرنك؟", "capacity"],
  ["الفرن بياخد كام قطعة؟", "capacity"],
  ["el forn byakhod kam?", "capacity"],
  ["Within how many minutes should trays stay visible?", "minutes"],
  ["خلال كم دقيقة؟", "minutes"],
  ["Cards or a table?", null],
])("%s asks for %s", (question, expected) => {
  expect(askedFor(question)).toBe(expected);
});

test.each([
  ["eftker eny bafadal el tables", true],
  ["iftikr da", true],
  ["law sama7t e7fazy da", true],
  ["افتكري إني بحب الكروت", true],
  ["I want you to remember this", true],
  ["I always prefer tables. Remember that.", true],
  ["What do you remember about me?", false],
  ["I don't want you to remember this", false],
  ["enta faker eh 3anny?", false],
  ["تفتكر الجدول أحسن؟", false],
  ["mesh lazem teftker", false],
  ["Show my tasks as cards", false],
])("%s: an order to remember is %s", (text, expected) => {
  expect(asksToRemember(text)).toBe(expected);
});
