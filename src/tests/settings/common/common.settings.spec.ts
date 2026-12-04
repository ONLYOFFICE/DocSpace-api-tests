import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { MessageAction } from "@onlyoffice/docspace-api-sdk";
import { expectActionRecorded } from "@/src/helpers/tfa";

import { DeepLinkHandlingMode, FolderType } from "@onlyoffice/docspace-api-sdk";

// getPortalHostname GET /api/2.0/settings/machine — returns 403 for all roles including Owner,
// both in cloud and on-premise. Likely a deprecated or internal-only endpoint.

// closeAdminHelper PUT /api/2.0/settings/closeadminhelper — not available in cloud,
// returns 415 "Not available" for all roles including Owner.
// This is an on-premise only feature for dismissing the admin setup helper notification.

// completeWizard PUT /api/2.0/settings/wizard/complete — not available in cloud,
// on-premise only feature for completing the initial setup wizard after first installation.

test.describe("POST /api/2.0/settings/deeplink - Configure deep link settings", () => {
  test("POST /api/2.0/settings/deeplink - Owner configures deep link (Web mode)", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.configureDeepLink({
        deepLinkConfigurationRequestDto: {
          deepLinkSettings: { handlingMode: DeepLinkHandlingMode.Web },
        },
      });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response?.handlingMode).toBe(DeepLinkHandlingMode.Web);
    expect(
      !isNaN(
        new Date(data.response?.lastModified as unknown as string).getTime(),
      ),
    ).toBe(true);
  });

  test("POST /api/2.0/settings/deeplink - Owner configures deep link (ProvideChoice mode)", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.configureDeepLink({
        deepLinkConfigurationRequestDto: {
          deepLinkSettings: {
            handlingMode: DeepLinkHandlingMode.ProvideChoice,
          },
        },
      });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response?.handlingMode).toBe(
      DeepLinkHandlingMode.ProvideChoice,
    );
  });

  test("POST /api/2.0/settings/deeplink - DocSpaceAdmin configures deep link", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.configureDeepLink({
      deepLinkConfigurationRequestDto: {
        deepLinkSettings: { handlingMode: DeepLinkHandlingMode.App },
      },
    });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response?.handlingMode).toBe(DeepLinkHandlingMode.App);
  });
});

test.describe("PUT /api/2.0/settings/colortheme - Save portal color theme", () => {
  test("PUT /api/2.0/settings/colortheme - Owner saves portal color theme", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.savePortalColorTheme({
        customColorThemesSettingsRequestDto: {
          theme: {
            name: "Test Theme",
            main: { accent: "#0F4071", buttons: "#5299E0" },
            text: { accent: "#FFFFFF", buttons: "#FFFFFF" },
          },
        },
      });
    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.length).toBeGreaterThan(0);
    expect(typeof data.response?.selected).toBe("number");
    expect(typeof data.response?.limit).toBe("number");
  });

  test("PUT /api/2.0/settings/colortheme - DocSpaceAdmin saves portal color theme", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.savePortalColorTheme(
      {
        customColorThemesSettingsRequestDto: {
          theme: {
            name: "Admin Theme",
            main: { accent: "#333333", buttons: "#666666" },
            text: { accent: "#FFFFFF", buttons: "#FFFFFF" },
          },
        },
      },
    );

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.length).toBeGreaterThan(0);
    expect(typeof data.response?.selected).toBe("number");
  });
});

