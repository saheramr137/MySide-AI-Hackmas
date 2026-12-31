import type { MemoriesResponse } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { Link } from "react-router";
import { describePreference } from "@/adapters/preference";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { memoriesQuery } from "@/lib/queries";
import { PlaceOf } from "./place";
import { useForgetMemory } from "./use-memory";

/** The answer to "what do you know about me?". It shows the stored records, not a model's words. */
export function RememberedInConversation() {
  const { t } = useI18n();
  return (
    <>
      <p>{t.memory.list}</p>
      <Remembered />
      <Button asChild variant="link" size="inline" className="w-fit">
        <Link to="/settings">{t.memory.manage}</Link>
      </Button>
    </>
  );
}

/** What MySide remembers about the person, each of which they can have forgotten. */
export function Remembered() {
  const { t } = useI18n();
  const query = useQuery(memoriesQuery);
  if (query.isPending) {
    return (
      <p role="status" className="text-muted-foreground">
        {t.memory.loading}
      </p>
    );
  }
  if (!query.data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-4">
        <Notice tone="error" icon={CircleAlert} title={t.memory.notLoaded} />
        <Button disabled={query.isFetching} onClick={() => void query.refetch()}>
          {query.isFetching ? t.failure.retrying : t.failure.retry}
        </Button>
      </div>
    );
  }
  const { memories } = query.data;
  if (memories.length === 0) return <p className="text-muted-foreground">{t.memory.empty}</p>;
  return (
    <ul aria-label={t.memory.title} className="divide-y rounded-xl border bg-card">
      {memories.map((memory) => (
        <Memory key={memory.id} memory={memory} />
      ))}
    </ul>
  );
}

function Memory({ memory }: { memory: MemoriesResponse["memories"][number] }) {
  const { t } = useI18n();
  const forget = useForgetMemory(memory);
  const text = t.memory.prefers(describePreference(memory.preference, t));
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 ps-4 pe-3">
      <div className="min-w-0 flex-1 basis-48">
        <p>{text}</p>
        <p className="text-sm text-muted-foreground">
          <PlaceOf workspace={memory.workspace} when={memory.when} />
        </p>
        {forget.isError && (
          <p role="alert" className="text-sm text-destructive">
            {t.memory.failed}
          </p>
        )}
      </div>
      <Button
        variant="outline"
        aria-label={t.memory.forgetThis(text)}
        disabled={forget.isPending}
        onClick={() => {
          // Its button goes away with it, so focus moves to what stays.
          forget.mutate(undefined, {
            onSuccess: () => document.getElementById("remembered")?.focus(),
          });
        }}
      >
        {t.memory.forget}
      </Button>
    </li>
  );
}
