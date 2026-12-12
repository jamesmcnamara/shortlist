import {
  centeredPositions,
  defaultDirectory,
  dragPosition,
  manifestFor,
  rangeFor,
  ranges,
  viewports,
} from "./model.js";

const $ = (selector) => document.querySelector(selector);
let directory = defaultDirectory;
let images = [];
let files = [];
let savedJson = "";
let selected = 0;
let loading = true;
let loadFailed = false;
let drag = null;
// An image from "Not in the manifest yet", previewed before it's added.
let draft = null;
const activeImage = () => draft ?? images[selected];
const cropControls = new Map();
const previews = [];

function showError(message) {
  $("#error").textContent = message;
  $("#error").hidden = !message;
}

function status(message) {
  $("#status").textContent = message;
}

for (const [key, { label }] of Object.entries(ranges)) {
  const fieldset = document.createElement("fieldset");
  fieldset.innerHTML = `
    <legend>${label}</legend>
    <p class="range-description"></p>
    <label class="check"><input type="checkbox" /> Use in this range</label>
    <button type="button">Center ${label.toLowerCase()} crop</button>`;
  fieldset.querySelector(".range-description").textContent = ranges[key].media;
  const checkbox = fieldset.querySelector('[type="checkbox"]');
  checkbox.addEventListener("change", () => {
    const image = activeImage();
    image.suitableFor = checkbox.checked
      ? [...image.suitableFor, key]
      : image.suitableFor.filter((range) => range !== key);
    renderCrops();
  });
  fieldset.querySelector("button").addEventListener("click", () => {
    activeImage().positions[key] = { x: 50, y: 50 };
    renderCrops();
  });
  $("#crop-controls").append(fieldset);
  cropControls.set(key, { fieldset, checkbox });
}

for (const viewport of viewports) {
  const figure =
    $("#preview-template").content.firstElementChild.cloneNode(true);
  const frame = figure.querySelector(".frame");
  const stage = figure.querySelector(".stage");
  const image = figure.querySelector("img");
  const range = rangeFor(viewport.width, viewport.height);
  figure.querySelector(".viewport-name").textContent = viewport.label;
  figure.querySelector(".viewport-meta").textContent =
    `${viewport.width} × ${viewport.height} · ${ranges[range].label}`;
  frame.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
  // Matches the auth page's (max-height: 36rem) rule.
  stage.classList.toggle("short", viewport.height <= 576);
  stage.style.width = `${viewport.width}px`;
  stage.style.height = `${viewport.height}px`;
  new ResizeObserver(() => {
    stage.style.transform = `scale(${frame.getBoundingClientRect().width / viewport.width})`;
  }).observe(frame);
  frame.addEventListener("pointerdown", (event) => {
    if (!activeImage()?.url || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    frame.setPointerCapture(event.pointerId);
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      position: { ...activeImage().positions[range] },
      scale: frame.getBoundingClientRect().width / viewport.width,
    };
    frame.classList.add("dragging");
  });
  frame.addEventListener("pointermove", (event) => {
    if (
      !drag ||
      drag.id !== event.pointerId ||
      !frame.hasPointerCapture(event.pointerId)
    )
      return;
    activeImage().positions[range] = dragPosition(
      drag.position,
      {
        x: (event.clientX - drag.x) / drag.scale,
        y: (event.clientY - drag.y) / drag.scale,
      },
      activeImage(),
      viewport,
    );
    renderCrops();
  });
  frame.addEventListener("lostpointercapture", () => {
    drag = null;
    frame.classList.remove("dragging");
  });
  $("#previews").append(figure);
  previews.push({ viewport, range, figure, frame, image });
}

function renderCrops() {
  const image = activeImage();
  for (const [key, control] of cropControls) {
    control.fieldset.disabled = !image;
    control.checkbox.checked = image?.suitableFor.includes(key) ?? false;
  }
  for (const preview of previews) {
    const { figure, frame, image: element, range, viewport } = preview;
    figure.hidden = Boolean(image) && !image.suitableFor.includes(range);
    frame.classList.toggle("ready", Boolean(image?.url));
    if (image?.url) {
      if (element.getAttribute("src") !== image.url) element.src = image.url;
      const { x, y } = image.positions[range];
      element.style.objectPosition = `${x}% ${y}%`;
      const visibleFraction = Math.min(
        viewport.width / viewport.height / (image.width / image.height),
        image.width / image.height / (viewport.width / viewport.height),
      );
      const coverScale = Math.max(
        viewport.width / image.width,
        viewport.height / image.height,
      );
      figure.querySelector(".crop-note").textContent =
        `${Math.round(visibleFraction * 100)}% of image visible` +
        (coverScale > 1 ? " · Upscaled even at 1× density" : "");
    } else {
      element.removeAttribute("src");
      figure.querySelector(".empty-message").textContent = image
        ? `Image file not found in public${decodeURIComponent(image.src)}.`
        : "Add an image to preview its crop.";
      figure.querySelector(".crop-note").textContent = "";
    }
  }
  $("#all-excluded").hidden = !image || image.suitableFor.length > 0;
  const manifestJson = currentJson();
  $("#json").textContent = manifestJson;
  const dirty = manifestJson !== savedJson;
  $("#save").disabled = loadFailed || loading || !dirty;
  $("#save").textContent = dirty || loadFailed ? "Save" : "Saved";
}

