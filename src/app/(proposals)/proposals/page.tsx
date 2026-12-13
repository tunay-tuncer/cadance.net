import React, { Suspense } from "react";
import type { Metadata } from "next";
import InvoiceBuilder from "./components/InvoiceBuilder/InvoiceBuilder";
import styles from "./page.module.css";

export const metadata: Metadata = {
    title: "Teklif Oluşturucu | Cadance",
    description: "Cadance Panel Canlı Teklif & Fatura Düzenleyici",
};

export default function InvoicePage() {
    return (
        <div className={styles.pageContainer}>
            <Suspense fallback={<div className={styles.loading}>Teklifler yükleniyor...</div>}>
                <InvoiceBuilder />
            </Suspense>
        </div>
    );
}