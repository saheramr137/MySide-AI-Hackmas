import type { Dataset } from "@/features/renderer/dataset";
import type { I18n } from "@/i18n/i18n";

const CAPACITY = 6;

/** SAMPLE ONLY: the expected result of scenario A1, written out by hand. Allocation is MS-D02-02. */
const TRAYS = [
  {
    id: "1",
    pickup: "16:55",
    shares: [
      ["Sarah", 4],
      ["John", 2],
    ],
  },
  { id: "2", pickup: "17:00", shares: [["John", 6]] },
  { id: "3", pickup: "17:00", shares: [["John", 2]] },
] as const;

export function traysAsDataset(i18n: I18n, { fullOnly }: { fullOnly: boolean }): Dataset {
  const { t, formatNumber } = i18n;
  const { trays } = t.sample;
  const count = (tray: (typeof TRAYS)[number]) =>
    tray.shares.reduce((sum, [, quantity]) => sum + quantity, 0);

  return {
    id: "trays",
    label: trays.label,
    titleLabel: trays.record,
    emptyMessage: t.orders.empty,
    fields: [
      {
        key: "filled",
        label: trays.filled,
        sortLabels: { asc: trays.fullestFirst, desc: trays.emptiestFirst },
      },
      {
        key: "contents",
        label: trays.contents,
        sortLabels: { asc: trays.contentsAsc, desc: trays.contentsDesc },
      },
      {
        key: "pickup",
        label: t.orders.pickup,
        sortLabels: { asc: t.orders.earliestFirst, desc: t.orders.latestFirst },
      },
    ],
    records: TRAYS.filter((tray) => !fullOnly || count(tray) === CAPACITY).map((tray) => ({
      id: tray.id,
      title: trays.name(formatNumber(Number(tray.id))),
      emphasized: false,
      values: {
        filled: { kind: "progress", done: count(tray), total: CAPACITY },
        contents: {
          kind: "text",
          text: tray.shares
            .map(([customer, quantity]) => trays.share(customer, formatNumber(quantity)))
            .join(trays.separator),
        },
        pickup: { kind: "time", value: tray.pickup },
      },
    })),
  };
}
