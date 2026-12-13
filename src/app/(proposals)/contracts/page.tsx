import React, { Suspense } from "react";
import type { Metadata } from "next";
import ContractBuilder from "./components/ContractBuilder/ContractBuilder";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Sözleşmeler | Cadance",
  description:
    "Cadance Dashboard Anahtar Teslim Tadilat ve Dekorasyon Sözleşmesi Oluşturucu",
};

export default function ContractsPage() {
  return (
    <div className={styles.pageContainer}>
      <Suspense
        fallback={
          <div className={styles.loading}>Sözleşme modülü yükleniyor...</div>
        }
      >
        <ContractBuilder />
      </Suspense>
    </div>
  );
}
