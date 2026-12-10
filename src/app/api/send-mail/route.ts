import { NextRequest, NextResponse } from "next/server";
import nodemailer, { SendMailOptions } from "nodemailer";

const EMAIL_REGEX = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 dakika
const RATE_LIMIT_MAX_REQUESTS = 15;
const MAX_RECIPIENTS = 20;
const MAX_HTML_BYTES = 1024 * 1024; // 1 MB

const userRequestLog = new Map<string, number[]>();

function isRateLimited(uid: string): boolean {
    const now = Date.now();
    const recent = (userRequestLog.get(uid) || []).filter(
        (ts) => now - ts < RATE_LIMIT_WINDOW_MS
    );

    if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
        userRequestLog.set(uid, recent);
        return true;
    }

    recent.push(now);
    userRequestLog.set(uid, recent);

    // Periodic cleanup of inactive entries
    if (userRequestLog.size > 500) {
        for (const [key, timestamps] of userRequestLog.entries()) {
            const active = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
            if (active.length === 0) {
                userRequestLog.delete(key);
            } else {
                userRequestLog.set(key, active);
            }
        }
    }

    return false;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email?: string } | null> {
    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!apiKey) {
        console.error("Missing NEXT_PUBLIC_FIREBASE_API_KEY for token verification.");
        return null;
    }

    try {
        const res = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ idToken }),
                cache: "no-store",
            }
        );

        if (!res.ok) return null;

        const data = await res.json();
        const account = data?.users?.[0];
        if (!account?.localId || account.disabled) {
            return null;
        }

        return { uid: account.localId, email: account.email };
    } catch (error) {
        console.error("Firebase ID token verification failed:", error);
        return null;
    }
}

function parseAndValidateEmails(raw: unknown): string[] | null {
    if (raw === undefined || raw === null || raw === "") return [];
    if (typeof raw !== "string") return null;
    if (/[\r\n]/.test(raw)) return null;

    const emails = raw
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    for (const email of emails) {
        if (email.length > 254 || !EMAIL_REGEX.test(email)) {
            return null;
        }
    }

    return emails;
}

function sanitizeHeaderValue(value: string, maxLength: number): string {
    return value.replace(/[\r\n]+/g, " ").trim().slice(0, maxLength);
}

function sanitizeDisplayName(value: unknown): string {
    if (typeof value !== "string" || !value.trim()) {
        return "Cadance Studio";
    }
    const cleaned = value
        .replace(/[\r\n"<>\\]/g, "")
        .trim()
        .slice(0, 100);
    return cleaned || "Cadance Studio";
}

export async function POST(req: NextRequest) {
    try {
        // 1. Authenticate caller via Firebase ID token
        const authHeader = req.headers.get("authorization") || "";
        const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
        const idToken = bearerMatch?.[1]?.trim();

        if (!idToken) {
            return NextResponse.json(
                { error: "E-posta göndermek için oturum açmanız gerekiyor." },
                { status: 401 }
            );
        }

        const verifiedUser = await verifyFirebaseIdToken(idToken);
        if (!verifiedUser) {
            return NextResponse.json(
                { error: "Oturumunuz doğrulanamadı veya süresi doldu. Lütfen tekrar giriş yapın." },
                { status: 401 }
            );
        }

        // 2. Per-user rate limit
        if (isRateLimited(verifiedUser.uid)) {
            return NextResponse.json(
                { error: "Çok fazla e-posta gönderim isteği yapıldı. Lütfen birkaç dakika sonra tekrar deneyin." },
                { status: 429 }
            );
        }

        const body = await req.json();
        const { to, subject, html, text, cc, bcc, fromName } = body ?? {};

        // 3. Validate recipients, subject, and body
        const toEmails = parseAndValidateEmails(to);
        if (!toEmails || toEmails.length === 0) {
            return NextResponse.json(
                { error: "Geçerli bir alıcı e-posta adresi belirtilmelidir." },
                { status: 400 }
            );
        }

        const ccEmails = parseAndValidateEmails(cc);
        if (ccEmails === null) {
            return NextResponse.json(
                { error: "CC alanında geçersiz e-posta adresi bulunuyor." },
                { status: 400 }
            );
        }

        const bccEmails = parseAndValidateEmails(bcc);
        if (bccEmails === null) {
            return NextResponse.json(
                { error: "BCC alanında geçersiz e-posta adresi bulunuyor." },
                { status: 400 }
            );
        }

        if (toEmails.length + ccEmails.length + bccEmails.length > MAX_RECIPIENTS) {
            return NextResponse.json(
                { error: `Tek seferde en fazla ${MAX_RECIPIENTS} alıcıya e-posta gönderilebilir.` },
                { status: 400 }
            );
        }

        if (!subject || typeof subject !== "string" || !subject.trim()) {
            return NextResponse.json(
                { error: "E-posta konusu boş bırakılamaz." },
                { status: 400 }
            );
        }

        if (!html || typeof html !== "string") {
            return NextResponse.json(
                { error: "E-posta HTML içeriği bulunamadı." },
                { status: 400 }
            );
        }

        if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) {
            return NextResponse.json(
                { error: "E-posta içeriği izin verilen boyut sınırını aşıyor." },
                { status: 413 }
            );
        }

        const safeSubject = sanitizeHeaderValue(subject, 200);
        if (!safeSubject) {
            return NextResponse.json(
                { error: "E-posta konusu boş bırakılamaz." },
                { status: 400 }
            );
        }

        // 4. Server SMTP credentials
        const emailUser =
            process.env.Email_User ||
            process.env.EMAIL_USER ||
            process.env.email_user;

        const emailPass =
            process.env.Email_Pass ||
            process.env.EMAIL_PASS ||
            process.env.email_pass;

        const emailHost =
            process.env.Email_Host ||
            process.env.EMAIL_HOST;

        const emailPort =
            process.env.Email_Port ||
            process.env.EMAIL_PORT;

        if (!emailUser || !emailPass) {
            console.error("SMTP credentials are not configured on the server.");
            return NextResponse.json(
                {
                    error:
                        "E-posta gönderim servisi şu anda yapılandırılmamış. Lütfen sistem yöneticisi ile iletişime geçin.",
                },
                { status: 503 }
            );
        }

        let transporter;
        if (emailHost) {
            const port = Number(emailPort) || 587;
            transporter = nodemailer.createTransport({
                host: emailHost,
                port,
                secure: port === 465,
                auth: {
                    user: emailUser,
                    pass: emailPass,
                },
            });
        } else {
            transporter = nodemailer.createTransport({
                service: "gmail",
                auth: {
                    user: emailUser,
                    pass: emailPass,
                },
            });
        }

        const senderDisplayName = sanitizeDisplayName(fromName);
        const fromAddress = `"${senderDisplayName}" <${emailUser}>`;

        const mailOptions: SendMailOptions = {
            from: fromAddress,
            to: toEmails.join(", "),
            subject: safeSubject,
            html,
            text: typeof text === "string" && text.trim() ? text : "Cadance Studio E-Posta",
        };

        if (ccEmails.length > 0) {
            mailOptions.cc = ccEmails.join(", ");
        }
        if (bccEmails.length > 0) {
            mailOptions.bcc = bccEmails.join(", ");
        }

        const info = await transporter.sendMail(mailOptions);

        return NextResponse.json({
            success: true,
            messageId: info.messageId,
        });
    } catch (error: unknown) {
        console.error("Error in /api/send-mail:", error);
        return NextResponse.json(
            {
                error: "E-posta gönderilirken sunucu kaynaklı bir hata oluştu. Lütfen tekrar deneyin.",
            },
            { status: 500 }
        );
    }
}
