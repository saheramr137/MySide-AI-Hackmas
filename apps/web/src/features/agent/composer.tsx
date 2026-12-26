import { ArrowUp, Mic, Square } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { VoiceUnavailableError, type AgentPort } from "./agent-port";
import { MicLevel } from "./mic-level";
import type { AgentRequest } from "./use-agent-request";
import { useRecorder } from "./use-recorder";

type Transcription = "idle" | "working" | "done" | "failed" | "unavailable";

interface ComposerProps {
  agent: AgentPort;
  request: AgentRequest;
}

/** Type or speak a request. Whatever happens to the microphone, typing always works. */
export function Composer({ agent, request }: ComposerProps) {
  const { t } = useI18n();
  const id = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const recorder = useRecorder();
  const [transcription, setTranscription] = useState<Transcription>("idle");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  // However recording ends, its buttons are gone, so return to the text.
  const phase = recorder.state.phase;
  const wasRecording = useRef(false);
  useEffect(() => {
    if (phase === "idle" && wasRecording.current) textRef.current?.focus();
    wasRecording.current = phase !== "idle";
  }, [phase]);

  const { draft, setDraft, status } = request;
  const isThinking = status.phase === "thinking";
  const isTranscribing = transcription === "working";

  async function transcribe(recording: Blob) {
    const controller = new AbortController();
    active.current = controller;
    setTranscription("working");
    try {
      const text = (await agent.transcribe(recording, controller.signal)).trim();
      if (controller.signal.aborted) return;
      if (text) setDraft((current) => (current.trim() ? `${current.trim()} ${text}` : text));
      setTranscription(text ? "done" : "failed");
    } catch (error) {
      if (controller.signal.aborted) return;
      setTranscription(error instanceof VoiceUnavailableError ? "unavailable" : "failed");
    }
  }

  function sendOnEnter(event: KeyboardEvent) {
    // While composing, Enter confirms a character instead of ending the text.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!isThinking && !isTranscribing) submit();
  }

  function submit() {
    setTranscription("idle");
    request.send(draft);
  }

  if (recorder.state.phase !== "idle") {
    return (
      <Recording state={recorder.state} onDone={recorder.finish} onDiscard={recorder.discard} />
    );
  }

  const problem = recorder.state.problem;
  const message = isThinking
    ? t.agent.thinking
    : isTranscribing
      ? t.voice.transcribing
      : problem
        ? t.voice[problem]
        : transcription === "unavailable"
          ? t.voice.unavailable
          : transcription === "failed"
            ? t.voice.failed
            : status.phase === "message"
              ? status.text
              : status.phase === "failed"
                ? t.agent.failed
                : transcription === "done"
                  ? t.voice.check
                  : null;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id} className="font-medium">
        {t.agent.label}
      </label>
      <div className="rounded-lg border border-input bg-card text-card-foreground focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <textarea
          ref={textRef}
          id={id}
          dir="auto"
          rows={3}
          maxLength={500}
          value={draft}
          placeholder={t.agent.placeholder}
          readOnly={isThinking || isTranscribing}
          aria-describedby={`${id}-message`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={sendOnEnter}
          className="block w-full resize-none bg-transparent px-3.5 pt-3 outline-none placeholder:text-muted-foreground"
        />
        <div className="flex justify-between p-2">
          <Button
            type="button"
            variant="ghost"
            className="h-10"
            disabled={isThinking || isTranscribing}
            onClick={() => {
              setTranscription("idle");
              recorder.start((recording) => void transcribe(recording));
            }}
          >
            <Mic aria-hidden />
            {t.voice.start}
          </Button>
          {isThinking ? (
            <Button type="button" variant="outline" className="h-10" onClick={request.stop}>
              <Square aria-hidden />
              {t.agent.stop}
            </Button>
          ) : (
            <Button type="submit" className="h-10" disabled={!draft.trim() || isTranscribing}>
              <ArrowUp aria-hidden />
              {t.agent.send}
            </Button>
          )}
        </div>
      </div>
      <p id={`${id}-message`} aria-live="polite" className="text-sm empty:hidden">
        {message}
      </p>
    </form>
  );
}

interface RecordingProps {
  state: { phase: "starting" } | { phase: "recording"; stream: MediaStream; seconds: number };
  onDone: () => void;
  onDiscard: () => void;
}

function Recording({ state, onDone, onDiscard }: RecordingProps) {
  const { t, formatDuration } = useI18n();
  const doneRef = useRef<HTMLButtonElement>(null);
  const isRecording = state.phase === "recording";

  // The button that started this is gone; the one that ends it is the natural next step.
  useEffect(() => {
    if (isRecording) doneRef.current?.focus();
  }, [isRecording]);

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-primary bg-proposed p-4 text-proposed-foreground">
      <p role="alert" className="font-medium">
        {isRecording ? t.voice.listening : t.voice.starting}
      </p>
      {isRecording && (
        <div className="flex items-center gap-4">
          <MicLevel stream={state.stream} />
          <span role="timer" aria-label={t.voice.elapsed} className="tabular-nums">
            {formatDuration(state.seconds)}
          </span>
        </div>
      )}
      <div className="flex gap-2 *:h-11 *:flex-1">
        <Button variant="outline" onClick={onDiscard}>
          {t.voice.discard}
        </Button>
        {isRecording && (
          <Button ref={doneRef} onClick={onDone}>
            {t.voice.done}
          </Button>
        )}
      </div>
    </div>
  );
}
