import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import {
  BACKSTAGE_LINK_API_BASE_PATH,
  BACKSTAGE_OAUTH_AUTHORIZATION_PATH,
  BACKSTAGE_OAUTH_DCR_REGISTRATION_PATH,
  BACKSTAGE_OAUTH_PKCE_METHOD,
  BACKSTAGE_OAUTH_REVOCATION_PATH,
  BACKSTAGE_OAUTH_SCOPES,
  BACKSTAGE_OAUTH_TOKEN_ENDPOINT_AUTH_METHOD,
  BACKSTAGE_OAUTH_TOKEN_PATH,
  BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE,
  EMBED_API_BASE_PATH,
  WIDGET_DATA_LIMITS,
  WIDGET_LAYOUT_SCHEMA_PATH,
  WIDGET_LAYOUT_SCHEMA_SHA256,
  acceptSuggestedLinkInputSchema,
  acceptSuggestedLinkOutputSchema,
  getLinkReviewEntryInputSchema,
  getLinkReviewEntryOutputSchema,
  linkReviewSchema,
  listWidgetsInputSchema,
  listWidgetsOutputSchema,
  rejectEntityLinkInputSchema,
  rejectEntityLinkOutputSchema,
  resolveEntityLinksInputSchema,
  resolveEntityLinksOutputSchema,
  resolveWidgetDataInputSchema,
  restoreEntityLinkInputSchema,
  restoreEntityLinkOutputSchema,
  widgetDataEnvelopeSchema,
  widgetDescriptorSchema,
} from '@checkstack/backstage-plugin-common';

import { CheckstackAdmin } from './checkstack-admin';
import { describeLive, liveEnv } from './env';
import { diffAgainstLive } from './schema-compare';

/**
 * The contract half of the drift guard: the zod schemas this plugin parses with,
 * and the constants it builds URLs from, compared with what the LIVE Checkstack
 * publishes (`api-docs.getEndpoint` for procedures, the OAuth discovery document
 * and the served widget layout schema). It fails the moment Checkstack changes a
 * procedure, a field, an enum, a bound or an OAuth endpoint the plugin uses.
 */

interface EndpointDoc {
  method: string;
  path: string;
  userType: string;
  inputSchema: unknown;
  outputSchema: unknown;
}

interface ProcedureContract {
  plugin: 'embed' | 'backstage';
  procedure: string;
  /** The plugin's request schema, or undefined for a procedure with no input. */
  input?: z.ZodType;
  output: z.ZodType;
  /** The base path the plugin calls (`<base>/<procedure>`). */
  basePath: string;
  /** Who Checkstack lets call it; the plugin calls it with a viewer's OAuth token. */
  userType: 'public' | 'authenticated' | 'user';
  /**
   * A field Checkstack 1.0.0-rc.12 added (the widget `scope`, the data `filter`).
   * Against a Checkstack that does not know it (rc.11) the plugin's schemas are
   * compared WITHOUT it, so the suite passes on both; once the live schema names
   * the field, the full schema must match exactly.
   */
  since?: {
    field: string;
    side: 'input' | 'output';
    legacyInput?: z.ZodType;
    legacyOutput?: z.ZodType;
  };
}

/** Every Checkstack procedure the plugin calls as the viewer. */
const PROCEDURES: ProcedureContract[] = [
  {
    plugin: 'embed',
    procedure: 'listWidgets',
    input: listWidgetsInputSchema,
    output: listWidgetsOutputSchema,
    basePath: EMBED_API_BASE_PATH,
    userType: 'public',
    since: {
      field: 'scope',
      side: 'output',
      legacyOutput: z
        .array(widgetDescriptorSchema.omit({ scope: true }))
        .max(WIDGET_DATA_LIMITS.maxArrayItems),
    },
  },
  {
    plugin: 'embed',
    procedure: 'resolveWidgetData',
    input: resolveWidgetDataInputSchema,
    output: widgetDataEnvelopeSchema,
    basePath: EMBED_API_BASE_PATH,
    userType: 'authenticated',
    since: {
      field: 'filter',
      side: 'input',
      legacyInput: resolveWidgetDataInputSchema.omit({ filter: true }),
    },
  },
  { plugin: 'embed', procedure: 'resolveEntityLinks', input: resolveEntityLinksInputSchema, output: resolveEntityLinksOutputSchema, basePath: EMBED_API_BASE_PATH, userType: 'public' },
  { plugin: 'backstage', procedure: 'listLinkReview', output: linkReviewSchema, basePath: BACKSTAGE_LINK_API_BASE_PATH, userType: 'user' },
  { plugin: 'backstage', procedure: 'acceptSuggestedLink', input: acceptSuggestedLinkInputSchema, output: acceptSuggestedLinkOutputSchema, basePath: BACKSTAGE_LINK_API_BASE_PATH, userType: 'user' },
  { plugin: 'backstage', procedure: 'rejectEntityLink', input: rejectEntityLinkInputSchema, output: rejectEntityLinkOutputSchema, basePath: BACKSTAGE_LINK_API_BASE_PATH, userType: 'user' },
  { plugin: 'backstage', procedure: 'restoreEntityLink', input: restoreEntityLinkInputSchema, output: restoreEntityLinkOutputSchema, basePath: BACKSTAGE_LINK_API_BASE_PATH, userType: 'user' },
  { plugin: 'backstage', procedure: 'getLinkReviewEntry', input: getLinkReviewEntryInputSchema, output: getLinkReviewEntryOutputSchema, basePath: BACKSTAGE_LINK_API_BASE_PATH, userType: 'user' },
];

