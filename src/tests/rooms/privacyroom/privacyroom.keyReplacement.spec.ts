import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { FileShare, FolderType } from "@onlyoffice/docspace-api-sdk";
import {
  Api,
  ZERO_GUID,
  getOwnerId,
  inviteToRoom,
  okBody,
  okList,
  uploadPrivateRoomFile,
} from "@/src/helpers/private-rooms";
import { addAccounts } from "@/src/helpers/private-room-download";
import {
  accessOf,
  expectNoServerError,
  expectRefused,
} from "@/src/helpers/private-room-lifecycle";
import { waitForOperation } from "@/src/helpers/wait-for-operation";
import {
  accountKeys,
  archiveAndWait,
  deleteFileAndWait,
  expectMissing,
  expectMissingMatchesRecords,
  grantKeys,
  grantOne,
  keyScene as scene,
  marker,
  missingKeys,
  ownRecords,
  recordMarker,
  recordsSnapshot,
  unarchiveAndWait,
} from "@/src/helpers/private-room-keys";

/**
 * Account keys changing under a room (deleted, replaced, registered again),
 * the room in the Archive, several requests at once, and the bodies of
 * PUT /files/{fileId}/access that the earlier suites do not cover.
 *
 * What a deleted or replaced account key does to the records already issued is
 * not defined by the SDK, so those tests pin only what is: membership stays,
 * the two reads agree with each other (a person is listed as missing a file
 * exactly when they hold no record for it), and a registering a key grants
 * nothing by itself. What the server did with the old records is read, not
 * assumed.
 *
 * Key pairs here carry ids of their own (`setKeys` accepts one), because only
 * a pair with an id can be told apart in a record's `publicKeyId`.
 */

const newKey = (tag: string, id?: string) => ({
  id,
  publicKey: `${tag}-pk`,
  privateKeyEnc: `${tag}-prv`,
});

const kidOf = (n: number) =>
  `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`;

