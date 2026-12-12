// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TheatreCreateForm } from "./TheatreCreateForm";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("@/app/lib/api", () => ({
  api: { theatres: { create: mocks.create } },
}));

beforeEach(() => {
  mocks.create.mockReset();
});

afterEach(cleanup);

it("trims the name and sends the created path to the caller", async () => {
  mocks.create.mockResolvedValue({ path: "/u/@alice/friday-night-movies" });
  const onCreated = vi.fn();
  render(
    <TheatreCreateForm onCreated={onCreated} submitLabel="Create shortlist" />,
  );

  fireEvent.change(screen.getByLabelText("Name"), {
    target: { value: "  Friday Night Movies  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create shortlist" }));

  await waitFor(() => {
    expect(mocks.create).toHaveBeenCalledWith({
      name: "Friday Night Movies",
    });
    expect(onCreated).toHaveBeenCalledWith("/u/@alice/friday-night-movies");
  });
  expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("");
});
