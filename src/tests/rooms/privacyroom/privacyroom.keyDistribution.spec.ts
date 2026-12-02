import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { FileShare } from "@onlyoffice/docspace-api-sdk";
import {
  Api,
  addKeyedMembers,
  createOwnerPrivateRoom,
  getOwnerId,
  inviteToRoom,
  uploadPrivateRoomFile,
  ZERO_GUID,
} from "@/src/helpers/private-rooms";
import {
  buildArena,
  DEFAULT_MEMBERS,
  putFile,
} from "@/src/helpers/private-room-arena";
import { accessOf } from "@/src/helpers/private-room-lifecycle";
import {
  accountKeys,
  deleteFileAndWait,
  deleteFolderAndWait,
  expectMissing,
  fileFingerprint,
  grantKeys,
  grantOne,
  keyScene as scene,
  makeFolder,
  marker,
  missingKeys,
  ownRecords,
  recordMarker,
  recordsSnapshot,
} from "@/src/helpers/private-room-keys";

/**
 * Key distribution in a private room: who still cannot open which file
 * ("missing access", the server side of the Access pending state), the first
 * hand-out of file keys after a file is created, and handing them out again.
 *
 * Membership, the key of the ACCOUNT and the key RECORD of one account for one
 * file are three independent things. Every test says which of them it changed.
 * The markers written as keys prove who holds which record, not cryptography.
 *
 * Contract used here (JSDoc of the SDK):
 *  - GET /privacyroom/{roomId}/access/missing lists, per user, the encrypted
 *    files of the room (all folders) that user holds no record for; a user who
 *    holds every record is not listed; owner or room manager only.
 *  - PUT /files/{fileId}/access replaces the records of the accounts it names
 *    and leaves every other record as it is; an account that cannot read the
 *    file is skipped.
 */

