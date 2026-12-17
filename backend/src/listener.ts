import net from 'node:net';

export const DEFAULT_API_HOST = '127.0.0.1';
export const DEFAULT_API_PORT = 3000;

const HOST_REFUSAL = 'error: API host must be a literal loopback IPv4 or IPv6 address (default 127.0.0.1)';

function isLoopbackIpv4(host: string): boolean {
  if (!net.isIPv4(host)) return false;
  return host.split('.')[0] === '127';
}

function isLoopbackIpv6(host: string): boolean {
  if (!net.isIPv6(host) || host.includes('%') || host.includes('.')) return false;

  const normalized = host.toLowerCase();
  const parts = normalized.split('::');
  if (parts.length > 2) return false;

  const left = parts[0] ? parts[0].split(':') : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  const groups = [...left, ...right];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return false;

  let expanded: number[];
  if (parts.length === 2) {
    const zeroCount = 8 - groups.length;
    if (zeroCount < 1) return false;
    expanded = [...left, ...Array<string>(zeroCount).fill('0'), ...right]
      .map((group) => Number.parseInt(group, 16));
  } else {
    if (groups.length !== 8) return false;
    expanded = groups.map((group) => Number.parseInt(group, 16));
  }

  return expanded.length === 8
    && expanded.slice(0, 7).every((group) => group === 0)
    && expanded[7] === 1;
}

export function resolveApiHost(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.HOST;
  if (raw === undefined) return DEFAULT_API_HOST;
  if (typeof raw !== 'string' || raw.length === 0) throw new Error(HOST_REFUSAL);
  if (/[\s\u0000-\u001f\u007f]/.test(raw)) throw new Error(HOST_REFUSAL);
  // Explicit opt-in for container runtimes, where service-to-service traffic
  // arrives on the container interface instead of loopback. Host runs keep
  // the loopback-only default; Compose controls exposure via loopback ports.
  if (raw === '0.0.0.0' && env.ASPOT_CONTAINER_BIND === '1') return raw;
  if (isLoopbackIpv4(raw) || isLoopbackIpv6(raw)) return raw;
  throw new Error(HOST_REFUSAL);
}

export function resolveApiPort(env: NodeJS.ProcessEnv = process.env): string | number {
  return env.PORT || DEFAULT_API_PORT;
}
