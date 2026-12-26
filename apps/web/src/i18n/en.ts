/** The English text, which also defines the shape every other language must match. */
export const en = {
  nav: { label: "Workspaces" },
  theme: { useLight: "Use light theme", useDark: "Use dark theme" },
  agent: {
    title: "Change your view",
    intro:
      "You will be able to ask for changes by voice or text here. That is not connected yet, so try a ready-made change. If you keep it, it lasts until you reload the page.",
    sheetDescription: "Preview a change before you keep it.",
    show: (view: string) => `Show ${view}`,
    preview: "Preview this change",
    previewing: "Previewing now",
    close: "Close",
  },
  view: {
    showing: (view: string) => `Showing ${view}.`,
    previewing: (view: string) => `Previewing ${view}.`,
    originalOrder: (component: string) => `${component} in the original order`,
    sorted: (component: string, order: string) => `${component}, ${order}`,
    components: { table: "a table", cards: "cards" },
    cannotShow: "MySide can't show this view, so your records are in a table instead.",
    notSet: "Not set",
    progress: (done: string, total: string) => `${done} of ${total}`,
  },
  proposal: {
    label: "Proposed view",
    note: "This is a preview. Your view has not changed.",
    cancel: "Cancel",
    keep: "Keep this view",
  },
  failure: {
    help: "MySide can't reach the server. Check your connection, then try again.",
    retry: "Try again",
    retrying: "Trying again…",
  },
  tasks: {
    label: "Tasks",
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
};

export type Messages = typeof en;
