import { z } from "zod";
import { LocaleSchema, VersionSchema } from "./primitives.js";
import { TrayCapacitySchema } from "./trays.js";

export const PermissionSchema = z.enum([
  /** The shared records of the team: the orders, the tasks, and the views of them. */
  "orders.read",
  "trays.complete",
  "finance.read",
  "demo.reset",
  /** Bringing in orders from the connected file service, and sending reports. Only an owner with a real account has it. */
  "orders.exchange",
  /** Bringing in data of one's own. It says nothing about anybody else's data. */
  "datasets.import",
  /** Giving every team operator, the role "baker", what is not personal in one's own data. */
  "datasets.share",
]);
export type Permission = z.infer<typeof PermissionSchema>;

/**
 * GET /api/me. Tells the interface what to offer. The server decides permissions from its own session
 * on every request and never trusts these values when they come back.
 */
export const MeResponseSchema = z.strictObject({
  user: z.strictObject({ id: z.string().min(1), name: z.string().min(1) }),
  /**
   * "personal": somebody who works with data of their own, and has no part in the shared records. "baker" is a team operator, who
   * plans and completes shared work. Accounts and invitations have this name of the role, so it stays. Nobody sees it.
   */
  role: z.enum(["owner", "baker", "personal"]),
  permissions: z.array(PermissionSchema),
  /** Only in a visitor's demonstration, which has records of its own and ends at this time. */
  demo: z.strictObject({ expiresAt: z.iso.datetime() }).optional(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/**
 * GET /api/session/options. Demo accounts that can be used without a password. The list is empty, and
 * POST /api/session answers NOT_FOUND, unless the server is reachable only from its own machine.
 */
export const SignInOptionsSchema = z.strictObject({
  /** Whether real people can sign in, by opening /api/session/sign-in. */
  workos: z.boolean(),
  /** Whether there is a page to register on, at /api/session/sign-up. Alone, it is for people whom the organization has invited. */
  signUp: z.literal(true).optional(),
  /** Anyone can register, without an invitation, and gets an empty workspace that only they can enter. */
  openSignUp: z.literal(true).optional(),
  /** Whether anyone can try the app in a workspace of their own, with POST /api/demo/start. */
  visitorDemo: z.boolean(),
  demoUsers: z.array(
    z.strictObject({
      id: z.string().min(1),
      name: z.string().min(1),
      role: z.enum(["owner", "baker"]),
    }),
  ),
});
export type SignInOptions = z.infer<typeof SignInOptionsSchema>;

/** POST /api/session starts a demo session and answers with `MeResponse`. DELETE ends it. */
export const DemoSignInRequestSchema = z.strictObject({ userId: z.string().min(1) });
export type DemoSignInRequest = z.infer<typeof DemoSignInRequestSchema>;

/** Values the person has confirmed. Null means not set. */
export const PreferencesSchema = z.strictObject({
  /** How many units fit in one batch. */
  ovenCapacity: TrayCapacitySchema.nullable(),
  locale: LocaleSchema.nullable(),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

/** GET and PATCH /api/preferences. Always the signed-in person's own; there is no user parameter. */
export const PreferencesResponseSchema = z.strictObject({
  version: VersionSchema,
  preferences: PreferencesSchema,
});
export type PreferencesResponse = z.infer<typeof PreferencesResponseSchema>;

export const UpdatePreferencesRequestSchema = z.strictObject({
  expectedVersion: VersionSchema,
  changes: PreferencesSchema.partial().refine((changes) => Object.keys(changes).length > 0, {
    message: "at least one change is required",
  }),
});
export type UpdatePreferencesRequest = z.infer<typeof UpdatePreferencesRequestSchema>;
