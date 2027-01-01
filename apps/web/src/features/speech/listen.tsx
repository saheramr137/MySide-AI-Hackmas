import { AudioLines, Cloud, MonitorSpeaker, Square, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { WorkingLight } from "@/components/working-light";
import { useI18n } from "@/i18n/i18n";
import { changeVoice } from "./preferences";
import { useIsRecording, type Listening } from "./use-listen";
import type { Voice } from "./voices";

/** Hear it, or stop. It is one button all along, so whoever uses the keyboard stays where they are. */
export function ListenButton({ listening }: { listening: Listening }) {
  const { t } = useI18n();
  const { state, isMuted, start, stop } = listening;
  const isRecording = useIsRecording();
  const words = t.speech;
  if (isMuted) {
    return (
      <Button variant="outline" title={words.unmute} onClick={() => changeVoice({ muted: false })}>
        <VolumeX aria-hidden />
        {words.muted}
        <span className="sr-only">. {words.unmute}</span>
      </Button>
    );
  }
  const isBusy = state.phase === "preparing" || state.phase === "speaking";
  return (
    <Button variant="outline" disabled={isRecording} onClick={isBusy ? stop : () => start()}>
      {isBusy ? (
        <Square aria-hidden className="fill-current" />
      ) : (
        <Volume2 aria-hidden className="rtl:-scale-x-100" />
      )}
      {isBusy ? words.stop : words.listen}
    </Button>
  );
}

/** What is happening to the sound, whose voice it is, and the words for reading along. Nothing while nobody listens. */
export function Spoken({ listening }: { listening: Listening }) {
  const { t } = useI18n();
  const { state, stop } = listening;
  const words = t.speech;
  switch (state.phase) {
    case "idle":
      return null;
    case "preparing":
      return (
        <div className="flex flex-col gap-2.5">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {words.preparing}
          </p>
          <WorkingLight className="w-full" />
        </div>
      );
    case "silent": {
      const { reason, locale } = state;
      const why =
        reason === "no_voice" || reason === "no_own_voice"
          ? words.silent[reason][locale]
          : words.silent[reason];
      return (
        <div aria-live="polite">
          <Notice icon={VolumeX} title={why} />
        </div>
      );
    }
    default: {
      const isSpeaking = state.phase === "speaking";
      return (
        <div
          data-lit={isSpeaking || undefined}
          className="lit-edge flex gap-3 rounded-xl py-3.5 ps-4 pe-2 text-card-foreground"
        >
          <AudioLines
            aria-hidden
            className={`mt-0.5 size-5 shrink-0 ${isSpeaking ? "text-primary motion-safe:animate-pulse" : "text-muted-foreground"}`}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <p aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold">{isSpeaking ? words.speaking : words.spoken}</span>
              <Source voice={state.voice} />
            </p>
            <p
              lang={state.locale}
              dir={state.locale === "en" ? "ltr" : "rtl"}
              className="text-start text-pretty"
            >
              {state.words}
            </p>
          </div>
          {!isSpeaking && (
            <Button variant="ghost" size="icon" aria-label={words.close} onClick={stop}>
              <X aria-hidden />
            </Button>
          )}
        </div>
      );
    }
  }
}

/** Whether the voice is on this device or somebody else's is never left open. */
function Source({ voice }: { voice: Voice }) {
  const { t } = useI18n();
  const Icon = voice.where === "device" ? MonitorSpeaker : Cloud;
  const by = t.speech.by[voice.where === "device" ? "device" : voice.provider];
  return (
    <span className="flex items-center gap-1.5 text-muted-foreground">
      <Icon aria-hidden className="size-4 shrink-0" />
      <bdi>{by(voice.name)}</bdi>
    </span>
  );
}
