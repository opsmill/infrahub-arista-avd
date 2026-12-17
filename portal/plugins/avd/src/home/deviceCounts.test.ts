import { deviceCounts } from './deviceCounts';

describe('deviceCounts', () => {
  it('counts devices by role in display order, with the total', () => {
    const roles = ['leaf', 'spine', 'leaf', 'super_spine', 'l2leaf', 'leaf'];
    expect(
      deviceCounts({
        DcimDevice: {
          count: roles.length,
          edges: roles.map(value => ({ node: { role: { value } } })),
        },
      }),
    ).toEqual({
      total: 6,
      byRole: [
        { role: 'super_spine', label: 'Super spine', count: 1 },
        { role: 'spine', label: 'Spine', count: 1 },
        { role: 'leaf', label: 'Leaf', count: 3 },
        { role: 'l2leaf', label: 'L2 leaf', count: 1 },
      ],
      empty: false,
    });
  });

  it('marks a fabric without devices as empty', () => {
    expect(deviceCounts({ DcimDevice: { count: 0, edges: [] } }).empty).toBe(true);
    expect(deviceCounts(undefined).empty).toBe(true);
  });
});

describe('deviceCounts for an L2LS fabric', () => {
  it('counts L2 spines and lists only the roles that have devices', () => {
    const roles = ['l2spine', 'l2spine', 'l2leaf', 'l2leaf', 'l2leaf', 'l2leaf'];
    const counts = deviceCounts({
      DcimDevice: { count: roles.length, edges: roles.map(value => ({ node: { role: { value } } })) },
    });
    expect(counts.byRole).toEqual([
      { role: 'l2spine', label: 'L2 spine', count: 2 },
      { role: 'l2leaf', label: 'L2 leaf', count: 4 },
    ]);
  });
});
