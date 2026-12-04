import { expect } from "@playwright/test";
import { test } from "@/src/fixtures/index";
import { MessageAction } from "@onlyoffice/docspace-api-sdk";

// Rebranding/white-label settings. Two gates sit in front of the mutating
// calls, confirmed live and distinct from each other:
// - a payment gate ("pricing plan does not support this option", 402) on the
//   four whitelabel/logo(s) save calls, driven by GET /settings/enablewhitelabel
//   (false on this test environment - no branding in the plan);
// - a server-installation gate ("Access denied", 403, via
//   DemandAccessSpacePermissionAsync) on the four rebranding/company+additional
//   save/delete calls, which this SaaS test environment never satisfies
//   regardless of plan - the docs call it out explicitly ("on a SaaS portal
//   the call is refused").
// The restore operations (logos/logotext) are gated by neither and succeed
// here as Owner.
//
// Confirmed live: `paymentsApi.setupPayment()` (the same helper AI tests use
// to unlock their own paid features) also flips this portal's plan to one
// that includes branding - `GET /settings/enablewhitelabel` goes from false
// to true, and the three payment-gated save calls succeed. The SaaS
// space-access gate above is independent of this and stays refused either
// way, confirmed live too.

test.describe("GET /api/2.0/settings/enablewhitelabel", () => {
  test("Owner checks whether branding is available", async ({ apiSdk }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getEnableWhitelabel();

    expect(status).toBe(200);
    // Reflects this portal's plan, not a portal-independent constant - false
    // here because the test plan does not include branding (see note above).
    expect(data.response).toBe(false);
  });
});

test.describe("GET /api/2.0/settings/rebranding/company - Get company white label settings", () => {
  test("Owner gets the built-in ONLYOFFICE company details", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getCompanyWhiteLabelSettings();

    expect(status).toBe(200);
    expect(data.response).toEqual(
      expect.objectContaining({
        companyName: "Ascensio System SIA",
        site: "https://www.onlyoffice.com",
        isLicensor: true,
        isDefault: true,
      }),
    );
  });
});

test.describe("GET /api/2.0/settings/rebranding/additional - Get additional white label settings", () => {
  test("Owner gets the built-in resource flags, all enabled by default", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getAdditionalWhiteLabelSettings();

    expect(status).toBe(200);
    expect(data.response).toEqual(
      expect.objectContaining({
        startDocsEnabled: true,
        helpCenterEnabled: true,
        feedbackAndSupportEnabled: true,
        userForumEnabled: true,
        videoGuidesEnabled: true,
        licenseAgreementsEnabled: true,
        isDefault: true,
      }),
    );
  });
});

test.describe("GET /api/2.0/settings/companywhitelabel - Get licensor data", () => {
  test("Owner gets a single-item list of the built-in ONLYOFFICE licensor", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getLicensorData();

    expect(status).toBe(200);
    expect(data.response).toHaveLength(1);
    expect(data.response![0]).toEqual(
      expect.objectContaining({
        companyName: "Ascensio System SIA",
        IsLicensor: true,
      }),
    );
  });
});

test.describe("GET /api/2.0/settings/whitelabel/logos - Get white label logos", () => {
  test("Anonymous gets the default logo slots without authentication", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forAnonymous()
      .rebranding.getWhiteLabelLogos();

    expect(status).toBe(200);
    // The notification slot is derived from the login-page logo and is
    // deliberately left out of this list (unlike .../logos/isdefault below).
    expect(data.response).toHaveLength(15);
    expect(data.response!.map((l) => l.name)).not.toContain("Notification");
  });

  test("Every logo slot's URL carries a ?hash cache-buster", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getWhiteLabelLogos();

    expect(status).toBe(200);
    for (const slot of data.response!) {
      const light = (slot.path as { light?: string } | undefined)?.light;
      expect(light, slot.name ?? undefined).toMatch(/\?hash=[^&]+$/);
    }
  });
});

test.describe("GET /api/2.0/settings/whitelabel/logos/isdefault - Check the default white label logos", () => {
  test("Owner sees every slot still on the built-in image, including notification", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getIsDefaultWhiteLabelLogos();

    expect(status).toBe(200);
    expect(data.response).toHaveLength(16);
    expect(data.response!.map((l) => l.name)).toContain("Notification");
    for (const slot of data.response!) {
      expect(slot.default).toBe(true);
    }
  });
});

test.describe("GET /api/2.0/settings/whitelabel/logotext - Get the white label logo text", () => {
  test("Owner gets the built-in ONLYOFFICE wordmark", async ({ apiSdk }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getWhiteLabelLogoText();

    expect(status).toBe(200);
    expect(data.response).toBe("ONLYOFFICE");
  });
});

