import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  centeredPositions,
  dragPosition,
  manifestFor,
  rangeFor,
  ranges,
  readManifest,
} from "./model.js";
import { createHandler } from "./server.js";

describe("aspect ratio ranges", () => {
  test("assigns boundaries without gaps and handles rotated Fold viewports", () => {
    expect(rangeFor(476, 752)).toBe("portrait");
    expect(rangeFor(704, 933)).toBe("portrait");
    expect(rangeFor(85, 100)).toBe("balanced");
    expect(rangeFor(1199, 1000)).toBe("balanced");
    expect(rangeFor(120, 100)).toBe("landscape");
    expect(rangeFor(752, 476)).toBe("landscape");
    expect(rangeFor(933, 704)).toBe("landscape");
  });
});

describe("cover crop dragging", () => {
  test("moves the image with the pointer, leaves a fitted axis unchanged, and clamps edges", () => {
    const image = { width: 1600, height: 900 };
    const viewport = { width: 400, height: 800 };
    const start = { x: 50, y: 35 };
    const result = dragPosition(start, { x: 100, y: 80 }, image, viewport);
    const overflow = 1600 * (800 / 900) - 400;
    expect(result.x).toBeCloseTo(50 - (100 / overflow) * 100);
    expect(result.y).toBe(35);
    expect(start).toEqual({ x: 50, y: 35 });
    expect(dragPosition(start, { x: 10000, y: 0 }, image, viewport).x).toBe(0);
    expect(dragPosition(start, { x: -10000, y: 0 }, image, viewport).x).toBe(
      100,
    );
  });

  test("handles vertical overflow and matching aspect ratios", () => {
    expect(
      dragPosition(
        { x: 50, y: 50 },
        { x: 100, y: -50 },
        { width: 600, height: 800 },
        { width: 1200, height: 600 },
      ),
    ).toEqual({ x: 50, y: 55 });
    expect(
      dragPosition(
        { x: 50, y: 50 },
        { x: 100, y: 100 },
        { width: 1600, height: 900 },
        { width: 800, height: 450 },
      ),
    ).toEqual({ x: 50, y: 50 });
  });
});

describe("manifest artifacts", () => {
  const image = {
    src: "/backdrops/test.webp",
    width: 1600,
    height: 900,
    url: "blob:local-only",
    positions: {
      ...centeredPositions(),
      portrait: { x: 32.123456, y: 50 },
    },
    suitableFor: ["portrait", "landscape"],
  };

  test("round-trips the folder and crops without exporting browser image data", () => {
    const manifest = manifestFor([image], "/stills");
    expect(manifest.directory).toBe("/stills");
    expect(manifest.ranges.portrait).toBe(ranges.portrait.media);
    expect(manifest.backdrops[0].positions.portrait.x).toBe(32.12);
    expect(JSON.stringify(manifest)).not.toContain("blob:");
    expect(readManifest(JSON.parse(JSON.stringify(manifest)))).toEqual({
      directory: "/stills",
      images: manifest.backdrops,
    });
    const { directory, ...withoutDirectory } = manifest;
    expect(readManifest(withoutDirectory).directory).toBe("/backdrops");
  });

  test("rejects malformed manifests and paths that escape public/", () => {
    const manifest = manifestFor([image], "/backdrops");
    expect(() => readManifest({ ...manifest, version: 2 })).toThrow();
    expect(() => readManifest({ ...manifest, ranges: {} })).toThrow();
    for (const directory of ["/", "backdrops", "/../secrets", "/a/%2e%2e"]) {
      expect(() => readManifest({ ...manifest, directory })).toThrow();
    }
    for (const patch of [
      { positions: {} },
      { suitableFor: ["phone"] },
      { width: 0 },
      { src: "//example.com/image.webp" },
      { src: "/backdrops/%2e%2e/%2e%2e/package.json" },
      { src: "/backdrops/a%2Fb.png" },
      { positions: { ...image.positions, portrait: { x: -1, y: 50 } } },
    ]) {
      expect(() =>
        readManifest({ ...manifest, backdrops: [{ ...image, ...patch }] }),
      ).toThrow();
    }
    expect(() =>
      readManifest({ ...manifest, backdrops: [image, image] }),
    ).toThrow();
  });
});

