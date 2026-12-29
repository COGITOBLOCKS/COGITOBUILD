// Stands in for the Falcon library in the browser pages (see build:web), which would grow by 68 KB each.
// They register a Falcon key's public half with the account's own ML-DSA-87 key; only the hub signs with it.
const missing = (): never => {
  throw new Error('Falcon is not part of the browser wallet');
};
export const falcon1024padded = { keygen: missing, sign: missing, verify: missing };
