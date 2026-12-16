'use strict';

// Shared, dependency-free safety gate for the disposable Core Journey database.
//
// Used by prisma/core-journey-db-guard.sh (all three shell entrypoints) and by
// prisma/seed-core-journey.ts before any Prisma client or connection exists.
// It validates the opt-in, loopback `aspot_journey` URL, explicit owner ID and
// full 64-hex container ID, rejects remote/ambiguous Docker daemon selection,
// then runs read-only `docker inspect --type=container <full-id>` against the
// verified local Unix socket context and attests disposable container ownership.
// Never echo `DATABASE_URL`, credentials, or raw inspect output.

const { spawnSync } = require('node:child_process');

const REFUSAL_PREFIX = 'error: refusing to reset the database: ';
const DATABASE_URL_PATTERN =
  /^postgres(?:ql)?:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^:/?#@]+)(?::([0-9]+))?\/([^/?#]+)(?:\?([^#]*))?$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ALLOWED_QUERY_PARAMETERS = new Set([
  'schema',
  'connection_limit',
  'connect_timeout',
  'pool_timeout',
  'socket_timeout',
  'sslmode',
  'pgbouncer',
  'statement_cache_size',
]);
const CONTAINER_ID_PATTERN = /^[0-9a-fA-F]{64}$/;
const CONTEXT_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,253}$/;
const POSTGRES_IMAGE_PATTERN =
  /^(?:docker\.io\/)?(?:library\/)?postgres(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(?:@sha256:[0-9a-f]{64})?$/;
const LABEL_TEST_ONLY = 'com.aspot.core-journey.test-only';
const LABEL_OWNER_ID = 'com.aspot.core-journey.owner-id';
const LABEL_DATABASE = 'com.aspot.core-journey.database';
const DATA_DIRECTORY = '/var/lib/postgresql/data';
const MAX_TMPFS_BYTES = 384 * 1024 * 1024;
const DOCKER_INSPECT_MESSAGE = 'docker inspect --type=container failed or is unavailable';

function refuse(reason) {
  throw new Error(`${REFUSAL_PREFIX}${reason}`);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseDatabaseTarget(env) {
  if (!env || typeof env !== 'object' || env.ASPOT_CORE_JOURNEY_DISPOSABLE !== '1') {
    refuse('set ASPOT_CORE_JOURNEY_DISPOSABLE=1 to confirm a disposable target');
  }

  const url = typeof env.DATABASE_URL === 'string' ? env.DATABASE_URL : '';
  if (url === '') refuse('DATABASE_URL is not set');
  if (/[\s\u0000-\u001f\u007f]/.test(url)) {
    refuse('DATABASE_URL is not a valid PostgreSQL URL');
  }

  const match = DATABASE_URL_PATTERN.exec(url);
  if (!match) refuse('DATABASE_URL is not a valid PostgreSQL URL');

  const [, host, portText, database, query] = match;
  if (!LOOPBACK_HOSTS.has(host)) {
    refuse('DATABASE_URL host must be loopback (127.0.0.1, localhost, or [::1])');
  }
  if (database !== 'aspot_journey') {
    refuse('DATABASE_URL database must be exactly "aspot_journey"');
  }

  if (query) {
    for (const pair of query.split('&')) {
      const name = pair.split('=', 1)[0];
      if (!ALLOWED_QUERY_PARAMETERS.has(name)) {
        refuse('DATABASE_URL query parameters may not change the connection target');
      }
    }
  }

  let port = 5432;
  if (portText !== undefined) {
    if (portText.length > 5) {
      refuse('DATABASE_URL is not a valid PostgreSQL URL: port must be between 1 and 65535');
    }
    port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      refuse('DATABASE_URL is not a valid PostgreSQL URL: port must be between 1 and 65535');
    }
  }

  return { host, port, database };
}

function requireOwnerId(env) {
  const ownerId = env.ASPOT_CORE_JOURNEY_OWNER_ID;
  if (typeof ownerId !== 'string' || ownerId.length === 0) {
    refuse('ASPOT_CORE_JOURNEY_OWNER_ID must be set to the disposable container owner');
  }
  if (/[\s\u0000-\u001f\u007f]/.test(ownerId)) {
    refuse('ASPOT_CORE_JOURNEY_OWNER_ID must not contain whitespace or control characters');
  }
  if (ownerId.length > 256) {
    refuse('ASPOT_CORE_JOURNEY_OWNER_ID is too long');
  }
  return ownerId;
}

function requireContainerId(env) {
  const containerId = env.ASPOT_CORE_JOURNEY_CONTAINER_ID;
  if (typeof containerId !== 'string' || !CONTAINER_ID_PATTERN.test(containerId)) {
    refuse('ASPOT_CORE_JOURNEY_CONTAINER_ID must be a full 64-hex container ID');
  }
  return containerId;
}

function sanitizeDockerEnv(env) {
  const childEnv = { ...env };
  delete childEnv.DOCKER_HOST;
  delete childEnv.DOCKER_CONTEXT;
  delete childEnv.DOCKER_TLS_VERIFY;
  delete childEnv.DOCKER_CERT_PATH;
  return childEnv;
}

function isLocalUnixEndpoint(endpoint) {
  if (typeof endpoint !== 'string') return false;
  if (endpoint !== endpoint.trim()) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(endpoint)) return false;
  if (!endpoint.startsWith('unix:///') || endpoint === 'unix:///') return false;
  if (endpoint.includes('?') || endpoint.includes('#')) return false;
  return true;
}

