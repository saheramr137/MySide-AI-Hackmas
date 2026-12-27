import { useRef } from "react";

/**
 * Returns the ID to send with an action. Sending the same content again reuses the ID, so a retry after
 * a lost answer is never performed twice; different content gets a new one.
 */
export function useActionId() {
  const last = useRef<{ content: string; id: string } | null>(null);
  return (content: object): string => {
    const text = JSON.stringify(content);
    if (last.current?.content !== text) last.current = { content: text, id: newId() };
    return last.current.id;
  };
}

/** A version 4 UUID. `crypto.randomUUID` exists only on secure pages, and this works on all. */
function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