function render() {
  const image = activeImage();
  const fileName = (src) => decodeURIComponent(src.split("/").at(-1));
  const collection = $("#collection");
  collection.replaceChildren();
  if (!images.length) collection.add(new Option("No images yet"));
  images.forEach((entry, index) => {
    collection.add(
      new Option(
        `${fileName(entry.src)}${entry.url ? "" : " (missing)"}`,
        index,
      ),
    );
  });
  collection.value = String(selected);
  if (draft) collection.selectedIndex = -1;
  collection.disabled = !images.length || loading;
  const added = new Set(images.map(({ src }) => src));
  const available = files.filter((src) => !added.has(src));
  const picker = $("#available");
  picker.replaceChildren(
    ...(available.length
      ? [
          new Option("Choose an image to preview", ""),
          ...available.map((src) => new Option(fileName(src), src)),
        ]
      : [new Option(loading ? "Loading..." : "Every image is added")]),
  );
  picker.value = draft?.src ?? "";
  picker.disabled = !available.length || loading || loadFailed;
  $("#add").disabled = picker.disabled || !draft;
  $("#delete").disabled = $("#add").disabled;
  $("#folder").textContent = loadFailed
    ? ""
    : `Images from public${decodeURIComponent(directory)}. Change "directory" in public/backdrops.json to use another folder.`;
  $("#remove").disabled = !image || Boolean(draft) || loading;
  $("#dimensions").textContent = image
    ? `${image.width} × ${image.height} source pixels`
    : "";
  renderCrops();
}

function currentJson() {
  return JSON.stringify(manifestFor(images, directory), null, 2);
}

async function measure(src) {
  const element = new Image();
  element.src = `/files${src}`;
  await element.decode();
  return { width: element.naturalWidth, height: element.naturalHeight };
}

async function load() {
  status("Loading backdrops...");
  try {
    const response = await fetch("/api/state");
    const state = await response.json();
    if (!response.ok) throw new Error(state.error);
    directory = state.directory;
    files = state.files;
    savedJson = state.needsSave
      ? null
      : JSON.stringify(manifestFor(state.images, directory), null, 2);
    images = await Promise.all(
      state.images.map(async (image) => {
        try {
          return {
            ...image,
            ...(await measure(image.src)),
            url: `/files${image.src}`,
          };
        } catch {
          return { ...image, url: null };
        }
      }),
    );
    const missing = images.filter(({ url }) => !url);
    if (missing.length) {
      showError(
        `Couldn't load ${missing.map(({ src }) => decodeURIComponent(src)).join(", ")}. Put the files back or remove them from the manifest.`,
      );
    }
    status(
      images.length
        ? "Drag any preview to reframe."
        : "Add an image to get started.",
    );
  } catch (error) {
    loadFailed = true;
    status("");
    showError(
      `Couldn't load public/backdrops.json, so saving is off. ${error.message}`,
    );
  } finally {
    loading = false;
    render();
  }
}

$("#available").addEventListener("change", async (event) => {
  const src = event.target.value;
  showError("");
  if (!src) {
    draft = null;
    status(images.length ? "Drag any preview to reframe." : "");
    render();
    return;
  }
  loading = true;
  render();
  try {
    draft = {
      src,
      ...(await measure(src)),
      suitableFor: Object.keys(ranges),
      positions: centeredPositions(),
      url: `/files${src}`,
    };
    status(
      `Previewing ${decodeURIComponent(src.split("/").at(-1))}. It isn't in the manifest until you add it.`,
    );
  } catch {
    draft = null;
    showError(`Couldn't open ${decodeURIComponent(src)}.`);
  } finally {
    loading = false;
    render();
  }
});

$("#add").addEventListener("click", () => {
  images.push(draft);
  selected = images.length - 1;
  draft = null;
  showError("");
  status("Added. Drag any preview to reframe, then save.");
  render();
});

$("#delete").addEventListener("click", async () => {
  const { src } = draft;
  const name = decodeURIComponent(src.split("/").at(-1));
  if (!confirm(`Permanently delete ${name} from disk? This can't be undone.`)) {
    return;
  }
  loading = true;
  showError("");
  render();
  try {
    const response = await fetch("/api/image", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ src }),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    files = files.filter((file) => file !== src);
    draft = null;
    status(`Deleted ${name}.`);
  } catch (error) {
    showError(
      error.message || "Couldn't delete. Is the editor server running?",
    );
  } finally {
    loading = false;
    render();
  }
});

$("#collection").addEventListener("change", (event) => {
  selected = Number(event.target.value);
  draft = null;
  showError("");
  render();
});

$("#remove").addEventListener("click", () => {
  images.splice(selected, 1);
  selected = Math.max(0, Math.min(selected, images.length - 1));
  render();
});

$("#overlay").addEventListener("change", (event) => {
  document.body.classList.toggle("hide-overlay", !event.target.checked);
});

$("#save").addEventListener("click", async () => {
  const manifestJson = currentJson();
  loading = true;
  showError("");
  render();
  try {
    const response = await fetch("/api/manifest", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: manifestJson,
    });
    if (!response.ok) throw new Error((await response.json()).error);
    savedJson = manifestJson;
    status("Saved public/backdrops.json.");
  } catch (error) {
    showError(error.message || "Couldn't save. Is the editor server running?");
  } finally {
    loading = false;
    render();
  }
});

window.addEventListener("beforeunload", (event) => {
  if (!loadFailed && currentJson() !== savedJson) event.preventDefault();
});

render();
load();
