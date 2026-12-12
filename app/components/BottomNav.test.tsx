// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BottomNav } from "./BottomNav";

const state = vi.hoisted(() => ({
  pathname: "/",
  userId: "alice" as string | undefined,
  username: "alice" as string | undefined,
  isPending: false,
  error: undefined as Error | undefined,
  push: vi.fn(),
  retry: vi.fn(),
  theatres: [
    { path: "/u/@bob/watchlist", watchlistFor: "bob" },
    { path: "/u/@alice/ordinary", watchlistFor: null },
    { path: "/u/@alice/renamed", watchlistFor: "alice" },
  ] as { path: string; watchlistFor: string | null }[] | undefined,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: state.push }),
}));
vi.mock("@/app/lib/data/DataProvider", () => ({
  useDataSession: () => ({
    userId: state.userId,
    username: state.username,
    isPending: state.isPending,
  }),
}));
vi.mock("@/app/lib/data/queries", () => ({
  useTheatres: () => ({
    data: state.theatres,
    error: state.error,
    retry: state.retry,
  }),
}));

const initialTheatres = state.theatres;

Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
  configurable: true,
  value(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  },
});
Object.defineProperty(HTMLDialogElement.prototype, "close", {
  configurable: true,
  value(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  },
});

afterEach(() => {
  cleanup();
  state.pathname = "/";
  state.userId = "alice";
  state.username = "alice";
  state.isPending = false;
  state.error = undefined;
  state.theatres = initialTheatres;
  vi.clearAllMocks();
});

it("links the navigation items to their destinations", () => {
  render(<BottomNav />);
  const links = screen.getAllByRole("link").map((link) => ({
    name: link.getAttribute("aria-label"),
    href: link.getAttribute("href"),
  }));

  expect(links).toHaveLength(4);
  expect(links).toEqual(
    expect.arrayContaining([
      { name: "Search", href: "/" },
      { name: "My theatres", href: "/u/@alice" },
      { name: "My watchlist", href: "/u/@alice/renamed" },
      { name: "Oscars", href: "/oscars" },
    ]),
  );
});

it("opens the quick-create sheet from the central navigation button", () => {
  render(<BottomNav />);
  const create = screen.getByRole("button", { name: "New shortlist" });

  fireEvent.click(create);

  const dialog = document.getElementById("create-theatre-dialog");
  expect(create.getAttribute("aria-expanded")).toBe("true");
  expect(dialog?.hasAttribute("open")).toBe(true);
  expect(screen.getByRole("heading", { name: "What’s playing?" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(create.getAttribute("aria-expanded")).toBe("false");
  expect(dialog?.hasAttribute("open")).toBe(false);
});

it("routes signed-out visitors through the existing create page", () => {
  state.userId = undefined;
  state.username = undefined;
  render(<BottomNav />);

  fireEvent.click(screen.getByRole("button", { name: "New shortlist" }));

  expect(state.push).toHaveBeenCalledWith("/theatres/new");
  expect(
    document.getElementById("create-theatre-dialog")?.hasAttribute("open"),
  ).toBe(false);
});

it.each([
  ["/", "Search"],
  ["/u/@alice", "My theatres"],
  ["/u/@alice/renamed", "My watchlist"],
  ["/oscars", "Oscars"],
])("marks only the current destination at %s", (pathname, label) => {
  state.pathname = pathname;
  render(<BottomNav />);
  expect(
    screen.getByRole("link", { current: "page" }).getAttribute("aria-label"),
  ).toBe(label);
});

it("does not mark the direct-create fallback route as a navigation destination", () => {
  state.pathname = "/theatres/new";
  render(<BottomNav />);
  expect(screen.queryByRole("link", { current: "page" })).toBeNull();
});

it("does not mark personal theatres as selected on other people's pages", () => {
  state.pathname = "/u/@bob";
  render(<BottomNav />);
  expect(screen.queryByRole("link", { current: "page" })).toBeNull();
});

it("sends signed-out personal destinations to sign-in, never another user's watchlist", () => {
  state.userId = undefined;
  state.username = undefined;
  render(<BottomNav />);
  for (const name of ["My theatres", "My watchlist"]) {
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
      "/auth/sign-in",
    );
  }
});

it("waits for the session and designated watchlist instead of using a guessed path", () => {
  state.isPending = true;
  state.theatres = undefined;
  const { rerender } = render(<BottomNav />);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "My theatres" })
      .disabled,
  ).toBe(true);
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "My watchlist" })
      .disabled,
  ).toBe(true);
  state.isPending = false;
  rerender(<BottomNav />);
  expect(screen.getByRole("link", { name: "My theatres" })).toBeTruthy();
  expect(screen.queryByRole("link", { name: "My watchlist" })).toBeNull();
  state.theatres = initialTheatres;
  rerender(<BottomNav />);
  expect(
    screen.getByRole("link", { name: "My watchlist" }).getAttribute("href"),
  ).toBe("/u/@alice/renamed");
});

it("offers an explicit retry when the watchlist fails to load", () => {
  state.theatres = undefined;
  state.error = new Error("Offline");
  render(<BottomNav />);
  const retry = screen.getByRole("button", {
    name: "Retry loading my watchlist",
  });
  expect(retry.title).toBe("Couldn't load your watchlist. Click to retry.");
  fireEvent.click(retry);
  expect(state.retry).toHaveBeenCalledOnce();
});

it.each(["/auth/sign-in", "/auth/sign-up"])("stays out of %s", (pathname) => {
  state.pathname = pathname;
  render(<BottomNav />);
  expect(screen.queryByRole("navigation")).toBeNull();
});
