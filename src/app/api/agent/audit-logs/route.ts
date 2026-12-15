import { NextRequest, NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import { isFirebaseAdminConfigured } from "@/lib/firebase-admin/admin";
import { listAgentAuditLogs } from "@/lib/agent/auditLog";

export async function GET(req: NextRequest) {
    const authResult = await verifyAuthorizedUserFromRequest(req);
    if (!authResult.ok) {
        return NextResponse.json(
            { error: authResult.error, code: authResult.code },
            { status: authResult.status }
        );
    }

    if (!isFirebaseAdminConfigured()) {
        return NextResponse.json(
            { adminConfigured: false, logs: [] },
            { status: 200 }
        );
    }

    try {
        const limitParam = Number(req.nextUrl.searchParams.get("limit") || "50");
        const logs = await listAgentAuditLogs(
            authResult.user.uid,
            Number.isFinite(limitParam) ? limitParam : 50
        );
        return NextResponse.json(
            { adminConfigured: true, logs },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error listing agent audit logs:", error);
        return NextResponse.json(
            { error: "İşlem günlüğü yüklenirken bir hata oluştu." },
            { status: 500 }
        );
    }
}
