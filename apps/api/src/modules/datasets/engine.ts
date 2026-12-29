import { authorize, type Person, type Policy } from "./access.js";
import type { Dataset } from "./dataset.js";
import { execute } from "./execute.js";
import { checkPlan } from "./plan.js";
import { describe, readFields, type DatasetProfile } from "./profile.js";
import type { Result } from "./result.js";

/** Who asks, and about what. All three come from the server: never from a request, a plan or a model. */
export interface Access {
  dataset: Dataset;
  policy: Policy;
  person: Person;
}

/** What this person can ask about a dataset. The only description that a model may get. */
export function profileFor({ dataset, policy, person }: Access): DatasetProfile {
  const data = authorize(dataset, policy, person);
  return describe(data, readFields(data));
}

/**
 * Answers an untrusted plan, or throws a `DatasetError`. Access, types and the plan are decided again each
 * time, so an earlier profile or a stored plan gives nobody more than they have now.
 */
export function runPlan({ dataset, policy, person }: Access, plan: unknown): Result {
  const data = authorize(dataset, policy, person);
  const fields = readFields(data);
  return execute(checkPlan(plan, describe(data, fields)), data, fields);
}
