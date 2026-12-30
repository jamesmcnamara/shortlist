import detailStyles from "@/app/components/MovieDetail.module.css";
import discussionStyles from "@/app/components/MovieDiscussion/MovieDiscussion.module.css";
import { useDataSession } from "@/app/lib/data/DataProvider";
import type { RecommendationGroup } from "@/app/lib/recommendations";
import type { Movie, Person } from "@/src/db/schema";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { ComponentProps } from "react";
import { expect, mocked, screen, userEvent, within } from "storybook/test";
import { SWRConfig } from "swr";
import { Recommendations } from "./Recommendations";

const ME: Person = { id: "me", name: "James", username: "james" };
const LAUREL: Person = { id: "laurel", name: "Laurel", username: "laurel" };
const SAM: Person = { id: "sam", name: "Sam Okafor", username: "sam" };
const PRIYA: Person = { id: "priya", name: "Priya", username: "priya" };
const OSCAR: Person = { id: "oscar", name: "Oscar", username: "oscar" };

const poster = (path: string) => `https://image.tmdb.org/t/p/w342/${path}.jpg`;

const movie = (
  id: number,
  title: string,
  releaseDate: string,
  posterPath: string,
  backdropPath: string,
): Movie => ({
  id,
  tmdbId: id,
  createdAt: new Date("2026-01-01"),
  details: {
    title,
    release_date: releaseDate,
    posterUrl: poster(posterPath),
    backdrop_path: `/${backdropPath}.jpg`,
    genres: [],
    overview: "",
  } as unknown as Movie["details"],
  ratings: { raw: {}, services: [] } as unknown as Movie["ratings"],
});

const sorryToBotherYou = movie(
  1,
  "Sorry to Bother You",
  "2018-07-06",
  "peTl1V04E9ppvhgvNmSX0r2ALqO",
  "x832ykgj3fx0Q0MFKEno77XM47e",
);
const getOut = movie(
  6454,
  "Get Out",
  "2017-02-24",
  "tFXcEccSQMf3lfhfXKSU9iRBpa3",
  "bBQHALHRAaaORlPNXv7fNcRXYdx",
);
const us = movie(
  27,
  "Us",
  "2019-03-14",
  "ux2dU1jQ2ACIMShzB3yP93Udpzc",
  "sC0b8iPUHfZdD8kseLiHw3N8gkp",
);
const knivesOut = movie(
  6605,
  "Knives Out",
  "2019-11-27",
  "pThyQovXQrw2m0s9x82twj48Jq4",
  "4HWAQu28e2yaWrtupFPGFkdNU7V",
);
const parasite = movie(
  6574,
  "Parasite",
  "2019-05-30",
  "7IiTTgloJzvGI1TAYymCfbfl3vT",
  "TU9NIjwzjoKPwQHoHshkFcQUCG",
);
const yTuMama = movie(
  2,
  "Y Tu Mamá También",
  "2001-06-08",
  "aj3rqjab8jfc2fWmcS3H3c5qbur",
  "7aW9IZjpsoTXYEARlnOvTtl6EBr",
);
const worstPerson = movie(
  3,
  "The Worst Person in the World",
  "2021-10-13",
  "1NxGNQchGBTHXJ6RShLY1IlZqWn",
  "woYGBHERSMhIHqmkkRCbCXp81l4",
);
const SEARCHABLE = [getOut, us, knivesOut, parasite, yTuMama, worstPerson];

const card = (
  { id, details }: Movie,
  recommendations: [Person, string | null][],
): RecommendationGroup => ({
  movie: {
    id,
    title: details.title,
    year: details.release_date.slice(0, 4),
    posterUrl: details.posterUrl ?? null,
  },
  recommendations: recommendations.map(([author, reason], index) => ({
    id: id * 10 + index,
    reason,
    author,
  })),
});

const GROUPS = [
  card(getOut, [
    [ME, "Same satire with a sharper horror bite."],
    [
      LAUREL,
      "Peele made the dinner-party dread unbearable. Watch it with someone you trust.",
    ],
    [SAM, null],
    [PRIYA, "If you liked the twist, this one lands harder."],
    [OSCAR, "Class satire that actually commits to the bit."],
  ]),
  card(yTuMama, [[LAUREL, "Another road trip that gets weird."]]),
  card(worstPerson, [[SAM, null]]),
];

const json = (body: unknown, status = 200) => Response.json(body, { status });

/**
 * Fakes the recommendation and TMDB search endpoints in the browser. Writes
 * update the fake list so the add, edit and remove flows can be played with.
 */
