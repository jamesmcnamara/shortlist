"use client";

import { useId, useState } from "react";
import { api } from "@/app/lib/api";
import { withTargetValue } from "@/app/lib/utils";
import styles from "./FormPage.module.css";

interface TheatreCreateFormProps {
  onCreated: (path: string) => void;
  submitLabel?: string;
  placeholder?: string;
}

export function TheatreCreateForm({
  onCreated,
  submitLabel = "Create",
  placeholder = "Friday Night Movies",
}: TheatreCreateFormProps) {
  const nameId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    setError("");
    setIsSubmitting(true);
    let path: string;
    try {
      const theatre = await api.theatres.create({ name: name.trim() });
      path = theatre.path;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to create the theatre.",
      );
      setIsSubmitting(false);
      return;
    }
    setName("");
    setIsSubmitting(false);
    onCreated(path);
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={nameId}>
          Name
        </label>
        <input
          className={styles.input}
          id={nameId}
          value={name}
          onChange={withTargetValue(setName)}
          placeholder={placeholder}
          autoCapitalize="words"
          required
        />
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <button
        className={styles.submit}
        type="submit"
        disabled={isSubmitting || !name.trim()}
      >
        {isSubmitting ? "Creating…" : submitLabel}
      </button>
    </form>
  );
}
