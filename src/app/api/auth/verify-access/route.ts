import { NextRequest, NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";

async function handleVerifyAccess(req: NextRequest) {
    const result = await verifyAuthorizedUserFromRequest(req);

    if (!result.ok) {
        return NextResponse.json(
            {
                authorized: false,
                code: result.code,
                error: result.error,
            },
            { status: result.status }
        );
    }

    return NextResponse.json(
        {
            authorized: true,
            uid: result.user.uid,
            email: result.user.email,
        },
        { status: 200 }
    );
}

export async function GET(req: NextRequest) {
    return handleVerifyAccess(req);
}

export async function POST(req: NextRequest) {
    return handleVerifyAccess(req);
}
