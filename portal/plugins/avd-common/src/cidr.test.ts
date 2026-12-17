import { cidrProblem } from './cidr';

describe('cidrProblem', () => {
  it.each(['10.1.1.1/24', '192.168.0.254/31', '172.16.0.1/1'])(
    'accepts %j',
    value => {
      expect(cidrProblem(value)).toBeUndefined();
    },
  );

  it.each([
    ['10.0.0.300/24', 'octet'],
    ['10.0.0.1', 'prefix'],
    ['10.0.0.1/32', 'prefix length'],
    ['10.0.0.1/0', 'prefix length'],
    ['10.0.0.0/24', 'network address'],
    ['10.0.0.255/24', 'broadcast'],
    ['2001:db8::1/64', 'IPv4'],
    ['', 'IPv4'],
    ['01.2.3.4/24', 'octet'],
  ])('rejects %j', (value, fragment) => {
    expect(cidrProblem(value)).toContain(fragment);
  });
});
