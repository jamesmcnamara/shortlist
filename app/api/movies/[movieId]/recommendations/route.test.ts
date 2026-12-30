import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/src/db/test-db";
import { setDbForTesting, type DB } from "@/src/db/client";
import { authUsers } from "@/src/db/neon-auth-schema";
import { movies, recommendations } from "@/src/db/schema";
import type { RecommendationGroup } from "@/app/lib/recommendations";
import { DELETE, GET, PATCH, POST } from "./route";

const mocks = vi.hoisted(() => ({ userId: null as string | null }));
vi.mock("@/lib/auth/server", () => ({
  getSession: async () =>
    mocks.userId ? { user: { id: mocks.userId } } : null,
}));

const ME = "00000000-0000-4000-8000-000000000001";
const AMY = "00000000-0000-4000-8000-000000000002";
const BO = "00000000-0000-4000-8000-000000000003";

let db: TestDb;
let close: () => Promise<void>;
let se7en: number;
let zodiac: number;
let prisoners: number;

const context = (movieId: number) => ({
  params: Promise.resolve({ movieId: String(movieId) }),
});
const send = (
  handler: typeof POST,
  body: unknown,
  { movieId = se7en, method = "POST" } = {},
) =>
  handler(
    new Request("http://test", { method, body: JSON.stringify(body) }),
    context(movieId),
  );
const list = async (movieId = se7en) => {
  const response = await GET(new Request("http://test"), context(movieId));
  return (await response.json()) as RecommendationGroup[];
};
const recommend = (
  userId: string,
  recommendedMovieId: number,
  reason: string,
) =>
  db
    .insert(recommendations)
    .values({ movieId: se7en, recommendedMovieId, userId, reason })
    .returning()
    .then(([row]) => row);

beforeEach(async () => {
  const created = await createTestDb();
  db = created.db;
  close = () => created.client.close();
  setDbForTesting(() => db as unknown as DB);
  mocks.userId = ME;
  await db.insert(authUsers).values([
    { id: ME, name: "Me", email: "me@example.com" },
    { id: AMY, name: "Amy", email: "amy@example.com" },
    { id: BO, name: "Bo", email: "bo@example.com" },
  ]);
  [{ id: se7en }, { id: zodiac }, { id: prisoners }] = await db
    .insert(movies)
    .values(
      ["Se7en", "Zodiac", "Prisoners"].map((title, index) => ({
        details: { title, release_date: `200${index}-01-01` },
        ratings: {},
      })),
    )
    .returning({ id: movies.id });
});

afterEach(async () => {
  await close();
});

describe("GET recommendations", () => {
  it("groups by movie, most recommended first, with the viewer's reason leading", async () => {
    await recommend(AMY, prisoners, "Another missing-person spiral.");
    await recommend(ME, zodiac, "Fincher's other obsession movie.");
    await recommend(BO, zodiac, "Even bleaker.");
    mocks.userId = null;
    const signedOut = await list();
    mocks.userId = ME;

    expect(signedOut.map(({ movie }) => movie.title)).toEqual([
      "Zodiac",
      "Prisoners",
    ]);
    expect(signedOut[0].recommendations.map(({ author }) => author.id)).toEqual(
      [BO, ME],
    );
    expect(
      (await list())[0].recommendations.map(({ author }) => author.id),
    ).toEqual([ME, BO]);
    expect(signedOut[0].movie).toMatchObject({ id: zodiac, year: "2001" });
  });

  it("only returns recommendations from the requested movie", async () => {
    await recommend(AMY, zodiac, "Same detectives energy.");

    expect(await list(zodiac)).toEqual([]);
  });
});

describe("POST recommendations", () => {
  it("requires sign-in", async () => {
    mocks.userId = null;
    const response = await send(POST, {
      recommendedMovieId: zodiac,
      reason: "Yes.",
    });

    expect(response.status).toBe(401);
  });

  it("saves a recommendation with a reason", async () => {
    const response = await send(POST, {
      recommendedMovieId: zodiac,
      reason: "  Fincher again.  ",
    });

    expect(response.status).toBe(201);
    expect((await list())[0].recommendations[0].reason).toBe("Fincher again.");
  });

  it("saves a recommendation without a reason", async () => {
    const response = await send(POST, {
      recommendedMovieId: zodiac,
      reason: "   ",
    });

    expect(response.status).toBe(201);
    expect((await list())[0].recommendations[0].reason).toBeNull();
  });

  it("rejects self-recommendations and missing movies", async () => {
    const statuses = await Promise.all(
      [
        { recommendedMovieId: se7en, reason: "It's great." },
        { recommendedMovieId: 999_999, reason: "Hm." },
      ].map(async (body) => (await send(POST, body)).status),
    );

    expect(statuses).toEqual([400, 404]);
    expect(await list()).toEqual([]);
  });

  it("rejects a second recommendation of the same movie by the same person", async () => {
    await recommend(ME, zodiac, "First take.");
    const response = await send(POST, {
      recommendedMovieId: zodiac,
      reason: "Second take.",
    });

    expect(response.status).toBe(409);
    expect((await list())[0].recommendations).toHaveLength(1);
  });
});

describe("editing and removing", () => {
  it("lets authors edit and remove only their own recommendations", async () => {
    const mine = await recommend(ME, zodiac, "Original.");
    const amys = await recommend(AMY, zodiac, "Amy's take.");

    expect(
      (
        await send(
          PATCH,
          { id: amys.id, reason: "Hijacked." },
          { method: "PATCH" },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await send(
          PATCH,
          { id: mine.id, reason: "Edited." },
          { method: "PATCH" },
        )
      ).status,
    ).toBe(204);
    const remove = (id: number) =>
      DELETE(
        new Request(`http://test?id=${id}`, { method: "DELETE" }),
        context(se7en),
      );
    expect((await remove(amys.id)).status).toBe(404);

    expect(
      (await list())[0].recommendations.map(({ reason }) => reason),
    ).toEqual(["Edited.", "Amy's take."]);
    expect((await remove(mine.id)).status).toBe(204);
    expect(
      (await list())[0].recommendations.map(({ author }) => author.id),
    ).toEqual([AMY]);
  });

  it("does not edit a recommendation through another movie's route", async () => {
    const mine = await recommend(ME, zodiac, "Original.");
    const response = await send(
      PATCH,
      { id: mine.id, reason: "Moved." },
      { movieId: prisoners, method: "PATCH" },
    );

    expect(response.status).toBe(404);
  });
});
