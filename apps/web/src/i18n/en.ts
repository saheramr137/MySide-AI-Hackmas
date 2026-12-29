import { datasetsEn } from "./datasets";
import { exchangeEn } from "./exchange";

type Format = (value: number) => string;

const count = (one: string, many: string) => (value: number, format: Format) =>
  `${format(value)} ${value === 1 ? one : many}`;
const minutes = count("minute", "minutes");

/** The English text, which also defines the shape every other language must match. */
export const en = {
  data: datasetsEn,
  exchange: exchangeEn,
  nav: { label: "Workspaces" },
  session: {
    title: "Choose an account",
    intro:
      "Each account has data and views of its own. The orders and tasks of the example bakery are shared. These demo accounts need no password.",
    loading: "Loading accounts…",
    accounts: "Demo accounts",
    roles: { owner: "Owner", baker: "Baker", personal: "Personal account" },
    duties: {
      owner: "Can import data, and follows the example bakery's orders",
      baker: "Sees examples and what is shared, and plans the example bakery's trays",
    },
    failed: "Signing in didn't work. Try again.",
    unavailable: "Sign-in isn't connected on this server.",
    unavailableHelp:
      "Demo accounts work only on the computer that runs MySide, because they need no password.",
    signOut: (name: string) => `Sign out ${name}`,
    home: "MySide home",
    signIn: {
      title: "Sign in to MySide",
      intro: "Your data and your views are yours alone, unless you share them.",
      action: "Continue to sign in",
      failed: "Signing in didn't work.",
      failedHelp: "Nothing was changed. You can try again.",
      denied: "This account has no access to MySide.",
      deniedHelp: "Ask the owner to add you, or sign in with another account.",
    },
  },
  demo: {
    label: "About this demo",
    badge: "Demo",
    about: (time: string) =>
      `Everything here is made up and only yours. No account is involved, and everything here is deleted at ${time}.`,
    seeAs: "See the workspace as",
    beside: {
      owner: "Open the owner's screen in a new tab",
      baker: "Open the baker's screen in a new tab",
    },
    start: "Try the live demo",
    starting: "Preparing your workspace…",
    startHint:
      "No account needed. You get a workspace of your own with made-up data, which you can also see as a second person.",
    busy: "Many people are trying MySide right now. Try again in a while.",
    failed: "The demo didn't start. Try again.",
    over: "The demo has ended.",
    overHelp: "Its records were deleted. You can start a new one.",
    end: "End demo",
    order: {
      action: "Let an urgent order arrive",
      hint: "See whether your view still shows everything that matters.",
      failed: "The order didn't arrive. Try again.",
    },
  },
  settings: {
    title: "Settings",
    intro: "These are yours alone and never change anyone else's screen.",
    signOut: "Sign out",
    language: "Language",
    languageHint: "The language of MySide. You can ask the agent in English or Arabic either way.",
    languageNotSaved: "The language changed here, but MySide couldn't remember it for next time.",
    theme: "Appearance",
    themeHint: "Kept on this device.",
    light: "Light",
    dark: "Dark",
    loading: "Loading your preferences…",
    failed: "Your preferences could not be loaded.",
    save: "Save",
    notSaved: "That couldn't be saved. Try again.",
    changed: "Your settings changed somewhere else. Check the number, then save again.",
    oven: {
      label: "How many cookies fit in your oven at once?",
      hint: "From 1 to 48. Views that need larger trays can't be kept. Leave it empty if it doesn't apply.",
      invalid: "Enter a whole number from 1 to 48, or leave it empty.",
      saved: (count: string) => `Saved. Your oven fits ${count}.`,
      cleared: "Saved. No oven size is set.",
      unavailable: "Your oven size can't be saved yet.",
      unavailableHelp: "This server doesn't store personal preferences.",
    },
    reset: {
      title: "Start the demonstration again",
      hint: "The example orders and tasks return to their start for everyone, and your own view of them does too. Everyone's settings, data and kept views stay.",
      start: "Reset the example records",
      confirm: "Reset for everyone",
      cancel: "Cancel",
      done: "Done. The example records are back at their start.",
      failed: "That didn't work. Try again.",
      protected: "Imported orders are protected",
      protectedHelp:
        "The reset is off while there are orders from outside MySide. It would delete them and what is already baked.",
    },
  },
  welcome: {
    title: "Your data. Your answers.",
    yours: "Your data.",
    answers: "Your answers.",
    intro:
      "Bring a table from anything you do: expenses, clients, projects, listings. MySide shows what is in it, answers your questions, and keeps the views that help.",
    examples: {
      label: "Choose an example",
      caption:
        "Made-up data, shown in the product's own charts. You can open the same examples in the workspace.",
      kinds: {
        expenses: {
          name: "Expenses",
          question: "Where does my money go?",
          measure: "Amount by category",
        },
        projects: {
          name: "Clients",
          question: "Which clients bring in the most?",
          measure: "Fee by client",
        },
        campaigns: {
          name: "Campaigns",
          question: "What did we spend each month?",
          measure: "Spend by month",
        },
      },
    },
    steps: {
      title: "From a file to an answer you can use again.",
      bring: {
        title: "Bring a file",
        text: "Import a CSV. You decide which columns to keep and how to read them, before anything is saved.",
      },
      look: {
        title: "See what matters",
        text: "MySide finds totals, trends and groups worth a look, from the columns alone.",
      },
      ask: {
        title: "Ask in your words",
        text: "Type or speak, in English or Arabic. Every answer shows how it was calculated.",
      },
      keep: {
        title: "Keep your views",
        text: "Save an answer the way you like to see it. It is calculated again each time you open it.",
      },
    },
    trust: {
      title: "It's yours, and it's exact.",
      points: [
        "What you import is only for you, unless you choose to share it.",
        "The numbers are calculated by MySide. The AI only works out what you are asking.",
        "If a currency or a date can mean two things, MySide asks you instead of guessing.",
      ],
    },
    team: {
      title: "On your own, or with others.",
      text: "You need no team to use MySide. If you have one, everybody can share the same records and still see them in their own way.",
      example: "See how a bakery works like this",
    },
    status:
      "MySide is an early prototype. Use made-up data only. On a server without an AI model, you can't type or speak questions, and everything else still works.",
  },
  landing: {
    title: "Same data. Different worlds.",
    sameData: "Same data.",
    differentWorlds: "Different worlds.",
    intro:
      "Everyone shares the same records. MySide lets each person describe how they want to see them, then tests the change before it's kept.",
    open: "Open the workspace",
    signIn: "Sign in",
    seeSafety: "See how a change is tested",
    example: "Example",
    nav: { label: "On this page", safety: "How it stays safe", pilot: "Pilot pricing" },
    worlds: {
      label: "Choose a view",
      shared: "One set of records, shared by everyone",
      names: {
        pickup: "By pickup time",
        trays: "Packed into trays",
        largest: "Largest order first",
      },
      whose: {
        pickup: "What the owner promises customers",
        trays: "What the baker puts in the oven",
        largest: "What needs the most work",
      },
      caption:
        "Illustration: 14 cookies for two customers. Only the view changes, never the orders.",
      pause: "Pause the motion",
      play: "Play the motion",
    },
    source: {
      title: "One source. Every way of working.",
      intro: "Follow 14 cookies from one shared list into two people's workspaces.",
      caption: "An illustration with example orders, not a live answer.",
      frames: { source: "Shared orders", owner: "The owner's view", baker: "The baker's view" },
      chapters: {
        source: {
          title: "It starts as one shared list",
          text: "Two orders, 14 cookies, and one record of each. Everyone works from this.",
          request: null as string | null,
        },
        owner: {
          title: "The owner sees who comes next",
          text: "The rows become cards in the order customers arrive. The threads show where each cookie is really kept.",
          request: "Show the next pickup first, as cards" as string | null,
        },
        baker: {
          title: "The baker sees what fits the oven",
          text: "The same 14 cookies, grouped the way they are baked. The last tray still has room for four.",
          request: "My oven fits six at a time" as string | null,
        },
        kept: {
          title: "The records never moved",
          text: "Each person keeps their own view. Underneath, nothing was copied and no order changed.",
          request: null as string | null,
        },
      },
    },
    story: {
      title:
        "A view can hide something that matters. MySide checks before you find out the hard way.",
      intro: "Follow one request from a bakery at 4:40 PM. Choose a step to see its effect.",
      steps: "Steps of the example",
      today: {
        title: "Today, everything is in sight",
        text: "14 cookies are due by 5:00 PM.",
      },
      asked: {
        title: "The baker asks for full trays only",
        text: "It sounds tidy. But John's last 2 cookies don't fill a tray, so 12 stay visible and 2 disappear, 20 minutes before pickup.",
      },
      safer: {
        title: "A safer rule keeps all 14",
        text: "Partial trays stay when pickup is within 30 minutes. This version can be approved, and the orders stay exactly as they were.",
      },
      todayNotice: "This is the view before anyone asks for a change.",
      caption: "Prepared results shown in the product's own interface. Not a live answer.",
    },
    tasks: {
      title: "A bakery is only the first example.",
      intro:
        "The same workspace arranges any shared list. Here, three tasks move from a table to cards with the urgent one first.",
      label: "Choose a layout",
      table: "Table",
      cards: "Cards, urgent first",
    },
    start: {
      title: "See your side of it.",
      text: "Open the workspace, ask for a view, and compare it before you decide. Nothing changes until you keep it.",
    },
    pilot: {
      title: "Proposed pilot price",
      price: "$29",
      per: "per location, per month",
      note: "A proposal for early pilots, not a subscription you can buy. Nothing here takes a payment.",
    },
    status:
      "MySide is an early prototype that runs on made-up records. On a server without an AI model, the agent answers a small set of example requests.",
  },
  memory: {
    title: "What MySide remembers",
    hint: "Only what you confirmed. It fills in what a request leaves open, and never hides a warning.",
    loading: "Loading what MySide remembers…",
    notLoaded: "What MySide remembers could not be loaded.",
    empty: "Nothing yet. Tell the agent how you like to work, and confirm it.",
    list: "This is what you asked MySide to remember.",
    manage: "Open settings",
    ask: "Remember this from now on?",
    askForget: "Forget this?",
    habit: "You keep choosing this. Remember it?",
    remember: "Remember",
    forget: "Forget",
    notNow: "Not now",
    remembered: "Remembered. You can change this in settings.",
    forgotten: "Forgotten.",
    declined: "Nothing was saved.",
    gone: "Something changed since this was suggested. Ask again.",
    failed: "That couldn't be saved. Try again.",
    prefers: (choice: string) => `Prefer ${choice}`,
    forgets: (choice: string) => `Stop preferring ${choice}`,
    forgetThis: (what: string) => `Forget: ${what}`,
    replaces: (choice: string) => `Replaces ${choice}`,
    everywhere: "In every workspace",
    inWorkspace: (name: string) => `In ${name}`,
    onlyWhen: "Only for:",
    oven: (count: string | null) => (count ? `Oven size: ${count}` : "No oven size"),
    language: (locale: "en" | "ar" | null) =>
      locale === null
        ? "No language of your own"
        : `Language: ${{ en: "English", ar: "Arabic" }[locale]}`,
  },
  theme: { useLight: "Use light theme", useDark: "Use dark theme" },
  agent: {
    title: "MySide agent",
    open: "Change how this looks",
    close: "Close",
    conversation: "Conversation",
    welcome: "How do you want to work?",
    promise:
      "Describe a view in your own words. It's tried on your records first, and nothing changes until you keep it.",
    limits: {
      label: "No AI model here",
      notice:
        "The agent understands set phrases like these. What it shows is calculated from your live records.",
    },
    requests: {
      orders: [
        "Only show full trays",
        "My oven only fits five at a time",
        "Help me focus",
        "Show the biggest orders first, as cards",
      ],
      tasks: ["Show my tasks as cards, urgent ones first"],
    },
    label: "What would you like to change?",
    placeholder: "Describe the view you need",
    send: "Send",
    stop: "Stop",
    retry: "Try again",
    asked: "You asked:",
    thinking: "Trying it on your records…",
    questionExpired: "That question is too old to answer. Send your whole request again.",
    unreachable: "MySide couldn't reach the agent. Your request is saved here.",
    noModel: {
      title: "The AI is unavailable right now",
      matched:
        "No AI answered this. MySide matched a set phrase, and calculated the result from your live records.",
      unanswered: "Your request is saved here. Orders, views and trays still work.",
      examples: "These set phrases work without AI",
      retry: "Ask the AI again",
    },
    limited: (isLong: boolean): string =>
      isLong
        ? "MySide has answered as many requests as it can for today. Everything else still works, and your request is saved here."
        : "That was a lot of requests at once. Wait a minute, then try again. Your request is saved here.",
    examples: "Try asking",
    answers: "Choose one, or type your answer",
    failure: {
      not_understood:
        "MySide didn't understand that. Try naming what you want to see, and in what order.",
      not_supported: "MySide can't show that yet. These work now:",
      not_permitted: "Your account doesn't have access to that information.",
    },
    findsAll: (amount: string) => `Your preview is ready. It shows all ${amount}.`,
    findsHidden: (amount: string) => `That view would hide ${amount}.`,
    findsSafer: "There's a safer version that keeps everything urgent in sight.",
    canKeep: "Safe to keep",
    cannotKeep: "Can't be kept",
    reviewing: "Compare and decide in your workspace.",
    outcome: {
      kept: "You kept a view from this preview.",
      cancelled: "You cancelled this. Nothing changed.",
      replaced: "You moved on to another request.",
    },
  },
  voice: {
    start: "Speak",
    starting: "Waiting for your microphone…",
    listening: "Listening",
    elapsed: "Recording time",
    discard: "Discard",
    done: "Done",
    transcribing: "Turning your recording into text…",
    check: "Check the text, then send it.",
    denied:
      "Your browser is blocking the microphone. Allow it in the site settings, or type your request.",
    unsupported: "This browser can't record audio. Type your request instead.",
    missing: "No microphone was found. Connect one, or type your request.",
    failed: "That recording didn't work. Try again, or type your request.",
    limited: "That's too many recordings for now. Type your request, or speak again later.",
    unavailable: "Voice requests aren't connected on this server. Type your request instead.",
  },
  view: {
    showing: (view: string) => `Current view: ${view}.`,
    previewing: (view: string) => `Previewing: ${view}.`,
    originalOrder: (component: string) => `${component} in the original order`,
    sorted: (component: string, order: string) => `${component}, ${order}`,
    components: { table: "a table", cards: "cards" },
    cannotShow: "MySide can't show this view, so your records are in a table instead.",
    notSet: "Not set",
    progress: (done: string, total: string) => `${done} of ${total}`,
    coverage: (shown: string, total: string, hidden: string | null) =>
      `${shown} of ${total} visible${hidden ? ` — ${hidden} hidden` : ""}`,
    actions: "Actions",
    hidden: "Hidden by this view",
    temporary: "Only for now",
    returnToSaved: "Back to my view",
    full: "Full",
    free: (count: string) => `${count} free`,
    timeLeft: (left: number, format: Format) =>
      left < 0 ? "overdue" : left === 0 ? "now" : `in ${format(left)} min`,
  },
  units: {
    tasks: count("task", "tasks"),
    cookies: count("cookie", "cookies"),
    minutes,
  },
  proposal: {
    label: "Proposed view",
    versions: "Compare versions",
    stages: { now: "Your view now", requested: "As you asked", alternative: "Safer version" },
    nowTitle: "This is your view today. It stays like this unless you keep another version.",
    safeTitle: "Nothing is hidden.",
    saferTitle: "Everything urgent stays in sight.",
    ordersUnchanged: "Only your view would change. The records stay exactly as they are.",
    blockedTitle: "This view can't be kept. It hides urgent work.",
    warningTitle: "This view hides work that is due later.",
    outOfSight: (amount: string, customer: string, time: string) =>
      `${amount} for ${customer} would be out of sight, with pickup at ${time}.`,
    ovenTooSmall: (capacity: string) =>
      `These trays are larger than the ${capacity} you confirmed for your oven.`,
    outdatedTitle: "Something changed since this preview.",
    outdatedHelp: "Preview it again to see the effect on the records as they are now.",
    repeat: "Preview again",
    failed: "MySide couldn't save that. Your view is unchanged. Try again.",
    keep: "Keep this view",
    useForNow: "Use for now",
    temporaryNote: "Your saved view stays as it is.",
    keepHiding: (hidden: string) => `Keep with ${hidden} hidden`,
    showSafer: "Show the safer version",
    showProposed: "Show the proposed view",
    cancel: "Cancel",
    note: "Your view hasn't changed yet.",
    restore: "Restore original view",
  },
  savedRisk: {
    hidesUrgent: "Your view now hides urgent work.",
    ovenTooSmall: "Your view no longer fits your oven.",
    outOfSight: (amount: string, customer: string, time: string) =>
      `Out of sight: ${amount} for ${customer}, pickup at ${time}.`,
    elsewhere: "Your view of the orders can't be used safely any more.",
    open: "Open the orders",
    saferTitle: "MySide has tested a safer version of it",
    useSafer: "Use the safer version",
    note: "Your view stays as it is until you choose.",
    noSafer: "Restore the original, or ask for another view.",
  },
  failure: {
    stale: "MySide can't reach the server. You're seeing the last records it loaded.",
    help: "MySide can't reach the server. Check your connection, then try again.",
    page: "This page stopped working.",
    pageHelp: "What you saved is still there. Try again, or go to your workspace.",
    retry: "Try again",
    retrying: "Trying again…",
  },
  tasks: {
    label: "Tasks",
    brief: (tasks: string, urgent: string) => `${tasks}, ${urgent} urgent.`,
    record: "Task",
    empty: "There are no tasks here yet.",
    loading: "Loading your tasks…",
    failed: "Your tasks could not be loaded.",
    priority: "Priority",
    urgent: "Urgent",
    normal: "Normal",
    urgentFirst: "urgent first",
    urgentLast: "urgent last",
  },
  orders: {
    label: "Orders",
    brief: (cookies: string, left: number, format: Format) =>
      `${cookies} left to bake. ${
        left < 0
          ? "A pickup is overdue."
          : left === 0
            ? "The next pickup is now."
            : `Next pickup in ${minutes(left, format)}.`
      }`,
    allBaked: "Everything is baked.",
    cookiesFor: (cookies: string, customer: string) => `${cookies} for ${customer}`,
    justBaked: (what: string) => `Just baked: ${what}.`,
    justBakedHelp: "The shared orders are updated for everyone. Each person keeps their own view.",
    arrivedFor: (cookies: string, customer: string, time: string) =>
      `${cookies} for ${customer}, pickup at ${time}`,
    justArrived: (what: string) => `New order: ${what}.`,
    /** More than can be named one by one, such as after an import. */
    manyArrived: (orders: string) => `${orders} have just arrived.`,
    more: ({ count }: { count: string; orders: string }) => `${count} more`,
    besides: (orders: string) => `And ${orders} besides.`,
    arrivedVisible: "Your view keeps it in sight.",
    manyVisible: "Your view keeps them all in sight.",
    manyHidden: "Your view leaves some of them out.",
    arrivedHidden: "Your view leaves it out.",
    schedule: "Upcoming pickups",
    now: "Now",
    alsoDue: (what: string) => `Also due: ${what}.`,
    record: "Customer",
    empty: "There are no open orders.",
    loading: "Loading your orders…",
    failed: "Your orders could not be loaded.",
    pickup: "Pickup",
    earliestFirst: "earliest pickup first",
    latestFirst: "latest pickup first",
    baked: "Baked",
    fewestLeftFirst: "fewest left to bake first",
    mostLeftFirst: "most left to bake first",
  },
  trays: {
    label: "Trays",
    record: "Tray",
    empty: "There are no trays to bake.",
    name: (number: string) => `Tray ${number}`,
    portion: (customer: string) => `Cookies for ${customer}`,
    contents: "Contents",
    filled: "Filled",
    fullestFirst: "fullest first",
    emptiestFirst: "emptiest first",
    all: (capacity: string) => `trays of ${capacity}`,
    fullOnly: "full trays only",
    fullPlusSoon: (left: string) => `Show partial trays when pickup is within ${left} min`,
    markBaked: "Mark as baked",
    confirmBaked: (cookies: string) =>
      `Record ${cookies} as baked for everyone? This can't be undone.`,
    confirm: "Record as baked",
    notYet: "Not yet",
    changed: "The orders changed. Check the trays, then try again.",
    failed: "MySide couldn't confirm that. Trying again won't count it twice.",
  },
};

export type Messages = typeof en;