describe("local server", () => {
  const withPublicDir = async (run) => {
    const publicDir = await mkdtemp(join(tmpdir(), "backdrop-editor-"));
    try {
      await mkdir(join(publicDir, "backdrops"));
      await writeFile(join(publicDir, "backdrops", "b roll.png"), "png");
      await writeFile(join(publicDir, "backdrops", "a.webp"), "webp");
      await writeFile(join(publicDir, "backdrops", "notes.txt"), "text");
      await writeFile(join(publicDir, "secret.json"), "{}");
      const handle = createHandler(publicDir);
      const request = (path, init) =>
        handle(new Request(`http://localhost:3040${path}`, init));
      await run({ publicDir, request });
    } finally {
      await rm(publicDir, { recursive: true, force: true });
    }
  };
  const save = (body, headers = {}) => ({
    method: "PUT",
    headers: {
      Origin: "http://localhost:3040",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });

  test("serves editor assets and only images inside public/", () =>
    withPublicDir(async ({ request }) => {
      expect((await request("/")).status).toBe(200);
      expect((await request("/model.js")).status).toBe(200);
      expect((await request("/README.md")).status).toBe(404);
      expect((await request("/files/backdrops/b%20roll.png")).status).toBe(200);
      expect((await request("/files/backdrops/notes.txt")).status).toBe(404);
      expect((await request("/files/secret.json")).status).toBe(404);
      expect((await request("/files/%2e%2e/package.json")).status).toBe(404);
      expect((await request("/", { method: "POST" })).status).toBe(405);
      const rebound = await createHandler()(
        new Request("http://attacker.example:3040/api/state"),
      );
      expect(rebound.status).toBe(403);
    }));

  test("lists the manifest folder's images without a manifest file", () =>
    withPublicDir(async ({ request }) => {
      const state = await (await request("/api/state")).json();
      expect(state).toEqual({
        directory: "/backdrops",
        images: [],
        files: ["/backdrops/a.webp", "/backdrops/b%20roll.png"],
        needsSave: true,
      });
    }));

  test("asks to save a manifest until it records its folder", () =>
    withPublicDir(async ({ publicDir, request }) => {
      const manifestPath = join(publicDir, "backdrops.json");
      const manifest = manifestFor([], "/backdrops");
      const { directory, ...withoutDirectory } = manifest;
      await writeFile(manifestPath, JSON.stringify(withoutDirectory));
      expect((await (await request("/api/state")).json()).needsSave).toBe(true);
      await writeFile(manifestPath, JSON.stringify(manifest));
      expect((await (await request("/api/state")).json()).needsSave).toBe(
        false,
      );
    }));

  test("saves a validated, formatted manifest from the editor only", () =>
    withPublicDir(async ({ publicDir, request }) => {
      const manifest = manifestFor(
        [
          {
            src: "/backdrops/a.webp",
            width: 1600,
            height: 900,
            suitableFor: ["landscape"],
            positions: centeredPositions(),
          },
        ],
        "/backdrops",
      );
      const manifestPath = join(publicDir, "backdrops.json");
      expect(
        (
          await request(
            "/api/manifest",
            save(manifest, { Origin: "https://evil.example" }),
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await request(
            "/api/manifest",
            save(manifest, { "Content-Type": "text/plain" }),
          )
        ).status,
      ).toBe(415);
      expect(
        (
          await request(
            "/api/manifest",
            save({ ...manifest, directory: "/.." }),
          )
        ).status,
      ).toBe(400);
      expect(await readFile(manifestPath, "utf8").catch(() => null)).toBeNull();

      expect(
        (await request("/api/manifest", save({ ...manifest, extra: 1 })))
          .status,
      ).toBe(200);
      const saved = await readFile(manifestPath, "utf8");
      expect(JSON.parse(saved)).toEqual(manifest);
      expect(saved).toContain('"suitableFor": ["landscape"]');
      const state = await (await request("/api/state")).json();
      expect(state.images).toEqual(manifest.backdrops);
    }));

  test("deletes only folder images that aren't in the saved manifest", () =>
    withPublicDir(async ({ publicDir, request }) => {
      const remove = (src, headers = {}) =>
        request("/api/image", {
          ...save({ src }, headers),
          method: "DELETE",
        });
      const exists = (name) =>
        readFile(join(publicDir, "backdrops", name)).then(
          () => true,
          () => false,
        );
      await writeFile(
        join(publicDir, "backdrops.json"),
        JSON.stringify(
          manifestFor(
            [
              {
                src: "/backdrops/a.webp",
                width: 1600,
                height: 900,
                suitableFor: ["landscape"],
                positions: centeredPositions(),
              },
            ],
            "/backdrops",
          ),
        ),
      );

      expect(
        (
          await remove("/backdrops/b%20roll.png", {
            Origin: "https://evil.example",
          })
        ).status,
      ).toBe(403);
      expect((await remove("/backdrops/a.webp")).status).toBe(409);
      for (const src of [
        "/backdrops/notes.txt",
        "/secret.json",
        "/backdrops/%2e%2e/secret.json",
        "/backdrops/missing.png",
      ]) {
        expect((await remove(src)).status).toBe(404);
      }
      expect(await exists("a.webp")).toBe(true);
      expect(await exists("notes.txt")).toBe(true);
      expect(await readFile(join(publicDir, "secret.json"), "utf8")).toBe("{}");

      expect((await remove("/backdrops/b%20roll.png")).status).toBe(200);
      expect(await exists("b roll.png")).toBe(false);
    }));
});