test.describe("GET /privacyroom/:roomId/access/missing - Access pending", () => {
  test("GET /privacyroom/:roomId/access/missing - Names exactly the files each person lacks across root, nested and doubly nested folders, and reading it changes nothing", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 3);
    const [m1, m2, m3] = s.members;
    const all = [s.f1, s.f2, s.f3];

    await test.step("members with no records at all: everybody is pending for every file", async () => {
      const members = await accessOf(s.owner, s.roomId);
      for (const m of s.members) expect(members.get(m.id)).toBe(FileShare.Read);
      await expectMissing(
        s.owner,
        s.roomId,
        {
          [s.ownerId]: all,
          [m1.id]: all,
          [m2.id]: all,
          [m3.id]: all,
        },
        "nothing granted yet",
      );
    });

    await test.step("different people hold different parts", async () => {
      for (const f of all) await grantOne(s.owner, m1, f);
      await grantOne(s.owner, m2, s.f1);
      await expectMissing(
        s.owner,
        s.roomId,
        {
          [s.ownerId]: all,
          [m2.id]: [s.f2, s.f3],
          [m3.id]: all,
        },
        "m1 complete, m2 has the root file, m3 nothing",
      );
    });

    await test.step("reading again creates no record and changes nothing", async () => {
      const people = [s.self, m1, m2, m3];
      const snapshot = await recordsSnapshot(people, all);
      const first = await missingKeys(s.owner, s.roomId);
      const second = await missingKeys(s.owner, s.roomId);
      expect(second).toEqual(first);
      expect(
        await recordsSnapshot(people, all),
        "reading added, removed or altered a record",
      ).toEqual(snapshot);
      for (const f of all)
        expect(await recordMarker(m1, f)).toBe(marker("k", m1.id, f));
      expect(await recordMarker(m2, s.f1)).toBe(marker("k", m2.id, s.f1));
      expect(await recordMarker(m2, s.f2)).toBeUndefined();
      for (const f of all) expect(await recordMarker(m3, f)).toBeUndefined();
    });

    await test.step("asking about one person narrows the answer without changing it", async () => {
      expect(await missingKeys(s.owner, s.roomId, [m3.id])).toEqual({
        [m3.id]: [...all].sort((a, b) => a - b),
      });
    });

    await test.step("the state survives a new login and a new client", async () => {
      const before = await missingKeys(s.owner, s.roomId);
      await apiSdk.authenticateOwner();
      const reborn: Api = apiSdk.forRole("owner");
      expect(await getOwnerId(reborn)).toBe(s.ownerId);
      expect(await missingKeys(reborn, s.roomId)).toEqual(before);
    });
  });

  test("GET /privacyroom/:roomId/access/missing - Every grant removes exactly the granted pairs and leaves the other people's pairs alone", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 3);
    const [m1, m2, m3] = s.members;
    const all = [s.f1, s.f2, s.f3];
    for (const f of all) await grantOne(s.owner, s.self, f);
    const state: Record<string, number[]> = {
      [m1.id]: [...all],
      [m2.id]: [...all],
      [m3.id]: [...all],
    };
    await expectMissing(
      s.owner,
      s.roomId,
      state,
      "everybody pending (control)",
    );

    await test.step("one key of one file for one person", async () => {
      await grantOne(s.owner, m1, s.f1);
      state[m1.id] = [s.f2, s.f3];
      await expectMissing(s.owner, s.roomId, state, "m1 got the root file");
    });

    await test.step("two files for the same person, one request each", async () => {
      await grantOne(s.owner, m1, s.f2);
      await grantOne(s.owner, m1, s.f3);
      delete state[m1.id];
      await expectMissing(
        s.owner,
        s.roomId,
        state,
        "m1 complete, nobody else moved",
      );
    });

    await test.step("one file for several people in one request", async () => {
      await grantKeys(s.owner, s.f3, [
        { userId: m2.id, privateKeyEnc: marker("k", m2.id, s.f3) },
        { userId: m3.id, privateKeyEnc: marker("k", m3.id, s.f3) },
      ]);
      state[m2.id] = [s.f1, s.f2];
      state[m3.id] = [s.f1, s.f2];
      await expectMissing(
        s.owner,
        s.roomId,
        state,
        "m2 and m3 got the nested file",
      );
    });

    await test.step("several people, several files, including the nested folders", async () => {
      for (const f of [s.f1, s.f2])
        await grantKeys(s.owner, f, [
          { userId: m2.id, privateKeyEnc: marker("k", m2.id, f) },
          { userId: m3.id, privateKeyEnc: marker("k", m3.id, f) },
        ]);
      await expectMissing(s.owner, s.roomId, {}, "nothing missing any more");
    });

    await test.step("every person holds exactly one record per file, and it is the one written", async () => {
      for (const m of s.members)
        for (const f of all)
          expect(await recordMarker(m, f), `${m.id} / ${f}`).toBe(
            marker("k", m.id, f),
          );
    });
  });

  test("GET /privacyroom/:roomId/access/missing - Two files with the same title are told apart, and another room's people and files never show up", async ({
    apiSdk,
  }) => {
    const owner: Api = apiSdk.forRole("owner");
    const ownerId = await getOwnerId(owner);
    const [m1, m2] = await addKeyedMembers(apiSdk, 2);
    const roomA = await createOwnerPrivateRoom(apiSdk);
    const roomB = await createOwnerPrivateRoom(apiSdk);
    for (const [room, m] of [
      [roomA, m1],
      [roomB, m2],
    ] as const)
      expect(
        (await inviteToRoom(owner, room, m.id, FileShare.Read)).status,
      ).toBe(200);
    const subA = await makeFolder(owner, roomA, "subA");
    // The server sees titles in the clear and requires a GUID for an encrypted
    // file; the same GUID in two folders is two files with one title.
    const title = "3f2504e0-4f89-41d3-9a0c-0305e82c3301.docx";
    const fa1 = await uploadPrivateRoomFile(owner, roomA, title);
    const fa2 = await uploadPrivateRoomFile(owner, subA, title);
    const fb = await uploadPrivateRoomFile(owner, roomB);
    expect(new Set([fa1, fa2, fb]).size, "three distinct files").toBe(3);

    await expectMissing(
      owner,
      roomA,
      { [ownerId]: [fa1, fa2], [m1.id]: [fa1, fa2] },
      "room A: both same-titled files, and only room A's people",
    );
    await expectMissing(
      owner,
      roomB,
      { [ownerId]: [fb], [m2.id]: [fb] },
      "room B: its own file and its own member",
    );

    await grantOne(owner, m1, fa1);
    await expectMissing(
      owner,
      roomA,
      { [ownerId]: [fa1, fa2], [m1.id]: [fa2] },
      "one of the two same-titled files granted: the other is still pending",
    );
    expect(await recordMarker(m1, fa1)).toBe(marker("k", m1.id, fa1));
    expect(await recordMarker(m1, fa2)).toBeUndefined();

    // A person named explicitly is checked although they are not a member (the
    // JSDoc says so), but only against THIS room's files.
    expect(await missingKeys(owner, roomB, [m1.id])).toEqual({ [m1.id]: [fb] });
    await expectMissing(
      owner,
      roomB,
      { [ownerId]: [fb], [m2.id]: [fb] },
      "room B unchanged by room A's grant",
    );
  });

  test("GET /privacyroom/:roomId/access/missing - Follows the files and the people: new file, deleted file, deleted folder, removed member, member invited again", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 2);
    const [m1, m2] = s.members;
    for (const f of [s.f1, s.f2, s.f3]) await grantOne(s.owner, s.self, f);
    await grantOne(s.owner, m1, s.f1);
    await grantOne(s.owner, m2, s.f1);
    await expectMissing(
      s.owner,
      s.roomId,
      { [m1.id]: [s.f2, s.f3], [m2.id]: [s.f2, s.f3] },
      "start (control)",
    );

    let f4 = 0;
    await test.step("a new file appears while people are pending", async () => {
      f4 = await uploadPrivateRoomFile(s.owner, s.roomId);
      await expectMissing(
        s.owner,
        s.roomId,
        {
          [s.ownerId]: [f4],
          [m1.id]: [s.f2, s.f3, f4],
          [m2.id]: [s.f2, s.f3, f4],
        },
        "the new file is pending for everybody who lacks it",
      );
      await grantOne(s.owner, s.self, f4);
    });

    await test.step("a deleted file is no longer counted", async () => {
      await deleteFileAndWait(s.owner, s.f2);
      await expectMissing(
        s.owner,
        s.roomId,
        { [m1.id]: [s.f3, f4], [m2.id]: [s.f3, f4] },
        "after deleting the file in the subfolder",
      );
    });

    await test.step("a deleted folder takes its files out of the count", async () => {
      await deleteFolderAndWait(s.owner, s.sub);
      await expectMissing(
        s.owner,
        s.roomId,
        { [m1.id]: [f4], [m2.id]: [f4] },
        "after deleting the folder that held the nested file",
      );
    });

    await test.step("a removed member is no longer counted and loses the room", async () => {
      expect(
        (await inviteToRoom(s.owner, s.roomId, m2.id, FileShare.None)).status,
      ).toBe(200);
      expect((await accessOf(s.owner, s.roomId)).has(m2.id)).toBe(false);
      expect(
        (await m2.api.files.getEncryptionInfo({ fileId: s.f1 })).status,
      ).toBe(403);
      await expectMissing(
        s.owner,
        s.roomId,
        { [m1.id]: [f4] },
        "after removing m2",
      );
    });

    await test.step("a member invited again is worked out afresh, not from before", async () => {
      expect(
        (await inviteToRoom(s.owner, s.roomId, m2.id, FileShare.Read)).status,
      ).toBe(200);
      // m2 held a record of the root file before the removal; it is not back.
      await expectMissing(
        s.owner,
        s.roomId,
        { [m1.id]: [f4], [m2.id]: [s.f1, f4] },
        "after inviting m2 again",
      );
      expect(await recordMarker(m2, s.f1)).toBeUndefined();
    });

    await test.step("granting the rest clears the list", async () => {
      await grantOne(s.owner, m1, f4);
      await grantKeys(s.owner, s.f1, [
        { userId: m2.id, privateKeyEnc: marker("again", m2.id, s.f1) },
      ]);
      await grantOne(s.owner, m2, f4, "again");
      await expectMissing(s.owner, s.roomId, {}, "all granted");
    });

    await test.step("deleting the last file somebody lacked empties the list", async () => {
      const f5 = await uploadPrivateRoomFile(s.owner, s.roomId);
      await expectMissing(
        s.owner,
        s.roomId,
        { [s.ownerId]: [f5], [m1.id]: [f5], [m2.id]: [f5] },
        "the new file is pending (control)",
      );
      await deleteFileAndWait(s.owner, f5);
      await expectMissing(
        s.owner,
        s.roomId,
        {},
        "after deleting the only pending file",
      );
    });
  });
});

