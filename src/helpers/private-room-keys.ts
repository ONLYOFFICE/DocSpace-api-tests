import { expect } from "@playwright/test";
import { FileShare, FolderType } from "@onlyoffice/docspace-api-sdk";
import { ApiSDK } from "../services/api-sdk";
import {
  Api,
  ZERO_GUID,
  addKeyedMembers,
  createOwnerPrivateRoom,
  getOwnerId,
  inviteToRoom,
  okBody,
  okList,
  uploadPrivateRoomFile,
} from "./private-rooms";
import { assertUniqueIds } from "./private-room-lifecycle";
import { waitForOperation } from "./wait-for-operation";

/**
 * Reading and writing the per-file keys of a private room, for the tests of
 * key distribution (who still cannot open which file, handing the keys out,
 * handing them out again).
 *
 * The room, its members and its files are made by the existing helpers
 * (`addKeyedMembers`, `createOwnerPrivateRoom`, `uploadPrivateRoomFile`,
 * `buildArena`); this file only adds what those do not have: an exact view of
 * "missing access", a strict view of one account's own file key records, and a
 * strict way to write them.
 *
 * Three things are kept apart throughout: membership of the room, the key of
 * the ACCOUNT, and the key RECORD of one account for one file. The dummy
 * markers written here prove which record belongs to whom and that it was
 * stored; they prove nothing about cryptography.
 */

/** user id -> the files that user still has no key record for (ids sorted). */
export type MissingKeys = Record<string, number[]>;

/**
 * GET /privacyroom/{roomId}/access/missing as an exact object. Fails on a
 * non-200 answer, on a user listed twice and on a file listed twice for one
 * user, so a duplicate cannot disappear into the object.
 */
export async function missingKeys(
  reader: Api,
  roomId: number,
  userIds?: string[],
): Promise<MissingKeys> {
  const entries = okList(
    await reader.privacyroom.getRoomMissingFileKeys({ roomId, userIds }),
    "getRoomMissingFileKeys",
  );
  assertUniqueIds(
    entries.map((e) => e.userId as string),
    "missing access",
  );
  const out: MissingKeys = {};
  for (const e of entries) {
    expect(e.userId, "a missing-access entry without a user").toBeTruthy();
    expect(
      Array.isArray(e.fileIds),
      `missing access of ${e.userId}: no file list`,
    ).toBe(true);
    expect(
      new Set(e.fileIds).size,
      `missing access of ${e.userId}: a file is listed twice`,
    ).toBe(e.fileIds!.length);
    out[e.userId!] = [...e.fileIds!].sort((a, b) => a - b);
  }
  return out;
}

/** An expected result: lists are sorted, and a user with nothing missing is simply absent. */
export function normalizeMissing(expected: MissingKeys): MissingKeys {
  const out: MissingKeys = {};
  for (const [user, files] of Object.entries(expected))
    if (files.length > 0) out[user] = [...files].sort((a, b) => a - b);
  return out;
}

/** The exact missing-access state of the room, as `reader` sees it. */
export async function expectMissing(
  reader: Api,
  roomId: number,
  expected: MissingKeys,
  label: string,
  userIds?: string[],
) {
  expect(await missingKeys(reader, roomId, userIds), label).toEqual(
    normalizeMissing(expected),
  );
}

export type KeyRecord = {
  userId: string;
  fileId: number;
  publicKeyId: string;
  privateKeyEnc: string;
};

/**
 * The key records of one file that `who` can see: only their own. The read must
 * succeed (an error answer is not "no records"), and every record has to belong
 * to the caller and to this file.
 */
export async function ownRecords(
  who: { id: string; api: Api },
  fileId: number,
): Promise<KeyRecord[]> {
  const info = okBody(
    await who.api.files.getEncryptionInfo({ fileId }),
    `getEncryptionInfo(${fileId}) as ${who.id}`,
  );
  // The SDK types `fileKeys` as optional and nullable, but its description is
  // explicit that a file nobody issued a key for answers an EMPTY LIST. An
  // answer without the list is a broken answer, not "no records".
  expect(
    Array.isArray(info.fileKeys),
    `getEncryptionInfo(${fileId}) as ${who.id}: no fileKeys list`,
  ).toBe(true);
  const records = info.fileKeys!.map((k) => {
    expect(typeof k.userId, "a record without a userId").toBe("string");
    expect(typeof k.fileId, "a record without a fileId").toBe("number");
    expect(typeof k.publicKeyId, "a record without a publicKeyId").toBe(
      "string",
    );
    expect(typeof k.privateKeyEnc, "a record without a privateKeyEnc").toBe(
      "string",
    );
    return {
      userId: k.userId as string,
      fileId: k.fileId as number,
      publicKeyId: k.publicKeyId as string,
      privateKeyEnc: k.privateKeyEnc as string,
    };
  });
  for (const r of records) {
    expect(
      r.userId,
      `a record of another account came back for ${who.id}`,
    ).toBe(who.id);
    expect(r.fileId, `a record of another file came back for ${fileId}`).toBe(
      fileId,
    );
  }
  return records;
}