test.describe("GET /api/2.0/settings/whitelabel/logotext/isdefault - Check the default logo text", () => {
  test("Owner sees the wordmark is still the built-in one", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.getIsDefaultWhiteLabelLogoText();

    expect(status).toBe(200);
    expect(data.response).toEqual(
      expect.objectContaining({ name: "logotext", default: true }),
    );
  });
});

test.describe("PUT /api/2.0/settings/whitelabel/logotext/restore - Restore the white label logo text", () => {
  test("Owner restores the wordmark - safe to call with nothing stored", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.restoreWhiteLabelLogoText();

    expect(status).toBe(200);
    expect(data.response).toBe(true);
  });

  test("Restoring a custom wordmark records a WhiteLabelSettingsLogoTextUpdated audit event", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");
    // Saving records the same action, so the restore must add a second event.
    const recorded = async () => {
      const { data } = await ownerApi.auditTrail.getAuditEventsByFilter({
        action: MessageAction.WhiteLabelSettingsLogoTextUpdated,
      });
      return (data.response ?? []).length;
    };

    const { status: saveStatus } =
      await ownerApi.rebranding.saveWhiteLabelLogoText({
        whiteLabelRequestDto: { logoText: "Autotest Brand" },
      });
    expect(saveStatus).toBe(200);
    await expect.poll(recorded).toBe(1);

    const { status } = await ownerApi.rebranding.restoreWhiteLabelLogoText();
    expect(status).toBe(200);
    const { data: isDefault } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogoText();
    expect((isDefault.response as { default?: boolean }).default).toBe(true);

    await expect.poll(recorded).toBe(2);
  });
});

test.describe("PUT /api/2.0/settings/whitelabel/logos/restore - Restore the white label logos", () => {
  test("Owner restores the logos - safe to call with nothing stored", async ({
    apiSdk,
  }) => {
    const { data, status } = await apiSdk
      .forRole("owner")
      .rebranding.restoreWhiteLabelLogos();

    expect(status).toBe(200);
    expect(data.response).toBe(true);
  });

  // Confirmed live: all logo slots reset together, with no way to restore
  // a single one (matches the SDK doc comment on this method).
  test("Owner restoring resets every customized slot together, not selectively", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");

    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    await ownerApi.rebranding.saveWhiteLabelSettings({
      whiteLabelRequestDto: {
        logo: [{ key: "1", value: { light: tinyPng } }],
      },
    });
    await ownerApi.rebranding.saveWhiteLabelSettings({
      whiteLabelRequestDto: {
        logo: [{ key: "2", value: { light: tinyPng } }],
      },
    });

    const { data: before } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogos();
    const lightSmallBefore = before.response!.find(
      (l) => l.name === "LightSmall",
    );
    const loginPageBefore = before.response!.find(
      (l) => l.name === "LoginPage",
    );
    expect(lightSmallBefore?.default).toBe(false);
    expect(loginPageBefore?.default).toBe(false);

    const { status } = await ownerApi.rebranding.restoreWhiteLabelLogos();
    expect(status).toBe(200);

    const { data: after } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogos();
    const lightSmallAfter = after.response!.find(
      (l) => l.name === "LightSmall",
    );
    const loginPageAfter = after.response!.find((l) => l.name === "LoginPage");
    expect(lightSmallAfter?.default).toBe(true);
    expect(loginPageAfter?.default).toBe(true);
  });

  test("Restoring a custom logo records a WhiteLabelSettingsLogosUpdated audit event", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");
    // Saving records the same action, so the restore must add a second event.
    const recorded = async () => {
      const { data } = await ownerApi.auditTrail.getAuditEventsByFilter({
        action: MessageAction.WhiteLabelSettingsLogosUpdated,
      });
      return (data.response ?? []).length;
    };

    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    const { status: saveStatus } =
      await ownerApi.rebranding.saveWhiteLabelSettings({
        whiteLabelRequestDto: {
          logo: [{ key: "1", value: { light: tinyPng } }],
        },
      });
    expect(saveStatus).toBe(200);
    await expect.poll(recorded).toBe(1);

    const { status } = await ownerApi.rebranding.restoreWhiteLabelLogos();
    expect(status).toBe(200);
    const { data: after } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogos();
    expect(after.response!.find((l) => l.name === "LightSmall")?.default).toBe(
      true,
    );

    await expect.poll(recorded).toBe(2);
  });
});

