// طبقة التخزين: سحابة متوافقة مع S3 (AWS S3 / Cloudflare R2 / Backblaze B2 ...) أو قرص محلي.
import fs from "node:fs/promises";
import path from "node:path";

class LocalStorage {
  constructor(root) {
    this.root = root;
    this.kind = "local";
  }
  #file(key) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("bad key");
    return full;
  }
  async put(key, body) {
    const file = this.#file(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
  }
  async get(key) {
    try {
      return await fs.readFile(this.#file(key));
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  }
  async delete(key) {
    await fs.rm(this.#file(key), { force: true });
  }
  async list(prefix) {
    const dir = this.#file(prefix + "_").slice(0, -1);
    try {
      const names = await fs.readdir(dir);
      return names.map((n) => prefix + n);
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
}

class S3Storage {
  constructor(cfg) {
    this.cfg = cfg;
    this.kind = "s3";
  }
  async #client() {
    if (!this.client) {
      const s3 = await import("@aws-sdk/client-s3");
      this.s3 = s3;
      this.client = new s3.S3Client({
        region: this.cfg.region || "auto",
        endpoint: this.cfg.endpoint || undefined,
        forcePathStyle: Boolean(this.cfg.endpoint),
        credentials: this.cfg.accessKeyId
          ? { accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey }
          : undefined,
      });
    }
    return this.client;
  }
  async put(key, body, contentType) {
    const c = await this.#client();
    await c.send(new this.s3.PutObjectCommand({ Bucket: this.cfg.bucket, Key: key, Body: body, ContentType: contentType }));
  }
  async get(key) {
    const c = await this.#client();
    try {
      const res = await c.send(new this.s3.GetObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
      return Buffer.from(await res.Body.transformToByteArray());
    } catch (e) {
      if (e.name === "NoSuchKey" || e.$metadata?.httpStatusCode === 404) return null;
      throw e;
    }
  }
  async delete(key) {
    const c = await this.#client();
    await c.send(new this.s3.DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: key }));
  }
  async list(prefix) {
    const c = await this.#client();
    const keys = [];
    let token;
    do {
      const res = await c.send(
        new this.s3.ListObjectsV2Command({ Bucket: this.cfg.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const o of res.Contents ?? []) keys.push(o.Key);
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return keys;
  }
}

export function createStorage(env = process.env, localRoot = "data") {
  if (env.S3_BUCKET) {
    return new S3Storage({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    });
  }
  return new LocalStorage(path.resolve(localRoot));
}
