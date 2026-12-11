// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Search } from "./Search";
import type { Movie } from "@/src/db/schema";

interface SearchResultsProps {
  onSelect: (movie: Movie) => void;
}

const movie = {
  id: 42,
  details: {
    title: "Arrival",
    posterUrl: null,
    release_date: "2016-11-11",
  },
} as Movie;

vi.mock("@/app/components/AppMenu", () => ({ AppMenu: () => null }));
vi.mock("@/app/components/AddToLists/AddToLists", () => ({
  AddToLists: () => null,
}));
vi.mock("@/app/components/MovieDetail", () => ({
  MovieDetail: () => <p>Movie details</p>,
}));
vi.mock("@/app/components/SearchResults", () => ({
  SearchResults: ({ onSelect }: SearchResultsProps) => (
    <button onClick={() => onSelect(movie)}>Open result</button>
  ),
}));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("records opened results and shows their cards only while the search is empty", () => {
  const { unmount } = render(<Search />);
  expect(screen.queryByRole("heading", { name: "Recent searches" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Open result" }));
  expect(screen.getByText("Movie details")).toBeTruthy();
  unmount();

  render(<Search />);
  expect(screen.getByRole("heading", { name: "Recent searches" })).toBeTruthy();
  expect(
    screen.getByRole("link", { name: "Open Arrival" }).getAttribute("href"),
  ).toBe("/m/42");
  expect(screen.getByText("No poster")).toBeTruthy();
  const input = screen.getByRole("textbox", { name: "Search for a movie" });
  fireEvent.change(input, { target: { value: "A" } });
  expect(screen.queryByRole("heading", { name: "Recent searches" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("heading", { name: "Recent searches" })).toBeTruthy();
});
