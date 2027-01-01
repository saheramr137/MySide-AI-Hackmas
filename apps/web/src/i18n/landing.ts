import type { Locale } from "./i18n";

/** The people whose shadows can be stepped into, and what each of them asks. */
export const ROLES = [
  "accountant",
  "recruiter",
  "developer",
  "manager",
  "marketer",
  "operations",
  "property",
  "owner",
] as const;
export type Role = (typeof ROLES)[number];

interface RoleWords {
  /** In a list. */
  name: string;
  /** "An accountant thinks in", which the noun completes. */
  thinks: string;
  noun: string;
  question: string;
  /** Only where the question is in another language than the page. */
  translation?: string;
  benefit: string;
}

/** A request that the product knows by heart, in both of its languages. */
export const REQUESTS: Record<Locale, string> = {
  en: "Show my tasks as cards, urgent ones first",
  ar: "اعرض مهامي كبطاقات، العاجلة أولًا",
};

/** The words of the public page. They load with it, so the workspace does not carry them. */
export interface LandingWords {
  /** For search results and the browser's tab. */
  title: string;
  nav: {
    label: string;
    how: string;
    roles: string;
    safety: string;
    pilot: string;
    questions: string;
    menu: string;
    close: string;
    home: string;
  };
  open: string;
  example: string;
  /** Between the parts of a line, with its space. */
  comma: string;
  opening: {
    title: readonly [string, string];
    intro: string;
    how: string;
    /** Names the links inside the shadows. */
    stand: string;
    you: string;
    shadows: Record<Role, string>;
  };
  again: {
    lines: readonly [string, string];
    again: string;
    caption: string;
    /** What is typed every time, what it is about, and why it need not be said. */
    said: readonly { text: string; about: string; because: string }[];
    question: string;
    close: string;
  };
  roles: {
    title: string;
    choose: string;
    asks: string;
    source: string;
    each: Record<Role, RoleWords>;
    answers: {
      invoices: (count: string) => string;
      noAmount: string;
      total: string;
      stages: { screening: string; interview: string; offer: string };
      severity: { high: string; medium: string; low: string };
      since: (day: string) => string;
      hours: (count: string) => string;
      noFee: string;
      perLead: string;
      noLeads: string;
      leadsMissing: string;
      sent: (day: string) => string;
      rooms: string;
      furnished: string;
      unfurnished: string;
      waiting: string;
    };
  };
  how: {
    title: readonly [string, string, string];
    intro: string;
    steps: { say: Step; see: Step; keep: Step; remember: Step };
    languages: string;
    agent: string;
    either: string;
    restart: string;
    kept: string;
    cancelled: string;
    remembered: string;
    caption: string;
    /** Made-up tasks. */
    tasks: readonly { title: string; priority: "urgent" | "normal" }[];
  };
  portrait: { lines: readonly [string, string, string]; text: string };
  truth: {
    title: readonly [string, string];
    intro: string;
    choose: string;
    /** Names the switch between the two views on a small screen. */
    views: string;
    lead: { who: string; view: string };
    interviewer: { who: string; view: string };
    record: string;
    same: string;
    candidate: string;
    phone: string;
    team: string;
    stage: string;
    applied: string;
    salary: string;
    onlyAverages: string;
    /** Who a field of the record is shown to. */
    sees: { both: string; lead: string; nobody: string };
    list: { title: string; count: string };
    salaries: { title: string; text: string };
    hidden: { title: string; text: string };
  };
  light: {
    title: string;
    intro: string;
    steps: string;
    today: { name: string; title: string; text: string };
    asked: { name: string; title: string; text: string };
    safer: { name: string; title: string; text: string };
    batch: (number: string) => string;
    forCustomer: (customer: string, time: string) => string;
    outOfSight: string;
    rule: string;
    caption: string;
  };
  pilot: {
    title: string;
    text: string;
    price: { title: string; amount: string; per: string; note: string };
    questions: string;
    faq: readonly { question: string; answer: string }[];
  };
  closing: {
    lines: readonly [string, string];
    text: string;
    page: string;
    workspace: string;
    follow: string;
    /** Names a profile, such as "MySide AI on Instagram". */
    on: (place: string) => string;
    settings: string;
    status: string;
    photographs: string;
    notCustomers: string;
    top: string;
  };
}

interface Step {
  title: string;
  text: string;
}

