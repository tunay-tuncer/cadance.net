import { NextRequest, NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import { isFirebaseAdminConfigured } from "@/lib/firebase-admin/admin";
import {
    deleteAgentToken,
    revokeAgentToken,
    updateAgentTokenScopes,
} from "@/lib/agent/tokenStore";
import { sanitizeAgentScopes } from "@/lib/agent/scopes";

export async function PATCH(
    req: NextRequest,
    context: { params: Promise<{ tokenId: string }> }
) {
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
                error: "Sunucu veritabanı anahtarı henüz ayarlanmamış.",
            },
            { status: 503 }
        );
    }

    const { tokenId } = await context.params;
    if (!tokenId || tokenId.length > 128) {
        return NextResponse.json(
            { error: "Geçersiz kart kimliği." },
            { status: 400 }
        );
    }

    let body: { action?: string; scopes?: unknown } = {};
    try {
        const text = await req.text();
        if (text.trim()) {
            body = JSON.parse(text);
        }
    } catch {
        return NextResponse.json(
            { error: "Geçersiz istek gövdesi." },
            { status: 400 }
        );
    }

    try {
        if (body.action === "update_scopes") {
            const cleanScopes = sanitizeAgentScopes(body.scopes);
            if (cleanScopes.length === 0) {
                return NextResponse.json(
                    { error: "En az bir erişim yetkisi seçmelisiniz." },
                    { status: 400 }
                );
            }

            const updated = await updateAgentTokenScopes({
                ownerUid: authResult.user.uid,
                tokenId,
                scopes: cleanScopes,
            });

            if (!updated) {
                return NextResponse.json(
                    { error: "Belirtilen Hermes kartı bulunamadı." },
                    { status: 404 }
                );
            }

            return NextResponse.json({ success: true, record: updated }, { status: 200 });
        }

        const revoked = await revokeAgentToken({
            ownerUid: authResult.user.uid,
            tokenId,
        });

        if (!revoked) {
            return NextResponse.json(
                { error: "Belirtilen Hermes kartı bulunamadı." },
                { status: 404 }
            );
        }

        return NextResponse.json({ success: true, status: "revoked" }, { status: 200 });
    } catch (error) {
        console.error("Error updating agent token:", error);
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Kart güncellenirken bir hata oluştu.",
            },
            { status: 500 }
        );
    }
}

export async function DELETE(
    req: NextRequest,
    context: { params: Promise<{ tokenId: string }> }
) {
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
                error: "Sunucu veritabanı anahtarı henüz ayarlanmamış.",
            },
            { status: 503 }
        );
    }

    const { tokenId } = await context.params;
    if (!tokenId || tokenId.length > 128) {
        return NextResponse.json(
            { error: "Geçersiz kart kimliği." },
            { status: 400 }
        );
    }

    try {
        const deleted = await deleteAgentToken({
            ownerUid: authResult.user.uid,
            tokenId,
        });

        if (!deleted) {
            return NextResponse.json(
                { error: "Belirtilen Hermes kartı bulunamadı." },
                { status: 404 }
            );
        }

        return NextResponse.json({ success: true, deleted: true }, { status: 200 });
    } catch (error) {
        console.error("Error deleting agent token:", error);
        return NextResponse.json(
            { error: "Kart silinirken bir hata oluştu." },
            { status: 500 }
        );
    }
}
