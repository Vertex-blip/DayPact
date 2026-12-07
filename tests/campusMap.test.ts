import { describe, expect, it } from 'vitest';
import { CAMPUS_FLOOR_SVGS, CAMPUS_ROOMS, getCampusRoom } from '../src/web/study/campus/mapData';

describe('campus room selection', () => {
  it.each([
    ['C1.1.366P', 'C1.1.366P', 3, 'exact'],
    ['C1.3.328 lab', 'C1.3.328', 3, 'exact'],
    ['C1.2.221K', 'C1.2.221P', 2, 'number'],
    ['C1.2.222P', 'C1.2.222P', 2, 'exact'],
    ['C1.2.123 Huawei', 'C1.2.123K', 1, 'number'],
    ['C1.1.234P', 'C1.1.234P', 2, 'exact'],
    ['C1.1.354K', 'C1.1.354K', 3, 'exact'],
    ['C1.1.240 Apple', 'C1.1.240K', 2, 'number'],
    ['C1.3.361', 'C1.3.361', 3, 'exact'],
    ['C1.3.365L', 'C1.3.365L', 3, 'exact'],
  ])('selects %s on its actual floor', (input, id, floor, match) => {
    expect(getCampusRoom(input)).toMatchObject({ id, floor, match, sourceLabel: id });
  });

  it('keeps mismatched timetable and source codes distinct', () => {
    expect(getCampusRoom('C1.2.221K (Главный корпус)')).toMatchObject({
      requestedLabel: 'C1.2.221K',
      sourceLabel: 'C1.2.221P',
      match: 'number',
    });
    expect(getCampusRoom('C1.1.221P')?.id).toBe('C1.1.221P');
    expect(getCampusRoom('C1.3.221K')?.id).toBe('C1.3.221K');
  });

  it('accepts case, spacing, and common Cyrillic code characters', () => {
    expect(getCampusRoom('  с1 . 1 . 366р  ')?.id).toBe('C1.1.366P');
    expect(getCampusRoom('c1.1.354к')?.id).toBe('C1.1.354K');
  });

  it.each([
    '',
    '366P',
    '1.366P',
    'C1.1.3660',
    'C1.1.366PX',
    'C1.1.366X',
    'C1.1.399',
    'C1.4.366P',
    'C2.1.366P',
    'C1.1.466P',
    'C1.1.366P / C1.1.354K',
    'C1.1.366P C1.1.354K',
    'C1.1.366P<script>alert(1)</script>',
    'C1.1.366P"] [data-room-id="C1.1.354K',
    '\nC1.1.366P\0',
    'x'.repeat(241),
  ])('does not guess a room for unsafe/unknown/ambiguous input %s', (input) => {
    expect(getCampusRoom(input)).toBeNull();
  });
});

describe('vendored campus SVG safety and index integrity', () => {
  const allowedTags = new Set([
    'svg',
    'g',
    'path',
    'polygon',
    'polyline',
    'line',
    'rect',
    'text',
    'circle',
    'ellipse',
  ]);
  const allowedAttributes = new Set([
    'xmlns',
    'viewBox',
    'id',
    'data-room-id',
    'class',
    'd',
    'points',
    'transform',
    'x',
    'y',
    'x1',
    'y1',
    'x2',
    'y2',
    'width',
    'height',
    'rx',
    'ry',
    'cx',
    'cy',
    'r',
    'fill',
    'stroke',
  ]);

  it('ships only balanced passive SVG with no executable or external content', () => {
    for (const svg of Object.values(CAMPUS_FLOOR_SVGS)) {
      expect(svg).not.toMatch(
        /<\?|<!|&(?:#|[a-z]+;)|url\s*\(|javascript:|data:|foreignObject|<script|<style/i,
      );
      const stack: string[] = [];
      for (const token of svg.matchAll(/<(\/?)([A-Za-z][\w-]*)([^>]*)>/g)) {
        const [, closing, tag, attributes] = token;
        expect(allowedTags.has(tag)).toBe(true);
        if (closing) {
          expect(stack.pop()).toBe(tag);
          continue;
        }
        stack.push(tag);
        for (const attr of attributes.matchAll(/([\w-]+)="([^"]*)"/g)) {
          expect(allowedAttributes.has(attr[1])).toBe(true);
          if (attr[1] !== 'xmlns') expect(attr[2]).not.toMatch(/https?:|\/\//i);
        }
        expect(attributes.replace(/\s+[\w-]+="[^"]*"/g, '').trim()).toBe('');
      }
      expect(stack).toEqual([]);
      expect(svg).toContain('viewBox="0 0 924.69 396.16"');
    }
  });

  it('every selectable room maps to exactly one real group on the correct floor', () => {
    expect(CAMPUS_ROOMS).toHaveLength(258);
    expect(new Set(CAMPUS_ROOMS.map(({ id }) => id)).size).toBe(CAMPUS_ROOMS.length);
    for (const room of CAMPUS_ROOMS) {
      const svg = CAMPUS_FLOOR_SVGS[room.floor];
      expect(svg.split(`data-room-id="${room.id}"`)).toHaveLength(2);
      expect(getCampusRoom(room.id)).toMatchObject({
        id: room.id,
        floor: room.floor,
        match: 'exact',
      });
      expect(Number(room.id.split('.')[2][0])).toBe(room.floor);
    }
    const sourceGroups = Object.values(CAMPUS_FLOOR_SVGS).flatMap((svg) =>
      [...svg.matchAll(/data-room-id="([^"]+)"/g)].map((match) => match[1]),
    );
    expect(sourceGroups.sort()).toEqual(CAMPUS_ROOMS.map(({ id }) => id).sort());
  });
});
