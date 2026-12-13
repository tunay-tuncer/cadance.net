'use client';

import { useState, type FormEvent } from "react";
import styles from "../login.module.css";

export default function LoginForm() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        setLoading(true);
    };

    return (
        <form onSubmit={handleSubmit} className={styles.form}>
            <label htmlFor="email" className={styles.label}>E-posta Adresi</label>
            <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@cadancestudio.com"
                required
                className={styles.input}
            />
            <label htmlFor="password" className={styles.label}>Şifre</label>
            <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Şifreniz"
                required
                className={styles.input}
            />
            <button type="submit" disabled={loading} className={styles.submitBtn}>
                {loading ? "Giriş yapılıyor..." : "E-posta ile Devam Et"}
            </button>
        </form>
    );
}