test.describe("Account keys that change under a room", () => {
  test("DELETE/POST/PUT /privacyroom/keys - Deleting, registering and replacing an account key leaves the people in the room, grants nothing by itself, and keeps the two reads in agreement", async ({
    apiSdk,
  }, testInfo) => {
    test.setTimeout(500_000);
    const s = await scene(apiSdk, 4);
    const [m1, m2, m3, m4] = s.members;
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    // m1 holds part of the files, the others all of them.
    for (const f of [s.f1, s.f2]) await grantOne(s.owner, m1, f);
    for (const m of [m2, m3, m4])
      for (const f of all) await grantOne(s.owner, m, f);
    const everyone = [s.self, ...s.members];
    await expectMissing(
      s.owner,
      s.roomId,
      { [m1.id]: [s.f3] },
      "start: only m1 lacks one file (control)",
    );
    const m3Before = await accountKeys(m3.api);
    const m4Before = await accountKeys(m4.api);
    // The bystanders' records, in full (key id and wrapped key included), as they start.
    const bystandersBefore = await recordsSnapshot([m3, m4], all);
    for (const f of all)
      expect(
        bystandersBefore[`${m4.id}/${f}`].map((r) => r.privateKeyEnc),
        `m4 / ${f} (control)`,
      ).toEqual([marker("k", m4.id, f)]);
    const bystanders = async () =>
      expect(
        await recordsSnapshot([m3, m4], all),
        "a bystander's record changed",
      ).toEqual(bystandersBefore);

    await test.step("deleting the key of a member with partial and with full access keeps them in the room", async () => {
      for (const m of [m1, m2])
        expect(
          (await m.api.privacyroom.deleteKeys({ id: ZERO_GUID })).status,
        ).toBe(204);
      expect(await accountKeys(m1.api), "m1 holds no key now").toEqual([]);
      expect(await accountKeys(m2.api), "m2 holds no key now").toEqual([]);
      const members = await accessOf(s.owner, s.roomId);
      expect(members.get(m1.id)).toBe(FileShare.Read);
      expect(members.get(m2.id)).toBe(FileShare.Read);
    });

    const afterDelete = await missingKeys(s.owner, s.roomId);
    await test.step("what happened to the old records is read, and the two reads agree", async () => {
      await expectMissingMatchesRecords(
        s.owner,
        s.roomId,
        everyone,
        all,
        "after the deletion",
      );
      const kept = {
        m1: (await ownRecords(m1, s.f1)).length,
        m2: (await ownRecords(m2, s.f3)).length,
      };
      await testInfo.attach("old-records-after-key-deletion.json", {
        body: JSON.stringify({ afterDelete, oldRecordsKept: kept }, null, 2),
        contentType: "application/json",
      });
      await bystanders();
    });

    const k1 = kidOf(1);
    const k2 = kidOf(2);
    await test.step("registering a new key grants nothing: the files stay exactly as pending as they were", async () => {
      for (const [m, id, tag] of [
        [m1, k1, "m1-new"],
        [m2, k2, "m2-new"],
      ] as const)
        expect(
          (
            await m.api.privacyroom.setKeys({
              encryptionKeyRequestDto: newKey(tag, id),
            })
          ).status,
        ).toBe(201);
      expect((await accountKeys(m1.api)).length).toBe(1);
      expect(await missingKeys(s.owner, s.roomId)).toEqual(afterDelete);
    });

    await test.step("replacing the key of a member who holds records changes the key and not the records", async () => {
      const recordsBefore = await Promise.all(
        all.map((f) => ownRecords(m3, f)),
      );
      const res = await m3.api.privacyroom.replaceKey({
        encryptionKeyRequestDto: newKey("m3-replaced"),
      });
      expect(res.status).toBe(200);
      expect(await accountKeys(m3.api)).not.toEqual(m3Before);
      expect(await Promise.all(all.map((f) => ownRecords(m3, f)))).toEqual(
        recordsBefore,
      );
      expect(await missingKeys(s.owner, s.roomId)).toEqual(afterDelete);
    });

    await test.step("new records for the new key name its id; part of the files first, then all", async () => {
      await grantKeys(s.owner, s.f1, [
        {
          userId: m1.id,
          privateKeyEnc: marker("new", m1.id, s.f1),
          publicKeyId: k1,
        },
      ]);
      const rec = await ownRecords(m1, s.f1);
      expect(rec.map((r) => r.publicKeyId)).toEqual([k1]);
      expect(rec.map((r) => r.privateKeyEnc)).toEqual([
        marker("new", m1.id, s.f1),
      ]);
      await expectMissingMatchesRecords(
        s.owner,
        s.roomId,
        everyone,
        all,
        "after one file",
      );

      for (const f of all)
        await grantKeys(s.owner, f, [
          {
            userId: m1.id,
            privateKeyEnc: marker("new", m1.id, f),
            publicKeyId: k1,
          },
          {
            userId: m2.id,
            privateKeyEnc: marker("new", m2.id, f),
            publicKeyId: k2,
          },
        ]);
      await expectMissing(s.owner, s.roomId, {}, "everything restored");
      for (const f of all) {
        expect((await ownRecords(m1, f)).map((r) => r.publicKeyId)).toEqual([
          k1,
        ]);
        expect((await ownRecords(m2, f)).map((r) => r.publicKeyId)).toEqual([
          k2,
        ]);
      }
    });

    await test.step("replacing the key again and again: each round restores the records of that member and nobody else's", async () => {
      let current = k1;
      for (let round = 3; round <= 5; round++) {
        const next = kidOf(round);
        expect(
          (await m1.api.privacyroom.deleteKeys({ id: current })).status,
          `round ${round}: delete`,
        ).toBe(204);
        expect(
          (
            await m1.api.privacyroom.setKeys({
              encryptionKeyRequestDto: newKey(`m1-r${round}`, next),
            })
          ).status,
        ).toBe(201);
        const keys = okList(
          await m1.api.privacyroom.getUserKeys(),
          "getUserKeys",
        );
        expect(
          keys.map((k) => k.id),
          `round ${round}: the key set`,
        ).toEqual([next]);
        await grantKeys(s.owner, s.f1, [
          {
            userId: m1.id,
            privateKeyEnc: marker(`r${round}`, m1.id, s.f1),
            publicKeyId: next,
          },
        ]);
        expect((await ownRecords(m1, s.f1)).map((r) => r.publicKeyId)).toEqual([
          next,
        ]);
        current = next;
      }
      await bystanders();
      expect(await accountKeys(m4.api), "m4's key was never touched").toEqual(
        m4Before,
      );
      expect(await getOwnerId(s.owner)).toBe(s.ownerId);
    });
  });

  test("BUG XXXXX: PUT /files/:fileId/access - A record that names a key the account has deleted is refused and not stored", async ({
    apiSdk,
  }) => {
    // Same root as the open "publicKeyId of a key the account does not own"
    // defect (fileEncryption.spec.ts), but a different input: the id once
    // belonged to the account and the key is gone.
    const s = await scene(apiSdk, 1);
    const [m1] = s.members;
    const live = kidOf(11);
    const gone = kidOf(12);
    for (const id of [live, gone])
      expect(
        (
          await m1.api.privacyroom.setKeys({
            encryptionKeyRequestDto: newKey(`m1-${id.slice(-2)}`, id),
          })
        ).status,
      ).toBe(201);
    expect((await m1.api.privacyroom.deleteKeys({ id: gone })).status).toBe(
      204,
    );
    const ids = okList(
      await m1.api.privacyroom.getUserKeys(),
      "getUserKeys",
    ).map((k) => k.id);
    expect(ids, "the deleted key is gone, the live one stays").toContain(live);
    expect(ids).not.toContain(gone);

    // Control: a record naming the live key is accepted and stored.
    await grantKeys(s.owner, s.f1, [
      {
        userId: m1.id,
        privateKeyEnc: marker("live", m1.id, s.f1),
        publicKeyId: live,
      },
    ]);
    expect((await ownRecords(m1, s.f1)).map((r) => r.publicKeyId)).toEqual([
      live,
    ]);

    const res = await s.owner.files.setEncryptionInfo({
      fileId: s.f2,
      accessRequestKeyDto: [
        {
          userId: m1.id,
          publicKeyId: gone,
          privateKeyEnc: marker("gone", m1.id, s.f2),
        },
      ],
    });
    const stored = await ownRecords(m1, s.f2);

    test.fail();
    expectRefused(res.status, "a record naming a deleted key");
    expect(stored, "nothing was stored for the deleted key").toEqual([]);
  });
});

