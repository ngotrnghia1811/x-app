import os from 'node:os'
import { loadMachines } from '../../../scripts/lib/machines.mjs'

// The host names of this hub. They come from machines.json, never from code (Q-A 1.3).
// A hub without machines.json still serves localhost, 127.0.0.1 and the name of this machine.
// WHY: a check runs the hub on plain HTTP and needs no machines.json.

export interface HostSource {
  // The hub host from machines.json, for example "<name>.local", or null.
  hubHost: string | null
  // The name of the Wi-Fi interface from machines.json, or null.
  lanInterface: string | null
}

// Reads machines.json. A missing file gives no hosts. A broken file gives no hosts and one warning.
export function readHostSource(warn: (line: string) => void = console.warn): HostSource {
  try {
    const machines = loadMachines()
    return { hubHost: machines.hubHost, lanInterface: machines.lanInterface }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    if (!/ is missing\./.test(text)) warn(`machines.json is not used: ${text}`)
    return { hubHost: null, lanInterface: null }
  }
}

// The IPv4 address of the named interface, or null.
export function lanIpv4(name: string | null, interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string | null {
  if (!name) return null
  return (interfaces[name] ?? []).find((a) => a.family === 'IPv4' && !a.internal)?.address ?? null
}

// The names that the certificate must cover.
export function certNames(source: HostSource, lanIp: string | null): string[] {
  return [...(source.hubHost ? [source.hubHost] : []), 'localhost', '127.0.0.1', ...(lanIp ? [lanIp] : [])]
}

// The host names that a page of the hub can carry, in lower case.
// WHY the machine name too: macOS gives the name with or without ".local".
export function hubHosts(source: HostSource, lanIp: string | null, machineName: string): string[] {
  return [...new Set([...certNames(source, lanIp), machineName].map((name) => name.toLowerCase()))]
}

// The names to show on the setup page: the LAN address first, then the hub host. Without both, the host of the request.
export function setupHosts(source: HostSource, lanIp: string | null, requestHost: string | undefined): string[] {
  const named = [...(lanIp ? [lanIp] : []), ...(source.hubHost ? [source.hubHost] : [])]
  if (named.length > 0) return named
  const fromRequest = requestHost ? /^(\[[^\]]+\]|[^:]+)/.exec(requestHost)?.[1] : undefined
  return fromRequest ? [fromRequest] : []
}
