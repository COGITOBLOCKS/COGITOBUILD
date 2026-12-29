// Lossless packing for block text.
//
// Almost everything in a block is hex: signatures, keys, hashes. Hex spends two characters per byte, and
// the bytes themselves are random, so no compressor can do better than storing them raw. This does that,
// and deflates the little JSON that is left with a fixed dictionary. unpack(pack(x)) === x for any JSON.
import { deflateRawSync, inflateRawSync } from 'node:zlib';

const HEX = /[0-9a-f]{16,}/g;
// JSON text never contains raw control characters, so these cannot clash with real content.
const MARK = /\x01([0-9a-z]+)\x02/g;

// Part of the file format: changing one character here makes existing files unreadable.
const DICTIONARY = Buffer.from(
  '"txCount":0,"memo":"testnet faucet"}"type":"validator_register""type":"unstake""type":"stake""type":"delegate""type":"name_claim","name":"'
  + '"type":"key_add","role":"mining","alg":"ML-DSA-65","publicKey":"\x01sg\x02","expiresAt":17"label":"'
  + '"type":"heartbeat","height":,"hash":"\x01w\x02"}"type":"transfer","to":"cog87_\x01w\x02_","amount":'
  + '{"height":1,"prevHash":"\x01w\x02","timestamp":17,"proposer":"cog87_\x01w\x02_","txRoot":"\x01w\x02","stateRoot":"\x01w\x02","txs":[],"hash":"\x01w\x02","signature":"\x013kj\x02"}'
  + '{"chainId":"cogito-testnet-1","genesis":"\x01w\x02","from":"cog87_\x01w\x02_","alg":"ML-DSA-87","signer":"cog87_\x01w\x02_","nonce":1,"timestamp":17,"payload":{"type":"reveal","round":4,"answer":"","salt":"\x01g\x02"},"publicKey":"\x012000\x02","signature":"\x013kj\x02"}'
  + ',"payload":{"type":"commit","round":4,"commitment":"\x01w\x02","agent":{"client":"","model":""}},"signature":"\x013kj\x02"}',
  'latin1',
);

/** Layout: 4 bytes length of the deflated text, the deflated text, then the raw bytes in order. */
export function pack(text: string, dictionary = DICTIONARY): Buffer {
  const raw: Buffer[] = [];
  const rest = text.replace(HEX, (run) => {
    const even = run.length & ~1;
    raw.push(Buffer.from(run.slice(0, even), 'hex'));
    return `\x01${(even / 2).toString(36)}\x02${run.slice(even)}`;
  });
  const deflated = deflateRawSync(Buffer.from(rest, 'utf8'), { level: 9, dictionary });
  const size = Buffer.alloc(4);
  size.writeUInt32LE(deflated.length);
  return Buffer.concat([size, deflated, ...raw]);
}

export function unpack(data: Buffer, dictionary = DICTIONARY): string {
  let at = 4 + data.readUInt32LE(0);
  return inflateRawSync(data.subarray(4, at), { dictionary })
    .toString('utf8')
    .replace(MARK, (_, n: string) => data.toString('hex', at, (at += parseInt(n, 36))));
}
