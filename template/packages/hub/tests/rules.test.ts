import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_HTTPS_PORT, DEFAULT_HTTP_PORT, PORT_BLOCK, bindHost, serverPorts, unloadGraceMs } from '../src/config'
import { appDataDir } from '../src/data-dir'
import { certNames, hubHosts, lanIpv4, setupHosts } from '../src/host-names'
import { checkCaroot, defaultCaroot, insideRepo, mkcertArgs } from '../src/make-cert-logic'
import { APP_ORIGIN, isAllowedOrigin } from '../src/origin-policy'
import { ROOM_NAME, isRoomName } from '../src/room-name'
import { setupPageHtml } from '../src/setup-page'

describe('room name (Q-A 6.6, H3)', () => {
  it('accepts only x-starter', () => {
    expect(ROOM_NAME).toBe('x-starter')
    expect(isRoomName('x-starter')).toBe(true)
  })

  it.each(['', 'X-Starter', 'x-starter ', 'other', '../x-starter', 'x-starter/../x', 'x-starter%2F..'])('refuses "%s"', (name) => {
    expect(isRoomName(name)).toBe(false)
  })
})

describe('origin policy (guideline 4.2)', () => {
  const rule = { hosts: () => ['hub.local', '127.0.0.1', 'localhost'], httpPort: 17107, httpsPort: 17108 }

  it('lets in a request with no Origin header and the app scheme', () => {
    expect(isAllowedOrigin(undefined, rule)).toBe(true)
    expect(isAllowedOrigin(APP_ORIGIN, rule)).toBe(true)
  })

  it('lets in the pages of the hub by name and by address', () => {
    expect(isAllowedOrigin('https://hub.local:17108', rule)).toBe(true)
    expect(isAllowedOrigin('http://127.0.0.1:17107', rule)).toBe(true)
    expect(isAllowedOrigin('http://LOCALHOST:17107', rule)).toBe(true)
  })

  it.each(['https://evil.example:17108', 'http://hub.local:9999', 'https://hub.local:17107', 'http://hub.local', 'file://', 'null', 'ftp://hub.local:17107'])(
    'refuses %s',
    (origin) => {
      expect(isAllowedOrigin(origin, rule)).toBe(false)
    },
  )
})

describe('config', () => {
  it('takes the ports from the port block when no variable is set', () => {
    expect(DEFAULT_HTTP_PORT).toBe(PORT_BLOCK + 7)
    expect(DEFAULT_HTTPS_PORT).toBe(PORT_BLOCK + 8)
    expect(serverPorts({})).toEqual({ http: DEFAULT_HTTP_PORT, https: DEFAULT_HTTPS_PORT })
  })

  it('takes the ports from the environment', () => {
    expect(serverPorts({ X_STARTER_HUB_PORT: '40001', X_STARTER_HUB_TLS_PORT: '40002' })).toEqual({ http: 40001, https: 40002 })
  })

  it.each(['0', '65536', '1.5', 'abc', '-1'])('refuses the port "%s"', (value) => {
    expect(() => serverPorts({ X_STARTER_HUB_PORT: value })).toThrow(/X_STARTER_HUB_PORT/)
  })

  it('reads the grace time and the bind address', () => {
    expect(unloadGraceMs({})).toBe(10_000)
    expect(unloadGraceMs({ X_STARTER_HUB_UNLOAD_MS: '250' })).toBe(250)
    expect(() => unloadGraceMs({ X_STARTER_HUB_UNLOAD_MS: 'soon' })).toThrow(/X_STARTER_HUB_UNLOAD_MS/)
    expect(bindHost({})).toBe('0.0.0.0')
    expect(bindHost({ X_STARTER_HUB_BIND: '127.0.0.1' })).toBe('127.0.0.1')
  })
})

describe('data folder', () => {
  it('uses the folders of the guideline', () => {
    expect(appDataDir('/data/u', 'darwin', {})).toBe(path.join('/data/u', 'Library', 'Application Support', 'x-starter'))
    expect(appDataDir('/data/u', 'linux', {})).toBe(path.join('/data/u', '.config', 'x-starter'))
  })

  it('takes the folder from X_STARTER_DATA_DIR', () => {
    expect(appDataDir('/data/u', 'darwin', { X_STARTER_DATA_DIR: '/tmp/check/data' })).toBe(path.resolve('/tmp/check/data'))
  })
})

