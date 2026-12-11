import { useEffect, useState } from 'react';
import { useInfrahubRequest } from '../components/useInfrahubRequest';
import {
  FABRIC_LINK_IDS_QUERY,
  FabricLinkIdsResult,
  LINKS_QUERY,
  LinksResult,
  RACK_SERVERS_QUERY,
  RackServersResult,
  batches,
  fabricLinkIds,
  serverLinkIds,
} from '../queries/fabric';
import { Cable, cablesFrom } from './cablingLayout';

export type CablingState = {
  loading: boolean;
  cables?: Cable[];
  /** Batches that could not be read; reported, not skipped silently. */
  failedBatches: number;
  error?: Error;
};

/**
 * The cables of one fabric on one branch: the links of its devices and of the
 * servers in its racks only.
 */
export function useCabling(fabric: string, branch: string): CablingState {
  const request = useInfrahubRequest();
  const [state, setState] = useState<CablingState>({ loading: true, failedBatches: 0 });

  useEffect(() => {
    let live = true;
    setState({ loading: true, failedBatches: 0 });
    (async () => {
      const ids = fabricLinkIds(
        await request<FabricLinkIdsResult>(FABRIC_LINK_IDS_QUERY, { name: fabric }, branch),
      );
      const servers = ids.rackIds.length
        ? serverLinkIds(
            await request<RackServersResult>(RACK_SERVERS_QUERY, { racks: ids.rackIds }, branch),
          )
        : [];
      const linkIds = [...new Set([...ids.linkIds, ...servers])];
      const results: LinksResult[] = [];
      let failedBatches = 0;
      for (const batch of batches(linkIds)) {
        try {
          results.push(await request<LinksResult>(LINKS_QUERY, { ids: batch }, branch));
        } catch {
          failedBatches += 1;
        }
      }
      if (live) {
        setState({ loading: false, cables: cablesFrom(results), failedBatches });
      }
    })().catch(error => {
      if (live) {
        setState({ loading: false, failedBatches: 0, error });
      }
    });
    return () => {
      live = false;
    };
  }, [fabric, branch, request]);

  return state;
}
