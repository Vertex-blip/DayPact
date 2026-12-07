import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Building2, LocateFixed, Map, MapPin, Minus, Plus } from 'lucide-react';
import type { Locale } from '../../../shared/contracts';
import { CAMPUS_FLOOR_SVGS, CAMPUS_VIEWBOX, getCampusRoom } from './mapData';
import './campus.css';

type Camera = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

const labels = {
  kk: {
    title: 'Кабинет картада',
    floor: 'қабат',
    block: 'Блок',
    zoomIn: 'Жақындату',
    zoomOut: 'Алыстату',
    center: 'Менің кабинетім',
    overview: 'Бүкіл қабат',
    hint: 'Көк түспен белгіленген · Картаны жылжытып, үлкейте аласың',
    missing: 'Бұл кабинет картадан табылмады',
    missingNote: 'Кабинет нөмірін сабақ мәліметінен тексер. Басқа кабинет белгіленбейді.',
    alias: 'Блок пен кабинет нөмірі сәйкес. Картадағы атауы:',
    source: 'AITU Map · © 2023 Yuujiso',
    date: 'Қабат сызбасы — 2023. Кабинет атаулары өзгеруі мүмкін.',
    mapLabel: 'AITU қабатының картасы. Жылжыту үшін бағыттау пернелерін қолдан.',
  },
  ru: {
    title: 'Кабинет на карте',
    floor: 'этаж',
    block: 'Блок',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    center: 'Мой кабинет',
    overview: 'Весь этаж',
    hint: 'Выделен синим · Карту можно двигать и увеличивать',
    missing: 'Этот кабинет не найден на карте',
    missingNote: 'Проверь номер в информации о занятии. Другой кабинет не отмечен.',
    alias: 'Блок и номер кабинета совпадают. Название на карте:',
    source: 'AITU Map · © 2023 Yuujiso',
    date: 'План этажа — 2023 год. Названия кабинетов могли измениться.',
    mapLabel: 'Карта этажа AITU. Для перемещения используй клавиши со стрелками.',
  },
} as const;

