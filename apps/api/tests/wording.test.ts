import { describe, expect, test } from "vitest";
import {
  askedFor,
  asksFullnessFirst,
  asksToRemember,
  capacitiesIn,
  durationsIn,
  ruledOutCapacitiesIn,
} from "../src/modules/agent/wording.js";
import { inOtherWords } from "./other-words.js";

const certain = (text: string) => capacitiesIn(text).certain;
const minutes = (text: string) => durationsIn(text).map((duration) => duration.minutes);

describe("capacities", () => {
  test.each<[string, number[]]>(
    inOtherWords([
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
    ]),
  )("%s", (text, expected) => {
    expect(certain(text)).toEqual(expected);
  });

  test.each(
    inOtherWords([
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
    ]),
  )("none in: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
  });

  test.each<[string, number]>(
    inOtherWords([
      ["My oven fits 6, sorry, 5", 5],
      ["My oven fits 6, no 5", 5],
      ["Trays of 6. Actually my oven fits 5", 5],
      ["الفرن بياخد ستة، لا خمسة", 5],
      ["الفرن بياخد ستة قصدي خمسة", 5],
      ["el forn byakhod 6, la2 5", 5],
    ]),
  )("a correction replaces the first number: %s", (text, expected) => {
    expect(certain(text)).toEqual([expected]);
  });

  test("a number that may be a capacity is left to the model", () => {
    expect(capacitiesIn("My oven is only just big enough for 6")).toEqual({
      certain: [],
      possible: [6],
    });
  });
});

describe("the size of a tray, said before the tray", () => {
  test.each<[string, number[]]>(
    inOtherWords([
      ["six pieces in the tray", [6]],
      ["6 pieces in each tray", [6]],
      ["six cookies per tray", [6]],
      ["Only full trays, 12 per tray, and anything due within 30 minutes", [12]],
      ["twenty four cookies on every tray", [24]],
      ["Put 6 cookies on each tray", [6]],
      ["Show my orders in trays, 8 to a tray", [8]],
      ["trays with 6 each", [6]],
      ["اعرض الصواني الممتلئة بس، ست قطع في الصينية", [6]],
      ["ست قطع لكل صينية", [6]],
      ["٦ في كل صينية", [6]],
      ["6 قطع بالصينية", [6]],
      ["عايز ١٢ قطعة للصينية", [12]],
      ["خمسة وعشرين كوكيز في الصينية", [25]],
      ["ست قطع في صينية واحدة", [6]],
      ["٦ قطع في الصنية", [6]],
      ["ست قطع بس في الصينية", [6]],
      ["كل صينية فيها ستة", [6]],
      ["6 2eta3 fel seneya", [6]],
      ["warini el sawany el malyana bas, setta f kol seneya", [6]],
      ["khamsa likol seneya", [5]],
    ]),
  )("%s", (text, expected) => {
    expect(capacitiesIn(text)).toEqual({ certain: expected, possible: expected });
  });

  test.each(
    inOtherWords([
      // Counts of trays, of orders and of other things.
      "6 trays",
      "ست صواني",
      "6 orders",
      "٦ طلبات",
      "6 orders in each tray",
      "٦ طلبات في كل صينية",
      "Show 3 fields for each tray",
      "3andy 6 talabat fel seneya",
      // Times, and names that hold a number.
      "خلال ٦ دقايق",
      "6 minutes per tray",
      "٦ دقايق لكل صينية",
      "Show order 6 in the tray",
      "The first 3 pieces in the tray",
      // What happened to pieces, not how many fit.
      "John ordered 10 cookies in the tray",
      "I put 10 cookies in the tray",
      "فاضل ٣ قطع في الصينية",
      // Limits that are no size, and what is not wanted.
      "at least 6 per tray",
      "more than 6 cookies per tray",
      "أكتر من ٦ قطع في الصينية",
      "not 6 per tray",
      "I don't want 6 cookies per tray",
      "مش ٦ في الصينية",
      "مش عايز ست قطع في الصينية",
      "mesh 6 fel seneya",
    ]),
  )("none in: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
  });

  test.each<[string, number[]]>(
    inOtherWords([
      // Another number stands next to it.
      ["6 trays of 5", [5]],
      ["ست صواني، خمس قطع في كل صينية", [5]],
      ["6 orders, 5 per tray", [5]],
      ["10 cookies on trays of 6", [6]],
      ["10 cookies in trays with 6 each", [6]],
      // The most that fits is the size.
      ["no more than 6 per tray", [6]],
      ["مش أكتر من ٦ قطع في الصينية", [6]],
      // Which of two is meant is not decided here.
      ["5 or 6 per tray", [5, 6]],
      ["خمس أو ست قطع في الصينية", [5, 6]],
      ["5-6 pieces in each tray", [5, 6]],
      // A correction, and one of two that is ruled out.
      ["6 per tray, sorry, 5", [5]],
      ["ست قطع في الصينية، لا خمسة", [5]],
      ["الصينية ست قطع، قصدي خمسة في الصينية", [5]],
      ["not 6 but 5 per tray", [5]],
      ["6 per tray, not 5", [6]],
      ["6 per tray not 5", [6]],
      ["ستة مش سبعة في الصينية", [6]],
      // Said the other way round, as before.
      ["الصينية ست قطع", [6]],
      ["full trays of six", [6]],
      ["وريني الصواني المليانة بس، والصينية بتاخد ٦", [6]],
    ]),
  )("%s", (text, expected) => {
    expect(certain(text)).toEqual(expected);
  });
});

