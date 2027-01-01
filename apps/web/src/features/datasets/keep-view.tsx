import type { PreferredDisplay } from "@myside/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Check, CircleAlert } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { Button, Point } from "@/components/ui/button";
import { useActionId } from "@/hooks/use-action-id";
import { useI18n } from "@/i18n/i18n";
import { keepView, savedViewsQuery } from "./queries";
import { textField } from "@/components/ui/field";
import type { ShownAnswer } from "./use-data-conversation";

/** Names of columns are wrapped in marks that keep their direction. A title has none. */
const asTitle = (question: string) =>
  question
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .slice(0, 100)
    .trim();

interface KeepViewProps {
  shown: ShownAnswer;
  display: PreferredDisplay;
}

/** Keeps the question behind an answer, so that it can be opened again with the records of that day. */
export function KeepView({ shown, display }: KeepViewProps) {
  const { t } = useI18n();
  const words = t.data.keep;
  const id = useId();
  const client = useQueryClient();
  const actionId = useActionId();
  const [title, setTitle] = useState<string | null>(null);
  const [isDeclined, setIsDeclined] = useState(false);
  const saving = useMutation({
    mutationFn: (name: string) => {
      const { conversationId, answerId } = shown;
      const request = { conversationId, answerId, title: name, display };
      return keepView({ ...request, actionId: actionId(request) });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: savedViewsQuery.queryKey }),
  });

  if (shown.answer.limitations.includes("read_as_you_said")) {
    return <p className="basis-full text-sm text-muted-foreground">{words.cannot}</p>;
  }
  if (saving.data) {
    return (
      <p
        role="status"
        className="flex min-h-9 flex-wrap items-center gap-x-2.5 rounded-full bg-safe-surface px-4 text-sm font-medium max-lg:min-h-11"
      >
        <Check aria-hidden className="size-4 text-safe" />
        {words.saved}
        <Button asChild variant="link" size="inline">
          <Link to={`/data/views/${saving.data.id}`}>{words.open}</Link>
        </Button>
      </p>
    );
  }
  if (title === null) {
    return (
      <Button autoFocus={isDeclined} onClick={() => setTitle(asTitle(shown.question))}>
        {words.action}
        <Point icon={Bookmark} />
      </Button>
    );
  }
  return (
    <form
      className="flex w-full basis-full animate-arrive flex-col gap-3 rounded-xl border bg-subtle p-4 motion-reduce:animate-none"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim()) saving.mutate(title.trim());
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          {words.name}
        </label>
        <input
          id={id}
          autoFocus
          required
          dir="auto"
          value={title}
          maxLength={100}
          aria-describedby={`${id}-hint`}
          className={textField}
          onChange={(event) => setTitle(event.target.value)}
        />
        {saving.isError ? (
          <p id={`${id}-hint`} role="alert" className="flex gap-2 text-sm text-destructive">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {words.failed}
          </p>
        ) : (
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            {words.help}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving.isPending}>
          {saving.isPending ? words.saving : words.save}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={saving.isPending}
          onClick={() => {
            setTitle(null);
            setIsDeclined(true);
          }}
        >
          {words.cancel}
        </Button>
      </div>
    </form>
  );
}