/** Locally bundled, audited floor artwork only; no timetable data leaves DayPact. */
export function CampusMap({ room, locale }: { room: string; locale: Locale; campus?: string }) {
  const t = labels[locale];
  const match = useMemo(() => getCampusRoom(room), [room]);
  const floorMarkup = match ? CAMPUS_FLOOR_SVGS[match.floor] : '';
  const markup = useMemo(() => ({ __html: floorMarkup }), [floorMarkup]);
  const viewport = useRef<HTMLDivElement>(null);
  const artwork = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera>({ ...CAMPUS_VIEWBOX });
  const target = useRef<DOMRect | null>(null);
  const pointers = useRef(new globalThis.Map<number, Point>());
  const paint = useRef<(next: Camera) => void>(() => {});
  const recenter = useRef<() => void>(() => {});
  const showFloor = useRef<() => void>(() => {});
  const hintId = useId();

  useLayoutEffect(() => {
    const area = viewport.current;
    const svg = artwork.current?.querySelector('svg');
    target.current = null;
    pointers.current.clear();
    if (!area || !svg || !match) return;

    // The selector is constant. User room text is never inserted in HTML or a selector.
    const rooms = svg.querySelectorAll<SVGGraphicsElement>('[data-room-id]');
    let selected: SVGGraphicsElement | undefined;
    for (const candidate of rooms) {
      const isTarget = candidate.getAttribute('data-room-id') === match.id;
      candidate.toggleAttribute('data-selected', isTarget);
      if (isTarget) {
        candidate.setAttribute('data-selected', 'true');
        selected = candidate;
      }
    }
    if (!selected) return;
    target.current = selected.getBBox();
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    const aspect = () => Math.max(0.4, area.clientWidth / Math.max(1, area.clientHeight));
    paint.current = (next) => {
      const width = Math.min(1300, Math.max(70, next.width));
      const height = width / aspect();
      const x = Math.max(-width * 0.75, Math.min(CAMPUS_VIEWBOX.width - width * 0.25, next.x));
      const y = Math.max(-height * 0.75, Math.min(CAMPUS_VIEWBOX.height - height * 0.25, next.y));
      camera.current = { x, y, width, height };
      svg.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
    };
    recenter.current = () => {
      const box = target.current;
      if (!box) return;
      const width = Math.max(180, box.width * 5, box.height * aspect() * 5);
      const height = width / aspect();
      paint.current({
        x: box.x + box.width / 2 - width / 2,
        y: box.y + box.height / 2 - height / 2,
        width,
        height,
      });
    };
    showFloor.current = () => {
      const width = Math.max(CAMPUS_VIEWBOX.width + 36, (CAMPUS_VIEWBOX.height + 36) * aspect());
      const height = width / aspect();
      paint.current({
        x: (CAMPUS_VIEWBOX.width - width) / 2,
        y: (CAMPUS_VIEWBOX.height - height) / 2,
        width,
        height,
      });
    };
    recenter.current();
    let lastWidth = area.clientWidth;
    const observer = new ResizeObserver(() => {
      if (lastWidth === area.clientWidth) return;
      lastWidth = area.clientWidth;
      const old = camera.current;
      const height = old.width / aspect();
      paint.current({ ...old, y: old.y + (old.height - height) / 2, height });
    });
    observer.observe(area);
    return () => {
      observer.disconnect();
      pointers.current.clear();
      paint.current = () => {};
      recenter.current = () => {};
      showFloor.current = () => {};
    };
  }, [match, floorMarkup]);

  function zoom(factor: number) {
    const old = camera.current;
    const width = Math.min(1300, Math.max(70, old.width * factor));
    const height = old.height * (width / old.width);
    paint.current({
      x: old.x + (old.width - width) / 2,
      y: old.y + (old.height - height) / 2,
      width,
      height,
    });
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    const area = viewport.current;
    if (!previous || !area) return;
    const before = [...pointers.current.values()];
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = [...pointers.current.values()];
    const rect = area.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const old = camera.current;
    if (before.length === 2) {
      const oldDistance = Math.hypot(before[0].x - before[1].x, before[0].y - before[1].y);
      const distance = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
      if (oldDistance < 1 || distance < 1) return;
      const width = Math.min(1300, Math.max(70, old.width * (oldDistance / distance)));
      const height = old.height * (width / old.width);
      const oldMid = {
        x: (before[0].x + before[1].x) / 2 - rect.left,
        y: (before[0].y + before[1].y) / 2 - rect.top,
      };
      const mid = {
        x: (after[0].x + after[1].x) / 2 - rect.left,
        y: (after[0].y + after[1].y) / 2 - rect.top,
      };
      paint.current({
        x: old.x + (oldMid.x / rect.width) * old.width - (mid.x / rect.width) * width,
        y: old.y + (oldMid.y / rect.height) * old.height - (mid.y / rect.height) * height,
        width,
        height,
      });
    } else if (before.length === 1) {
      paint.current({
        ...old,
        x: old.x - ((event.clientX - previous.x) / rect.width) * old.width,
        y: old.y - ((event.clientY - previous.y) / rect.height) * old.height,
      });
    }
  }

  function endPointer(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const old = camera.current;
    if (event.key === '+' || event.key === '=') zoom(0.75);
    else if (event.key === '-') zoom(1.333);
    else if (event.key === 'Home') recenter.current();
    else if (event.key === 'ArrowLeft') paint.current({ ...old, x: old.x - old.width * 0.15 });
    else if (event.key === 'ArrowRight') paint.current({ ...old, x: old.x + old.width * 0.15 });
    else if (event.key === 'ArrowUp') paint.current({ ...old, y: old.y - old.height * 0.15 });
    else if (event.key === 'ArrowDown') paint.current({ ...old, y: old.y + old.height * 0.15 });
    else return;
    event.preventDefault();
  }

  return (
    <section
      className="campus-map"
      data-testid="campus-map"
      data-room-id={match?.id ?? ''}
      data-floor={match?.floor ?? ''}
      aria-label={t.title}
    >
      <header className="campus-map-heading">
        <span>
          <Building2 size={18} />
          <strong>{t.title}</strong>
        </span>
        {match && (
          <span className="campus-map-floor">
            {match.floor} {t.floor}
          </span>
        )}
      </header>
      {match ? (
        <>
          <div className="campus-map-frame">
            <div
              className="campus-map-canvas"
              ref={viewport}
              role="region"
              tabIndex={0}
              aria-label={`${t.mapLabel} ${match.sourceLabel}`}
              aria-describedby={hintId}
              onKeyDown={keyboard}
              onPointerDown={pointerDown}
              onPointerMove={pointerMove}
              onPointerUp={endPointer}
              onPointerCancel={endPointer}
              onLostPointerCapture={endPointer}
            >
              {/* SVG strings are fixed audited local build assets, never user/remote markup. */}
              <div className="campus-map-art" ref={artwork} dangerouslySetInnerHTML={markup} />
            </div>
            <div className="campus-map-room-badge" aria-hidden="true">
              <MapPin size={14} />
              <span>{match.sourceLabel}</span>
            </div>
            <span className="campus-map-block">
              {t.block} {match.block}
            </span>
            <div className="campus-map-zoom">
              <button type="button" aria-label={t.zoomIn} onClick={() => zoom(0.75)}>
                <Plus size={21} />
              </button>
              <button type="button" aria-label={t.zoomOut} onClick={() => zoom(1.333)}>
                <Minus size={21} />
              </button>
            </div>
          </div>
          <div className="campus-map-actions">
            <button type="button" onClick={() => recenter.current()}>
              <LocateFixed size={17} />
              {t.center}
            </button>
            <button type="button" onClick={() => showFloor.current()}>
              <Map size={17} />
              {t.overview}
            </button>
          </div>
          <p className="campus-map-hint" id={hintId}>
            {t.hint}
          </p>
          {match.match === 'number' && (
            <p className="campus-map-alias">
              {t.alias} <strong>{match.sourceLabel}</strong>
            </p>
          )}
        </>
      ) : (
        <div className="campus-map-empty">
          <MapPin size={24} />
          <strong>{t.missing}</strong>
          <p>{t.missingNote}</p>
        </div>
      )}
      <footer className="campus-map-credit">
        <span>{t.source}</span>
        <span>{t.date}</span>
      </footer>
    </section>
  );
}