test.describe("GET /api/2.0/settings/ai-access - Get tenant AI access settings", () => {
  test("GET /api/2.0/settings/ai-access - Owner gets AI access settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getTenantAiAccessSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.enabled).toBe("boolean");
    expect(
      !isNaN(
        new Date(data.response?.lastModified as unknown as string).getTime(),
      ),
    ).toBe(true);
  });

  test("GET /api/2.0/settings/ai-access - DocSpaceAdmin gets AI access settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } =
      await adminApi.commonSettings.getTenantAiAccessSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.enabled).toBe("boolean");
  });

  test("GET /api/2.0/settings/ai-access - RoomAdmin gets AI access settings", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } =
      await roomAdminApi.commonSettings.getTenantAiAccessSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.enabled).toBe("boolean");
  });

  test("GET /api/2.0/settings/ai-access - User gets AI access settings", async ({
    apiSdk,
  }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } =
      await userApi.commonSettings.getTenantAiAccessSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.enabled).toBe("boolean");
  });

  test("GET /api/2.0/settings/ai-access - Guest gets AI access settings", async ({
    apiSdk,
  }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } =
      await guestApi.commonSettings.getTenantAiAccessSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.enabled).toBe("boolean");
  });
});

test.describe("GET /api/2.0/settings/socket - Get socket settings", () => {
  test("GET /api/2.0/settings/socket - Owner gets socket settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getSocketSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
  });

  test("GET /api/2.0/settings/socket - DocSpaceAdmin gets socket settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.getSocketSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
  });

  test("GET /api/2.0/settings/socket - RoomAdmin gets socket settings", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } =
      await roomAdminApi.commonSettings.getSocketSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
  });

  test("GET /api/2.0/settings/socket - User gets socket settings", async ({
    apiSdk,
  }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.commonSettings.getSocketSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
  });

  test("GET /api/2.0/settings/socket - Guest gets socket settings", async ({
    apiSdk,
  }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } = await guestApi.commonSettings.getSocketSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
  });
});

test.describe("GET /api/2.0/settings/logo - Get portal logo", () => {
  test("GET /api/2.0/settings/logo - Owner gets portal logo", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getPortalLogo();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response).toBe("string");
  });

  test("GET /api/2.0/settings/logo - DocSpaceAdmin gets portal logo", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.getPortalLogo();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response).toBe("string");
  });

  test("GET /api/2.0/settings/logo - RoomAdmin gets portal logo", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } = await roomAdminApi.commonSettings.getPortalLogo();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response).toBe("string");
  });

  test("GET /api/2.0/settings/logo - User gets portal logo", async ({
    apiSdk,
  }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.commonSettings.getPortalLogo();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response).toBe("string");
  });

  test("GET /api/2.0/settings/logo - Guest gets portal logo", async ({
    apiSdk,
  }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } = await guestApi.commonSettings.getPortalLogo();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response).toBe("string");
  });
});

test.describe("DELETE /api/2.0/settings/colortheme - Delete portal color theme", () => {
  test("DELETE /api/2.0/settings/colortheme - Owner deletes portal color theme", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data: created } =
      await ownerApi.commonSettings.savePortalColorTheme({
        customColorThemesSettingsRequestDto: {
          theme: {
            name: "Theme To Delete",
            main: { accent: "#0F4071", buttons: "#5299E0" },
            text: { accent: "#FFFFFF", buttons: "#FFFFFF" },
          },
        },
      });

    const themeId = Math.max(...created.response!.themes!.map((t) => t.id!));
    const countBefore = created.response!.themes!.length;

    const { data, status } =
      await ownerApi.commonSettings.deletePortalColorTheme({
        id: themeId,
      });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.length).toBe(countBefore - 1);
    expect(data.response?.themes!.some((t) => t.id === themeId)).toBe(false);
  });

  test("DELETE /api/2.0/settings/colortheme - DocSpaceAdmin deletes portal color theme", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data: created } =
      await ownerApi.commonSettings.savePortalColorTheme({
        customColorThemesSettingsRequestDto: {
          theme: {
            name: "Theme To Delete",
            main: { accent: "#333333", buttons: "#666666" },
            text: { accent: "#FFFFFF", buttons: "#FFFFFF" },
          },
        },
      });

    const themeId = Math.max(...created.response!.themes!.map((t) => t.id!));

    const { data, status } =
      await adminApi.commonSettings.deletePortalColorTheme({
        id: themeId,
      });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.some((t) => t.id === themeId)).toBe(false);
  });
});

