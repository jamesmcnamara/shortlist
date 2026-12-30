import type { Preview } from "@storybook/nextjs-vite";
import { sb } from "storybook/test";
import "../app/globals.css";

// Stories choose who is signed in with `mocked(useDataSession)`.
sb.mock(import("../app/lib/data/DataProvider.tsx"), { spy: true });

const fold = (name: string, width: number, height: number) => ({
  name,
  styles: { width: `${width}px`, height: `${height}px` },
  type: "mobile" as const,
});

const preview: Preview = {
  parameters: {
    nextjs: { appDirectory: true },
    viewport: {
      options: {
        foldClosed: fold("Fold closed, portrait", 476, 752),
        foldClosedLandscape: fold("Fold closed, landscape", 752, 476),
        foldOpen: fold("Fold open, portrait", 704, 933),
        foldOpenLandscape: fold("Fold open, landscape", 933, 704),
      },
    },
  },
  initialGlobals: { viewport: { value: "foldClosed", isRotated: false } },
};

export default preview;
