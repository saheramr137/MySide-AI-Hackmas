import { cn } from "cn";
import { ArrowUp, Check, Mic, Square, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button, Point } from "@/components/ui/button";
import { quietSelect } from "@/components/ui/field";
import { WorkingLight } from "@/components/working-light";
import { changeVoice, INPUTS, useVoicePreferences } from "@/features/speech/preferences";
import { setRecording } from "@/features/speech/use-listen";
import { useI18n } from "@/i18n/i18n";
import { hasCode } from "@/lib/api-client";
import { VoiceUnavailableError, type AgentPort } from "./agent-port";
import { MicLevel } from "./mic-level";
import type { Conversation } from "./use-conversation";
import { useRecorder } from "./use-recorder";

type Transcription = "idle" | "working" | "done" | "failed" | "limited" | "unavailable";

interface ComposerProps {
  agent: Pick<AgentPort, "canHear" | "transcribe">;
  conversation: Pick<Conversation, "draft" | "setDraft" | "isThinking" | "stop"> & {
    /** `heard` if it was spoken, with the words in it that are doubtful. */
    send: (text: string, heard?: { unsure: string[] }) => void;
  };
  /** What the box is for, if it is not for a view. */
  text?: { label: string; placeholder: string } | undefined;
}

/** Type or speak a request. Whatever happens to the microphone, typing always works. */
export function Composer({ agent, conversation, text }: ComposerProps) {
  const { t, locale } = useI18n();
  // Whoever reads English here can still speak Arabic, so that only an Arabic page is a reason to expect one language.
  const speaks = useVoicePreferences().speaks ?? (locale === "ar" ? "ar-EG" : "mixed");
  /** What is in the box was spoken. */
  const [heard, setHeard] = useState<{ unsure: string[] } | null>(null);
  const { label, placeholder } = text ?? t.agent;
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
    setRecording(phase !== "idle");
    return () => setRecording(false);
  }, [phase]);

  const { draft, setDraft, isThinking } = conversation;
  const isTranscribing = transcription === "working";

  async function transcribe(recording: Blob) {
    const controller = new AbortController();
    active.current = controller;
    setTranscription("working");
    try {
      const { text: said, unsure = [] } = await agent.transcribe(
        recording,
        controller.signal,
        speaks,
      );
      const text = said.trim();
      if (controller.signal.aborted) return;
      if (text) {
        setDraft((current) => (current.trim() ? `${current.trim()} ${text}` : text));
        setHeard((before) => ({ unsure: [...new Set([...(before?.unsure ?? []), ...unsure])] }));
      }
      setTranscription(text ? "done" : "failed");
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof VoiceUnavailableError) setTranscription("unavailable");
      else setTranscription(hasCode(error, "RATE_LIMITED") ? "limited" : "failed");
    }
  }

  /** Ends the request, too, and what is in the box stays as it was. */
  function stopTranscribing() {
    active.current?.abort();
    setTranscription("idle");
    textRef.current?.focus();
  }

  function sendOnEnter(event: KeyboardEvent) {
    // While composing, Enter confirms a character instead of ending the text.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!isThinking && !isTranscribing) submit();
  }

  /** Those that the person has not changed or taken out. */
  const doubtful = heard?.unsure.filter((word) => draft.includes(word)) ?? [];

  function write(value: string) {
    setDraft(value);
    if (!value.trim()) setHeard(null);
  }

  function submit() {
    setTranscription("idle");
    if (!draft.trim()) return;
    setHeard(null);
    if (heard) conversation.send(draft, { unsure: doubtful });
    else conversation.send(draft);
  }

  if (recorder.state.phase !== "idle") {
    return (
      <Recording state={recorder.state} onDone={recorder.finish} onDiscard={recorder.discard} />
    );
  }

  const { problem } = recorder.state;
  const message = isTranscribing
    ? t.voice.transcribing
    : problem
      ? t.voice[problem]
      : transcription === "unavailable"
        ? t.voice.unavailable
        : transcription === "limited"
          ? t.voice.limited
          : transcription === "failed"
            ? t.voice.failed
            : transcription === "done"
              ? doubtful.length > 0
                ? t.voice.checkWords(
                    doubtful.map(t.voice.quoted).join(locale === "ar" ? "، " : ", "),
                  )
                : t.voice.check
              : null;

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p id={`${id}-message`} aria-live="polite" className="px-2 text-sm text-pretty empty:hidden">
        {message}
      </p>
      {isTranscribing && <WorkingLight className="mx-2 w-auto!" />}
      <div className="lit-edge rounded-2xl text-card-foreground shadow-raised">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <textarea
          ref={textRef}
          id={id}
          dir="auto"
          rows={2}
          maxLength={500}
          value={draft}
          placeholder={placeholder}
          readOnly={isTranscribing}
          aria-describedby={`${id}-message`}
          onChange={(event) => write(event.target.value)}
          onKeyDown={sendOnEnter}
          className="block field-sizing-content max-h-40 min-h-17 w-full resize-none bg-transparent px-4 pt-3.5 outline-none placeholder:text-muted-foreground max-lg:text-lg"
        />
        <div className="flex items-center justify-between p-2">
          <Button
            type="button"
            variant="ghost"
            className="px-3.5"
            disabled={isThinking || isTranscribing}
            onClick={() => {
              if (agent.canHear === false) {
                setTranscription("unavailable");
                return;
              }
              setTranscription("idle");
              recorder.start((recording) => void transcribe(recording));
            }}
          >
            <Mic aria-hidden />
            {t.voice.start}
          </Button>
          {agent.canHear && (
            <select
              aria-label={t.voice.language}
              title={t.voice.language}
              value={speaks}
              disabled={isThinking || isTranscribing}
              className={cn(quietSelect, "me-auto ms-1")}
              onChange={(event) => {
                const chosen = INPUTS.find((one) => one === event.target.value);
                if (chosen) changeVoice({ speaks: chosen });
              }}
            >
              {INPUTS.map((one) => (
                <option key={one} value={one}>
                  {t.voice.languages[one]}
                </option>
              ))}
            </select>
          )}
          {/* Two buttons, and not one that changes: a press on "Stop" would otherwise end on what has become "Send". */}
          {isThinking || isTranscribing ? (
            <Button
              key="stop"
              type="button"
              variant="outline"
              size="icon"
              aria-label={isTranscribing ? t.voice.stopTranscribing : t.agent.stop}
              title={isTranscribing ? t.voice.stopTranscribing : t.agent.stop}
              onClick={isTranscribing ? stopTranscribing : conversation.stop}
            >
              <Square aria-hidden className="fill-current" />
            </Button>
          ) : (
            <Button
              key="send"
              type="submit"
              size="icon"
              aria-label={t.agent.send}
              title={t.agent.send}
              className="disabled:bg-accent disabled:text-muted-foreground disabled:opacity-100"
              disabled={!draft.trim()}
            >
              <ArrowUp aria-hidden />
            </Button>
          )}
        </div>
      </div>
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
    <div
      data-lit
      className="lit-edge flex animate-arrive flex-col gap-3 rounded-2xl p-3 shadow-raised motion-reduce:animate-none"
    >
      <div className="flex min-h-13 items-center gap-3 px-1.5">
        <p role="alert" className="font-semibold">
          {isRecording ? t.voice.listening : t.voice.starting}
        </p>
        {isRecording && (
          <>
            <MicLevel stream={state.stream} />
            <span role="timer" aria-label={t.voice.elapsed} className="tabular-nums">
              {formatDuration(state.seconds)}
            </span>
          </>
        )}
      </div>
      <div className="flex gap-2 *:flex-1">
        <Button variant="outline" onClick={onDiscard}>
          <X aria-hidden />
          {t.voice.discard}
        </Button>
        {isRecording && (
          <Button ref={doneRef} onClick={onDone}>
            {t.voice.done}
            <Point icon={Check} />
          </Button>
        )}
      </div>
    </div>
  );
}
