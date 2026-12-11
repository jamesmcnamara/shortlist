// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppMenu } from "./AppMenu";

const data = vi.hoisted(() => ({
  disconnect: vi.fn(),
  signOut: vi.fn(),
  userId: "alice",
  userName: "Alice",
}));

vi.mock("@/lib/auth/client", () => ({
  authClient: {
    useSession: () => ({
      data: data.userId
        ? {
            user: {
              id: data.userId,
              name: data.userName,
              username: data.userId,
            },
          }
        : null,
    }),
    signOut: data.signOut,
  },
}));
vi.mock("@/app/lib/push", () => ({
  disconnectDeviceNotifications: data.disconnect,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  data.userId = "alice";
  data.userName = "Alice";
});

it("offers sign-in without a global directory to signed-out visitors", () => {
  data.userId = "";
  render(<AppMenu />);
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(
    screen.getByRole("menuitem", { name: "Sign in" }).getAttribute("href"),
  ).toBe("/auth/sign-in");
});

it.each([true, false])("only shows settings to members (%s)", (isMember) => {
  render(
    <AppMenu
      theatre={{ id: "ordinary", path: "/u/@alice/ordinary", isMember }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(Boolean(screen.queryByRole("menuitem", { name: "Settings" }))).toBe(
    isMember,
  );
});

it("leaves navigation to the bottom bar and shows every item without expanding", () => {
  render(<AppMenu />);
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  for (const name of ["Home Theatre", "My Theatres", "New Theatre"]) {
    expect(screen.queryByRole("menuitem", { name })).toBeNull();
  }
  expect(screen.queryByRole("button", { name: "Extra Settings" })).toBeNull();
  expect(
    screen.getByRole("menuitem", { name: "Feedback" }).getAttribute("href"),
  ).toBe("/feedback");
  expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
});

describe("sign out", () => {
  it("disconnects this device before signing out", async () => {
    render(<AppMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(data.signOut).toHaveBeenCalledOnce());
    expect(data.disconnect).toHaveBeenCalledOnce();
    expect(data.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
      data.signOut.mock.invocationCallOrder[0],
    );
  });

  it("shows an error instead of leaving notifications attached to a signed-out browser", async () => {
    data.disconnect.mockRejectedValue(new Error("Network unavailable"));
    render(<AppMenu />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Unable to sign out safely.",
    );
    expect(data.signOut).not.toHaveBeenCalled();
  });
});

it("does not offer bulk Wikipedia refresh", () => {
  render(<AppMenu theatre={{ id: "ordinary", path: "/u/@alice/ordinary" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(
    screen.queryByRole("button", { name: /Refresh Wikipedia/i }),
  ).toBeNull();
});

it("includes the Oscars archive outside a theatre", () => {
  render(<AppMenu />);
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  const link = screen.getByRole("menuitem", { name: "Oscars" });
  expect(link.getAttribute("href")).toBe("/oscars");
  link.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(link);
  expect(screen.queryByRole("menu")).toBeNull();
});

describe("share menu item", () => {
  const writeText = vi.fn();
  Object.assign(navigator, { clipboard: { writeText } });

  it("copies the public list link, which does not grant membership", async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <AppMenu theatre={{ id: "ordinary", path: "/u/@alice/ordinary" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/u/@alice/ordinary`,
    );
  });

  describe("additional menu items", () => {
    it("opens the import panel from the menu", () => {
      const onClick = vi.fn();
      render(
        <AppMenu
          additionalMenuItems={[
            { type: "button", label: "Import Movies", onClick },
          ]}
        />,
      );
      expect(
        screen.queryByRole("button", { name: "Import Movies" }),
      ).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Menu" }));
      fireEvent.click(screen.getByRole("button", { name: "Import Movies" }));
      expect(onClick).toHaveBeenCalledOnce();
    });
  });

  it("shows a confirmation after copying the public link", async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <AppMenu theatre={{ id: "ordinary", path: "/u/@alice/ordinary" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/u/@alice/ordinary`,
    );
    await screen.findByRole("button", { name: "Link copied ✓" });
  });

  it("says so when copying fails", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(
      <AppMenu theatre={{ id: "ordinary", path: "/u/@alice/ordinary" }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await screen.findByRole("button", { name: "Couldn't copy link" });
  });
});
