import type {
  DatasetAnswer,
  DatasetEvidence,
  DatasetFilter,
  DatasetFieldClass,
  DatasetFieldType,
  DatasetFigure,
  ImportRefusal,
  ColumnReading,
  DatasetWarning,
} from "@myside/contracts";

/** All arguments are already formatted, and wrapped for their direction where it matters. */
export interface DatasetMessages {
  label: string;
  loading: string;
  failed: string;
  choose: string;
  import: string;
  newVersion: string;
  example: string;
  imported: string;
  version: (version: string) => string;
  records: (count: string) => string;
  about: string;
  empty: string;
  emptyHelp: string;
  column: string;
  kind: string;
  privacy: string;
  types: Record<DatasetFieldType, string>;
  typeUnknown: string;
  unclear: string;
  totalsOnly: string;
  totalsBy: (field: string) => string;
  shared: string;
  kept: string;
  cannotAsk: string;
  cannotAskHelp: string;
  ask: {
    open: string;
    title: string;
    welcome: string;
    promise: string;
    privacy: string;
    examples: string;
    label: string;
    placeholder: string;
    thinking: string;
    ready: string;
    show: string;
    shown: string;
    again: string;
    whichValue: (field: string, said: string) => string;
    noValues: string;
    declined: Record<"not_available" | "not_supported" | "not_understood", string>;
    stale: string;
    ended: string;
    limited: (isLong: boolean) => string;
    noModel: string;
    unreachable: string;
    unexpected: string;
  };
  questions: Record<string, string[]>;
  answer: {
    title: string;
    total: string;
    noGroup: string;
    noValue: string;
    yes: string;
    no: string;
    reasons: Record<NonNullable<DatasetFigure["reason"]>, string>;
    current: string;
    previous: string;
    change: string;
    changePercent: string;
    empty: string;
    lines: (shown: string, total: string) => string;
    rounded: string;
    chart: (measure: string) => string;
    updated: string;
    noCurrency: string;
  };
  evidence: {
    title: string;
    used: (used: string, considered: string) => string;
    excluded: (count: string) => string;
    undecided: (count: string) => string;
    outside: (count: string) => string;
    groups: string;
    buckets: Record<"day" | "month" | "quarter" | "year", string>;
    filters: string;
    all: string;
    ops: Record<DatasetFilter["op"], string>;
    and: string;
    calculations: string;
    methods: Record<DatasetEvidence["calculations"][number]["method"], string>;
    periods: string;
    source: (version: string) => string;
    limits: Record<DatasetAnswer["limitations"][number], string>;
    warnings: string;
  };
  warnings: Record<DatasetWarning["code"], (about: { name: string; count: string }) => string>;
  importing: {
    title: string;
    intro: string;
    drop: string;
    pick: string;
    limits: (size: string, rows: string, columns: string) => string;
    reading: string;
    synthetic: string;
    refused: Record<ImportRefusal["reason"] | "too_big" | "wrong_type" | "failed", string>;
    line: (line: string) => string;
    review: string;
    reviewHelp: string;
    found: (rows: string, columns: string) => string;
    name: string;
    saveAs: string;
    asNew: string;
    asVersion: (title: string) => string;
    include: (column: string) => string;
    columnName: string;
    renamed: Record<"empty" | "duplicate" | "shortened", string>;
    samples: string;
    looksLike: (type: string) => string;
    missing: (count: string) => string;
    formulas: (count: string) => string;
    readAs: string;
    readings: Record<ColumnReading, string>;
    unclear: string;
    fieldClass: string;
    classes: Record<DatasetFieldClass, string>;
    classHelp: string;
    share: string;
    shareHelp: string;
    confirm: string;
    confirming: string;
    cancel: string;
    another: string;
    needName: string;
    needColumns: string;
    sameNames: string;
    notSaved: string;
    changed: string;
    expired: string;
    forbidden: string;
  };
}

