# Product

MySide AI is a personal and team AI workspace that adapts to people's own data, responsibilities and
workflows, in any kind of work. A person describes what they want to know or how they want to work, by
voice or text. MySide answers from their own records, or turns the request into a structured view
configuration, tests it against the data, explains the risks, offers a safer alternative, and applies
it only if the person approves.

In a team, everyone works on the same records; only their view differs. **No line of work is the
default.** That is a decision of the project owner of 2026-12-31: nothing that a person sees or hears,
and nothing that the model is told, assumes one.

## Principles

- Changing a view never changes an order quantity or another person's configuration.
- Every change is rehearsed before it is applied, and can be cancelled.
- A view that would hide urgent work, or plan batches larger than the confirmed capacity, cannot be applied.
  Its effect is still shown, with a tested alternative when there is one. **This covers the shared orders and
  tasks.** Answers about a person's own data are calculated and explained, but no such rule is claimed for them.
- The model produces configuration data, never code. Unvalidated output is never rendered.
- A person's confirmed preferences are private to them.
- People, and the model acting for them, see only data they are authorized to see.

## Real accounts and the demonstration

- **MySide is for individuals and teams.** Where the server allows it, anyone can create an account without an
  invitation and works alone. Teams share an organization, which its owner invites people to.
- **A new personal account is empty and private.** It has no examples, people, orders or preferences that the
  person did not bring. Nobody becomes an owner or a team operator by registering.
- **A visitor's demonstration is separate, and says that it is made up.** It has a database of its own that is
  deleted after four hours. Its examples come from different kinds of work: expenses, freelance clients,
  campaigns, properties, recruitment, invoices, shipments and software issues. Shared orders and tasks show how a team
  uses the same records: an **owner** manages them, and a **team operator** completes them in batches.
- **Every answer is calculated** from the records, also in the demonstration.

## Fixtures

Defined in `packages/contracts/src/fixtures` and imported from `@myside/contracts/fixtures`.

- **Generic tasks:** Prepare notes (normal), Review proposal (urgent), Update tracker (normal).
- **Orders:** the clock is fixed at 4:40 PM. Sarah has four units due at 4:55 PM and John has ten
  due at 5:00 PM, so fourteen are open. Batches are filled with the earliest deadline first.

Some names in the code, the API and existing databases are older than these words, such as `trays` and `baker`.
They stay so that stored data and permissions keep working: [older names](contracts.md#older-names).

## Acceptance scenarios

Scenarios A1–A14 are referenced by ID in the task lists. Each scenario with orders starts from
the original fixture unless it says otherwise.

| ID  | Scenario                                                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | A capacity of six produces batches of six, six and two.                                                                                                                     |
| A2  | Completing the first of those batches makes Sarah 4/4 and John 2/10, with eight remaining.                                                                                  |
| A3  | Retrying the same completion action ID never repeats the mutation.                                                                                                          |
| A4  | A preview with full batches only shows twelve units and hides two that are due soon, so it cannot be applied.                                                               |
| A5  | Adding a thirty-minute deadline exception to A4 shows all fourteen.                                                                                                         |
| A6  | Preview and cancellation leave live order quantities unchanged.                                                                                                             |
| A7  | A capacity of five produces batches of five, five and four.                                                                                                                 |
| A8  | An approved configuration is saved only for its own user.                                                                                                                   |
| A9  | Responses for a team operator, and model inputs, never contain unauthorized financial data.                                                                                 |
| A10 | A change based on a stale version is rejected safely.                                                                                                                       |
| A11 | One renderer supports both tasks and orders. For tasks, a change switches the table to cards with urgent first; cancelling restores the original table and all three tasks. |
| A12 | Microphone denial, failed requests and unknown renderer components leave the interface usable.                                                                              |
| A13 | English, Arabic (right to left), light, dark, desktop and mobile all work.                                                                                                  |
| A14 | A confirmed batch capacity remains private to its user.                                                                                                                     |

The thirty-minute exception is a visibility rule: orders due within thirty minutes stay visible. It
does not predict how long the work takes.

Optional features wait until all fourteen scenarios pass.
