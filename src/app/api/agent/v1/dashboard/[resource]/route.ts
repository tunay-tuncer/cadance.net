import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { authenticateAgentRequest } from "@/lib/agent/tokenStore";
import {
    DASHBOARD_RESOURCES,
    DashboardResource,
    getRequiredScope,
} from "@/lib/agent/scopes";
import {
    createDashboardItem,
    listDashboardResource,
    ResourceNotFoundError,
    updateDashboardItem,
} from "@/lib/agent/dashboardService";

function parseResource(raw: string): DashboardResource | null {
    if ((DASHBOARD_RESOURCES as readonly string[]).includes(raw)) {
        return raw as DashboardResource;
    }
    return null;
}

export async function GET(
    req: NextRequest,
    context: { params: Promise<{ resource: string }> }
) {
    const { resource: rawResource } = await context.params;
    const resource = parseResource(rawResource);
    if (!resource) {
        return NextResponse.json(
            {
                code: "UNKNOWN_RESOURCE",
                error: `Geçersiz kaynak: '${rawResource}'. Desteklenenler: ${DASHBOARD_RESOURCES.join(", ")}.`,
            },
            { status: 404 }
        );
    }

    const auth = await authenticateAgentRequest(req, {
        requiredScope: getRequiredScope(resource, "read"),
        rateLimitKind: "read",
    });
    if (!auth.ok) {
        return NextResponse.json(
            { error: auth.error, code: auth.code },
            { status: auth.status }
        );
    }

    try {
        const sp = req.nextUrl.searchParams;
        const limitRaw = sp.get("limit");
        const limit = limitRaw ? Number(limitRaw) : undefined;

        const items = await listDashboardResource(auth.agent.ownerUid, resource, {
            date: sp.get("date") || undefined,
            fromDate: sp.get("fromDate") || undefined,
            toDate: sp.get("toDate") || undefined,
            limit: Number.isFinite(limit) ? limit : undefined,
        });

        return NextResponse.json(
            {
                resource,
                count: items.length,
                items,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error(`Agent GET dashboard/${resource} error:`, error);
        return NextResponse.json(
            { error: "Veriler okunurken bir hata oluştu." },
            { status: 500 }
        );
    }
}

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ resource: string }> }
) {
    const { resource: rawResource } = await context.params;
    const resource = parseResource(rawResource);
    if (!resource) {
        return NextResponse.json(
            {
                code: "UNKNOWN_RESOURCE",
                error: `Geçersiz kaynak: '${rawResource}'. Desteklenenler: ${DASHBOARD_RESOURCES.join(", ")}.`,
            },
            { status: 404 }
        );
    }

    const auth = await authenticateAgentRequest(req, {
        requiredScope: getRequiredScope(resource, "write"),
        rateLimitKind: "write",
    });
    if (!auth.ok) {
        return NextResponse.json(
            { error: auth.error, code: auth.code },
            { status: auth.status }
        );
    }

    try {
        const body = await req.json();
        const created = await createDashboardItem(auth.agent, resource, body);
        return NextResponse.json(
            {
                success: true,
                resource,
                id: created.id,
                item: created.item,
            },
            { status: 201 }
        );
    } catch (error) {
        if (error instanceof ZodError) {
            return NextResponse.json(
                {
                    code: "VALIDATION_ERROR",
                    error: error.issues[0]?.message || "Gönderilen veriler geçersiz.",
                    issues: error.issues,
                },
                { status: 400 }
            );
        }
        console.error(`Agent POST dashboard/${resource} error:`, error);
        return NextResponse.json(
            { error: "Kayıt oluşturulurken bir hata oluştu." },
            { status: 500 }
        );
    }
}

export async function PATCH(
    req: NextRequest,
    context: { params: Promise<{ resource: string }> }
) {
    const { resource: rawResource } = await context.params;
    const resource = parseResource(rawResource);
    if (!resource) {
        return NextResponse.json(
            {
                code: "UNKNOWN_RESOURCE",
                error: `Geçersiz kaynak: '${rawResource}'. Desteklenenler: ${DASHBOARD_RESOURCES.join(", ")}.`,
            },
            { status: 404 }
        );
    }

    const auth = await authenticateAgentRequest(req, {
        requiredScope: getRequiredScope(resource, "write"),
        rateLimitKind: "write",
    });
    if (!auth.ok) {
        return NextResponse.json(
            { error: auth.error, code: auth.code },
            { status: auth.status }
        );
    }

    try {
        const body = await req.json();
        const updated = await updateDashboardItem(auth.agent, resource, body);
        return NextResponse.json(
            {
                success: true,
                resource,
                id: updated.id,
                item: updated.item,
            },
            { status: 200 }
        );
    } catch (error) {
        if (error instanceof ZodError) {
            return NextResponse.json(
                {
                    code: "VALIDATION_ERROR",
                    error: error.issues[0]?.message || "Gönderilen veriler geçersiz.",
                    issues: error.issues,
                },
                { status: 400 }
            );
        }
        if (error instanceof ResourceNotFoundError) {
            return NextResponse.json(
                { code: error.code, error: error.message },
                { status: 404 }
            );
        }
        console.error(`Agent PATCH dashboard/${resource} error:`, error);
        return NextResponse.json(
            { error: "Kayıt güncellenirken bir hata oluştu." },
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