test.describe("PUT /files/:fileId/access - bodies and recipients not covered elsewhere", () => {
  test("PUT /files/:fileId/access - A null user or key id is refused and stored nowhere, and a Guest is skipped", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 1);
    const [m1] = s.members;
    const [guest] = await addAccounts(apiSdk, [{ type: "Guest" }]);
    for (const f of [s.f1, s.f2, s.f3]) await grantOne(s.owner, s.self, f);
    await expectMissing(
      s.owner,
      s.roomId,
      { [m1.id]: [s.f1, s.f2, s.f3] },
      "start (control)",
    );

    const nullUser = await s.owner.files.setEncryptionInfo({
      fileId: s.f1,
      accessRequestKeyDto: [
        {
          userId: null as never,
          publicKeyId: ZERO_GUID,
          privateKeyEnc: "null-user",
        },
      ],
    });
    expectRefused(nullUser.status, "a null userId");
    const nullKey = await s.owner.files.setEncryptionInfo({
      fileId: s.f1,
      accessRequestKeyDto: [
        {
          userId: m1.id,
          publicKeyId: null as never,
          privateKeyEnc: "null-key",
        },
      ],
    });
    expectRefused(nullKey.status, "a null publicKeyId");
    expect(
      await recordMarker(m1, s.f1),
      "nothing was stored for m1",
    ).toBeUndefined();

    // A Guest cannot be a member of a private room, so a record for one is skipped.
    expectRefused(
      (await inviteToRoom(s.owner, s.roomId, guest.id, FileShare.Read)).status,
      "inviting a Guest",
    );
    expect(
      (await accessOf(s.owner, s.roomId)).has(guest.id),
      "a Guest is not a member",
    ).toBe(false);
    await grantKeys(
      s.owner,
      s.f1,
      [{ userId: guest.id, privateKeyEnc: "for-a-guest" }],
      [guest.id],
    );
    expect((await missingKeys(s.owner, s.roomId))[guest.id]).toBeUndefined();
    expect(
      (await guest.api.files.getEncryptionInfo({ fileId: s.f1 })).status,
    ).toBe(403);
  });

  test("PUT /files/:fileId/access - A record for a member who holds no account key: whatever the server decides, the answer matches what was stored and nobody else's records move (SPEC GAP, not pinned)", async ({
    apiSdk,
  }, testInfo) => {
    const s = await scene(apiSdk, 2);
    const [m1, m2] = s.members;
    const files = [s.f1, s.f2, s.f3];
    for (const f of files) await grantOne(s.owner, s.self, f);
    for (const f of [s.f1, s.f2]) await grantOne(s.owner, m2, f);
    expect(
      (await m1.api.privacyroom.deleteKeys({ id: ZERO_GUID })).status,
    ).toBe(204);
    expect(await accountKeys(m1.api), "m1 holds no key (control)").toEqual([]);
    const people = [s.self, m1, m2];
    const before = await recordsSnapshot(people, files);
    const m2Before = before[`${m2.id}/${s.f1}`];
    expect(m2Before, "m2 holds a record (control)").toHaveLength(1);

    const sent = {
      userId: m1.id,
      publicKeyId: ZERO_GUID,
      privateKeyEnc: "for-a-keyless-member",
    };
    const res = await s.owner.files.setEncryptionInfo({
      fileId: s.f1,
      accessRequestKeyDto: [sent],
    });
    expectNoServerError(
      res.status,
      "a record for a member without an account key",
    );
    const after = await recordsSnapshot(people, files);
    const others = (snap: typeof before) =>
      Object.fromEntries(
        Object.entries(snap).filter(([k]) => !k.startsWith(`${m1.id}/`)),
      );
    // True for every outcome: the owner's and the other member's records are untouched.
    expect(others(after), "somebody else's record changed").toEqual(
      others(before),
    );

    let outcome: string;
    if (res.status === 200) {
      const skipped = okBody(res, "setEncryptionInfo").skippedUserIds;
      expect(Array.isArray(skipped), "no skippedUserIds list").toBe(true);
      if (skipped!.includes(m1.id)) {
        // Reported as skipped, so nothing may have been stored for m1.
        outcome = "skipped";
        expect(after, "skipped, yet a record was stored").toEqual(before);
      } else {
        // Reported as stored, so exactly that record must be there and no other of m1's moved.
        outcome = "stored";
        expect(skipped, "stored, yet others reported skipped").toEqual([]);
        expect(after[`${m1.id}/${s.f1}`]).toEqual([
          { ...sent, userId: m1.id, fileId: s.f1 },
        ]);
        for (const f of [s.f2, s.f3])
          expect(after[`${m1.id}/${f}`], `m1 / ${f}`).toEqual(
            before[`${m1.id}/${f}`],
          );
      }
    } else {
      // A refusal stores nothing at all.
      outcome = `refused ${res.status}`;
      expectRefused(res.status, "a record for a member without an account key");
      expect(after, "refused, yet a record changed").toEqual(before);
    }
    await testInfo.attach("keyless-recipient.json", {
      body: JSON.stringify({ outcome, status: res.status }, null, 2),
      contentType: "application/json",
    });

    // Either way the two reads agree and the member stays in the room.
    await expectMissingMatchesRecords(
      s.owner,
      s.roomId,
      people,
      files,
      "keyless recipient",
    );
    expect((await accessOf(s.owner, s.roomId)).get(m1.id)).toBe(FileShare.Read);
    // The public keys of the file never list a member who holds no key.
    const publicKeys = await s.owner.sharing.getEncryptionAccess({
      fileId: s.f1,
    });
    expect(
      okList(publicKeys, "getEncryptionAccess").map((k) => k.userId),
    ).not.toContain(m1.id);
  });
});

