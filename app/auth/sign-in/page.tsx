import Link from "next/link";
import { Suspense } from "react";
import styles from "../AuthPage.module.css";
import { AuthPage } from "../AuthPage";
import { SignInForm } from "./SignInForm";

export default function SignInPage() {
  return (
    <AuthPage title="Welcome back">
      <Suspense fallback={<div className={styles.form} />}>
        <SignInForm />
      </Suspense>
      <p className={styles.footer}>
        New here? <Link href="/auth/sign-up">Join the club</Link>
      </p>
    </AuthPage>
  );
}
