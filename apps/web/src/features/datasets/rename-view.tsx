import type { SavedViewSummary } from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, PencilLine } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { textField } from "@/components/ui/field";
import { useI18n } from "@/i18n/i18n";
import { cn } from "@/lib/utils";
import { changeView, savedViewsQuery } from "./queries";

/** Another name for a kept view. What it calculates stays the same. */
export function RenameView({ view }: { view: SavedViewSummary }) {
  const { t } = useI18n();
  const words = t.data.views.rename;
  const id = useId();
  const client = useQueryClient();
  const [title, setTitle] = useState<string | null>(null);
  /** So that the focus goes back to where it was. */
  const [wasOpen, setWasOpen] = useState(false);
  const close = () => {
    setTitle(null);
    setWasOpen(true);
  };
  const saving = useMutation({
    mutationFn: (name: string) =>
      changeView(view.id, { version: view.version, title: name, display: view.display }),
    onSuccess: close,
    // Also after a failure: somebody may have changed it in another tab.
    onSettled: () => client.invalidateQueries({ queryKey: savedViewsQuery.queryKey }),
  });
  if (title === null) {
    return (
      <Button variant="outline" autoFocus={wasOpen} onClick={() => setTitle(view.title)}>
        <PencilLine aria-hidden />
        {words.action}
      </Button>
    );
  }
  return (
    <form
      className="flex w-full max-w-prose flex-col gap-3 rounded-xl border bg-subtle p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) saving.mutate(title.trim());
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        {t.data.keep.name}
      </label>
      <input
        id={id}
        autoFocus
        required
        dir="auto"
        value={title}
        maxLength={100}
        aria-describedby={saving.isError ? `${id}-problem` : undefined}
        // The form is at the end of the page. The buttons below come into view with it.
        className={cn(textField, "scroll-mb-24")}
        onChange={(event) => setTitle(event.target.value)}
      />
      {saving.isError && (
        <p id={`${id}-problem`} role="alert" className="flex gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t.data.views.notChanged}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving.isPending}>
          {saving.isPending ? words.saving : words.save}
        </Button>
        <Button type="button" variant="outline" disabled={saving.isPending} onClick={close}>
          {words.cancel}
        </Button>
      </div>
    </form>
  );
}