const en: LandingWords = {
  title: "AI that works the way you do",
  nav: {
    label: "On this page",
    how: "How it works",
    roles: "Your role",
    safety: "Safety",
    pilot: "Pilot price",
    questions: "Questions",
    menu: "Menu",
    close: "Close",
    home: "MySide AI, to the top of the page",
  },
  open: "Open workspace",
  example: "Example",
  comma: ", ",
  opening: {
    title: ["AI that works", "the way you do."],
    intro:
      "MySide AI is a workspace for individuals and teams. It shapes your data around you: say how you work, see the change first, and keep it only if it's right.",
    how: "See how it works",
    stand: "See the page through somebody's eyes",
    you: "You",
    shadows: {
      accountant: "Accountant",
      recruiter: "Recruiter",
      developer: "Developer",
      manager: "Project manager",
      marketer: "Marketer",
      operations: "Operations",
      property: "Real estate",
      owner: "Business owner",
    },
  },
  again: {
    lines: ["New chat.", "Same introduction."],
    again: "Again.",
    caption: "What you type before you get to ask",
    said: [
      {
        text: "Hi, I'm in finance, so I'm allowed to see the amounts.",
        about: "Access",
        because: "Your account already says what you may see.",
      },
      {
        text: "The invoices are in the table that we all share.",
        about: "Records",
        because: "It's here, and it's shared with you.",
      },
      {
        text: "Put the largest first, like last time.",
        about: "Order",
        because: "Remembered, because you confirmed it once.",
      },
      {
        text: "And in English, please.",
        about: "Language",
        because: "Your language is a setting.",
      },
    ],
    question: "Who still hasn't paid us?",
    close: "With MySide AI, you start at the question.",
  },
  roles: {
    title: "One company. Everyone thinks in something else.",
    choose: "Choose a role",
    asks: "Asked in MySide",
    source:
      "Made-up tables that come with MySide. The answers were worked out by its own calculation engine.",
    each: {
      accountant: {
        name: "Accountant",
        thinks: "An accountant thinks in",
        noun: "numbers.",
        question: "What is still unpaid, by client?",
        benefit:
          "Every total knows its rows. An invoice without an amount is left out and named, never counted as zero.",
      },
      recruiter: {
        name: "Recruiter",
        thinks: "A recruiter thinks in",
        noun: "people.",
        question: "Where is everyone in the process?",
        benefit:
          "Fifteen people instead of fifteen rows. Phone numbers appear only for those who are allowed to see them.",
      },
      developer: {
        name: "Developer",
        thinks: "A developer thinks in",
        noun: "code.",
        question: "Which issues are still open, oldest first?",
        benefit: "Twelve issues in the table, five that need you. The severe one is easy to spot.",
      },
      manager: {
        name: "Project manager",
        thinks: "A project manager thinks in",
        noun: "decisions.",
        question: "What is in progress, and since when?",
        benefit:
          "What has been open longest comes first. A missing fee is shown as missing, so you know what to settle.",
      },
      marketer: {
        name: "Marketer",
        thinks: "A marketer thinks in",
        noun: "audiences.",
        question: "What does a lead cost in each channel?",
        benefit:
          "Spend divided by leads. Where there were none, MySide says so instead of making up a number.",
      },
      operations: {
        name: "Operations",
        thinks: "Operations thinks in",
        noun: "movement.",
        question: "What hasn't arrived yet?",
        benefit: "Nine shipments are done and out of the way. These three are not.",
      },
      property: {
        name: "Real estate",
        thinks: "Real estate thinks in",
        noun: "places.",
        question: "كام شقة ٣ غرف في المعادي؟",
        translation: "How many three-room flats are there in Maadi?",
        benefit: "Ask in Arabic about a table in Arabic, in the words you'd use with a colleague.",
      },
      owner: {
        name: "Business owner",
        thinks: "A business owner thinks in",
        noun: "outcomes.",
        question: "How much are we waiting to be paid?",
        benefit: "One figure to act on, and the two projects behind it.",
      },
    },
    answers: {
      invoices: (count) => (count === "1" ? "1 invoice" : `${count} invoices`),
      noAmount: "INV-310 has no amount, so it isn't in this total.",
      total: "Unpaid",
      stages: { screening: "Screening", interview: "Interview", offer: "Offer" },
      severity: { high: "high", medium: "medium", low: "low" },
      since: (day) => `since ${day}`,
      hours: (count) => `${count} hours`,
      noFee: "no fee yet",
      perLead: "per lead",
      noLeads: "no leads yet",
      leadsMissing: "leads not recorded",
      sent: (day) => `sent ${day}`,
      rooms: "3 rooms, Maadi",
      furnished: "furnished",
      unfurnished: "unfurnished",
      waiting: "Waiting for payment",
    },
  },
  how: {
    title: ["Say it.", "See it first.", "Keep it if it's right."],
    intro:
      "Your request becomes a proposal, tried on the real records and shown beside what you have now. Nothing changes until you say so.",
    steps: {
      say: {
        title: "Say what you need",
        text: "Type it or speak it, in English or Arabic. There is no menu to learn.",
      },
      see: {
        title: "See it before it's yours",
        text: "Switch between your view now and the one you asked for. Same records, both times.",
      },
      keep: {
        title: "You decide",
        text: "Keep it or cancel it. Either way, only your view is at stake, never the work itself.",
      },
      remember: {
        title: "It remembers, if you agree",
        text: "Only what you confirm. You can read it and have it forgotten in settings.",
      },
    },
    languages: "Language of the request",
    agent: "MySide agent",
    either: "Typed or spoken",
    restart: "Start again",
    kept: "This is your view now. Nobody else's has changed.",
    cancelled: "Cancelled. Nothing changed.",
    remembered: "Your next list starts this way.",
    caption: "Made-up tasks, shown with MySide's own components. Not a live answer.",
    tasks: [
      { title: "Send the November report", priority: "normal" },
      { title: "Approve the supplier's offer", priority: "urgent" },
      { title: "Book a room for Monday", priority: "normal" },
      { title: "Call Harbor Co back", priority: "urgent" },
    ],
  },
  portrait: {
    lines: ["Your work.", "Your perspective.", "Your AI."],
    text: "What you change is yours alone. Your colleagues keep the view that suits them.",
  },
  truth: {
    title: ["Different views.", "The same truth."],
    intro:
      "Fifteen candidates, one table. The people lead and the interviewer each see it their way, and only as much of it as they are allowed to.",
    choose: "Choose a person to find the same record in both views.",
    views: "Whose view",
    lead: { who: "People lead", view: "By stage" },
    interviewer: { who: "Interviewer", view: "A list, in Arabic" },
    record: "One record",
    same: "Seen twice, kept once.",
    candidate: "Candidate",
    phone: "Phone",
    team: "Team",
    stage: "Stage",
    applied: "Applied",
    salary: "Expected salary",
    onlyAverages: "only as an average",
    sees: { both: "both see it", lead: "only the people lead sees it", nobody: "nobody sees it" },
    list: { title: "Candidates", count: "15 people" },
    salaries: {
      title: "Averages, not salaries",
      text: "The people lead gets the average expected salary of a team, and only when five or more people are in it. Nobody gets a single salary.",
    },
    hidden: {
      title: "Left out without a trace",
      text: "The interviewer has no phone numbers, and isn't told that there are any.",
    },
  },
  light: {
    title: "What would you stop seeing?",
    intro:
      "A tidy view can leave something important in the dark. MySide tries every view on the records first and tells you what would disappear, for whom, and by when.",
    steps: "Steps of the example",
    today: {
      name: "Today",
      title: "Everything is in sight",
      text: "14 items in two orders, due by 5:00\u00a0PM.",
    },
    asked: {
      name: "As asked",
      title: "“Only show full batches”",
      text: "It sounds tidy. But John's last 2\u00a0items don't fill a batch. They would vanish 20\u00a0minutes before they are due.",
    },
    safer: {
      name: "Safer version",
      title: "All 14 stay in the light",
      text: "Batches that aren't full stay in sight when they are due within 30\u00a0minutes. This version can be kept.",
    },
    batch: (number) => `Batch ${number}`,
    forCustomer: (customer, time) => `${customer}, ${time}`,
    outOfSight: "Out of sight",
    rule: "A view that hides work due within 30\u00a0minutes can't be kept. By anyone.",
    caption: "Prepared results from the product's own rules. Not a live answer.",
  },
  pilot: {
    title: "See your side of it.",
    text: "Open the workspace, ask for a view, and compare it before you decide. Nothing changes until you keep it.",
    price: {
      title: "Proposed pilot price",
      amount: "$29",
      per: "per location, per month",
      note: "A proposal for early pilots, not a subscription you can buy. Nothing here takes a payment.",
    },
    questions: "Fair questions",
    faq: [
      {
        question: "Can it change our records?",
        answer:
          "Not by changing a view. Asking, previewing and keeping one leaves every record exactly as it was, and everyone else's view too.",
      },
      {
        question: "Does it ever apply something by itself?",
        answer:
          "No. A proposal waits until you keep it. If you cancel or walk away, nothing has happened.",
      },
      {
        question: "What does it remember about me?",
        answer:
          "Only what you confirmed: a layout, an order, and where they apply. You can read all of it in settings, and have it forgotten.",
      },
      {
        question: "Who can see a table that I bring?",
        answer:
          "Only you, until you share it. Then others get just the columns that you marked as not personal. Until you say otherwise, every column counts as personal.",
      },
      {
        question: "Which files can I bring?",
        answer:
          "CSV files in UTF-8, up to 1\u00a0MB and 5,000\u00a0rows. This is an early version, so please bring made-up data only, not real customers.",
      },
      {
        question: "Does it work in Arabic?",
        answer:
          "Yes. The whole workspace is in English and Arabic, and you can ask in either, typed or spoken.",
      },
      {
        question: "What happens when the AI is unavailable?",
        answer:
          "Your tables, calculations, suggested questions and kept views still work. Only questions in your own words have to wait.",
      },
      {
        question: "Can I buy it today?",
        answer:
          "Not yet. The price is a proposal for early pilots, and nothing here takes a payment.",
      },
    ],
  },
  closing: {
    lines: ["Finally, an AI", "on your side."],
    text: "The same data as everyone else. Seen the way you work.",
    page: "The whole page",
    workspace: "Workspace",
    follow: "Follow the work",
    on: (place) => `MySide AI on ${place}`,
    settings: "Language and light",
    status:
      "MySide is an early prototype that runs on made-up records. On a server without an AI model, the agent answers a small set of example requests.",
    photographs: "Photographs, recoloured by us:",
    notCustomers: "The people in them are not customers of MySide AI.",
    top: "Back to the top",
  },
};

