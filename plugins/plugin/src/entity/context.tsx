import { useEntity } from '@backstage/plugin-catalog-react';
import type { WidgetEnvironment } from '@checkstack/backstage-plugin-common';
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

import { entityRefFrom } from '../surfaces/useEntityLinks';

/**
 * The environment the Checkstack tab's picker selected. Cards inside the tab
 * follow it; a card placed elsewhere uses its own `environment` prop (default
 * `production`).
 */
const CheckstackEnvironmentContext = createContext<WidgetEnvironment | undefined>(
  undefined,
);

export const CheckstackEnvironmentProvider = CheckstackEnvironmentContext.Provider;

/** The environment of a card: the tab's picker, else the prop, else production. */
export function useCardEnvironment({
  environment,
}: {
  environment?: WidgetEnvironment;
}): WidgetEnvironment {
  return useContext(CheckstackEnvironmentContext) ?? environment ?? 'production';
}

/** The props every Checkstack entity card takes. */
export interface EntityCardProps {
  /**
   * The Backstage entity ref to show (`component:default/checkout-api`). Defaults
   * to the entity of the surrounding entity page.
   */
  entityRef?: string;
  /** The Checkstack environment to read; the tab's picker wins inside the tab. */
  environment?: WidgetEnvironment;
  /** The clock, for tests and screenshots. Defaults to `Date.now()`. */
  now?: number;
}

function EntityRefFromPage({ children }: { children: (entityRef: string) => ReactNode }) {
  const { entity } = useEntity();
  return (
    <>
      {children(
        entityRefFrom({
          kind: entity.kind,
          namespace: entity.metadata.namespace,
          name: entity.metadata.name,
        }),
      )}
    </>
  );
}

/** Resolve the card's entity ref: the prop, else the entity page's entity. */
export function WithEntityRef({
  entityRef,
  children,
}: {
  entityRef?: string;
  children: (entityRef: string) => ReactNode;
}) {
  if (entityRef) return <>{children(entityRef)}</>;
  return <EntityRefFromPage>{children}</EntityRefFromPage>;
}
