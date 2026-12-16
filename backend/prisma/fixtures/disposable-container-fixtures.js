'use strict';

// Deterministic fake `docker inspect` payloads shared by the Jest and shell
// guard tests. Nothing here contacts Docker or a database.

const {
  LABEL_DATABASE,
  LABEL_OWNER_ID,
  LABEL_TEST_ONLY,
} = require('../core-journey-container-guard');

const SAFE_CONTAINER_ID = 'a'.repeat(64);
const SAFE_OWNER_ID = 'operator-1';
const SAFE_FIXTURE_SECRET = 'fixture-db-secret-do-not-print';
const CONTEXT_FIXTURE_SECRET = 'context-fixture-secret-do-not-print';
const DATA_DIR = '/var/lib/postgresql/data';

function safeInspect() {
  return {
    Id: SAFE_CONTAINER_ID,
    Name: '/aspot-journey-test',
    State: { Running: true, Paused: false, Restarting: false },
    Config: {
      Image: 'postgres:16-alpine',
      Labels: {
        [LABEL_TEST_ONLY]: 'true',
        [LABEL_OWNER_ID]: SAFE_OWNER_ID,
        [LABEL_DATABASE]: 'aspot_journey',
      },
      Env: [
        'POSTGRES_USER=journey',
        `POSTGRES_PASSWORD=${SAFE_FIXTURE_SECRET}`,
        'POSTGRES_DB=aspot_journey',
        `PGDATA=${DATA_DIR}`,
      ],
    },
    NetworkSettings: {
      Ports: {
        '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '55432' }],
      },
    },
    HostConfig: {
      Binds: null,
      VolumesFrom: null,
      Mounts: [],
      Tmpfs: {
        [DATA_DIR]: 'rw,noexec,nosuid,size=128m',
      },
      RestartPolicy: { Name: 'no', MaximumRetryCount: 0 },
    },
    Mounts: [{ Type: 'tmpfs', Destination: DATA_DIR, RW: true }],
  };
}

function buildScenarioOutput(scenario) {
  const inspect = safeInspect();
  const binding = inspect.NetworkSettings.Ports['5432/tcp'][0];

  switch (scenario) {
    case 'safe':
      return JSON.stringify([inspect]);
    case 'safe-default-port':
      binding.HostPort = '5432';
      return JSON.stringify([inspect]);
    case 'wrong-id':
      inspect.Id = 'b'.repeat(64);
      return JSON.stringify([inspect]);
    case 'not-running':
      inspect.State.Running = false;
      return JSON.stringify([inspect]);
    case 'paused':
      inspect.State.Paused = true;
      return JSON.stringify([inspect]);
    case 'foreign-image':
      inspect.Config.Image = 'evil/postgres:16-alpine';
      return JSON.stringify([inspect]);
    case 'wrong-image':
      inspect.Config.Image = 'postgres-malicious:16-alpine';
      return JSON.stringify([inspect]);
    case 'missing-labels':
      delete inspect.Config.Labels;
      return JSON.stringify([inspect]);
    case 'label-test-only-false':
      inspect.Config.Labels[LABEL_TEST_ONLY] = 'false';
      return JSON.stringify([inspect]);
    case 'label-test-only-missing':
      delete inspect.Config.Labels[LABEL_TEST_ONLY];
      return JSON.stringify([inspect]);
    case 'label-owner-mismatch':
      inspect.Config.Labels[LABEL_OWNER_ID] = 'operator-2';
      return JSON.stringify([inspect]);
    case 'label-database-mismatch':
      inspect.Config.Labels[LABEL_DATABASE] = 'aesthetic_spot';
      return JSON.stringify([inspect]);
    case 'missing-postgres-db':
      inspect.Config.Env = inspect.Config.Env.filter((entry) => !entry.startsWith('POSTGRES_DB='));
      return JSON.stringify([inspect]);
    case 'wrong-postgres-db':
      inspect.Config.Env = inspect.Config.Env.map((entry) => (
        entry === 'POSTGRES_DB=aspot_journey' ? 'POSTGRES_DB=other' : entry
      ));
      return JSON.stringify([inspect]);
    case 'duplicate-postgres-db':
      inspect.Config.Env.push('POSTGRES_DB=other');
      return JSON.stringify([inspect]);
    case 'wrong-port':
      binding.HostPort = '55433';
      return JSON.stringify([inspect]);
    case 'missing-port-binding':
      inspect.NetworkSettings.Ports = {};
      return JSON.stringify([inspect]);
    case 'port-ambiguous':
      inspect.NetworkSettings.Ports['5432/tcp'].push({
        HostIp: '127.0.0.1',
        HostPort: '55432',
      });
      return JSON.stringify([inspect]);
    case 'wildcard-host-ip':
      binding.HostIp = '0.0.0.0';
      return JSON.stringify([inspect]);
    case 'ipv6-host-ip':
      binding.HostIp = '::1';
      return JSON.stringify([inspect]);
    case 'malformed-host-port':
      binding.HostPort = 'not-a-port';
      return JSON.stringify([inspect]);
    case 'extra-published-port':
      inspect.NetworkSettings.Ports['5433/tcp'] = [{ HostIp: '127.0.0.1', HostPort: '5433' }];
      return JSON.stringify([inspect]);
    case 'missing-tmpfs':
      inspect.HostConfig.Tmpfs = {};
      inspect.Mounts = [];
      return JSON.stringify([inspect]);
    case 'tmpfs-wrong-path':
      inspect.HostConfig.Tmpfs = { '/tmp/pgdata': 'size=128m' };
      inspect.Mounts = [];
      return JSON.stringify([inspect]);
    case 'tmpfs-unbounded':
      inspect.HostConfig.Tmpfs[DATA_DIR] = 'rw,noexec,nosuid';
      return JSON.stringify([inspect]);
    case 'tmpfs-zero-size':
      inspect.HostConfig.Tmpfs[DATA_DIR] = 'rw,noexec,nosuid,size=0';
      return JSON.stringify([inspect]);
    case 'tmpfs-oversized':
      inspect.HostConfig.Tmpfs[DATA_DIR] = 'rw,noexec,nosuid,size=512m';
      return JSON.stringify([inspect]);
    case 'bind-mount':
      inspect.HostConfig.Binds = ['/tmp/aspot-bind:/var/lib/postgresql/data'];
      return JSON.stringify([inspect]);
    case 'volumes-from':
      inspect.HostConfig.VolumesFrom = ['other-container'];
      return JSON.stringify([inspect]);
    case 'hostconfig-volume-mount':
      inspect.HostConfig.Mounts = [
        { Type: 'volume', Source: 'pgdata', Target: DATA_DIR },
      ];
      return JSON.stringify([inspect]);
    case 'top-level-volume-mount':
      inspect.Mounts = [{ Type: 'volume', Name: 'pgdata', Destination: DATA_DIR }];
      return JSON.stringify([inspect]);
    case 'top-level-bind-mount':
      inspect.Mounts = [{ Type: 'bind', Source: '/tmp', Destination: DATA_DIR }];
      return JSON.stringify([inspect]);
    case 'restart-always':
      inspect.HostConfig.RestartPolicy.Name = 'always';
      return JSON.stringify([inspect]);
    case 'restart-on-failure':
      inspect.HostConfig.RestartPolicy.Name = 'on-failure';
      return JSON.stringify([inspect]);
    case 'missing-restart-policy':
      delete inspect.HostConfig.RestartPolicy;
      return JSON.stringify([inspect]);
    case 'missing-hostconfig':
      delete inspect.HostConfig;
      return JSON.stringify([inspect]);
    case 'malformed-json':
      return 'not-json{';
    case 'empty-output':
      return '';
    case 'not-array':
      return JSON.stringify(inspect);
    case 'empty-array':
      return '[]';
    case 'two-containers':
      return JSON.stringify([inspect, safeInspect()]);
    case 'non-object-entry':
      return JSON.stringify([null]);
    default:
      throw new Error(`unknown fixture scenario: ${scenario}`);
  }
}

