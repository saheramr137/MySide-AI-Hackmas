import type { FocusContent, FocusItem } from "@myside/contracts";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, Pause, Pencil, Play, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n";
import { canBeChanged, ContentFields, isFilled } from "./content-fields";
import { plainText } from "./figures";
import { focusQuery, useChangeFocus, useForgetFocus } from "./queries";

interface KnownItemProps {
  item: FocusItem;
  /** Where things about several files stand together, each says which one it is about. */
  isEverywhere?: boolean;
  /** One sentence can have said several things. It stands beside the first of them. */
  isSaidAgain?: boolean;
}

const LASTING = ["goal", "flag", "watch"];

/** One thing that is remembered: what it says, where it holds, what it does, and everything that can be done with it. */
export function KnownItem({ item, isEverywhere = false, isSaidAgain = false }: KnownItemProps) {
  const { t, locale, formatNumber } = useI18n();
  const words = t.focus.known;
  const more = t.focus.memory;
  const [isChanging, setChanging] = useState(false);
  const forget = useForgetFocus(item.id);
  const change = useChangeFocus(item.id);
  const { content, dataset, watch, problem, version } = item;
  const text = item.text[locale];
  const plain = plainText(text);
  const unit = content.kind === "goal" || content.kind === "flag" ? content.unit : null;
  const follow = (wish: "on" | "paused" | "restart" | "stop") =>
    change.mutate({ version, watch: wish });
  return (
    <li className="flex flex-col gap-3 py-4 ps-4 pe-3 @lg:ps-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
          <p className="font-medium text-pretty">
            <bdi>{text}</bdi>
          </p>
          <p className="text-sm text-pretty text-muted-foreground">
            <bdi>{item.effect[locale]}</bdi>
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>
              {dataset === null ? (
                more.everywhere
              ) : isEverywhere ? (
                <Link
                  to={`/data/${dataset.id}`}
                  className="focus-ring rounded-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  <bdi>{dataset.title}</bdi>
                </Link>
              ) : (
                more.only
              )}
            </span>
            {unit && (
              <span>
                {more.unit}: <bdi>{unit}</bdi>
              </span>
            )}
            {watch && (
              <>
                <Badge tone={watch.state === "on" ? "safe" : "neutral"}>
                  {watch.state === "on" ? more.on : more.paused}
                </Badge>
                <span>{more.checked(formatNumber(watch.checkedVersion))}</span>
              </>
            )}
          </p>
          {watch?.isRestarted && <p className="text-sm text-muted-foreground">{more.restarted}</p>}
          {item.said && !isSaidAgain && (
            <p className="text-sm wrap-anywhere text-muted-foreground">
              {words.said(`\u2068${item.said}\u2069`)}
            </p>
          )}
          {problem && (
            <p className="flex items-start gap-1.5 text-sm text-urgent">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              {words.problems[problem]}
            </p>
          )}
        </div>
        {!isChanging && (
          <div className="flex gap-1">
            {canBeChanged(content) && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={words.changeThis(plain)}
                title={words.change}
                onClick={() => setChanging(true)}
              >
                <Pencil aria-hidden />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={words.forgetThis(plain)}
              title={words.forget}
              disabled={forget.isPending}
              onClick={() => forget.mutate()}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {content.kind === "situation" && dataset && !isChanging && !problem && (
        <Button asChild variant="outline" className="w-fit">
          <Link to={`/data/${dataset.id}?now=${encodeURIComponent(item.id)}`}>
            <Play aria-hidden />
            {t.focus.situation.use}
          </Link>
        </Button>
      )}
      {LASTING.includes(content.kind) && !isChanging && !problem && (
        <div className="flex flex-wrap gap-2">
          {watch === null ? (
            <Small icon={Play} disabled={change.isPending} onClick={() => follow("on")}>
              {more.watch}
            </Small>
          ) : (
            <>
              {watch.state === "on" ? (
                <Small icon={Pause} disabled={change.isPending} onClick={() => follow("paused")}>
                  {more.pause}
                </Small>
              ) : (
                <Small icon={Play} disabled={change.isPending} onClick={() => follow("on")}>
                  {more.resume}
                </Small>
              )}
              {watch.earlierVersion !== null && (
                <Small icon={Undo2} disabled={change.isPending} onClick={() => follow("restart")}>
                  {more.restart}
                </Small>
              )}
              <Small
                icon={Trash2}
                title={more.stopHelp}
                disabled={change.isPending}
                onClick={() => follow("stop")}
              >
                {more.stop}
              </Small>
            </>
          )}
        </div>
      )}
      {isChanging && <ChangeForm item={item} onDone={() => setChanging(false)} />}
      {(forget.isError || change.isError) && <Failed />}
    </li>
  );
}

function Small({
  icon: Icon,
  children,
  ...props
}: {
  icon: typeof Play;
  title?: string;
  disabled: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button variant="outline" {...props}>
      <Icon aria-hidden />
      {children}
    </Button>
  );
}

export const Failed = () => {
  const { t } = useI18n();
  return (
    <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {t.focus.known.failed}
    </p>
  );
};

/** Changes one thing by hand. What can be chosen are the columns of the same data. */
export function ChangeForm({ item, onDone }: { item: FocusItem; onDone: () => void }) {
  const { t, locale } = useI18n();
  const words = t.focus.known;
  const id = useId();
  const [content, setContent] = useState<FocusContent>(item.content);
  const change = useChangeFocus(item.id);
  const focus = useQuery({
    ...focusQuery(item.dataset?.id ?? ""),
    enabled: item.dataset !== null,
  });
  return (
    <form
      aria-label={words.changeThis(plainText(item.text[locale]))}
      id={id}
      className="flex flex-wrap items-end gap-3 rounded-lg bg-subtle p-3.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (isFilled(content))
          change.mutate({ version: item.version, content }, { onSuccess: onDone });
      }}
    >
      <ContentFields content={content} options={focus.data?.options} onChange={setContent} />
      <div className="flex gap-2">
        <Button type="submit" disabled={change.isPending || !isFilled(content)}>
          {words.save}
        </Button>
        <Button type="button" variant="outline" disabled={change.isPending} onClick={onDone}>
          {words.cancel}
        </Button>
      </div>
      {change.isError && <Failed />}
    </form>
  );
}
