import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { faker } from "@faker-js/faker";
import { MessageAction } from "@onlyoffice/docspace-api-sdk";
import { expectActionRecorded } from "@/src/helpers/tfa";
import config from "@/config";

test.describe("API email methods", () => {
  test("POST /people/email - Owner sent himself instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const newEmail = faker.internet.email();
    const { data, status } = await ownerApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: ownerId,
        email: newEmail,
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );

    await apiSdk.authenticateOwner(newEmail);

    // Restore original email so portal cleanup can authenticate
    const ownerApi2 = apiSdk.forRole("owner");
    await ownerApi2.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: ownerId,
        email: config.DOCSPACE_OWNER_EMAIL,
      },
    });
    await apiSdk.authenticateOwner(config.DOCSPACE_OWNER_EMAIL);
  });

  test("POST /people/email - Owner sent DocSpace admin user instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data, status } = await ownerApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: docSpaceAdminId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - Owner sent Room admin user instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data, status } = await ownerApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: roomAdminId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - Owner sent user instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data, status } = await ownerApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: userId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - DocSpace admin sent instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { data: docSpaceAdminData, api: adminApi } =
      await apiSdk.addAuthenticatedMember("owner", "DocSpaceAdmin");
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data, status } = await adminApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: docSpaceAdminId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - DocSpace admin sent Room admin user instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data, status } = await adminApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: roomAdminId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - DocSpace admin sent User instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data, status } = await adminApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: userId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - Room admin sent instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { data: roomAdminData, api: roomAdminApi } =
      await apiSdk.addAuthenticatedMember("owner", "RoomAdmin");
    const roomAdminId = roomAdminData.response!.id!;

    const { data, status } =
      await roomAdminApi.email.sendEmailChangeInstructions({
        updateMemberRequestDto: {
          userId: roomAdminId,
          email: faker.internet.email(),
        },
      });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - User sent instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { data: userData, api: userApi } =
      await apiSdk.addAuthenticatedMember("owner", "User");
    const userId = userData.response!.id!;

    const { data, status } = await userApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: userId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - Guest sent instructions on how to change his email address", async ({
    apiSdk,
  }) => {
    const { data: userData, api: guestApi } =
      await apiSdk.addAuthenticatedMember("owner", "Guest");
    const userId = userData.response!.id!;

    const { data, status } = await guestApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: {
        userId: userId,
        email: faker.internet.email(),
      },
    });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBe(
      "The email change instructions have been successfully sent",
    );
  });

  test("POST /people/email - Sending instructions records a UserSentEmailChangeInstructions audit event", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: member } = await apiSdk.addMember("owner", "User");
    const userId = member.response!.id!;

    const { status } = await ownerApi.email.sendEmailChangeInstructions({
      updateMemberRequestDto: { userId, email: faker.internet.email() },
    });
    expect(status).toBe(200);

    await expectActionRecorded(
      () =>
        ownerApi.auditTrail.getAuditEventsByFilter({
          action: MessageAction.UserSentEmailChangeInstructions,
        }),
      MessageAction.UserSentEmailChangeInstructions,
      userId,
    );
  });
});

/* TODO: - Need email integration to this methods to be able to test them properly
PUT /people/{userid}/email
*/