test.describe("PUT /files/:fileId/access - Initial distribution and giving keys again", () => {
  test("PUT /files/:fileId/access - The uploader's first hand-out, a manager's partial one and a file nobody was granted stay independent", async ({
    apiSdk,
  }) => {
    test.setTimeout(300_000);
    const defs = DEFAULT_MEMBERS.filter((d) =>
      ["owner", "mgr", "ccAuthor", "ccOther", "reader"].includes(d.key),
    );
    const a = await buildArena(apiSdk, { members: defs });
    const [own, mgr, cc, cc2, rd] = [
      "owner",
      "mgr",
      "ccAuthor",
      "ccOther",
      "reader",
    ].map((k) => a.by(k));
    const everyone = [own, mgr, cc, cc2, rd];
    const ids = everyone.map((m) => m.id);

    // Files made by different people, one of them in a nested folder.
    const fCC = await putFile(cc.api, "priv", a.priv);
    const fMgr = await putFile(mgr.api, "priv", a.subPriv);
    const fOwn = await putFile(a.admin, "priv", a.priv);

    const membersBefore = [...(await accessOf(a.admin, a.priv))];
    const keysBefore = await Promise.all(
      everyone.map((m) => accountKeys(m.api)),
    );

    await test.step("no record exists after the uploads", async () => {
      for (const m of everyone)
        for (const f of [fCC, fMgr, fOwn])
          expect(await recordMarker(m, f), `${m.key} / ${f}`).toBeUndefined();
      await expectMissing(
        a.admin,
        a.priv,
        Object.fromEntries(ids.map((id) => [id, [fCC, fMgr, fOwn]])),
        "every upload leaves everybody pending",
      );
    });

    let firstFileRecords: Awaited<ReturnType<typeof recordsSnapshot>> = {};
    await test.step("the uploader hands the file key out to everybody holding an account key", async () => {
      await grantKeys(
        cc.api,
        fCC,
        everyone.map((m) => ({
          userId: m.id,
          privateKeyEnc: marker("up", m.id, fCC),
        })),
      );
      for (const m of everyone)
        expect(await recordMarker(m, fCC), `${m.key}`).toBe(
          marker("up", m.id, fCC),
        );
      firstFileRecords = await recordsSnapshot(everyone, [fCC]);
    });

    await test.step("a room manager hands a nested file out to two people only", async () => {
      await grantKeys(mgr.api, fMgr, [
        { userId: mgr.id, privateKeyEnc: marker("mg", mgr.id, fMgr) },
        { userId: cc.id, privateKeyEnc: marker("mg", cc.id, fMgr) },
      ]);
      expect(await recordMarker(mgr, fMgr)).toBe(marker("mg", mgr.id, fMgr));
      expect(await recordMarker(cc, fMgr)).toBe(marker("mg", cc.id, fMgr));
      for (const m of [own, cc2, rd])
        expect(await recordMarker(m, fMgr)).toBeUndefined();
    });

    await test.step("the owner grants a key to the author alone", async () => {
      await grantKeys(a.admin, fOwn, [
        { userId: own.id, privateKeyEnc: marker("ow", own.id, fOwn) },
      ]);
    });

    await test.step("the three files carry independent sets of records", async () => {
      await expectMissing(
        a.admin,
        a.priv,
        {
          [own.id]: [fMgr],
          [mgr.id]: [fOwn],
          [cc.id]: [fOwn],
          [cc2.id]: [fMgr, fOwn],
          [rd.id]: [fMgr, fOwn],
        },
        "exact pending state of all three files",
      );
      // The first file's records, in full, were not touched by the later grants.
      expect(Object.keys(firstFileRecords)).toHaveLength(everyone.length);
      expect(
        await recordsSnapshot(everyone, [fCC]),
        "the first file's records changed",
      ).toEqual(firstFileRecords);
    });

    await test.step("no hand-out changed the room's people or anybody's account keys", async () => {
      expect([...(await accessOf(a.admin, a.priv))]).toEqual(membersBefore);
      expect(
        await Promise.all(everyone.map((m) => accountKeys(m.api))),
      ).toEqual(keysBefore);
    });
  });

  test("PUT /files/:fileId/access - Giving keys again replaces only the people named and touches nothing else", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 3);
    const [m1, m2, m3] = s.members;
    const people = [s.self, m1, m2, m3];
    const file = s.f2;

    await grantKeys(
      s.owner,
      file,
      people.map((p) => ({
        userId: p.id,
        privateKeyEnc: marker("a", p.id, file),
      })),
    );
    const members = [...(await accessOf(s.owner, s.roomId))];
    const keys = await Promise.all(people.map((p) => accountKeys(p.api)));
    const fileBefore = await fileFingerprint(s.owner, file);
    const stored = async () =>
      Promise.all(people.map((p) => ownRecords(p, file)));
    const before = await stored();
    expect(
      before.map((r) => r.length),
      "one record each (control)",
    ).toEqual([1, 1, 1, 1]);

    await test.step("the same set sent again leaves one identical record per person", async () => {
      await grantKeys(
        s.owner,
        file,
        people.map((p) => ({
          userId: p.id,
          privateKeyEnc: marker("a", p.id, file),
        })),
      );
      expect(await stored()).toEqual(before);
    });

    await test.step("a subset replaces its own records and no other", async () => {
      await grantKeys(s.owner, file, [
        { userId: m1.id, privateKeyEnc: marker("b", m1.id, file) },
        { userId: m2.id, privateKeyEnc: marker("b", m2.id, file) },
      ]);
      expect(await recordMarker(m1, file)).toBe(marker("b", m1.id, file));
      expect(await recordMarker(m2, file)).toBe(marker("b", m2.id, file));
      expect(await recordMarker(m3, file)).toBe(marker("a", m3.id, file));
      expect(await recordMarker(s.self, file)).toBe(
        marker("a", s.ownerId, file),
      );
    });

    await test.step("a request that names nobody changes nothing", async () => {
      const snapshot = await stored();
      expect(
        (
          await s.owner.files.setEncryptionInfo({
            fileId: file,
            accessRequestKeyDto: [],
          })
        ).status,
      ).toBe(200);
      expect(await stored()).toEqual(snapshot);
    });

    await test.step("none of this touched the file, the room's people, the accounts' keys or the other files", async () => {
      expect(await fileFingerprint(s.owner, file)).toEqual(fileBefore);
      expect([...(await accessOf(s.owner, s.roomId))]).toEqual(members);
      expect(await Promise.all(people.map((p) => accountKeys(p.api)))).toEqual(
        keys,
      );
      for (const other of [s.f1, s.f3])
        for (const p of people)
          expect(await recordMarker(p, other)).toBeUndefined();
    });
  });

  test("PUT /files/:fileId/access - A grant that fails stores nothing, the same grant sent again finishes the job, and a failing file of a series leaves its neighbours alone", async ({
    apiSdk,
  }) => {
    const s = await scene(apiSdk, 1);
    const [m1] = s.members;
    for (const f of [s.f1, s.f2, s.f3]) await grantOne(s.owner, s.self, f);
    const all = [s.f1, s.f2, s.f3];
    await expectMissing(
      s.owner,
      s.roomId,
      { [m1.id]: all },
      "m1 pending for every file (control)",
    );

    // The series a client sends: one request per file. The middle one is malformed.
    await grantOne(s.owner, m1, s.f1);
    const failed = await s.owner.files.setEncryptionInfo({
      fileId: s.f2,
      accessRequestKeyDto: [
        {
          userId: "not-a-guid",
          publicKeyId: ZERO_GUID,
          privateKeyEnc: "x",
        } as never,
      ],
    });
    expect(failed.status, "the malformed request is refused").toBe(400);
    await grantOne(s.owner, m1, s.f3);

    await expectMissing(
      s.owner,
      s.roomId,
      { [m1.id]: [s.f2] },
      "the refused file is still pending, its neighbours are done",
    );
    expect(await recordMarker(m1, s.f2)).toBeUndefined();
    expect(await recordMarker(m1, s.f1)).toBe(marker("k", m1.id, s.f1));
    expect(await recordMarker(m1, s.f3)).toBe(marker("k", m1.id, s.f3));
    const neighbours = await recordsSnapshot([m1], [s.f1, s.f3]);

    await test.step("the same file sent again with a correct body completes the job", async () => {
      await grantOne(s.owner, m1, s.f2, "retry");
      await expectMissing(s.owner, s.roomId, {}, "nothing is missing any more");
      expect(await recordMarker(m1, s.f2)).toBe(marker("retry", m1.id, s.f2));
      expect(
        await recordsSnapshot([m1], [s.f1, s.f3]),
        "the retry altered the neighbours' records",
      ).toEqual(neighbours);
    });
  });
});
