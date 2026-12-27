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
  session: {
    title: "اختر حسابًا",
    intro: "يعمل الجميع على الطلبات نفسها، ولكل حساب عرضه وصلاحياته.",
    loading: "جارٍ تحميل الحسابات…",
    accounts: "حسابات تجريبية",
    roles: { owner: "المالك", baker: "الخباز" },
    duties: {
      owner: "متابعة طلبات العملاء ومواعيد الاستلام",
      baker: "تخطيط الصواني وتسجيل ما تم خبزه",
    },
    failed: "لم ينجح تسجيل الدخول. حاول مرة أخرى.",
    unavailable: "تسجيل الدخول غير متصل على هذا الخادم.",
    unavailableHelp:
      "تعمل الحسابات التجريبية على الجهاز الذي يشغّل MySide فقط، لأنها لا تحتاج إلى كلمة مرور.",
    signOut: (name) => `تسجيل خروج ${name}`,
  },
  theme: { useLight: "استخدام المظهر الفاتح", useDark: "استخدام المظهر الداكن" },
  agent: {
    title: "مساعد MySide",
    open: "غيّر طريقة العرض",
    close: "إغلاق",
    conversation: "المحادثة",
    welcome: "كيف تريد أن تعمل؟",
    promise: "صف العرض الذي تريده بكلماتك. نجرّبه على سجلاتك أولًا، ولا يتغير شيء حتى تحتفظ به.",
    limits: {
      label: "لا يوجد نموذج ذكاء اصطناعي بعد",
      notice: "يفهم المساعد عبارات محددة مثل هذه، ويحسب ما يعرضه من سجلاتك الحالية.",
    },
    requests: {
      orders: [
        "اعرض الصواني الممتلئة فقط",
        "فرني يتسع لخمس قطع فقط في المرة",
        "ساعدني على التركيز",
        "اعرض أكبر الطلبات أولًا كبطاقات",
      ],
      tasks: ["اعرض مهامي كبطاقات، العاجلة أولًا"],
    },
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
    actions: "الإجراءات",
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
    savedRiskTitle: "عرضك يخفي الآن عملًا عاجلًا. استعد العرض الأصلي أو اطلب عرضًا آخر.",
    outdatedTitle: "تغيّر شيء منذ هذه المعاينة.",
    outdatedHelp: "أعد المعاينة لترى أثرها على السجلات كما هي الآن.",
    repeat: "إعادة المعاينة",
    failed: "تعذّر على MySide حفظ ذلك. لم يتغير عرضك. حاول مرة أخرى.",
    keep: "الاحتفاظ بهذا العرض",
    keepHiding: (hidden) => `الاحتفاظ مع إخفاء ${hidden}`,
    showSafer: "أظهر الصيغة الأكثر أمانًا",
    showProposed: "أظهر العرض المقترح",
    cancel: "إلغاء",
    note: "لم يتغير عرضك بعد.",
    restore: "استعادة العرض الأصلي",
  },
  failure: {
    stale: "يتعذر على MySide الوصول إلى الخادم. ما تراه هو آخر سجلات تم تحميلها.",
    help: "يتعذر على MySide الوصول إلى الخادم. تحقق من اتصالك ثم حاول مرة أخرى.",
    retry: "إعادة المحاولة",
    retrying: "جارٍ إعادة المحاولة…",
  },
  tasks: {
    label: "المهام",
    brief: (tasks, urgent) => `تضم القائمة ${tasks}، والعاجل منها ${urgent}.`,
    record: "المهمة",
    empty: "لا توجد مهام هنا بعد.",
    loading: "جارٍ تحميل مهامك…",
    failed: "تعذّر تحميل مهامك.",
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
    markBaked: "تسجيل كمخبوزة",
    confirmBaked: (cookies) => `هل تريد تسجيل خبز ${cookies} لدى الجميع؟ لا يمكن التراجع عن ذلك.`,
    confirm: "تأكيد الخبز",
    notYet: "ليس بعد",
    changed: "تغيّرت الطلبات. راجع الصواني ثم حاول مرة أخرى.",
    failed: "تعذّر على MySide تأكيد ذلك. لن تُحسب المحاولة مرتين.",
  },
};