test.describe("GET /api/2.0/settings/colortheme - Get portal color theme", () => {
  test("GET /api/2.0/settings/colortheme - Owner gets portal color theme", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.length).toBeGreaterThan(0);
    expect(typeof data.response?.selected).toBe("number");
    expect(typeof data.response?.limit).toBe("number");
  });

  test("GET /api/2.0/settings/colortheme - DocSpaceAdmin gets portal color theme", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } =
      await adminApi.commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(data.response?.themes!.length).toBeGreaterThan(0);
    expect(typeof data.response?.selected).toBe("number");
    expect(typeof data.response?.limit).toBe("number");
  });

  test("GET /api/2.0/settings/colortheme - RoomAdmin gets portal color theme", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } =
      await roomAdminApi.commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(typeof data.response?.selected).toBe("number");
  });

  test("GET /api/2.0/settings/colortheme - User gets portal color theme", async ({
    apiSdk,
  }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(typeof data.response?.selected).toBe("number");
  });

  test("GET /api/2.0/settings/colortheme - Guest gets portal color theme", async ({
    apiSdk,
  }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } =
      await guestApi.commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(Array.isArray(data.response?.themes)).toBe(true);
    expect(typeof data.response?.selected).toBe("number");
  });
});

test.describe("GET /api/2.0/settings/payment - Get payment settings", () => {
  test("GET /api/2.0/settings/payment - Owner gets payment settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getPaymentSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.salesEmail).toBe("string");
    expect(typeof data.response?.buyUrl).toBe("string");
    expect(typeof data.response?.standalone).toBe("boolean");
    // Default quantity cap, unless overridden by `core:payment:max-quantity`.
    expect(data.response?.max).toBe(999);
    expect(data.response?.currentLicense).toBeDefined();
    expect(typeof data.response?.currentLicense.trial).toBe("boolean");
    expect(typeof data.response?.currentLicense.dueDate).toBe("string");
  });

  test("GET /api/2.0/settings/payment - DocSpaceAdmin gets payment settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.getPaymentSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.salesEmail).toBe("string");
    expect(typeof data.response?.buyUrl).toBe("string");
    expect(typeof data.response?.standalone).toBe("boolean");
    expect(data.response?.max).toBe(999);
    expect(data.response?.currentLicense).toBeDefined();
    expect(typeof data.response?.currentLicense.trial).toBe("boolean");
    expect(typeof data.response?.currentLicense.dueDate).toBe("string");
  });
});

test.describe("GET /api/2.0/settings/deeplink - Get deep link settings", () => {
  test("GET /api/2.0/settings/deeplink - Owner gets deep link settings", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getDeepLinkSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.handlingMode).toBe("number");
  });

  test("GET /api/2.0/settings/deeplink - DocSpaceAdmin gets deep link settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } =
      await adminApi.commonSettings.getDeepLinkSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(typeof data.response?.handlingMode).toBe("number");
  });
});

test.describe("GET /api/2.0/settings/cultures - Get supported cultures", () => {
  test("GET /api/2.0/settings/cultures - Owner gets supported cultures", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data, status } =
      await ownerApi.commonSettings.getSupportedCultures();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.length).toBeGreaterThan(0);
    expect(data.count).toBeGreaterThan(0);

    // Each item should be a non-empty culture string (e.g. "en-US", "de", "fr")
    for (const culture of data.response!) {
      expect(typeof culture).toBe("string");
      expect(culture.length).toBeGreaterThan(0);
    }

    // English culture must be present
    expect(data.response).toContain("en-US");
  });

  test("GET /api/2.0/settings/cultures - DocSpace admin gets supported cultures", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } =
      await adminApi.commonSettings.getSupportedCultures();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.length).toBeGreaterThan(0);
    expect(data.count).toBeGreaterThan(0);
    expect(data.response).toContain("en-US");
  });
});

