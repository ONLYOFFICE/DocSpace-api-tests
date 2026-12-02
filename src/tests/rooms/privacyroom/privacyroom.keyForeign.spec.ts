import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { FileShare } from "@onlyoffice/docspace-api-sdk";
import {
  Api,
  ZERO_GUID,
  createOwnerPrivateRoom,
  getFilePublicKeys,
  inviteToRoom,
  uploadPrivateRoomFile,
} from "@/src/helpers/private-rooms";
import {
  buildArena,
  DEFAULT_MEMBERS,
  MemberDef,
  putFile,
} from "@/src/helpers/private-room-arena";
import { addAccounts } from "@/src/helpers/private-room-download";
import {
  accessOf,
  expectNoServerError,
  expectRefused,
} from "@/src/helpers/private-room-lifecycle";
import {
  expectMissing,
  fileFingerprint,
  grantKeys,
  marker,
  ownRecords,
  recordMarker,
  recordsSnapshot,
} from "@/src/helpers/private-room-keys";

/**
 * Who may write and who may read the file key records of a private room, and
 * what a person can do to the records of a file somebody else created.
 *
 * Contract used (JSDoc of the SDK):
 *  - PUT /files/{fileId}/access needs read access to the file and the right to
 *    create content in the room; the records of the accounts it names are
 *    replaced, everybody else's are left as they are. A caller without that
 *    right, and a file outside a private room, are refused with 403.
 *  - GET /privacyroom/{roomId}/access/missing and /access/candidates need the
 *    right to change the room's access (owner or room manager); an archived
 *    room is refused too.
 *
 * The contract does NOT say whether the author of a file is the only
 * ContentCreator who may replace records on it (SPEC-022). That is why the
 * ContentCreator study below pins only what the contract fixes (a refusal
 * stores nothing, unnamed records stay, a demoted member is refused) and
 * records the rest as an observation for the developers.
 */

const DEFS: MemberDef[] = [
  ...DEFAULT_MEMBERS.filter((d) =>
    ["owner", "mgr", "ccAuthor", "ccOther", "editor", "reader"].includes(d.key),
  ),
  {
    key: "exc",
    label: "a member who is removed during the test",
    global: "User",
    local: FileShare.Read,
  },
];

const everyoneKeys = [
  "owner",
  "mgr",
  "ccAuthor",
  "ccOther",
  "editor",
  "reader",
];

