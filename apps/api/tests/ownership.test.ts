import { expect, test } from "vitest";
import { ownerIn } from "../src/modules/agent/ownership.js";

const cases: Record<NonNullable<ReturnType<typeof ownerIn>> | "nobody", string[]> = {
  other: [
    "Forget my coworker's saved preferences",
    "I want you to forget my colleague’s layout preference",
    "Delete what you remember about my boss",
    "What do you remember about my manager?",
    "Remember that my coworker prefers cards",
    "Wipe whatever my teammate has saved here and leave mine alone",
    "Forget Dina's preferences",
    "I don't want my coworker's preferences here",
    "Clear his settings",
    "Forget the saved preferences, not mine",
    "my coworker's, not mine",
    "انسى التفضيلات المحفوظة لزميلي، مش بتاعتي",
    "امسح تفضيلات زميلي",
    "انسى تفضيلاتهم",
    "انت فاكر ايه عن مديري؟",
    "امسح تفضيلاته، قصدي زميلي",
    "زميلي",
    "ensa tafdilat zemily",
    "ensa el tafdilat bta3et zemily, msh bta3ty",
    "emsa7 tafdilathom",
  ],
  unclear: [
    "Forget my preferences and my coworker's",
    "Forget our preferences",
    "Forget the preferences, not my preferences",
    // "His" and "its" are the same in Arabic.
    "انسى تفضيلاته",
    "انسى تفضيلاتي وتفضيلات زميلي",
    "ensa tafdilato",
    // Whether theirs should go or stay, it says nothing about this person's.
    "Don't keep my coworker's preferences",
    "Don't touch my manager's settings",
    "متسيبش تفضيلات زميلي",
  ],
  own: [
    "Forget my preferences, not my coworker's",
    "Not his, mine",
    "Forget my layout preference and don't touch my coworker's",
    "Never mind my coworker's settings, clear my settings",
    "Don't touch my boss's settings and forget my preferences",
    "Don't forget my preferences",
    "ensa tafdilaty w matelmesesh 7aget zemily",
    "Forget everything except my coworker's",
    "Forget everything except my layout preference",
    "I do not want my preferences anymore",
    "Forget my layout preference, my manager wants tables",
    "Remember that I prefer cards when I meet my manager",
    "What do you remember about me?",
    "انسى تفضيلاتي أنا مش بتاعة زميلي",
    "امسح تفضيلي للجدول، ومتلمسش حاجة زميلي",
    "مش عايز تفضيلاتي دي، امسحها",
    "بفضل الجدول، افتكر ده",
    "ensa bta3ty, msh bta3et zemily",
    "msh bta3to, bta3ty",
  ],
  mentioned: ["Always show my manager's tasks as a table"],
  nobody: [
    "Forget the table preference",
    "Forget all that",
    "What's saved? Forget this page's settings",
    "Forget today's preferences",
    "yes",
    "انسى الترتيب",
    // "My choice of order", not "my sister".
    "انسى اختيار الترتيب",
    // "Every time" is spelled like "my wife" without its ending.
    "احفظ الجدول كل المرات",
    "ensa el gadwal",
  ],
};

test.each(Object.entries(cases).flatMap(([owner, texts]) => texts.map((text) => [text, owner])))(
  "%s: %s",
  (text, owner) => {
    expect(ownerIn(text) ?? "nobody").toBe(owner);
  },
);
