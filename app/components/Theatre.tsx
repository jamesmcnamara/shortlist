"use client";

import { compareHref } from "@/app/compare/metrics";
import type { AppMenuProps } from "@/app/components/AppMenu";
import { BulkMovieImport } from "@/app/components/BulkMovieImport";
import { CrossPost } from "@/app/components/CrossPost/CrossPost";
import { MovieCard } from "@/app/components/MovieCard";
import { MovieClubSpotlight } from "@/app/components/MovieClubSpotlight";
import { MovieClubVotes } from "@/app/components/MovieClubVotes";
import { EditableComment } from "@/app/components/MovieDiscussion/EditableComment";
import { MovieDiscussion } from "@/app/components/MovieDiscussion/MovieDiscussion";
import { MovieNomination } from "@/app/components/MovieNomination";
import { NotificationBell } from "@/app/components/NotificationBell";
import { PickerBar } from "@/app/components/PickerBar";
import { RoomTypePicker } from "@/app/components/RoomTypePicker";
import { ShortlistHeader } from "@/app/components/ShortlistHeader";
import { ViewControls } from "@/app/components/ViewControls";
import type { MovieImportResult } from "@/app/lib/bulk-movie-import";
import { hasExtension } from "@/app/lib/extensions";
import { cycleOf } from "@/app/lib/extensions/movieclub/cycle";
import {
  isMovieClub,
  isClubPick,
  votersOf,
  VOTES_PER_MONTH,
  type VoteAction,
} from "@/app/lib/extensions/movieclub/shared";
import { useAPIActions } from "@/app/lib/useAPIActions";
import { useClickOutside } from "@/app/lib/useClickOutside";
import { useConfetti } from "@/app/lib/useConfetti";
import { useMovieDiscussionHistory } from "@/app/lib/useMovieDiscussionHistory";
import { useMovieSearchHistory } from "@/app/lib/useMovieSearchHistory";
import { dbIdParam } from "@/lib/validation";
import {
  applyView,
  type SortOption,
  type ViewContext,
  type ViewState,
} from "@/app/lib/view";
import type { Movie, Nomination } from "@/src/db/schema";
import classnames from "classnames";
import Fuse from "fuse.js";
import { orderBy } from "lodash";
import { AnimatePresence } from "motion/react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { all, filter, find, get, has, map, some } from "shades";
import { isFantasyList } from "../lib/fantasy";
import { when } from "../lib/utils";
import { MovieGrid } from "./MovieGrid";
import { Suggestions } from "./Suggestions";
import styles from "./Theatre.module.css";

const FantasyDashboard = dynamic(
  () =>
    import("./Fantasy/FantasyDashboard").then(
      ({ FantasyDashboard }) => FantasyDashboard,
    ),
  { ssr: false },
);

const nominationIdParam = dbIdParam("Invalid nomination ID in URL.");

interface TheatreProps {
  theatreId?: string;
  name: string;
  description?: string | null;
  header?: AppMenuProps;
  isAdmin?: boolean;
  isMember?: boolean;
  nominees: Nomination[];
  viewState: ViewState;
  setViewState: (next: ViewState) => void;
  viewContext: ViewContext;
  additionalSorts?: readonly SortOption[];
  userId: string | undefined;
  api?: TheatreAPI;
}