describe("whatever people make, pack or send", () => {
  test.each<[string, number[]]>([
    ["6 parcels per box", [6]],
    ["Only full pallets, 40 bottles on each pallet", [40]],
    ["Show batches of 12", [12]],
    ["Pack 8 shirts in every carton", [8]],
    ["The batch size is 9", [9]],
    ["My printer holds 4 posters", [4]],
    ["٦ طرود في كل صندوق", [6]],
    ["عايز ١٢ قميص لكل كرتونة", [12]],
    ["الدفعات من ٥", [5]],
    ["كل دفعة فيها تمانية", [8]],
    ["المكنة بتاخد ٧ قمصان", [7]],
    ["8 orood fe kol karton", [8]],
  ])("a size: %s", (text, expected) => {
    expect(certain(text)).toEqual(expected);
  });

  // It may be how many are in it now. The model reads the sentence and decides.
  test.each<[string, number]>([
    ["25 parcels in the box", 25],
    ["٢٥ طرد في العلبة", 25],
  ])("perhaps a size: %s", (text, expected) => {
    expect(capacitiesIn(text)).toEqual({ certain: [], possible: [expected] });
  });

  test.each([
    "Show 3 columns for each box",
    "Show 4 cards in each group",
    "اعرض ٣ تفاصيل لكل دفعة",
    "John ordered 10 posters in the box",
    "I put 10 posters in the box",
    "3 boxes",
    "٤ دفعات",
    "المجموع ٦",
    "Import 5 orders from Box",
  ])("no size: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
  });

  test("a denial needs no known noun either", () => {
    expect(capacitiesIn("6 posters do not fit in my box").possible).toEqual([]);
    expect(ruledOutCapacitiesIn("6 posters do not fit in my box")(6)).toBe(true);
  });
});

