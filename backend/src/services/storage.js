const fs = require("fs");
const path = require("path");
const { Readable } = require("stream");
const config = require("../config");

/**
 * Where uploaded files live. Two drivers with the same interface:
 *  - s3: production (AWS S3, Cloudflare R2, MinIO, ...). Survives restarts and redeploys.
 *  - local: development only. Files stay on this machine's disk.
 */

const isS3 = config.storageDriver === "s3";
const s3Lib = isS3 ? require("@aws-sdk/client-s3") : null;
let s3Client = null;

if (!isS3) fs.mkdirSync(config.uploadDir, { recursive: true });

function client() {
  if (!s3Client) {
    s3Client = new s3Lib.S3Client({
      region: config.s3.region,
      endpoint: config.s3.endpoint || undefined,
      forcePathStyle: Boolean(config.s3.endpoint),
      credentials: config.s3.accessKeyId
        ? { accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey }
        : undefined,
    });
  }
  return s3Client;
}

// Keys are random server-side names. basename() blocks any path tricks.
const objectKey = (storageKey) => `uploads/${path.basename(storageKey)}`;
const localPath = (storageKey) => path.join(config.uploadDir, path.basename(storageKey));

async function put(storageKey, buffer, mimeType) {
  if (isS3) {
    await client().send(
      new s3Lib.PutObjectCommand({
        Bucket: config.s3.bucket,
        Key: objectKey(storageKey),
        Body: buffer,
        ContentType: mimeType,
        ContentLength: buffer.length,
      })
    );
    return;
  }
  await fs.promises.writeFile(localPath(storageKey), buffer);
}

/** Returns a readable stream of the file, or null if it no longer exists. */
async function open(storageKey) {
  if (isS3) {
    try {
      const res = await client().send(
        new s3Lib.GetObjectCommand({ Bucket: config.s3.bucket, Key: objectKey(storageKey) })
      );
      return res.Body;
    } catch (err) {
      if (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }
  const file = localPath(storageKey);
  if (!fs.existsSync(file)) return null;
  return fs.createReadStream(file);
}

async function remove(storageKey) {
  if (isS3) {
    await client().send(new s3Lib.DeleteObjectCommand({ Bucket: config.s3.bucket, Key: objectKey(storageKey) }));
    return;
  }
  await fs.promises.unlink(localPath(storageKey)).catch((err) => {
    if (err.code !== "ENOENT") throw err;
  });
}

/** Test helper: wraps a buffer as a stream. */
const fromBuffer = (buffer) => Readable.from([buffer]);

module.exports = { put, open, remove, fromBuffer, driver: isS3 ? "s3" : "local" };
