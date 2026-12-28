// Brings an archived signatures file back when someone needs the full block: a new validator checking the
// chain from block 1, or a node repairing its copy. They get the same bytes as ever and check every one.
//
// The archive is a private Google Cloud Storage bucket, named in <data>/archive.txt by `cogito archive set`.
// The few files last asked for are kept in signatures/fetched, so a long sync downloads each file once.
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { FETCHED, signaturesFileName } from './slim-file.ts';

const KEEP = 6; // about 200 MB each on a busy chain
const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

export class SignatureArchive {
  private readonly dataDir: string;
  private readonly get: typeof fetch;
  private token: { value: string; until: number } | null = null;
  private readonly running = new Map<string, Promise<boolean>>();

  private lastStart = 0;
  private readonly spacingMs: number;

  constructor(dataDir: string, get: typeof fetch = fetch, spacingMs = 10_000) {
    this.dataDir = dataDir;
    this.get = get;
    this.spacingMs = spacingMs;
    // Left by a node that stopped during a download.
    try {
      for (const f of readdirSync(this.dir)) if (f.endsWith('.part')) rmSync(join(this.dir, f));
    } catch {}
  }

  private get dir(): string {
    return join(this.dataDir, 'signatures', FETCHED);
  }

  private bucket(): string | null {
    try {
      return /^gs:\/\/([a-z0-9._-]+)$/.exec(readFileSync(join(this.dataDir, 'archive.txt'), 'utf8').trim())?.[1] ?? null;
    } catch {
      return null;
    }
  }

  /** Make the signatures of this block readable again. False if there is no archive, or it lacks the file. */
  async bring(height: number): Promise<boolean> {
    const bucket = this.bucket();
    if (!bucket) return false;
    const name = signaturesFileName(height);
    let job = this.running.get(name);
    if (!job) {
      // Checking a file's signatures takes a node longer than this, so only a flood of requests waits.
      if (this.running.size >= 2 || Date.now() - this.lastStart < this.spacingMs) throw new Error('busy with other signature files');
      this.lastStart = Date.now();
      job = this.download(bucket, name).finally(() => this.running.delete(name));
      this.running.set(name, job);
    }
    return job;
  }

  private async download(bucket: string, name: string): Promise<boolean> {
    const res = await this.get(`https://storage.googleapis.com/${bucket}/signatures/${name}`, {
      headers: { authorization: `Bearer ${await this.accessToken()}` },
      signal: AbortSignal.timeout(120_000),
    });
    if (res.status === 404) return false;
    if (!res.ok || !res.body) throw new Error(`the signature archive answered ${res.status}`);
    mkdirSync(this.dir, { recursive: true });
    const part = join(this.dir, `${name}.part`);
    const fd = openSync(part, 'w');
    try {
      for await (const chunk of res.body) for (let at = 0; at < chunk.length; ) at += writeSync(fd, chunk, at);
    } catch (e) {
      rmSync(part, { force: true });
      throw e;
    } finally {
      closeSync(fd);
    }
    renameSync(part, join(this.dir, name));
    this.dropOld();
    return true;
  }

  /** Mark a fetched file as used, so the ones nobody asks for go first. */
  touch(height: number): void {
    try {
      utimesSync(join(this.dir, signaturesFileName(height)), new Date(), new Date());
    } catch {}
  }

  private dropOld(): void {
    const files = readdirSync(this.dir).filter((f) => f.endsWith('.sig')).map((f) => ({ f, used: statSync(join(this.dir, f)).mtimeMs }));
    for (const { f } of files.sort((a, b) => b.used - a.used).slice(KEEP)) rmSync(join(this.dir, f));
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const res = await this.get(TOKEN_URL, { headers: { 'metadata-flavor': 'Google' }, signal: AbortSignal.timeout(5_000) });
    if (!res.ok) throw new Error('this machine has no access to the signature archive');
    const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: access_token, until: Date.now() + (expires_in - 60) * 1000 };
    return access_token;
  }
}