describe("a capacity that is denied", () => {
  test.each(
    inOtherWords([
      "My oven does not fit 6",
      "My oven doesn't really fit six",
      "My oven can't hold 6 or 8",
      "My oven is not big enough for 6",
      "My oven no longer fits 6",
      "My oven has no room for 6",
      "I don't think my new oven fits 6",
      "6 cookies do not fit in my oven",
      "I don't want trays of 6",
      "الفرن مش بياخد ٦",
      "الفرن مبياخدش ست قطع",
      "الفرن ما بيشيلش ٦",
      "فرني لا يتسع لست قطع",
      "الصينية مش بتاخد ٦",
      "el forn msh byakhod 6",
      "el forn mabyakhodsh setta",
      "My oven fits 6. Sorry, it does not fit 6",
    ]),
  )("none in: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
    expect(capacitiesIn(text, { isAnswer: true }).possible).toEqual([]);
    expect(ruledOutCapacitiesIn(text)(6)).toBe(true);
  });

  test.each<[string, number[]]>(
    inOtherWords([
      ["My oven does not fit 6, it fits 4.", [4]],
      ["My oven doesn't take 6, it takes 4", [4]],
      ["My oven does not fit 6 but 4", [4]],
      ["My oven does not fit 6, only 4", [4]],
      ["My oven fits 4, it does not fit 6", [4]],
      ["My oven fits 4 not 6", [4]],
      ["My oven isn't 6, it's 4", [4]],
      ["الفرن بياخد أربعة ومش بياخد ستة", [4]],
      ["الفرن مش بياخد ٦، بياخد ٤.", [4]],
      ["الفرن مش بياخد ستة بياخد أربعة", [4]],
      ["الفرن مبياخدش ٦، ٤ بس", [4]],
      ["الصينية مش بتاخد ٦، بتاخد ٤", [4]],
      ["el forn msh byakhod 6, byakhod 4.", [4]],
      ["el forn mabyakhodsh 6 byakhod 4", [4]],
      // Two that are left stay two.
      ["My oven does not fit 6, it fits 4 or 5", [4, 5]],
    ]),
  )("the other one counts: %s", (text, expected) => {
    expect(capacitiesIn(text)).toEqual({ certain: expected, possible: expected });
  });

  test.each<[string, number[]]>(
    inOtherWords([
      ["My oven does not fit more than 6", [6]],
      ["الفرن مش بياخد أكتر من ٦", [6]],
      ["el forn msh byakhod aktar men 6", [6]],
      ["Don't forget my oven fits 6", [6]],
      ["Don't hide anything urgent and my oven fits 6", [6]],
      ["ومتخبيش حاجة مستعجلة، الفرن بياخد ٦", [6]],
      ["متنساش الفرن بياخد ٦", [6]],
      ["My oven is not big, it fits 6", [6]],
      ["الفرن مش كبير بياخد ٦", [6]],
      ["Do not show empty trays. My oven fits 6", [6]],
    ]),
  )("a denial of something else is none: %s", (text, expected) => {
    expect(certain(text)).toEqual(expected);
    expect(ruledOutCapacitiesIn(text)(6)).toBe(false);
  });

  test.each(
    inOtherWords([
      "My oven does not take 6, it takes 30 minutes",
      "الفرن مش بياخد ٦، عندي ٤ طلبات",
    ]),
  )("another number does not take its place: %s", (text) => {
    expect(capacitiesIn(text).possible).toEqual([]);
  });
});

describe("a limit of the capacity", () => {
  // Each with a capacity that the limit rules out and one that it leaves.
  test.each<[string, number[], number]>(
    inOtherWords([
      ["My oven fits less than 6", [6, 8], 4],
      ["My oven fits fewer than six cookies", [6], 5],
      ["My oven takes under 6", [6], 5],
      ["less than 6 cookies per tray", [6], 5],
      ["Trays of less than 6", [6], 5],
      ["My oven fits more than 6", [6, 4], 8],
      ["My oven fits over 6", [6], 7],
      ["My oven fits at least 6", [5], 6],
      ["My oven fits 6 or more", [5], 6],
      ["My oven does not fit less than 6", [5], 6],
      ["My oven does not fit 6 or more", [6, 8], 5],
      ["Don't forget my oven fits more than 6", [6], 7],
      ["My oven fits more than 4 but less than 6", [4, 6], 5],
      ["My oven fits 6. Sorry, less than 6", [6], 5],
      ["My oven fits 6, or less than 6", [6], 5],
      ["الفرن بياخد أقل من ٦", [6, 8], 4],
      ["الفرن بياخد أكتر من ست قطع", [6, 4], 8],
      ["الفرن بياخد ٦ على الأقل", [5], 6],
      ["الصينية بتاخد أقل من ٦", [6], 5],
      ["el forn byakhod a2al men 6", [6, 8], 4],
      ["el forn byakhod aktar men setta", [6, 4], 8],
    ]),
  )("%s", (text, ruledOut, left) => {
    for (const isAnswer of [false, true]) {
      expect(capacitiesIn(text, { isAnswer })).toEqual({ certain: [], possible: [] });
      const isRuledOut = ruledOutCapacitiesIn(text, { isAnswer });
      expect(ruledOut.filter((capacity) => !isRuledOut(capacity))).toEqual([]);
      expect(isRuledOut(left)).toBe(false);
    }
  });

  test.each<[string, number]>(
    inOtherWords([
      ["My oven fits less than 6, it fits 4", 4],
      ["My oven takes less than 6, only 4", 4],
      ["My oven fits less than 6. Sorry, 6", 6],
      ["الفرن بياخد أقل من ٦، بياخد ٤", 4],
      ["el forn byakhod a2al men 6, byakhod 4", 4],
      // The most that fits is the capacity.
      ["the oven can take at most 12 cookies", 12],
      ["My oven fits no more than 6", 6],
      ["My oven fits up to 6", 6],
      ["الفرن مش بياخد أكتر من ٦", 6],
      // Limits of something else.
      ["My oven fits 6, show trays due in less than 30 minutes", 6],
      ["My oven fits 6, I have more than 8 orders", 6],
    ]),
  )("an exact capacity stays: %s", (text, expected) => {
    expect(certain(text)).toEqual([expected]);
    expect(ruledOutCapacitiesIn(text)(expected)).toBe(false);
  });

  test.each<[string, number[], number[]]>(
    inOtherWords([
      // What is said, and which of 5, 6, 7 and 8 it leaves.
      ["My oven does not fit 6", [], [5]],
      ["6 cookies do not fit in my oven", [], [5]],
      ["My oven is not 6", [], [5, 7, 8]],
      ["My oven fits at most 6", [6], [5, 6]],
      ["My oven does not fit more than 6", [6], [5, 6]],
      ["el forn mabyakhodsh aktar men 6", [6], [5, 6]],
      // Only a correction can take a limit back, not any number near it.
      ["My oven fits less than 6 and there are 8 cookies on the table", [], [5]],
      ["My oven does not fit 6 and I see 8 now", [], [5]],
      ["My oven does not fit 6, it fits 8", [8], [5, 6, 7, 8]],
      ["My oven is not 6 but 8", [8], [5, 7, 8]],
    ]),
  )("%s", (text, possible, left) => {
    expect(capacitiesIn(text).possible).toEqual(possible);
    const isRuledOut = ruledOutCapacitiesIn(text);
    expect([5, 6, 7, 8].filter((capacity) => !isRuledOut(capacity))).toEqual(left);
  });

  test.each(
    inOtherWords([
      "Show orders due in less than 30 minutes",
      "I have more than 6 orders in my oven",
      "Show trays with less than 6 pieces",
    ]),
  )("a limit of something else rules nothing out: %s", (text) => {
    expect([1, 6, 40].filter(ruledOutCapacitiesIn(text))).toEqual([]);
  });
});