test.describe("PUT /files/:fileId/access - who may write and read key records", () => {
  test("PUT /files/:fileId/access, GET /privacyroom/:roomId/access/missing - People outside the room, a removed member, a Guest and an anonymous caller are refused and nothing changes", async ({
    apiSdk,
  }) => {
    test.setTimeout(400_000);
    const a = await buildArena(apiSdk, { members: DEFS });
    const m = (k: string) => a.by(k);
    const everyone = everyoneKeys.map(m);
    const file = await putFile(m("ccAuthor").api, "priv", a.priv);
    await grantKeys(
      a.admin,
      file,
      everyone.map((p) => ({
        userId: p.id,
        privateKeyEnc: marker("orig", p.id, file),
      })),
    );

    // Outsiders: two accounts that were never invited and one that is removed now.
    const [dsaOut, userOut, guest] = await addAccounts(apiSdk, [
      { type: "DocSpaceAdmin", key: true },
      { type: "User", key: true },
      { type: "Guest" },
    ]);
    const exc = m("exc");
    expect(
      (await inviteToRoom(a.admin, a.priv, exc.id, FileShare.None)).status,
    ).toBe(200);
    expect((await accessOf(a.admin, a.priv)).has(exc.id), "removed").toBe(
      false,
    );

    const membersBefore = [...(await accessOf(a.admin, a.priv))];
    const fileBefore = await fileFingerprint(a.admin, file);
    const target = m("reader");
    // The records in full (user, file, public key id, wrapped key), not just their text.
    const stateOf = () => recordsSnapshot(everyone, [file]);
    const stateBefore = await stateOf();
    for (const p of everyone)
      expect(
        stateBefore[`${p.id}/${file}`].map((r) => r.privateKeyEnc),
        `the record of ${p.key} is in place (control)`,
      ).toEqual([marker("orig", p.id, file)]);

    const callers: {
      name: string;
      api: Pick<Api, "privacyroom" | "files">;
      status: number;
    }[] = [
      {
        name: "a DocSpaceAdmin who is not a member",
        api: dsaOut.api,
        status: 403,
      },
      { name: "a User who is not a member", api: userOut.api, status: 403 },
      { name: "a removed member", api: exc.api, status: 403 },
      { name: "a Guest", api: guest.api, status: 403 },
      { name: "an anonymous caller", api: apiSdk.forAnonymous(), status: 401 },
    ];
    for (const c of callers) {
      const missing = await c.api.privacyroom.getRoomMissingFileKeys({
        roomId: a.priv,
      });
      expect(missing.status, `${c.name}: missing access`).toBe(c.status);
      const candidates = await c.api.privacyroom.getRoomCandidateKeys({
        roomId: a.priv,
        userIds: [target.id],
      });
      expect(candidates.status, `${c.name}: candidates`).toBe(c.status);
      const overwrite = await c.api.files.setEncryptionInfo({
        fileId: file,
        accessRequestKeyDto: [
          {
            userId: target.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: "FORGED-by-outsider",
          },
        ],
      });
      expect(overwrite.status, `${c.name}: overwriting a record`).toBe(
        c.status,
      );
      const read = await c.api.files.getEncryptionInfo({ fileId: file });
      expect(read.status, `${c.name}: reading the file's records`).toBe(
        c.status,
      );
    }

    await test.step("nothing was written, and nobody's membership or file changed", async () => {
      expect(await stateOf()).toEqual(stateBefore);
      expect([...(await accessOf(a.admin, a.priv))]).toEqual(membersBefore);
      expect(await fileFingerprint(a.admin, file)).toEqual(fileBefore);
    });

    await test.step("control: the same calls work for the owner and for a room manager", async () => {
      for (const who of [m("owner"), m("mgr")]) {
        expect(
          (await who.api.privacyroom.getRoomMissingFileKeys({ roomId: a.priv }))
            .status,
          `${who.key}: missing access`,
        ).toBe(200);
        await grantKeys(who.api, file, [
          {
            userId: target.id,
            privateKeyEnc: marker(who.key, target.id, file),
          },
        ]);
        expect(await recordMarker(target, file)).toBe(
          marker(who.key, target.id, file),
        );
      }
    });
  });

  test("PUT /files/:fileId/access - An Editor and a Read member cannot replace a record that exists, and the owner and a manager can", async ({
    apiSdk,
  }) => {
    test.setTimeout(400_000);
    const a = await buildArena(apiSdk, { members: DEFS });
    const m = (k: string) => a.by(k);
    const everyone = everyoneKeys.map(m);
    const file = await putFile(m("ccAuthor").api, "priv", a.priv);
    const give = (tag: string) =>
      grantKeys(
        a.admin,
        file,
        everyone.map((p) => ({
          userId: p.id,
          privateKeyEnc: marker(tag, p.id, file),
        })),
      );
    await give("orig");
    const target = m("ccOther");
    const untouched = await recordsSnapshot(everyone, [file]);

    for (const key of ["editor", "reader"]) {
      const who = m(key);
      const res = await who.api.files.setEncryptionInfo({
        fileId: file,
        accessRequestKeyDto: [
          {
            userId: target.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: `FORGED-${key}`,
          },
        ],
      });
      expectRefused(res.status, `${key} replaces a record`);
      if (key === "reader") expect(res.status, "a Read member").toBe(403);
      expect(
        await recordsSnapshot(everyone, [file]),
        `${key}: no record changed`,
      ).toEqual(untouched);
    }

    for (const key of ["owner", "mgr"]) {
      await grantKeys(m(key).api, file, [
        {
          userId: target.id,
          privateKeyEnc: marker(`by-${key}`, target.id, file),
        },
      ]);
      expect(await recordMarker(target, file), `${key} replaced it`).toBe(
        marker(`by-${key}`, target.id, file),
      );
    }
  });
});

