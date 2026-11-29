import './style.css'
import { IndexeddbPersistence, storeState } from 'y-indexeddb'
import { CACHE_PREFIX } from '../build/service-worker-source.ts'
import { DB_NAME, ItemsDoc, ROOM_NAME } from './data/items-doc.ts'
import { hubUrl, SYNC_WORDS } from './sync/hub-url.ts'
import { RoomLink } from './sync/room-link.ts'
import { UpdateWatch, updatesWanted, updateText, wireUpdateChecks } from './ui/app-update.ts'
import { askOk } from './ui/ask-dialog.ts'
import { fitMenu, menuHtml, wireCardMenu } from './ui/card-menu.ts'
import { ItemList } from './ui/item-list.ts'
import { SettingsWindow } from './ui/settings-window.ts'
import { shortcutOf } from './ui/shortcuts.ts'
import { Look, themeChoice } from './ui/theme.ts'
import { Toast } from './ui/toast.ts'
import { topBarHtml } from './ui/top-bar.ts'

// WHY a short wait: a burst of deletes and undos makes one compaction, not many.
const COMPACT_DELAY_MS = 250
const MAC = /Mac|iPhone|iPad/.test(navigator.platform)

async function start(): Promise<void> {
  const root = document.getElementById('app') as HTMLElement
  const look = new Look()
  const items = new ItemsDoc()
  const saved = new IndexeddbPersistence(DB_NAME, items.doc)
  // WHY wait: the first screen must show the saved items, not an empty list.
  await saved.whenSynced
  // y-indexeddb keeps every update until 500 pile up. After a delete, storeState writes one merged state.
  // Then the old updates that still hold the deleted text go away.
  let compactTimer: ReturnType<typeof setTimeout> | undefined
  items.map.observe((event) => {
    if (![...event.keys.values()].some((change) => change.action === 'delete')) return
    clearTimeout(compactTimer)
    compactTimer = setTimeout(() => void storeState(saved, true).catch(() => undefined), COMPACT_DELAY_MS)
  })

  root.innerHTML = topBarHtml()
  const syncLabel = root.querySelector('[data-testid="sync-state"]') as HTMLElement
  const updateButton = root.querySelector('[data-testid="update-button"]') as HTMLButtonElement
  const undoButton = root.querySelector('[data-testid="undo-button"]') as HTMLButtonElement
  const toast = new Toast(() => items.undo())
  let watch: UpdateWatch | null = null
  let buildId = ''

  const settings = new SettingsWindow(document.body, {
    view: () => ({ theme: look.choice, scale: look.scale, version: __X_STARTER_VERSION__, commit: __X_STARTER_COMMIT__, buildId, updateText: updateText(watch?.state ?? null), mac: MAC }),
    setTheme: (value) => look.setTheme(themeChoice(value)),
    setScale: (value) => look.setScale(value),
  })

  const list = new ItemList({
    add: (text) => void items.add(text),
    rename: (id, text) => void items.rename(id, text),
    openMenu: (id, x, y) => openMenu(id, x, y),
  })
  root.append(list.el)

  // The one card menu. A click outside or Esc closes it.
  let menu: HTMLElement | null = null
  const closeMenu = (): void => {
    menu?.remove()
    menu = null
  }
  const openMenu = (id: string, x: number, y: number): void => {
    closeMenu()
    const item = items.list().find((i) => i.id === id)
    if (!item) return
    document.body.insertAdjacentHTML('beforeend', menuHtml(id, item.text, x, y))
    menu = document.body.lastElementChild as HTMLElement
    fitMenu(menu)
    ;(menu.querySelector('button') as HTMLButtonElement).focus()
  }
  document.addEventListener('pointerdown', (event) => {
    if (menu && !menu.contains(event.target as Node)) closeMenu()
  })
  document.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-act]')
    const act = button?.dataset.act
    if (act === 'menu-rename' && button?.dataset.id) {
      closeMenu()
      list.startRename(button.dataset.id)
    }
    if (act === 'menu-delete' && button?.dataset.id) {
      const id = button.dataset.id
      const text = items.list().find((i) => i.id === id)?.text ?? ''
      closeMenu()
      if (await askOk(`Delete "${text}"?`, 'Delete', true)) {
        items.remove(id)
        toast.show('Item deleted.', true)
      }
    }
    if (act === 'undo') items.undo()
    if (act === 'settings') settings.show()
    if (act === 'update') watch?.apply()
  })
  wireCardMenu(list.el, openMenu)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu) closeMenu()
    const shortcut = shortcutOf(event, MAC)
    // WHY not in a field: there the browser undoes the typing.
    if (shortcut === 'undo' && !(event.target as Element).closest('input,textarea')) {
      event.preventDefault()
      items.undo()
    }
    if (shortcut === 'settings') {
      event.preventDefault()
      settings.show()
    }
  })

  const draw = (): void => {
    list.render(items.list())
    undoButton.disabled = !items.canUndo()
  }
  items.onChange(draw)
  draw()

  const url = hubUrl(location, import.meta.env.PROD, window.xStarterDesktop?.hubHost)
  const link = url ? new RoomLink(items.doc, ROOM_NAME, url) : null
  const drawSync = (): void => {
    syncLabel.textContent = SYNC_WORDS[link?.state ?? 'off']
    syncLabel.dataset.state = link?.state ?? 'off'
  }
  link?.onChange(drawSync)
  drawSync()
  if (link) {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') link.reconnectNow()
    })
    window.addEventListener('online', () => link.reconnectNow())
  }
  // The checks wait for these marks: a state, never a fixed time.
  document.documentElement.dataset.ready = 'true'

  // The offline copy and the update button (guideline 4.3). A service worker needs a secure context.
  // WHY a secure context check: on plain HTTP over the LAN the browser has no service worker.
  if (import.meta.env.PROD && updatesWanted(window.xStarterDesktop) && window.isSecureContext && 'serviceWorker' in navigator) {
    const reg = await navigator.serviceWorker.register('/service-worker.js')
    watch = new UpdateWatch(reg, navigator.serviceWorker, () => location.reload())
    const drawUpdate = (): void => {
      updateButton.hidden = watch?.state !== 'ready'
      updateButton.title = updateText(watch?.state ?? null)
      settings.update()
    }
    watch.onChange(drawUpdate)
    drawUpdate()
    wireUpdateChecks(watch)
    await navigator.serviceWorker.ready
    buildId = (await caches.keys()).find((key) => key.startsWith(CACHE_PREFIX))?.slice(CACHE_PREFIX.length) ?? ''
    document.documentElement.dataset.buildId = buildId
    settings.update()
  }
}

void start()
