import {
  GoogleAuthProvider,
  getAdditionalUserInfo,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth } from "./client";
import { createOrUpdateUser } from "./user"; // createOrUpdateUser dosyanın konumu
import { clearCachedDriveAccessToken } from "../google/driveAuth";

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    const result = await signInWithPopup(auth, provider);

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
    console.error("Google Sign-In Error:", error);
    throw error;
  }
}

export async function logout() {
  clearCachedDriveAccessToken();
  return await signOut(auth);
}