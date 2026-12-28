import { CircleAlert, FileUp } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { useI18n } from "@/i18n/i18n";
import { IMPORT_LIMITS, type ImportRefusal } from "@myside/contracts";

export type FileProblem = {
  reason: ImportRefusal["reason"] | "too_big" | "wrong_type" | "failed";
  line: number | null;
};

interface FileDropProps {
  isReading: boolean;
  problem: FileProblem | null;
  onFile: (file: File) => void;
  onProblem: (problem: FileProblem) => void;
}

/** Takes one CSV file, dropped or chosen. The server decides whether it can be used; this only saves a wait. */
export function FileDrop({ isReading, problem, onFile, onProblem }: FileDropProps) {
  const { t, formatNumber } = useI18n();
  const words = t.data.importing;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);

  function take(files: FileList | null) {
    const [file] = files ?? [];
    if (!file) return;
    if (files?.length !== 1 || !file.name.toLowerCase().endsWith(".csv")) {
      onProblem({ reason: "wrong_type", line: null });
    } else if (file.size > IMPORT_LIMITS.bytes) {
      onProblem({ reason: "too_big", line: null });
    } else {
      onFile(file);
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setIsOver(false);
    if (!isReading) take(event.dataTransfer.files);
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        data-over={isOver || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={drop}
        className="flex flex-col items-center gap-4 rounded-xl border border-dashed border-input px-5 py-12 text-center data-over:border-primary data-over:bg-proposed"
      >
        <FileUp aria-hidden className="size-8 text-muted-foreground" />
        <p className="text-lg font-semibold" role="status">
          {isReading ? words.reading : words.drop}
        </p>
        {/* The button opens it, so that it looks and works like every other one. */}
        <input
          ref={input}
          id={id}
          type="file"
          accept=".csv,text/csv"
          aria-label={words.pick}
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            take(event.target.files);
            // Choosing the same file again, after correcting it, is a change too.
            event.target.value = "";
          }}
        />
        <Button disabled={isReading} onClick={() => input.current?.click()}>
          {words.pick}
        </Button>
        <p className="text-sm text-muted-foreground">
          {words.limits(
            `\u2068${formatNumber(IMPORT_LIMITS.bytes / 1_000_000)} MB\u2069`,
            formatNumber(IMPORT_LIMITS.rows),
            formatNumber(IMPORT_LIMITS.columns),
          )}
        </p>
      </div>
      {problem && (
        <div role="alert">
          <Notice tone="error" icon={CircleAlert} title={words.refused[problem.reason]}>
            {problem.line !== null && <p>{words.line(formatNumber(problem.line))}</p>}
          </Notice>
        </div>
      )}
    </div>
  );
}
