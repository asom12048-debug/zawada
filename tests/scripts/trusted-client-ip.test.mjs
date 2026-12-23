import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidClientIp } from '../../src/lib/trusted-client-ip.mjs';

test('accepts valid IPv4 and IPv6', () => {
  for (const ip of ['203.0.113.9', '0.0.0.0', '255.255.255.255', '::1', '2001:db8::1', '2001:0db8:0000:0000:0000:0000:0000:0001', '::']) {
    assert.equal(isValidClientIp(ip), true, ip);
  }
});

test('rejects invalid, ambiguous and spoofable inputs', () => {
  for (const ip of ['', ' ', '203.0.113.999', '01.2.3.4', '1.2.3', '1.2.3.4.5', '1.2.3.-1', '1.2.3.4, 5.6.7.8', ' 1.2.3.4', '1.2.3.4 ', 'abc', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9', '1:::2', '1::2::3', '2001:db8::gg', 'fe80::1%eth0', '[::1]', '::ffff:192.0.2.1', null, undefined]) {
    assert.equal(isValidClientIp(ip), false, String(ip));
  }
});
