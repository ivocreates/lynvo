"use client";

import type { ComposeDefaults, ForwardFile } from "./compose-form";

/** Open the floating compose window from anywhere in Mail (button, "c" key). */
export const COMPOSE_EVENT = "lynvo:mail-compose";
export type ComposeRequest = Partial<ComposeDefaults> & { forward?: { id: string; files: ForwardFile[] } };
export const openCompose = (request: ComposeRequest = {}) => window.dispatchEvent(new CustomEvent<ComposeRequest>(COMPOSE_EVENT, { detail: request }));

/** Bottom-left notice, optionally with Undo (like Gmail's "Conversation archived. Undo"). */
export const TOAST_EVENT = "lynvo:mail-toast";
export type ToastRequest = { message: string; undo?: () => void | Promise<void> };
export const toast = (request: ToastRequest) => window.dispatchEvent(new CustomEvent<ToastRequest>(TOAST_EVENT, { detail: request }));

/** Typing in a field must never trigger a shortcut. */
export function isTyping(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (!target) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || Boolean(target.closest("[role=dialog]"));
}
