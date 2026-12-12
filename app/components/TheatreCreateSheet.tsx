"use client";

import { useEffect, useRef, useState } from "react";
import { TheatreCreateForm } from "./TheatreCreateForm";
import styles from "./TheatreCreateSheet.module.css";

const PLACEHOLDERS = [
  "Friday Night Movies",
  "Reel Talk",
  "Spooky Scary",
  "Movies My Mom Would Hate",
  "Subtitles Required",
  "Comfort Rewatches",
  "Popcorn Required",
  "Movies I SHOULD watch...",
];

const nextPlaceholder = (current: string) => {
  const others = PLACEHOLDERS.filter((placeholder) => placeholder !== current);
  return others[Math.floor(Math.random() * others.length)];
};

interface TheatreCreateSheetProps {
  open: boolean;
  onClose: () => void;
  onCreated: (path: string) => void;
}

export function TheatreCreateSheet({
  open,
  onClose,
  onCreated,
}: TheatreCreateSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [placeholder, setPlaceholder] = useState(PLACEHOLDERS[0]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setPlaceholder(nextPlaceholder);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      className={styles.sheet}
      id="create-theatre-dialog"
      ref={dialogRef}
      aria-labelledby="create-theatre-title"
      onClose={onClose}
      onClick={(event) => {
        const { left, right, top, bottom } =
          event.currentTarget.getBoundingClientRect();
        const { clientX, clientY } = event;
        if (
          clientX < left ||
          clientX > right ||
          clientY < top ||
          clientY > bottom
        ) {
          event.currentTarget.close();
        }
      }}
    >
      <div className={styles.header}>
        <div>
          <h2 id="create-theatre-title" tabIndex={-1} autoFocus>
            What’s playing?
          </h2>
          <p>
            Give the list a name. If it ain’t punny enough, you can always
            rename it later.
          </p>
        </div>
        <button
          className={styles.close}
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close"
        />
      </div>
      <TheatreCreateForm
        onCreated={onCreated}
        submitLabel="Let’s ride"
        placeholder={placeholder}
      />
    </dialog>
  );
}