describe("durations", () => {
  test.each<[string, (number | null)[]]>(
    inOtherWords([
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
    ]),
  )("%s", (text, expected) => {
    expect(minutes(text)).toEqual(expected);
  });

  test("a remark about time is not a condition on what is shown", () => {
    expect(durationsIn("My break is 30 minutes, show full trays")[0]?.aboutPickup).toBe(false);
    expect(durationsIn("ومتخبيش حاجة معادها خلال نص ساعة")[0]?.aboutPickup).toBe(true);
  });
});

test.each(
  inOtherWords([
    ["How many cookies fit in your oven?", "capacity"],
    ["How many units fit in one batch?", "capacity"],
    ["What is your batch size?", "capacity"],
    ["كم وحدة في الدفعة الواحدة؟", "capacity"],
    ["كام وحدة في كل صندوق؟", "capacity"],
    ["كم قطعة يتسع فرنك؟", "capacity"],
    ["الفرن بياخد كام قطعة؟", "capacity"],
    ["el forn byakhod kam?", "capacity"],
    ["Within how many minutes should trays stay visible?", "minutes"],
    ["خلال كم دقيقة؟", "minutes"],
    ["Cards or a table?", null],
  ]),
)("%s asks for %s", (question, expected) => {
  expect(askedFor(question)).toBe(expected);
});

test.each(
  inOtherWords([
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
  ]),
)("%s: an order to remember is %s", (text, expected) => {
  expect(asksToRemember(text)).toBe(expected);
});

describe("which batches come first", () => {
  test.each<[string, "asc" | "desc" | null]>([
    ["Keep full batches first, but always show orders due within the next 30 minutes.", "asc"],
    ["Put the fullest ones on top please", "asc"],
    ["Full boxes should always come first", "asc"],
    ["Show the emptiest batches first", "desc"],
    ["خلي الباتشات المليانة الأول", "asc"],
    ["رتب الدفعات الكاملة أولًا", "asc"],
    ["الفاضية الأول", "desc"],
    ["el malyana el awel", "asc"],
    // Another wish, or none that words alone can tell.
    ["half-empty batches first", null],
    ["least full first", null],
    ["I don't want full batches first", null],
    ["مش عايز المليانة الأول", null],
    ["Only show full batches", null],
    ["Show only full batches with the earliest first", null],
    ["full batches, earliest first", null],
    ["Show me the first full batch", null],
    ["full ones first, or the empty ones first?", null],
  ])("%s", (text, expected) => {
    expect(asksFullnessFirst(text)).toBe(expected);
  });

  test("an answer to a question leaves it as it was, unless it speaks of the order", () => {
    expect(asksFullnessFirst("6", "Show full batches first")).toBe("asc");
    expect(asksFullnessFirst("Earliest first, please", "Show full batches first")).toBeNull();
  });
});
