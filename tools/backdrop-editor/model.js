export const ranges = {
  portrait: { label: "Portrait", media: "(aspect-ratio < 17/20)" },
  balanced: {
    label: "Square-ish",
    media: "(17/20 <= aspect-ratio < 6/5)",
  },
  landscape: { label: "Landscape", media: "(aspect-ratio >= 6/5)" },
};

export const viewports = [
  { label: "Fold closed", width: 476, height: 752 },
  { label: "Fold unfolded", width: 704, height: 933 },
  { label: "Square", width: 820, height: 820 },
  { label: "Fold closed, landscape", width: 752, height: 476 },
  { label: "Fold unfolded, landscape", width: 933, height: 704 },
  { label: "Laptop", width: 1440, height: 900 },
];

export function rangeFor(width, height) {
  const ratio = width / height;
  return ratio < 17 / 20
    ? "portrait"
    : ratio < 6 / 5
      ? "balanced"
      : "landscape";
}

export function centeredPositions() {
  return Object.fromEntries(
    Object.keys(ranges).map((range) => [range, { x: 50, y: 50 }]),
  );
}

export function clamp(value) {
  return Math.min(100, Math.max(0, value));
}

export function dragPosition(position, delta, image, viewport) {
  const scale = Math.max(
    viewport.width / image.width,
    viewport.height / image.height,
  );
  const overflowX = image.width * scale - viewport.width;
  const overflowY = image.height * scale - viewport.height;

  // CSS percentages place the same percentage of the image at that point in its box.
  return {
    x:
      overflowX > 0.01
        ? clamp(position.x - (delta.x / overflowX) * 100)
        : position.x,
    y:
      overflowY > 0.01
        ? clamp(position.y - (delta.y / overflowY) * 100)
        : position.y,
  };
}

export function manifestFor(images, directory) {
  return {
    version: 1,
    directory,
    ranges: Object.fromEntries(
      Object.entries(ranges).map(([key, { media }]) => [key, media]),
    ),
    backdrops: images.map(({ src, width, height, suitableFor, positions }) => ({
      src,
      width,
      height,
      suitableFor: [...suitableFor],
      positions: Object.fromEntries(
        Object.entries(positions).map(([range, { x, y }]) => [
          range,
          { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 },
        ]),
      ),
    })),
  };
}

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isPercent = (value) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 100;
const isDimension = (value) => Number.isInteger(value) && value > 0;

export const defaultDirectory = "/backdrops";

// Root-relative paths under public/, such as "/backdrops" or
// "/backdrops/barry%20lyndon.jpg". Each decoded segment must be a real name,
// so "//host", "/a//b", "/../x", "/%2e%2e/x", and "/a%2Fb" are rejected.
export function isPublicPath(value) {
  if (typeof value !== "string" || !value.startsWith("/")) return false;
  try {
    return value
      .slice(1)
      .split("/")
      .map(decodeURIComponent)
      .every(
        (segment) =>
          segment &&
          segment !== "." &&
          segment !== ".." &&
          !segment.includes("/") &&
          !segment.includes("\\"),
      );
  } catch {
    return false;
  }
}

export function readManifest(value) {
  const keys = Object.keys(ranges);
  const directory = value?.directory ?? defaultDirectory;
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    !isPublicPath(directory) ||
    !isRecord(value.ranges) ||
    keys.some((key) => value.ranges[key] !== ranges[key].media) ||
    !Array.isArray(value.backdrops)
  ) {
    throw new Error(
      "Expected a version 1 backdrop manifest with a valid public directory.",
    );
  }
  const images = value.backdrops.map((image, index) => {
    if (
      !isRecord(image) ||
      !isPublicPath(image.src) ||
      !isDimension(image.width) ||
      !isDimension(image.height) ||
      !Array.isArray(image.suitableFor) ||
      !image.suitableFor.every((key) => keys.includes(key)) ||
      !isRecord(image.positions) ||
      keys.some(
        (key) =>
          !isRecord(image.positions[key]) ||
          !isPercent(image.positions[key].x) ||
          !isPercent(image.positions[key].y),
      )
    ) {
      throw new Error(
        `Backdrop ${index + 1} has invalid image or crop settings.`,
      );
    }
    return {
      src: image.src,
      width: image.width,
      height: image.height,
      suitableFor: [...new Set(image.suitableFor)],
      positions: Object.fromEntries(
        keys.map((key) => [key, { ...image.positions[key] }]),
      ),
    };
  });
  if (new Set(images.map(({ src }) => src)).size !== images.length) {
    throw new Error("Each backdrop must have a different public image path.");
  }
  return { directory, images };
}
