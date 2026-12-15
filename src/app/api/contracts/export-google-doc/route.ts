import { NextResponse } from "next/server";
import { verifyAuthorizedUserFromRequest } from "@/lib/auth/serverAuth";
import { CADANCE_COMPANY_INFO } from "@/constants/companyInfo";
import { buildContractHtml } from "@/lib/contracts/buildContractHtml";
import { sanitizeContractFileName } from "@/lib/contracts/contractUtils";
import { RenovationContractData } from "@/types/contract";

const GOOGLE_DOCS_MIME = "application/vnd.google-apps.document";

interface ExportGoogleDocRequestBody {
  contractData?: RenovationContractData;
  existingFileId?: string;
  forceCreateNew?: boolean;
  contractId?: string;
}

const buildMultipartBody = (
  boundary: string,
  metadata: Record<string, unknown>,
  htmlContent: string
): Buffer => {
  const parts = [
    `--${boundary}\r\n`,
    "Content-Type: application/json; charset=UTF-8\r\n\r\n",
    JSON.stringify(metadata),
    `\r\n--${boundary}\r\n`,
    "Content-Type: text/html; charset=UTF-8\r\n\r\n",
    htmlContent,
    `\r\n--${boundary}--`,
  ];
  return Buffer.from(parts.join(""), "utf-8");
};

const uploadHtmlAsGoogleDoc = async (
  accessToken: string,
  title: string,
  htmlContent: string,
  appProperties: Record<string, string>,
  existingFileId?: string
): Promise<Response> => {
  const boundary = `cadance_gdoc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const isUpdate = Boolean(existingFileId);

  const folderId = process.env.GOOGLE_DRIVE_CONTRACTS_FOLDER_ID?.trim();
  const metadata: Record<string, unknown> = {
    name: title,
    mimeType: GOOGLE_DOCS_MIME,
    appProperties,
  };

  if (!isUpdate && folderId) {
    metadata.parents = [folderId];
  }

  const body = buildMultipartBody(boundary, metadata, htmlContent);

  const endpoint = isUpdate
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId!)}?uploadType=multipart&fields=id,name,webViewLink`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink";

  return fetch(endpoint, {
    method: isUpdate ? "PATCH" : "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: new Uint8Array(body),
  });
};

export async function POST(request: Request) {
  try {
    const authResult = await verifyAuthorizedUserFromRequest(request, {
      headerName: "x-firebase-id-token",
    });

    if (!authResult.ok) {
      return NextResponse.json(
        { error: authResult.error, code: authResult.code },
        { status: authResult.status }
      );
    }

    const authHeader = request.headers.get("authorization") || "";
    const accessToken = authHeader.replace(/^Bearer\s+/i, "").trim();

    if (!accessToken) {
      return NextResponse.json(
        { error: "Google Drive erişim anahtarı (access token) eksik." },
        { status: 401 }
      );
    }

    const payload = (await request.json()) as ExportGoogleDocRequestBody;
    const { contractData, existingFileId, forceCreateNew = false, contractId } =
      payload;

    if (!contractData) {
      return NextResponse.json(
        { error: "Sözleşme verisi eksik." },
        { status: 400 }
      );
    }

    const docTitle = sanitizeContractFileName(
      contractData.contractName || "Anahtar Teslim Tadilat Sözleşmesi"
    );

    const htmlContent = buildContractHtml(contractData, CADANCE_COMPANY_INFO);

    const appProperties: Record<string, string> = {
      cadanceDocType: "renovation_contract",
    };
    if (contractId || contractData.id) {
      appProperties.cadanceContractId = String(contractId || contractData.id);
    }
    if (contractData.projectId) {
      appProperties.cadanceProjectId = contractData.projectId;
    }

    let targetFileId =
      !forceCreateNew && existingFileId ? existingFileId : undefined;
    let wasUpdated = Boolean(targetFileId);

    let driveRes = await uploadHtmlAsGoogleDoc(
      accessToken,
      docTitle,
      htmlContent,
      appProperties,
      targetFileId
    );

    // If previously linked doc was deleted on Google Drive (404), create a new document cleanly
    if (driveRes.status === 404 && targetFileId) {
      targetFileId = undefined;
      wasUpdated = false;
      driveRes = await uploadHtmlAsGoogleDoc(
        accessToken,
        docTitle,
        htmlContent,
        appProperties,
        undefined
      );
    }

    if (!driveRes.ok) {
      let detail = "";
      try {
        const errJson = (await driveRes.json()) as {
          error?: { message?: string };
        };
        detail = errJson?.error?.message || "";
      } catch {
        // Ignore parse failures
      }

      return NextResponse.json(
        {
          error:
            detail ||
            `Google Docs yüklemesi başarısız oldu (HTTP ${driveRes.status}).`,
        },
        { status: driveRes.status }
      );
    }

    const fileJson = (await driveRes.json()) as {
      id?: string;
      name?: string;
      webViewLink?: string;
    };

    if (!fileJson.id) {
      return NextResponse.json(
        { error: "Google Dokümanı oluşturuldu ancak dosya kimliği alınamadı." },
        { status: 502 }
      );
    }

    const webViewLink =
      fileJson.webViewLink ||
      `https://docs.google.com/document/d/${fileJson.id}/edit`;

    return NextResponse.json({
      id: fileJson.id,
      name: fileJson.name || docTitle,
      webViewLink,
      wasUpdated,
    });
  } catch (error) {
    console.error("Google Docs export error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Google Docs oluşturulurken beklenmeyen bir hata oluştu.",
      },
      { status: 500 }
    );
  }
}
