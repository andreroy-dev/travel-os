import * as FileSystem from 'expo-file-system/legacy';

import { ApiError, apiUrl } from '@/lib/api';

export type WalletDocument = {
  id: string;
  kind: string;
  title: string;
  reference_masked: string | null;
  shared_by?: string | null;
  expires_on: string | null;
  travel_space_id: string | null;
  file_name: string | null;
  content_type: string | null;
  file_size: number | null;
  has_file: boolean;
};

export const documentKinds = [
  ['passport', 'Passport'],
  ['visa', 'Visa'],
  ['insurance', 'Travel insurance'],
  ['international_driving_permit', 'International Driving Permit'],
  ['driving_licence', 'Driving licence'],
  ['boarding_pass', 'Boarding pass'],
  ['ticket', 'Ticket'],
  ['identification', 'ID card'],
  ['vaccination', 'Vaccination record'],
  ['other', 'Other'],
] as const;

export const kindLabel: Record<string, string> = Object.fromEntries(documentKinds);

/** Upload a scan or PDF. Only the file and its type are needed. */
export async function uploadWalletFile(
  token: string,
  file: { uri: string; name: string; type: string },
  fields: { kind: string; title?: string; expires_on?: string | null; travel_space_id?: string | null },
): Promise<WalletDocument> {
  const parameters: Record<string, string> = { kind: fields.kind };
  if (fields.title?.trim()) parameters.title = fields.title.trim();
  if (fields.expires_on) parameters.expires_on = fields.expires_on;
  if (fields.travel_space_id) parameters.travel_space_id = fields.travel_space_id;
  // Native multipart upload: streams the file from disk and works the same in Expo Go and real builds,
  // unlike fetch + FormData({ uri }), which fails on some iOS file URIs.
  let result: FileSystem.FileSystemUploadResult;
  try {
    result = await FileSystem.uploadAsync(apiUrl('/wallet/documents/upload'), file.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: file.type,
      parameters,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiError(0, 'Could not read or send that file. Check your connection, then try again or pick a different file.');
  }
  let payload: { detail?: unknown } | null = null;
  try {
    payload = JSON.parse(result.body);
  } catch {
    payload = null;
  }
  if (result.status < 200 || result.status >= 300) {
    const detail = typeof payload?.detail === 'string' ? payload.detail : `Could not upload that file (error ${result.status}).`;
    throw new ApiError(result.status, detail);
  }
  return payload as unknown as WalletDocument;
}

function extension(doc: WalletDocument) {
  if (doc.content_type === 'application/pdf') return 'pdf';
  if (doc.content_type === 'image/png') return 'png';
  if (doc.content_type?.startsWith('image/hei')) return 'heic';
  if (doc.content_type === 'image/webp') return 'webp';
  return 'jpg';
}

/**
 * A copy kept on the phone so documents open at a border with no signal (PRD 8.3).
 * Downloaded once, then reused.
 */
export async function localCopy(token: string, doc: WalletDocument): Promise<string> {
  const dir = `${FileSystem.documentDirectory}wallet/`;
  const path = `${dir}${doc.id}.${extension(doc)}`;
  const existing = await FileSystem.getInfoAsync(path);
  if (existing.exists) return path;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
  const result = await FileSystem.downloadAsync(apiUrl(`/wallet/documents/${doc.id}/file`), path, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (result.status !== 200) {
    await FileSystem.deleteAsync(path, { idempotent: true });
    throw new ApiError(result.status, 'Could not open that document. Check your connection and try again.');
  }
  return path;
}

export async function forgetLocalCopy(doc: WalletDocument) {
  const dir = `${FileSystem.documentDirectory}wallet/`;
  await FileSystem.deleteAsync(`${dir}${doc.id}.${extension(doc)}`, { idempotent: true }).catch(() => undefined);
}