export const datasetsEn: DatasetMessages = {
  label: "Data",
  loading: "Loading your data…",
  failed: "Your data could not be loaded.",
  choose: "Dataset",
  import: "Import a CSV file",
  newVersion: "This dataset has changed. New answers use version",
  example: "Made-up example",
  imported: "Imported",
  version: (version) => `Version ${version}`,
  records: (count) => `Records: ${count}`,
  about: "What you can ask about",
  empty: "There is no data here for you yet.",
  emptyHelp: "Data appears here when someone shares it with you, or when you import a file.",
  column: "Column",
  kind: "Holds",
  privacy: "Values",
  types: {
    number: "Numbers",
    money: "Amounts of money",
    percent: "Percentages",
    date: "Dates",
    boolean: "Yes or no",
    category: "Categories",
    text: "Text",
  },
  typeUnknown: "Not analyzed yet",
  unclear: "Can be read in two ways. MySide asks when it matters.",
  totalsOnly: "Only totals",
  totalsBy: (field) => `Only totals, for everything or by ${field}`,
  shared: "May be sent to the AI",
  kept: "Stay in MySide",
  cannotAsk: "Questions aren't connected on this server yet.",
  cannotAskHelp: "You can look at what each dataset holds, and import your own.",
  ask: {
    open: "Ask about this data",
    title: "Ask about this data",
    welcome: "What do you want to know?",
    promise:
      "Ask in your own words, in English or Arabic. MySide calculates the answer and shows how.",
    privacy:
      "Google Gemini reads your question, the names of columns, and values marked as such. Your records are never sent.",
    examples: "Try asking",
    label: "Your question",
    placeholder: "Ask a question",
    thinking: "Working on your question…",
    ready: "The answer is in your workspace.",
    show: "Show this answer",
    shown: "You are looking at this answer.",
    again: "Start over",
    whichValue: (field, said) => `Which ${field} do you mean by ${said}?`,
    noValues: "There are no values to choose from. Ask in another way.",
    declined: {
      not_available:
        "This data doesn't hold what is needed to answer that, or you don't have access to it.",
      not_supported:
        "MySide can't do that. It can list, count, add up, compare periods and divide one total by another.",
      not_understood:
        "MySide didn't understand that. Try naming a column and what you want to know about it.",
    },
    stale: "The data has changed since that question. Ask again.",
    ended: "That conversation has ended. Send your question again to start a new one.",
    limited: (isLong) =>
      isLong
        ? "MySide has answered as many questions as it can for today. Your question is saved here."
        : "That was a lot of questions at once. Wait a minute, then try again.",
    noModel:
      "The AI is unavailable right now, so nothing was answered. Your question is saved here.",
    unreachable: "MySide couldn't be reached. Your question is saved here.",
    unexpected: "MySide got an answer that it can't show. Nothing was changed.",
  },
  questions: {
    "example-campaigns": [
      "What does a lead cost on each channel?",
      "Compare spend in December with November",
    ],
    "example-listings": ["How many three-room homes are in Maadi?", "Total price for each area"],
    "example-candidates": [
      "How many candidates are at each stage?",
      "Average expected salary per team",
    ],
    "example-invoices": [
      "How much overdue money does each client owe?",
      "Total invoiced per month",
    ],
    "example-issues": ["How many issues are open in each component?", "Issues opened each month"],
  },
  answer: {
    title: "Answer",
    total: "Total",
    noGroup: "No value",
    noValue: "No value",
    yes: "Yes",
    no: "No",
    reasons: {
      no_values: "No values",
      zero_denominator: "Can't divide by zero",
      mixed_currency: "Several currencies",
      withheld: "Withheld to protect individuals",
    },
    current: "Later period",
    previous: "Earlier period",
    change: "Change",
    changePercent: "Change in %",
    empty: "No record fits your question.",
    lines: (shown, total) => `Showing ${shown} of ${total} lines`,
    rounded: "rounded",
    chart: (measure) => `Chart of ${measure}. The table below has the same values.`,
    updated: "The answer has been updated.",
    noCurrency: "no currency given",
  },
  evidence: {
    title: "How this was calculated",
    used: (used, considered) => `${used} of the ${considered} records that you can see were used.`,
    excluded: (count) => `Left out by the conditions: ${count}`,
    undecided: (count) => `of these with a missing or unreadable value: ${count}`,
    outside: (count) => `In neither period: ${count}`,
    groups: "For each",
    buckets: { day: "by day", month: "by month", quarter: "by quarter", year: "by year" },
    filters: "Conditions",
    all: "None. All your records were considered.",
    ops: {
      equals: "is",
      not_equals: "is not",
      in: "is one of",
      contains: "contains",
      less_than: "is less than",
      at_most: "is at most",
      more_than: "is more than",
      at_least: "is at least",
      between: "is between",
      is_missing: "has no value",
      is_present: "has a value",
    },
    and: "and",
    calculations: "Calculation",
    methods: {
      count_of_records: "number of records",
      count_of_values: "number of values in",
      sum: "sum of",
      sum_divided_by_count: "average: sum divided by number of values, of",
      lowest: "lowest value of",
      highest: "highest value of",
      total_divided_by_total: "one total divided by another, where a record has both:",
    },
    periods: "Periods",
    source: (version) =>
      `Calculated by MySide from version ${version} of this data, not by the AI.`,
    limits: {
      only_records_you_may_see: "Only records that you can see are counted.",
      current_period_unfinished: "The later period isn't over yet, so the two aren't equally long.",
      read_as_you_said: "A column was read the way you said, for this answer only.",
      value_matched_by_sound:
        "A name was matched across Arabic and Latin letters. Check the conditions below.",
    },
    warnings: "Good to know",
  },
  warnings: {
    missing_values: ({ name, count }) =>
      `Records without a value in ${name}: ${count}. They were left out, not counted as zero.`,
    conflicting_values: ({ name, count }) =>
      `Values in ${name} that couldn't be read, and weren't used: ${count}`,
    assumed_interpretation: ({ name }) =>
      `${name} can be read in more than one way. The usual one was used.`,
    mixed_currency: ({ name }) =>
      `${name} has several currencies. They are shown side by side and never added.`,
    zero_denominator: ({ name }) => `${name} has no value where it would divide by zero.`,
    rounded: ({ name }) => `${name} is rounded.`,
    average_of_percentages: ({ name }) =>
      `${name} is an average of percentages, whatever the size of each record.`,
    spellings_merged: ({ name }) =>
      `Values of ${name} that differ only in case or spaces were taken together.`,
    value_not_found: ({ name }) => `A value that you asked for doesn't occur in ${name}.`,
    groups_withheld: ({ name, count }) =>
      `${name} is withheld for small groups, to protect individuals. Groups: ${count}`,
    text_shortened: ({ name }) => `Long texts in ${name} are shortened.`,
    result_shortened: ({ count }) => `Lines that aren't shown: ${count}`,
    no_records: () => "No record fits these conditions.",
  },
  importing: {
    title: "Import a CSV file",
    intro: "MySide reads the file first. Nothing is saved until you have checked it.",
    drop: "Drop a CSV file here",
    pick: "Choose a file",
    limits: (size, rows, columns) =>
      `Up to ${size}, ${rows} rows and ${columns} columns, saved as UTF-8.`,
    reading: "Reading your file…",
    synthetic: "This is a demonstration. Import only made-up data, never real people or customers.",
    refused: {
      not_utf8:
        "The letters in this file can't be read reliably. In Excel, save it as “CSV UTF-8”.",
      not_csv: "This isn't a CSV file. Export the sheet as CSV first.",
      no_records: "This file has no records below its first line.",
      too_many_rows: "This file has too many rows.",
      too_many_columns: "This file has too many columns.",
      cell_too_long: "A cell in this file is too long.",
      open_quote: "A quotation mark in this file isn't closed properly.",
      uneven_row: "A line in this file has more or fewer cells than the first line.",
      too_big: "This file is too big.",
      wrong_type: "Choose one file that ends in .csv.",
      failed: "The file couldn't be sent. Try again.",
    },
    line: (line) => `Look at line ${line} of the file.`,
    review: "Check your data",
    reviewHelp: "Choose which columns to keep, how to read them, and how private they are.",
    found: (rows, columns) => `Rows: ${rows}. Columns: ${columns}.`,
    name: "Name of the dataset",
    saveAs: "Save as",
    asNew: "A new dataset",
    asVersion: (title) => `A new version of ${title}`,
    include: (column) => `Keep the column ${column}`,
    columnName: "Column name",
    renamed: {
      empty: "This column had no name.",
      duplicate: "This name was there twice.",
      shortened: "This name was too long.",
    },
    samples: "Examples",
    looksLike: (type) => `Looks like: ${type}`,
    missing: (count) => `Empty cells: ${count}`,
    formulas: (count) => `Cells with a formula: ${count}. They are kept as text and never run.`,
    readAs: "Read as",
    readings: {
      auto: "Decide from the values",
      text: "Text or an ID",
      number: "A number to calculate with",
      day_first: "Dates, day before month",
      month_first: "Dates, month before day",
    },
    unclear: "This can be read in two ways. Choose one, or MySide will ask when it matters.",
    fieldClass: "Privacy",
    classes: {
      personal: "Private",
      internal: "Internal",
      public: "Not sensitive",
    },
    classHelp:
      "Private columns are only for you, and internal ones can be shared with others in MySide. The AI may only see values of columns that are not sensitive, but it sees the names of all of them.",
    share: "Let other people in MySide ask about this data",
    shareHelp: "They never see the columns that are private.",
    confirm: "Import this data",
    confirming: "Importing…",
    cancel: "Cancel",
    another: "Choose another file",
    needName: "Give the dataset a name.",
    needColumns: "Keep at least one column.",
    sameNames: "Every column needs a name of its own.",
    notSaved: "The data couldn't be imported. Nothing was saved.",
    changed: "Someone has changed that dataset. Choose again how to save this file.",
    expired: "This file was read too long ago. Choose it again.",
    forbidden: "Your account can't import data. Ask the owner.",
  },
};