function fakeApi(initial: RecommendationGroup[] | "error") {
  const original = globalThis.fetch;
  let groups = initial;

  const withoutRecommendation = (id: number) =>
    groups === "error"
      ? []
      : groups
          .map((group) => ({
            ...group,
            recommendations: group.recommendations.filter(
              (recommendation) => recommendation.id !== id,
            ),
          }))
          .filter((group) => group.recommendations.length > 0);

  globalThis.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      location.href,
    );
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};

    if (url.pathname.endsWith("/recommendations")) {
      if (groups === "error") {
        return json({ error: "Unable to load recommendations." }, 500);
      }
      if (method === "POST") {
        const picked = SEARCHABLE.find(
          ({ id }) => id === body.recommendedMovieId,
        )!;
        const existing = groups.find(({ movie }) => movie.id === picked.id);
        const mine = {
          id: Date.now(),
          reason: body.reason || null,
          author: ME,
        };
        groups = existing
          ? groups.map((group) =>
              group === existing
                ? {
                    ...group,
                    recommendations: [mine, ...group.recommendations],
                  }
                : group,
            )
          : [{ ...card(picked, []), recommendations: [mine] }, ...groups];
        return json({ id: mine.id }, 201);
      }
      if (method === "PATCH") {
        groups = groups.map((group) => ({
          ...group,
          recommendations: group.recommendations.map((recommendation) =>
            recommendation.id === body.id
              ? { ...recommendation, reason: body.reason || null }
              : recommendation,
          ),
        }));
        return new Response(null, { status: 204 });
      }
      if (method === "DELETE") {
        groups = withoutRecommendation(Number(url.searchParams.get("id")));
        return new Response(null, { status: 204 });
      }
      return json(groups);
    }

    if (url.pathname === "/api/tmdb/search") {
      const query = url.searchParams.get("query")?.toLowerCase() ?? "";
      return json({
        results: SEARCHABLE.filter(({ details }) =>
          details.title.toLowerCase().includes(query),
        ),
        hasMore: false,
      });
    }

    return original(input, init);
  };

  return () => {
    globalThis.fetch = original;
  };
}

interface RecommendationsStoryArgs extends ComponentProps<
  typeof Recommendations
> {
  /** Movie detail page, or the bottom of a theatre's discussion drawer. */
  placement: "detail" | "drawer";
  signedIn: boolean;
  recommendations: RecommendationGroup[] | "error";
}

const meta = {
  title: "Movies/If you liked this",
  component: Recommendations,
  args: {
    movie: sorryToBotherYou,
    placement: "detail",
    signedIn: true,
    recommendations: GROUPS,
  },
  argTypes: {
    movie: { control: false },
    className: { table: { disable: true } },
    titleClassName: { table: { disable: true } },
    onRecommendingChange: { table: { disable: true } },
    recommendations: { control: false },
  },
  beforeEach: ({ args }) => {
    mocked(useDataSession).mockReturnValue({
      userId: args.signedIn ? ME.id : undefined,
      username: args.signedIn ? ME.username : undefined,
      isPending: false,
      error: null,
      retry: () => undefined,
      cacheReady: true,
    });
    return fakeApi(args.recommendations);
  },
  decorators: [
    (Story, { args }) => (
      // A fresh cache per story, so one story's data never leaks into another.
      <SWRConfig
        key={JSON.stringify([args.signedIn, args.recommendations])}
        value={{
          provider: () => new Map(),
          dedupingInterval: 0,
          shouldRetryOnError: false,
        }}
      >
        <Story />
      </SWRConfig>
    ),
  ],
  render: ({ placement, signedIn, recommendations, ...args }) =>
    placement === "drawer" ? (
      <div style={{ background: "var(--surface)", padding: "1.25rem" }}>
        <Recommendations
          {...args}
          className={discussionStyles.recommendations}
          titleClassName={discussionStyles.recommendationsTitle}
        />
      </div>
    ) : (
      <div className={detailStyles.body}>
        <Recommendations
          {...args}
          className={detailStyles.section}
          titleClassName={detailStyles.sectionTitle}
        />
      </div>
    ),
} satisfies Meta<RecommendationsStoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Several people's reasons for the same movie share one card, yours first. */
export const WithRecommendations: Story = {};

/** As it appears at the bottom of a theatre's discussion drawer. */
export const InTheatreDrawer: Story = { args: { placement: "drawer" } };

/** Unfolded and landscape widths lay the cards out in two columns. */
export const TwoColumns: Story = {
  globals: { viewport: { value: "foldOpenLandscape", isRotated: false } },
};

export const Empty: Story = { args: { recommendations: [] } };

/** Read-only: no Recommend button, no edit pencil. */
export const SignedOut: Story = { args: { signedIn: false } };

/** Signed-out visitors don't see the section at all until there's something to read. */
export const SignedOutEmpty: Story = {
  args: { signedIn: false, recommendations: [] },
};

export const LoadError: Story = { args: { recommendations: "error" } };

export const ShowAllReasons: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Show all 5" }),
    );
    await expect(await canvas.findByText(/actually commits/)).toBeVisible();
  },
};

export const EditingYourReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Edit why you recommend Get Out",
      }),
    );
    await expect(
      canvas.getByRole("button", { name: "Remove" }),
    ).toBeInTheDocument();
  },
};

export const Searching: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "+ Recommend" }),
    );
    await userEvent.type(
      canvas.getByLabelText("Search for a movie to recommend"),
      "out",
    );
    await expect(
      await canvas.findByRole("button", { name: /Knives Out/ }),
    ).toBeVisible();
  },
};

export const NoSearchResults: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "+ Recommend" }),
    );
    await userEvent.type(
      canvas.getByLabelText("Search for a movie to recommend"),
      "zzz",
    );
    await expect(await canvas.findByText("No matching movies.")).toBeVisible();
  },
};

/** Picking a result opens the same screen used to add a movie to a theatre. */
export const WritingAReason: Story = {
  play: async (context) => {
    await Searching.play!(context);
    await userEvent.click(
      within(context.canvasElement).getByRole("button", { name: /Knives Out/ }),
    );
    await expect(
      await screen.findByRole("button", { name: "Recommend movie" }),
    ).toBeVisible();
  },
};

/** Picking a movie you already recommended edits your existing reason. */
export const ReRecommending: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "+ Recommend" }),
    );
    await userEvent.type(
      canvas.getByLabelText("Search for a movie to recommend"),
      "get out",
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Get Out/ }),
    );
    await expect(
      await screen.findByRole("button", { name: "Save recommendation" }),
    ).toBeVisible();
  },
};
