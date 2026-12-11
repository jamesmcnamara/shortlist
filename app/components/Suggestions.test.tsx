// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useEffect, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Movie, Nomination } from "@/src/db/schema";
import { Suggestions } from "./Suggestions";

const grid = vi.hoisted(() => ({
  render: vi.fn(),
  mount: vi.fn(),
  unmount: vi.fn(),
}));
// Wraps the real grid so the tests can see how it's used without changing it.
vi.mock("./MovieGrid", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./MovieGrid")>();
  return {
    MovieGrid: (props: ComponentProps<typeof actual.MovieGrid>) => {
      grid.render(props.animation);
      useEffect(() => {
        grid.mount();
        return grid.unmount;
      }, []);
      return <actual.MovieGrid {...props} />;
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  // motion calls this after measuring `height: auto`, and jsdom doesn't have it
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const suggestion = (
  id: number,
  title = `Movie ${id}`,
  reason: string | null = `${title} fits.`,
  tmdbId: number | null = id * 100,
): Nomination => ({
  id: -id,
  theatreId: "theatre",
  userId: "user",
  movieId: id,
  comment: reason,
  completedAt: null,
  createdAt: new Date(),
  movie: {
    id,
    tmdbId,
    createdAt: new Date(),
    details: { title, posterUrl: null } as Nomination["movie"]["details"],
    ratings: { raw: {}, services: [] },
  },
  nomcoms: [],
  nominator: { id: "user", name: "User", username: "user" },
  seenBy: [],
});

// Each batch is what one press of the Suggest button gets back.
const setup = (batches: Nomination[][] = [], existing = new Set<number>()) => {
  const onSuggest = vi.fn<(exclude: string[]) => Promise<Nomination[]>>();
  batches.forEach((batch) => onSuggest.mockResolvedValueOnce(batch));
  const onSelect = vi.fn<(movie: Movie, comment: string) => void>();
  const ui = (ids: Set<number>) => (
    <Suggestions existing={ids} onSuggest={onSuggest} onSelect={onSelect} />
  );
  const view = render(ui(existing));
  return {
    onSuggest,
    onSelect,
    setExisting: (ids: Set<number>) => view.rerender(ui(ids)),
  };
};

const suggest = () =>
  fireEvent.click(screen.getByRole("button", { name: "Suggest" }));
const card = (title: string) =>
  screen.findByRole("button", { name: `Review suggestion: ${title}` });
const cardNames = () =>
  screen
    .queryAllByRole("button", { name: /Review suggestion/ })
    .map((button) => button.getAttribute("aria-label"));
const status = () => screen.getByRole("status").textContent;

describe("suggest button", () => {
  it("starts with a prompt and no movies", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Suggestions" })).toBeTruthy();
    expect(status()).toBe("Get movie ideas that fit this list's description.");
    expect(cardNames()).toEqual([]);
  });

  it("shows progress and ignores extra taps while asking", async () => {
    const { onSuggest } = setup();
    const pending = Promise.withResolvers<Nomination[]>();
    onSuggest.mockReturnValueOnce(pending.promise);

    suggest();
    const busy = screen.getByRole("button", { name: "Thinking..." });
    expect(busy.getAttribute("aria-busy")).toBe("true");
    expect(status()).toBe("Looking for movies...");
    fireEvent.click(busy);
    expect(onSuggest).toHaveBeenCalledTimes(1);

    pending.resolve([suggestion(1, "Heat")]);
    await card("Heat");
    expect(
      screen.getByRole("button", { name: "Suggest" }).getAttribute("aria-busy"),
    ).toBe("false");
    expect(status()).toBe("Tap a movie to see why it fits and add it.");
  });

  it("keeps the same grid mounted whether or not it has movies", async () => {
    const { setExisting } = setup([[suggestion(1, "Heat")]]);
    expect(grid.mount).toHaveBeenCalledTimes(1);

    suggest();
    fireEvent.click(await card("Heat"));
    setExisting(new Set([100]));
    await waitFor(() => expect(cardNames()).toEqual([]));

    expect(grid.mount).toHaveBeenCalledTimes(1);
    expect(grid.unmount).not.toHaveBeenCalled();
    expect(new Set(grid.render.mock.calls.flat())).toEqual(new Set(["slide"]));
  });
});

describe("what it asks for", () => {
  it("sends nothing the first time, then every title it has offered", async () => {
    const { onSuggest } = setup([
      [suggestion(1, "Heat"), suggestion(2, "Ronin")],
      [suggestion(2, "Ronin"), suggestion(3, "Drive")],
    ]);

    suggest();
    await card("Ronin");
    expect(onSuggest).toHaveBeenNthCalledWith(1, []);

    suggest();
    await card("Drive");
    expect(onSuggest).toHaveBeenNthCalledWith(2, ["Heat", "Ronin"]);
    expect(cardNames()).toEqual([
      "Review suggestion: Heat",
      "Review suggestion: Ronin",
      "Review suggestion: Drive",
    ]);
  });

  it("trims titles and drops blank ones", async () => {
    const { onSuggest } = setup([
      [
        suggestion(1, "  Padded  "),
        suggestion(2, "y".repeat(250)),
        suggestion(3, "   "),
      ],
      [],
    ]);

    suggest();
    await waitFor(() => expect(cardNames()).toHaveLength(3));
    suggest();
    await waitFor(() => expect(onSuggest).toHaveBeenCalledTimes(2));
    expect(onSuggest).toHaveBeenLastCalledWith(["Padded", "y".repeat(200)]);
  });

  it("only sends the latest 100 titles, which is what the route accepts", async () => {
    const many = Array.from({ length: 105 }, (_, index) =>
      suggestion(index + 1),
    );
    const { onSuggest } = setup([many, []]);

    suggest();
    await waitFor(() => expect(cardNames()).toHaveLength(105));
    suggest();
    await waitFor(() => expect(onSuggest).toHaveBeenCalledTimes(2));
    const [sent] = onSuggest.mock.calls[1];
    expect(sent).toHaveLength(100);
    expect(sent[0]).toBe("Movie 6");
    expect(sent.at(-1)).toBe("Movie 105");
  });
});

describe("what comes back", () => {
  it("says so when a request found nothing new, even with older movies showing", async () => {
    setup([[], [suggestion(1, "Heat")], [suggestion(1, "Heat")]]);

    suggest();
    await waitFor(() =>
      expect(status()).toBe("Nothing new to suggest right now."),
    );

    suggest();
    await card("Heat");
    expect(status()).toBe("Tap a movie to see why it fits and add it.");

    suggest();
    await waitFor(() =>
      expect(status()).toBe("Nothing new to suggest right now."),
    );
    expect(cardNames()).toEqual(["Review suggestion: Heat"]);
  });

  it("shows why a request failed and clears it on the next try", async () => {
    const { onSuggest } = setup();
    onSuggest
      .mockRejectedValueOnce(
        new Error("Give it a few seconds, then try again."),
      )
      .mockResolvedValueOnce([suggestion(1, "Heat")]);

    suggest();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Give it a few seconds, then try again.",
    );
    expect(
      screen.getByRole("button", { name: "Suggest" }).getAttribute("aria-busy"),
    ).toBe("false");

    suggest();
    await card("Heat");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has a generic message when the failure has no message", async () => {
    const { onSuggest } = setup();
    onSuggest.mockRejectedValueOnce("nope");

    suggest();
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Unable to get suggestions.",
    );
  });

  it("hides movies already on the list, but keeps ones with no TMDB id", async () => {
    const { setExisting } = setup(
      [
        [
          suggestion(1, "Heat"),
          suggestion(2, "Ronin"),
          suggestion(3, "Unmatched", null, null),
        ],
      ],
      new Set([100]),
    );

    suggest();
    await card("Ronin");
    expect(cardNames()).toEqual([
      "Review suggestion: Ronin",
      "Review suggestion: Unmatched",
    ]);

    setExisting(new Set([100, 200]));
    await waitFor(() =>
      expect(cardNames()).toEqual(["Review suggestion: Unmatched"]),
    );
  });
});

describe("opening a suggestion", () => {
  it("passes the movie and its suggested nomcom to the detail screen", async () => {
    const { onSelect } = setup([
      [
        suggestion(1, "Heat", "A crew and a cop."),
        suggestion(2, "Ronin", "Spies and cars."),
      ],
    ]);

    suggest();
    fireEvent.click(await card("Heat"));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 1 }),
      "A crew and a cop.",
    );
    fireEvent.click(await card("Ronin"));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 2 }),
      "Spies and cars.",
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("starts with an empty note when there was no reason", async () => {
    const { onSelect } = setup([[suggestion(1, "Heat", null)]]);

    suggest();
    fireEvent.click(await card("Heat"));
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1 }),
      "",
    );
  });
});
