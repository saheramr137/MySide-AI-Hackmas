import type { Messages } from "./en";

/** Arabic nouns take a different form after 1, 2, 3 to 10, and 11 or more. */
const count =
  (one: string, two: string, few: string, many: string) =>
  (value: number, format: (value: number) => string) => {
    if (value === 1) return one;
    if (value === 2) return two;
    const lastTwo = value % 100;
    return `${format(value)} ${lastTwo >= 3 && lastTwo <= 10 ? few : many}`;
  };
const minutes = count("دقيقة واحدة", "دقيقتين", "دقائق", "دقيقة");

export const ar: Messages = {
  nav: { label: "مساحات العمل" },
  theme: { useLight: "استخدام المظهر الفاتح", useDark: "استخدام المظهر الداكن" },
  agent: {
    title: "مساعد MySide",
    open: "غيّر طريقة العرض",
    close: "إغلاق",
    conversation: "المحادثة",
    welcome: "كيف تريد أن تعمل؟",
    promise: "صف العرض الذي تريده بكلماتك. نجرّبه على سجلاتك أولًا، ولا يتغير شيء حتى تحتفظ به.",
    label: "ماذا تريد أن تغيّر؟",
    placeholder: "صف العرض الذي تحتاجه",
    send: "إرسال",
    stop: "إيقاف",
    retry: "إعادة المحاولة",
    asked: "طلبك:",
    thinking: "جارٍ تجربته على سجلاتك…",
    unreachable: "تعذّر على MySide الوصول إلى المساعد. طلبك محفوظ هنا.",
    examples: "جرّب أن تطلب",
    answers: "اختر إجابة، أو اكتب إجابتك",
    failure: {
      not_understood: "لم يفهم MySide الطلب. اذكر ما تريد رؤيته وبأي ترتيب.",
      not_supported: "لا يستطيع MySide عرض ذلك بعد. يمكنك تجربة ما يلي:",
      not_permitted: "لا يملك حسابك صلاحية الاطلاع على هذه المعلومات.",
    },
    findsAll: (amount) => `المعاينة جاهزة، وتعرض ${amount} دون إخفاء شيء.`,
    findsHidden: (amount) => `هذا العرض يخفي ${amount}.`,
    findsSafer: "توجد صيغة أكثر أمانًا تُبقي كل ما هو عاجل ظاهرًا.",
    canKeep: "يمكن الاحتفاظ به",
    cannotKeep: "لا يمكن الاحتفاظ به",
    reviewing: "قارن وقرّر في مساحة عملك.",
    outcome: {
      kept: "احتفظت بعرض من هذه المعاينة.",
      cancelled: "ألغيت هذا الطلب. لم يتغير شيء.",
      replaced: "انتقلت إلى طلب آخر.",
    },
  },
  voice: {
    start: "تحدث",
    starting: "في انتظار الميكروفون…",
    listening: "جارٍ الاستماع",
    elapsed: "مدة التسجيل",
    discard: "تجاهل",
    done: "تم",
    transcribing: "جارٍ تحويل التسجيل إلى نص…",
    check: "راجع النص ثم أرسله.",
    denied: "المتصفح يمنع استخدام الميكروفون. اسمح به من إعدادات الموقع، أو اكتب طلبك.",
    unsupported: "لا يستطيع هذا المتصفح تسجيل الصوت. اكتب طلبك بدلًا من ذلك.",
    missing: "لم يتم العثور على ميكروفون. وصّل ميكروفونًا، أو اكتب طلبك.",
    failed: "لم ينجح التسجيل. حاول مرة أخرى، أو اكتب طلبك.",
    unavailable: "الطلبات الصوتية غير متاحة بعد، لذلك تم تجاهل تسجيلك. اكتب طلبك بدلًا من ذلك.",
  },
  view: {
    showing: (view) => `العرض الحالي: ${view}.`,
    previewing: (view) => `معاينة: ${view}.`,
    originalOrder: (component) => `${component} بالترتيب الأصلي`,
    sorted: (component, order) => `${component}، ${order}`,
    components: { table: "جدول", cards: "بطاقات" },
    cannotShow: "يتعذر على MySide إظهار هذا العرض، لذلك تظهر سجلاتك في جدول.",
    notSet: "غير محدد",
    progress: (done, total) => `${done} من ${total}`,
    coverage: (shown, total, hidden) =>
      `يظهر ${shown} من ${total}${hidden ? ` — ${hidden} مخفي` : ""}`,
    hidden: "مخفي في هذا العرض",
    full: "ممتلئة",
    free: (count) => `المتاح ${count}`,
    timeLeft: (left, format) =>
      left < 0 ? "متأخر" : left === 0 ? "الآن" : `بعد ${format(left)} د`,
  },
  units: {
    tasks: count("مهمة واحدة", "مهمتين", "مهام", "مهمة"),
    cookies: count("قطعة كوكيز واحدة", "قطعتي كوكيز", "قطع كوكيز", "قطعة كوكيز"),
    minutes,
  },
  proposal: {
    label: "العرض المقترح",
    versions: "قارن بين الصيغ",
    stages: { now: "عرضك الآن", requested: "كما طلبت", alternative: "صيغة أكثر أمانًا" },
    nowTitle: "هذا عرضك اليوم، ويبقى كما هو ما لم تحتفظ بصيغة أخرى.",
    safeTitle: "لا شيء مخفي.",
    saferTitle: "كل ما هو عاجل يبقى ظاهرًا.",
    ordersUnchanged: "يتغير عرضك فقط، وتبقى السجلات كما هي تمامًا.",
    blockedTitle: "لا يمكن الاحتفاظ بهذا العرض لأنه يخفي عملًا عاجلًا.",
    warningTitle: "هذا العرض يخفي عملًا موعده لاحق.",
    outOfSight: (amount, customer, time) =>
      `لن ترى ${amount} لـ ${customer}، وموعد الاستلام ${time}.`,
    ovenTooSmall: (capacity) => `هذه الصواني أكبر من السعة التي أكدتها لفرنك، وهي ${capacity}.`,
    keep: "الاحتفاظ بهذا العرض",
    keepHiding: (hidden) => `الاحتفاظ مع إخفاء ${hidden}`,
    showSafer: "أظهر الصيغة الأكثر أمانًا",
    showProposed: "أظهر العرض المقترح",
    cancel: "إلغاء",
    note: "لم يتغير عرضك بعد.",
    restore: "استعادة العرض الأصلي",
  },
  failure: {
    help: "يتعذر على MySide الوصول إلى الخادم. تحقق من اتصالك ثم حاول مرة أخرى.",
    retry: "إعادة المحاولة",
    retrying: "جارٍ إعادة المحاولة…",
  },
  tasks: {
    label: "المهام",
    brief: (tasks, urgent) => `تضم القائمة ${tasks}، والعاجل منها ${urgent}.`,
    record: "المهمة",
    empty: "لا توجد مهام هنا بعد.",
    priority: "الأولوية",
    urgent: "عاجلة",
    normal: "عادية",
    urgentFirst: "العاجلة أولًا",
    urgentLast: "العاجلة أخيرًا",
  },
  orders: {
    label: "الطلبات",
    brief: (cookies, left, format) =>
      `بقي خبز ${cookies}. ${
        left < 0
          ? "يوجد استلام متأخر."
          : left === 0
            ? "موعد الاستلام التالي الآن."
            : `الاستلام التالي بعد ${minutes(left, format)}.`
      }`,
    allBaked: "تم خبز كل الطلبات.",
    schedule: "مواعيد الاستلام القادمة",
    now: "الآن",
    record: "العميل",
    empty: "لا توجد طلبات مفتوحة.",
    loading: "جارٍ تحميل طلباتك…",
    failed: "تعذّر تحميل طلباتك.",
    pickup: "الاستلام",
    earliestFirst: "الأقرب استلامًا أولًا",
    latestFirst: "الأبعد استلامًا أولًا",
    baked: "تم خبزه",
    fewestLeftFirst: "الأقل تبقيًا للخبز أولًا",
    mostLeftFirst: "الأكثر تبقيًا للخبز أولًا",
  },
  trays: {
    label: "الصواني",
    record: "الصينية",
    empty: "لا توجد صوانٍ للخبز.",
    name: (number) => `صينية ${number}`,
    portion: (customer) => `كوكيز ${customer}`,
    contents: "المحتويات",
    filled: "الممتلئ",
    fullestFirst: "الأكثر امتلاءً أولًا",
    emptiestFirst: "الأقل امتلاءً أولًا",
    all: (capacity) => `صوانٍ سعتها ${capacity}`,
    fullOnly: "الصواني الممتلئة فقط",
    fullPlusSoon: (left) => `إظهار الصواني غير الممتلئة إذا كان الاستلام خلال ${left} د`,
  },
  sample: {
    label: "إجابة تجريبية",
    notice:
      "لم يتم توصيل الذكاء الاصطناعي بعد. يجيب المساعد عن هذه الأمثلة بنتائج معدّة مسبقًا، ويبقى العرض الذي تحتفظ به حتى تعيد تحميل الصفحة.",
    question: "ما الذي يساعدك أكثر الآن؟",
    requests: {
      fullTrays: "اعرض الصواني الممتلئة فقط",
      traysOfFive: "فرني يتسع لخمس قطع فقط في المرة",
      focus: "ساعدني على التركيز",
      biggestOrders: "اعرض أكبر الطلبات أولًا كبطاقات",
      urgentTasks: "اعرض مهامي كبطاقات، العاجلة أولًا",
    },
  },
};
