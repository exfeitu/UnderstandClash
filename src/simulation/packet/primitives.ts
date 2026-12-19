import { type TcpFlagSet } from './types';

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

export function isValidIpv6(ip: string): boolean {
  const clean = ip.trim();
  if (!clean.includes(':')) return false;
  const doubleColons = clean.split('::');
  if (doubleColons.length > 2) return false;
  const left = doubleColons[0] ? doubleColons[0].split(':') : [];
  const right = doubleColons[1] ? doubleColons[1].split(':') : [];
  const allGroups = [...left, ...right];
  if (doubleColons.length === 1 && allGroups.length !== 8) return false;
  if (doubleColons.length === 2 && allGroups.length >= 8) return false;
  return allGroups.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
}

export function isValidIpAddress(ip: string): boolean {
  return isValidIpv4(ip) || isValidIpv6(ip);
}

export function parseIpv4Bytes(ip: string): [number, number, number, number] {
  if (!isValidIpv4(ip)) return [0, 0, 0, 0];
  const parts = ip.trim().split('.').map(Number);
  return [parts[0], parts[1], parts[2], parts[3]];
}

/**
 * Parses a standard RFC 4291 IPv6 address (supporting `::` zero compression) into 16 exact wire bytes.
 */
export function parseIpv6Bytes(ip: string): number[] {
  if (!isValidIpv6(ip)) return new Array(16).fill(0);
  const clean = ip.trim();
  const [leftStr, rightStr] = clean.split('::');
  const left = leftStr ? leftStr.split(':') : [];
  const right = rightStr !== undefined ? (rightStr ? rightStr.split(':') : []) : [];
  const missing = 8 - left.length - right.length;
  const fullGroups =
    rightStr !== undefined
      ? [...left, ...new Array(Math.max(0, missing)).fill('0'), ...right]
      : left;
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const val = Number.parseInt(fullGroups[i] || '0', 16) & 0xffff;
    out.push((val >>> 8) & 0xff, val & 0xff);
  }
  return out;
}

export function parseMacBytes(mac: string): number[] {
  const parts = mac.split(':').map((h) => Number.parseInt(h, 16));
  if (parts.length !== 6 || parts.some((n) => Number.isNaN(n))) {
    return [0x00, 0x11, 0x22, 0x33, 0x44, 0x55];
  }
  return parts.map((n) => n & 0xff);
}

export function ipToBinaryDotted(ip: string): string {
  const bytes = parseIpv4Bytes(ip);
  return bytes.map((b) => b.toString(2).padStart(8, '0')).join('.');
}

export function byteToHex(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

export function byteToAscii(b: number): string {
  return b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
}

export interface ByteCharToken {
  label: string;
  kind: 'printable' | 'space' | 'control' | 'binary';
  description: string;
}

export function formatByteAsCharToken(b: number): ByteCharToken {
  const v = b & 0xff;
  if (v === 0x20) {
    return { label: '␣', kind: 'space', description: '空格 (0x20)' };
  }
  if (v === 0x0d) {
    return { label: '\\r', kind: 'control', description: '回车 CR (0x0D)' };
  }
  if (v === 0x0a) {
    return { label: '\\n', kind: 'control', description: '换行 LF (0x0A)' };
  }
  if (v === 0x09) {
    return { label: '\\t', kind: 'control', description: '制表符 TAB (0x09)' };
  }
  if (v >= 0x21 && v <= 0x7e) {
    const ch = String.fromCharCode(v);
    return { label: ch, kind: 'printable', description: `ASCII '${ch}' (0x${byteToHex(v)})` };
  }
  return { label: '·', kind: 'binary', description: `非可见二进制字节 (0x${byteToHex(v)})` };
}

export function encodeTcpFlagsByte(flags: TcpFlagSet): number {
  let val = 0;
  if (flags.fin) val |= 0x01;
  if (flags.syn) val |= 0x02;
  if (flags.rst) val |= 0x04;
  if (flags.psh) val |= 0x08;
  if (flags.ack) val |= 0x10;
  return val;
}

export function formatTcpFlags(flags: TcpFlagSet): string {
  const active: string[] = [];
  if (flags.syn) active.push('SYN');
  if (flags.ack) active.push('ACK');
  if (flags.psh) active.push('PSH');
  if (flags.fin) active.push('FIN');
  if (flags.rst) active.push('RST');
  const hex = `0x${byteToHex(encodeTcpFlagsByte(flags))}`;
  return active.length > 0 ? `${active.join('+')} (${hex})` : `NONE (${hex})`;
}

/**
 * RFC 1071 standard 16-bit one's complement IPv4 header checksum.
 * Expects a 20-byte IPv4 header (checksum bytes at index 10..11 ignored during calculation).
 */
export function computeIpv4Checksum(header20: number[]): number {
  let sum = 0;
  for (let i = 0; i < 20; i += 2) {
    if (i === 10) continue; // skip checksum field itself
    const word = ((header20[i] & 0xff) << 8) | (header20[i + 1] & 0xff);
    sum += word;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
  }
  return (~sum) & 0xffff;
}

export function verifyIpv4Checksum(header20: number[]): boolean {
  let sum = 0;
  for (let i = 0; i < 20; i += 2) {
    const word = ((header20[i] & 0xff) << 8) | (header20[i + 1] & 0xff);
    sum += word;
    while (sum > 0xffff) {
      sum = (sum & 0xffff) + (sum >>> 16);
    }
  }
  return (sum & 0xffff) === 0xffff;
}