test.describe("An archived private room", () => {
  test("Archive: missing access and handing keys out are refused while archived, nothing changes, and everything works again after the restore", async ({
    apiSdk,
  }) => {
    test.setTimeout(400_000);
    const s = await scene(apiSdk, 2);
    const [m1, m2] = s.members;
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    for (const f of [s.f1, s.f2]) await grantOne(s.owner, m1, f);
    const pending = { [m1.id]: [s.f3], [m2.id]: all };
    await expectMissing(
      s.owner,
      s.roomId,
      pending,
      "before the archive (control)",
    );
    expect(
      (
        await s.owner.privacyroom.getRoomCandidateKeys({
          roomId: s.roomId,
          userIds: [m1.id],
        })
      ).status,
      "candidates before the archive (control)",
    ).toBe(200);
    const members = [...(await accessOf(s.owner, s.roomId))];
    const keys = await Promise.all(
      [s.self, m1, m2].map((p) => accountKeys(p.api)),
    );
    // The records in full (user, file, key id, wrapped key), so any change shows.
    const records = async () => recordsSnapshot([s.self, m1, m2], all);
    const recordsBefore = await records();
    expect(
      Object.values(recordsBefore).flat().length,
      "the records exist before the archive (control)",
    ).toBe(all.length + 2);

    await archiveAndWait(s.owner, s.roomId);

    await test.step("the reads of missing access and candidates are refused", async () => {
      expectRefused(
        (await s.owner.privacyroom.getRoomMissingFileKeys({ roomId: s.roomId }))
          .status,
        "missing access in the Archive",
      );
      expectRefused(
        (
          await s.owner.privacyroom.getRoomCandidateKeys({
            roomId: s.roomId,
            userIds: [m1.id],
          })
        ).status,
        "candidates in the Archive",
      );
    });

    await test.step("no record can be added or replaced, and the refusal stores nothing", async () => {
      const add = await s.owner.files.setEncryptionInfo({
        fileId: s.f3,
        accessRequestKeyDto: [
          {
            userId: m1.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: "ARCHIVED-add",
          },
        ],
      });
      expect(add.status, "a first record in the Archive").toBe(403);
      const replace = await s.owner.files.setEncryptionInfo({
        fileId: s.f1,
        accessRequestKeyDto: [
          {
            userId: m1.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: "ARCHIVED-replace",
          },
        ],
      });
      expect(replace.status, "replacing a record in the Archive").toBe(403);
      expect(await records()).toEqual(recordsBefore);
    });

    await test.step("membership and account keys are as they were", async () => {
      expect([...(await accessOf(s.owner, s.roomId))]).toEqual(members);
      expect(
        await Promise.all([s.self, m1, m2].map((p) => accountKeys(p.api))),
      ).toEqual(keys);
    });

    await unarchiveAndWait(s.owner, s.roomId);

    await test.step("the state is what it was, and handing keys out works again", async () => {
      await expectMissing(s.owner, s.roomId, pending, "after the restore");
      expect(await records()).toEqual(recordsBefore);
      await grantOne(s.owner, m1, s.f3);
      await grantKeys(s.owner, s.f1, [
        { userId: m2.id, privateKeyEnc: marker("k", m2.id, s.f1) },
      ]);
      expect(await missingKeys(s.owner, s.roomId)).toEqual({
        [m2.id]: [s.f2, s.f3].sort((a, b) => a - b),
      });
    });
  });
});