test.describe("GET /api/2.0/settings - Get portal settings", () => {
  test("GET /api/2.0/settings - Owner gets portal settings", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data, status } = await ownerApi.commonSettings.getPortalSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.culture).toBeTruthy();
    expect(data.response!.baseDomain).toBeTruthy();
    expect(data.response!.docSpace).toBe(true);
    expect(data.response!.ownerId).toBeTruthy();
    expect(typeof data.response!.cookieSettingsEnabled).toBe("boolean");
    expect(data.response!.deepLink).toBeDefined();
    expect(data.response!.version).toBeTruthy();
  });

  test("GET /api/2.0/settings - Owner gets portal settings with password hash (withpassword: true)", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data, status } = await ownerApi.commonSettings.getPortalSettings({
      withpassword: true,
    });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.passwordHash).toBeDefined();
    expect(data.response!.passwordHash!.size).toBeGreaterThan(0);
    expect(data.response!.passwordHash!.iterations).toBeGreaterThan(0);
    expect(data.response!.passwordHash!.salt).toBeTruthy();
  });

  test("GET /api/2.0/settings - DocSpace admin gets portal settings", async ({
    apiSdk,
  }) => {
    const { api: adminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "DocSpaceAdmin",
    );

    const { data, status } = await adminApi.commonSettings.getPortalSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.culture).toBeTruthy();
    expect(data.response!.baseDomain).toBeTruthy();
    expect(data.response!.docSpace).toBe(true);
    expect(data.response!.ownerId).toBeTruthy();
  });

  test("GET /api/2.0/settings - Room admin gets portal settings", async ({
    apiSdk,
  }) => {
    const { api: roomAdminApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "RoomAdmin",
    );

    const { data, status } =
      await roomAdminApi.commonSettings.getPortalSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.culture).toBeTruthy();
    expect(data.response!.baseDomain).toBeTruthy();
    expect(data.response!.docSpace).toBe(true);
  });

  test("GET /api/2.0/settings - User gets portal settings", async ({
    apiSdk,
  }) => {
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    const { data, status } = await userApi.commonSettings.getPortalSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.culture).toBeTruthy();
    expect(data.response!.baseDomain).toBeTruthy();
    expect(data.response!.docSpace).toBe(true);
  });

  test("GET /api/2.0/settings - Guest gets portal settings", async ({
    apiSdk,
  }) => {
    const { api: guestApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "Guest",
    );

    const { data, status } = await guestApi.commonSettings.getPortalSettings();

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response).toBeDefined();
    expect(data.response!.culture).toBeTruthy();
    expect(data.response!.baseDomain).toBeTruthy();
    expect(data.response!.docSpace).toBe(true);
  });
});

test.describe("PUT /api/2.0/settings/defaultfolder - Set the default folder", () => {
  test("PUT /api/2.0/settings/defaultfolder - Owner sets the rooms list as the default folder and the portal settings report it", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { data, status } = await ownerApi.commonSettings.saveDefaultFolder({
      defaultProductRequestDto: { defaultFolderType: FolderType.VirtualRooms },
    });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response!.defaultFolderType).toBe(FolderType.VirtualRooms);

    const { data: settings } =
      await ownerApi.commonSettings.getPortalSettings();
    expect(settings.response!.defaultFolderType).toBe(FolderType.VirtualRooms);

    const { data: switched } = await ownerApi.commonSettings.saveDefaultFolder({
      defaultProductRequestDto: { defaultFolderType: FolderType.Favorites },
    });
    expect(switched.response!.defaultFolderType).toBe(FolderType.Favorites);

    const { data: settingsAgain } =
      await ownerApi.commonSettings.getPortalSettings();
    expect(settingsAgain.response!.defaultFolderType).toBe(
      FolderType.Favorites,
    );
  });

  test("PUT /api/2.0/settings/defaultfolder - A User's own choice does not move the Owner's landing page", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");
    const { api: userApi } = await apiSdk.addAuthenticatedMember(
      "owner",
      "User",
    );

    await ownerApi.commonSettings.saveDefaultFolder({
      defaultProductRequestDto: { defaultFolderType: FolderType.VirtualRooms },
    });

    const { data, status } = await userApi.commonSettings.saveDefaultFolder({
      defaultProductRequestDto: { defaultFolderType: FolderType.USER },
    });

    expect(status).toBe(200);
    expect(data.statusCode).toBe(200);
    expect(data.response!.defaultFolderType).toBe(FolderType.USER);

    const { data: userSettings } =
      await userApi.commonSettings.getPortalSettings();
    expect(userSettings.response!.defaultFolderType).toBe(FolderType.USER);

    const { data: ownerSettings } =
      await ownerApi.commonSettings.getPortalSettings();
    expect(ownerSettings.response!.defaultFolderType).toBe(
      FolderType.VirtualRooms,
    );
  });
});

