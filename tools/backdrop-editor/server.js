import { readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  defaultDirectory,
  isPublicPath,
  manifestFor,
  readManifest,
} from "./model.js";

const imageExtensions = new Set([
  ".avif",
  ".gif",
  ".jpeg",
  ".jpg",
  ".png",
  ".webp",
]);
const assets = new Map(
  ["index.html", "editor.css", "editor.js", "model.js"].map((name) => [
    `/${name === "index.html" ? "" : name}`,
    fileURLToPath(new URL(name, import.meta.url)),
  ]),
);
const headers = {
  "Cache-Control": "no-store",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
};

const json = (body, status = 200) => Response.json(body, { status, headers });

async function formatJson(value) {
  const text = JSON.stringify(value, null, 2);
  try {
    const prettier = await import("prettier");
    return await prettier.format(text, { parser: "json" });
  } catch {
    return `${text}\n`;
  }
}

export function createHandler(
  publicDir = resolve(fileURLToPath(new URL("../../public", import.meta.url))),
) {
  const manifestPath = join(publicDir, "backdrops.json");

  function filePath(publicPath) {
    if (!isPublicPath(publicPath)) return null;
    const path = resolve(
      publicDir,
      ...publicPath.slice(1).split("/").map(decodeURIComponent),
    );
    return path.startsWith(publicDir + sep) ? path : null;
  }

  async function loadState() {
    const text = await readFile(manifestPath, "utf8").catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    const raw = text ? JSON.parse(text) : null;
    const { directory, images } = raw
      ? readManifest(raw)
      : { directory: defaultDirectory, images: [] };
    const folder = filePath(directory);
    const entries = folder
      ? await readdir(folder, { withFileTypes: true }).catch(() => null)
      : null;
    if (!entries) {
      throw new Error(`Couldn't read the folder public${directory}.`);
    }
    const files = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          !entry.name.startsWith(".") &&
          imageExtensions.has(extname(entry.name).toLowerCase()),
      )
      .map((entry) => `${directory}/${encodeURIComponent(entry.name)}`)
      .sort((a, b) => a.localeCompare(b));
    // The manifest must record its folder, so a missing file or field needs saving.
    const needsSave = raw?.directory === undefined;
    return { directory, images, files, needsSave };
  }

  async function saveManifest(request, url) {
    if (request.headers.get("origin") !== url.origin) {
      return json({ error: "Saving is only allowed from the editor." }, 403);
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Send the manifest as JSON." }, 415);
    }
    try {
      const { directory, images } = readManifest(await request.json());
      if (!filePath(directory)) throw new Error("Invalid public directory.");
      const temporaryPath = `${manifestPath}.${process.pid}.tmp`;
      await writeFile(
        temporaryPath,
        await formatJson(manifestFor(images, directory)),
      );
      await rename(temporaryPath, manifestPath);
      return json({ ok: true });
    } catch (error) {
      return json({ error: `Couldn't save. ${error.message}` }, 400);
    }
  }

  async function deleteImage(request, url) {
    if (request.headers.get("origin") !== url.origin) {
      return json({ error: "Deleting is only allowed from the editor." }, 403);
    }
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Send the image path as JSON." }, 415);
    }
    try {
      const { src } = await request.json();
      const { images, files } = await loadState();
      if (images.some((image) => image.src === src)) {
        return json(
          {
            error:
              "That image is in the saved manifest. Remove it and save first.",
          },
          409,
        );
      }
      // Only images listed from the manifest's folder can be deleted.
      if (!files.includes(src)) {
        return json({ error: "That image isn't in the folder." }, 404);
      }
      await unlink(filePath(src));
      return json({ ok: true });
    } catch (error) {
      return json({ error: `Couldn't delete. ${error.message}` }, 400);
    }
  }

  return async function handleRequest(request) {
    const url = new URL(request.url);
    // Refuses DNS-rebinding requests that reach this port under another hostname.
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) {
      return new Response("Forbidden", { status: 403 });
    }
    if (url.pathname === "/api/manifest" && request.method === "PUT") {
      return saveManifest(request, url);
    }
    if (url.pathname === "/api/image" && request.method === "DELETE") {
      return deleteImage(request, url);
    }
    if (request.method !== "GET") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET" },
      });
    }
    if (url.pathname === "/api/state") {
      return loadState()
        .then((state) => json(state))
        .catch((error) => json({ error: error.message }, 500));
    }
    const path = url.pathname.startsWith("/files/")
      ? filePath(url.pathname.slice("/files".length))
      : assets.get(url.pathname);
    const isAllowed =
      path &&
      (assets.has(url.pathname) ||
        imageExtensions.has(extname(path).toLowerCase()));
    const file = isAllowed ? Bun.file(path) : null;
    if (!file || !(await file.exists())) {
      return new Response("Not found", { status: 404 });
    }
    return new Response(file, { headers });
  };
}

if (import.meta.main) {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT ?? 3040),
    fetch: createHandler(),
  });
  console.log(`Backdrop editor: ${server.url}`);
}
