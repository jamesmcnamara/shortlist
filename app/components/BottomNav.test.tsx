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
  retry: vi.fn(),
  theatres: [
    { path: "/u/@bob/watchlist", watchlistFor: "bob" },
    { path: "/u/@alice/ordinary", watchlistFor: null },
    { path: "/u/@alice/renamed", watchlistFor: "alice" },
  ] as { path: string; watchlistFor: string | null }[] | undefined,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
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

it("links all five icons to their destinations in the requested order", () => {
  render(<BottomNav />);
  expect(
    screen.getAllByRole("link").map((link) => ({
      name: link.getAttribute("aria-label"),
      href: link.getAttribute("href"),
    })),
  ).toEqual([
    { name: "Search", href: "/" },
    { name: "My theatres", href: "/u/@alice" },
    { name: "New shortlist", href: "/theatres/new" },
    { name: "My watchlist", href: "/u/@alice/renamed" },
    { name: "Oscars", href: "/oscars" },
  ]);
});

it.each([
  ["/", "Search"],
  ["/u/@alice", "My theatres"],
  ["/theatres/new", "New shortlist"],
  ["/u/@alice/renamed", "My watchlist"],
  ["/oscars", "Oscars"],
])("marks only the current destination at %s", (pathname, label) => {
  state.pathname = pathname;
  render(<BottomNav />);
  expect(
    screen.getByRole("link", { current: "page" }).getAttribute("aria-label"),
  ).toBe(label);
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
