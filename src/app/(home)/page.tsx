import styles from "./page.module.css";
import Link from "next/link";
import AuthCtaButton from "@/components/AuthCtaButton/AuthCtaButton";


export default function Home() {
  return (
    <section className={styles.mainContainer}>
      <h1><span>Hoş Geldiniz — </span>Cadance Panel</h1>
      <p className={styles.redirectText}>Müşterimizseniz ve yanlışlıkla bu sayfaya ulaştıysanız sizi <a href="https://cadancestudio.com">ana web sitemize</a> yönlendirelim.</p>

      <AuthCtaButton />
    </section>
  );
}
