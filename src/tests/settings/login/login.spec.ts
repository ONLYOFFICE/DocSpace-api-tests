import { expect } from "@playwright/test";
import { MessageAction } from "@onlyoffice/docspace-api-sdk";
import { test } from "@/src/fixtures/index";
import { expectActionRecorded } from "@/src/helpers/tfa";
import config from "@/config";

test.describe("GET /api/2.0/settings/security/loginsettings - Get login settings", () => {
  test("GET /api/2.0/settings/security/loginsettings - Owner gets login settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data, status } = await ownerApi.loginSettings.getLoginSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.attemptCount).toBe(5);
    expect(data.response!.blockTime).toBe(60);
    expect(data.response!.checkPeriod).toBe(60);
    expect(data.response!.isDefault).toBe(true);
  });

  test("GET /api/2.0/settings/security/loginsettings - DocSpaceAdmin gets login settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.loginSettings.getLoginSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.attemptCount).toBe(5);
    expect(data.response!.blockTime).toBe(60);
    expect(data.response!.checkPeriod).toBe(60);
    expect(data.response!.isDefault).toBe(true);
  });
});

test.describe("PUT /api/2.0/settings/security/loginsettings - Update login settings", () => {
  test("PUT /api/2.0/settings/security/loginsettings - Owner updates login settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const customSettings = { attemptCount: 3, blockTime: 15, checkPeriod: 60 };

    await test.step("PUT loginsettings - update with custom values", async () => {
      const { data, status } = await ownerApi.loginSettings.updateLoginSettings(
        {
          loginSettingsRequestDto: customSettings,
        },
      );

      expect(status).toBe(200);
      expect(data.statusCode).toBe(200);
      expect(data.response).toBeDefined();
      expect(data.response!.attemptCount).toBe(customSettings.attemptCount);
      expect(data.response!.blockTime).toBe(customSettings.blockTime);
      expect(data.response!.checkPeriod).toBe(customSettings.checkPeriod);
      expect(data.response!.isDefault).toBe(false);
    });

    await test.step("GET loginsettings - verify custom values were saved", async () => {
      const { data, status } = await ownerApi.loginSettings.getLoginSettings();

      expect(status).toBe(200);
      expect(data.response!.attemptCount).toBe(customSettings.attemptCount);
      expect(data.response!.blockTime).toBe(customSettings.blockTime);
      expect(data.response!.checkPeriod).toBe(customSettings.checkPeriod);
      expect(data.response!.isDefault).toBe(false);
    });

    await test.step("DELETE loginsettings - cleanup: restore default settings", async () => {
      const { status } = await ownerApi.loginSettings.setDefaultLoginSettings();

      expect(status).toBe(200);
    });
  });

  test("PUT /api/2.0/settings/security/loginsettings - DocSpaceAdmin updates login settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );
    const customSettings = { attemptCount: 7, blockTime: 20, checkPeriod: 120 };

    await test.step("PUT loginsettings - update with custom values", async () => {
      const { data, status } = await adminApi.loginSettings.updateLoginSettings(
        {
          loginSettingsRequestDto: customSettings,
        },
      );

      expect(status).toBe(200);
      expect(data.statusCode).toBe(200);
      expect(data.response).toBeDefined();
      expect(data.response!.attemptCount).toBe(customSettings.attemptCount);
      expect(data.response!.blockTime).toBe(customSettings.blockTime);
      expect(data.response!.checkPeriod).toBe(customSettings.checkPeriod);
      expect(data.response!.isDefault).toBe(false);
    });

    await test.step("GET loginsettings - verify custom values were saved", async () => {
      const { data, status } = await adminApi.loginSettings.getLoginSettings();

      expect(status).toBe(200);
      expect(data.response!.attemptCount).toBe(customSettings.attemptCount);
      expect(data.response!.blockTime).toBe(customSettings.blockTime);
      expect(data.response!.checkPeriod).toBe(customSettings.checkPeriod);
    });

    await test.step("DELETE loginsettings - cleanup: restore default settings", async () => {
      const { status } = await ownerApi.loginSettings.setDefaultLoginSettings();

      expect(status).toBe(200);
    });
  });
});

