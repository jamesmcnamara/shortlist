"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import manifest from "@/public/backdrops.json";
import styles from "./AuthPage.module.css";

type CropRange = "portrait" | "balanced" | "landscape";

const backdrops = manifest.backdrops;

function getCropRange(width: number, height: number): CropRange {
  const aspectRatio = width / height;
  return aspectRatio < 17 / 20
    ? "portrait"
    : aspectRatio < 6 / 5
      ? "balanced"
      : "landscape";
}

function shuffle<T>(items: T[]): T[] {
  return items
    .map((item) => ({ item, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item);
}

export function AuthBackdrop() {
  // Nothing shows until the client picks a random still.
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    const order = shuffle(backdrops.map((_, index) => index));
    const motionPreference = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    let interval: number | undefined;
    let suitableIndexes: number[] = [];

    const updateRotation = () => {
      window.clearInterval(interval);
      if (!motionPreference.matches && suitableIndexes.length > 1) {
        interval = window.setInterval(() => {
          setActiveIndex((index) => {
            const currentPosition = suitableIndexes.indexOf(index);
            return (
              suitableIndexes[(currentPosition + 1) % suitableIndexes.length] ??
              index
            );
          });
        }, 7000);
      }
    };

    const updateSuitableBackdrops = () => {
      const range = getCropRange(window.innerWidth, window.innerHeight);
      suitableIndexes = order.filter((index) =>
        backdrops[index].suitableFor.includes(range),
      );
      setActiveIndex((index) =>
        suitableIndexes.includes(index) ? index : (suitableIndexes[0] ?? -1),
      );
      updateRotation();
    };

    updateSuitableBackdrops();
    window.addEventListener("resize", updateSuitableBackdrops);
    motionPreference.addEventListener("change", updateRotation);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("resize", updateSuitableBackdrops);
      motionPreference.removeEventListener("change", updateRotation);
    };
  }, []);

  return (
    <div className={styles.backdrops} aria-hidden="true">
      {backdrops.map((backdrop, index) => {
        const style: CSSProperties & Record<`--position-${CropRange}`, string> =
          {
            "--position-portrait": `${backdrop.positions.portrait.x}% ${backdrop.positions.portrait.y}%`,
            "--position-balanced": `${backdrop.positions.balanced.x}% ${backdrop.positions.balanced.y}%`,
            "--position-landscape": `${backdrop.positions.landscape.x}% ${backdrop.positions.landscape.y}%`,
          };

        return (
          <Image
            key={backdrop.src}
            className={
              index === activeIndex
                ? `${styles.backdrop} ${styles.active}`
                : styles.backdrop
            }
            src={backdrop.src}
            alt=""
            fill
            sizes="100vw"
            unoptimized
            loading="eager"
            style={style}
            data-suitable-portrait={String(
              backdrop.suitableFor.includes("portrait"),
            )}
            data-suitable-balanced={String(
              backdrop.suitableFor.includes("balanced"),
            )}
            data-suitable-landscape={String(
              backdrop.suitableFor.includes("landscape"),
            )}
          />
        );
      })}
    </div>
  );
}
