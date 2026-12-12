import { extract } from "@/app/lib/tags";

/** Opt-in list behaviors. Each is turned on by the hashtag with its name. */
export const EXTENSIONS = ["specific", "movieclub"] as const;

export type ExtensionName = (typeof EXTENSIONS)[number];

export const ROOM_TYPES = [
  {
    tag: "specific",
    description:
      'Think those "Very Specific Movie Lists": A collection of movies that all share some trope: Movies where Jake Gyllenhaal plays an unhinged psycho, Movies where a director processes their real life divorce and casts Scarlett Johansson. Select this and we\'ll try to think of more movies for ya.',
  },
  {
    tag: "fantasy",
    description:
      "A fantasy movie draft. With some friends draft some upcoming releases (or already released films if you want instant gratification) and we'll see who nets the most box office profit. Who has the savvy to be a studio exec and ruin our favorite franchises?",
  },
  {
    tag: "movieclub",
    description:
      "Like a book club but less lame. Everyone gets to nominate one movie and has 5 votes to spread across the nominees. You can't vote for your own! Branch out, ya philistine.",
  },
] as const;

/** Other hashtags that turn an extension on, besides its own name. */
const ALIASES: Partial<Record<ExtensionName, string[]>> = {
  movieclub: ["movie-club"],
};

/** A kind of notification an extension can send, which members can turn off. */
export interface NotificationCategory {
  id: string;
  label: string;
  description: string;
}

export const isExtension = (name: string): name is ExtensionName =>
  (EXTENSIONS as readonly string[]).includes(name);

/** Every hashtag that turns the extension on. */
export const extensionTags = (name: ExtensionName) => [
  name,
  ...(ALIASES[name] ?? []),
];

export const hasExtension = (
  name: ExtensionName,
  description?: string | null,
) => {
  const tags = extract(description ?? "");
  return extensionTags(name).some((tag) => tags.includes(tag));
};
