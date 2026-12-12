import type { ReactNode } from "react";
import { AuthBackdrop } from "./AuthBackdrop";
import styles from "./AuthPage.module.css";

interface AuthPageProps {
  title: string;
  children: ReactNode;
}

export function AuthPage({ title, children }: AuthPageProps) {
  return (
    <main className={styles.shell}>
      <AuthBackdrop />
      <div className={styles.content}>
        <div className={styles.brand}>
          <span>Shortlist</span>
        </div>
        <h1 className={styles.title}>{title}</h1>
        {children}
      </div>
    </main>
  );
}