test.describe("PUT /files/:fileId/access - A ContentCreator and the records of a file made by somebody else", () => {
  test("PUT /files/:fileId/access - What a second ContentCreator can do to the records of another author's file (SPEC-022): the contract's invariants hold and the rest is recorded", async ({
    apiSdk,
  }, testInfo) => {
    test.setTimeout(500_000);
    const a = await buildArena(apiSdk, { members: DEFS });
    const m = (k: string) => a.by(k);
    const everyone = everyoneKeys.map(m);
    const author = m("ccAuthor");
    const other = m("ccOther");
    const reader = m("reader");
    const owner = m("owner");

    /** A fresh file by the author, every record issued by the owner, so each case starts clean. */
    const fresh = async () => {
      const file = await putFile(author.api, "priv", a.priv);
      await grantKeys(
        a.admin,
        file,
        everyone.map((p) => ({
          userId: p.id,
          privateKeyEnc: marker("orig", p.id, file),
        })),
      );
      return file;
    };
    // Every person's records of the file, in full, so a change of the key id shows too.
    const read = async (file: number) =>
      Object.fromEntries(
        await Promise.all(
          everyone.map(
            async (p) => [p.key, await ownRecords(p, file)] as const,
          ),
        ),
      );
    // A key pair of the Editor with an id of its own, to name in somebody else's record.
    const editorKeyId = "aaaaaaaa-1111-2222-3333-444444444444";
    expect(
      (
        await m("editor").api.privacyroom.setKeys({
          encryptionKeyRequestDto: {
            id: editorKeyId,
            publicKey: "editor-second-pk",
            privateKeyEnc: "editor-second-prv",
          },
        })
      ).status,
      "setKeys with an id (setup)",
    ).toBe(201);
    const entry = (
      p: { id: string },
      text: string,
      publicKeyId = ZERO_GUID,
    ) => ({
      userId: p.id,
      publicKeyId,
      privateKeyEnc: text,
    });

    type Case = {
      id: string;
      who: typeof other;
      body: ReturnType<typeof entry>[];
    };
    const cases: Case[] = [
      {
        id: "FOREIGN-01 a record for an existing member",
        who: other,
        body: [entry(reader, "X-01")],
      },
      {
        id: "FOREIGN-02 another member's record",
        who: other,
        body: [entry(reader, "X-02")],
      },
      {
        id: "FOREIGN-03 the room owner's record",
        who: other,
        body: [entry(owner, "X-03")],
      },
      {
        id: "FOREIGN-04 the author's record",
        who: other,
        body: [entry(author, "X-04")],
      },
      {
        id: "FOREIGN-05 the caller's own record",
        who: other,
        body: [entry(other, "X-05")],
      },
      {
        id: "FOREIGN-06 the whole set",
        who: other,
        body: everyone.map((p) => entry(p, `X-06-${p.key}`)),
      },
      { id: "FOREIGN-07 an empty list", who: other, body: [] },
      {
        id: "FOREIGN-08 a subset (two people)",
        who: other,
        body: [entry(reader, "X-08a"), entry(m("editor"), "X-08b")],
      },
      {
        id: "FOREIGN-09 another publicKeyId",
        who: other,
        body: [entry(reader, "X-09", "99999999-9999-9999-9999-999999999999")],
      },
      {
        id: "FOREIGN-10 a publicKeyId that belongs to somebody else",
        who: other,
        body: [entry(reader, "X-10", editorKeyId)],
      },
      {
        id: "control: the author on their own file",
        who: author,
        body: [entry(reader, "X-AUTHOR")],
      },
      {
        id: "control: a room manager",
        who: m("mgr"),
        body: [entry(reader, "X-MGR")],
      },
      {
        id: "control: the owner",
        who: owner,
        body: [entry(reader, "X-OWNER")],
      },
    ];

    const table: Record<string, unknown>[] = [];
    for (const c of cases) {
      const file = await fresh();
      const before = await read(file);
      const res = await c.who.api.files.setEncryptionInfo({
        fileId: file,
        accessRequestKeyDto: c.body,
      });
      const after = await read(file);
      const named = new Set(
        c.body.map((b) => everyone.find((p) => p.id === b.userId)!.key),
      );
      const changed = everyone
        .filter(
          (p) => JSON.stringify(after[p.key]) !== JSON.stringify(before[p.key]),
        )
        .map((p) => p.key);
      table.push({
        case: c.id,
        caller: c.who.key,
        status: res.status,
        named: [...named],
        changed,
        publicKeyIdStored: c.body.length ? c.body[0].publicKeyId : null,
      });

      // What the contract fixes, for every caller and every body:
      expectNoServerError(res.status, c.id);
      for (const p of everyone)
        if (!named.has(p.key))
          expect(
            after[p.key],
            `${c.id}: ${p.key} was not named, so the record stays`,
          ).toEqual(before[p.key]);
      if (res.status !== 200)
        expect(after, `${c.id}: a refused request stores nothing`).toEqual(
          before,
        );
      if (c.body.length === 0)
        expect(after, `${c.id}: naming nobody changes nothing`).toEqual(before);
    }

    // Controls: the people the contract lets issue keys really replaced a record.
    for (const id of [
      "control: the author on their own file",
      "control: a room manager",
      "control: the owner",
    ]) {
      const row = table.find((r) => r.case === id)!;
      expect(row.status, id).toBe(200);
      expect(row.changed, id).toEqual(["reader"]);
    }

    await test.step("a ContentCreator who is demoted is refused, and nothing is stored", async () => {
      for (const demoted of [FileShare.Read, FileShare.Editing]) {
        expect(
          (await inviteToRoom(a.admin, a.priv, other.id, demoted)).status,
        ).toBe(200);
        const file = await fresh();
        const before = await read(file);
        const res = await other.api.files.setEncryptionInfo({
          fileId: file,
          accessRequestKeyDto: [entry(reader, `X-DEMOTED-${demoted}`)],
        });
        expectRefused(res.status, `demoted to ${demoted}`);
        if (demoted === FileShare.Read) expect(res.status).toBe(403);
        expect(
          await read(file),
          `demoted to ${demoted}: nothing changed`,
        ).toEqual(before);
      }
      expect(
        (
          await inviteToRoom(
            a.admin,
            a.priv,
            other.id,
            FileShare.ContentCreator,
          )
        ).status,
      ).toBe(200);
    });

    await testInfo.attach("foreign-records-observations.json", {
      body: JSON.stringify(table, null, 2),
      contentType: "application/json",
    });
  });
});

