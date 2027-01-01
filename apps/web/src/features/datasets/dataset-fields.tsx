import { CircleHelp, Lock, Send } from "lucide-react";
import { createElement } from "react";
import { useI18n } from "@/i18n/i18n";
import type { DatasetDetail } from "@myside/contracts";
import { kindSign } from "./signs";

interface DatasetFieldsProps {
  title: string;
  fields: DatasetDetail["fields"];
}

/** What this person can ask about. Fields that they cannot use are not mentioned. */
export function DatasetFields({ title, fields }: DatasetFieldsProps) {
  const { t } = useI18n();
  const cell = "px-3 text-start align-top first:ps-4 last:pe-4 @md:first:ps-5 @md:last:pe-5";
  return (
    <div className="@container overflow-hidden rounded-xl border">
      <table className="w-full">
        <caption className="sr-only">
          {t.data.about}: <bdi>{title}</bdi>
        </caption>
        <thead>
          <tr className="bg-subtle text-sm text-muted-foreground">
            <th scope="col" className={`${cell} py-2.5 font-medium`}>
              {t.data.column}
            </th>
            <th scope="col" className={`${cell} hidden py-2.5 font-medium @md:table-cell`}>
              {t.data.kind}
            </th>
            <th scope="col" className={`${cell} py-2.5 font-medium`}>
              {t.data.privacy}
            </th>
          </tr>
        </thead>
        <tbody>
          {fields.map(({ name, type, unclear, totalsOnly, sharedWithAi }) => {
            const Icon = sharedWithAi ? Send : Lock;
            const holds = (
              <>
                {type ? t.data.types[type] : t.data.typeUnknown}
                {totalsOnly && (
                  <span className="block text-muted-foreground">
                    {totalsOnly.by === null
                      ? t.data.totalsOnly
                      : t.data.totalsBy(`\u2068${totalsOnly.by}\u2069`)}
                  </span>
                )}
                {unclear && (
                  <span className="flex gap-1.5 text-urgent">
                    <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0" />
                    {t.data.unclear}
                  </span>
                )}
              </>
            );
            return (
              <tr key={name} className="border-t text-sm transition-colors hover:bg-subtle/60">
                <th scope="row" className={`${cell} py-2.5 wrap-anywhere`}>
                  <span className="flex gap-2.5">
                    {createElement(kindSign(type), {
                      "aria-hidden": true,
                      className: "mt-0.5 size-4 shrink-0 text-muted-foreground",
                    })}
                    <span className="min-w-0">
                      <bdi className="font-semibold">{name}</bdi>
                      {/* A column of its own does not fit on a phone. */}
                      <span className="block font-normal @md:hidden">{holds}</span>
                    </span>
                  </span>
                </th>
                <td className={`${cell} hidden py-2.5 @md:table-cell`}>{holds}</td>
                <td className={`${cell} py-2.5 text-muted-foreground`}>
                  <span className="flex gap-1.5">
                    <Icon aria-hidden className="mt-0.5 size-4 shrink-0 rtl:-scale-x-100" />
                    {sharedWithAi ? t.data.shared : t.data.kept}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
