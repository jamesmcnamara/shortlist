// @vitest-environment jsdom

import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCacheProvider } from "./cache-provider";

const theatreKey = "/api/theatres";
const detailKey = "/api/theatres/1";

async function reload(userId?: string) {
  const cache = createCacheProvider(userId);
  await cache.hydrate();
  return cache;
}

describe("persistent SWR cache provider", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("removes only the signed-in account's obsolete SWR localStorage keys", async () => {
    const obsolete = [
      "shortlist:swr-cache:alice",
      "shortlist:swr-cache:v2:alice",
    ];
    const retained = [
      "shortlist:swr-cache:v2:bob",
      "shortlist:recent-movies:v1",
      "unrelated",
    ];
    [...obsolete, ...retained].forEach((key) =>
      localStorage.setItem(key, "old"),
    );

    expect((await reload("alice")).size).toBe(0);
    obsolete.forEach((key) => expect(localStorage.getItem(key)).toBeNull());
    retained.forEach((key) => expect(localStorage.getItem(key)).toBe("old"));
  });

  it("persists refreshed data without rewriting another entry on disk", async () => {
    const first = await reload("alice");
    first.set(theatreKey, { data: ["old"], _k: theatreKey });
    first.set(detailKey, { data: "old detail" });
    const second = await reload("alice");
    expect(second.get(theatreKey)).toEqual({ data: ["old"], _k: theatreKey });

    second.set(detailKey, { data: "new detail" });
    first.set(theatreKey, { data: ["fresh"], _k: theatreKey });

    const afterRefresh = await reload("alice");
    expect(afterRefresh.get(theatreKey)).toEqual({
      data: ["fresh"],
      _k: theatreKey,
    });
    expect(afterRefresh.get(detailKey)?.data).toBe("new detail");
  });

  it("does not restore data over live updates or invalidations during hydration", async () => {
    const first = await reload("alice");
    first.set(theatreKey, { data: "old" });
    first.set(detailKey, { data: "old detail" });
    first.set("/api/theatres/2", { data: "deleted" });
    first.set("/api/theatres/3", { data: "unchanged" });

    const next = createCacheProvider("alice");
    const pending = next.hydrate();
    next.set(theatreKey, { data: "fresh" });
    next.set(detailKey, { data: undefined });
    next.delete("/api/theatres/2");
    await pending;

    expect(next.get(theatreKey)?.data).toBe("fresh");
    expect(next.get(detailKey)?.data).toBeUndefined();
    expect(next.has("/api/theatres/2")).toBe(false);
    expect(next.get("/api/theatres/3")?.data).toBe("unchanged");
    const afterInvalidation = await reload("alice");
    expect(afterInvalidation.has(detailKey)).toBe(false);
    expect(afterInvalidation.has("/api/theatres/2")).toBe(false);
  });

  it("keeps memory-only entries and request state out of IndexedDB", async () => {
    const cache = await reload("alice");
    const excluded = [
      "/api/tmdb/search?query=alien&page=1",
      "$inf$/api/tmdb/search?query=alien&page=1",
      "/data/oscars.json?v=1",
    ];
    excluded.forEach((key) => cache.set(key, { data: [1] }));
    cache.set(detailKey, { _k: detailKey });
    cache.set(theatreKey, { data: [2], _k: theatreKey, isValidating: true });

    excluded.forEach((key) => expect(cache.get(key)?.data).toEqual([1]));
    expect([...(await reload("alice"))]).toEqual([
      [theatreKey, { data: [2], _k: theatreKey }],
    ]);
  });

  it("isolates accounts and clears only the caller's saved entries", async () => {
    const alice = await reload("alice");
    const bob = await reload("bob");
    const anonymous = await reload();
    alice.set(theatreKey, { data: "Alice" });
    bob.set(theatreKey, { data: "Bob" });

    expect((await reload()).has(theatreKey)).toBe(false);
    anonymous.set(theatreKey, { data: "public data" });
    expect((await reload()).has(theatreKey)).toBe(false);
    expect((await reload("alice")).get(theatreKey)?.data).toBe("Alice");
    expect((await reload("bob")).get(theatreKey)?.data).toBe("Bob");

    const nextAlice = createCacheProvider("alice");
    const pending = nextAlice.hydrate();
    nextAlice.clear();
    await pending;

    expect(nextAlice.size).toBe(0);
    expect((await reload("alice")).size).toBe(0);
    expect((await reload("bob")).get(theatreKey)?.data).toBe("Bob");
  });

  it("keeps other entries durable when one write fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const cache = await reload("alice");
    const uncloneable = () => "not a serializable API response";
    cache.set(detailKey, { data: uncloneable });
    cache.set(theatreKey, { data: "fresh" });

    const next = await reload("alice");
    expect(cache.get(detailKey)?.data).toBe(uncloneable);
    expect(next.has(detailKey)).toBe(false);
    expect(next.get(theatreKey)?.data).toBe("fresh");
    expect(log).toHaveBeenCalledWith(
      "Unable to save the SWR cache.",
      expect.objectContaining({ name: "DataCloneError" }),
    );
  });
});