/**
 * Every record of every listed person for every listed file, in full (user,
 * file, public key id, wrapped key), keyed `person/file`. Two snapshots of the
 * same people and files are equal exactly when no record was added, removed or
 * altered - which a marker comparison alone cannot show.
 */
export async function recordsSnapshot(
  people: { id: string; api: Api }[],
  files: number[],
): Promise<Record<string, KeyRecord[]>> {
  const out: Record<string, KeyRecord[]> = {};
  for (const p of people)
    for (const f of files) out[`${p.id}/${f}`] = await ownRecords(p, f);
  return out;
}

/** `who`'s record of `fileId` as the marker it carries; fails if there is more than one. */
export async function recordMarker(
  who: { id: string; api: Api },
  fileId: number,
): Promise<string | undefined> {
  const records = await ownRecords(who, fileId);
  expect(
    records.length,
    `${who.id} holds ${records.length} records for file ${fileId}`,
  ).toBeLessThanOrEqual(1);
  return records[0]?.privateKeyEnc;
}

export type KeyEntry = {
  userId: string;
  privateKeyEnc: string;
  publicKeyId?: string;
};

/** Marker text for a record: names who it is for and what file, so a mix-up is visible. */
export const marker = (tag: string, userId: string, fileId: number) =>
  `${tag}-${userId.slice(0, 8)}-${fileId}`;

/**
 * PUT /files/{fileId}/access where it has to succeed: 200, and nobody skipped
 * unless the caller says whom to expect. Returns the skipped ids.
 */
export async function grantKeys(
  by: Api,
  fileId: number,
  entries: KeyEntry[],
  expectSkipped: string[] = [],
): Promise<string[]> {
  const res = await by.files.setEncryptionInfo({
    fileId,
    accessRequestKeyDto: entries.map((e) => ({
      userId: e.userId,
      publicKeyId: e.publicKeyId ?? ZERO_GUID,
      privateKeyEnc: e.privateKeyEnc,
    })),
  });
  const body = okBody(res, `setEncryptionInfo(${fileId})`);
  // `skippedUserIds` is a required field of the answer (empty when every key
  // was stored): a missing or null list is a broken answer.
  expect(
    Array.isArray(body.skippedUserIds),
    `setEncryptionInfo(${fileId}): no skippedUserIds list`,
  ).toBe(true);
  expect(
    [...body.skippedUserIds!].sort(),
    `setEncryptionInfo(${fileId}): skipped accounts`,
  ).toEqual([...expectSkipped].sort());
  return body.skippedUserIds!;
}

/** Deletes a file and waits for THAT deletion (matched by the operation the call returned). */
export async function deleteFileAndWait(owner: Api, fileId: number) {
  const res = await owner.files.deleteFile({
    fileId,
    deleteFileRequest: { immediately: true },
  });
  expect(res.status, `deleteFile(${fileId})`).toBe(200);
  await waitForOperation(owner.operations, {
    started: res.data.response,
    failOnError: true,
  });
  // The end state, not the operation's word for it: the file can no longer be read.
  const after = await owner.files.getFileInfo({ fileId });
  expect(
    after.status,
    `file ${fileId} is still there after deleting it`,
  ).not.toBe(200);
  expect(after.status, `reading the deleted file ${fileId}`).toBeLessThan(500);
}

/** Deletes a folder (and what lies in it) and waits for THAT deletion. */
export async function deleteFolderAndWait(owner: Api, folderId: number) {
  const res = await owner.folders.deleteFolder({
    folderId,
    deleteFolderRequest: { immediately: true },
  });
  expect(res.status, `deleteFolder(${folderId})`).toBe(200);
  await waitForOperation(owner.operations, {
    started: res.data.response,
    failOnError: true,
  });
  const after = await owner.folders.getFolderInfo({ folderId });
  expect(
    after.status,
    `folder ${folderId} is still there after deleting it`,
  ).not.toBe(200);
  expect(after.status, `reading the deleted folder ${folderId}`).toBeLessThan(
    500,
  );
}

