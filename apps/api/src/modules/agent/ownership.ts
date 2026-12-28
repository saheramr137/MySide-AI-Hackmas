import { normalize } from "./phrases.js";

/*
 * Whose preferences the person's words are about. The model says so as well, but it can be wrong, and only
 * this person's own preferences are ever within reach: a request about someone else's would change theirs.
 * It looks for a possessor next to what is possessed, in small vocabularies and never whole sentences.
 * Covers English, Arabic (also Egyptian) and Arabic in Latin letters.
 */

/**
 * "unclear" when the words speak of several people, or of someone who is not named. "mentioned" when another
 * person appears, but not as the owner. Null when they say nothing about it.
 */
export type Owner = "own" | "other" | "unclear" | "mentioned";

const PERSON = new RegExp(
  [
    "(?:co ?workers?|colleagues?|team ?mates?|team|boss|managers?|friends?|brother|sister|wife|husband|partner|someone|somebody|users?|employees?)",
    "(?:[وبل]|ال|لل)*(?:(?:زميل|زملا|مدير|صاحب|صديق|اصحاب|اصدقا|شريك|فريق|موظف)\\p{L}*|اخو(?:يا|ي)|اختي|جوزي|مراتي|حد)",
    "(?:[lwb]|[ae]l|le)?(?:z[aeo]?m[aei]+l\\w*|mod[ei]+r\\w*|sa[7h]b\\w*|a(?:5|kh)oya|o(?:5|kh)ty|fare+2\\w*|7ad)",
  ]
    .map((forms) => `^${forms}$`)
    .join("|"),
  "u",
);
const REMEMBERED =
  /^(?:preferences?|settings?|defaults?|memor(?:y|ies)|habits?|choices?|saved|stored)$|تفضيل|اعدادات|اختيارات|محفوظ|^(?:[ae]l)?(?:tafd[ie]+l|[ei]3dadat|ma7fo+[zu])\w*$/;
/** They like or keep something: "my coworker prefers". */
const LIKES =
  /^(?:prefers?|likes?|saved|chose|told)$|فضل|^بيحب|^حفظ|^اختار|^\w*fad+[ae]l\w*$|^bey?[7h]eb/;
/** The person after one of these is the owner: "about my coworker", "بتاعة زميلي". */
const OF = /^(?:about|of|عن|3an|(?:ال)?بتاع[ةهت]?|(?:[ae]l)?b[ei]?ta3(?:[aei]t)?)$/;
/** After one of these, another person is part of a situation: "when I meet my manager". */
const SITUATION = /^(?:when\w*|while|if|because|with|لما|مع|عشان|lamma|ma3a?|3ashan)$/;
const DETERMINER = /^(?:my|our|the|an?|another|this|that)$/;
/** Before "'s", these are no person: "today's", "this page's", "it's". */
const NO_OWNER =
  /^(?:it|that|what|let|there|here|he|she|who|how|where|to(?:day|night|morrow)|yesterday|week|month|day|morning|page|workspace|view|app|screen)$/;

/** What a possessive ending says: my, his or her, their. In Arabic "his" is also "its". */
const ENDING =
  /^(?:(?:و|ل|ب)?(?:ال)?(?:بتاعت?|تفضيل(?:ات)?|اعدادات|اختيارات)|(?:[ae]l)?(?:b[ei]?ta3(?:[aei]?t)?|tafd[ie]+l(?:at)?|[ei]3dadat))(?:(ي|ى|y|i|ee)|(ه|ها|o|oh|u|ha)|(هم|hom))$/;
const PRONOUN = /^(?:mine|(?:ال)?بتاعت?[يى]|(?:[ae]l)?b[ei]?ta3(?:[aei]?t)?(?:y|i|ee))$/;
const ABOUT_ME = /^(?:عن[يى]|3an+[iy])$/;
const I_PREFER = /^(?:(?:ا?نا)?بفضل|بحب|ba?fad+[ae]l|ba[7h]eb+)$/;

const NOT = /^(?:not|مش|ليس|وليس|m[eiou]?sh)$/;
const EXCEPT =
  /^(?:except|leave|keep|سيب|خل[يى]|s[ei]+b|khal+[iy]|غير|الا|عدا|8e+r|ghe+r|[ei]l+a)$/;
/** An order not to do something: "never", "متلمسش", "matelmesesh". What follows is not what is asked for. */
const DO_NOT = /^(?:never|without|بلاش|balash|[وف]?ما?ت\p{L}{2,}ش[يو]?|w?ma?t\w{2,}sh[iyo]?)$/u;
/** "I do not want" says what someone thinks, and is no order. */
const SUBJECT = /^(?:i|we|they|he|she|you)$/;
/** Between a negation and what it negates: "not the ones of my coworker". */
const FILLER = /^(?:the|those|ones?|of|for|from|about|اللي|el+[iy]|عن|3an)$/;
const AND = /^(?:and|w|و)$/;
const BUT = /^(?:but|only|بس|لكن|bas+|lak[ei]n)$/;

/** Enough words for "my saved view preferences". */
const REACH = 4;
/** "For my coworker", "زميلي". */
const ANSWER_LENGTH = 3;

interface Found {
  own: boolean;
  /** A bare "mine", which leaves nothing else that could be meant. */
  isPronoun: boolean;
  other: boolean;
  vague: boolean;
  person: boolean;
}

