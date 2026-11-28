// The one Yjs room of the hub. The web app uses the same name (ROOM_NAME in packages/app/src/data/items-doc.ts).
// The hub and the app each hold the name. A test in each package checks it. The hub imports nothing from the app.
//
// WHY one fixed name: the room name becomes a file name in the hub data folder.
// One exact name keeps every other name, and every path trick, out (Q-A 6.6, H3).

export const ROOM_NAME = 'x-starter'

export function isRoomName(name: string): boolean {
  return name === ROOM_NAME
}
