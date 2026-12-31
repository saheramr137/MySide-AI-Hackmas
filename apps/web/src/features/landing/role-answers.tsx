import type { ReactElement } from "react";
import { useI18n } from "@/i18n/i18n";
import type { Role } from "@/i18n/landing";
import {
  candidates,
  channels,
  flats,
  invoices,
  openIssues,
  running,
  STAGES,
  total,
  underWay,
  unpaidByClient,
  waiting,
} from "./role-data";
import { useWords } from "./words";

/** An amount as the product writes one: every digit, then its currency. */
function Money({ value, currency }: { value: string; currency?: string }) {
  const { formatDecimal } = useI18n();
  return (
    <bdi className="tabular-nums">
      {formatDecimal(value, true)}
      {currency && <small> {currency}</small>}
    </bdi>
  );
}

/** How long a mark is, as a share of the longest. */
const share = (value: number, most: number) => `${String(Math.round((value / most) * 1000) / 10)}%`;

function Numbers() {
  const { formatNumber } = useI18n();
  const words = useWords().roles.answers;
  const clients = unpaidByClient();
  const most = Number(clients[0]?.amount);
  return (
    <>
      <p className="answer-figure">
        <span>{words.total}</span>
        <strong>
          <Money
            value={total(invoices.unpaid.map(({ amount }) => amount))}
            currency={invoices.currency}
          />
        </strong>
      </p>
      <dl className="answer-bars">
        {clients.map(({ client, invoices: ids, amount }) => (
          <div key={client}>
            <dt>
              <bdi>{client}</bdi>
              <small>{words.invoices(formatNumber(ids.length))}</small>
            </dt>
            <dd>
              <span
                aria-hidden
                className="mark"
                style={{ inlineSize: share(Number(amount), most) }}
              />
              <Money value={amount} />
            </dd>
          </div>
        ))}
      </dl>
      <p className="answer-note">{words.noAmount}</p>
    </>
  );
}

function People() {
  const { formatNumber } = useI18n();
  const words = useWords().roles.answers;
  return (
    <ul className="answer-stages">
      {STAGES.map((stage) => {
        const here = candidates.filter((candidate) => candidate.stage === stage);
        return (
          <li key={stage}>
            <strong>{formatNumber(here.length)}</strong>
            <span>{words.stages[stage]}</span>
            <span aria-hidden className="people">
              {here.map(({ name }) => (
                <i key={name}>{name.slice(-2)}</i>
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Code() {
  const { formatDay } = useI18n();
  const { comma, roles } = useWords();
  const words = roles.answers;
  return (
    <ul className="answer-list">
      {openIssues.map(({ key, component, severity, opened }) => (
        <li key={key} data-strong={severity === "high"}>
          <span aria-hidden className="severity" data-of={severity}>
            <i />
            <i />
            <i />
          </span>
          <bdi className="tabular-nums">{key}</bdi>
          <span>
            <bdi>{component}</bdi>
            {comma}
            {words.severity[severity]}
          </span>
          <small>{words.since(formatDay(opened))}</small>
        </li>
      ))}
    </ul>
  );
}

const DAY = 86_400_000;
const FIRST = Date.parse("2026-09-01");
const LAST = Date.parse("2027-01-01");

function Decisions() {
  const { formatDay, formatNumber, formatDecimal } = useI18n();
  const { comma, roles } = useWords();
  const words = roles.answers;
  return (
    <>
      <div aria-hidden className="answer-months">
        {["2026-09", "2026-10", "2026-11", "2026-12"].map((month) => (
          <span key={month}>{formatDay(month).replace(/\s*[\d٠-٩]+$/, "")}</span>
        ))}
      </div>
      <ul className="answer-runs">
        {running.map(({ name, client, fee, hours, started }) => (
          <li key={name}>
            <span
              aria-hidden
              className="run"
              style={{ marginInlineStart: share(Date.parse(started) - FIRST, LAST - FIRST + DAY) }}
            />
            <strong>
              <bdi>{name}</bdi>
            </strong>
            <span>
              <bdi>{client}</bdi>
              {comma}
              {words.since(formatDay(started))}
            </span>
            <span className="tabular-nums">{words.hours(formatNumber(hours))}</span>
            <span data-missing={fee === null}>
              {fee === null ? words.noFee : <bdi>{formatDecimal(fee, true)} EGP</bdi>}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Audiences() {
  const words = useWords().roles.answers;
  const costs = channels.map(({ name, spend, leads }) => ({
    name,
    cost: leads ? spend / leads : null,
    why: leads === null ? words.leadsMissing : words.noLeads,
  }));
  const most = Math.max(...costs.map(({ cost }) => cost ?? 0));
  return (
    <dl className="answer-columns">
      {costs.map(({ name, cost, why }) => (
        <div key={name} data-missing={cost === null}>
          <dt>
            <bdi>{name}</bdi>
          </dt>
          <dd>
            {cost === null ? (
              <small>{why}</small>
            ) : (
              <>
                <strong>
                  <Money value={cost.toFixed(2)} />
                </strong>
                <small>
                  EGP
                  <span className="sr-only"> {words.perLead}</span>
                </small>
              </>
            )}
            <span aria-hidden className="track">
              <span className="mark" style={{ blockSize: share(cost ?? 0, most) }} />
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Movement() {
  const { formatDay } = useI18n();
  const { comma, roles } = useWords();
  const words = roles.answers;
  return (
    <ul className="answer-routes">
      {underWay.map(({ id, to, carrier, sent }) => (
        <li key={id}>
          <strong>
            <bdi>{to}</bdi>
          </strong>
          <span aria-hidden className="route" />
          <span>
            <bdi>{id}</bdi>
            {comma}
            <bdi>{carrier}</bdi>
          </span>
          <small>{words.sent(formatDay(sent))}</small>
        </li>
      ))}
    </ul>
  );
}

function Places() {
  const { formatNumber } = useI18n();
  const words = useWords().roles.answers;
  return (
    <div className="answer-places">
      <p className="answer-count">{formatNumber(flats.length)}</p>
      <ul>
        {flats.map(({ id, price, isFurnished }) => (
          <li key={id}>
            <span>
              <bdi>{id}</bdi>
            </span>
            <strong>
              <Money value={price} currency="EGP" />
            </strong>
            <span>{words.rooms}</span>
            <span>{isFurnished ? words.furnished : words.unfurnished}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Outcomes() {
  const words = useWords().roles.answers;
  const all = total(waiting.map(({ fee }) => fee));
  return (
    <>
      <p className="answer-figure" data-large>
        <span>{words.waiting}</span>
        <strong>
          <Money value={all} currency="EGP" />
        </strong>
      </p>
      <ul className="answer-parts">
        {waiting.map(({ name, client, fee }) => (
          <li key={name} style={{ flexGrow: Number(fee) }}>
            <span aria-hidden className="mark" />
            <strong>
              <bdi>{name}</bdi>
            </strong>
            <span>
              <bdi>{client}</bdi>
            </span>
            <Money value={fee} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** One answer for each role, in the form that suits what it asks. */
export const ANSWERS: Record<Role, () => ReactElement> = {
  accountant: Numbers,
  recruiter: People,
  developer: Code,
  manager: Decisions,
  marketer: Audiences,
  operations: Movement,
  property: Places,
  owner: Outcomes,
};
