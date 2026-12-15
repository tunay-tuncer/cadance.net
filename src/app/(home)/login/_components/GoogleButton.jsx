'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "../login.module.css";
import { FcGoogle } from "react-icons/fc";
import { signInWithGoogle } from "../../../../lib/fireabase/auth";
import { useAuth } from "@/context/AuthContext";

export default function GoogleAuthButton() {
    const router = useRouter();
    const { authError, clearAuthError } = useAuth();
    const [localError, setLocalError] = useState(null);
    const [isSigningIn, setIsSigningIn] = useState(false);

    const displayError = localError || authError;

    const handleGoogleSignIn = async () => {
        if (isSigningIn) return;
        setLocalError(null);
        clearAuthError();
        setIsSigningIn(true);

        try {
            await signInWithGoogle();
            router.push("/dashboard");
        } catch (error) {
            if (error?.code === "auth/popup-closed-by-user") {
                return;
            }
            setLocalError(
                error?.message ||
                    "Giriş yapılırken bir hata oluştu. Lütfen tekrar deneyin."
            );
        } finally {
            setIsSigningIn(false);
        }
    };

    return (
        <>
            {displayError && (
                <div role="alert" className={styles.errorBanner}>
                    {displayError}
                </div>
            )}
            <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSigningIn}
                className={styles.googleBtn}
            >
                <FcGoogle />
                <span>
                    {isSigningIn ? "Yetki kontrol ediliyor..." : "Google ile Giriş Yap"}
                </span>
            </button>
        </>
    );
}
