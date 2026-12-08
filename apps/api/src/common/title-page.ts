import { decodeCursor, pageOf } from "@pureportal/api";
import * as z from "zod";

const titleCursor = z.object({ title: z.string(), id: z.string() });

export function titlePage<TItem extends { id: string; title: string }>(
  items: TItem[],
  limit: number,
  cursor: string | undefined
) {
  const after = decodeCursor(cursor, titleCursor);
  const key = (item: { id: string; title: string }) =>
    `${item.title.toLowerCase()}\u0000${item.id}`;
  const sorted = items
    .filter((item) => !after || key(item) > key(after))
    .toSorted((left, right) => key(left).localeCompare(key(right)));
  return pageOf(sorted.slice(0, limit + 1), limit, (last) => ({ title: last.title, id: last.id }));
}
