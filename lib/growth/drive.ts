import "server-only";

import { createAdminClient } from "@/lib/db/server";
import { getSecrets } from "@/lib/secrets";

/**
 * Company Drive: one Google account (connected by an admin in Connections)
 * holds the files; LYNVO OS shows only the "LYNVO OS" folder in it. Every file
 * id from the browser is checked to sit inside that folder before anything is
 * read, changed or downloaded.
 */

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const FOLDER = "application/vnd.google-apps.folder";
export const ROOT_NAME = "LYNVO OS";
export const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive", "openid", "email"];
const FIELDS = "id,name,mimeType,size,modifiedTime,iconLink,webViewLink,parents,thumbnailLink";

export class DriveError extends Error {}

export type DriveFile = { id: string; name: string; mimeType: string; size?: string; modifiedTime: string; iconLink?: string; webViewLink?: string; parents?: string[]; thumbnailLink?: string };
export type DriveConfig = { email: string | null; rootId: string; connectedAt: string };

/** Google Docs, Sheets and Slides have no file to download; export them instead. */
export const EXPORTS: Record<string, { mime: string; ext: string }> = {
  "application/vnd.google-apps.document": { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" },
  "application/vnd.google-apps.spreadsheet": { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" },
  "application/vnd.google-apps.presentation": { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ext: "pptx" },
  "application/vnd.google-apps.drawing": { mime: "application/pdf", ext: "pdf" },
};

// ---------------------------------------------------------------- auth

let token: { value: string; expires: number; refresh: string } | null = null;

export async function driveConfig(): Promise<DriveConfig | null> {
  const { data } = await createAdminClient().from("site_settings").select("value").eq("key", "drive_config").maybeSingle();
  const value = (data as { value: unknown } | null)?.value as DriveConfig | null;
  return value && typeof value === "object" && value.rootId ? value : null;
}

export async function saveDriveConfig(config: DriveConfig | null) {
  const db = createAdminClient();
  if (!config) await db.from("site_settings").delete().eq("key", "drive_config");
  else await db.from("site_settings").upsert({ key: "drive_config", value: config, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

/** Swap an OAuth code (from /api/drive/callback) for tokens. */
export async function exchangeCode(code: string, redirectUri: string) {
  const keys = await getSecrets(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: keys.GOOGLE_CLIENT_ID, client_secret: keys.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error_description?: string; error?: string };
  if (!response.ok || !body.access_token) throw new DriveError(body.error_description || body.error || "Google refused the sign-in.");
  return body as { access_token: string; refresh_token?: string; expires_in: number };
}

async function accessToken() {
  const keys = await getSecrets(["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_DRIVE_REFRESH_TOKEN"] as const);
  if (!keys.GOOGLE_DRIVE_REFRESH_TOKEN) throw new DriveError("Google Drive isn't connected yet. An admin can connect it in Connections → Google Drive.");
  if (token && token.refresh === keys.GOOGLE_DRIVE_REFRESH_TOKEN && token.expires > Date.now() + 60_000) return token.value;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: keys.GOOGLE_CLIENT_ID, client_secret: keys.GOOGLE_CLIENT_SECRET, refresh_token: keys.GOOGLE_DRIVE_REFRESH_TOKEN, grant_type: "refresh_token" }),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !body.access_token) {
    throw new DriveError(
      body.error === "invalid_grant"
        ? "Google disconnected the Drive (the app may still be in “Testing”, or access was removed). Reconnect it in Connections → Google Drive."
        : "Couldn't sign in to Google Drive. Check the client ID and secret in Connections.",
    );
  }
  token = { value: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000, refresh: keys.GOOGLE_DRIVE_REFRESH_TOKEN };
  return token.value;
}

export async function google(path: string, init: RequestInit & { raw?: boolean; base?: string } = {}) {
  const { raw, base, ...rest } = init;
  const url = `${base ?? API}${path}${path.includes("?") ? "&" : "?"}supportsAllDrives=true`;
  const response = await fetch(url, { ...rest, headers: { authorization: `Bearer ${await accessToken()}`, ...(rest.headers ?? {}) } });
  if (raw) return response;
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    if (response.status === 404) throw new DriveError("That file isn't in the Drive any more.");
    if (response.status === 403 && /storage quota/i.test(body.error?.message ?? "")) throw new DriveError("The Google Drive is full. Free up space or buy more storage in Google One.");
    throw new DriveError(body.error?.message ?? `Google Drive error ${response.status}.`);
  }
  return response.status === 204 ? null : response.json();
}

const quote = (value: string) => `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

// ---------------------------------------------------------------- folders

/** Find the LYNVO OS folder in My Drive, or make it. */
export async function ensureRoot() {
  const found = (await google(`/files?q=${encodeURIComponent(`name = ${quote(ROOT_NAME)} and mimeType = '${FOLDER}' and 'root' in parents and trashed = false`)}&fields=files(id)`)) as { files: { id: string }[] };
  if (found.files[0]) return found.files[0].id;
  const created = (await google("/files?fields=id", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: ROOT_NAME, mimeType: FOLDER }) })) as { id: string };
  for (const name of ["Clients", "Marketing", "Sales", "Team & HR", "Templates"]) {
    await google("/files?fields=id", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [created.id] }) });
  }
  return created.id;
}

const parentsCache = new Map<string, { parents: string[]; at: number }>();

async function parentsOf(id: string) {
  const cached = parentsCache.get(id);
  if (cached && Date.now() - cached.at < 60_000) return cached.parents;
  const file = (await google(`/files/${encodeURIComponent(id)}?fields=parents,trashed`)) as { parents?: string[]; trashed?: boolean };
  const parents = file.trashed ? [] : (file.parents ?? []);
  parentsCache.set(id, { parents, at: Date.now() });
  return parents;
}

/** True if `id` is the root folder or anywhere below it. */
export async function insideRoot(id: string, rootId: string) {
  if (!/^[\w-]{10,100}$/.test(id)) return false;
  let level = [id];
  for (let depth = 0; depth < 12 && level.length; depth += 1) {
    if (level.includes(rootId)) return true;
    const next: string[] = [];
    for (const item of level) next.push(...(await parentsOf(item).catch(() => [])));
    level = next;
  }
  return false;
}

/** Throws unless Drive is connected and `id` (default: the root) is inside it. */
export async function guard(id?: string | null) {
  const config = await driveConfig();
  if (!config) throw new DriveError("Google Drive isn't connected yet. An admin can connect it in Connections → Google Drive.");
  const target = id || config.rootId;
  if (target !== config.rootId && !(await insideRoot(target, config.rootId))) throw new DriveError("That file isn't in the company Drive.");
  return { config, id: target };
}

/** The folder path from the root down to `id`, for breadcrumbs. */
export async function pathTo(id: string, rootId: string) {
  const trail: { id: string; name: string }[] = [];
  let current = id;
  for (let depth = 0; depth < 12 && current !== rootId; depth += 1) {
    const file = (await google(`/files/${encodeURIComponent(current)}?fields=id,name,parents`)) as { id: string; name: string; parents?: string[] };
    trail.unshift({ id: file.id, name: file.name });
    current = file.parents?.[0] ?? rootId;
  }
  return [{ id: rootId, name: "Company Drive" }, ...trail];
}

// ---------------------------------------------------------------- files

export async function listFolder(folderId: string, pageToken?: string) {
  const q = encodeURIComponent(`${quote(folderId)} in parents and trashed = false`);
  const result = (await google(`/files?q=${q}&fields=nextPageToken,files(${FIELDS})&orderBy=folder,name_natural&pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`)) as {
    files: DriveFile[];
    nextPageToken?: string;
  };
  return result;
}

/** Search by name and text across the Drive, keeping only what is inside the company folder. */
export async function searchFiles(text: string, rootId: string) {
  const clean = text.trim().slice(0, 100);
  const q = encodeURIComponent(`(name contains ${quote(clean)} or fullText contains ${quote(clean)}) and trashed = false`);
  const result = (await google(`/files?q=${q}&fields=files(${FIELDS})&pageSize=40`)) as { files: DriveFile[] };
  const inside: DriveFile[] = [];
  for (const file of result.files) if (await insideRoot(file.id, rootId)) inside.push(file);
  return inside;
}

export async function getFile(id: string) {
  return (await google(`/files/${encodeURIComponent(id)}?fields=${FIELDS}`)) as DriveFile;
}

export async function createFolder(name: string, parentId: string) {
  return (await google(`/files?fields=${FIELDS}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.slice(0, 200), mimeType: FOLDER, parents: [parentId] }) })) as DriveFile;
}

