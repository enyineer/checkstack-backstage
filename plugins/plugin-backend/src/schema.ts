import type { Knex } from 'knex';

/**
 * The tables the Checkstack backend plugin owns, in Backstage's shared database.
 *
 * Everything that must survive a pod restart or be visible to another pod lives
 * here: the DCR-registered client credentials, the per-user encrypted tokens,
 * the single-use OAuth `state` values and the per-user refresh leases. Nothing
 * is kept in pod memory, so N backend instances behave as one.
 */

export const CLIENT_TABLE = 'checkstack_oauth_clients';
export const TOKEN_TABLE = 'checkstack_oauth_tokens';
export const STATE_TABLE = 'checkstack_oauth_states';
export const LOCK_TABLE = 'checkstack_oauth_refresh_locks';

/** Create the plugin's tables if they do not exist yet. */
export async function migrate({ knex }: { knex: Knex }): Promise<void> {
  if (!(await knex.schema.hasTable(CLIENT_TABLE))) {
    await knex.schema.createTable(CLIENT_TABLE, table => {
      table.string('base_url', 2048).primary();
      table.string('client_id', 512).notNullable();
      table.text('encrypted_client_secret').notNullable();
      table.string('registration_method', 64).notNullable();
      table.timestamp('created_at', { useTz: true }).notNullable();
    });
  }
  if (!(await knex.schema.hasTable(TOKEN_TABLE))) {
    await knex.schema.createTable(TOKEN_TABLE, table => {
      table.string('id', 512).primary();
      table.string('user_entity_ref', 512).notNullable();
      table.string('base_url', 2048).notNullable();
      table.string('client_id', 512).notNullable();
      table.text('encrypted_refresh_token').notNullable();
      table.text('encrypted_access_token').nullable();
      table.bigInteger('access_token_expires_at').nullable();
      table.text('scopes').notNullable();
      table.string('checkstack_user_id', 512).nullable();
      table.string('checkstack_user_name', 512).nullable();
      table.string('checkstack_user_email', 512).nullable();
      table.timestamp('created_at', { useTz: true }).notNullable();
      table.timestamp('updated_at', { useTz: true }).notNullable();
    });
  }
  if (!(await knex.schema.hasTable(STATE_TABLE))) {
    await knex.schema.createTable(STATE_TABLE, table => {
      table.string('state', 256).primary();
      table.string('user_entity_ref', 512).notNullable();
      table.string('base_url', 2048).notNullable();
      table.text('code_verifier').notNullable();
      table.string('redirect_uri', 2048).notNullable();
      table.timestamp('created_at', { useTz: true }).notNullable();
      table.timestamp('consumed_at', { useTz: true }).nullable();
    });
  }
  if (!(await knex.schema.hasTable(LOCK_TABLE))) {
    await knex.schema.createTable(LOCK_TABLE, table => {
      table.string('lock_key', 512).primary();
      table.string('owner', 256).notNullable();
      table.bigInteger('locked_until').notNullable();
    });
  }
  await addColumn({
    knex,
    table: CLIENT_TABLE,
    column: 'registered_scopes',
    add: table => {
      table.text('registered_scopes').nullable();
    },
  });
}

/**
 * Add a column a later version introduced. Several replicas may start at once,
 * so losing the race to another one is fine as long as the column is there.
 */
async function addColumn({
  knex,
  table,
  column,
  add,
}: {
  knex: Knex;
  table: string;
  column: string;
  add: (builder: Knex.CreateTableBuilder) => void;
}): Promise<void> {
  if (await knex.schema.hasColumn(table, column)) return;
  try {
    await knex.schema.alterTable(table, add);
  } catch (error) {
    if (!(await knex.schema.hasColumn(table, column))) throw error;
  }
}

/** The composite token-store key of one user's connection. */
export function tokenKey({
  userEntityRef,
  baseUrl,
  clientId,
}: {
  userEntityRef: string;
  baseUrl: string;
  clientId: string;
}): string {
  return `${userEntityRef}|${baseUrl}|${clientId}`;
}
