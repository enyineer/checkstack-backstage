import { z } from 'zod';

import { callOrpc } from './orpc-transport';

/**
 * The viewer's own Checkstack profile, read AS the viewer.
 *
 * The personal connection page must name the connected person ("Connected as
 * Jane Doe"), not their raw Checkstack user id. The OAuth `openid` id_token
 * carries only a `sub`, so the Backstage backend calls Checkstack's own
 * `auth.getCurrentUserProfile` procedure with the viewer's token (a
 * `userType: "user"` read that needs no extra scope) and uses its name/email.
 * A failure here is non-fatal: the caller falls back to the id_token claims.
 */

/** The subset of `auth.getCurrentUserProfile` the connection page shows. */
export const checkstackProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  email: z.string(),
});
export type CheckstackProfile = z.infer<typeof checkstackProfileSchema>;

/** Read the viewer's profile from Checkstack, or `undefined` on any failure. */
export async function fetchCurrentUserProfile({
  fetchImpl,
  baseUrl,
  accessToken,
}: {
  fetchImpl: typeof fetch;
  baseUrl: string;
  accessToken: string;
}): Promise<CheckstackProfile | undefined> {
  try {
    return await callOrpc({
      fetchImpl,
      url: `${baseUrl.replace(/\/$/, '')}/api/auth/getCurrentUserProfile`,
      accessToken,
      input: {},
      schema: checkstackProfileSchema,
      procedure: 'auth.getCurrentUserProfile',
    });
  } catch {
    return undefined;
  }
}