/** With `isAnswer`, the words are all that was said, and too few to say more than whose. */
function findIn(words: readonly string[], isAnswer: boolean): Found {
  const found: Found = { own: false, isPronoun: false, other: false, vague: false, person: false };
  /** Whether something remembered follows closely, with nobody else named before it. */
  const owns = (index: number) => {
    const next = words.slice(index + 1, index + 1 + REACH);
    const thing = next.findIndex((word) => REMEMBERED.test(word));
    return thing >= 0 && !next.slice(0, thing).some((word) => word === "'s" || PERSON.test(word));
  };
  words.forEach((word, index) => {
    const before = words.slice(0, index);
    const [next = "", afterNext = ""] = words.slice(index + 1);
    const isLast = index === words.length - 1;

    if (PRONOUN.test(word)) found.own = found.isPronoun = true;
    if (ABOUT_ME.test(word) || I_PREFER.test(word)) found.own = true;
    if (word === "me" && before.at(-1) === "about") found.own = true;
    if (word === "i" && (next === "prefer" || (next === "like" && afterNext !== "to"))) {
      found.own = true;
    }
    if (word === "my" && owns(index)) found.own = true;
    if (word === "our" && owns(index)) found.vague = true;
    if (/^(?:his|her|their)$/.test(word) && owns(index)) found.other = true;
    if (/^(?:hers|theirs)$/.test(word) || (word === "his" && isLast)) found.other = true;
    if (word === "'s" && !NO_OWNER.test(before.at(-1) ?? "") && (isLast || owns(index))) {
      found.other = true;
    }
    const [, my, his, their] = ENDING.exec(word) ?? [];
    if (my) found.own = true;
    if (his) found.vague = true;
    if (their) found.other = true;

    if (PERSON.test(word)) {
      found.person = true;
      const link = before.findLast((earlier) => !DETERMINER.test(earlier)) ?? "";
      const thing = before.findLastIndex((earlier) => REMEMBERED.test(earlier));
      const isOwner =
        OF.test(link) ||
        LIKES.test(next) ||
        LIKES.test(afterNext) ||
        (thing >= 0 && !before.slice(thing).some((between) => SITUATION.test(between))) ||
        isAnswer;
      if (isOwner) found.other = true;
    }
  });
  return found;
}

interface Part {
  words: string[];
  negated: "not" | "except" | "action" | null;
}

/** Parts of the text, each said, excluded or part of an order not to do something. "I do not want" is just said. */
function partsOf(text: string): Part[] {
  return text.split(/[.,;:!?،؛؟\n]+/).flatMap((clause) => {
    const words: string[] =
      normalize(
        clause.replace(/co-worker/gi, "coworker").replace(/['’]s(?!\p{L})/giu, " 's "),
      ).match(/'s|[\p{L}\d]+/gu) ?? [];
    const parts: Part[] = [{ words: [], negated: null }];
    words.forEach((word, index) => {
      const negated = NOT.test(word) ? "not" : EXCEPT.test(word) ? "except" : null;
      const next =
        words.slice(index + 1).find((later) => !FILLER.test(later) && !OF.test(later)) ?? "";
      const isOfOwner =
        DETERMINER.test(next) ||
        /^(?:his|hers?|theirs?)$/.test(next) ||
        [PERSON, PRONOUN, ENDING].some((pattern) => pattern.test(next)) ||
        words[words.indexOf(next, index) + 1] === "'s";
      const isDont = /^(?:don|do)$/.test(word) && /^(?:t|not)$/.test(words[index + 1] ?? "");
      const isInOrder = parts.at(-1)?.negated === "action";
      // In "do not keep my coworker's", the order counts and not the "keep".
      if (negated && isOfOwner && !isInOrder) parts.push({ words: [], negated });
      else if (DO_NOT.test(word) || (isDont && !SUBJECT.test(words[index - 1] ?? ""))) {
        parts.push({ words: [], negated: "action" });
      } else if (AND.test(word) && isInOrder) {
        parts.push({ words: [], negated: null });
      } else if (BUT.test(word)) parts.push({ words: [], negated: null });
      else parts.at(-1)?.words.push(word);
    });
    return parts.filter((part) => part.words.length > 0);
  });
}

export function ownerIn(text: string): Owner | null {
  const all = partsOf(text);
  const isAnswer = all.reduce((sum, { words }) => sum + words.length, 0) <= ANSWER_LENGTH;
  const parts = all.map(({ words, negated }) => ({ negated, ...findIn(words, isAnswer) }));
  const said = parts.filter(({ negated }) => !negated);
  const isSaid = (key: "own" | "other" | "vague") => said.some((part) => part[key]);
  const isPerson = parts.some(({ person }) => person);

  if (isSaid("other")) return isSaid("own") ? "unclear" : "other";
  if (isSaid("vague")) return isPerson && !isSaid("own") ? "other" : "unclear";
  if (isSaid("own")) return "own";
  // "The saved ones, not mine" can only be someone else's. "Not my sorting preference" may name another of theirs.
  const refused = parts.filter(({ negated, own }) => negated === "not" && own);
  if (refused.length > 0) return refused.some((part) => part.isPronoun) ? "other" : "unclear";
  // "Do not touch my coworker's" leaves open what is to be changed instead: "do not keep" would mean theirs.
  if (
    parts.some(
      ({ negated, other, vague, person }) => negated === "action" && (other || vague || person),
    )
  ) {
    return "unclear";
  }
  if (parts.some(({ negated, own, other, vague }) => negated && (own || other || vague))) {
    return "own";
  }
  return isPerson ? "mentioned" : null;
}