describe('host names', () => {
  const source = { hubHost: 'hub.local', lanInterface: 'lan0' }

  it('finds the IPv4 address of the named interface', () => {
    const interfaces = {
      lan0: [
        { address: 'fe80::1', family: 'IPv6', internal: false },
        { address: '203.0.113.5', family: 'IPv4', internal: false },
      ],
      lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    } as unknown as NodeJS.Dict<import('node:os').NetworkInterfaceInfo[]>
    expect(lanIpv4('lan0', interfaces)).toBe('203.0.113.5')
    expect(lanIpv4('lo0', interfaces)).toBeNull()
    expect(lanIpv4('missing', interfaces)).toBeNull()
    expect(lanIpv4(null, interfaces)).toBeNull()
  })

  it('names the hub host, localhost, loopback and the LAN address in the certificate', () => {
    expect(certNames(source, '203.0.113.5')).toEqual(['hub.local', 'localhost', '127.0.0.1', '203.0.113.5'])
    expect(certNames({ hubHost: null, lanInterface: null }, null)).toEqual(['localhost', '127.0.0.1'])
  })

  it('lists each host once, in lower case', () => {
    expect(hubHosts({ hubHost: 'Hub.Local', lanInterface: null }, null, 'HUB.local')).toEqual(['hub.local', 'localhost', '127.0.0.1'])
  })

  it('shows the LAN address first on the setup page, else the host of the request', () => {
    expect(setupHosts(source, '203.0.113.5', 'x:1')).toEqual(['203.0.113.5', 'hub.local'])
    expect(setupHosts({ hubHost: null, lanInterface: null }, null, '127.0.0.1:17107')).toEqual(['127.0.0.1'])
    expect(setupHosts({ hubHost: null, lanInterface: null }, null, undefined)).toEqual([])
  })
})

describe('setup page (Q-A 6.6, H4)', () => {
  it('shows the HTTPS address and one link to the CA file', () => {
    const html = setupPageHtml({ httpsUrls: ['https://hub.local:17108/'], hasCa: true })
    expect(html).toContain('https://hub.local:17108/')
    expect(html.match(/<a /g)).toHaveLength(1)
    expect(html).toContain('href="/ca.pem"')
  })

  it('has no link and names the cert command when the hub has no certificate', () => {
    const html = setupPageHtml({ httpsUrls: [], hasCa: false })
    expect(html).not.toContain('<a ')
    expect(html).toContain('pnpm cert')
  })

  it('escapes an address', () => {
    expect(setupPageHtml({ httpsUrls: ['https://"><script>x</script>/'], hasCa: true })).not.toContain('<script>')
  })
})

describe('make-cert rules (guideline 4.5)', () => {
  const repo = '/work/repo'

  it('refuses a CAROOT inside the repo and accepts one outside', () => {
    expect(insideRepo('/work/repo', repo)).toBe(true)
    expect(insideRepo('/work/repo/.tls/ca', repo)).toBe(true)
    expect(insideRepo('/work/repo-other', repo)).toBe(false)
    expect(insideRepo('/data/u/mkcert', repo)).toBe(false)
    expect(() => checkCaroot('/work/repo/ca', repo)).toThrow(/inside the repository/)
    expect(() => checkCaroot('/data/u/mkcert', repo)).not.toThrow()
  })

  it('builds the mkcert arguments with no -install', () => {
    const args = mkcertArgs('/t/cert.pem', '/t/key.pem', ['hub.local', 'localhost'])
    expect(args).toEqual(['-cert-file', '/t/cert.pem', '-key-file', '/t/key.pem', 'hub.local', 'localhost'])
    expect(args).not.toContain('-install')
  })

  it('finds the shared CA folder for each system', () => {
    expect(defaultCaroot('/data/u', 'darwin')).toBe(path.join('/data/u', 'Library', 'Application Support', 'mkcert'))
    expect(defaultCaroot('/data/u', 'linux')).toBe(path.join('/data/u', '.local', 'share', 'mkcert'))
  })
})
