import { configApiRef, useApi } from '@backstage/core-plugin-api';

/**
 * Links into the Infrahub web interface, built from `infrahub.externalAddress`
 * (the address visitors use), on the given branch.
 */
export function useInfrahubLinks() {
  const config = useApi(configApiRef);
  const base = (
    config.getOptionalString('infrahub.externalAddress') ?? 'http://localhost:8000'
  ).replace(/\/$/, '');
  return {
    base,
    object: (kind: string, id: string, branch: string) =>
      `${base}/objects/${kind}/${id}?branch=${encodeURIComponent(branch)}`,
  };
}