/** Archives a room, waits for THAT operation and proves the room is in the Archive. */
export async function archiveAndWait(owner: Api, roomId: number) {
  const res = await owner.rooms.archiveRoom({
    id: roomId,
    archiveRoomRequest: { deleteAfter: false },
  });
  expect(res.status, "archiveRoom").toBe(200);
  await waitForOperation(owner.operations, {
    started: res.data.response,
    failOnError: true,
  });
  expect(
    okBody(await owner.rooms.getRoomInfo({ id: roomId }), "getRoomInfo")
      .rootFolderType,
    "the room is not in the Archive",
  ).toBe(FolderType.Archive);
}

/** Restores a room from the Archive, waits for THAT operation and proves the room left it. */
export async function unarchiveAndWait(owner: Api, roomId: number) {
  const res = await owner.rooms.unarchiveRoom({ id: roomId });
  expect(res.status, "unarchiveRoom").toBe(200);
  await waitForOperation(owner.operations, {
    started: res.data.response,
    failOnError: true,
  });
  expect(
    okBody(await owner.rooms.getRoomInfo({ id: roomId }), "getRoomInfo")
      .rootFolderType,
    "the room is still in the Archive",
  ).not.toBe(FolderType.Archive);
}

/** A subfolder of a room or folder; returns its id. */
export async function makeFolder(owner: Api, parentId: number, title: string) {
  const res = await owner.folders.createFolder({
    folderId: parentId,
    createFolderRequest: { title },
  });
  return okBody(res, `createFolder(${title})`).id as number;
}

/**
 * What a file looks like apart from its keys, for "this operation did not
 * touch the file": version, title, author, size and place.
 */
export async function fileFingerprint(owner: Api, fileId: number) {
  const f = okBody(
    await owner.files.getFileInfo({ fileId }),
    `getFileInfo(${fileId})`,
  );
  return {
    title: f.title,
    version: f.version,
    versionGroup: f.versionGroup,
    contentLength: f.contentLength,
    folderId: f.folderId,
    createdBy: (f.createdBy as { id?: string } | undefined)?.id,
    updatedBy: (f.updatedBy as { id?: string } | undefined)?.id,
    created: f.created,
  };
}

/** The account's own key pairs as a comparable list (public halves and ids). */
export async function accountKeys(who: Api) {
  return okList(await who.privacyroom.getUserKeys(), "getUserKeys")
    .map((k) => `${k.id}|${k.publicKey}|${k.privateKeyEnc}`)
    .sort();
}

/**
 * The invariant that ties the two reads together, whatever the server decided
 * about old records: a person is listed as missing a file exactly when they
 * hold no record for it. Checked for every person named, against their own
 * records (each person reads only their own).
 */
export async function expectMissingMatchesRecords(
  owner: Api,
  roomId: number,
  people: { id: string; api: Api }[],
  files: number[],
  label: string,
) {
  const missing = await missingKeys(owner, roomId);
  for (const p of people) {
    const without: number[] = [];
    for (const f of files)
      if ((await recordMarker(p, f)) === undefined) without.push(f);
    // A person with nothing missing is not listed at all (documented), so an
    // absent entry is the answer "nothing missing" here, not a missing read.
    expect(missing[p.id] ?? [], `${label}: ${p.id}`).toEqual(
      without.sort((a, b) => a - b),
    );
  }
}

export type Who = { id: string; api: Api };

/** A private room with a three-level tree of files and `count` keyed Read members, the owner holding no records yet. */
export async function keyScene(apiSdk: ApiSDK, count: number) {
  const owner: Api = apiSdk.forRole("owner");
  const ownerId = await getOwnerId(owner);
  const members = await addKeyedMembers(apiSdk, count);
  const roomId = await createOwnerPrivateRoom(apiSdk);
  for (const m of members)
    expect(
      (await inviteToRoom(owner, roomId, m.id, FileShare.Read)).status,
      `inviting ${m.id}`,
    ).toBe(200);
  const sub = await makeFolder(owner, roomId, "sub");
  const sub2 = await makeFolder(owner, sub, "sub2");
  const f1 = await uploadPrivateRoomFile(owner, roomId);
  const f2 = await uploadPrivateRoomFile(owner, sub);
  const f3 = await uploadPrivateRoomFile(owner, sub2);
  const self: Who = { id: ownerId, api: owner };
  return { owner, ownerId, self, members, roomId, sub, sub2, f1, f2, f3 };
}

export const grantOne = (by: Api, who: Who, fileId: number, tag = "k") =>
  grantKeys(by, fileId, [
    { userId: who.id, privateKeyEnc: marker(tag, who.id, fileId) },
  ]);
