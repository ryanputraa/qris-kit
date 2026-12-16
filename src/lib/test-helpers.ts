import { encodeField } from "./tlv.js";
import { sealBody, sampleStaticBody } from "./fixtures.js";

/** Replace one top-level field of the sample body and seal it with a fresh CRC. */
export function sampleWith(edit: (body: string) => string): string {
  return sealBody(edit(sampleStaticBody()));
}

export { encodeField, sealBody };