describeLive('plugin contract against a live Checkstack', () => {
  const env = liveEnv;
  const admin = new CheckstackAdmin({ baseUrl: env.baseUrl });

  beforeAll(async () => {
    await admin.ensureAdmin({ email: env.adminEmail, password: env.adminPassword });
    await admin.enableOAuth();
  }, 60_000);

  describe.each(PROCEDURES)('$plugin.$procedure', ({ plugin, procedure, input, output, basePath, userType, since }) => {
    let doc: EndpointDoc;

    beforeAll(async () => {
      doc = await admin.call<EndpointDoc>({
        plugin: 'api-docs',
        procedure: 'getEndpoint',
        input: { plugin, procedure },
      });
    });

    it('is served at the path the plugin calls, for the caller the plugin is', () => {
      // The plugin calls `<base>/<procedure>`; Checkstack serves the same
      // procedure at `/rest/<plugin>/v1/<procedure>` and `/api/<plugin>/v1/...`.
      expect(basePath).toBe(`/api/${plugin}/v1`);
      expect(doc.path).toBe(`/rest/${plugin}/v1/${procedure}`);
      expect(doc.userType).toBe(userType);
    });

    /** Whether the live schema already names the rc.12 field of this procedure. */
    const hasSince = () =>
      since === undefined ||
      JSON.stringify(since.side === 'input' ? doc.inputSchema : doc.outputSchema).includes(
        `"${since.field}"`,
      );

    if (input) {
      it('accepts the request the plugin sends', () => {
        const schema = hasSince() ? input : (since?.legacyInput ?? input);
        expect(diffAgainstLive({ zodSchema: schema, io: 'input', live: doc.inputSchema })).toEqual([]);
      });
    } else {
      it('takes no input, like the plugin sends none', () => {
        expect(doc.inputSchema).toBeNull();
      });
    }

    it('returns the response the plugin parses', () => {
      const schema = hasSince() ? output : (since?.legacyOutput ?? output);
      expect(diffAgainstLive({ zodSchema: schema, io: 'output', live: doc.outputSchema })).toEqual([]);
    });
  });

  describe('widget layout schema', () => {
    it('is served byte-for-byte as vendored, at the pinned hash', async () => {
      const response = await fetch(`${env.baseUrl}${WIDGET_LAYOUT_SCHEMA_PATH}`);
      expect(response.status).toBe(200);
      const served = Buffer.from(await response.arrayBuffer());
      expect(createHash('sha256').update(served).digest('hex')).toBe(WIDGET_LAYOUT_SCHEMA_SHA256);
      const vendored = readFileSync(
        join(
          __dirname,
          '../../../common/src/generated/widget-layout.v1.schema.json',
        ),
      );
      expect(served.equals(vendored)).toBe(true);
    });
  });

  describe('OAuth discovery', () => {
    let metadata: {
      issuer: string;
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
      revocation_endpoint: string;
      scopes_supported: string[];
      code_challenge_methods_supported: string[];
      grant_types_supported: string[];
      token_endpoint_auth_methods_supported: string[];
    };

    beforeAll(async () => {
      const response = await fetch(
        `${env.baseUrl}/.well-known/oauth-authorization-server/api/auth`,
      );
      if (!response.ok) {
        throw new Error(`OAuth discovery answered HTTP ${response.status}`);
      }
      metadata = await response.json();
    });

    it('serves the endpoints at the paths the plugin uses', () => {
      expect(new URL(metadata.registration_endpoint).pathname).toBe(BACKSTAGE_OAUTH_DCR_REGISTRATION_PATH);
      expect(new URL(metadata.authorization_endpoint).pathname).toBe(BACKSTAGE_OAUTH_AUTHORIZATION_PATH);
      expect(new URL(metadata.token_endpoint).pathname).toBe(BACKSTAGE_OAUTH_TOKEN_PATH);
      expect(new URL(metadata.revocation_endpoint).pathname).toBe(BACKSTAGE_OAUTH_REVOCATION_PATH);
    });

    it('supports PKCE S256, refresh tokens and client_secret_basic', () => {
      expect(metadata.code_challenge_methods_supported).toContain(BACKSTAGE_OAUTH_PKCE_METHOD);
      expect(metadata.grant_types_supported).toEqual(
        expect.arrayContaining(['authorization_code', 'refresh_token']),
      );
      expect(metadata.token_endpoint_auth_methods_supported).toContain(
        BACKSTAGE_OAUTH_TOKEN_ENDPOINT_AUTH_METHOD,
      );
    });

    it('advertises every scope the plugin requests', () => {
      // `catalog.system.manage` is an access-rule scope, advertised per rule by
      // the DCR response rather than in `scopes_supported`; the live OAuth flow
      // in the integration suite proves it is granted.
      for (const scope of BACKSTAGE_OAUTH_SCOPES) {
        expect(metadata.scopes_supported).toContain(scope);
      }
      expect(BACKSTAGE_OAUTH_LINK_MANAGE_SCOPE).toBe('catalog.system.manage');
    });
  });
});
