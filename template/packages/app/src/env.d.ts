// The build constants that vite.config.ts writes into the code.
declare const __X_STARTER_VERSION__: string
declare const __X_STARTER_COMMIT__: string

// The narrow API of the Mac app (packages/desktop/src/preload/preload.ts). A browser has no such value.
interface Window {
  readonly xStarterDesktop?: { readonly hubHost: string }
}
