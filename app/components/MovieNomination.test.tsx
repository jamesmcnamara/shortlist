// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { nomination } from "@/app/lib/fantasy-fixtures";
import { MovieNomination } from "./MovieNomination";

vi.mock("@/app/components/Recommendations/Recommendations", () => ({
  Recommendations: () => null,
}));

vi.mock("@/lib/auth/client", () => ({
  authClient: { useSession: () => ({ data: null }) },
}));

afterEach(cleanup);

const candidate = nomination(1, "maya", "Arrival", "2026-01-01", null).movie;
const movie = {
  ...candidate,
  details: { ...candidate.details, genres: [], overview: "A first encounter." },
};

it("shows full movie details and submits the edited suggested nomcom", async () => {
  const onNominate = vi.fn().mockResolvedValue(undefined);
  const onBack = vi.fn();
  render(
    <MovieNomination
      movie={movie}
      initialComment="A thoughtful sci-fi."
      onNominate={onNominate}
      onBack={onBack}
    />,
  );
  expect(
    screen.getByRole("heading", { name: "Arrival", level: 1 }),
  ).toBeTruthy();
  expect(screen.getByText("A first encounter.")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Where to watch" })).toBeTruthy();
  const comment = screen.getByRole("textbox", {
    name: "Why should we watch it?",
  });
  expect((comment as HTMLTextAreaElement).value).toBe("A thoughtful sci-fi.");
  expect(document.activeElement).not.toBe(comment);
  fireEvent.change(comment, { target: { value: "So good" } });
  fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
  await waitFor(() =>
    expect(onNominate).toHaveBeenCalledWith(movie, "So good"),
  );
  await waitFor(() => expect(onBack).toHaveBeenCalledOnce());
});

it("keeps the nomcom on failure and returns only after a successful retry", async () => {
  const onNominate = vi
    .fn()
    .mockRejectedValueOnce(new Error("Try again."))
    .mockResolvedValue(undefined);
  const onBack = vi.fn();
  render(
    <MovieNomination movie={movie} onNominate={onNominate} onBack={onBack} />,
  );
  const comment = screen.getByRole("textbox");
  fireEvent.change(comment, { target: { value: "Keep this note" } });
  fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Try again.");
  expect((comment as HTMLTextAreaElement).value).toBe("Keep this note");
  expect(onBack).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
  await waitFor(() => expect(onBack).toHaveBeenCalledOnce());
  expect(onNominate).toHaveBeenLastCalledWith(movie, "Keep this note");
});

it("prevents duplicate submissions while adding and allows a blank nomcom", async () => {
  const pending = Promise.withResolvers<void>();
  const onNominate = vi.fn(() => pending.promise);
  const onBack = vi.fn();
  render(
    <MovieNomination movie={movie} onNominate={onNominate} onBack={onBack} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Add movie" }));
  const adding = screen.getByRole("button", {
    name: "Adding...",
  }) as HTMLButtonElement;
  expect(adding.disabled).toBe(true);
  fireEvent.click(adding);
  expect(onNominate).toHaveBeenCalledExactlyOnceWith(movie, "");
  expect(onBack).not.toHaveBeenCalled();
  pending.resolve();
  await waitFor(() => expect(onBack).toHaveBeenCalledOnce());
});

it("goes back to the theatre without adding", () => {
  const onNominate = vi.fn();
  const onBack = vi.fn();
  render(
    <MovieNomination movie={movie} onNominate={onNominate} onBack={onBack} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Back to theatre" }));
  expect(onBack).toHaveBeenCalledOnce();
  expect(onNominate).not.toHaveBeenCalled();
});
