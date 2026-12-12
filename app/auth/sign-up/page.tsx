import { Suspense } from "react";
import styles from "../AuthPage.module.css";
import { AuthPage } from "../AuthPage";
import { SignUpForm } from "./SignUpForm";

export default function SignUpPage() {
  return (
    <AuthPage title="Join the shortlist">
      <Suspense fallback={<div className={styles.form} />}>
        <SignUpForm />
      </Suspense>
    </AuthPage>
  );
}
