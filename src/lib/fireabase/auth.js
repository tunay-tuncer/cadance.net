import {
  GoogleAuthProvider,
  getAdditionalUserInfo,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth } from "./client";
import { createOrUpdateUser } from "./user";
import { clearCachedDriveAccessToken } from "../google/driveAuth";

/**
 * Verifies with the server whether the signed-in Firebase user is on the email allowlist.
 */
export async function verifyUserAccess(firebaseUser) {
  if (!firebaseUser) {
    return {
      authorized: false,
      code: "MISSING_TOKEN",
      error: "Oturum bulunamadı.",
    };
  }

  try {
    const idToken = await firebaseUser.getIdToken();
    const res = await fetch("/api/auth/verify-access", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data?.authorized === true) {
      return {
        authorized: true,
        email: data.email || firebaseUser.email,
      };
    }

    return {
      authorized: false,
      code: data?.code || (res.status === 403 ? "ACCESS_DENIED" : "VERIFY_FAILED"),
      error:
        data?.error ||
        "Bu hesabın Cadance paneline erişim izni bulunmuyor.",
    };
  } catch (error) {
    console.error("Access verification request failed:", error);
    return {
      authorized: false,
      code: "NETWORK_ERROR",
      error:
        "Erişim yetkiniz doğrulanırken bir bağlantı hatası oluştu. Lütfen tekrar deneyin.",
    };
  }
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const result = await signInWithPopup(auth, provider);

    // Check server-side email allowlist BEFORE touching Firestore or updating profile
    const accessCheck = await verifyUserAccess(result.user);
    if (!accessCheck.authorized) {
      clearCachedDriveAccessToken();
      await signOut(auth);
      const accessError = new Error(accessCheck.error);
      accessError.code = accessCheck.code || "ACCESS_DENIED";
      throw accessError;
    }

    // Sync updated Google name/avatar into Firebase Auth profile on sign-in
    const additionalInfo = getAdditionalUserInfo(result);
    const googleProfile = additionalInfo?.profile;
    const googleProvider = result.user.providerData.find(
      (p) => p.providerId === "google.com"
    );

    const freshDisplayName =
      (typeof googleProfile?.name === "string" && googleProfile.name.trim()) ||
      googleProvider?.displayName ||
      result.user.displayName;

    const freshPhotoURL =
      (typeof googleProfile?.picture === "string" && googleProfile.picture.trim()) ||
      googleProvider?.photoURL ||
      result.user.photoURL;

    if (
      (freshDisplayName && freshDisplayName !== result.user.displayName) ||
      (freshPhotoURL && freshPhotoURL !== result.user.photoURL)
    ) {
      await updateProfile(result.user, {
        displayName: freshDisplayName || result.user.displayName,
        photoURL: freshPhotoURL || result.user.photoURL,
      });
      await result.user.reload();
      await result.user.getIdToken(true);
    }

    await createOrUpdateUser(auth.currentUser || result.user);

    return auth.currentUser || result.user;
  } catch (error) {
    if (error?.code !== "auth/popup-closed-by-user" && error?.code !== "ACCESS_DENIED") {
      console.error("Google Sign-In Error:", error);
    }
    throw error;
  }
}

export async function logout() {
  clearCachedDriveAccessToken();
  return await signOut(auth);
}
