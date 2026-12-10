import { describe, expect, it } from 'vitest';
import { checkOutboundUrl, isBlockedAddress } from './outbound';

describe('isBlockedAddress', () => {
	it('blocks this server, link-local, any and multicast', () => {
		for (const ip of ['127.0.0.1', '127.8.9.10', '0.0.0.0', '169.254.169.254', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', 'fd00:ec2::254', 'not-an-ip'])
			expect(isBlockedAddress(ip, false), ip).toBe(true);
	});
	it('allows public and home-network addresses by default', () => {
		for (const ip of ['93.184.216.34', '192.168.1.20', '10.0.0.5', '172.16.0.1', '2606:4700::1111', 'fd12:3456::1', '::ffff:192.168.1.2'])
			expect(isBlockedAddress(ip, false), ip).toBe(false);
	});
	it('blocks home networks when asked to', () => {
		for (const ip of ['192.168.1.20', '10.0.0.5', '172.20.0.1', '100.64.0.1', 'fd12:3456::1', '::ffff:10.1.2.3'])
			expect(isBlockedAddress(ip, true), ip).toBe(true);
		expect(isBlockedAddress('172.32.0.1', true)).toBe(false);
	});
});

describe('checkOutboundUrl', () => {
	it('takes http(s) addresses', () => {
		expect(checkOutboundUrl('https://example.com/hook').hostname).toBe('example.com');
	});
	it('refuses other schemes, credentials, localhost and blocked IPs', () => {
		for (const u of ['file:///etc/passwd', 'ftp://example.com', 'https://user:pw@example.com', 'http://localhost:3000', 'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest', 'nonsense'])
			expect(() => checkOutboundUrl(u), u).toThrow();
	});
});
