import { NextRequest, NextResponse } from "next/server";
import { authenticateAgentRequest } from "@/lib/agent/tokenStore";
import { getDashboardOverview } from "@/lib/agent/dashboardService";
import { DASHBOARD_RESOURCES, getRequiredScope } from "@/lib/agent/scopes";

export async function GET(req: NextRequest) {
    const auth = await authenticateAgentRequest(req, { rateLimitKind: "read" });
    if (!auth.ok) {
        return NextResponse.json(
            { error: auth.error, code: auth.code },
            { status: auth.status }
        );
    }

    const hasAnyReadScope = DASHBOARD_RESOURCES.some((res) =>
        auth.agent.scopes.includes(getRequiredScope(res, "read"))
    );

    if (!hasAnyReadScope) {
        return NextResponse.json(
            {
                code: "INSUFFICIENT_SCOPE",
                error: "Bu anahtarın herhangi bir dashboard okuma yetkisi bulunmuyor.",
            },
            { status: 403 }
        );
    }

    try {
        const date = req.nextUrl.searchParams.get("date") || undefined;
        const data = await getDashboardOverview(auth.agent, { date });
        return NextResponse.json(
            {
                agent: {
                    name: auth.agent.agentName,
                    tokenLabel: auth.agent.tokenLabel,
                    scopes: auth.agent.scopes,
                },
                deleteEnabled: false,
                data,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("Agent dashboard overview error:", error);
        return NextResponse.json(
            { error: "Dashboard verileri okunurken bir hata oluştu." },
            { status: 500 }
        );
    }
}

export async function DELETE() {
    return NextResponse.json(
        {
            code: "DELETE_DISABLED",
            error: "Silme işlemleri güvenlik politikası gereği devre dışıdır.",
        },
        { status: 405 }
    );
}
