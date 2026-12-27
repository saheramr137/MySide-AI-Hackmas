import type { MemoriesResponse } from "@myside/contracts";
import { useI18n } from "@/i18n/i18n";

type Place = Pick<MemoriesResponse["memories"][number], "workspace" | "when">;

/** Where and when a preference applies. The situation is the person's own words, shown as text only. */
export function PlaceOf({ workspace, when }: Place) {
  const { t } = useI18n();
  return (
    <>
      {workspace ? t.memory.inWorkspace(t[workspace].label) : t.memory.everywhere}
      {when && (
        <span className="block">
          {t.memory.onlyWhen} <bdi className="wrap-anywhere">{when}</bdi>
        </span>
      )}
    </>
  );
}
