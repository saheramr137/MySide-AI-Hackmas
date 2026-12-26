# Product

MySide is a personal AI workspace agent. An employee describes how they want to work, by voice or
text. MySide turns that into a structured view configuration, tests it against shared data, explains
the risks, offers a safer alternative, and applies it only if the employee approves.

Everyone works on the same records; only their view differs. The platform is generic, and the bakery
is its main demonstration.

## Principles

- Changing a view never changes an order quantity or another person's configuration.
- Every change is rehearsed before it is applied, and can be cancelled.
- A view that would hide urgent work, or plan trays larger than the confirmed oven, cannot be applied. Its
  effect is still shown, with a tested alternative when there is one.
- The model produces configuration data, never code. Unvalidated output is never rendered.
- A person's confirmed preferences are private to them.
- People, and the model acting for them, see only data they are authorized to see.

## Demonstration: family bakery

An **owner** manages customer orders, payments and pickup times. A **baker** works with oven
capacity, trays and completion actions. Both use the same orders.

## Fixtures

Defined in `packages/contracts/src/fixtures` and imported from `@myside/contracts/fixtures`.

- **Generic tasks:** Prepare notes (normal), Review proposal (urgent), Update tracker (normal).
- **Bakery:** the clock is fixed at 4:40 PM. Sarah has four cookies due at 4:55 PM and John has ten
  due at 5:00 PM, so fourteen are open. Allocation is earliest pickup first.

## Acceptance scenarios

Scenarios A1–A14 are referenced by ID in the task lists. Each bakery scenario starts from
the original fixture unless it says otherwise.

| ID  | Scenario                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Oven capacity six produces trays of six, six and two.                                                                                                                            |
| A2  | Completing the first of those trays makes Sarah 4/4 and John 2/10, with eight remaining.                                                                                         |
| A3  | Retrying the same completion action ID never repeats the mutation.                                                                                                               |
| A4  | A full-trays-only preview shows twelve cookies and hides two that are due soon, so it cannot be applied.                                                                         |
| A5  | Adding a thirty-minute pickup exception to A4 shows all fourteen.                                                                                                                |
| A6  | Preview and cancellation leave live order quantities unchanged.                                                                                                                  |
| A7  | Oven capacity five produces trays of five, five and four.                                                                                                                        |
| A8  | An approved configuration is saved only for its own user.                                                                                                                        |
| A9  | Baker responses and model inputs never contain unauthorized financial data.                                                                                                      |
| A10 | A change based on a stale version is rejected safely.                                                                                                                            |
| A11 | One renderer supports both tasks and bakery data. For tasks, a change switches the table to cards with urgent first; cancelling restores the original table and all three tasks. |
| A12 | Microphone denial, failed requests and unknown renderer components leave the interface usable.                                                                                   |
| A13 | English, Arabic (right to left), light, dark, desktop and mobile all work.                                                                                                       |
| A14 | Confirmed oven preferences remain private to their user.                                                                                                                         |

The thirty-minute exception is a visibility rule: orders due within thirty minutes stay visible. It
does not predict baking time.

Optional features wait until all fourteen scenarios pass.
