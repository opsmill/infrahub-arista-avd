import { avdCidrValidation } from './AvdCidr';

function errorsFor(value: string): string[] {
  const errors: string[] = [];
  avdCidrValidation(value, { addError: (message: string) => errors.push(message) } as any, {
    apiHolder: { get: () => undefined },
    formData: {},
    schema: {},
  });
  return errors;
}

describe('AvdCidr', () => {
  it('accepts an interface address', () => {
    expect(errorsFor('10.1.1.1/24')).toEqual([]);
  });

  it.each([
    ['10.0.0.300/24', 'octet'],
    ['10.0.0.1', 'prefix'],
    ['10.0.0.1/32', 'prefix length'],
    ['10.0.0.0/24', 'network address'],
    ['2001:db8::1/64', 'IPv4'],
  ])('rejects %j with a message', (value, fragment) => {
    const errors = errorsFor(value);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(fragment);
  });

  it('leaves an empty value to the required check', () => {
    expect(errorsFor('')).toEqual([]);
  });
});
