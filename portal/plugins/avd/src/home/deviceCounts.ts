import { DeviceRolesResult } from '../queries/home';
import { DEVICE_ROLES } from '../roles';

export type DeviceCounts = {
  total: number;
  byRole: { role: string; label: string; count: number }[];
  /** No device yet: the fabric generators have not run. */
  empty: boolean;
};

/** Devices per role, in display order, for the roles that have devices, and their total. */
export function deviceCounts(data: DeviceRolesResult | undefined): DeviceCounts {
  const counts = new Map<string, number>();
  for (const edge of data?.DcimDevice.edges ?? []) {
    const role = edge.node.role.value ?? '';
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  const total = data?.DcimDevice.count ?? 0;
  return {
    total,
    byRole: DEVICE_ROLES.filter(({ role }) => counts.has(role)).map(
      ({ role, label }) => ({ role, label, count: counts.get(role) ?? 0 }),
    ),
    empty: total === 0,
  };
}