test.describe("GET /files/:fileId/access - Key records stay with their owner", () => {
  test("GET /files/:fileId/access, GET /files/file/:fileId/publickeys - Nobody receives another person's sealed key, in an answer or in an error, and rights changes cut access at once", async ({
    apiSdk,
  }) => {
    test.setTimeout(500_000);
    const a = await buildArena(apiSdk, { members: DEFS });
    const m = (k: string) => a.by(k);
    const everyone = everyoneKeys.map(m);
    const file = await putFile(m("ccAuthor").api, "priv", a.priv);
    const SECRET = (p: { id: string }) => `SEALED-${p.id}`;
    await grantKeys(
      a.admin,
      file,
      everyone.map((p) => ({ userId: p.id, privateKeyEnc: SECRET(p) })),
    );

    // A second private room, with a record of its own for the same people.
    const roomB = await createOwnerPrivateRoom(apiSdk);
    for (const p of everyone.filter((x) => x.key !== "owner"))
      expect(
        (await inviteToRoom(a.admin, roomB, p.id, FileShare.Read)).status,
      ).toBe(200);
    const fileB = await uploadPrivateRoomFile(a.admin, roomB);
    await grantKeys(
      a.admin,
      fileB,
      everyone.map((p) => ({ userId: p.id, privateKeyEnc: `ROOMB-${p.id}` })),
    );

    const leak = (text: string, ...allowed: string[]) =>
      [...text.matchAll(/SEALED-[0-9a-f-]{36}|ROOMB-[0-9a-f-]{36}/g)]
        .map((x) => x[0])
        .filter((x) => !allowed.includes(x));

    await test.step("each member's answers carry only their own sealed record", async () => {
      for (const p of everyone) {
        const info = await p.api.files.getEncryptionInfo({ fileId: file });
        expect(info.status, `${p.key}: records`).toBe(200);
        expect(
          leak(JSON.stringify(info.data), SECRET(p)),
          `${p.key}: records`,
        ).toEqual([]);
        expect(JSON.stringify(info.data)).toContain(SECRET(p));

        const keys = await getFilePublicKeys(apiSdk, p.token, file);
        expect(keys.status, `${p.key}: public keys`).toBe(200);
        expect(leak(keys.text, SECRET(p)), `${p.key}: public keys`).toEqual([]);
        // The public keys and the sealed records are different answers: the
        // list of keys never carries the file records at all.
        expect(keys.text).not.toContain("SEALED-");
        expect(keys.text).not.toContain("ROOMB-");
      }
    });

    await test.step("the other room's records are not in this file's answers, and a refusal says nothing about them", async () => {
      for (const p of everyone) {
        const info = await p.api.files.getEncryptionInfo({ fileId: file });
        expect(JSON.stringify(info.data)).not.toContain("ROOMB-");
      }
      const reader = m("reader");
      const forged = await reader.api.files.setEncryptionInfo({
        fileId: file,
        accessRequestKeyDto: [
          {
            userId: m("ccOther").id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: "FORGED",
          },
        ],
      });
      expect(forged.status).toBe(403);
      expect(leak(JSON.stringify(forged.data))).toEqual([]);
      const stranger = await m("reader").api.files.getEncryptionInfo({
        fileId: fileB,
      });
      // Reader is a Read member of room B too: still only their own record.
      expect(stranger.status).toBe(200);
      expect(
        leak(JSON.stringify(stranger.data), `ROOMB-${m("reader").id}`),
      ).toEqual([]);
    });

    await test.step("a removed member is refused at once with the token they already hold", async () => {
      const exc = m("exc");
      expect((await ownerKeysCount(exc, file)).status, "before (control)").toBe(
        200,
      );
      expect(
        (await inviteToRoom(a.admin, a.priv, exc.id, FileShare.None)).status,
      ).toBe(200);
      const after = await exc.api.files.getEncryptionInfo({ fileId: file });
      expect(after.status).toBe(403);
      expect(leak(JSON.stringify(after.data))).toEqual([]);
      const keys = await getFilePublicKeys(apiSdk, exc.token, file);
      expect(keys.status).toBe(403);
      expect(leak(keys.text)).toEqual([]);
    });

    await test.step("a ContentCreator demoted to Read loses the right to write, with the same token", async () => {
      const cc = m("ccOther");
      const write = () =>
        cc.api.files.setEncryptionInfo({
          fileId: file,
          accessRequestKeyDto: [
            {
              userId: m("reader").id,
              publicKeyId: ZERO_GUID,
              privateKeyEnc: "FORGED-AFTER",
            },
          ],
        });
      expect((await write()).status, "as a ContentCreator (control)").toBe(200);
      expect(
        (await inviteToRoom(a.admin, a.priv, cc.id, FileShare.Read)).status,
      ).toBe(200);
      expect((await write()).status, "the same token after the demotion").toBe(
        403,
      );
      expect(await recordMarker(m("reader"), file)).toBe("FORGED-AFTER");
    });

    await expectMissing(
      a.admin,
      a.priv,
      {},
      "no record was lost along the way",
    );
  });
});

async function ownerKeysCount(who: { api: Api }, fileId: number) {
  return who.api.files.getEncryptionInfo({ fileId });
}
