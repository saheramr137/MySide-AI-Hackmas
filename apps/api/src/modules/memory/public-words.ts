/*
 * All that a request can say about itself outside of this server: some of these phrases, for situations at work that everybody knows. They are the same
 * for everybody, stand here for everybody to read, and name no person, no place, no amount and no record. What is sent is what stands before the colon,
 * in the order of this list, whichever of the words behind it was said. So neither the sentence nor its words can be read from it.
 *
 * The list decides only what may leave. Which of somebody's own conditions it is about is found by the index, and decided here.
 *
 * It has no days of the week and no times of the day: who speaks of a Monday has one in mind, and not something like it.
 */

/** Who somebody talks to, and how. In a question about data they say what it is for: "for the board". */
const AUDIENCE = `
presenting to the management board: board meeting, management meeting, board of directors, board, boardroom, directors, director, executives, executive, execs, c-suite, management, senior management, top management, leadership, leaders, chief executive, ceo, finance chief, cfo
meeting with my manager: manager, managers, supervisor, boss, bosses
meeting with investors: investors, investor, shareholders, shareholder
auditors are here, an audit: auditors, auditor, audit, audits, auditing, inspection, inspectors
giving a presentation with slides: presentation, presentations, presenting, present, slides, slide deck, slide, deck, powerpoint, pitch, pitching, speech, keynote, give a talk, demo, demonstration
in a negotiation: negotiation, negotiations, negotiate, negotiating
in an interview: interview, interviews
in a meeting: meeting, meetings, meet, sit down with, conference, conferences, summit, workshop, workshops, video call, video conference, online meeting
on the phone: phone call, call with, on a call, on the phone, telephone
عرض على مجلس الادارة: اجتماع مجلس الادارة, مجلس الادارة, البورد, الادارة, الادارة العليا
اجتماع مع المدير: مدير, مديرين, مدراء
اجتماع مع المستثمرين: مستثمرين, مستثمر, مساهمين
مراجعة ومراجعين: مراجعين, مراجع, مدقق, تدقيق, تفتيش
تقديم عرض بشرايح: عرض تقديمي, برزنتيشن, بريزنتيشن, هقدم, بقدم, اقدم, شرايح, سلايدز, شرائح
في مقابلة: مقابلة, انترفيو
في اجتماع: اجتماع, اجتماعات, ميتنج, ميتينج, نجتمع
على التليفون: مكالمة, مكالمات, تليفون
`;
const SITUATIONS = `
visitors are here: visitors, visitor, guests, guest
visiting somebody: visit, visits, visiting, appointment, appointments
with a partner: partners, partner
with a client, a customer: clients, client, customers, customer
with a supplier, a vendor: suppliers, supplier, vendors, vendor
with my team, my colleagues: colleagues, colleague, coworkers, coworker, co-worker, team, teammates
a new colleague starts: new colleague, new hire, new employee, new joiner, newcomer, newcomers, onboarding, trainees, trainee, interns, intern
writing the weekly report: weekly report, weekly summary, weekly update
writing the monthly report: monthly report, monthly summary, monthly update
writing a report, a summary: report, reports, reporting, summary, summaries, recap, newsletter
writing an email: email, emails, e-mail
planning next year, the yearly budget: next year, yearly plan, annual plan, yearly planning
planning, a budget, a forecast: planning, plan, plans, forecast, forecasts, forecasting, budget, budgets, budgeting, strategy, next quarter, next month
making a schedule: schedule, schedules, scheduling, rota
preparing something: prepare, prepares, preparing, preparation, get ready, getting ready
at the end of the month, closing the month: end of the month, end of month, month end, month-end, close the month
at the end of the quarter, closing the quarter: end of the quarter, quarter end, quarter-end, close the quarter
at the end of the year, closing the year: end of the year, end of year, year end, year-end
closing the books: closing, close the books, closing the books
a deadline, something is due: deadline, deadlines, due soon
on the weekend: weekend, weekends
in a hurry, little time: hurry, rush, rushing, rushed, short on time, no time, little time, few minutes, couple of minutes, five minutes, two minutes, ten minutes, a minute, running late, not much time, quick, quickly, at a glance, busy, swamped
an urgent problem, an emergency: urgent, urgently, emergency, asap, crisis, incident
with plenty of time: plenty of time, more time, take my time, no hurry
on holiday, time off work: holiday, holidays, vacation, vacations, annual leave, on leave, time off, day off, days off, off work, off tomorrow, off today, off next week, i m off, i am off, out of office, away from work
travelling, on a business trip: travelling, traveling, travel, on the road, on the go, business trip, trip, trips, flight, flights, airport, flying, hotel
on the way, driving: train, commute, commuting, car, driving, drive, on my way
on a small screen, on my phone: on my phone, mobile, small screen
working from home: working from home, from home, home office, remote
something goes wrong, a problem: problem, problems, trouble, issue, issues, something is wrong, goes wrong, went wrong, wrong, broken
a complaint: complaint, complaints, unhappy
looking for the cause: investigate, investigating, investigation, root cause, verify, verifying, double check, checking
reviewing something: review, reviews, reviewing
training, explaining something: training, trainings, teaching, teach, explain, explaining
handing over to a colleague: handover, hand over, handing over, cover for, covering for
making a decision: decision, decisions, decide, deciding, approval, approve, sign off
going into detail: in depth, deep dive
زيارة: زيارة, زيارات, ضيوف
مع عميل: عميل, عملاء, زبون, زباين
مع مورد: مورد, موردين
مع الفريق, مع زملائي: فريق, زملاء, زميل
موظف جديد بدأ: موظف جديد, زميل جديد
كتابة تقرير: تقرير, تقارير, ريبورت, ملخص
كتابة ايميل: ايميل, بريد
تخطيط السنة الجاية والميزانية: السنة الجاية, العام القادم
تخطيط وميزانية: تخطيط, خطة, اخطط, بخطط, ميزانية, موازنة, الشهر الجاي, الشهر القادم
اخر الشهر وتقفيل الشهر: اخر الشهر, نهاية الشهر, تقفيل الشهر
اخر السنة وتقفيل السنة: اخر السنة, نهاية السنة
موعد نهائي وتسليم قريب: موعد نهائي, ميعاد تسليم, ديدلاين
نهاية الاسبوع: نهاية الاسبوع, ويك اند
مستعجل ومفيش وقت: مستعجل, مستعجلة, بسرعة, السريع, مفيش وقت, دقايق, مشغول, مشغولة, زحمة
مشكلة عاجلة, طوارئ: عاجل, طوارئ, ضروري, ازمة
اجازة من الشغل: اجازة, اجازات, اجازتي, عطلة
مسافر في رحلة عمل: مسافر, مسافرة, سفر, سفرية, رحلة, مطار, طيارة, طيران
في الطريق, بسوق العربية: الطريق, سايق, عربية, قطر
شغل من البيت: من البيت
على شاشة صغيرة, على الموبايل: موبايل
حصلت مشكلة: مشكلة, مشاكل, غلط, عطل
شكوى: شكوى, شكاوى
مراجعة حاجة: مراجعة
تدريب وشرح: تدريب, اشرح, بشرح, شرح
تسليم الشغل لزميل: هسلم, تسليم
اخد قرار: قرار, قرارات
`;

