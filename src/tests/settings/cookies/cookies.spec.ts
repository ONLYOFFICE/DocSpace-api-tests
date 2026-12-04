import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { MessageAction } from "@onlyoffice/docspace-api-sdk";
import { expectActionRecorded } from "@/src/helpers/tfa";

test.describe("GET /api/2.0/settings/cookiesettings", () => {
  test("GET /api/2.0/settings/cookiesettings - Owner gets cookie settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .cookies.getCookieSettings();

    expect(status).toBe(200);
    expect(typeof data.response?.lifeTime).toBe("number");
    expect(typeof data.response?.enabled).toBe("boolean");
  });

  test("GET /api/2.0/settings/cookiesettings - DocSpaceAdmin gets cookie settings", async ({
    apiSdk,
  }) => {
    await apiSdk.addAuthenticatedMember("owner", "DocSpaceAdmin");

    const { data, status } = await apiSdk
      .forRole("docSpaceAdmin")
      .cookies.getCookieSettings();

    expect(status).toBe(200);
    expect(typeof data.response?.lifeTime).toBe("number");
    expect(typeof data.response?.enabled).toBe("boolean");
  });
});

test.describe("PUT /api/2.0/settings/cookiesettings", () => {
  test("PUT /api/2.0/settings/cookiesettings - Owner updates cookie settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .cookies.updateCookieSettings({
        cookieSettingsRequestDto: { lifeTime: 720, enabled: true },
      });

    expect(status).toBe(200);
    expect(data.response).toBe("Settings have been successfully updated");

    // Session is invalidated after updating cookie settings — re-authenticate for fixture cleanup
    await apiSdk.authenticateOwner();
  });

  test("PUT /api/2.0/settings/cookiesettings - DocSpaceAdmin updates cookie settings", async ({
    apiSdk,
  }) => {
    await apiSdk.addAuthenticatedMember("owner", "DocSpaceAdmin");

    const { data, status } = await apiSdk
      .forRole("docSpaceAdmin")
      .cookies.updateCookieSettings({
        cookieSettingsRequestDto: { lifeTime: 720, enabled: true },
      });

    expect(status).toBe(200);
    expect(data.response).toBe("Settings have been successfully updated");

    // Owner was logged out by this operation — re-authenticate for fixture cleanup
    await apiSdk.authenticateOwner();
  });
});

test.describe("Cookie settings change is recorded in the audit trail", () => {
  test("PUT /api/2.0/settings/cookiesettings - Updating cookie settings records a CookieSettingsUpdated audit event", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .cookies.updateCookieSettings({
        cookieSettingsRequestDto: { lifeTime: 720, enabled: true },
      });
    expect(status).toBe(200);

    // The change logs the session out; re-authenticate before reading audit.
    await apiSdk.authenticateOwner();

    await expectActionRecorded(
      () =>
        apiSdk.forRole("owner").auditTrail.getAuditEventsByFilter({
          action: MessageAction.CookieSettingsUpdated,
        }),
      MessageAction.CookieSettingsUpdated,
    );
  });
});
