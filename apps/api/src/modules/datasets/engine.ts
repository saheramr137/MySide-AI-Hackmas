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

/** For several plans at once: access is decided and the columns are read one time, for this moment only. Never keep it. */
export function examine({ dataset, policy, person }: Access): {
  profile: DatasetProfile;
  run: (plan: unknown) => Result;
} {
  const data = authorize(dataset, policy, person);
  const fields = readFields(data);
  const profile = describe(data, fields);
  return { profile, run: (plan) => execute(checkPlan(plan, profile), data, fields) };
}

/** What this person can ask about a dataset. The only description that a model may get. */
export const profileFor = (access: Access): DatasetProfile => examine(access).profile;

/**
 * Answers an untrusted plan, or throws a `DatasetError`. Access, types and the plan are decided again each
 * time, so an earlier profile or a stored plan gives nobody more than they have now.
 */
export const runPlan = (access: Access, plan: unknown): Result => examine(access).run(plan);