test.describe("GET /api/2.0/settings/invitationsettings - Get the user invitation settings", () => {
  test("Owner gets both invitation flags enabled by default", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getTenantUserInvitationSettings();

    expect(status).toBe(200);
    expect(data.response?.allowInvitingMembers).toBe(true);
    expect(data.response?.allowInvitingGuests).toBe(true);
  });

  test("Anonymous can read the invitation settings - the invitation flow itself may run before sign-in", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forAnonymous()
      .commonSettings.getTenantUserInvitationSettings();

    expect(status).toBe(200);
  });

  test("A conditional request that echoes Last-Modified is answered 304 until the settings change", async ({
    apiSdk,
  }) => {
    const token = apiSdk.tokenStore.getToken("owner");
    const url = `${apiSdk.tokenStore.portalBaseUrl}/api/2.0/settings/invitationsettings`;

    const first = await apiSdk.request.get(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(first.status()).toBe(200);
    const lastModified = first.headers()["last-modified"];
    expect(
      lastModified,
      "the response carries a Last-Modified header",
    ).toBeTruthy();

    const conditional = await apiSdk.request.get(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "If-Modified-Since": lastModified,
      },
    });
    expect(conditional.status()).toBe(304);
    expect(await conditional.text()).toBe("");

    // Reverse control: after a change the old value no longer matches.
    // Last-Modified has one-second precision, hence the pause.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const { status: updateStatus } = await apiSdk
      .forRole("owner")
      .commonSettings.updateInvitationSettings({
        tenantUserInvitationSettingsRequestDto: {
          allowInvitingMembers: true,
          allowInvitingGuests: false,
        },
      });
    expect(updateStatus).toBe(200);

    const stale = await apiSdk.request.get(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "If-Modified-Since": lastModified,
      },
    });
    expect(stale.status()).toBe(200);
    expect(stale.headers()["last-modified"]).not.toBe(lastModified);
  });
});

test.describe("PUT /api/2.0/settings/invitationsettings - Update the user invitation settings", () => {
  test("Owner disables both invitation flags, read-back confirms", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { status } = await ownerApi.commonSettings.updateInvitationSettings({
      tenantUserInvitationSettingsRequestDto: {
        allowInvitingMembers: false,
        allowInvitingGuests: false,
      },
    });
    expect(status).toBe(200);

    const { data } =
      await ownerApi.commonSettings.getTenantUserInvitationSettings();
    expect(data.response?.allowInvitingMembers).toBe(false);
    expect(data.response?.allowInvitingGuests).toBe(false);
  });

  // Documents current behavior, not a bug: omitting a field from the request
  // does NOT leave its prior value untouched - it is treated as the type
  // default (false), silently resetting it. Confirmed this is unreachable
  // through the product's own UI (checked live): the UI always sends both
  // fields with their full current state on every save, never a partial
  // payload, so this only matters to a caller hitting the API directly.
  test("Omitting a field resets it to false rather than leaving it unchanged", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    await ownerApi.commonSettings.updateInvitationSettings({
      tenantUserInvitationSettingsRequestDto: {
        allowInvitingMembers: true,
        allowInvitingGuests: true,
      },
    });

    const { data } = await ownerApi.commonSettings.updateInvitationSettings({
      tenantUserInvitationSettingsRequestDto: { allowInvitingGuests: false },
    });

    expect(data.response?.allowInvitingGuests).toBe(false);
    expect(data.response?.allowInvitingMembers).toBe(false);
  });
});

