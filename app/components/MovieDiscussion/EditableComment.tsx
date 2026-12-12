import { useState, type ReactNode, type SubmitEventHandler } from "react";
import * as tags from "@/app/lib/tags";
import styles from "./MovieDiscussion.module.css";

interface EditableCommentProps {
  value: string;
  allowBlank: boolean;
  emptyText: string;
  editLabel: string;
  inputLabel: string;
  onSave?: (comment: string) => Promise<boolean>;
  renderActions?: (
    draft: string,
    onChange: (value: string) => void,
    isSaving: boolean,
  ) => ReactNode;
}

export function EditableComment({
  value,
  allowBlank,
  emptyText,
  editLabel,
  inputLabel,
  onSave,
  renderActions,
}: EditableCommentProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [isSaving, setIsSaving] = useState(false);

  const beginEdit = () => {
    setDraft(value);
    setIsEditing(true);
  };

  const submit: SubmitEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    const next = draft.trim();
    if ((!allowBlank && !next) || isSaving || !onSave) return;

    setIsSaving(true);
    try {
      if (await onSave(next)) setIsEditing(false);
    } finally {
      setIsSaving(false);
    }
  };

  if (isEditing) {
    return (
      <form className={styles.editCommentForm} onSubmit={submit}>
        <textarea
          aria-label={inputLabel}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          rows={2}
          autoFocus
        />
        <div className={styles.editActions}>
          {renderActions?.(draft, setDraft, isSaving)}
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={(!allowBlank && !draft.trim()) || isSaving}
          >
            {isSaving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <span className={styles.commentBody}>
      <span className={value ? styles.commentText : styles.emptyComment}>
        {value
          ? tags.split(value).map((part, index) =>
              part.type === "tag" ? (
                <span key={index} className={styles.tag}>
                  {part.value}
                </span>
              ) : (
                part.value
              ),
            )
          : emptyText}
      </span>
      {onSave && (
        <button
          className={styles.editComment}
          type="button"
          onClick={beginEdit}
          aria-label={editLabel}
          title={editLabel}
        >
          ✎
        </button>
      )}
    </span>
  );
}
