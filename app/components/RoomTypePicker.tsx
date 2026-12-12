import { useId, useRef } from "react";
import { ROOM_TYPES } from "@/app/lib/extensions";
import { extract } from "@/app/lib/tags";
import styles from "./RoomTypePicker.module.css";

interface RoomTypePickerProps {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}

export function RoomTypePicker({
  value,
  onChange,
  disabled,
}: RoomTypePickerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const hintId = useId();
  const tags = extract(value);

  const select = (tag: string) => {
    if (!tags.includes(tag)) {
      onChange(`${value}${value && !/\s$/.test(value) ? " " : ""}#${tag}`);
    }
    dialogRef.current?.close();
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        Room type
      </button>
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby={titleId}
        aria-describedby={hintId}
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
          <h2 id={titleId}>Room type</h2>
          <button type="button" onClick={() => dialogRef.current?.close()}>
            Close
          </button>
        </div>
        <p id={hintId} className={styles.hint}>
          Add a hashtag to your description. Save when you're ready.
        </p>
        <ul className={styles.types}>
          {ROOM_TYPES.map(({ tag, description }) => (
            <li key={tag}>
              <button
                type="button"
                className={styles.option}
                aria-label={`#${tag}`}
                onClick={() => select(tag)}
                disabled={disabled}
              >
                <span className={styles.tag}>#{tag}</span>
                <span className={styles.description}>{description}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
