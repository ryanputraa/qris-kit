/**
 * Remove what sneaks into a payload when it is copied from a chat, PDF or web page:
 * line breaks, tabs, zero-width characters, a byte-order mark and surrounding spaces.
 * Spaces inside the payload are kept, since merchant names contain them.
 */
export function cleanPayload(payload: string): string {
  return payload.replace(/[\r\n\t​-‍⁠﻿]/g, "").trim();
}
