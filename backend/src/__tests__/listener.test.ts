import { resolveApiHost, resolveApiPort } from '../listener';

describe('API listener loopback host semantics', () => {
  test('defaults to literal IPv4 loopback 127.0.0.1 when HOST is unset', () => {
    expect(resolveApiHost({} as NodeJS.ProcessEnv)).toBe('127.0.0.1');
  });

  test.each([
    '127.0.0.1',
    '127.0.0.2',
    '127.255.255.254',
    '::1',
    '0:0:0:0:0:0:0:1',
  ])('accepts literal loopback host %s', (host) => {
    expect(resolveApiHost({ HOST: host } as NodeJS.ProcessEnv)).toBe(host);
  });

  test.each([
    '',
    'localhost',
    '0.0.0.0',
    '192.168.1.10',
    '::',
    '::2',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::1%lo',
    ' 127.0.0.1',
    '127.0.0.1 ',
    '127.0.0.1\n',
    '127.0.0.01',
    '127.1',
    '[::1]',
    '127.0.0.1:3000',
    'example.com',
  ])('rejects non-loopback or malformed host %j', (host) => {
    let message = '';
    try {
      resolveApiHost({ HOST: host } as NodeJS.ProcessEnv);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toContain('literal loopback');
  });

  test('preserves existing PORT default and override behavior', () => {
    expect(resolveApiPort({} as NodeJS.ProcessEnv)).toBe(3000);
    expect(resolveApiPort({ PORT: '' } as NodeJS.ProcessEnv)).toBe(3000);
    expect(resolveApiPort({ PORT: '4321' } as NodeJS.ProcessEnv)).toBe('4321');
  });

  test('accepts 0.0.0.0 only with the explicit container opt-in', () => {
    expect(resolveApiHost({ HOST: '0.0.0.0', ASPOT_CONTAINER_BIND: '1' } as NodeJS.ProcessEnv)).toBe('0.0.0.0');
    expect(() => resolveApiHost({ HOST: '0.0.0.0' } as NodeJS.ProcessEnv)).toThrow('literal loopback');
    expect(() => resolveApiHost({ HOST: '0.0.0.0', ASPOT_CONTAINER_BIND: '0' } as NodeJS.ProcessEnv)).toThrow('literal loopback');
    expect(() => resolveApiHost({ HOST: '0.0.0.0', ASPOT_CONTAINER_BIND: 'true' } as NodeJS.ProcessEnv)).toThrow('literal loopback');
  });
});
