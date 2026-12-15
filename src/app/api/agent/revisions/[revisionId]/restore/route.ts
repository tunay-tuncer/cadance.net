import { NextRequest, NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import { isFirebaseAdminConfigured } from "@/lib/firebase-admin/admin";
import { restoreAgentRevision } from "@/lib/agent/revisionStore";
import {
    syncProjectAgreedPaymentFromContractsAdmin,
    syncProjectFinanceTotalsAdmin,
} from "@/lib/agent/workspaceService";

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ revisionId: string }> }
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
            { error: "Sunucu veritabanı anahtarı henüz ayarlanmamış." },
            { status: 503 }
        );
    }

    const { revisionId } = await context.params;
    if (!revisionId || revisionId.length > 128) {
        return NextResponse.json(
            { error: "Geçersiz yedek kimliği." },
            { status: 400 }
        );
    }

    try {
        const result = await restoreAgentRevision({
            ownerUid: authResult.user.uid,
            revisionId,
        });

        if (!result.restored) {
            return NextResponse.json(
                { error: "Belirtilen yedek kaydı bulunamadı." },
                { status: 404 }
            );
        }

        // Re-sync linked project totals after restoring a contract or finance record
        if (result.entityType === "contract" && result.projectId) {
            await syncProjectAgreedPaymentFromContractsAdmin(
                authResult.user.uid,
                result.projectId
            );
        } else if (result.entityType === "finance") {
            const snap = result.snapshot || {};
            const target =
                result.projectId ||
                (typeof snap.projectId === "string" && snap.projectId) ||
                (typeof snap.explanation === "string" ? snap.explanation : "");
            if (target) {
                await syncProjectFinanceTotalsAdmin(authResult.user.uid, target);
            }
        }

        return NextResponse.json(
            {
                success: true,
                title: result.title,
                entityType: result.entityType,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error restoring revision:", error);
        return NextResponse.json(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : "Yedek geri yüklenirken bir hata oluştu.",
            },
            { status: 500 }
        );
    }
}