test.describe("PUT /api/2.0/settings/emailactivation - Update the email activation settings", () => {
  test("Owner dismisses their own email confirmation reminder", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.updateEmailActivationSettings({
        emailActivationSettingsRequestDto: { show: false },
      });

    expect(status).toBe(200);
    expect(data.response?.show).toBe(false);
  });
});

test.describe("PUT /api/2.0/settings/dns - Save the DNS settings", () => {
  // Confirmed live: unlike the usual SaaS-refusal gate seen elsewhere (a
  // clean 403 business-logic rejection with a full stack trace), this
  // answers 415 with no stack trace at all - the route itself appears to
  // not be registered on this SaaS build, a plain ASP.NET-level rejection
  // rather than an app-level one. Reproduced identically for Owner and
  // DocSpaceAdmin.
  test("Owner is refused - custom DNS mapping is a self-hosted-only feature", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .commonSettings.saveDnsSettings({
        dnsSettingsRequestDto: { dnsName: "custom.example.com", enable: true },
      });

    expect(status).toBe(415);
  });
});

test.describe("GET /api/2.0/settings/timezones - Get time zones", () => {
  // The SDK doc claims this needs a confirmation link bearing the Wizard or
  // Administrators claim rather than a normal session - confirmed live that
  // a normal Owner/DocSpaceAdmin session works fine too (200, full list),
  // while User/Guest are refused with a plain 403 permission check. The
  // doc's claim may describe an additional, alternate auth path (the
  // initial setup wizard, before any session exists) rather than the only
  // one - not pursued further since the normal-session path already covers
  // this for an authenticated test suite.
  test("Owner gets the full list of known time zones", async ({ apiSdk }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getTimeZones();

    expect(status).toBe(200);
    expect(data.response!.length).toBeGreaterThan(0);
    expect(data.response![0]).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        displayName: expect.any(String),
      }),
    );
  });
});

test.describe("Color theme change is recorded in the audit trail", () => {
  test("PUT /api/2.0/settings/colortheme - Selecting a color theme records a ColorThemeChanged audit event", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    // A fresh portal has built-in theme 1 selected; switch to built-in 2.
    const { data, status } = await ownerApi.commonSettings.savePortalColorTheme(
      { customColorThemesSettingsRequestDto: { selected: 2 } },
    );
    expect(status).toBe(200);
    expect(data.response!.selected).toBe(2);

    await expectActionRecorded(
      () =>
        ownerApi.auditTrail.getAuditEventsByFilter({
          action: MessageAction.ColorThemeChanged,
        }),
      MessageAction.ColorThemeChanged,
    );
  });
});

test.describe("Default start-page setting change is recorded in the audit trail", () => {
  test("PUT /api/2.0/settings/defaultfolder - Saving the default folder records a DefaultStartPageSettingsUpdated audit event", async ({
    apiSdk,
  }) => {
    const ownerApi = apiSdk.forRole("owner");

    const { status } = await ownerApi.commonSettings.saveDefaultFolder({
      defaultProductRequestDto: { defaultFolderType: FolderType.VirtualRooms },
    });
    expect(status).toBe(200);

    await expectActionRecorded(
      () =>
        ownerApi.auditTrail.getAuditEventsByFilter({
          action: MessageAction.DefaultStartPageSettingsUpdated,
        }),
      MessageAction.DefaultStartPageSettingsUpdated,
    );
  });
});

test.describe("GET /api/2.0/settings/colortheme - defaults", () => {
  test("GET /api/2.0/settings/colortheme - A fresh portal ships six built-in themes with the lowest id selected", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .commonSettings.getPortalColorTheme();

    expect(status).toBe(200);
    const themes = data.response!.themes!;
    expect(themes.length).toBe(6);
    const minId = Math.min(...themes.map((t) => t.id!));
    expect(data.response!.selected).toBe(minId);
    expect(data.response!.limit).toBeGreaterThanOrEqual(0);
  });
});
