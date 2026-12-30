import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  jsonb,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { authUsers } from "./neon-auth-schema";
import type { MovieDetails as _MovieDetails } from "@lorenzopant/tmdb";
import type { JustWatchAvailability } from "@/app/lib/justwatch-types";
import type { BoxOfficeData, BoxOfficeSources } from "@/app/lib/box-office";
import type { MovieTrivia } from "@/app/lib/trivia";
import type {
  MovieClubTheatreExtension,
  MovieClubNominationExtension,
} from "@/app/lib/extensions/movieclub/shared";
import { SpecificTheatreExtension } from "@/app/lib/extensions/specific/shared";

export const redirects = pgTable(
  "redirects",
  {
    fromHandle: text("from_handle").primaryKey(),
    toHandle: text("to_handle").notNull(),
  },
  (table) => [
    check(
      "redirects_handles_valid",
      sql`${table.fromHandle} ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' AND ${table.toHandle} ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'`,
    ),
    check(
      "redirects_handles_different",
      sql`${table.fromHandle} <> ${table.toHandle}`,
    ),
  ],
);

/** A theatre is a shared watch list for a group. */
export const theatres = pgTable(
  "theatres",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    slug: text().notNull().default(""),
    watchlistFor: uuid("watchlist_for")
      .unique()
      .references(() => authUsers.id),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => authUsers.id),
    inviteCode: text("invite_code").notNull().unique(),
    // A separate link that grants the "admin" role on join instead of "member".
    adminInviteCode: text("admin_invite_code").notNull().unique(),
    description: text(),
    defaultSort: text("default_sort"),
    // Server-only state for opt-in behaviors, keyed by extension name.
    extensions: jsonb("extensions")
      .$type<{
        movieclub?: MovieClubTheatreExtension;
        specific?: SpecificTheatreExtension;
      }>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("theatres_creator_slug_idx").on(table.createdBy, table.slug),
  ],
);

export const theatreMembers = pgTable(
  "theatre_members",
  {
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id),
    role: text().notNull().default("member"),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.theatreId, table.userId] }),
    index("theatre_members_user_idx").on(table.userId),
  ],
);

export const tags = pgTable("tags", {
  name: text().primaryKey(),
});

export const theatreTags = pgTable(
  "theatre_tags",
  {
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    tag: text()
      .notNull()
      .references(() => tags.name, {
        onDelete: "restrict",
        onUpdate: "restrict",
      }),
  },
  (table) => [
    primaryKey({ columns: [table.theatreId, table.tag] }),
    index("theatre_tags_tag_theatre_idx").on(table.tag, table.theatreId),
  ],
);