export const datasetsAr: DatasetMessages = {
  label: "البيانات",
  loading: "جارٍ تحميل بياناتك…",
  failed: "تعذّر تحميل بياناتك.",
  choose: "مجموعة البيانات",
  import: "استيراد ملف CSV",
  newVersion: "تغيّرت هذه البيانات. الإجابات الجديدة تستخدم الإصدار",
  example: "مثال غير حقيقي",
  imported: "مستوردة",
  version: (version) => `الإصدار ${version}`,
  records: (count) => `عدد السجلات: ${count}`,
  about: "ما يمكنك السؤال عنه",
  empty: "لا توجد بيانات لك هنا بعد.",
  emptyHelp: "تظهر البيانات هنا عندما يشاركها أحد معك أو عندما تستورد ملفًا.",
  column: "العمود",
  kind: "يحتوي على",
  privacy: "القيم",
  types: {
    number: "أرقام",
    money: "مبالغ مالية",
    percent: "نسب مئوية",
    date: "تواريخ",
    boolean: "نعم أو لا",
    category: "فئات",
    text: "نص",
  },
  typeUnknown: "لم يُحلَّل بعد",
  unclear: "يمكن قراءته بطريقتين. سيسألك MySide عند الحاجة.",
  totalsOnly: "إجماليات فقط",
  totalsBy: (field) => `إجماليات فقط، للكل أو حسب ${field}`,
  shared: "قد تُرسل إلى الذكاء الاصطناعي",
  kept: "تبقى داخل MySide",
  cannotAsk: "الأسئلة غير متصلة على هذا الخادم بعد.",
  cannotAskHelp: "يمكنك رؤية ما تحتويه كل مجموعة بيانات واستيراد بياناتك.",
  ask: {
    open: "اسأل عن هذه البيانات",
    title: "اسأل عن هذه البيانات",
    welcome: "ماذا تريد أن تعرف؟",
    promise: "اسأل بكلماتك، بالعربية أو الإنجليزية. يحسب MySide الإجابة ويوضح كيف وصل إليها.",
    privacy:
      "يقرأ Google Gemini سؤالك وأسماء الأعمدة والقيم التي سُمح بإرسالها. لا تُرسل سجلاتك أبدًا.",
    examples: "جرّب أن تسأل",
    label: "سؤالك",
    placeholder: "اكتب سؤالًا",
    thinking: "جارٍ العمل على سؤالك…",
    ready: "الإجابة في مساحة عملك.",
    show: "اعرض هذه الإجابة",
    shown: "أنت ترى هذه الإجابة الآن.",
    again: "ابدأ من جديد",
    whichValue: (field, said) => `أي ${field} تقصد بقولك ${said}؟`,
    noValues: "لا توجد قيم للاختيار منها. اسأل بطريقة أخرى.",
    declined: {
      not_available: "لا تحتوي هذه البيانات على ما يلزم للإجابة، أو أنه غير متاح لك.",
      not_supported:
        "لا يستطيع MySide فعل ذلك. يمكنه العرض والعدّ والجمع ومقارنة الفترات وقسمة إجمالي على آخر.",
      not_understood: "لم يفهم MySide ذلك. جرّب ذكر اسم عمود وما تريد معرفته عنه.",
    },
    stale: "تغيّرت البيانات منذ ذلك السؤال. اسأل مرة أخرى.",
    ended: "انتهت تلك المحادثة. أرسل سؤالك من جديد لبدء محادثة أخرى.",
    limited: (isLong) =>
      isLong
        ? "أجاب MySide عن أكبر عدد ممكن من الأسئلة اليوم. سؤالك محفوظ هنا."
        : "وصلت أسئلة كثيرة دفعة واحدة. انتظر دقيقة ثم حاول مجددًا.",
    noModel: "الذكاء الاصطناعي غير متاح الآن، لذلك لم يُجب عن شيء. سؤالك محفوظ هنا.",
    unreachable: "تعذّر الوصول إلى MySide. سؤالك محفوظ هنا.",
    unexpected: "وصلت إجابة لا يستطيع MySide عرضها. لم يتغير شيء.",
  },
  questions: {
    "example-campaigns": ["كم تكلفة العميل المحتمل في كل قناة؟", "قارن الإنفاق في ديسمبر بنوفمبر"],
    "example-listings": ["كم شقة من ثلاث غرف في المعادي؟", "إجمالي الأسعار لكل منطقة"],
    "example-candidates": ["كم مرشحًا في كل مرحلة؟", "متوسط الراتب المتوقع لكل فريق"],
    "example-invoices": ["كم المبلغ المتأخر على كل عميل؟", "إجمالي الفواتير في كل شهر"],
    "example-issues": ["كم مشكلة مفتوحة في كل مكوّن؟", "المشكلات التي فُتحت كل شهر"],
  },
  answer: {
    title: "الإجابة",
    total: "الإجمالي",
    noGroup: "بلا قيمة",
    noValue: "بلا قيمة",
    yes: "نعم",
    no: "لا",
    reasons: {
      no_values: "لا توجد قيم",
      zero_denominator: "لا يمكن القسمة على صفر",
      mixed_currency: "عملات متعددة",
      withheld: "محجوبة لحماية الأفراد",
    },
    current: "الفترة الأحدث",
    previous: "الفترة الأقدم",
    change: "التغيّر",
    changePercent: "التغيّر ٪",
    empty: "لا يوجد سجل يطابق سؤالك.",
    lines: (shown, total) => `يظهر ${shown} من ${total} سطرًا`,
    rounded: "مقرّب",
    chart: (measure) => `رسم بياني لقيمة ${measure}. يحتوي الجدول أدناه على القيم نفسها.`,
    updated: "تم تحديث الإجابة.",
    noCurrency: "بلا عملة",
  },
  evidence: {
    title: "كيف حُسبت هذه الإجابة",
    used: (used, considered) => `استُخدم ${used} من ${considered} من السجلات التي يمكنك رؤيتها.`,
    excluded: (count) => `استُبعد بسبب الشروط: ${count}`,
    undecided: (count) => `منها بقيمة ناقصة أو غير مقروءة: ${count}`,
    outside: (count) => `خارج الفترتين: ${count}`,
    groups: "لكل",
    buckets: { day: "حسب اليوم", month: "حسب الشهر", quarter: "حسب ربع السنة", year: "حسب السنة" },
    filters: "الشروط",
    all: "لا شروط. شمل الحساب كل سجلاتك.",
    ops: {
      equals: "يساوي",
      not_equals: "لا يساوي",
      in: "واحد من",
      contains: "يحتوي على",
      less_than: "أقل من",
      at_most: "لا يزيد عن",
      more_than: "أكثر من",
      at_least: "لا يقل عن",
      between: "بين",
      is_missing: "بلا قيمة",
      is_present: "له قيمة",
    },
    and: "و",
    calculations: "الحساب",
    methods: {
      count_of_records: "عدد السجلات",
      count_of_values: "عدد القيم في",
      sum: "مجموع",
      sum_divided_by_count: "المتوسط: المجموع مقسومًا على عدد القيم، في",
      lowest: "أقل قيمة في",
      highest: "أعلى قيمة في",
      total_divided_by_total: "إجمالي مقسوم على آخر، حيث يحتوي السجل على الاثنين:",
    },
    periods: "الفترتان",
    source: (version) =>
      `حسبها MySide من الإصدار ${version} من هذه البيانات، وليس الذكاء الاصطناعي.`,
    limits: {
      only_records_you_may_see: "تُحسب فقط السجلات التي يمكنك رؤيتها.",
      current_period_unfinished: "لم تنتهِ الفترة الأحدث بعد، لذلك لا تتساوى الفترتان في الطول.",
      read_as_you_said: "قُرئ أحد الأعمدة كما قلت، لهذه الإجابة فقط.",
      value_matched_by_sound: "طوبق اسم بين الحروف العربية واللاتينية. راجع الشروط أدناه.",
    },
    warnings: "من المفيد أن تعرف",
  },
  warnings: {
    missing_values: ({ name, count }) =>
      `سجلات بلا قيمة في ${name}: ${count}. استُبعدت ولم تُحسب صفرًا.`,
    conflicting_values: ({ name, count }) => `قيم في ${name} تعذّرت قراءتها ولم تُستخدم: ${count}`,
    assumed_interpretation: ({ name }) =>
      `يمكن قراءة ${name} بأكثر من طريقة. استُخدمت الطريقة المعتادة.`,
    mixed_currency: ({ name }) => `في ${name} عملات متعددة. تُعرض جنبًا إلى جنب ولا تُجمع أبدًا.`,
    zero_denominator: ({ name }) => `لا قيمة في ${name} حيث تكون القسمة على صفر.`,
    rounded: ({ name }) => `${name} قيمة مقرّبة.`,
    average_of_percentages: ({ name }) => `${name} متوسط نسب مئوية، بغض النظر عن حجم كل سجل.`,
    spellings_merged: ({ name }) => `جُمعت قيم ${name} التي تختلف في حالة الأحرف أو المسافات فقط.`,
    value_not_found: ({ name }) => `قيمة سألت عنها غير موجودة في ${name}.`,
    groups_withheld: ({ name, count }) =>
      `حُجبت ${name} للمجموعات الصغيرة لحماية الأفراد. عدد المجموعات: ${count}`,
    text_shortened: ({ name }) => `اختُصرت النصوص الطويلة في ${name}.`,
    result_shortened: ({ count }) => `أسطر غير معروضة: ${count}`,
    no_records: () => "لا يوجد سجل يطابق هذه الشروط.",
  },
  importing: {
    title: "استيراد ملف CSV",
    intro: "يقرأ MySide الملف أولًا. لا يُحفظ شيء قبل أن تراجعه.",
    drop: "أفلت ملف CSV هنا",
    pick: "اختر ملفًا",
    limits: (size, rows, columns) => `حتى ${size} و${rows} صف و${columns} عمود، بترميز UTF-8.`,
    reading: "جارٍ قراءة ملفك…",
    synthetic:
      "هذا عرض تجريبي. استورد بيانات غير حقيقية فقط، ولا تستورد بيانات أشخاص أو عملاء حقيقيين.",
    refused: {
      not_utf8: "لا يمكن قراءة حروف هذا الملف بدقة. احفظه من Excel بصيغة “CSV UTF-8”.",
      not_csv: "هذا ليس ملف CSV. صدّر الجدول بصيغة CSV أولًا.",
      no_records: "لا توجد سجلات تحت السطر الأول في هذا الملف.",
      too_many_rows: "صفوف هذا الملف أكثر من المسموح.",
      too_many_columns: "أعمدة هذا الملف أكثر من المسموح.",
      cell_too_long: "في هذا الملف خلية أطول من المسموح.",
      open_quote: "في هذا الملف علامة اقتباس غير مغلقة كما يجب.",
      uneven_row: "في هذا الملف سطر يختلف عدد خلاياه عن السطر الأول.",
      too_big: "هذا الملف أكبر من المسموح.",
      wrong_type: "اختر ملفًا واحدًا ينتهي بـ ‎.csv.",
      failed: "تعذّر إرسال الملف. حاول مجددًا.",
    },
    line: (line) => `راجع السطر ${line} في الملف.`,
    review: "راجع بياناتك",
    reviewHelp: "اختر الأعمدة التي تريد حفظها وكيف تُقرأ ومدى خصوصيتها.",
    found: (rows, columns) => `الصفوف: ${rows}. الأعمدة: ${columns}.`,
    name: "اسم مجموعة البيانات",
    saveAs: "الحفظ",
    asNew: "مجموعة بيانات جديدة",
    asVersion: (title) => `إصدار جديد من ${title}`,
    include: (column) => `احفظ العمود ${column}`,
    columnName: "اسم العمود",
    renamed: {
      empty: "لم يكن لهذا العمود اسم.",
      duplicate: "تكرر هذا الاسم.",
      shortened: "كان هذا الاسم طويلًا جدًا.",
    },
    samples: "أمثلة",
    looksLike: (type) => `يبدو أنه: ${type}`,
    missing: (count) => `خلايا فارغة: ${count}`,
    formulas: (count) => `خلايا تحتوي على معادلة: ${count}. تُحفظ كنص ولا تُنفّذ أبدًا.`,
    readAs: "يُقرأ على أنه",
    readings: {
      auto: "حسب القيم",
      text: "نص أو رقم تعريفي",
      number: "رقم يدخل في الحسابات",
      day_first: "تاريخ، اليوم قبل الشهر",
      month_first: "تاريخ، الشهر قبل اليوم",
    },
    unclear: "يمكن قراءته بطريقتين. اختر واحدة، أو سيسألك MySide عند الحاجة.",
    fieldClass: "الخصوصية",
    classes: {
      personal: "خاص",
      internal: "داخلي",
      public: "غير حساس",
    },
    classHelp:
      "الأعمدة الخاصة لك وحدك، ويمكن مشاركة الأعمدة الداخلية مع الآخرين في MySide. لا يرى الذكاء الاصطناعي إلا قيم الأعمدة غير الحساسة، لكنه يرى أسماء الأعمدة كلها.",
    share: "اسمح للآخرين في MySide بالسؤال عن هذه البيانات",
    shareHelp: "لن يروا الأعمدة الخاصة أبدًا.",
    confirm: "استورد هذه البيانات",
    confirming: "جارٍ الاستيراد…",
    cancel: "إلغاء",
    another: "اختر ملفًا آخر",
    needName: "اكتب اسمًا لمجموعة البيانات.",
    needColumns: "احفظ عمودًا واحدًا على الأقل.",
    sameNames: "يحتاج كل عمود إلى اسم مختلف.",
    notSaved: "تعذّر استيراد البيانات. لم يُحفظ شيء.",
    changed: "غيّر أحدهم مجموعة البيانات تلك. اختر من جديد كيف تحفظ هذا الملف.",
    expired: "قُرئ هذا الملف منذ وقت طويل. اختره من جديد.",
    forbidden: "لا يمكن لحسابك استيراد البيانات. اطلب ذلك من المالك.",
  },
};
