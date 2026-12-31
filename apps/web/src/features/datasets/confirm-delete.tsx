import { useMutation } from "@tanstack/react-query";
import { CircleAlert, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface ConfirmDeleteProps {
  words: {
    action: string;
    /** What is lost with it. */
    ask: string;
    confirm: string;
    deleting: string;
    keep: string;
    failed: string;
  };
  onDelete: () => Promise<unknown>;
  onDeleted: () => unknown;
}

/** Something that cannot be undone asks once more, in the place where it is. */
export function ConfirmDelete({ words, onDelete, onDeleted }: ConfirmDeleteProps) {
  const [isAsking, setIsAsking] = useState(false);
  const [isDeclined, setIsDeclined] = useState(false);
  const deleting = useMutation({ mutationFn: onDelete, onSuccess: onDeleted });
  if (!isAsking) {
    return (
      <Button
        variant="outline"
        className="w-fit"
        autoFocus={isDeclined}
        onClick={() => setIsAsking(true)}
      >
        <Trash2 aria-hidden />
        {words.action}
      </Button>
    );
  }
  return (
    <div
      role="group"
      aria-label={words.action}
      className="flex max-w-prose flex-col gap-3 rounded-xl border border-destructive/40 p-4"
    >
      <p>{words.ask}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          autoFocus
          disabled={deleting.isPending}
          onClick={() => deleting.mutate()}
        >
          {deleting.isPending ? words.deleting : words.confirm}
        </Button>
        <Button
          variant="outline"
          disabled={deleting.isPending}
          onClick={() => {
            setIsDeclined(true);
            setIsAsking(false);
          }}
        >
          {words.keep}
        </Button>
      </div>
      {deleting.isError && (
        <p role="alert" className="flex gap-2 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {words.failed}
        </p>
      )}
    </div>
  );
}