test.describe("POST /api/2.0/authentication - Login lockout after too many failed attempts", () => {
  test("A user is locked out of a correct login after exhausting attemptCount, but other accounts on the same portal are unaffected", async ({
    apiSdk,
  }) => {
    const { data: settings } = await apiSdk
      .forRole("owner")
      .loginSettings.getLoginSettings();
    const attemptCount = settings.response!.attemptCount;

    const { userData } = await apiSdk.addMember("owner", "User");

    await test.step("exhaust the attempt count with wrong passwords", async () => {
      for (let i = 0; i < attemptCount; i++) {
        const { status } = await apiSdk
          .forAnonymous()
          .authentication.authenticateMe({
            authRequestDto: {
              userName: userData.email,
              password: "definitely-wrong-password",
            },
          });
        expect(status).toBe(401);
      }
    });

    await test.step("even the correct password is now rejected as locked out", async () => {
      const { data, status } = await apiSdk
        .forAnonymous()
        .authentication.authenticateMe({
          authRequestDto: {
            userName: userData.email,
            password: userData.password,
          },
        });

      expect(status).toBe(403);
      expect((data as any).error?.message).toBe(
        "Too many login attempts. Please try again later",
      );
    });

    await test.step("an unrelated account on the same portal can still log in normally", async () => {
      const { status } = await apiSdk
        .forRole("owner")
        .authentication.authenticateMe({
          authRequestDto: {
            userName: config.DOCSPACE_OWNER_EMAIL,
            password: config.DOCSPACE_OWNER_PASSWORD,
          },
        });

      expect(status).toBe(200);
    });

    await test.step("the lockout is recorded in login history as LoginFailBruteForce", async () => {
      await expectActionRecorded(
        () =>
          apiSdk.forRole("owner").loginHistory.getLoginEventsByFilter({
            action: MessageAction.LoginFailBruteForce,
          }),
        MessageAction.LoginFailBruteForce,
      );
    });
  });
});

test.describe("DELETE /api/2.0/settings/security/loginsettings - Restore default login settings", () => {
  test("DELETE /api/2.0/settings/security/loginsettings - Owner restores default login settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    await test.step("PUT loginsettings - change settings from default", async () => {
      const { status } = await ownerApi.loginSettings.updateLoginSettings({
        loginSettingsRequestDto: {
          attemptCount: 3,
          blockTime: 5,
          checkPeriod: 30,
        },
      });

      expect(status).toBe(200);
    });

    await test.step("GET loginsettings - verify settings are not default", async () => {
      const { data } = await ownerApi.loginSettings.getLoginSettings();

      expect(data.response!.isDefault).toBe(false);
    });

    await test.step("DELETE loginsettings - restore default settings", async () => {
      const { data, status } =
        await ownerApi.loginSettings.setDefaultLoginSettings();

      expect(status).toBe(200);
      expect(data.statusCode).toBe(200);
      expect(data.response).toBeDefined();
      expect(data.response!.attemptCount).toBe(5);
      expect(data.response!.blockTime).toBe(60);
      expect(data.response!.checkPeriod).toBe(60);
      expect(data.response!.isDefault).toBe(true);
    });

    await test.step("GET loginsettings - verify settings are now default", async () => {
      const { data, status } = await ownerApi.loginSettings.getLoginSettings();

      expect(status).toBe(200);
      expect(data.response!.attemptCount).toBe(5);
      expect(data.response!.blockTime).toBe(60);
      expect(data.response!.checkPeriod).toBe(60);
      expect(data.response!.isDefault).toBe(true);
    });
  });

  test("DELETE /api/2.0/settings/security/loginsettings - DocSpaceAdmin restores default login settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    await test.step("PUT loginsettings - change settings from default", async () => {
      const { status } = await adminApi.loginSettings.updateLoginSettings({
        loginSettingsRequestDto: {
          attemptCount: 4,
          blockTime: 8,
          checkPeriod: 45,
        },
      });

      expect(status).toBe(200);
    });

    await test.step("DELETE loginsettings - restore default settings", async () => {
      const { data, status } =
        await adminApi.loginSettings.setDefaultLoginSettings();

      expect(status).toBe(200);
      expect(data.statusCode).toBe(200);
      expect(data.response).toBeDefined();
      expect(data.response!.attemptCount).toBe(5);
      expect(data.response!.blockTime).toBe(60);
      expect(data.response!.checkPeriod).toBe(60);
      expect(data.response!.isDefault).toBe(true);
    });

    await test.step("GET loginsettings - verify settings are now default", async () => {
      const { data, status } = await ownerApi.loginSettings.getLoginSettings();

      expect(status).toBe(200);
      expect(data.response!.attemptCount).toBe(5);
      expect(data.response!.blockTime).toBe(60);
      expect(data.response!.checkPeriod).toBe(60);
      expect(data.response!.isDefault).toBe(true);
    });
  });
});

test.describe("Login settings change is recorded in the audit trail", () => {
  test("PUT /api/2.0/settings/security/loginsettings - Updating login settings records a LoginSettingsUpdated audit event", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { status } = await ownerApi.loginSettings.updateLoginSettings({
      loginSettingsRequestDto: {
        attemptCount: 3,
        blockTime: 15,
        checkPeriod: 60,
      },
    });
    expect(status).toBe(200);

    await expectActionRecorded(
      () =>
        ownerApi.auditTrail.getAuditEventsByFilter({
          action: MessageAction.LoginSettingsUpdated,
        }),
      MessageAction.LoginSettingsUpdated,
    );
  });
});
