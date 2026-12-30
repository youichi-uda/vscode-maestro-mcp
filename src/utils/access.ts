import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import type { IncomingMessage } from 'http';

const LOCAL_NAMES = ['127.0.0.1', 'localhost', '::1'];

/** The server controls the editor, so it is only offered on this computer. */
export function isLocalHost(host: string): boolean {
  return LOCAL_NAMES.includes(host.toLowerCase());
}

/** Settings can hold anything: they come from a file, and the types in package.json are only hints. */
export function checkAddress(host: unknown, port: unknown): { host: string; port: number } {
  if (typeof host !== 'string' || !isLocalHost(host)) {
    throw new Error('maestroMcp.host must be 127.0.0.1, localhost or ::1. The server is only offered on this computer.');
  }
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('maestroMcp.port must be a whole number from 1 to 65535.');
  }
  return { host, port };
}

export function serverUrl(host: string, port: number): string {
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}/mcp`;
}

export function createKey(): string {
  return randomBytes(32).toString('hex');
}

const sha256 = (text: string) => createHash('sha256').update(text).digest();

function isKey(authorization: string | undefined, key: string | undefined): boolean {
  if (!key) return false;
  const given = /^Bearer +(\S+)$/i.exec(authorization ?? '')?.[1] ?? '';
  return timingSafeEqual(sha256(given), sha256(key));
}

export interface Refusal {
  status: number;
  reason: 'host' | 'origin' | 'key' | 'method';
  message: string;
}

/** Why a request is not answered, or null when it comes from a client that has the key. */
export function refusal(req: IncomingMessage, port: number, key: string | undefined): Refusal | null {
  const host = (req.headers.host ?? '').toLowerCase();
  const names = LOCAL_NAMES.map(n => (n.includes(':') ? `[${n}]` : n));
  if (!names.some(n => host === `${n}:${port}` || (port === 80 && host === n))) {
    return { status: 403, reason: 'host', message: 'Host not allowed' };
  }
  // Web pages send an Origin. MCP clients do not.
  if (req.headers.origin !== undefined) {
    return { status: 403, reason: 'origin', message: 'Origin not allowed' };
  }
  if (!['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    return { status: 405, reason: 'method', message: 'Method not allowed' };
  }
  if (!isKey(req.headers.authorization, key)) {
    return {
      status: 401,
      // Browsers say where a request comes from, also when there is no Origin. That is not a client to be set up.
      reason: (req.headers['sec-fetch-site'] ?? 'none') !== 'none' ? 'origin' : 'key',
      message: 'Connection key missing or wrong. In VS Code, run "Maestro MCP: Copy Client Settings" and put the settings into your MCP client.',
    };
  }
  return null;
}