test.describe("POST /api/2.0/settings/whitelabel/logotext/save - Save the white label logo text", () => {
  test("Owner is refused as payment required on a plan without branding", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelLogoText({
        whiteLabelRequestDto: { logoText: "Autotest Brand" },
      });

    expect(status).toBe(402);
  });

  test("Owner saves a custom wordmark once the plan includes branding", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");

    const { status } = await ownerApi.rebranding.saveWhiteLabelLogoText({
      whiteLabelRequestDto: { logoText: "Autotest Brand" },
    });
    expect(status).toBe(200);

    const { data: readBack } =
      await ownerApi.rebranding.getWhiteLabelLogoText();
    expect(readBack.response).toBe("Autotest Brand");

    const { data: isDefault } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogoText();
    expect(isDefault.response?.default).toBe(false);
  });

  test("Owner is refused with a validation error when the wordmark exceeds 40 characters", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelLogoText({
        whiteLabelRequestDto: { logoText: "A".repeat(41) },
      });

    expect(status).toBe(400);
  });

  test("Owner saves a wordmark exactly at the 40-character limit", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelLogoText({
        whiteLabelRequestDto: { logoText: "B".repeat(40) },
      });

    expect(status).toBe(200);
  });

  test("Owner clears the wordmark by saving an empty string, rather than storing it", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");

    await ownerApi.rebranding.saveWhiteLabelLogoText({
      whiteLabelRequestDto: { logoText: "Custom Brand" },
    });

    const { status } = await ownerApi.rebranding.saveWhiteLabelLogoText({
      whiteLabelRequestDto: { logoText: "" },
    });
    expect(status).toBe(200);

    const { data: readBack } =
      await ownerApi.rebranding.getWhiteLabelLogoText();
    expect(readBack.response).toBe("ONLYOFFICE");

    const { data: isDefault } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogoText();
    expect(isDefault.response?.default).toBe(true);
  });

  test("Owner clears the wordmark by saving the built-in ONLYOFFICE text itself", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");

    await ownerApi.rebranding.saveWhiteLabelLogoText({
      whiteLabelRequestDto: { logoText: "Custom Brand" },
    });

    const { status } = await ownerApi.rebranding.saveWhiteLabelLogoText({
      whiteLabelRequestDto: { logoText: "ONLYOFFICE" },
    });
    expect(status).toBe(200);

    const { data: isDefault } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogoText();
    expect(isDefault.response?.default).toBe(true);
  });
});

test.describe("POST /api/2.0/settings/whitelabel/logos/save - Save the white label logos", () => {
  test("Owner is refused as payment required on a plan without branding", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelSettings({
        whiteLabelRequestDto: { logo: [] },
      });

    expect(status).toBe(402);
  });

  test("Owner saves a custom logo once the plan includes branding", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();
    const ownerApi = apiSdk.forRole("owner");

    // A 1x1 PNG - the endpoint only cares that it decodes as an image.
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    const { status } = await ownerApi.rebranding.saveWhiteLabelSettings({
      whiteLabelRequestDto: {
        logo: [{ key: "1", value: { light: tinyPng } }],
      },
    });
    expect(status).toBe(200);

    const { data: isDefaultLogos } =
      await ownerApi.rebranding.getIsDefaultWhiteLabelLogos();
    const savedSlot = isDefaultLogos.response!.find(
      (l) => l.name === "LightSmall",
    );
    expect(savedSlot?.default).toBe(false);
  });

  test("Owner is refused with 404 when a logo value names a staged file that doesn't exist", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    // A logo value is either a data: URI or the name of a file already
    // uploaded to the temporary store - a plain string that is neither is
    // treated as the latter, so a nonexistent name is a clean 404, not a
    // validation error.
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelSettings({
        whiteLabelRequestDto: {
          logo: [{ key: "1", value: { light: "not-a-valid-image" } }],
        },
      });

    expect(status).toBe(404);
  });

  test("Owner's save for an unrecognized logo slot key is silently accepted", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    // Documents current behavior: the endpoint does not validate `key`
    // against the real slot numbers GET .../logos publishes - an
    // out-of-range key is accepted (200) with no visible effect, rather
    // than rejected as an invalid request.
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelSettings({
        whiteLabelRequestDto: {
          logo: [{ key: "999", value: { light: tinyPng } }],
        },
      });

    expect(status).toBe(200);
  });
});

