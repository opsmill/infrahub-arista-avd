/**
 * The device roles of schemas/dcim_extensions.yml, grouped the way the portal
 * draws and counts them. One place, so the home page, the summary, the design
 * diagram and the cabling diagram agree for every fabric design (L3LS, L2LS,
 * campus, ISIS-LDP).
 */

/** Every DcimDevice role, in display order, with its label. */
export const DEVICE_ROLES: { role: string; label: string }[] = [
  { role: 'super_spine', label: 'Super spine' },
  { role: 'spine', label: 'Spine' },
  { role: 'l3spine', label: 'L3 spine' },
  { role: 'l2spine', label: 'L2 spine' },
  { role: 'rr', label: 'Route reflector' },
  { role: 'p', label: 'P router' },
  { role: 'leaf', label: 'Leaf' },
  { role: 'border_leaf', label: 'Border leaf' },
  { role: 'pe', label: 'PE router' },
  { role: 'l2leaf', label: 'L2 leaf' },
];

export const SUPER_SPINE_ROLES = ['super_spine'];
/** Roles sized as spines in a pod's design. */
export const SPINE_ROLES = ['spine', 'l3spine', 'l2spine'];
/** Roles sized as L3 leaves in a rack's design. */
export const LEAF_ROLES = ['leaf', 'border_leaf'];
export const L2_LEAF_ROLES = ['l2leaf'];

/**
 * The cabling diagram's rows, top to bottom. A role that is in none of them
 * (such as a server's) goes in the last row.
 */
export const CABLING_ROWS: string[][] = [
  SUPER_SPINE_ROLES,
  [...SPINE_ROLES, 'rr', 'p'],
  [...LEAF_ROLES, 'pe'],
  L2_LEAF_ROLES,
];

export const SERVER_ROW = CABLING_ROWS.length;

export function cablingRowOf(role: string): number {
  const row = CABLING_ROWS.findIndex(roles => roles.includes(role));
  return row === -1 ? SERVER_ROW : row;
}
