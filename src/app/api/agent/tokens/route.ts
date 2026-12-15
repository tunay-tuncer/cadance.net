import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import {
    FirebaseAdminNotConfiguredError,
    isFirebaseAdminConfigured,
} from "@/lib/firebase-admin/admin";
import { createAgentToken, listAgentTokens } from "@/lib/agent/tokenStore";
import { sanitizeAgentScopes } from "@/lib/agent/scopes";

const createTokenSchema = z.object({
    label: z.string().trim().min(1, "Kart adı boş olamaz.").max(80),
    scopes: z.array(z.string()).min(1, "En az bir yetki seçmelisiniz."),
    expiresInDays: z.number().int().min(1).max(365).default(90),
});

export async function GET(req: NextRequest) {
    const authResult = await verifyAuthorizedUserFromRequest(req);
    if (!authResult.ok) {
        return NextResponse.json(
            { error: authResult.error, code: authResult.code },
            { status: authResult.status }
        );
    }

    const adminConfigured = isFirebaseAdminConfigured();
    if (!adminConfigured) {
        return NextResponse.json(
            {
                adminConfigured: false,
                tokens: [],
            },
            { status: 200 }
        );
    }

    try {
        const tokens = await listAgentTokens(authResult.user.uid);
        return NextResponse.json(
            {
                adminConfigured: true,
                tokens,
            },
            { status: 200 }
        );
    } catch (error) {
        if (error instanceof FirebaseAdminNotConfiguredError) {
            return NextResponse.json(
                { adminConfigured: false, tokens: [] },
                { status: 200 }
            );
        }
        console.error("Error listing agent tokens:", error);
        return NextResponse.json(
            { error: "Hermes kartları yüklenirken bir hata oluştu." },
            { status: 500 }
        );
    }
}

export async function POST(req: NextRequest) {
    const authResult = await verifyAuthorizedUserFromRequest(req);
    if (!authResult.ok) {
        return NextResponse.json(
            { error: authResult.error, code: authResult.code },
            { status: authResult.status }
        );
    }

    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            {
                code: "FIREBASE_ADMIN_NOT_CONFIGURED",
                error:
                    "Sunucu veritabanı anahtarı (Firebase Service Account) henüz ayarlanmamış.",
            },
            { status: 503 }
        );
    }

    try {
        const body = await req.json();
        const parsed = createTokenSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { error: parsed.error.issues[0]?.message || "Geçersiz istek verisi." },
                { status: 400 }
            );
        }

        const scopes = sanitizeAgentScopes(parsed.data.scopes);
        if (scopes.length === 0) {
            return NextResponse.json(
                { error: "Geçerli en az bir erişim yetkisi seçmelisiniz." },
                { status: 400 }
            );
        }

        const created = await createAgentToken({
            ownerUid: authResult.user.uid,
            ownerEmail: authResult.user.email,
            label: parsed.data.label,
            scopes,
            expiresInDays: parsed.data.expiresInDays,
        });

        return NextResponse.json(
            {
                token: created.plainToken,
                record: created.record,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("Error creating agent token:", error);
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Hermes kartı oluşturulurken bir hata oluştu.",
            },
            { status: 500 }
        );
    }
}