function buildContextScenarioOutput(scenario, name = 'default') {
  const contextFor = (host) => ([{
    Name: name,
    Metadata: {},
    Endpoints: {
      docker: { Host: host, SkipTLSVerify: false },
    },
    TLSMaterial: {},
    Storage: {
      MetadataPath: `/tmp/aspot-context-fixtures/meta/${name}`,
      TLSPath: `/tmp/aspot-context-fixtures/tls/${name}`,
    },
  }]);

  switch (scenario) {
    case 'local-unix':
      return JSON.stringify(contextFor('unix:///var/run/docker.sock'));
    case 'local-custom-unix':
      return JSON.stringify(contextFor('unix:///run/user/1000/docker.sock'));
    case 'remote-tcp':
      return JSON.stringify(contextFor(`tcp://user:${CONTEXT_FIXTURE_SECRET}@10.0.0.2:2375`));
    case 'remote-ssh':
      return JSON.stringify(contextFor('ssh://docker@remote.example'));
    case 'unix-remote-authority':
      return JSON.stringify(contextFor('unix://remote.example/var/run/docker.sock'));
    case 'missing-endpoint':
      return JSON.stringify([{ Name: name, Metadata: {}, Endpoints: {} }]);
    case 'malformed-json':
      return 'not-json[';
    default:
      throw new Error(`unknown context fixture scenario: ${scenario}`);
  }
}

module.exports = {
  SAFE_CONTAINER_ID,
  SAFE_OWNER_ID,
  SAFE_FIXTURE_SECRET,
  CONTEXT_FIXTURE_SECRET,
  buildScenarioOutput,
  buildContextScenarioOutput,
  safeInspect,
};

if (require.main === module) {
  const [first, second, third] = process.argv.slice(2);
  let output;
  if (first === 'context') {
    if (!second) {
      process.stderr.write('usage: disposable-container-fixtures.js context <scenario> [name]\n');
      process.exit(2);
    }
    output = buildContextScenarioOutput(second, third || 'default');
  } else if (first) {
    output = buildScenarioOutput(first);
  } else {
    process.stderr.write('usage: disposable-container-fixtures.js <scenario> | context <scenario> [name]\n');
    process.exit(2);
  }
  process.stdout.write(output);
}
