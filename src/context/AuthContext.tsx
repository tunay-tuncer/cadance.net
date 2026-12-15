// src/context/AuthContext.tsx
'use client';

import {
    createContext,
    useContext,
    useEffect,
    useRef,
    useState,
    ReactNode,
} from "react";
import { onIdTokenChanged, signOut, User } from "firebase/auth";
import { auth } from "../lib/fireabase/client";
import { verifyUserAccess } from "../lib/fireabase/auth";
import { clearCachedDriveAccessToken } from "../lib/google/driveAuth";

interface AuthContextType {
    user: User | null;
    loading: boolean;
    authError: string | null;
    clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    loading: true,
    authError: null,
    clearAuthError: () => {},
});

export default function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [authError, setAuthError] = useState<string | null>(null);
    const [, setProfileVersion] = useState<number>(0);

    const verifyRequestIdRef = useRef<number>(0);
    const verifiedUidRef = useRef<string | null>(null);

    const clearAuthError = () => setAuthError(null);

    useEffect(() => {
        const unsubscribe = onIdTokenChanged(auth, async (currentUser) => {
            const requestId = ++verifyRequestIdRef.current;

            if (!currentUser) {
                verifiedUidRef.current = null;
                setUser(null);
                setProfileVersion((v) => v + 1);
                setLoading(false);
                return;
            }

            // Keep loading true until server confirms this user is on the allowlist
            if (verifiedUidRef.current !== currentUser.uid) {
                setLoading(true);
            }

            const accessCheck = await verifyUserAccess(currentUser);

            // Ignore stale responses if a newer auth change arrived
            if (requestId !== verifyRequestIdRef.current) {
                return;
            }

            if (accessCheck.authorized) {
                verifiedUidRef.current = currentUser.uid;
                setAuthError(null);
                setUser(currentUser);
                setProfileVersion((v) => v + 1);
                setLoading(false);
            } else {
                verifiedUidRef.current = null;
                setUser(null);
                setAuthError(
                    accessCheck.error ||
                        "Bu hesabın Cadance paneline erişim izni bulunmuyor."
                );
                setLoading(false);
                clearCachedDriveAccessToken();
                try {
                    await signOut(auth);
                } catch (signOutError) {
                    console.error("Failed to sign out unauthorized user:", signOutError);
                }
            }
        });

        return () => unsubscribe();
    }, []);

    return (
        <AuthContext.Provider value={{ user, loading, authError, clearAuthError }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);