const ar: LandingWords = {
  title: "ذكاء اصطناعي يعمل بطريقتك",
  nav: {
    label: "في هذه الصفحة",
    how: "كيف يعمل",
    roles: "دورك",
    safety: "الأمان",
    pilot: "سعر التجربة",
    questions: "الأسئلة",
    menu: "القائمة",
    close: "إغلاق",
    home: "MySide AI، إلى أعلى الصفحة",
  },
  open: "افتح مساحة العمل",
  example: "مثال",
  comma: "، ",
  opening: {
    title: ["ذكاء اصطناعي", "يعمل بطريقتك."],
    intro:
      "MySide AI مساحة عمل للأفراد والفرق تشكّل بياناتك حولك. قل كيف تعمل، وشاهد التغيير أولًا، ولا تحتفظ به إلا إذا ناسبك.",
    how: "شاهد كيف يعمل",
    stand: "شاهد الصفحة بعين شخص آخر",
    you: "أنت",
    shadows: {
      accountant: "المحاسبة",
      recruiter: "التوظيف",
      developer: "البرمجة",
      manager: "إدارة المشاريع",
      marketer: "التسويق",
      operations: "العمليات",
      property: "العقارات",
      owner: "إدارة الشركة",
    },
  },
  again: {
    lines: ["محادثة جديدة.", "التعريف نفسه."],
    again: "مرة أخرى.",
    caption: "ما تكتبه قبل أن تصل إلى سؤالك",
    said: [
      {
        text: "مرحبًا، أعمل في المالية، فيحق لي أن أرى المبالغ.",
        about: "الصلاحيات",
        because: "حسابك يحدد أصلًا ما يمكنك رؤيته.",
      },
      {
        text: "الفواتير في الجدول الذي نتشاركه جميعًا.",
        about: "السجلات",
        because: "الجدول هنا، وهو مشترك معك.",
      },
      {
        text: "ابدأ بالأكبر، مثل المرة الماضية.",
        about: "الترتيب",
        because: "محفوظ، لأنك أكدته مرة.",
      },
      { text: "وبالعربية من فضلك.", about: "اللغة", because: "لغتك من الإعدادات." },
    ],
    question: "من لم يدفع لنا بعد؟",
    close: "مع MySide AI، تبدأ من السؤال.",
  },
  roles: {
    title: "شركة واحدة، ولكل شخص فيها ما يفكر به.",
    choose: "اختر دورًا",
    asks: "سؤال في MySide",
    source: "جداول خيالية تأتي مع MySide، وقد حسب الإجابات محرك الحساب الخاص به.",
    each: {
      accountant: {
        name: "المحاسبة",
        thinks: "المحاسبة تفكر",
        noun: "بالأرقام.",
        question: "ما الذي لم يُدفع بعد، حسب العميل؟",
        benefit: "كل مجموع يعرف صفوفه. الفاتورة التي بلا مبلغ تُستبعد وتُذكر، ولا تُحسب صفرًا أبدًا.",
      },
      recruiter: {
        name: "التوظيف",
        thinks: "التوظيف يفكر",
        noun: "بالناس.",
        question: "أين وصل كل مرشح؟",
        benefit: "خمسة عشر شخصًا بدل خمسة عشر صفًا. لا تظهر أرقام الهواتف إلا لمن يُسمح له برؤيتها.",
      },
      developer: {
        name: "البرمجة",
        thinks: "البرمجة تفكر",
        noun: "بالكود.",
        question: "ما المشكلات المفتوحة حتى الآن، الأقدم أولًا؟",
        benefit: "في الجدول اثنتا عشرة مشكلة، وخمس منها تحتاج إليك. والأشد خطورة تظهر بوضوح.",
      },
      manager: {
        name: "إدارة المشاريع",
        thinks: "إدارة المشاريع تفكر",
        noun: "بالقرارات.",
        question: "ما الذي نعمل عليه الآن، ومنذ متى؟",
        benefit: "ما بدأ أولًا يظهر أولًا. والأتعاب الناقصة تظهر ناقصة، فتعرف ما الذي يجب حسمه.",
      },
      marketer: {
        name: "التسويق",
        thinks: "التسويق يفكر",
        noun: "بالجمهور.",
        question: "كم يكلفنا العميل المحتمل في كل قناة؟",
        benefit:
          "الإنفاق مقسومًا على العملاء المحتملين. وإن لم يوجد أحد، يقول MySide ذلك ولا يخترع رقمًا.",
      },
      operations: {
        name: "العمليات",
        thinks: "العمليات تفكر",
        noun: "بالحركة.",
        question: "ما الذي لم يصل بعد؟",
        benefit: "تسع شحنات وصلت ولم تعد تشغلك. وهذه الثلاث لم تصل.",
      },
      property: {
        name: "العقارات",
        thinks: "العقارات تفكر",
        noun: "بالأماكن.",
        question: "كام شقة ٣ غرف في المعادي؟",
        benefit: "اسأل بالعربية عن جدول بالعربية، وبالكلمات التي تقولها لزميلك.",
      },
      owner: {
        name: "إدارة الشركة",
        thinks: "إدارة الشركة تفكر",
        noun: "بالنتائج.",
        question: "كم ننتظر أن يُدفع لنا؟",
        benefit: "رقم واحد تتصرف بناءً عليه، والمشروعان اللذان وراءه.",
      },
    },
    answers: {
      invoices: (count) =>
        count === "١" ? "فاتورة واحدة" : count === "٢" ? "فاتورتان" : `${count} فواتير`,
      noAmount: "الفاتورة INV-310 بلا مبلغ، فهي خارج هذا المجموع.",
      total: "غير مدفوع",
      stages: { screening: "الفرز", interview: "المقابلة", offer: "العرض" },
      severity: { high: "عالية", medium: "متوسطة", low: "منخفضة" },
      since: (day) => `منذ ${day}`,
      hours: (count) => `${count} ساعة`,
      noFee: "بلا أتعاب بعد",
      perLead: "لكل عميل محتمل",
      noLeads: "لا أحد بعد",
      leadsMissing: "العدد غير مسجّل",
      sent: (day) => `أُرسلت ${day}`,
      rooms: "٣ غرف، المعادي",
      furnished: "مفروشة",
      unfurnished: "غير مفروشة",
      waiting: "في انتظار الدفع",
    },
  },
  how: {
    title: ["قل ما تريد.", "شاهده أولًا.", "احتفظ به إن ناسبك."],
    intro:
      "يصبح طلبك اقتراحًا يُجرَّب على السجلات نفسها، ويظهر بجانب ما لديك الآن. ولا يتغير شيء حتى توافق.",
    steps: {
      say: {
        title: "قل ما تحتاج إليه",
        text: "اكتبه أو انطقه، بالعربية أو الإنجليزية. لا قوائم عليك تعلّمها.",
      },
      see: {
        title: "شاهده قبل أن يصبح لك",
        text: "تنقّل بين عرضك الآن والعرض الذي طلبته. السجلات نفسها في الحالتين.",
      },
      keep: {
        title: "القرار لك",
        text: "احتفظ به أو ألغه. وفي الحالتين يتعلق الأمر بعرضك وحدك، لا بالعمل نفسه.",
      },
      remember: {
        title: "يتذكر إن وافقت",
        text: "ما تؤكده فقط. ويمكنك قراءته وطلب نسيانه من الإعدادات.",
      },
    },
    languages: "لغة الطلب",
    agent: "مساعد MySide",
    either: "كتابةً أو صوتًا",
    restart: "ابدأ من جديد",
    kept: "هذا عرضك الآن. ولم يتغير عرض أحد غيرك.",
    cancelled: "أُلغي الطلب. لم يتغير شيء.",
    remembered: "ستبدأ قائمتك القادمة بهذا الشكل.",
    caption: "مهام خيالية تعرضها مكونات MySide نفسها، وليست إجابة مباشرة.",
    tasks: [
      { title: "إرسال تقرير نوفمبر", priority: "normal" },
      { title: "الموافقة على عرض المورّد", priority: "urgent" },
      { title: "حجز قاعة ليوم الاثنين", priority: "normal" },
      { title: "معاودة الاتصال بشركة Harbor", priority: "urgent" },
    ],
  },
  portrait: {
    lines: ["عملك.", "منظورك.", "ذكاؤك الاصطناعي."],
    text: "ما تغيّره يخصك وحدك. ويحتفظ كل زميل بالعرض الذي يناسبه.",
  },
  truth: {
    title: ["عروض مختلفة.", "والحقيقة واحدة."],
    intro:
      "خمسة عشر مرشحًا في جدول واحد. تراه إدارة الموظفين بطريقتها ويراه من يجري المقابلات بطريقته، ولا يرى أيٌّ منهما إلا ما يُسمح له به.",
    choose: "اختر شخصًا لتجد السجل نفسه في العرضين.",
    views: "عرض مَن",
    lead: { who: "إدارة الموظفين", view: "حسب المرحلة" },
    interviewer: { who: "من يجري المقابلات", view: "قائمة بالإنجليزية" },
    record: "سجل واحد",
    same: "يُرى مرتين ويُحفظ مرة.",
    candidate: "المرشح",
    phone: "الهاتف",
    team: "الفريق",
    stage: "المرحلة",
    applied: "تاريخ التقديم",
    salary: "الراتب المتوقع",
    onlyAverages: "كمتوسط فقط",
    sees: { both: "يراه الاثنان", lead: "تراه إدارة الموظفين وحدها", nobody: "لا يراه أحد" },
    list: { title: "المرشحون", count: "١٥ شخصًا" },
    salaries: {
      title: "متوسطات لا رواتب",
      text: "ترى إدارة الموظفين متوسط الراتب المتوقع للفريق، وفقط إذا ضم خمسة أشخاص أو أكثر. ولا يرى أحد راتبًا بعينه.",
    },
    hidden: {
      title: "ما لا يُسمح به لا يُذكر",
      text: "لا يرى من يجري المقابلات أرقام الهواتف، ولا يعرف أصلًا أنها موجودة.",
    },
  },
  light: {
    title: "ما الذي لن تراه بعد الآن؟",
    intro:
      "قد يترك العرض المرتب شيئًا مهمًا في الظلام. يجرّب MySide كل عرض على السجلات أولًا، ويخبرك بما سيختفي، ولمن، ومتى موعده.",
    steps: "خطوات المثال",
    today: {
      name: "اليوم",
      title: "كل شيء ظاهر",
      text: "١٤ قطعة في طلبين، موعدهما قبل ٥:٠٠\u00a0م.",
    },
    asked: {
      name: "كما طُلب",
      title: "«اعرض الدفعات الممتلئة فقط»",
      text: "يبدو الأمر مرتبًا، لكن آخر قطعتين لدى John لا تملآن دفعة. ستختفيان قبل موعدهما بعشرين دقيقة.",
    },
    safer: {
      name: "صيغة أكثر أمانًا",
      title: "القطع الـ١٤ كلها في الضوء",
      text: "تبقى الدفعات غير الممتلئة ظاهرة إذا كان موعدها خلال ٣٠\u00a0دقيقة. ويمكن الاحتفاظ بهذه الصيغة.",
    },
    batch: (number) => `الدفعة ${number}`,
    forCustomer: (customer, time) => `${customer}، ${time}`,
    outOfSight: "خارج النظر",
    rule: "العرض الذي يخفي عملًا موعده خلال ٣٠\u00a0دقيقة لا يمكن لأحد الاحتفاظ به.",
    caption: "نتائج معدّة مسبقًا وفق قواعد المنتج نفسه، وليست إجابة مباشرة.",
  },
  pilot: {
    title: "شاهد الأمر من جانبك.",
    text: "افتح مساحة العمل واطلب عرضًا وقارنه قبل أن تقرر. لا يتغير شيء حتى تحتفظ به.",
    price: {
      title: "سعر مقترح للتجربة",
      amount: "٢٩ دولارًا",
      per: "لكل موقع شهريًا",
      note: "هذا مقترح للتجارب الأولى وليس اشتراكًا متاحًا للشراء. لا تُحصّل أي مدفوعات هنا.",
    },
    questions: "أسئلة في محلها",
    faq: [
      {
        question: "هل يمكنه تغيير سجلاتنا؟",
        answer:
          "ليس بتغيير العرض. الطلب والمعاينة والاحتفاظ تترك كل سجل كما كان تمامًا، وكذلك عروض الآخرين.",
      },
      {
        question: "هل يطبّق شيئًا من تلقاء نفسه؟",
        answer: "لا. ينتظر الاقتراح حتى تحتفظ به. وإن ألغيته أو انصرفت عنه، فلم يحدث شيء.",
      },
      {
        question: "ماذا يتذكر عني؟",
        answer:
          "ما أكدته أنت فقط: تخطيطًا وترتيبًا والمكان الذي ينطبقان عليه. يمكنك قراءة ذلك كله في الإعدادات وطلب نسيانه.",
      },
      {
        question: "من يرى الجدول الذي أحضره؟",
        answer:
          "أنت وحدك حتى تشاركه. وعندها لا يرى الآخرون إلا الأعمدة التي قلت إنها ليست شخصية. وكل عمود يُعد شخصيًا ما لم تقل غير ذلك.",
      },
      {
        question: "ما الملفات التي يمكنني إحضارها؟",
        answer:
          "ملفات CSV بترميز UTF-8 حتى ١\u00a0م.ب و٥٬٠٠٠\u00a0صف. هذه نسخة مبكرة، فأحضر بيانات خيالية فقط، لا بيانات عملاء حقيقيين.",
      },
      {
        question: "هل يعمل بالعربية؟",
        answer:
          "نعم. مساحة العمل كلها بالعربية والإنجليزية، ويمكنك أن تسأل بأي منهما كتابةً أو صوتًا.",
      },
      {
        question: "ماذا يحدث إذا لم يتوفر الذكاء الاصطناعي؟",
        answer:
          "تظل جداولك والحسابات والأسئلة المقترحة والعروض المحفوظة تعمل. الأسئلة بكلماتك أنت وحدها تنتظر.",
      },
      {
        question: "هل يمكنني شراؤه اليوم؟",
        answer: "ليس بعد. السعر مقترح للتجارب الأولى، ولا تُحصّل أي مدفوعات هنا.",
      },
    ],
  },
  closing: {
    lines: ["أخيرًا، ذكاء اصطناعي", "في صفك."],
    text: "البيانات نفسها التي لدى الجميع، كما تراها أنت في عملك.",
    page: "أقسام الصفحة كلها",
    workspace: "مساحة العمل",
    follow: "تابع العمل",
    on: (place) => `MySide AI على ${place}`,
    settings: "اللغة والإضاءة",
    status:
      "MySide نموذج أولي يعمل على سجلات تجريبية. على خادم دون نموذج ذكاء اصطناعي، يجيب المساعد عن مجموعة صغيرة من الطلبات النموذجية.",
    photographs: "الصور، بألوان من عندنا:",
    notCustomers: "من يظهرون فيها ليسوا عملاء MySide AI.",
    top: "إلى أعلى الصفحة",
  },
};

export const landingWords: Record<Locale, LandingWords> = { en, ar };