test.describe("Requests at the same time", () => {
  test("PUT /files/:fileId/access - Parallel grants to the same pair, to different people and to different files end in one consistent state", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 3);
    const [m1, m2, m3] = s.members;
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    const put = (fileId: number, who: { id: string }, tag: string) =>
      s.owner.files.setEncryptionInfo({
        fileId,
        accessRequestKeyDto: [
          {
            userId: who.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: marker(tag, who.id, fileId),
          },
        ],
      });

    // 1. The same pair twice, 2. two people on one file, 3. two files of one person.
    const results = await Promise.all([
      put(s.f1, m1, "a"),
      put(s.f1, m1, "b"),
      put(s.f2, m2, "c"),
      put(s.f2, m3, "d"),
      put(s.f3, m2, "e"),
      put(s.f1, m2, "f"),
    ]);
    for (const [i, r] of results.entries())
      expect(r.status, `request ${i}`).toBe(200);

    const winner = await recordMarker(m1, s.f1);
    expect([marker("a", m1.id, s.f1), marker("b", m1.id, s.f1)]).toContain(
      winner,
    );
    expect(await recordMarker(m2, s.f2)).toBe(marker("c", m2.id, s.f2));
    expect(await recordMarker(m3, s.f2)).toBe(marker("d", m3.id, s.f2));
    expect(await recordMarker(m2, s.f3)).toBe(marker("e", m2.id, s.f3));
    expect(await recordMarker(m2, s.f1)).toBe(marker("f", m2.id, s.f1));
    // Nothing else appeared, and what is left to do is exactly what was not requested.
    expect(await recordMarker(m3, s.f1)).toBeUndefined();
    expect(await recordMarker(m1, s.f2)).toBeUndefined();
    expect(await missingKeys(s.owner, s.roomId)).toEqual({
      [m1.id]: [s.f2, s.f3].sort((a, b) => a - b),
      [m3.id]: [s.f1, s.f3].sort((a, b) => a - b),
    });
  });

  test("PUT /files/:fileId/access - A grant racing a removal, a deletion, a key deletion and a key replacement ends in a consistent state and moves nobody else's records", async ({
    apiSdk,
  }) => {
    test.setTimeout(500_000);
    const s = await scene(apiSdk, 3);
    const [m1, m2, m3] = s.members;
    const everyone = [s.self, m1, m2, m3];
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    // m2 and m3 hold the root file; m1 holds nothing.
    await grantOne(s.owner, m2, s.f1);
    await grantOne(s.owner, m3, s.f1);
    const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b);
    const baseline = {
      [m1.id]: sorted(all),
      [m2.id]: sorted([s.f2, s.f3]),
      [m3.id]: sorted([s.f2, s.f3]),
    };
    await expectMissing(s.owner, s.roomId, baseline, "baseline (control)");
    // Re-taken at the start of each later step: a step may legitimately add its own record.
    let baselineRecords = await recordsSnapshot(everyone, all);
    const put = (fileId: number, who: { id: string }, tag = "race") =>
      s.owner.files.setEncryptionInfo({
        fileId,
        accessRequestKeyDto: [
          {
            userId: who.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: marker(tag, who.id, fileId),
          },
        ],
      });
    /** The records of everybody but `except`, in full, as they were at the baseline. */
    const othersUnchanged = async (except: string, label: string) => {
      const now = await recordsSnapshot(everyone, all);
      const keep = (snap: typeof now) =>
        Object.fromEntries(
          Object.entries(snap).filter(([k]) => !k.startsWith(`${except}/`)),
        );
      expect(keep(now), `${label}: somebody else's record moved`).toEqual(
        keep(baselineRecords),
      );
    };

    await test.step("a grant racing the removal of its recipient: the removed member ends with no record", async () => {
      for (let round = 0; round < 3; round++) {
        const [g, removal] = await Promise.all([
          put(s.f1, m1),
          inviteToRoom(s.owner, s.roomId, m1.id, FileShare.None),
        ]);
        // The owner may always grant; a recipient who lost the file by then is skipped, not an error.
        expect(g.status, `grant (round ${round})`).toBe(200);
        const skipped = okBody(g, "grant").skippedUserIds;
        expect(Array.isArray(skipped)).toBe(true);
        expect(
          skipped!.filter((id) => id !== m1.id),
          `round ${round}: somebody else was skipped`,
        ).toEqual([]);
        expect(removal.status, `removal (round ${round})`).toBe(200);
        expect((await accessOf(s.owner, s.roomId)).has(m1.id)).toBe(false);
        // Invited again, the member is worked out afresh: no record from the race survives.
        expect(
          (await inviteToRoom(s.owner, s.roomId, m1.id, FileShare.Read)).status,
        ).toBe(200);
        expect(
          await ownRecords(m1, s.f1),
          `round ${round}: a record survived the removal`,
        ).toEqual([]);
        await expectMissing(
          s.owner,
          s.roomId,
          baseline,
          `round ${round}: after the removal race`,
        );
        await othersUnchanged(m1.id, `round ${round}`);
      }
    });

    await test.step("a grant racing the deletion of its file: the file is gone, the other files and records are as they were", async () => {
      const doomed = await uploadPrivateRoomFile(s.owner, s.roomId);
      await grantOne(s.owner, s.self, doomed);
      const [g] = await Promise.all([
        put(doomed, m2),
        // Waits for THIS deletion and proves the file can no longer be read.
        deleteFileAndWait(s.owner, doomed),
      ]);
      // Granted before the deletion (200) or refused because the file was already gone (403, documented).
      expect([200, 403], "the racing grant").toContain(g.status);
      const missing = await missingKeys(s.owner, s.roomId);
      for (const [user, files] of Object.entries(missing))
        expect(
          files,
          `${user}: the deleted file is still listed`,
        ).not.toContain(doomed);
      await expectMissing(
        s.owner,
        s.roomId,
        baseline,
        "after the deletion race: nothing but the deleted file changed",
      );
      expect(await recordsSnapshot(everyone, all)).toEqual(baselineRecords);
    });

    await test.step("a grant racing the deletion of the recipient's key", async () => {
      baselineRecords = await recordsSnapshot(everyone, all);
      const sent = {
        userId: m2.id,
        fileId: s.f2,
        publicKeyId: ZERO_GUID,
        privateKeyEnc: marker("race", m2.id, s.f2),
      };
      const [g, del] = await Promise.all([
        put(s.f2, m2),
        m2.api.privacyroom.deleteKeys({ id: ZERO_GUID }),
      ]);
      expect(g.status, "the racing grant").toBe(200);
      expect(del.status).toBe(204);
      expect(await accountKeys(m2.api)).toEqual([]);
      // Stored exactly as sent, or not stored: never a damaged or foreign record.
      const records = await ownRecords(m2, s.f2);
      expect([[], [sent]]).toContainEqual(records);
      await expectMissingMatchesRecords(
        s.owner,
        s.roomId,
        everyone,
        all,
        "after the key deletion race",
      );
      await othersUnchanged(m2.id, "after the key deletion race");
      expect((await accessOf(s.owner, s.roomId)).get(m2.id)).toBe(
        FileShare.Read,
      );
    });

    await test.step("a grant racing the replacement of the recipient's key", async () => {
      baselineRecords = await recordsSnapshot(everyone, all);
      const keyBefore = await accountKeys(m3.api);
      const [g, rep] = await Promise.all([
        put(s.f2, m3),
        m3.api.privacyroom.replaceKey({
          encryptionKeyRequestDto: newKey("m3-raced"),
        }),
      ]);
      expect(g.status).toBe(200);
      expect(rep.status).toBe(200);
      expect(await accountKeys(m3.api), "the key was replaced").not.toEqual(
        keyBefore,
      );
      // Replacing a key leaves records alone, so the grant stands exactly as sent.
      expect(await ownRecords(m3, s.f2)).toEqual([
        {
          userId: m3.id,
          fileId: s.f2,
          publicKeyId: ZERO_GUID,
          privateKeyEnc: marker("race", m3.id, s.f2),
        },
      ]);
      await expectMissingMatchesRecords(
        s.owner,
        s.roomId,
        everyone,
        all,
        "after the key replacement race",
      );
      await othersUnchanged(m3.id, "after the key replacement race");
    });
  });

  test("PUT /files/:fileId/access - A grant racing the demotion of its caller or the archiving of the room ends in a state that matches what the caller was told", async ({
    apiSdk,
  }) => {
    test.setTimeout(500_000);
    const s = await scene(apiSdk, 2);
    const [issuer, target] = s.members;
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    expect(
      (
        await inviteToRoom(
          s.owner,
          s.roomId,
          issuer.id,
          FileShare.ContentCreator,
        )
      ).status,
    ).toBe(200);
    const issue = (fileId: number, tag: string) =>
      issuer.api.files.setEncryptionInfo({
        fileId,
        accessRequestKeyDto: [
          {
            userId: target.id,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: marker(tag, target.id, fileId),
          },
        ],
      });
    expect(
      (await issue(s.f1, "control")).status,
      "as a ContentCreator (control)",
    ).toBe(200);
    const people = [s.self, issuer, target];
    const controlRecords = async () => recordsSnapshot(people, [s.f1]);
    const control = await controlRecords();

    /** What the caller was told must be what is stored: 200 and the exact record, or 403 and nothing. */
    const matchesTheAnswer = async (
      r: Awaited<ReturnType<typeof issue>>,
      fileId: number,
      tag: string,
    ) => {
      expect([200, 403], "the racing grant").toContain(r.status);
      const records = await ownRecords(target, fileId);
      if (r.status === 200) {
        expect(
          okBody(r, "grant").skippedUserIds,
          "a stored grant skipped somebody",
        ).toEqual([]);
        expect(records).toEqual([
          {
            userId: target.id,
            fileId,
            publicKeyId: ZERO_GUID,
            privateKeyEnc: marker(tag, target.id, fileId),
          },
        ]);
      } else expect(records, "refused, yet a record was stored").toEqual([]);
    };

    await test.step("racing a demotion to Read", async () => {
      const [r, demotion] = await Promise.all([
        issue(s.f2, "demote"),
        inviteToRoom(s.owner, s.roomId, issuer.id, FileShare.Read),
      ]);
      expect(demotion.status).toBe(200);
      await matchesTheAnswer(r, s.f2, "demote");
      // Once the demotion is done the same call is refused.
      expect((await issue(s.f3, "after")).status).toBe(403);
      expect(await ownRecords(target, s.f3)).toEqual([]);
      expect(await controlRecords(), "the earlier record moved").toEqual(
        control,
      );
    });

    await test.step("racing the archiving of the room", async () => {
      expect(
        (
          await inviteToRoom(
            s.owner,
            s.roomId,
            issuer.id,
            FileShare.ContentCreator,
          )
        ).status,
      ).toBe(200);
      const owner: Api = s.owner;
      const [archive, r] = await Promise.all([
        owner.rooms.archiveRoom({
          id: s.roomId,
          archiveRoomRequest: { deleteAfter: false },
        }),
        issue(s.f3, "archive"),
      ]);
      expect(archive.status).toBe(200);
      await waitForOperation(owner.operations, {
        started: archive.data.response,
        failOnError: true,
      });
      expect(
        okBody(await owner.rooms.getRoomInfo({ id: s.roomId }), "getRoomInfo")
          .rootFolderType,
        "the room is in the Archive",
      ).toBe(FolderType.Archive);
      // Read in the Archive, where reading is allowed.
      await matchesTheAnswer(r, s.f3, "archive");
      expect((await issue(s.f2, "after-archive")).status).toBe(403);
      expect(await controlRecords(), "the earlier record moved").toEqual(
        control,
      );
      await unarchiveAndWait(owner, s.roomId);
    });
  });
});
