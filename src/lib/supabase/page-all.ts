/**
 * PostgREST answers at most 1000 rows per request (the project's max_rows) -
 * a plain select over a whole population silently stops there. The community
 * passed 1000 eligible members in 12/2026 and the last names by alphabet
 * vanished from the portal, from the candidate pickers and from every send to
 * a client. Read in pages until a short one. `page` must build a FRESH query
 * each time, ordered deterministically (name, then id) so the pages stay
 * disjoint. A failed page throws - never a silently shorter list.
 */
export async function pageAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  size = 1000
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}
