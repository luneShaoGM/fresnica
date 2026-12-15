import { useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

type Range = Readonly<{ top: number; height: number }>;
type RowPosition = Range & Readonly<{ group?: string }>;
type LayoutSession = {
  owner: object;
  scope: string;
  id: number;
  rows: Map<string, RowPosition>;
  groupTops: Map<string, number>;
};

export function intersectingRows(rows: ReadonlyMap<string, Range>, viewport: Range, contentTop: number): string[] {
  if (viewport.height <= 0) return [];
  const top = viewport.top - contentTop;
  const bottom = top + viewport.height;
  return Array.from(rows, ([key, row]) =>
    row.height > 0 && row.top < bottom && row.top + row.height > top ? key : undefined,
  ).filter((key): key is string => key !== undefined);
}

// Measure actual layout instead of estimating heights or downloading every
// mounted row. Grouped rows are relative to their grid, not the scroll content.
export function useCatalogViewport(owner: object, scope: string) {
  const current = useRef<LayoutSession>({ owner, scope, id: 0, rows: new Map(), groupTops: new Map() });
  if (current.current.owner !== owner || current.current.scope !== scope) {
    current.current = { owner, scope, id: current.current.id + 1, rows: new Map(), groupTops: new Map() };
  }
  const session = current.current;
  const viewport = useRef<Range>({ top: 0, height: 0 });
  const contentTop = useRef(0);
  const [visible, setVisible] = useState<{ session: LayoutSession; keys: readonly string[] }>({
    session,
    keys: [],
  });

  function publish() {
    if (current.current !== session) return;
    const rows = new Map<string, Range>();
    for (const [key, row] of session.rows) {
      const groupTop = row.group === undefined ? 0 : session.groupTops.get(row.group);
      if (groupTop !== undefined) rows.set(key, { top: groupTop + row.top, height: row.height });
    }
    const keys = intersectingRows(rows, viewport.current, contentTop.current);
    setVisible(previous =>
      previous.session === session &&
      previous.keys.length === keys.length &&
      previous.keys.every((key, index) => key === keys[index])
        ? previous
        : { session, keys },
    );
  }

  return {
    rowKey: (key: string) => session.id + ':' + key,
    visible: (key: string) => visible.session === session && visible.keys.includes(key),
    onViewportLayout: (event: LayoutChangeEvent) => {
      if (current.current !== session) return;
      viewport.current = { ...viewport.current, height: event.nativeEvent.layout.height };
      publish();
    },
    onContentLayout: (event: LayoutChangeEvent) => {
      if (current.current !== session) return;
      contentTop.current = event.nativeEvent.layout.y;
      publish();
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (current.current !== session) return;
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      viewport.current = { top: contentOffset.y, height: layoutMeasurement.height };
      publish();
    },
    onGroupLayout: (group: string) => (event: LayoutChangeEvent) => {
      if (current.current !== session) return;
      session.groupTops.set(group, event.nativeEvent.layout.y);
      publish();
    },
    onRowLayout: (key: string, group?: string) => (event: LayoutChangeEvent) => {
      if (current.current !== session) return;
      const { y, height } = event.nativeEvent.layout;
      session.rows.set(key, { top: y, height, group });
      publish();
    },
  };
}