export function Theatre({
  theatreId,
  name,
  description,
  header,
  isAdmin = false,
  isMember = false,
  userId,
  api = READ_ONLY_API,
  viewState,
  setViewState,
  viewContext,
  additionalSorts,
  nominees,
}: TheatreProps) {
  const isReadOnly = "isReadOnly" in api;
  const canParticipate = !isReadOnly && Boolean(userId);
  const canCurate = canParticipate && isAdmin;
  const isSpecific = hasExtension("specific", description);
  const isClub = isMovieClub(description);
  const canNominate = canParticipate && (isAdmin || isMember);
  const canVote = canParticipate && isMember && isClub;
  const searchParams = useSearchParams();
  const nominationId = searchParams.get("nominationId");
  const { focusedId, closeDiscussion, openDiscussion } =
    useMovieDiscussionHistory();
  const [query, setQuery] = useState("");
  const { selected, selectMovie, closeMovie } = useMovieSearchHistory();
  const [initialComment, setInitialComment] = useState("");
  const openNomination = (movie: Movie, comment = "") => {
    setInitialComment(comment);
    selectMovie(movie);
  };
  const [isWatchedOpen, setIsWatchedOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  // TMDB ids picked for compare or other bulk actions, or null when not picking.
  const [picked, setPicked] = useState<number[] | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Snapshotted on open so the sheet keeps its films after selection ends.
  const [crossPosting, setCrossPosting] = useState<Nomination[] | null>(null);
  const [notice, setNotice] = useState("");
  const menuRef = useClickOutside<HTMLDivElement>(
    () => setIsMenuOpen(false),
    isMenuOpen,
  );
  const router = useRouter();
  const celebrate = useConfetti();
  const isPicking = picked !== null;

  useEffect(() => {
    if (nominationId === null) return;
    const parsed = nominationIdParam.safeParse(nominationId);
    if (!parsed.success) {
      console.error("Invalid nomination ID in URL.");
      return;
    }

    // Leave the list URL behind the discussion so Back closes it.
    const url = new URL(window.location.href);
    url.searchParams.delete("nominationId");
    window.history.replaceState(window.history.state, "", url);
    openDiscussion(parsed.data);
  }, [nominationId, openDiscussion]);

  const stopPicking = () => {
    setPicked(null);
    setIsMenuOpen(false);
  };

  const togglePick = (tmdbId: number) => {
    setNotice("");
    setPicked((current) =>
      !current
        ? [tmdbId]
        : current.includes(tmdbId)
          ? current.filter((id) => id !== tmdbId)
          : [...current, tmdbId],
    );
  };

  const cardProps = (nom: Nomination) => {
    const { tmdbId } = nom.movie;
    return {
      isSelected: picked && tmdbId ? picked.includes(tmdbId) : undefined,
      onClick: () => {
        if (!picked) openDiscussion(nom.id);
        else if (tmdbId !== null) togglePick(tmdbId);
      },
      onLongPress: () => {
        if (tmdbId !== null) togglePick(tmdbId);
      },
    };
  };

  const focused = when(focusedId)(find({ id: focusedId })(nominees));

  const cycle = cycleOf(new Date());
  const picks = useMemo(
    () => (isClub ? nominees.filter(isClubPick) : []),
    [isClub, nominees],
  );
  const others = nominees.filter((nom) => !picks.includes(nom));

  const pickedNoms = filter({
    movie: {
      tmdbId: (tmdbId: number | null) => picked?.includes(tmdbId ?? -1),
    },
  })(nominees);

  const { actions, message, setMessage, isSubmitting } = useAPIActions({
    updateDescription: {
      api: api.updateDescription,
      action: "update the list description",
    },
    nominate: {
      api: api.nominate,
      action: "submit your nomination",
    },
    delete: {
      api: api.delete,
      onSuccess: closeDiscussion,
      action: "rescind your nomination",
    },
    toggleWatched: {
      api: api.toggleWatched,
      onStart: () => {
        if (focused && !some({ id: userId })(focused.seenBy)) celebrate();
      },
      action: "update your watched status",
    },
    markWatched: {
      api: api.markWatched,
      onStart: () => {
        if (pickedNoms.some((nom) => !some({ id: userId })(nom.seenBy))) {
          celebrate();
        }
      },
      onSuccess: stopPicking,
      action: "mark those watched",
    },
    updateNomRec: {
      api: api.updateNomRec,
      action: "update your recommendation",
    },
    addNomCom: {
      api: api.addNomCom,
      action: "add your comment",
    },
    updateNomCom: {
      api: api.updateNomCom,
      action: "update your comment",
    },
    toggleCompleted: {
      api: api.toggleCompleted,
      onStart: () => {
        if (focused && !focused.completedAt) celebrate();
      },
      action: "update the completed status",
    },
    vote: {
      api: api.vote,
      action: "update your vote",
    },
  });

  const fuse = new Fuse(nominees, {
    keys: ["movie.details.title"],
    threshold: 0.3,
  });

  const visible = useMemo(
    () =>
      applyView(
        fuse
          .search(query)
          .map(({ item }) => item)
          .filter((nom) => !nom.completedAt && !picks.includes(nom)),
        viewState,
        viewContext,
        additionalSorts,
      ),
    [nominees, picks, query, viewState, viewContext, additionalSorts],
  );

  const visibleIds = filter(Boolean)(
    get(all(), "movie", "tmdbId")(visible),
  ) as number[];

  const watched = useMemo(
    () =>
      orderBy(
        nominees.filter((nom) => nom.completedAt),
        (nom) => new Date(nom.completedAt!).getTime(),
        "desc",
      ),
    [nominees],
  );

  const existing = useMemo(
    () =>
      new Set(
        nominees.map((nom) => nom.movie.tmdbId).filter(Boolean) as number[],
      ),
    [nominees],
  );

  const showMeta = !isClub && new Set(map("userId")(nominees)).size > 2;
  const votesLeft =
    VOTES_PER_MONTH -
    nominees.flatMap(votersOf).filter(has({ id: userId })).length;

  const additionalMenuItems = [
    {
      type: "button",
      onClick: () => setIsImportOpen(true),
      label: "Import Movies",
    } as const,
  ];

  const theatreView = (
    <main
      className={classnames(styles.shell, {
        [styles.shellComparing]: isPicking,
      })}
    >
      <ShortlistHeader
        {...header}
        additionalMenuItems={canCurate ? additionalMenuItems : []}
      >
        {canVote && (
          <p className={styles.votesLeft} role="status">
            {votesLeft} {votesLeft === 1 ? "vote" : "votes"} left
          </p>
        )}
      </ShortlistHeader>

      <section
        className={styles.nominations}
        aria-labelledby="nominations-title"
      >
        <div className={styles.titleRow}>
          <h1 id="nominations-title" className={styles.sectionHeader}>
            {name}
          </h1>
          {theatreId && isMember && userId && (
            <NotificationBell
              key={theatreId}
              theatreId={theatreId}
              onError={setMessage}
            />
          )}
        </div>

        {(description || canCurate) && (
          <div className={styles.description}>
            <EditableComment
              value={description ?? ""}
              allowBlank
              emptyText="Add a description and #tags."
              editLabel="Edit list description"
              inputLabel="List description"
              onSave={when(canCurate)(actions.updateDescription)}
              renderActions={(draft, onChange, isSaving) => (
                <RoomTypePicker
                  value={draft}
                  onChange={onChange}
                  disabled={isSaving}
                />
              )}
            />
          </div>
        )}

        {picks.length > 0 && (
          <MovieClubSpotlight
            nominations={picks}
            cycle={cycle}
            onOpen={openDiscussion}
          />
        )}

        <ViewControls
          query={query}
          setQuery={setQuery}
          state={viewState}
          onChange={setViewState}
          existing={existing}
          excludeMovieIds={nominees.map(({ movie }) => movie.id)}
          isSubmitting={isSubmitting}
          onNominate={when(canNominate)(actions.nominate)}
          onSelect={when(canNominate)(openNomination)}
          additionalSorts={additionalSorts}
        />

        {(message || notice) && (
          <div className={styles.message} role="status">
            {message || notice}
          </div>
        )}
        {visible.length === 0 && !(picks.length > 0 && others.length === 0) && (
          <p className={styles.message} role="status">
            {others.length === 0
              ? `Nothing here yet.${canNominate ? " Add the first movie." : ""}`
              : "No movies match these filters."}
          </p>
        )}
        <MovieGrid nominees={visible}>
          {(nom, index) => (
            <MovieCard
              rank={index + 1}
              nomination={nom}
              hasSeen={some({ id: userId })(nom.seenBy)}
              isExpanded={focused === nom}
              showMeta={showMeta}
              footer={when(isClub)(
                <MovieClubVotes
                  nomination={nom}
                  userId={userId}
                  votesLeft={votesLeft}
                  disabled={isSubmitting}
                  onVote={when(canVote && nom.userId !== userId)(
                    (action: VoteAction) => actions.vote(nom.id, action),
                  )}
                />,
              )}
              {...cardProps(nom)}
            />
          )}
        </MovieGrid>
      </section>

      {isFantasyList(description) && (
        <FantasyDashboard
          nominees={nominees}
          onOpen={openDiscussion}
          onSaveBudget={canParticipate ? api.saveBudget : undefined}
        />
      )}

      {isSpecific && canCurate && (
        <Suggestions
          existing={existing}
          onSuggest={api.suggest}
          onSelect={openNomination}
        />
      )}

      {!isSpecific && watched.length > 0 && (
        <section className={styles.nominations} aria-labelledby="watched-title">
          <button
            type="button"
            className={styles.watchedToggle}
            id="watched-title"
            aria-expanded={isWatchedOpen}
            onClick={() => setIsWatchedOpen((open) => !open)}
          >
            {isWatchedOpen ? "▾" : "▸"} Watched
          </button>

          {isWatchedOpen && (
            <MovieGrid nominees={watched}>
              {(nom, index) => (
                <MovieCard
                  rank={index + 1}
                  nomination={nom}
                  hasSeen={some({ id: userId })(nom.seenBy)}
                  showMeta={true}
                  isExpanded={focused === nom}
                  isCompleted
                  {...cardProps(nom)}
                />
              )}
            </MovieGrid>
          )}
        </section>
      )}

      {canCurate && isImportOpen && (
        <div className={styles.bulkImport}>
          <BulkMovieImport
            onImport={api.importTitle}
            onClose={() => setIsImportOpen(false)}
            isDisabled={isSubmitting}
          />
        </div>
      )}

      <AnimatePresence>
        {picked && (
          <PickerBar
            picked={picked}
            theatreId={theatreId}
            canParticipate={canParticipate}
            isSubmitting={isSubmitting}
            isMenuOpen={isMenuOpen}
            setIsMenuOpen={setIsMenuOpen}
            menuRef={menuRef}
            onClickSelectAll={() => setPicked(visibleIds)}
            onClickCancel={stopPicking}
            onClickCompare={() => {
              if (picked.length >= 2) router.push(compareHref(picked));
            }}
            onClickMarkWatched={() =>
              actions.markWatched(map("movieId")(pickedNoms))
            }
            onClickCrossPost={() => {
              setIsMenuOpen(false);
              setCrossPosting(pickedNoms);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {crossPosting && theatreId && (
          <CrossPost
            films={crossPosting}
            theatreId={theatreId}
            onClose={() => setCrossPosting(null)}
            onPosted={({ films, lists }) => {
              stopPicking();
              setNotice(
                `Posted ${plural(films, "film")} to ${plural(lists, "list")}.`,
              );
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {focused && (
          <MovieDiscussion
            key={focused.id}
            nomination={focused}
            hasSeen={some({ id: userId })(focused.seenBy)}
            currentUserId={userId ?? null}
            onUpdateComment={when(canCurate && focused.userId === userId)(
              (comment: string) => actions.updateNomRec(focused.id, comment),
            )}
            onAddNomCom={when(canParticipate)((comment: string) =>
              actions.addNomCom(focused.id, comment),
            )}
            onUpdateNomCom={when(canParticipate)(actions.updateNomCom)}
            onMarkWatched={when(canParticipate)(() =>
              actions.toggleWatched(focused.movieId),
            )}
            onDelete={when(
              canCurate || (canNominate && focused.userId === userId),
            )(() => actions.delete(focused.id))}
            onToggleCompleted={when(canCurate)(async () => {
              if (await actions.toggleCompleted(focused.id)) {
                closeDiscussion();
              }
            })}
            onClose={closeDiscussion}
          />
        )}
      </AnimatePresence>
    </main>
  );

  return (
    <>
      <div hidden={Boolean(selected)}>{theatreView}</div>
      {selected && (
        <MovieNomination
          key={selected.id}
          movie={selected}
          initialComment={initialComment}
          onBack={closeMovie}
          onNominate={api.nominate}
        />
      )}
    </>
  );
}

export interface TheatreAPI {
  updateDescription: (description: string) => Promise<void>;
  importTitle: (title: string) => Promise<MovieImportResult>;
  suggest: (exclude: string[]) => Promise<Nomination[]>;
  saveBudget: (movieId: number, budget: number) => Promise<void>;
  delete: (nominationId: number) => Promise<void>;
  nominate: (candidate: Movie, comment: string) => Promise<void>;
  updateNomRec: (nominationId: number, comment: string) => Promise<void>;
  addNomCom: (nominationId: number, comment: string) => Promise<void>;
  updateNomCom: (nomcomId: number, comment: string) => Promise<void>;
  toggleWatched: (movieId: number) => Promise<void>;
  markWatched: (movieIds: number[]) => Promise<void>;
  toggleCompleted: (nominationId: number) => Promise<void>;
  vote: (nominationId: number, action: VoteAction) => Promise<void>;
}

interface ReadOnlyTheatreAPI extends TheatreAPI {
  isReadOnly: true;
}

const readOnly = () => Promise.reject(new Error("This theatre is read-only."));

const READ_ONLY_API: ReadOnlyTheatreAPI = {
  updateDescription: readOnly,
  importTitle: readOnly,
  suggest: readOnly,
  saveBudget: readOnly,
  delete: readOnly,
  nominate: readOnly,
  updateNomRec: readOnly,
  addNomCom: readOnly,
  updateNomCom: readOnly,
  toggleWatched: readOnly,
  markWatched: readOnly,
  toggleCompleted: readOnly,
  vote: readOnly,
  isReadOnly: true,
};

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;
