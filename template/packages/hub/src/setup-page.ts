// The setup page at /setup (guideline 4.2 and 4.5, Q-A 6.6 H4).
// An iPad or phone that does not trust the CA yet cannot open the HTTPS page.
// It opens this page on plain HTTP, downloads the CA file, installs it, and opens the HTTPS address.
// The CA file is public. The private key of the CA never leaves the Mac.

export const SETUP_PATH = '/setup'
export const CA_PATH = '/ca.pem'
export const CA_FILE_NAME = 'x-starter-ca.pem'
export const CA_CONTENT_TYPE = 'application/x-x509-ca-cert'

export interface SetupInfo {
  // The HTTPS addresses of the app, for example "https://<host>:<port>/".
  httpsUrls: string[]
  // True when the hub has a certificate, so that the CA file can be downloaded.
  hasCa: boolean
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function setupPageHtml(info: SetupInfo): string {
  const title = 'X Starter setup'
  const address = info.httpsUrls.length > 0 ? info.httpsUrls.map((url) => `<code>${escapeHtml(url)}</code>`).join(' or ') : 'the address of this Mac'
  const body = info.hasCa
    ? `<p>HTTPS address: ${address}</p>\n    <p><a href="${CA_PATH}" download="${CA_FILE_NAME}">Download the certificate (ca.pem)</a></p>\n    <p>Install the certificate on the iPad or phone, then open the HTTPS address.</p>`
    : '<p>This hub has no certificate yet. On the hub Mac, run <code>pnpm cert</code>, then restart the hub and reload this page.</p>'
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>body { font: 1rem/1.5 system-ui, sans-serif; margin: 2rem auto; max-width: 40rem; padding: 0 1rem; } code { overflow-wrap: anywhere; }</style>
  </head>
  <body>
    <h1>${title}</h1>
    ${body}
  </body>
</html>
`
}