test.describe("POST /api/2.0/settings/whitelabel/logos/savefromfiles - Save the logos from files", () => {
  test("Owner is refused when the request carries no file", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelSettingsFromFiles();

    expect(status).toBe(403);
  });

  test("Owner saves a logo from an uploaded file once the plan includes branding", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    // Not callable through the typed SDK method (it takes no body param for
    // the actual multipart payload) - same raw-axios pattern as uploadFileToFolder.
    const pngBytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const formData = new FormData();
    formData.append(
      "1.png",
      new Blob([new Uint8Array(pngBytes)], { type: "image/png" }),
      "1.png",
    );

    const axiosInstance = apiSdk.createAxiosInstance();
    const response = await axiosInstance.post(
      `${apiSdk.tokenStore.portalBaseUrl}/api/2.0/settings/whitelabel/logos/savefromfiles`,
      formData,
      {
        headers: {
          Authorization: `Bearer ${apiSdk.tokenStore.getToken("owner")}`,
          Origin: `http://${apiSdk.tokenStore.newTenantDomain}`,
        },
      },
    );
    expect(response.status).toBe(200);

    const { data: isDefaultLogos } = await apiSdk
      .forRole("owner")
      .rebranding.getIsDefaultWhiteLabelLogos();
    const savedSlot = isDefaultLogos.response!.find(
      (l) => l.name === "LightSmall",
    );
    expect(savedSlot?.default).toBe(false);
  });

  test.fail(
    "BUG 84674: a file name with no leading numeric slot crashes with 500 instead of a validation error",
    async ({ apiSdk, paymentsApi }) => {
      await paymentsApi.setupPayment();

      // Each file's name must start with the numeric logo slot (e.g.
      // "1.png"); this one doesn't, so the server's own Convert.ToInt32
      // on the name throws, surfacing as an unhandled 500 instead of 400.
      const pngBytes = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      const formData = new FormData();
      formData.append(
        "weird-name.png",
        new Blob([new Uint8Array(pngBytes)], { type: "image/png" }),
        "weird-name.png",
      );

      const axiosInstance = apiSdk.createAxiosInstance();
      const response = await axiosInstance.post(
        `${apiSdk.tokenStore.portalBaseUrl}/api/2.0/settings/whitelabel/logos/savefromfiles`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${apiSdk.tokenStore.getToken("owner")}`,
            Origin: `http://${apiSdk.tokenStore.newTenantDomain}`,
          },
        },
      );
      expect(response.status).toBe(400);
    },
  );
});

test.describe("POST /api/2.0/settings/rebranding/company - Save the company white label settings", () => {
  test("Owner is refused on a SaaS portal (no unrestricted space access)", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveCompanyWhiteLabelSettings({
        companyWhiteLabelSettingsRequestDto: {
          settings: {
            companyName: "Autotest Co",
            site: "https://example.com",
            email: "autotest@example.com",
            address: "Autotest address",
            phone: "+10000000000",
          },
        },
      });

    expect(status).toBe(403);
  });
});

test.describe("POST /api/2.0/settings/rebranding/additional - Save the additional white label settings", () => {
  test("Owner is refused on a SaaS portal (no unrestricted space access)", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveAdditionalWhiteLabelSettings({
        additionalWhiteLabelSettingsRequestDto: {
          settings: {
            startDocsEnabled: false,
            helpCenterEnabled: false,
            feedbackAndSupportEnabled: false,
            userForumEnabled: false,
            videoGuidesEnabled: false,
            licenseAgreementsEnabled: false,
          },
        },
      });

    expect(status).toBe(403);
  });
});

test.describe("DELETE /api/2.0/settings/rebranding/company - Delete the company white label settings", () => {
  test("Owner is refused on a SaaS portal (no unrestricted space access)", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.deleteCompanyWhiteLabelSettings();

    expect(status).toBe(403);
  });
});

test.describe("DELETE /api/2.0/settings/rebranding/additional - Delete the additional white label settings", () => {
  test("Owner is refused on a SaaS portal (no unrestricted space access)", async ({
    apiSdk,
  }) => {
    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.deleteAdditionalWhiteLabelSettings();

    expect(status).toBe(403);
  });
});

test.describe("isDefault=true - writing the installation-wide default branding", () => {
  // A third, independent gate from the payment gate and the SaaS
  // company/additional gate above: writing the *default* (installation-wide)
  // branding is only allowed on a self-hosted installation. Confirmed live
  // this refuses Owner even with a paid plan that lets the per-portal
  // (isDefault omitted) save/restore calls above succeed.
  test("Owner is refused writing the default wordmark, even with branding enabled", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.saveWhiteLabelLogoText({
        isDefault: true,
        whiteLabelRequestDto: { logoText: "Installation Wide" },
      });

    expect(status).toBe(403);
  });

  test("Owner is refused restoring the default wordmark, even with branding enabled", async ({
    apiSdk,
    paymentsApi,
  }) => {
    await paymentsApi.setupPayment();

    const { status } = await apiSdk
      .forRole("owner")
      .rebranding.restoreWhiteLabelLogoText({ isDefault: true });

    expect(status).toBe(403);
  });
});
