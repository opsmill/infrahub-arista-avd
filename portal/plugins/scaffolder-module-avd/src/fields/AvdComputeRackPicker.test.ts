import { COMPUTE_RACKS_QUERY, rackOptions } from './AvdComputeRackPicker';

describe('AvdComputeRackPicker', () => {
  it('asks only for compute racks', () => {
    expect(COMPUTE_RACKS_QUERY).toContain('LocationRack(rack_type__value: "compute")');
  });

  it('labels each rack with its pod and keeps the rack ID as the value', () => {
    expect(
      rackOptions({
        LocationRack: {
          edges: [
            { node: { id: 'r2', name: { value: 'rack-2' }, pod: { node: { name: { value: 'pod-1' } } } } },
            { node: { id: 'r1', name: { value: 'rack-1' }, pod: { node: { name: { value: 'pod-1' } } } } },
            { node: { id: 'r3', name: { value: 'rack-3' }, pod: null } },
          ],
        },
      }),
    ).toEqual([
      { id: 'r1', label: 'rack-1 (pod-1)' },
      { id: 'r2', label: 'rack-2 (pod-1)' },
      { id: 'r3', label: 'rack-3' },
    ]);
  });

  it('gives no options without data', () => {
    expect(rackOptions(undefined)).toEqual([]);
  });
});
