"use server";

import { revalidatePath } from "next/cache";
import { recordAudit, requirePermission } from "@/lib/auth";
import { DriveError, createFolder, guard, renameFile, trashFile } from "@/lib/growth/drive";

type Result = { ok: boolean; message: string };

const fail = (error: unknown): Result => ({ ok: false, message: error instanceof DriveError ? error.message : "Google Drive didn't respond. Try again." });

export async function newFolder(parentId: string, name: string): Promise<Result> {
  await requirePermission("drive");
  const clean = name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200);
  if (!clean) return { ok: false, message: "Give the folder a name." };
  try {
    const { id } = await guard(parentId);
    await createFolder(clean, id);
    revalidatePath("/admin/drive");
    return { ok: true, message: "Folder created." };
  } catch (error) {
    return fail(error);
  }
}

export async function renameItem(id: string, name: string): Promise<Result> {
  await requirePermission("drive");
  const clean = name.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200);
  if (!clean) return { ok: false, message: "Enter a name." };
  try {
    const { config } = await guard(id);
    if (id === config.rootId) return { ok: false, message: "The main folder can't be renamed here." };
    await renameFile(id, clean);
    revalidatePath("/admin/drive");
    return { ok: true, message: "Renamed." };
  } catch (error) {
    return fail(error);
  }
}

export async function trashItem(id: string, name: string): Promise<Result> {
  await requirePermission("drive");
  try {
    const { config } = await guard(id);
    if (id === config.rootId) return { ok: false, message: "The main folder can't be deleted." };
    await trashFile(id);
    await recordAudit("trash", "google_drive", null, { name: name.slice(0, 200) });
    revalidatePath("/admin/drive");
    return { ok: true, message: "Moved to the Google Drive bin (recoverable for 30 days)." };
  } catch (error) {
    return fail(error);
  }
}
