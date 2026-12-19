// The queue board as the karaoke song program reads it.
// Copies of the program built before version 2 (still inside installed box apps) remove the songs picked on the box beyond "Songs per turn" while "Song system songs"
// is ON. Without the `systemOn` field they leave the box's list alone. When the switch is OFF they still get `false`, which is meant to remove those songs.
export const BRIDGE_VERSION_HEADER = "x-bridge-version";
const KEEPS_BOX_SONGS_FROM = 2;

export function boardForBridge<T extends { systemOn?: boolean }>(board: T, version: string | undefined): T {
  if (board.systemOn !== true || Number(version) >= KEEPS_BOX_SONGS_FROM) return board;
  const { systemOn: _left, ...rest } = board;
  return rest as T;
}