function resolveDockerContext(env) {
  const requestedContext = env.DOCKER_CONTEXT;
  if (
    typeof requestedContext === 'string'
    && requestedContext !== ''
    && !CONTEXT_NAME_PATTERN.test(requestedContext)
  ) {
    refuse('Docker context name is invalid');
  }

  const args = requestedContext
    ? ['context', 'inspect', requestedContext]
    : ['context', 'inspect'];
  let result;
  try {
    result = spawnSync('docker', args, {
      env: sanitizeDockerEnv(env),
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      timeout: 15_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (_error) {
    refuse('docker context inspect failed or is unavailable');
  }

  if (!result || result.error || result.signal || result.status !== 0) {
    refuse('docker context inspect failed or is unavailable');
  }
  if (typeof result.stdout !== 'string' || result.stdout.trim() === '') {
    refuse('docker context inspect returned empty metadata');
  }

  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (_error) {
    refuse('docker context inspect returned malformed metadata');
  }
  if (!Array.isArray(parsed) || parsed.length !== 1 || !isPlainObject(parsed[0])) {
    refuse('docker context inspect must return exactly one context');
  }

  const context = parsed[0];
  if (typeof context.Name !== 'string' || !CONTEXT_NAME_PATTERN.test(context.Name)) {
    refuse('docker context inspect returned malformed context metadata');
  }
  if (requestedContext && context.Name !== requestedContext) {
    refuse('docker context inspect did not return the selected context');
  }

  const endpoints = context.Endpoints;
  if (!isPlainObject(endpoints) || !isPlainObject(endpoints.docker)) {
    refuse('selected Docker context must use a local Unix socket endpoint');
  }
  if (!isLocalUnixEndpoint(endpoints.docker.Host)) {
    refuse('selected Docker context must use a local Unix socket endpoint');
  }
  return context.Name;
}

function resolveDockerInspectSelection(env) {
  const dockerHost = env.DOCKER_HOST;
  const dockerContext = env.DOCKER_CONTEXT;
  const hostSet = typeof dockerHost === 'string' && dockerHost !== '';
  const contextSet = typeof dockerContext === 'string' && dockerContext !== '';

  if (hostSet && contextSet) {
    refuse('ambiguous Docker daemon selection');
  }
  if (hostSet) {
    if (!isLocalUnixEndpoint(dockerHost)) {
      refuse('Docker daemon must use a local Unix socket endpoint');
    }
    return ['--host', dockerHost];
  }

  const resolvedContext = resolveDockerContext(env);
  return ['--context', resolvedContext];
}

function inspectContainer(env, containerId) {
  const selectionArgs = resolveDockerInspectSelection(env);
  let result;
  try {
    result = spawnSync(
      'docker',
      [...selectionArgs, 'inspect', '--type=container', containerId],
      {
        env: sanitizeDockerEnv(env),
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
        timeout: 15_000,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
  } catch (_error) {
    refuse(DOCKER_INSPECT_MESSAGE);
  }

  if (!result || result.error || result.signal || result.status !== 0) {
    refuse(DOCKER_INSPECT_MESSAGE);
  }
  if (typeof result.stdout !== 'string' || result.stdout.trim() === '') {
    refuse('docker inspect --type=container returned empty metadata');
  }

  let parsed;
  try {
    parsed = JSON.parse(result.stdout);
  } catch (_error) {
    refuse('docker inspect --type=container returned malformed metadata');
  }

  if (!Array.isArray(parsed) || parsed.length !== 1) {
    refuse('docker inspect --type=container must return exactly one container');
  }
  if (!isPlainObject(parsed[0])) {
    refuse('docker inspect --type=container returned malformed container metadata');
  }
  return parsed[0];
}

function parseTmpfsSize(raw) {
  if (typeof raw !== 'string') return null;
  const match = /^([1-9][0-9]*)([kKmMgG])?$/.exec(raw);
  if (!match) return null;

  let bytes = Number(match[1]);
  const suffix = match[2] ? match[2].toLowerCase() : '';
  if (suffix === 'k') bytes *= 1024;
  else if (suffix === 'm') bytes *= 1024 * 1024;
  else if (suffix === 'g') bytes *= 1024 * 1024 * 1024;

  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_TMPFS_BYTES) return null;
  return bytes;
}

function parseTmpfsOptions(options) {
  if (typeof options !== 'string' || options.trim() === '') return null;
  let sizeBytes = null;
  for (const part of options.split(',')) {
    if (part === '') continue;
    if (part.startsWith('size=')) {
      if (sizeBytes !== null) return null;
      sizeBytes = parseTmpfsSize(part.slice('size='.length));
      if (sizeBytes === null) return null;
    }
  }
  return sizeBytes;
}

function readTmpfsSizeFromMount(mount) {
  if (!isPlainObject(mount.TmpfsOptions)) return null;
  const { SizeBytes } = mount.TmpfsOptions;
  if (!Number.isSafeInteger(SizeBytes) || SizeBytes <= 0 || SizeBytes > MAX_TMPFS_BYTES) {
    return null;
  }
  return SizeBytes;
}

function attestMountsAndTmpfs(inspect, hostConfig) {
  const binds = hostConfig.Binds;
  if (binds !== null && binds !== undefined) {
    if (!Array.isArray(binds) || binds.length > 0) {
      refuse('container must not use bind mounts');
    }
  }

  const volumesFrom = hostConfig.VolumesFrom;
  if (volumesFrom !== null && volumesFrom !== undefined) {
    if (!Array.isArray(volumesFrom) || volumesFrom.length > 0) {
      refuse('container must not use volumesFrom');
    }
  }

  let boundedDataTmpfs = false;

  if (hostConfig.Mounts !== null && hostConfig.Mounts !== undefined) {
    if (!Array.isArray(hostConfig.Mounts)) {
      refuse('container mount configuration is malformed');
    }
    for (const mount of hostConfig.Mounts) {
      if (!isPlainObject(mount) || mount.Type !== 'tmpfs') {
        refuse('container must not use persistent or bind mounts');
      }
      const target = mount.Target || mount.Destination;
      if (target === DATA_DIRECTORY && readTmpfsSizeFromMount(mount) !== null) {
        boundedDataTmpfs = true;
      }
    }
  }

  if (inspect.Mounts !== null && inspect.Mounts !== undefined) {
    if (!Array.isArray(inspect.Mounts)) {
      refuse('container mount metadata is malformed');
    }
    for (const mount of inspect.Mounts) {
      if (!isPlainObject(mount) || mount.Type !== 'tmpfs') {
        refuse('container must not use persistent or bind mounts');
      }
    }
  }

  const tmpfs = hostConfig.Tmpfs;
  if (tmpfs !== null && tmpfs !== undefined) {
    if (!isPlainObject(tmpfs)) {
      refuse('container tmpfs configuration is malformed');
    }
    if (Object.prototype.hasOwnProperty.call(tmpfs, DATA_DIRECTORY)) {
      const sizeBytes = parseTmpfsOptions(tmpfs[DATA_DIRECTORY]);
      if (sizeBytes === null) {
        refuse('container data directory tmpfs mount must have a bounded size');
      }
      boundedDataTmpfs = true;
    }
  }

  if (!boundedDataTmpfs) {
    refuse('container data directory must be a bounded tmpfs mount at /var/lib/postgresql/data');
  }
}

function attestPorts(inspect, target) {
  const networkSettings = inspect.NetworkSettings;
  const ports = isPlainObject(networkSettings) ? networkSettings.Ports : undefined;
  if (!isPlainObject(ports) || !Object.prototype.hasOwnProperty.call(ports, '5432/tcp')) {
    refuse('container must publish exactly one 5432/tcp host port on 127.0.0.1');
  }

  const bindings = ports['5432/tcp'];
  if (!Array.isArray(bindings) || bindings.length !== 1) {
    refuse('container must have exactly one published 5432/tcp host port on 127.0.0.1');
  }

  for (const [key, value] of Object.entries(ports)) {
    if (key === '5432/tcp') continue;
    if (Array.isArray(value) && value.length > 0) {
      refuse('container must not publish additional ports');
    }
    if (value !== null && value !== undefined && !Array.isArray(value)) {
      refuse('container port metadata is malformed');
    }
  }

  const binding = bindings[0];
  if (!isPlainObject(binding) || binding.HostIp !== '127.0.0.1') {
    refuse('container 5432/tcp host port must publish on IPv4 loopback 127.0.0.1');
  }

  let hostPort;
  if (typeof binding.HostPort === 'string' && /^[0-9]{1,5}$/.test(binding.HostPort)) {
    hostPort = Number(binding.HostPort);
  } else if (typeof binding.HostPort === 'number' && Number.isInteger(binding.HostPort)) {
    hostPort = binding.HostPort;
  } else {
    refuse('container 5432/tcp published host port is malformed');
  }
  if (!Number.isInteger(hostPort) || hostPort < 1 || hostPort > 65535) {
    refuse('container 5432/tcp published host port is malformed');
  }
  if (hostPort !== target.port) {
    refuse('container published host port does not match DATABASE_URL port');
  }
}

function attestInspect(inspect, target, ownerId, containerId) {
  if (inspect.Id !== containerId) {
    refuse('inspected container ID does not match ASPOT_CORE_JOURNEY_CONTAINER_ID');
  }

  if (
    !isPlainObject(inspect.State)
    || inspect.State.Running !== true
    || inspect.State.Paused === true
    || inspect.State.Restarting === true
  ) {
    refuse('container is not running');
  }

  const config = inspect.Config;
  if (!isPlainObject(config)) {
    refuse('container configuration metadata is malformed');
  }

  if (typeof config.Image !== 'string' || !POSTGRES_IMAGE_PATTERN.test(config.Image)) {
    refuse('container image must be the official postgres image');
  }

  const labels = config.Labels;
  if (!isPlainObject(labels)) {
    refuse('container labels are missing');
  }
  if (labels[LABEL_TEST_ONLY] !== 'true') {
    refuse('container test-only label must mark the disposable test database');
  }
  if (labels[LABEL_OWNER_ID] !== ownerId) {
    refuse('container owner label does not match ASPOT_CORE_JOURNEY_OWNER_ID');
  }
  if (labels[LABEL_DATABASE] !== 'aspot_journey') {
    refuse('container database label must mark aspot_journey');
  }

  if (!Array.isArray(config.Env) || config.Env.some((entry) => typeof entry !== 'string')) {
    refuse('container environment metadata is malformed');
  }
  const postgresDbEntries = config.Env.filter((entry) => entry.startsWith('POSTGRES_DB='));
  if (postgresDbEntries.length !== 1 || postgresDbEntries[0] !== 'POSTGRES_DB=aspot_journey') {
    refuse('container POSTGRES_DB must be exactly aspot_journey');
  }
  const pgdataEntries = config.Env.filter((entry) => entry.startsWith('PGDATA='));
  if (
    pgdataEntries.length > 1
    || (pgdataEntries.length === 1 && pgdataEntries[0] !== `PGDATA=${DATA_DIRECTORY}`)
  ) {
    refuse('container PGDATA must be /var/lib/postgresql/data');
  }

  attestPorts(inspect, target);

  const hostConfig = inspect.HostConfig;
  if (!isPlainObject(hostConfig)) {
    refuse('container host configuration is missing');
  }
  attestMountsAndTmpfs(inspect, hostConfig);

  const restartPolicy = hostConfig.RestartPolicy;
  if (!isPlainObject(restartPolicy) || restartPolicy.Name !== 'no') {
    refuse('container restart policy must be "no"');
  }
  if (restartPolicy.MaximumRetryCount !== undefined && restartPolicy.MaximumRetryCount !== 0) {
    refuse('container restart policy must be "no"');
  }
}

function parseCoreJourneyDatabaseTarget(env = process.env) {
  return parseDatabaseTarget(env);
}

function assertCoreJourneyDatabaseTarget(env = process.env) {
  parseDatabaseTarget(env);
}

function assertCoreJourneyDisposableTarget(env = process.env) {
  const target = parseDatabaseTarget(env);
  const ownerId = requireOwnerId(env);
  const containerId = requireContainerId(env);
  const inspect = inspectContainer(env, containerId);
  attestInspect(inspect, target, ownerId, containerId);
}

function runCli() {
  try {
    assertCoreJourneyDisposableTarget(process.env);
  } catch (error) {
    const message = error instanceof Error && error.message.startsWith(REFUSAL_PREFIX)
      ? error.message
      : `${REFUSAL_PREFIX}unable to attest disposable container ownership`;
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  REFUSAL_PREFIX,
  LABEL_TEST_ONLY,
  LABEL_OWNER_ID,
  LABEL_DATABASE,
  parseCoreJourneyDatabaseTarget,
  assertCoreJourneyDatabaseTarget,
  assertCoreJourneyDisposableTarget,
};

if (require.main === module) {
  runCli();
}