export const movies = pgTable("movies", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  tmdbId: integer("tmdb_id").unique(),
  details: jsonb("details").notNull(),
  ratings: jsonb("ratings").notNull(),
  boxOffice: jsonb("box_office")
    .$type<BoxOfficeSources>()
    .notNull()
    .default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const subscriptions = pgTable(
  "subscriptions",
  {
    endpoint: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    p256dh: text().notNull(),
    auth: text().notNull(),
  },
  (table) => [index("subscriptions_user_idx").on(table.userId)],
);

export const notifications = pgTable(
  "notifications",
  {
    theatreId: uuid("theatre_id").notNull(),
    userId: uuid("user_id").notNull(),
    newMovies: boolean("new_movies").notNull().default(true),
    // Opt-outs from extension notifications, like `{ movieclub: { lead: false } }`.
    extensions: jsonb("extensions")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (table) => [
    primaryKey({ columns: [table.theatreId, table.userId] }),
    foreignKey({
      name: "notifications_theatre_members_fk",
      columns: [table.theatreId, table.userId],
      foreignColumns: [theatreMembers.theatreId, theatreMembers.userId],
    }).onDelete("cascade"),
  ],
);

export const nominations = pgTable(
  "nominations",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id),
    movieId: integer("movie_id")
      .notNull()
      .references(() => movies.id),
    comment: text("comment"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("nominations_theatre_movie_idx").on(
      table.theatreId,
      table.movieId,
    ),
  ],
);

// Nomination comment
export const nomcoms = pgTable(
  "nomcoms",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    theatreId: uuid("theatre_id")
      .notNull()
      .references(() => theatres.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id),
    nominationId: integer("nomination_id")
      .notNull()
      .references(() => nominations.id, { onDelete: "cascade" }),
    comment: text("comment"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("nomcoms_nomination_idx").on(table.nominationId)],
);

/**
 * "This person watched this movie" — a user-level fact that follows them into
 * every theatre, rather than something each theatre records separately.
 */
export const seen = pgTable(
  "seen",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    movieId: integer("movie_id")
      .notNull()
      .references(() => movies.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("seen_user_movie_idx").on(table.userId, table.movieId),
  ],
);

/**
 * "If you liked this": one person recommending a follow-up to a movie. It
 * belongs to the movie, not any theatre, and only points one way.
 */
export const recommendations = pgTable(
  "recommendations",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    movieId: integer("movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    recommendedMovieId: integer("recommended_movie_id")
      .notNull()
      .references(() => movies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    reason: text(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("recommendations_movie_recommended_user_idx").on(
      table.movieId,
      table.recommendedMovieId,
      table.userId,
    ),
    check(
      "recommendations_not_self",
      sql`${table.movieId} <> ${table.recommendedMovieId}`,
    ),
  ],
);

export type FeedbackCategory = "bug" | "feature" | "design" | "copy" | "other";

export const feedback = pgTable("feedback", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id")
    .notNull()
    .references(() => authUsers.id),
  category: text(),
  message: text().notNull(),
  resolved: boolean().notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const feedbackRelations = relations(feedback, ({ one }) => ({
  user: one(authUsers, {
    fields: [feedback.userId],
    references: [authUsers.id],
  }),
}));

export const theatresRelations = relations(theatres, ({ many, one }) => ({
  members: many(theatreMembers),
  nominations: many(nominations),
  tags: many(theatreTags),
  owner: one(authUsers, {
    fields: [theatres.createdBy],
    references: [authUsers.id],
  }),
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  theatres: many(theatreTags),
}));

export const theatreTagsRelations = relations(theatreTags, ({ one }) => ({
  theatre: one(theatres, {
    fields: [theatreTags.theatreId],
    references: [theatres.id],
  }),
  tagDefinition: one(tags, {
    fields: [theatreTags.tag],
    references: [tags.name],
  }),
}));

export const theatreMembersRelations = relations(theatreMembers, ({ one }) => ({
  theatre: one(theatres, {
    fields: [theatreMembers.theatreId],
    references: [theatres.id],
  }),
  user: one(authUsers, {
    fields: [theatreMembers.userId],
    references: [authUsers.id],
  }),
}));

export const nominationsRelations = relations(nominations, ({ one, many }) => ({
  theatre: one(theatres, {
    fields: [nominations.theatreId],
    references: [theatres.id],
  }),
  movie: one(movies, {
    fields: [nominations.movieId],
    references: [movies.id],
  }),
  nomcoms: many(nomcoms),
  nominator: one(authUsers, {
    fields: [nominations.userId],
    references: [authUsers.id],
  }),
}));

export const nomcomsRelations = relations(nomcoms, ({ one }) => ({
  nomination: one(nominations, {
    fields: [nomcoms.nominationId],
    references: [nominations.id],
  }),
  commenter: one(authUsers, {
    fields: [nomcoms.userId],
    references: [authUsers.id],
  }),
}));

export const seenRelations = relations(seen, ({ one }) => ({
  by: one(authUsers, { fields: [seen.userId], references: [authUsers.id] }),
  movie: one(movies, { fields: [seen.movieId], references: [movies.id] }),
}));

export type TheatreRole = "admin" | "member";

export type Theatre = typeof theatres.$inferSelect;
export type TheatreMember = Omit<typeof theatreMembers.$inferSelect, "role"> & {
  role: TheatreRole;
};
export type Movie = Omit<
  typeof movies.$inferSelect,
  "details" | "ratings" | "boxOffice"
> & {
  details: MovieDetails;
  ratings: MovieRatings;
};
export type RawNomination = typeof nominations.$inferSelect;
export type NominationExtensions = {
  movieclub?: MovieClubNominationExtension;
};
export type Nomination = RawNomination & {
  movie: Movie;
  nomcoms: NomCom[];
  nominator: Person;
  seenBy: Person[];
  extensions?: NominationExtensions;
};
export type NomCom = typeof nomcoms.$inferSelect & { commenter: Person };
export type Seen = typeof seen.$inferSelect;
export type Feedback = Omit<typeof feedback.$inferSelect, "category"> & {
  category: FeedbackCategory | null;
};

export interface User {
  id: string;
  name: string;
  email: string;
  username?: string | null;
}

export type Person = Pick<User, "id" | "name" | "username">;

export interface MovieDetails extends _MovieDetails {
  trivia?: MovieTrivia;
  posterUrl?: string | null;
  description?: string | null;
  year?: number | null;
  wikipediaUrl?: string | null;
  justWatch?: JustWatchAvailability;
  boxOffice?: BoxOfficeData;
}

export interface MDBResponse {
  ratings: MDBRating[];
  ids: {
    imdb?: string;
  };
}

export interface MDBRating {
  source: RatingSource;
  value: number | null;
  url: string | null;
  score: number | null;
  votes: number | null;
}

export type RatingSource =
  "imdb" | "letterboxd" | "tomatoes" | "popcorn" | "metacritic" | "rogerebert";

export interface MovieRatings {
  services: MDBRating[];
  raw: object;
}
