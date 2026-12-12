"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
import { userPath } from "@/lib/user-path";
import { useDataSession } from "@/app/lib/data/DataProvider";
import { useTheatres } from "@/app/lib/data/queries";
import { TheatreCreateSheet } from "./TheatreCreateSheet";
import styles from "./BottomNav.module.css";

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { userId, username, isPending } = useDataSession();
  const { data: theatres, error, retry } = useTheatres();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const watchlist = userId
    ? theatres?.find((theatre) => theatre.watchlistFor === userId)
    : undefined;
  const theatresPath = username ? userPath(username) : undefined;
  const signIn = "/auth/sign-in";

  if (pathname.startsWith("/auth/")) return null;

  return (
    <nav className={styles.nav} aria-label="Main navigation">
      <div className={styles.items}>
        <NavLink href="/oscars" label="Oscars" current={pathname === "/oscars"}>
          <Oscars />
        </NavLink>
        {userId && !watchlist ? (
          <button
            type="button"
            className={styles.item}
            aria-label={error ? "Retry loading my watchlist" : "My watchlist"}
            title={
              error
                ? "Couldn't load your watchlist. Click to retry."
                : theatres
                  ? "No watchlist available"
                  : "Loading your watchlist"
            }
            disabled={!error}
            onClick={() => void retry()}
          >
            <NavIcon>
              <WatchlistPaths />
            </NavIcon>
          </button>
        ) : (
          <NavLink
            href={watchlist?.path ?? signIn}
            label="My watchlist"
            current={pathname === watchlist?.path}
            disabled={isPending}
          >
            <WatchlistPaths />
          </NavLink>
        )}
        <button
          className={styles.item}
          type="button"
          aria-label="New shortlist"
          aria-haspopup="dialog"
          aria-expanded={isCreateOpen}
          aria-controls="create-theatre-dialog"
          onClick={() => {
            if (!userId) {
              router.push("/theatres/new");
              return;
            }
            setIsCreateOpen(true);
          }}
        >
          <NavIcon create>
            <NewTheatre />
          </NavIcon>
        </button>
        <NavLink
          href={theatresPath ?? signIn}
          label="My theatres"
          current={pathname === theatresPath}
          disabled={isPending || Boolean(userId && !theatresPath)}
        >
          <Theatres />
        </NavLink>
        <NavLink href="/" label="Search" current={pathname === "/"}>
          <MagnifyingGlass />
        </NavLink>
      </div>
      <TheatreCreateSheet
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(path) => {
          setIsCreateOpen(false);
          router.push(path);
        }}
      />
    </nav>
  );
}

interface NavLinkProps {
  href: string;
  label: string;
  current: boolean;
  disabled?: boolean;
  create?: boolean;
  children: ReactNode;
}

function NavLink({
  href,
  label,
  current,
  disabled,
  create,
  children,
}: NavLinkProps) {
  const icon = <NavIcon create={create}>{children}</NavIcon>;

  if (disabled) {
    return (
      <button className={styles.item} aria-label={label} type="button" disabled>
        {icon}
      </button>
    );
  }

  return (
    <Link
      className={styles.item}
      href={href}
      aria-label={label}
      title={label}
      aria-current={current ? "page" : undefined}
    >
      {icon}
    </Link>
  );
}

interface NavIconProps {
  create?: boolean;
  children: ReactNode;
}

function NavIcon({ create, children }: NavIconProps) {
  return (
    <svg
      className={create ? styles.createIcon : undefined}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const MagnifyingGlass = () => (
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </>
);

const Theatres = () => (
  <>
    <path d="M3 3.5h18M3 20.5h18" />
    <path d="M4 3.5h5.5C9 8 7.5 11 5.5 13c1 2.5 1.5 5 1.5 7.5H4Z" />
    <path d="M20 3.5h-5.5c.5 4.5 2 7.5 4 9.5-1 2.5-1.5 5-1.5 7.5H20Z" />
  </>
);

const NewTheatre = () => (
  <>
    <circle cx="12" cy="12" r="11" fill="currentColor" stroke="none" />
    <path d="M12 7v10M7 12h10" className={styles.plus} />
  </>
);

const WatchlistPaths = () => (
  <>
    <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4Z" />
    <path d="m9 9 2 2 4-4" />
  </>
);

const Oscars = () => (
  <>
    <circle cx="12" cy="4" r="2" />
    <path d="m9 8-2 3 3 3 .5 5h3l.5-5 3-3-2-3Zm3 1v7M8 22h8m-7-3h6v3" />;{" "}
  </>
);
