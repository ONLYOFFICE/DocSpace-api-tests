// Tests that check user access rights.

import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { faker } from "@faker-js/faker";
import {
  EmployeeType,
  EmployeeStatus,
  MessageAction,
} from "@onlyoffice/docspace-api-sdk";
import config from "@/config";

type UsersListItem = {
  email: string;
  displayName?: string;
  id: string;
};

test.describe("API profiling tests for access rights", () => {
  test("POST /people - Owner create User for long first and last name", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const userData = {
      password: faker.internet.password({ length: 12 }),
      email: faker.internet.email(),
      firstName: apiSdk.faker.generateString(260),
      lastName: apiSdk.faker.generateString(260),
      type: "User",
    };
    const { data, status } = await ownerApi.profiles.addMember({
      memberRequestDto: userData,
    } as any); // TODO(sdk): SDK method input type too narrow — some fields missing from DTO
    expect(status).toBe(400);
    const errors1 = (data as any).response.errors as Record<string, string[]>; // TODO(sdk): RFC 7807 validation error shape not typed in SDK
    expect(errors1.FirstName).toContain(
      "The field FirstName must be a string with a maximum length of 255.",
    );
    expect(errors1.LastName).toContain(
      "The field LastName must be a string with a maximum length of 255.",
    );
  });

  test("POST /people - Owner create User for long email", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const email = apiSdk.faker.generateEmailWithLength(260);
    const userData = {
      password: faker.internet.password({ length: 12 }),
      email,
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      type: "User",
    };
    const { data, status } = await ownerApi.profiles.addMember({
      memberRequestDto: userData,
    } as any); // TODO(sdk): SDK method input type too narrow — some fields missing from DTO

    expect(data.statusCode).toBe(400);
    expect(status).toBe(400);
    expect(
      ((data as any).response.errors as Record<string, string[]>).Email,
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field Email must be a string with a maximum length of 255.",
    );
  });

  test("POST /people - DocSpace admin creates DocSpace admin", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.profiles.addMember({
      memberRequestDto: {
        ...apiSdk.faker.generateUser(),
        type: EmployeeType.DocSpaceAdmin,
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people - Room admin creates Room admin", async ({ apiSdk }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } = await roomAdminApi.profiles.addMember({
      memberRequestDto: apiSdk.faker.generateUser() as any,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people - User creates User", async ({ apiSdk }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.profiles.addMember({
      memberRequestDto: apiSdk.faker.generateUser() as any,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people - Adding a user without authorization", async ({
    apiSdk,
  }) => {
    const anonApi = apiSdk.forAnonymous();
    const fakeUser = apiSdk.faker.generateUser();
    const { status } = await anonApi.profiles.addMember({
      memberRequestDto: {
        ...fakeUser,
        type: "User",
      },
    } as any);
    expect(status).toBe(401);
  });

  test("GET /people - User returns all users list", async ({ apiSdk }) => {
    await apiSdk.addMember("owner", "DocSpaceAdmin");
    await apiSdk.addMember("owner", "RoomAdmin");
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data, status } = await userApi.profiles.getAllProfiles();
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("GET /people - Guest returns all users list", async ({ apiSdk }) => {
    await apiSdk.addMember("owner", "DocSpaceAdmin");
    await apiSdk.addMember("owner", "RoomAdmin");
    await apiSdk.addMember("owner", "User");
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const { data, status } = await guestApi.profiles.getAllProfiles();
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("GET /people - Return all users list without authorization", async ({
    apiSdk,
  }) => {
    const anonApi = apiSdk.forAnonymous();
    const { status } = await anonApi.profiles.getAllProfiles();
    expect(status).toBe(401);
  });

  test("POST /people/invite - Owner invites guest", async ({ apiSdk }) => {
    const ownerApi = apiSdk.forRole("owner");
    const email = faker.internet.email();

    const { data, status } = await ownerApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.Guest, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - DocSpace admin invites guest", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const email = faker.internet.email();

    const { data, status } = await adminApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.Guest, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - Room admin invites guest", async ({ apiSdk }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const email = faker.internet.email();

    const { data, status } = await roomAdminApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.Guest, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - User invites guest", async ({ apiSdk }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const email = faker.internet.email();

    const { data, status } = await userApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.Guest, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - Guest invites guest", async ({ apiSdk }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const email = faker.internet.email();

    const { data, status } = await guestApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.Guest, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79500: POST /people/invite - DocSpace admin invites docspace admin", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const email = faker.internet.email();

    const { data, status } = await adminApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.DocSpaceAdmin, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - Room admin invites room admin", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const email = faker.internet.email();

    const { data, status } = await roomAdminApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.RoomAdmin, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("POST /people/invite - User invites user", async ({ apiSdk }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const email = faker.internet.email();

    const { data, status } = await userApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.User, email }],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79527: POST /people/invite - Invite user for long email", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const localPart = faker.string.alpha({ length: 260, casing: "lower" });
    const domain = faker.internet.domainName();
    const email = `${localPart}@${domain}`;
    const { data } = await ownerApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.User, email }],
      },
    });
    expect((data as any).response.status).toBe(400);
    expect(
      ((data as any).response.errors as Record<string, string[]>)?.[
        "Invitations[0].Email"
      ]?.[0],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field Email must be a string or array type with a maximum length of '255'.",
    );
  });

  test("POST /people/invite - Inviting a user without authorization", async ({
    apiSdk,
  }) => {
    const anonApi = apiSdk.forAnonymous();
    const email = faker.internet.email();
    const { status } = await anonApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.User, email }],
      },
    });
    expect(status).toBe(401);
  });

  test("PUT /people/invite - Guest resends activation emails ", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const email = faker.internet.email();
    const { data: inviteData } = await ownerApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.RoomAdmin, email }],
      },
    });
    const invitedUser = inviteData.response!.find(
      (u) => u.displayName === email,
    )!;

    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } = await guestApi.profiles.resendUserInvites({
      updateMembersRequestDto: {
        userIds: [invitedUser.id as string],
        resendAll: false,
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79545: PUT /people/invite - User resend activation emails ", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const email = faker.internet.email();

    const { data: inviteData } = await ownerApi.profiles.inviteUsers({
      inviteUsersRequestDto: {
        invitations: [{ type: EmployeeType.User, email }],
      },
    });
    const invitedUser = inviteData.response!.find(
      (u) => u.displayName === email,
    )!;
    const userData = {
      userIds: [invitedUser.id as string],
      resendAll: false,
    };

    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data, status } = await userApi.profiles.resendUserInvites({
      updateMembersRequestDto: userData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/invite - Resending activation email by unauthorized user", async ({
    apiSdk,
  }) => {
    const anonApi = apiSdk.forAnonymous();
    const { status } = await anonApi.profiles.resendUserInvites({
      updateMembersRequestDto: {
        userIds: [],
        resendAll: false,
      },
    });
    expect(status).toBe(401);
  });

  test("DELETE /people/:userIds - Owner deletes a non-deactivated guest", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "Guest");
    const userId = userData.response!.id!;
    const { data, status } = await ownerApi.profiles.deleteMember({
      userId: userId,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("The user is not suspended"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79560: DELETE /people/:userIds - Owner deletes a non-deactivated user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data, status } = await ownerApi.profiles.removeUsers({
      updateMembersRequestDto: {
        userIds: [userId],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Users are not suspended"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79560: DELETE /people/:userIds - DocSpace admin deletes a non-deactivated user", async ({
    apiSdk,
  }) => {
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const { data, status } = await adminApi.profiles.deleteMember({
      userId: userId,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("The user is not suspended"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - Room admin deletes a non-deactivated user", async ({
    apiSdk,
  }) => {
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const { data, status } = await roomAdminApi.profiles.removeUsers({
      updateMembersRequestDto: {
        userIds: [userId],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - User deletes a non-deactivated user", async ({
    apiSdk,
  }) => {
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data, status } = await userApi.profiles.removeUsers({
      updateMembersRequestDto: {
        userIds: [userId],
      },
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - DocSpace admin deletes a deactivated docspace admin", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    // Create first DocSpace admin that will be deleted
    const { data: userToDeleteData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const userIdToDelete = userToDeleteData.response!.id!;

    // Disable the first DocSpace admin
    const userDataChangeStatus = {
      userIds: [userIdToDelete],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    // Create second DocSpace admin that will perform the deletion
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.profiles.deleteMember({
      userId: userIdToDelete,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  // Spec (user-type-permissions): 403, as DELETE /people/:id. Soft status check
  // so the audit step runs; the owner's real deletion is the positive control.
  test.fail(
    "BUG 85573: PUT /people/delete - DocSpace admin cannot delete a disabled DocSpace admin and no deletion is audited",
    async ({ apiSdk }) => {
      const ownerApi = apiSdk.forRole("owner");
      const { data: targetData } = await apiSdk.addMember(
        "owner",
        "DocSpaceAdmin",
      );
      const targetId = targetData.response!.id!;
      const targetName = targetData.response!.displayName!;
      await ownerApi.userStatus.updateUserStatus({
        status: EmployeeStatus.Terminated,
        updateMembersRequestDto: { userIds: [targetId], resendAll: false },
      });
      const { api: adminApi, data: adminData } =
        await apiSdk.addAuthenticatedMember("owner", "DocSpaceAdmin");
      const adminId = adminData.response!.id!;
      const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
      const ownerId = ownerData.response!.id!;

      await test.step("DocSpace admin's batch delete of the admin is rejected", async () => {
        const { status } = await adminApi.profiles.removeUsers({
          updateMembersRequestDto: { userIds: [targetId] },
        });
        expect.soft(status, "rejected as DELETE /people/:id is").toBe(403);
        const { status: profileStatus } =
          await ownerApi.profiles.getProfileByUserId({ userId: targetId });
        expect(profileStatus, "the admin is not deleted").toBe(200);
      });

      await test.step("Owner deletes the admin for real", async () => {
        const { status } = await ownerApi.profiles.removeUsers({
          updateMembersRequestDto: { userIds: [targetId] },
        });
        expect(status).toBe(200);
      });

      const deletionsOfTarget = async () => {
        const { data } = await ownerApi.auditTrail.getLastAuditEvents();
        return (data.response ?? []).filter(
          (e) =>
            e.actionId === MessageAction.UsersDeleted &&
            ((e.target ?? []).includes(targetId) ||
              (e.action ?? "").includes(targetName)),
        );
      };

      await test.step("Only the owner's deletion is in the audit trail", async () => {
        await expect(async () => {
          const events = await deletionsOfTarget();
          expect(events.map((e) => e.userId)).toContain(ownerId);
        }).toPass({ intervals: [1000, 2000, 3000], timeout: 30_000 });

        const events = await deletionsOfTarget();
        expect(events.map((e) => e.userId)).not.toContain(adminId);
      });
    },
  );

  test("DELETE /people/:userIds - Room admin deletes a deactivated room admin", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    // Create first Room admin that will be deleted
    const { data: userToDeleteData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const userIdToDelete = userToDeleteData.response!.id!;

    // Disable the first Room admin
    const userDataChangeStatus = {
      userIds: [userIdToDelete],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    // Create second Room admin that will perform the deletion
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    // Delete the disabled Room admin
    const userDataDeleteUser = {
      userIds: [userIdToDelete],
    };

    const { data, status } = await roomAdminApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - User deletes a deactivated user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    // Create first User that will be deleted
    const { data: userToDeleteData } = await apiSdk.addMember("owner", "User");
    const userIdToDelete = userToDeleteData.response!.id!;

    // Disable the first User
    const userDataChangeStatus = {
      userIds: [userIdToDelete],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    // Create second User that will perform the deletion
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    // Delete the disabled User
    const userDataDeleteUser = {
      userIds: [userIdToDelete],
    };

    const { data, status } = await userApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - Room admin deletes a deactivated user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    // Create first user that will be deleted
    const { data: userToDeleteData } = await apiSdk.addMember("owner", "User");
    const userIdToDelete = userToDeleteData.response!.id!;

    // Disable the first user
    const userDataChangeStatus = {
      userIds: [userIdToDelete],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    // Create second Room admin that will perform the deletion
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    // Delete the disabled user
    const userDataDeleteUser = {
      userIds: [userIdToDelete],
    };

    const { data, status } = await roomAdminApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - Deleting a non-existent user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "RoomAdmin");
    const userId = userData.response!.id!;

    const userDataChangeStatus = {
      userIds: [userId],
      resendAll: false,
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });
    await ownerApi.profiles.deleteMember({ userId: userId });
    const { data, status } = await ownerApi.profiles.deleteMember({
      userId: userId,
    });
    expect(status).toBe(404);
    expect(data.statusCode).toBe(404);
    expect((data as any).error.message).toContain(
      "The user could not be found",
    ); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("DELETE /people/:userIds - Deleting a user without authorization", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const anonApi = apiSdk.forAnonymous();
    // Create first user that will be deleted
    const { data: userToDeleteData } = await apiSdk.addMember("owner", "User");
    const userIdToDelete = userToDeleteData.response!.id!;

    // Disable the first user
    const userDataChangeStatus = {
      userIds: [userIdToDelete],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    // Delete the disabled user
    const userDataDeleteUser = {
      userIds: [userIdToDelete],
    };

    const { status } = await anonApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });
    expect(status).toBe(401);
  });

  test("GET /people/:userId - Returns detailed information about a non-existent user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "RoomAdmin");
    const userId = userData.response!.id!;

    const userDataChangeStatus = {
      userIds: [userId],
      resendAll: false,
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    const userDataDeleteUser = {
      userIds: [userId],
    };

    await ownerApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });

    const { data, status } = await ownerApi.profiles.getProfileByUserId({
      userId: userId,
    });
    expect(status).toBe(404);
    expect(data.statusCode).toBe(404);
    expect((data as any).error.message).toContain(
      // TODO(sdk): error field not typed in SDK response wrappers
      "The user could not be found",
    );
  });

  test("GET /people/:userId - Returns detailed information of a user without authorization", async ({
    apiSdk,
  }) => {
    const anonApi = apiSdk.forAnonymous();
    const { data: userData } = await apiSdk.addMember("owner", "RoomAdmin");
    const userId = userData.response!.id!;

    const { status } = await anonApi.profiles.getProfileByUserId({
      userId: userId,
    });
    expect(status).toBe(401);
  });

  test("GET /people/:userIds - User returns detailed information of a user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const body = listData as { response: UsersListItem[] };
    const owner = body.response.find(
      (u: UsersListItem) => u.email === config.DOCSPACE_OWNER_EMAIL,
    );
    if (!owner) {
      throw new Error(
        `Owner not found with email: ${config.DOCSPACE_OWNER_EMAIL}`,
      );
    }
    const userId = owner.id;
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data, status } = await userApi.profiles.getProfileByUserId({
      userId: userId,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("GET /people/:userIds - Guest returns detailed information of a user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const body = listData as { response: UsersListItem[] };
    const owner = body.response.find(
      (u: UsersListItem) => u.email === config.DOCSPACE_OWNER_EMAIL,
    );
    if (!owner) {
      throw new Error(
        `Owner not found with email: ${config.DOCSPACE_OWNER_EMAIL}`,
      );
    }
    const userId = owner.id;
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const { data, status } = await guestApi.profiles.getProfileByUserId({
      userId: userId,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId - Updating owner profile data without authorization", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const anonApi = apiSdk.forAnonymous();
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;
    const userData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };

    const { status } = await anonApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(401);
  });

  test("PUT /people/:userId - Updating profile data non-existent user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "RoomAdmin");
    const userId = userData.response!.id!;

    const userDataChangeStatus = {
      userIds: [userId],
      resendAll: false,
    };
    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });

    const userDataDeleteUser = {
      userIds: [userId],
    };
    await ownerApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });

    const updateData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const { data, status } = await ownerApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: updateData,
    });
    expect(status).toBe(404);
    expect(data.statusCode).toBe(404);
    expect((data as any).error.message).toContain(
      // TODO(sdk): error field not typed in SDK response wrappers
      "The user could not be found",
    );
  });

  test("BUG 79724: PUT /people/:userId - DocSpace admin updating profile data owner", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;

    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const userData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const { data, status } = await adminApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId - Room admin updating profile data owner", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;

    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const userData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const { data, status } = await roomAdminApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId - User updating profile data owner", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;

    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const userData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const { data, status } = await userApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId - Guest updating profile data owner", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;

    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const userData = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
    };
    const { data, status } = await guestApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId - Updating owner profile data with incorrect name", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: listData } = await ownerApi.profiles.getAllProfiles();
    const listBody = listData as { response: UsersListItem[] };
    const userId = listBody.response[0].id;
    const incorrectName = faker.number.int({ min: 1, max: 10 });
    const userData = {
      firstName: incorrectName.toString(),
      lastName: faker.person.lastName(),
    };

    const { data, status } = await ownerApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect(status).toBe(400);
    expect(data.statusCode).toBe(400);
    expect((data as any).error.message).toContain(
      // TODO(sdk): error field not typed in SDK response wrappers
      "Incorrect firstname or lastname",
    );
  });

  test("PUT /people/:userId - Updating user profile data with incorrect data", async ({
    apiSdk,
  }) => {
    const { data: memberData, api: userApi } =
      await apiSdk.addAuthenticatedMember("owner", "User");
    const userId = memberData.response!.id!;

    const userData = {
      firstName: apiSdk.faker.generateString(260),
      lastName: apiSdk.faker.generateString(260),
    };

    const { data } = await userApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect((data as any).response.status).toBe(400);
    expect(
      ((data as any).response.errors as Record<string, string[]>)[
        "UpdateMember.FirstName"
      ],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field FirstName must be a string with a maximum length of 255.",
    );
    expect(
      ((data as any).response.errors as Record<string, string[]>)[
        "UpdateMember.LastName"
      ],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field LastName must be a string with a maximum length of 255.",
    );
  });

  test("PUT /people/:userId - Updating guest profile data with incorrect data", async ({
    apiSdk,
  }) => {
    const { data: memberData, api: guestApi } =
      await apiSdk.addAuthenticatedMember("owner", "Guest");
    const userId = memberData.response!.id!;

    const userData = {
      firstName: apiSdk.faker.generateString(260),
      lastName: apiSdk.faker.generateString(260),
    };

    const { data } = await guestApi.profiles.updateMember({
      userId: userId,
      updateMemberRequestDto: userData,
    });
    expect((data as any).response.status).toBe(400);
    expect(
      ((data as any).response.errors as Record<string, string[]>)[
        "UpdateMember.FirstName"
      ],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field FirstName must be a string with a maximum length of 255.",
    );
    expect(
      ((data as any).response.errors as Record<string, string[]>)[
        "UpdateMember.LastName"
      ],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field LastName must be a string with a maximum length of 255.",
    );
  });

  test("GET /people/email?email= - Receives information about another user via email without authorization.", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const anonApi = apiSdk.forAnonymous();
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerEmail = ownerData.response!.email!;

    const { status } = await anonApi.profiles.getProfileByEmail({
      email: ownerEmail,
    });
    expect(status).toBe(401);
  });

  test("GET /people/email?email= - Receives information about another user via email with a non-existent user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: userData } = await apiSdk.addMember("owner", "RoomAdmin");
    const userId = userData.response!.id!;
    const docSpaceEmail = userData.response!.email!;

    const userDataChangeStatus = {
      userIds: [userId],
      resendAll: false,
    };

    const userDataDeleteUser = {
      userIds: [userId],
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: userDataChangeStatus,
    });
    await ownerApi.profiles.removeUsers({
      updateMembersRequestDto: userDataDeleteUser,
    });
    const { data, status } = await ownerApi.profiles.getProfileByEmail({
      email: docSpaceEmail,
    });
    expect(status).toBe(404);
    expect(data.statusCode).toBe(404);
    expect((data as any).error.message).toContain(
      "The user could not be found",
    ); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("GET /people/email?email= - User receives information about another user via email.", async ({
    apiSdk,
  }) => {
    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminEmail = roomAdminData.response!.email!;
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.profiles.getProfileByEmail({
      email: roomAdminEmail,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("GET /people/email?email= - Guest receives information about another user via email.", async ({
    apiSdk,
  }) => {
    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminEmail = roomAdminData.response!.email!;

    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } = await guestApi.profiles.getProfileByEmail({
      email: roomAdminEmail,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79876: PUT /people/delete - Owner delete non-deactivated users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const usersRequestData = {
      userIds: [docSpaceAdminId, roomAdminId],
      resendAll: false,
    };
    const { data, status } = await ownerApi.profiles.removeUsers({
      updateMembersRequestDto: usersRequestData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toBe("Users are not suspended"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/delete - Room admin removes deactivated users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: user1Data } = await apiSdk.addMember("owner", "User");
    const user1Id = user1Data.response!.id!;

    const { data: user2Data } = await apiSdk.addMember("owner", "User");
    const user2Id = user2Data.response!.id!;

    const usersRequestData = {
      userIds: [user1Id, user2Id],
      resendAll: false,
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: usersRequestData,
    });
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const { data, status } = await roomAdminApi.profiles.removeUsers({
      updateMembersRequestDto: usersRequestData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/delete - User removes deactivated users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: user1Data } = await apiSdk.addMember("owner", "User");
    const user1Id = user1Data.response!.id!;

    const { data: user2Data } = await apiSdk.addMember("owner", "User");
    const user2Id = user2Data.response!.id!;

    const usersRequestData = {
      userIds: [user1Id, user2Id],
      resendAll: false,
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: usersRequestData,
    });
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data, status } = await userApi.profiles.removeUsers({
      updateMembersRequestDto: usersRequestData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/delete - Guest removes deactivated users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: user1Data } = await apiSdk.addMember("owner", "User");
    const user1Id = user1Data.response!.id!;

    const { data: user2Data } = await apiSdk.addMember("owner", "User");
    const user2Id = user2Data.response!.id!;

    const usersRequestData = {
      userIds: [user1Id, user2Id],
      resendAll: false,
    };

    await ownerApi.userStatus.updateUserStatus({
      status: EmployeeStatus.Terminated,
      updateMembersRequestDto: usersRequestData,
    });
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const { data, status } = await guestApi.profiles.removeUsers({
      updateMembersRequestDto: usersRequestData,
    });
    expect(status).toBe(403);
    expect(data.statusCode).toBe(403);
    expect((data as any).error.message).toContain("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId/culture - Update a culture code of himself without authorization", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const anonApi = apiSdk.forAnonymous();
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const { status } = await anonApi.profiles.updateMemberCulture({
      userId: ownerId,
      updateMemberCultureRequest: {
        cultureName: "es",
      },
    });
    expect(status).toBe(401);
  });

  test("BUG 65478: PUT /people/:userId/culture - Owner update a culture code another's users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data: guestData } = await apiSdk.addMember("owner", "Guest");
    const guestId = guestData.response!.id!;

    const { data: docSpaceAdminResponse, status } =
      await ownerApi.profiles.updateMemberCulture({
        userId: docSpaceAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(status).toBe(403);
    expect(docSpaceAdminResponse.statusCode).toBe(403);
    expect((docSpaceAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: roomAdminResponse, status: roomAdminResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: roomAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(roomAdminResponseStatus).toBe(403);
    expect(roomAdminResponse.statusCode).toBe(403);
    expect((roomAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: userResponse, status: userResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: userId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(userResponseStatus).toBe(403);
    expect(userResponse.statusCode).toBe(403);
    expect((userResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: guestResponse, status: guestResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: guestId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(guestResponseStatus).toBe(403);
    expect(guestResponse.statusCode).toBe(403);
    expect((guestResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 65478: PUT /people/:userId/culture - DocSpace admin update a culture code another's users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data: guestData } = await apiSdk.addMember("owner", "Guest");
    const guestId = guestData.response!.id!;

    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const { data: ownerResponse, status } =
      await adminApi.profiles.updateMemberCulture({
        userId: ownerId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(status).toBe(403);
    expect(ownerResponse.statusCode).toBe(403);
    expect((ownerResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: roomAdminResponse, status: roomAdminResponseStatus } =
      await adminApi.profiles.updateMemberCulture({
        userId: roomAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(roomAdminResponseStatus).toBe(403);
    expect(roomAdminResponse.statusCode).toBe(403);
    expect((roomAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: userResponse, status: userResponseStatus } =
      await adminApi.profiles.updateMemberCulture({
        userId: userId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(userResponseStatus).toBe(403);
    expect(userResponse.statusCode).toBe(403);
    expect((userResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: guestResponse, status: guestResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: guestId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(guestResponseStatus).toBe(403);
    expect(guestResponse.statusCode).toBe(403);
    expect((guestResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 65478: PUT /people/:userId/culture - Room admin update a culture code another's users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data: guestData } = await apiSdk.addMember("owner", "Guest");
    const guestId = guestData.response!.id!;

    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );
    const { data: ownerResponse, status } =
      await roomAdminApi.profiles.updateMemberCulture({
        userId: ownerId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(status).toBe(403);
    expect(ownerResponse.statusCode).toBe(403);
    expect((ownerResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: docSpaceAdminResponse, status: docSpaceAdminResponseStatus } =
      await roomAdminApi.profiles.updateMemberCulture({
        userId: docSpaceAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(docSpaceAdminResponseStatus).toBe(403);
    expect(docSpaceAdminResponse.statusCode).toBe(403);
    expect((docSpaceAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: userResponse, status: userResponseStatus } =
      await roomAdminApi.profiles.updateMemberCulture({
        userId: userId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(userResponseStatus).toBe(403);
    expect(userResponse.statusCode).toBe(403);
    expect((userResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: guestResponse, status: guestResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: guestId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(guestResponseStatus).toBe(403);
    expect(guestResponse.statusCode).toBe(403);
    expect((guestResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 65478: PUT /people/:userId/culture - User update a culture code another's users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data: guestData } = await apiSdk.addMember("owner", "Guest");
    const guestId = guestData.response!.id!;

    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );
    const { data: ownerResponse, status } =
      await userApi.profiles.updateMemberCulture({
        userId: ownerId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(status).toBe(403);
    expect(ownerResponse.statusCode).toBe(403);
    expect((ownerResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: docSpaceAdminResponse, status: docSpaceAdminResponseStatus } =
      await userApi.profiles.updateMemberCulture({
        userId: docSpaceAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(docSpaceAdminResponseStatus).toBe(403);
    expect(docSpaceAdminResponse.statusCode).toBe(403);
    expect((docSpaceAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: roomAdminResponse, status: roomAdminResponseStatus } =
      await userApi.profiles.updateMemberCulture({
        userId: roomAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(roomAdminResponseStatus).toBe(403);
    expect(roomAdminResponse.statusCode).toBe(403);
    expect((roomAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: guestResponse, status: guestResponseStatus } =
      await ownerApi.profiles.updateMemberCulture({
        userId: guestId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(guestResponseStatus).toBe(403);
    expect(guestResponse.statusCode).toBe(403);
    expect((guestResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId/culture - Guest update a culture code another's users", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;

    const { data: docSpaceAdminData } = await apiSdk.addMember(
      "owner",
      "DocSpaceAdmin",
    );
    const docSpaceAdminId = docSpaceAdminData.response!.id!;

    const { data: roomAdminData } = await apiSdk.addMember(
      "owner",
      "RoomAdmin",
    );
    const roomAdminId = roomAdminData.response!.id!;

    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );
    const { data: ownerResponse, status } =
      await guestApi.profiles.updateMemberCulture({
        userId: ownerId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(status).toBe(403);
    expect(ownerResponse.statusCode).toBe(403);
    expect((ownerResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: docSpaceAdminResponse, status: docSpaceAdminResponseStatus } =
      await guestApi.profiles.updateMemberCulture({
        userId: docSpaceAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(docSpaceAdminResponseStatus).toBe(403);
    expect(docSpaceAdminResponse.statusCode).toBe(403);
    expect((docSpaceAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: roomAdminResponse, status: roomAdminResponseStatus } =
      await guestApi.profiles.updateMemberCulture({
        userId: roomAdminId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(roomAdminResponseStatus).toBe(403);
    expect(roomAdminResponse.statusCode).toBe(403);
    expect((roomAdminResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers

    const { data: userResponse, status: userResponseStatus } =
      await guestApi.profiles.updateMemberCulture({
        userId: userId,
        updateMemberCultureRequest: {
          cultureName: "es",
        },
      });
    expect(userResponseStatus).toBe(403);
    expect(userResponse.statusCode).toBe(403);
    expect((userResponse as any).error.message).toBe("Access denied"); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("PUT /people/:userId/culture - Owner update a culture code of non-existent user", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const userId = faker.string.uuid();
    const { data, status } = await ownerApi.profiles.updateMemberCulture({
      userId: userId,
      updateMemberCultureRequest: {
        cultureName: "es",
      },
    });
    expect(status).toBe(404);
    expect(data.statusCode).toBe(404);
    expect((data as any).error.message).toContain(
      "The user could not be found",
    ); // TODO(sdk): error field not typed in SDK response wrappers
  });

  test("BUG 79918: PUT /people/:userId/culture - Update culture code with long string", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { data: ownerData } = await ownerApi.profiles.getSelfProfile();
    const ownerId = ownerData.response!.id!;
    const longString = apiSdk.faker.generateString(260);

    const { data } = await ownerApi.profiles.updateMemberCulture({
      userId: ownerId,
      updateMemberCultureRequest: {
        cultureName: longString,
      },
    });
    expect((data as any).response.status).toBe(400);
    expect(
      ((data as any).response.errors as Record<string, string[]>)[
        "Culture.CultureName"
      ][0],
    ).toContain(
      // TODO(sdk): RFC 7807 validation error shape not typed in SDK
      "The field CultureName must be a string with a maximum length of 85.",
    );
  });
});

test.describe("PUT /people/delete - input validation", () => {
  test("BUG 80048: PUT /people/delete - returns 500 when body uses 'userId' instead of 'userIds'", async ({
    apiSdk,
  }) => {
    const { data: userData } = await apiSdk.addMember("owner", "User");
    const userId = userData.response!.id!;

    const { data, status } = await apiSdk
      .forRole("owner")
      .profiles.removeUsers({
        updateMembersRequestDto: { userId: [userId] } as any,
      });

    expect(status).toBe(400);
    expect((data as any).error.message).toContain(
      "Value cannot be null. (Parameter 'inDto?.UserIds')",
    );
  });
});

// Security tests: CWE-918 SSRF via files parameter in POST /api/2.0/people.
// The files field accepts an avatar photo URL. The server validates URLs against
// a blacklist and pins the resolved IP to prevent DNS rebinding attacks.
test.describe("POST /api/2.0/people - files parameter SSRF", () => {
  test("BUG 81491: POST /api/2.0/people - Server rejects link-local URL in files parameter (SSRF protection)", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk.forRole("owner").profiles.addMember({
      memberRequestDto: {
        ...apiSdk.faker.generateUser(),
        files: "http://169.254.169.254/",
      },
    } as any);

    expect(status).toBe(403);
    expect((data as any).error.message).toContain("Access denied");
  });
});

test.describe("POST /api/2.0/people - invitation link validation", () => {
  // The link is checked before anything is created.
  test("POST /people - An invalid invitation-link key is refused with 403", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk.forRole("owner").profiles.addMember({
      memberRequestDto: {
        ...apiSdk.faker.generateUser(),
        fromInviteLink: true,
        key: "invalid-confirm-key-00000000-0000-0000-0000-000000000000",
      },
    } as any);

    expect(status).toBe(403);
    expect((data as any).error.message).toContain("Access denied");
  });
});