/** As words are compared: in small letters, and in Arabic without what people write in several ways. */
export const plainWords = (text: string): string[] =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/gu, "")
    .replace(/[أإآ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/ة/gu, "ه")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
/** "والاجتماع", "للاجتماع" and "اجتماع" are one word. */
const ARABIC_BEGINNINGS = ["", "ال", "لل", "بال", "و", "ب", "ل", "وال", "ول", "وب", "ولل", "ف"];

interface Entry {
  /** What is sent. */
  text: string;
  ways: readonly (readonly string[])[];
  isAudience: boolean;
}
const entriesIn = (list: string, isAudience: boolean): Entry[] =>
  list
    .trim()
    .split("\n")
    .map((line) => {
      const [text = "", ways = ""] = line.split(": ");
      return { text, ways: ways.split(",").map(plainWords), isAudience };
    });
const ENTRIES: readonly Entry[] = [...entriesIn(AUDIENCE, true), ...entriesIn(SITUATIONS, false)];

const isSame = (said: string, word: string) =>
  said === word ||
  (/\p{Script=Arabic}/u.test(word) &&
    ARABIC_BEGINNINGS.some((beginning) => said === `${beginning}${word}`));

export interface PublicWord {
  text: string;
  isAudience: boolean;
  /** The words of the request that it stands for. */
  said: readonly string[];
}

/** What of a text stands in the list. The longest first: in "board meeting" neither "board" nor "meeting" counts again. */
export function publicWordsIn(text: string): PublicWord[] {
  const said = plainWords(text);
  const isTaken = said.map(() => false);
  const found = new Map<Entry, string[]>();
  const all = ENTRIES.flatMap((entry) => entry.ways.map((way) => ({ entry, way }))).toSorted(
    (one, other) => other.way.length - one.way.length,
  );
  for (const { entry, way } of all) {
    for (let at = 0; at + way.length <= said.length; at++) {
      const isHere = way.every(
        (word, index) => !isTaken[at + index] && isSame(said[at + index] ?? "", word),
      );
      if (!isHere) continue;
      const own = said.slice(at, at + way.length);
      way.forEach((_, index) => (isTaken[at + index] = true));
      found.set(entry, [...(found.get(entry) ?? []), ...own]);
    }
  }
  return ENTRIES.flatMap((entry) => {
    const own = found.get(entry);
    return own ? [{ text: entry.text, isAudience: entry.isAudience, said: own }] : [];
  });
}
