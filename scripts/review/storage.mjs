// Synthetic review only. The caller supplies the disposable Storage client.
// No linked project, credentials on disk, or production recovery commands.
import assert from "node:assert/strict";
import { createHash, createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export const options = {
  public: false,
  fileSizeLimit: 2097152,
  allowedMimeTypes: ["image/jpeg", "video/mp4", "audio/mp4"],
};

async function ok(task) {
  const { error, data } = await task;
  if (error) throw new Error("Synthetic storage operation failed");
  return data;
}
async function verified(bucket, row) {
  const blob = await ok(bucket.download(row.key));
  const bytes = Buffer.from(await blob.arrayBuffer());
  assert.equal(bytes.length, row.bytes);
  assert.equal(blob.type, row.mime);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha);
  return bytes;
}

export async function checkStorage(storage, browsers, sql) {
  const rows = JSON.parse(
    sql(`select json_agg(json_build_object(
    'key','v1/'||ticket::text,'bytes',bytes,'mime',mime,'sha',checksum,
    'held',exists(select from bm_chat.reports r where r.mid=f.mid)
    )) from bm_chat.media f`),
  );
  assert.equal(rows.length, 3);
  assert.equal(rows.filter((r) => r.held).length, 1);
  assert.equal(new Set(rows.map((r) => r.mime)).size, 3);
  const source = storage.from("chat-private");
  for (const client of browsers) {
    const b = client.from("chat-private");
    const key = rows[0].key;
    assert.ok((await b.download(key)).error);
    assert.ok((await b.createSignedUrl(key, 60)).error);
    const listing = await b.list("v1");
    assert.ok(listing.error || !listing.data.length);
    const file = new Uint8Array([1, 2, 3]);
    const opt = { contentType: "image/jpeg" };
    assert.ok((await b.upload("v1/" + randomUUID(), file, opt)).error);
    assert.ok((await b.update(key, file, opt)).error);
    const removal = await b.remove([key]);
    assert.ok(removal.error || !removal.data.length);
  }
  // Restore actual bytes to a NEW isolated private bucket. No source overwrite.
  const target = "restore-" + randomUUID();
  await ok(storage.createBucket(target, options));
  const destination = storage.from(target);
  const dir = mkdtempSync(join(tmpdir(), "synthetic-chat-"));
  const key = randomBytes(32);
  try {
    for (const [index, row] of rows.entries()) {
      const original = await verified(source, row);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(JSON.stringify(row)));
      const data = Buffer.concat([cipher.update(original), cipher.final()]);
      const file = join(dir, String(index));
      writeFileSync(file, Buffer.concat([iv, cipher.getAuthTag(), data]), {
        flag: "wx",
        mode: 0o600,
      });
    }
    for (const [index, row] of rows.entries()) {
      const stored = readFileSync(join(dir, String(index)));
      const decrypt = (buf) => {
        const d = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
        d.setAuthTag(buf.subarray(12, 28));
        d.setAAD(Buffer.from(JSON.stringify(row)));
        return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
      };
      const damaged = Buffer.from(stored);
      damaged[damaged.length - 1] ^= 1;
      assert.throws(() => decrypt(damaged));
      const bytes = decrypt(stored);
      await ok(
        destination.upload(row.key, bytes, {
          contentType: row.mime,
          upsert: false,
          cacheControl: "0",
          metadata: { attempt: row.key.split("/")[1] },
        }),
      );
      assert.deepEqual(await verified(destination, row), bytes);
    }
    assert.equal(
      sql(`select count(*) from storage.objects where bucket_id='${target}'
      and 'v1/'||(user_metadata->>'attempt')=name`),
      String(rows.length),
    );
    console.log(
      "PASS direct access denied, encrypted byte restore and integrity checks including held evidence",
    );
  } finally {
    key.fill(0);
    rmSync(dir, { recursive: true, force: true });
  }
}
