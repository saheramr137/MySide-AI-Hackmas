type Format = (value: number) => string;

const count = (one: string, many: string) => (value: number, format: Format) =>
  `${format(value)} ${value === 1 ? one : many}`;
const minutes = count("minute", "minutes");

/** The English text, which also defines the shape every other language must match. */
export const en = {
  nav: { label: "Workspaces" },
  theme: { useLight: "Use light theme", useDark: "Use dark theme" },
  agent: {
    title: "MySide agent",
    open: "Change how this looks",
    close: "Close",
    conversation: "Conversation",
    welcome: "How do you want to work?",
    promise:
      "Describe a view in your own words. It's tried on your records first, and nothing changes until you keep it.",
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
    keep: "Keep this view",
    keepHiding: (hidden: string) => `Keep with ${hidden} hidden`,
    showSafer: "Show the safer version",
    showProposed: "Show the proposed view",
    cancel: "Cancel",
    note: "Your view hasn't changed yet.",
    restore: "Restore original view",
  },
  failure: {
    help: "MySide can't reach the server. Check your connection, then try again.",
    retry: "Try again",
    retrying: "Trying again…",
  },
  tasks: {
    label: "Tasks",
    brief: (tasks: string, urgent: string) => `${tasks}, ${urgent} urgent.`,
    record: "Task",
    empty: "There are no tasks here yet.",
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
  },
  sample: {
    label: "Sample answer",
    notice:
      "No AI is connected yet. The agent answers these examples with prepared results, and a view you keep lasts until you reload the page.",
    question: "What would help most right now?",
    requests: {
      fullTrays: "Only show full trays",
      traysOfFive: "My oven only fits five at a time",
      focus: "Help me focus",
      biggestOrders: "Show the biggest orders first, as cards",
      urgentTasks: "Show my tasks as cards, urgent ones first",
    },
  },
};

export type Messages = typeof en;
