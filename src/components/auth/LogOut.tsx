"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { logout } from "@/lib/fireabase/auth";

const LogOut = () => {
    const router = useRouter();
    const [isLoggingOut, setIsLoggingOut] = useState(false);

    const handleLogOut = async () => {
        if (isLoggingOut) return;
        setIsLoggingOut(true);
        try {
            await logout();
            router.push("/login");
        } catch (error) {
            console.error("Logout failed:", error);
        } finally {
            setIsLoggingOut(false);
        }
    };

    return (
        <button type="button" onClick={handleLogOut} disabled={isLoggingOut}>
            {isLoggingOut ? "Çıkış yapılıyor..." : "Çıkış Yap"}
        </button>
    );
};

export default LogOut;
