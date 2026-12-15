import { NextRequest, NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import { isFirebaseAdminConfigured } from "@/lib/firebase-admin/admin";
import { listAgentRevisions } from "@/lib/agent/revisionStore";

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
            { adminConfigured: false, revisions: [] },
            { status: 200 }
        );
    }

    try {
        const limitParam = Number(req.nextUrl.searchParams.get("limit") || "30");
        const revisions = await listAgentRevisions(
            authResult.user.uid,
            Number.isFinite(limitParam) ? limitParam : 30
        );
        return NextResponse.json(
            { adminConfigured: true, revisions },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error listing agent revisions:", error);
        return NextResponse.json(
            { error: "Otomatik yedekler yüklenirken bir hata oluştu." },
            { status: 500 }
        );
    }
}
