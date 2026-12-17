/**
 * Checks a gateway entered as an IPv4 interface address in CIDR notation,
 * such as `10.1.1.1/24`, by parsing it rather than with a regular expression.
 *
 * Returns why the value is not acceptable, as a sentence, or `undefined`.
 * Prefix lengths 1 to 31 are accepted; for lengths up to 30 the address must
 * be neither the network nor the broadcast address.
 */
export function cidrProblem(value: string): string | undefined {
  const text = value.trim();
  const parts = text.split('/');
  if (!text || text.includes(':') || parts.length > 2) {
    return `"${value}" is not an IPv4 address in CIDR notation, such as 10.1.1.1/24.`;
  }
  if (parts.length === 1) {
    return `"${value}" has no prefix length: write it as address/prefix, such as 10.1.1.1/24.`;
  }
  const [address, prefixText] = parts;

  const octetTexts = address.split('.');
  if (octetTexts.length !== 4) {
    return `"${value}" is not an IPv4 address in CIDR notation, such as 10.1.1.1/24.`;
  }
  const octets: number[] = [];
  for (const octet of octetTexts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(octet) || Number(octet) > 255) {
      return `"${value}" has an invalid octet "${octet}": each octet is a number from 0 to 255.`;
    }
    octets.push(Number(octet));
  }

  if (!/^[0-9]{1,2}$/.test(prefixText)) {
    return `"${value}" has an invalid prefix length: use a number from 1 to 31.`;
  }
  const prefix = Number(prefixText);
  if (prefix < 1 || prefix > 31) {
    return `"${value}" has prefix length /${prefix}: use a prefix length from 1 to 31.`;
  }

  if (prefix <= 30) {
    const addressValue =
      ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3];
    const hostBits = 32 - prefix;
    const hostMask = 2 ** hostBits - 1;
    const host = addressValue % (hostMask + 1);
    if (host === 0) {
      return `"${value}" is the network address of its subnet: use a host address, such as the first one.`;
    }
    if (host === hostMask) {
      return `"${value}" is the broadcast address of its subnet: use a host address.`;
    }
  }
  return undefined;
}
