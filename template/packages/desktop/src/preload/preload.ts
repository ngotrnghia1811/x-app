import { contextBridge, ipcRenderer } from 'electron'

// The narrow API of the app (guideline 4.4). Adapted from x-habit packages/desktop/src/preload/preload.ts.
// The page gets one value: the address of the hub on this machine. It gets no Node access and no general IPC.
const port = process.argv.find((value) => value.startsWith('--x-starter-hub-port='))?.split('=')[1]
if (port) contextBridge.exposeInMainWorld('xStarterDesktop', { hubHost: `127.0.0.1:${port}` })

// The window background follows the theme of the page, so the next start has no white flash.
window.addEventListener('DOMContentLoaded', () => {
  const root = document.documentElement
  const send = (): void => ipcRenderer.send('x-starter:window-color', getComputedStyle(root).getPropertyValue('--bg').trim())
  new MutationObserver(send).observe(root, { attributes: true, attributeFilter: ['data-theme'] })
  send()
})
