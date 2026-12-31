/** Hearing what MySide has found out. */
export const speechEn = {
  listen: "Listen",
  stop: "Stop",
  muted: "Muted",
  unmute: "The sound is off. Turn it on",
  preparing: "Preparing the voice…",
  speaking: "Speaking",
  spoken: "What MySide said",
  close: "Close",
  /** Who reads. It is always clear whether something left this device. */
  by: {
    device: (name: string) => `${name}, a voice of this device`,
    deepgram: (name: string) => `${name}, by Deepgram`,
    gemini: (name: string) => `${name}, by Google`,
  },
  silent: {
    only_on_page:
      "This can hold something private, so it stays on the page. For now, only public columns of the examples are read aloud.",
    other_letters: "This has names in letters that the voice can't read, so it stays on the page.",
    unavailable: "The voice doesn't answer right now. Everything is on the page.",
    no_voice: {
      en: "There is no English voice here, neither on this server nor on this device. Everything is on the page.",
      "ar-EG":
        "There is no Arabic voice here, neither on this server nor on this device. Everything is on the page.",
    },
    changed: "This has changed since. Ask again to hear it.",
    limited: "That's all the listening for now. Everything is on the page.",
    failed: "That couldn't be read aloud. Try again.",
  },
  settings: {
    title: "Voice",
    hint: "MySide never speaks on its own unless you switch that on, and never listens until you press Speak. Kept on this device.",
    sound: "Sound",
    soundHint: "Off means silence, also when you press Listen.",
    automatic: "Read new answers aloud",
    automaticHint: "Only answers that you ask for, and only while you are on the page.",
    language: "Language of the voice",
    asPage: "Same as MySide",
    languages: { en: "English", "ar-EG": "Egyptian Arabic" },
    voice: { en: "English voice", "ar-EG": "Arabic voice" },
    best: "Best available",
    none: "None on this server or device",
    onDevice: "On this device",
    byProvider: { deepgram: "Deepgram, over the internet", gemini: "Google, over the internet" },
    provider: "Voices over the internet",
    providerOff: "None are connected on this server, so nothing is sent anywhere.",
    providerOn:
      "They get MySide's words about example records only. What you import never leaves this server.",
  },
};

export const speechAr: typeof speechEn = {
  listen: "استمع",
  stop: "إيقاف",
  muted: "الصوت مغلق",
  unmute: "الصوت مغلق. شغّله",
  preparing: "جارٍ تجهيز الصوت…",
  speaking: "يتحدث الآن",
  spoken: "ما قاله MySide",
  close: "إغلاق",
  by: {
    device: (name) => `${name}، صوت من هذا الجهاز`,
    deepgram: (name) => `${name}، من Deepgram`,
    gemini: (name) => `${name}، من Google`,
  },
  silent: {
    only_on_page:
      "قد يحتوي هذا على شيء خاص، لذلك يبقى على الصفحة. تُقرأ بصوت عالٍ حاليًا الأعمدة العامة في الأمثلة فقط.",
    other_letters: "يحتوي هذا على أسماء بحروف لا يستطيع الصوت قراءتها، لذلك يبقى على الصفحة.",
    unavailable: "الصوت لا يستجيب الآن. كل شيء موجود على الصفحة.",
    no_voice: {
      en: "لا يوجد هنا صوت إنجليزي، لا على هذا الخادم ولا على هذا الجهاز. كل شيء موجود على الصفحة.",
      "ar-EG":
        "لا يوجد هنا صوت عربي، لا على هذا الخادم ولا على هذا الجهاز. كل شيء موجود على الصفحة.",
    },
    changed: "تغيّر هذا منذ ذلك الحين. اسأل مرة أخرى لتستمع إليه.",
    limited: "انتهى حد الاستماع حاليًا. كل شيء موجود على الصفحة.",
    failed: "لم تنجح القراءة بصوت عالٍ. حاول مرة أخرى.",
  },
  settings: {
    title: "الصوت",
    hint: "لا يتحدث MySide من تلقاء نفسه إلا إذا شغّلت ذلك، ولا يستمع حتى تضغط «تحدث». يُحفظ على هذا الجهاز.",
    sound: "تشغيل الصوت",
    soundHint: "عند إغلاقه لا يُسمع شيء، حتى إذا ضغطت «استمع».",
    automatic: "قراءة الإجابات الجديدة بصوت عالٍ",
    automaticHint: "الإجابات التي تطلبها فقط، وأثناء وجودك على الصفحة فقط.",
    language: "لغة الصوت",
    asPage: "مثل لغة MySide",
    languages: { en: "الإنجليزية", "ar-EG": "العربية المصرية" },
    voice: { en: "الصوت الإنجليزي", "ar-EG": "الصوت العربي" },
    best: "أفضل صوت متاح",
    none: "لا يوجد على هذا الخادم أو الجهاز",
    onDevice: "على هذا الجهاز",
    byProvider: { deepgram: "Deepgram، عبر الإنترنت", gemini: "Google، عبر الإنترنت" },
    provider: "أصوات عبر الإنترنت",
    providerOff: "لا يوجد أي منها على هذا الخادم، فلا يُرسل شيء إلى أي مكان.",
    providerOn: "تصلها كلمات MySide عن سجلات الأمثلة فقط. ما تستورده لا يغادر هذا الخادم أبدًا.",
  },
};
