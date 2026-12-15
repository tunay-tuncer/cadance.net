import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import Navbar from "@/components/layout/Navbar/Navbar";
import Currency from "@/components/layout/Navbar/Currency";
import styles from "./layout.module.css";

interface AgentLayoutProps {
    children: React.ReactNode;
}

export default function AgentLayout({ children }: AgentLayoutProps) {
    return (
        <ProtectedRoute>
            <div className={styles.wrapper}>
                <Navbar currencySlot={<Currency />} />
                <main className={styles.mainContent}>{children}</main>
            </div>
        </ProtectedRoute>
    );
}