export async function renameFile(id: string, name: string) {
  return (await google(`/files/${encodeURIComponent(id)}?fields=${FIELDS}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.slice(0, 200) }) })) as DriveFile;
}

export async function moveFile(id: string, from: string, to: string) {
  return (await google(`/files/${encodeURIComponent(id)}?addParents=${encodeURIComponent(to)}&removeParents=${encodeURIComponent(from)}&fields=${FIELDS}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: "{}" })) as DriveFile;
}

/** Into Google Drive's bin: recoverable there for 30 days. */
export async function trashFile(id: string) {
  parentsCache.delete(id);
  await google(`/files/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ trashed: true }) });
}

/** Start a resumable upload; returns the URL the file's bytes are PUT to. */
export async function startUpload(name: string, mimeType: string, size: number, parentId: string) {
  const response = (await google(`/files?uploadType=resumable&fields=${FIELDS}`, {
    base: UPLOAD,
    raw: true,
    method: "POST",
    headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": mimeType || "application/octet-stream", "x-upload-content-length": String(size) },
    body: JSON.stringify({ name: name.slice(0, 200), parents: [parentId] }),
  })) as Response;
  const location = response.headers.get("location");
  if (!response.ok || !location) {
    const body = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new DriveError(body.error?.message ?? "Google Drive refused the upload.");
  }
  return location;
}
