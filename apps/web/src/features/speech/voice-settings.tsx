import type { SpokenLocale } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { useId, type ReactNode } from "react";
import { select } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/i18n";
import { changeVoice, SPOKEN, useVoicePreferences } from "./preferences";
import { useDeviceVoices, voicesFor, voicesQuery } from "./voices";

/** How MySide may sound, on this device. Everything is as quiet as it can be until somebody changes it. */
export function VoiceSettings() {
  const { t } = useI18n();
  const words = t.speech.settings;
  const { muted, automatic, language } = useVoicePreferences();
  const { data: server } = useQuery(voicesQuery);
  const hasProvider = server && SPOKEN.some((locale) => server[locale].length > 0);
  return (
    <section aria-labelledby="voice" className="flex flex-col gap-5">
      <div>
        <h2 id="voice" className="heading-section">
          {words.title}
        </h2>
        <p className="text-sm text-pretty text-muted-foreground">{words.hint}</p>
      </div>
      <Switch
        label={words.sound}
        hint={words.soundHint}
        checked={!muted}
        onChange={(isOn) => changeVoice({ muted: !isOn })}
      />
      <Switch
        label={words.automatic}
        hint={words.automaticHint}
        checked={automatic}
        disabled={muted}
        onChange={(isOn) => changeVoice({ automatic: isOn })}
      />
      <div className="grid gap-4 @lg:grid-cols-3">
        <Choice
          label={words.language}
          value={language ?? ""}
          onChoose={(value) =>
            changeVoice({ language: SPOKEN.find((one) => one === value) ?? null })
          }
        >
          <option value="">{words.asPage}</option>
          {SPOKEN.map((one) => (
            <option key={one} value={one}>
              {words.languages[one]}
            </option>
          ))}
        </Choice>
        {SPOKEN.map((locale) => (
          <VoiceChoice key={locale} locale={locale} />
        ))}
      </div>
      {server && (
        <p className="text-sm text-pretty text-muted-foreground">
          <span className="font-medium text-foreground">{words.provider}: </span>
          {hasProvider ? words.providerOn : words.providerOff}
        </p>
      )}
    </section>
  );
}

function VoiceChoice({ locale }: { locale: SpokenLocale }) {
  const { t } = useI18n();
  const words = t.speech.settings;
  const { voices: chosen } = useVoicePreferences();
  const { data: server } = useQuery(voicesQuery);
  const device = useDeviceVoices();
  const voices = voicesFor(locale, server, device ?? []);
  const wanted = chosen[locale];
  const groups = (["deepgram", "gemini", "device"] as const).map((from) => ({
    from,
    list: voices.filter((voice) =>
      voice.where === "device" ? from === "device" : voice.provider === from,
    ),
  }));
  return (
    <Choice
      label={words.voice[locale]}
      // One that is not there any more is not shown as if it were.
      value={voices.some(({ id }) => id === wanted) ? (wanted ?? "") : ""}
      disabled={voices.length === 0}
      onChoose={(id) => {
        const next = Object.entries({ ...chosen, [locale]: id }).filter(([, one]) => one !== "");
        changeVoice({ voices: Object.fromEntries(next) });
      }}
    >
      <option value="">{device && voices.length === 0 ? words.none : words.best}</option>
      {groups.map(
        ({ from, list }) =>
          list.length > 0 && (
            <optgroup
              key={from}
              label={from === "device" ? words.onDevice : words.byProvider[from]}
            >
              {list.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </optgroup>
          ),
      )}
    </Choice>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  disabled?: boolean;
  onChoose: (value: string) => void;
  children: ReactNode;
}

function Choice({ label, value, disabled = false, onChoose, children }: ChoiceProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        className={select}
        onChange={(event) => onChoose(event.target.value)}
      >
        {children}
      </select>
    </div>
  );
}
