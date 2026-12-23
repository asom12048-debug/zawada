// Validate a single IP address from an already authenticated ingress.
// This does not establish that an HTTP forwarding header is trustworthy.
function ipv4(input) {
  const parts = input.split('.');
  return parts.length === 4 && parts.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255);
}
function ipv6(input) {
  if (!/^[0-9a-fA-F:.]+$/.test(input) || input.includes(':::')) return false;
  const double = input.indexOf('::');
  if (double !== input.lastIndexOf('::')) return false;
  const hasCompression = double !== -1;
  const sides = hasCompression ? input.split('::') : [input];
  const groups = sides.flatMap(side => side ? side.split(':') : []);
  if (groups.some(group => !group || !/^[0-9a-fA-F]{1,4}$/.test(group))) return false;
  return hasCompression ? groups.length < 8 : groups.length === 8;
}
export function isValidClientIp(value) {
  if (typeof value !== 'string' || !value || value.length > 45 || value !== value.trim()) return false;
  if (value.includes(',') || value.includes('%') || value.includes('[') || value.includes(']')) return false;
  return value.includes(':') ? ipv6(value) : ipv4(value);
}
