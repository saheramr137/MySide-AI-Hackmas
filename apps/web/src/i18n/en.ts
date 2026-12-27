type Format = (value: number) => string;

const count = (one: string, many: string) => (value: number, format: Format) =>
  `${format(value)} ${value === 1 ? one : many}`;
const minutes = count("minute", "minutes");

/** The English text, which also defines the shape every other language must match. */
export const en = {
  nav: { label: "Workspaces" },
  session: {
    title: "Choose an account",
    intro: "Everyone works on the same orders. Each account has its own view and permissions.",
    loading: "Loading accounts…",
    accounts: "Demo accounts",
    roles: { owner: "Owner", baker: "Baker" },
    duties: {
      owner: "Follows customer orders and pickup times",
      baker: "Plans trays and records what is baked",
    },
    failed: "Signing in didn't work. Try again.",
    unavailable: "Sign-in isn't connected on this server.",
    unavailableHelp:
      "Demo accounts work only on the computer that runs MySide, because they need no password.",
    signOut: (name: string) => `Sign out ${name}`,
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
      label: "No AI model yet",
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
    unreachable: "MySide couldn't reach the agent. Your request is saved here.",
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
    unavailable:
      "Voice requests aren't connected yet, so your recording was discarded. Type your request instead.",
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
    savedRiskTitle:
      "Your view now hides urgent work. Restore the original, or ask for another view.",
    outdatedTitle: "Something changed since this preview.",
    outdatedHelp: "Preview it again to see the effect on the records as they are now.",
    repeat: "Preview again",
    failed: "MySide couldn't save that. Your view is unchanged. Try again.",
    keep: "Keep this view",
    keepHiding: (hidden: string) => `Keep with ${hidden} hidden`,
    showSafer: "Show the safer version",
    showProposed: "Show the proposed view",
    cancel: "Cancel",
    note: "Your view hasn't changed yet.",
    restore: "Restore original view",
  },
  failure: {
    stale: "MySide can't reach the server. You're seeing the last records it loaded.",
    help: "MySide can't reach the server. Check your connection, then try again.",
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
    schedule: "Upcoming pickups",
    now: "Now",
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
