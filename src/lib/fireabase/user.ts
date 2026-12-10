import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./client"; // Firebase init yaptığın dosya
import { User as FirebaseUser } from "firebase/auth";

export async function createOrUpdateUser(user: FirebaseUser) {
    if (!user) return;

    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    const nextDisplayName = user.displayName || user.email?.split("@")[0] || "";
    const nextAvatarUrl = user.photoURL || "";

    // Kullanıcı Firestore'da yoksa yeni doküman oluştur
    if (!userSnap.exists()) {
        await setDoc(userRef, {
            uid: user.uid,
            email: user.email,
            displayName: nextDisplayName,
            avatarUrl: nextAvatarUrl,
            role: "admin", // Varsayılan rol (veya projenin ihtiyacına göre "client")
            createdAt: serverTimestamp(),
        });
        return;
    }

    // Yalnızca isim veya fotoğraf değiştiyse güncelle
    const existing = userSnap.data();
    if (
        existing.displayName !== nextDisplayName ||
        existing.avatarUrl !== nextAvatarUrl
    ) {
        await setDoc(
            userRef,
            {
                displayName: nextDisplayName,
                avatarUrl: nextAvatarUrl,
            },
            { merge: true }
        );
    }
}