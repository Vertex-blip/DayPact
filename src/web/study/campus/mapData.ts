import floor1 from './floor-1.svg?raw';
import floor2 from './floor-2.svg?raw';
import floor3 from './floor-3.svg?raw';
import roomIndex from './rooms.json';

export type CampusFloor = 1 | 2 | 3;
export type CampusBlock = 'C1.1' | 'C1.2' | 'C1.3';

export interface CampusRoom {
  id: string;
  block: CampusBlock;
  floor: CampusFloor;
  label: string;
}

export interface CampusRoomMatch extends CampusRoom {
  /** Exact source code, including any source suffix. Never hides a mismatch. */
  sourceLabel: string;
  requestedLabel: string;
  match: 'exact' | 'number';
}

/** Audited passive markup generated from pinned MIT source; never user input. */
export const CAMPUS_FLOOR_SVGS: Readonly<Record<CampusFloor, string>> = Object.freeze({
  1: floor1,
  2: floor2,
  3: floor3,
});
export const CAMPUS_VIEWBOX = Object.freeze({ x: 0, y: 0, width: 924.69, height: 396.16 });
export const CAMPUS_MAP_SOURCE = Object.freeze({
  author: 'Yuujiso',
  url: 'https://github.com/Yuujiso/aitumap',
  revision: '028869ba9f6b03627d7bef64511491101adf2ace',
  license: '/licenses/aitumap-MIT.txt',
});

export const CAMPUS_ROOMS: readonly CampusRoom[] = Object.freeze(
  roomIndex.map((room) =>
    Object.freeze({
      id: room.id,
      block: room.block as CampusBlock,
      floor: room.floor as CampusFloor,
      label: room.id,
    }),
  ),
);
const byId = new Map(CAMPUS_ROOMS.map((room) => [room.id, room]));
const byNumber = new Map<string, CampusRoom[]>();
for (const room of CAMPUS_ROOMS) {
  const key = room.id.replace(/[PKL]$/, '');
  byNumber.set(key, [...(byNumber.get(key) ?? []), room]);
}

/**
 * Accept a full campus/block/room code, optionally followed by a human label
 * (e.g. Huawei or Главный корпус). Bare room numbers are deliberately ambiguous.
 * No source text is evaluated, inserted into markup, or used as a CSS selector.
 */
export function getCampusRoom(room: string): CampusRoomMatch | null {
  if (typeof room !== 'string' || room.length > 240) return null;
  const value = room.normalize('NFKC').trim().toUpperCase();
  if (!/^[\p{L}\p{N}\s.()\-]+$/u.test(value) || /[\u0000-\u001f\u007f]/u.test(value)) return null;
  const code = /^[CС]1\s*\.\s*([123])\s*\.\s*([123]\d{2})([PKLРКЛ])?(?=$|[\s(])/u.exec(value);
  if (!code) return null;
  // A second full code means multiple rooms: never guess which is intended.
  if (/[CС]1\s*\.\s*\d\s*\.\s*\d/u.test(value.slice(code[0].length))) return null;
  const suffix = ({ Р: 'P', К: 'K', Л: 'L' } as Record<string, string>)[code[3]] ?? code[3] ?? '';
  const requestedLabel = `C1.${code[1]}.${code[2]}${suffix}`;
  const exact = byId.get(requestedLabel);
  if (exact) return { ...exact, sourceLabel: exact.label, requestedLabel, match: 'exact' };
  const candidates = byNumber.get(`C1.${code[1]}.${code[2]}`);
  if (!candidates || candidates.length !== 1) return null;
  const candidate = candidates[0];
  return { ...candidate, sourceLabel: candidate.label, requestedLabel, match: 'number' };
}
