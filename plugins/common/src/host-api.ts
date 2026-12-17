import { z } from 'zod';

/**
 * The HTTP surface of the Backstage backend plugin, shared by the frontend
 * plugin (which calls it) and the backend plugin (which serves it). It is
 * deliberately NOT the Checkstack contract: it is the Backstage-side glue that
 * keeps per-user tokens server-side and exposes the setup-check and connection
 * state the surfaces render.
 */

/** The base path of the backend plugin's routes on the Backstage backend. */
export const HOST_API_BASE_PATH = '/api/checkstack';

/** One row of the setup checker. */
export const setupCheckItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  status: z.enum(['ok', 'warning', 'error']),
  detail: z.string(),
  action: z.enum(['choose-locations', 'map-teams', 'connect']).optional(),
});
export type SetupCheckItem = z.infer<typeof setupCheckItemSchema>;

/** How the Backstage backend registered itself with Checkstack. */
export const setupRegistrationSchema = z.object({
  method: z.enum(['dynamic_client_registration', 'static']),
  clientId: z.string().min(1),
});
export type SetupRegistration = z.infer<typeof setupRegistrationSchema>;

/** The setup-check response: everything the setup checker page renders. */
export const setupCheckResultSchema = z.object({
  reachable: z.boolean(),
  baseUrl: z.string(),
  version: z.string().optional(),
  registration: setupRegistrationSchema.optional(),
  items: z.array(setupCheckItemSchema),
  install: z.object({
    app: z.string(),
    backend: z.string(),
    config: z.string(),
  }),
});
export type SetupCheckResult = z.infer<typeof setupCheckResultSchema>;

/** How a Backstage user's Checkstack connection was established. */
export const connectionMethodSchema = z.enum([
  'connect',
  'same-sso',
  'directory-key',
]);
export type ConnectionMethod = z.infer<typeof connectionMethodSchema>;

/** The personal connection state (v7). */
export const connectionStateSchema = z.object({
  connected: z.boolean(),
  userRef: z.string().optional(),
  checkstackUser: z
    .object({
      id: z.string().min(1),
      name: z.string().min(1),
      email: z.string().optional(),
    })
    .optional(),
  method: connectionMethodSchema.optional(),
  connectedAt: z.iso.datetime().optional(),
  notificationsEnabled: z.boolean().optional(),
  /**
   * Whether the stored Checkstack token carries a write scope strong enough to
   * manage systems (the link review's Link / Reject / Restore). Read-only
   * connections report `false`, and the surfaces HIDE the actions rather than
   * offering a button that would be denied.
   */
  canManage: z.boolean().optional(),
  /**
   * Whether the stored Checkstack token carries the rules the scaffolder actions
   * need. `false` until the viewer reconnects after `checkstack.allowScaffolderActions`
   * was turned on; absent when the option is off.
   */
  canScaffold: z.boolean().optional(),
});
export type ConnectionState = z.infer<typeof connectionStateSchema>;

/** The connect flow start response: where to send the pop-up. */
export const connectStartResultSchema = z.object({
  authorizationUrl: z.string().min(1),
});
export type ConnectStartResult = z.infer<typeof connectStartResultSchema>;

/** The disconnect response. */
export const disconnectResultSchema = z.object({
  disconnected: z.boolean(),
});
export type DisconnectResult = z.infer<typeof disconnectResultSchema>;
