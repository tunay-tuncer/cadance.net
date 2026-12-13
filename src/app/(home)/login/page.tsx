import Link from "next/link";
//COMPONENTS
import LoginForm from "./_components/LoginForm";
import GoogleAuthButton from "./_components/GoogleButton";
//STYLES
import styles from "./login.module.css";
//ICONS
import { FaChevronLeft } from "react-icons/fa";

const Page = () => {
    return (
        <section className={styles.mainContainer}>
            <div className={styles.loginCard}>
                <h1 className={styles.title}>Tekrar Hoş Geldiniz</h1>
                <p className={styles.subtitle}>Yönetim paneline devam etmek için giriş yapın</p>

                <LoginForm />

                <div className={styles.divider}><span>veya</span></div>

                <GoogleAuthButton />

                <Link href={"/"} className={styles.backButton}>
                    <FaChevronLeft />
                </Link>
            </div>
        </section>
    )
}

export default Page