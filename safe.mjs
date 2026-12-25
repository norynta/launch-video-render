import { lookup } from 'node:dns/promises';
import { BlockList, isIPv6 } from 'node:net';
const no = new BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['168.63.129.16', 32], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) no.addSubnet(a, n, 'ipv4');
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]) no.addSubnet(a, n, 'ipv6');
/** True when an address may be opened: a public website only. */
export async function allowed(url, look = h => lookup(h, { all: true })) {
  let u; try { u = new URL(url); } catch { return false; }
  if (!['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol)) return false;
  try { const list = await look(u.hostname.replace(/^\[|\]$/g, '')); return list.length > 0 && list.every(x => !no.check(x.address, isIPv6(x.address) ? 'ipv6' : 'ipv4')); } catch { return false; }
}
