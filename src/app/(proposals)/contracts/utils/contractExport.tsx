import { pdf } from "@react-pdf/renderer";
import { auth } from "@/lib/fireabase/client";
import {
  clearCachedDriveAccessToken,
  getGoogleDriveAccessToken,
} from "@/lib/google/driveAuth";
import { sanitizeContractFileName } from "@/lib/contracts/contractUtils";
import { RenovationContractData } from "@/types/contract";
import { ContractPDFDocument } from "../components/ContractPDF/ContractPDF";

export interface GoogleDocExportResult {
  id: string;
  name: string;
  webViewLink: string;
  wasUpdated: boolean;
}

export interface GoogleDocExportOptions {
  existingFileId?: string;
  forceCreateNew?: boolean;
  contractId?: string;
}

/**
 * Generates the Contract PDF via @react-pdf/renderer and downloads it as `${contractName}.pdf`.
 */
export async function downloadContractPdf(
  contractData: RenovationContractData
): Promise<string> {
  const blob = await pdf(<ContractPDFDocument data={contractData} />).toBlob();
  const baseName = sanitizeContractFileName(
    contractData.contractName || "Anahtar-Teslim-Tadilat-Sozlesmesi"
  );
  const fileName = `${baseName}.pdf`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return fileName;
}

/**
 * Exports or updates the contract as a native Google Document in Google Drive
 * using the existing `drive.file` OAuth flow via `/api/contracts/export-google-doc`.
 */
export async function exportContractToGoogleDocs(
  contractData: RenovationContractData,
  options: GoogleDocExportOptions = {}
): Promise<GoogleDocExportResult> {
  const { existingFileId, forceCreateNew = false, contractId } = options;

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Google Docs oluşturmak için oturum açmanız gerekiyor.");
  }

  let firebaseIdToken = await currentUser.getIdToken();
  let accessToken = await getGoogleDriveAccessToken(false);

  const callEndpoint = (driveToken: string, idToken: string) =>
    fetch("/api/contracts/export-google-doc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${driveToken}`,
        "X-Firebase-Id-Token": idToken,
      },
      body: JSON.stringify({
        contractData,
        existingFileId,
        forceCreateNew,
        contractId,
      }),
    });

  let response = await callEndpoint(accessToken, firebaseIdToken);

  // Retry once with refreshed token if expired
  if (response.status === 401) {
    const errPreview = (await response.clone().json().catch(() => ({}))) as {
      code?: string;
    };
    if (errPreview.code === "INVALID_TOKEN" || errPreview.code === "MISSING_TOKEN") {
      firebaseIdToken = await currentUser.getIdToken(true);
    } else {
      clearCachedDriveAccessToken();
      accessToken = await getGoogleDriveAccessToken(true);
    }
    response = await callEndpoint(accessToken, firebaseIdToken);
  }

  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    webViewLink?: string;
    wasUpdated?: boolean;
    error?: string;
  };

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error(
        json.error
          ? `Google Drive erişim hatası (403): ${json.error}`
          : "Google Drive erişim izni reddedildi. Google hesabınızla drive.file yetkisini onaylayıp tekrar deneyin."
      );
    }
    throw new Error(
      json.error || `Google Docs oluşturulamadı (HTTP ${response.status}).`
    );
  }

  if (!json.id || !json.webViewLink) {
    throw new Error("Google Dokümanı oluşturuldu ancak bağlantı alınamadı.");
  }

  return {
    id: json.id,
    name: json.name || contractData.contractName,
    webViewLink: json.webViewLink,
    wasUpdated: Boolean(json.wasUpdated),
  };
}
