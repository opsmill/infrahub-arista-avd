import { designQuantity, fabricSummary, rackDeviceIds } from './summary';
import { sampleFabric } from './testData';

describe('fabricSummary', () => {
  it('works out sizes from the design quantities', () => {
    expect(fabricSummary(sampleFabric)).toEqual({
      totalDevices: 2 + 4 + 7 + 1,
      superSpines: 2,
      spines: 4,
      racks: 4,
      l3Leaves: 7,
      l2Leaves: 1,
      mlagPairs: 3,
    });
  });

  it('leaves pods with the role fabric out of the spine and rack totals', () => {
    const onlyFabricPod = {
      ...sampleFabric,
      children: { edges: [sampleFabric.children.edges[0]] },
    };
    expect(fabricSummary(onlyFabricPod)).toMatchObject({ spines: 0, racks: 0 });
  });

  it('counts a role without a design as none', () => {
    expect(designQuantity(sampleFabric, 'spine')).toBe(0);
  });

  it('lists the rack device IDs for the MLAG domain count', () => {
    expect(rackDeviceIds(sampleFabric)).toEqual(['l2-1', 'leaf-1']);
  });
});

describe('fabricSummary for an L2LS design', () => {
  it('counts L2 spines as spines and border leaves as L3 leaves', () => {
    const l2ls = {
      ...sampleFabric,
      device_designs: { edges: [] },
      children: {
        edges: [
          {
            node: {
              id: 'pod',
              name: { value: 'pod' },
              role: { value: 'pod' },
              device_designs: {
                edges: [{ node: { role: { value: 'l2spine' }, device_quantity: { value: 2 } } }],
              },
              racks: {
                edges: [
                  {
                    node: {
                      id: 'r1',
                      name: { value: 'r1' },
                      rack_type: { value: 'compute' },
                      device_designs: {
                        edges: [
                          { node: { role: { value: 'l2leaf' }, device_quantity: { value: 4 } } },
                          { node: { role: { value: 'border_leaf' }, device_quantity: { value: 2 } } },
                        ],
                      },
                      devices: { edges: [] },
                    },
                  },
                ],
              },
            },
          },
        ],
      },
    };
    expect(fabricSummary(l2ls)).toMatchObject({ spines: 2, l3Leaves: 2, l2Leaves: 4, totalDevices: 8 });
  });
});
