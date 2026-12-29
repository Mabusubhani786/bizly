import { expect as playwrightExpect, test, type Page } from "@playwright/test"
import { join } from "node:path"
import { vendorRecords } from "../src/config/vendor-records"

const chrome = process.env.BIZLY_CHROME_EXECUTABLE
if (chrome) test.use({ launchOptions: { executablePath: chrome } })
const expect = playwrightExpect.configure({ timeout: 12_000 })

test("offline device PIN unlocks the saved workspace after reload", async ({ page, context }) => {
  test.setTimeout(60_000)
  await page.clock.install()
  await page.goto("http://127.0.0.1:4178/about", { waitUntil: "domcontentloaded" })
  await page.evaluate(async () => {
    const dbPath = "/src/lib/device-db.ts"
    const pinPath = "/src/lib/offline-device.ts"
    const { openDeviceDatabase } = await import(dbPath) as typeof import("../src/lib/device-db")
    const { enableOfflineDevice } = await import(pinPath) as typeof import("../src/lib/offline-device")
    const vendor = crypto.randomUUID()
    const device = crypto.randomUUID()
    const until = new Date(Date.now() + 60_000).toISOString()
    const store = await openDeviceDatabase(vendor, device)
    await store.storeSnapshot({ uuid: crypto.randomUUID(), version: 1, location_id: crypto.randomUUID(), offline_until: until,
      payload: { settings: { currency_code: "INR", currency_exponent: 2, negative_stock_policy: "block" }, products: [], rules: [] } })
    store.close()
    await enableOfflineDevice({ vendor, device, until, operator: {
      uuid: crypto.randomUUID(), role_code: "VENDOR_OWNER", permissions: [], discount_limit_bps: 0, discount_max_minor: null,
    } }, "87942316")
  })
  await page.goto("http://127.0.0.1:4178/offline-device")
  await page.reload()
  await context.setOffline(true)
  try {
    const pin = page.getByLabel("Offline PIN")
    await pin.fill("11111111")
    await page.getByRole("button", { name: "Unlock", exact: true }).click()
    await expect(page.getByRole("alert")).toHaveText("The offline PIN was incorrect.")
    await pin.fill("87942316")
    await page.getByRole("button", { name: "Unlock", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Device sales", exact: true })).toBeVisible()
    await page.getByRole("button", { name: "Lock device" }).click()
    await expect(pin).toBeVisible()
    await page.clock.fastForward(60_001)
    await pin.fill("87942316")
    await page.getByRole("button", { name: "Unlock", exact: true }).click()
    await expect(page.getByRole("alert")).toContainText("Connect and prepare this device again")
  } finally {
    await context.setOffline(false)
  }
})

test("cash acknowledgements persist after reload", async ({ page }) => {
  await page.goto("http://127.0.0.1:4178/about", { waitUntil: "domcontentloaded" })
  const identity = await page.evaluate(() => ({ vendor: crypto.randomUUID(), device: crypto.randomUUID() }))
  const upload = await page.evaluate(async ({ vendor, device }) => {
    const path = "/src/lib/device-db.ts"
    const { openDeviceDatabase } = await import(path) as typeof import("../src/lib/device-db")
    const db = await openDeviceDatabase(vendor, device)
    const occurredAt = new Date().toISOString()
    await db.save({ reference: "cash-fixture", kind: "cash_open", occurredAt, payload: { openingMinor: 100 } }, [])
    await db.acknowledge("cash-fixture", "applied")
    const lastUpload = await db.lastUpload()
    db.close()
    return lastUpload
  }, identity)
  expect(upload).toBeTruthy()
  await page.reload()
  const state = await page.evaluate(async ({ vendor, device }) => {
    const path = "/src/lib/device-db.ts"
    const { openDeviceDatabase } = await import(path) as typeof import("../src/lib/device-db")
    const db = await openDeviceDatabase(vendor, device)
    const state = { lastUpload: await db.lastUpload(), waiting: await db.waiting() }
    db.close()
    return state
  }, identity)
  expect(state).toEqual({ lastUpload: upload, waiting: [] })
})

test("a device sale commits the bill and stock together without a connection", async ({ page, context }) => {
  await page.goto("http://127.0.0.1:4178/about", { waitUntil: "domcontentloaded" })
  const identity = await page.evaluate(async () => {
    const vendor = crypto.randomUUID()
    const device = crypto.randomUUID()
    const product = crypto.randomUUID()
    const menu = crypto.randomUUID()
    const databasePath = "/src/lib/device-db.ts"
    const salePath = "/src/lib/device-sale.ts"
    const { openDeviceDatabase } = await import(databasePath) as typeof import("../src/lib/device-db")
    await import(salePath)
    const db = await openDeviceDatabase(vendor, device)
    await db.storeSnapshot({
      uuid: crypto.randomUUID(), version: 1, location_id: crypto.randomUUID(),
      offline_until: new Date(Date.now() + 60_000).toISOString(),
      payload: { settings: { currency_code: "INR", currency_exponent: 2, negative_stock_policy: "block", timezone: "Asia/Kolkata" },
        products: [{ uuid: product, name: "Device fixture", price_minor: 500, is_available: true, track_inventory: true, units_per_sale: 2 }],
        menus: [{ uuid: menu, name: "Menu fixture", schedule: null, items: [{ product_id: product, price_minor: 400 }] }],
        stock: [{ product_id: product, quantity: 2 }], rules: [] },
    })
    db.close()
    return { vendor, device, product, menu }
  })
  await context.setOffline(true)
  try {
    const result = await page.evaluate(async ({ vendor, device, product, menu }) => {
      const databasePath = "/src/lib/device-db.ts"
      const salePath = "/src/lib/device-sale.ts"
      const { openDeviceDatabase } = await import(databasePath) as typeof import("../src/lib/device-db")
      const { recordDeviceSale, recordDeviceStock } = await import(salePath) as typeof import("../src/lib/device-sale")
      const store = await openDeviceDatabase(vendor, device)
      const first = crypto.randomUUID()
      await recordDeviceSale(store, device, first, "dine_in", [{ productId: product, qty: 1 }], null, menu)
      await recordDeviceSale(store, device, first, "dine_in", [{ productId: product, qty: 1 }], null)
      const shortage = await recordDeviceSale(store, device, crypto.randomUUID(), "dine_in", [{ productId: product, qty: 1 }], null)
        .then(() => false, () => true)
      const baseline = (await store.snapshot())!
      await store.storeSnapshot({ ...baseline, stock_watermark: 1, held_stock_sequences: [],
        payload: { ...baseline.payload, stock: [{ product_id: product, quantity: 2 }] } })
      await recordDeviceSale(store, device, crypto.randomUUID(), "dine_in", [{ productId: product, qty: 1 }], null)
      await recordDeviceStock(store, crypto.randomUUID(), product, "stock_count", 2, "Offline stocktake")
      await recordDeviceSale(store, device, crypto.randomUUID(), "dine_in", [{ productId: product, qty: 1 }], null)
      store.close()
      const reopened = await openDeviceDatabase(vendor, device)
      const waiting = await reopened.waiting()
      const state = { shortage, bills: (await reopened.projections("sale:")).length, pending: waiting.length,
        firstTotal: waiting[0].payload.totals, firstMenu: waiting[0].payload.menuUuid, count: waiting[2].payload }
      reopened.close()
      return state
    }, identity)
    expect(result).toMatchObject({ shortage: true, bills: 3, pending: 4, firstTotal: { grand: 400 }, firstMenu: identity.menu,
      count: { productUuid: identity.product, counted: 2, reason: "Offline stocktake" } })
  } finally {
    await context.setOffline(false)
  }
})

async function checkWorkspaceScroll(page: Page) {
  const viewport = page.viewportSize()!
  await page.setViewportSize({ ...viewport, height: Math.min(viewport.height, 520) })
  const header = page.locator(".workspace-header")
  const scrollPane = page.getByRole("region", { name: "Workspace content" })
  const headerBefore = (await header.boundingBox())!
  const paneBounds = (await scrollPane.boundingBox())!
  expect(headerBefore.y).toBe(0)
  expect(paneBounds.y).toBe(headerBefore.height)
  expect(paneBounds.y + paneBounds.height).toBe(page.viewportSize()!.height)
  expect(await scrollPane.evaluate(element => element.scrollHeight)).toBeGreaterThan(paneBounds.height)

  await scrollPane.evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect.poll(() => scrollPane.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  expect(await header.boundingBox()).toEqual(headerBefore)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.setViewportSize(viewport)
}

test("platform admin provisions a vendor and its owner activates the account", async ({ page, browser, request }) => {
  const captureDir = process.env.BIZLY_UI_CAPTURE_DIR
  test.setTimeout(300_000)
  page.setDefaultTimeout(10_000)
  page.setDefaultNavigationTimeout(30_000)
  const frontend = "http://127.0.0.1:4178"
  const response = await request.get("http://127.0.0.1:41097/docs/json")
  expect(response.ok()).toBe(true)
  const contract = await response.json()
  for (const config of Object.values(vendorRecords)) {
    expect(contract.paths["/api/v1" + config.endpoint]?.get, config.endpoint).toBeDefined()
  }
  const business = "Browser Vendor"
  const email = "browser-owner@example.test"
  const password = "BrowserOwner!2026"
  const logo = {
    name: "vendor-logo.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXx0AAAAASUVORK5CYII=", "base64"),
  }

  await page.goto(frontend + "/sign-in")
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible()
  await expect(page.getByText(/customer code is missing/i)).toBeVisible()
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0)
  if (captureDir) await page.screenshot({ path: join(captureDir, "sign-in-missing-code.png"), animations: "disabled" })

  await page.goto(frontend + "/no_such_vendor29/sign-in")
  await expect(page.getByRole("alert")).toContainText("This customer code is unavailable.")
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0)
  if (captureDir) await page.screenshot({ path: join(captureDir, "sign-in-invalid-code.png"), animations: "disabled" })

  const verifyUrl = "**/api/v1/auth/verify-customer-code"
  await page.route(verifyUrl, route => route.fulfill({ status: 409, json: { message: "Activation required" } }))
  await page.goto(frontend + "/pending_vendor1/sign-in")
  await expect(page.getByRole("alert")).toContainText("Ask the vendor owner to activate this workspace")
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0)
  await page.unroute(verifyUrl)

  await page.goto(frontend + "/platform")
  await page.getByLabel("Email or username").fill(process.env.SUPER_ADMIN_EMAIL!)
  await page.getByLabel("Password", { exact: true }).fill(process.env.SUPER_ADMIN_PASSWORD!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible()

  for (const [route, heading] of [["vendors", "Vendor directory"], ["plans", "Plans"]] as const) {
    await page.goto(frontend + "/platform/" + route)
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible()
  }
  await page.goto(frontend + "/platform/overview")
  await expect(page.getByRole("heading", { name: "Vendor status" })).toBeVisible()
  await expect(page.getByRole("img", { name: /^Vendor status\./ }).locator("svg")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Sales overview" })).toHaveCount(0)
  if (captureDir) {
    await page.screenshot({ path: join(captureDir, "dashboard-platform.png"), animations: "disabled" })
  }

  await checkWorkspaceScroll(page)
  const platformHeader = page.locator(".workspace-header")
  await expect(platformHeader).toHaveCSS("height", "44px")
  await expect(platformHeader).toHaveCSS("font-family", /Manrope/)
  await expect(page.getByRole("link", { name: "Bizly home" })).toHaveAttribute("href", "/platform/overview")
  await expect(page.locator('[data-slot="sidebar-container"]')).toHaveCSS("width", "176px")
  await expect(page.getByRole("heading", { name: "Platform overview" })).toHaveCSS("font-family", /Playfair Display/)
  await expect(page.getByRole("heading", { name: "Platform overview" })).toHaveCSS("font-size", "14px")
  const platformViewport = page.viewportSize()!
  for (const [width, sidebar] of [[1100, 176], [900, 176]] as const) {
    await page.setViewportSize({ ...platformViewport, width })
    await expect(page.locator('[data-slot="sidebar-container"]')).toHaveCSS("width", `${sidebar}px`)
    await expect(platformHeader).toHaveCSS("height", "44px")
  }
  await page.setViewportSize(platformViewport)
  const theme = page.getByRole("dialog", { name: "Appearance" })
  await page.getByRole("button", { name: "Appearance", exact: true }).click()
  await theme.getByRole("button", { name: /Midnight Sapphire/ }).click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight")
  await theme.getByRole("button", { name: "Reset default", exact: true }).click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "emerald")
  await page.keyboard.press("Escape")

  const accountUrl = "**/api/v1/platform/auth/me"
  await page.route(accountUrl, route => route.fulfill({ status: 503, json: { message: "Platform sign-in is unavailable" } }))
  await page.goto(frontend + "/platform")
  await expect(page.getByRole("status")).toContainText("We couldn’t verify your session")
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible()
  await page.unroute(accountUrl)
  await page.reload()
  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible()

  await page.getByRole("navigation", { name: "Platform tabs" }).getByRole("link", { name: "Plans", exact: true }).press("Enter")
  await expect(page).toHaveURL(frontend + "/platform/plans")
  await page.getByRole("button", { name: "Create plan" }).click()
  const planEditor = page.getByRole("dialog", { name: "Create plan" })
  await planEditor.getByLabel("Plan name").fill("Browser Plan")
  await planEditor.getByLabel("Plan code").fill("browser")
  await planEditor.getByRole("button", { name: "Save plan" }).click()
  await expect(page.getByRole("heading", { name: "Browser Plan" })).toBeVisible()
  const planCard = page.getByRole("list", { name: "Subscription plans" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Browser Plan", exact: true }) })
  await planCard.getByRole("button", { name: "View plan" }).click()
  const planViewer = page.getByRole("dialog", { name: "Browser Plan" })
  await expect(planViewer.getByText("browser", { exact: true })).toBeVisible()
  await planViewer.getByRole("button", { name: "Edit plan" }).click()
  const updatePlan = page.getByRole("dialog", { name: "Edit Browser Plan" })
  await expect(updatePlan.getByRole("switch", { name: "Available for assignment" })).toBeChecked()
  await updatePlan.getByRole("combobox", { name: "Billing period" }).click()
  await page.getByRole("option", { name: "Yearly", exact: true }).click()
  await updatePlan.getByRole("button", { name: "Save plan" }).click()
  await expect(planCard.getByText("Active", { exact: true })).toBeVisible()
  await expect(planCard.getByText("yearly", { exact: true })).toBeVisible()

  const vendorsUrl = /\/api\/v1\/platform\/vendors\?/
  const vendorResponse = Promise.withResolvers<void>()
  await page.route(vendorsUrl, async route => {
    await vendorResponse.promise
    await route.continue()
  }, { times: 1 })
  const desktop = page.viewportSize()!
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  await page.getByRole("link", { name: "Platform", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Sidebar" })).toBeHidden()
  try {
    await page.getByRole("navigation", { name: "Platform tabs" }).getByRole("link", { name: "Vendors" }).click()
    await expect(page).toHaveURL(/\/platform\/vendors/)
    const breadcrumb = page.getByRole("navigation", { name: "breadcrumb" })
    await expect(breadcrumb.getByRole("link", { name: "Vendors" })).toHaveAttribute("aria-current", "page")
    await expect(page.getByRole("navigation", { name: "Quick navigation" }).getByRole("link", { name: "Vendors" })).toBeVisible()
    await expect(page.getByRole("region", { name: "Loading Vendors" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Plans", exact: true })).toHaveCount(0)
  } finally {
    vendorResponse.resolve()
  }
  const createVendor = page.getByRole("button", { name: "Create vendor" })
  await expect(createVendor).toHaveCSS("border-top-left-radius", "4px")
  await expect(createVendor).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("navigation", { name: "Platform tabs" }).getByRole("link", { name: "Plans" })).toBeInViewport({ ratio: 1 })
  const businessType = page.getByRole("combobox", { name: "Business type", exact: true })
  const businessTypeField = page.locator('[data-slot="input-group"]').filter({ has: businessType })
  await expect(businessTypeField).toHaveCSS("height", "28px")
  await expect(businessTypeField).toHaveCSS("border-top-left-radius", "5px")
  const vendorSearch = page.getByRole("searchbox", { name: "Search vendors" })
  await expect(vendorSearch).toHaveAttribute("placeholder", "Name, code, or email")
  await vendorSearch.fill("no matching vendor")
  await vendorSearch.press("Enter")
  await expect(page.getByText("No vendors match these filters.")).toBeVisible()
  await page.goBack()
  await expect(vendorSearch).toHaveValue("")
  if (captureDir) await page.screenshot({ path: join(captureDir, "platform-tabs-mobile.png"), animations: "disabled" })
  await createVendor.click()
  const form = page.getByRole("dialog", { name: "Create vendor" })
  await expect(form).toBeVisible()
  await expect(form).toHaveCSS("width", "382px")
  await form.getByLabel("Business name").fill(business)
  await form.getByRole("combobox", { name: "Business type", exact: true }).click()
  await page.getByRole("option", { name: "Other", exact: true }).click()
  await form.getByLabel("Custom business type").fill("Coffee roaster")
  await form.getByLabel("Business description").fill("Roasts specialty coffee.")
  await expect(form.getByRole("tab", { name: "Logo URL" })).toHaveAttribute("aria-selected", "true")
  await form.getByLabel("Vendor logo URL").fill("https://example.test/browser-logo.png")
  await form.getByRole("tab", { name: "Upload image" }).click()
  await expect(form.getByLabel("Vendor logo URL")).toBeHidden()
  await form.getByLabel("Vendor logo image").setInputFiles(logo)
  await form.getByLabel("Owner name").fill("Browser Owner")
  await form.getByLabel("Owner email").fill(email)
  await form.getByLabel("Owner phone").fill("+919876543210")
  await form.getByRole("combobox", { name: "Country code" }).click()
  await page.getByRole("option", { name: "Japan (JP)", exact: true }).click()
  await expect(form.getByLabel("Currency code")).toHaveValue("JPY")
  await form.getByRole("combobox", { name: "Country code" }).click()
  await page.getByRole("option", { name: "India (IN)", exact: true }).click()
  await expect(form.getByLabel("Currency code")).toHaveValue("INR")
  await form.getByRole("combobox", { name: "Plan", exact: true }).click()
  await page.getByRole("option", { name: "Browser Plan", exact: true }).click()
  await form.getByRole("button", { name: "Create vendor" }).click()
  const vendorDrawer = page.getByRole("dialog", { name: business })
  await expect(vendorDrawer.getByRole("region", { name: "Vendor details" })).toBeVisible()
  await expect(vendorDrawer.getByText("Coffee roaster", { exact: true })).toBeVisible()
  const uploadedLogoPath = /\/bizly\/parent\/browser_vendor\/profile_images\/logo\//
  await expect(vendorDrawer.getByText(uploadedLogoPath)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(vendorDrawer).toBeHidden()
  await page.setViewportSize(desktop)
  await expect(page.getByRole("button", { name: business })).toBeVisible()

  let activation = ""
  await expect.poll(async () => {
    const response = await request.get("http://127.0.0.1:41097/_fixture/platform-mail", { params: { email } })
    const messages: string[] = await response.json()
    activation = messages[0]?.match(/https?:\/\/[^\s]+\/activate\?token=[^\s]+/)?.[0] ?? ""
    return Boolean(activation)
  }, { timeout: 45_000 }).toBe(true)

  const owner = await browser.newContext()
  const vendorPageErrors: string[] = []
  try {
    const ownerPage = await owner.newPage()
    ownerPage.setDefaultTimeout(10_000)
    ownerPage.on("pageerror", error => vendorPageErrors.push(error.message))
    await ownerPage.goto(activation)
    await ownerPage.getByLabel("Password", { exact: true }).fill(password)
    await ownerPage.getByLabel("Confirm password").fill(password)
    await ownerPage.getByRole("button", { name: "Activate account" }).click()
    const vendorLink = ownerPage.getByRole("link", { name: "Sign in to your workspace" })
    const vendorSignIn = new URL((await vendorLink.getAttribute("href"))!, frontend).href
    const verifyCodeUrl = "**/api/v1/auth/verify-customer-code"
    await ownerPage.route(verifyCodeUrl, route => route.fulfill({ status: 503, json: { message: "Unavailable" } }))
    await vendorLink.click()
    await expect(ownerPage.getByRole("alert")).toContainText("verification is temporarily unavailable")
    await expect(ownerPage.getByRole("button", { name: "Sign in", exact: true })).toHaveCount(0)
    await ownerPage.unroute(verifyCodeUrl)
    await ownerPage.getByRole("button", { name: "Try again" }).click()
    await expect(ownerPage.getByRole("heading", { name: "Vendor sign-in", exact: true })).toBeVisible()
    await expect(ownerPage.getByRole("link", { name: "Use a different customer code" })).toHaveCount(0)
    if (captureDir) {
      const viewport = ownerPage.viewportSize()!
      await ownerPage.setViewportSize({ width: 1586, height: 992 })
      await ownerPage.screenshot({ path: join(captureDir, "vendor-sign-in-desktop.png"), animations: "disabled" })
      await ownerPage.setViewportSize({ width: 390, height: 844 })
      expect(await ownerPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await ownerPage.screenshot({ path: join(captureDir, "vendor-sign-in-mobile.png"), animations: "disabled" })
      await ownerPage.setViewportSize(viewport)
    }
    await ownerPage.getByLabel("Email or username").fill(email)
    await ownerPage.getByLabel("Password", { exact: true }).fill(password)
    await ownerPage.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(ownerPage).not.toHaveURL(/sign-in$/)
    await expect(ownerPage.getByRole("heading", { name: "Settings" })).toBeVisible().catch(error => {
      throw new Error(`${ownerPage.url()} ${vendorPageErrors.join(" | ")}\n${error.message}`, { cause: error })
    })
    await ownerPage.getByRole("button", { name: "Review setup" }).click()
    const setup = ownerPage.getByRole("dialog", { name: "Workspace setup" })
    await setup.getByRole("button", { name: "Complete setup" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Workspace is ready for orders.", { exact: true })).toBeVisible()
    await setup.getByRole("button", { name: "Close", exact: true }).click()
    await expect(setup).toBeHidden()
    await ownerPage.getByRole("link", { name: "Operations", exact: true }).click()
    await ownerPage.getByRole("navigation", { name: "Operations tabs" }).getByRole("link", { name: "Catalog import" }).press("Enter")
    await expect(ownerPage).toHaveURL(frontend + "/workspace/imports")
    const templateButton = ownerPage.getByRole("button", { name: "Download template" })
    await expect(templateButton).toBeVisible({ timeout: 25_000 }).catch(async error => {
      const visible = (await ownerPage.locator("body").innerText()).slice(0, 1500)
      throw new Error(`${ownerPage.url()}
${vendorPageErrors.join(" | ")}
${visible}`, { cause: error })
    })
    const [template] = await Promise.all([ownerPage.waitForEvent("download"), templateButton.click()])
    expect(template.suggestedFilename()).toBe("categories-template.csv")
    const chooser = ownerPage.waitForEvent("filechooser")
    await ownerPage.getByRole("button", { name: "Choose import file" }).click()
    await (await chooser).setFiles({
      name: "browser-catalog.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
        categories: [{ name: "Browser import category" }],
        products: [{ sku: "BROWSER-IDLI", name: "Browser imported idli", category: "Browser import category", price: "40.00" }],
      })),
    })
    await expect(ownerPage.getByRole("button", { name: "Remove import file" })).toBeEnabled()
    await ownerPage.getByRole("button", { name: "Preview file" }).click()
    await expect(ownerPage.getByRole("table", { name: "Preview rows" })).toContainText("Browser import category")
    await ownerPage.getByRole("button", { name: "Import rows" }).click()
    await expect(ownerPage.locator('[data-slot="toast"]').filter({ hasText: "Categories import finished." })).toContainText("1 saved")
    await ownerPage.getByRole("row").filter({ hasText: "browser-catalog.json" }).getByRole("button", { name: "View", exact: true }).press("Enter")
    const report = ownerPage.waitForEvent("download")
    await ownerPage.getByRole("button", { name: "Download row report" }).click()
    expect((await report).suggestedFilename()).toBe("import-report.csv")
    await ownerPage.getByRole("dialog", { name: "Import details" }).getByRole("button", { name: "Close", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Next step" }).click()
    await expect(ownerPage.getByText("Using the JSON file from the previous step")).toBeVisible()
    await ownerPage.getByRole("list", { name: "Import steps" }).getByRole("button", { name: /^Categories.*Completed/ }).click()
    await expect(ownerPage.getByRole("heading", { name: "Categories import", exact: true })).toBeFocused()
    await ownerPage.getByRole("button", { name: "Next step" }).click()
    await ownerPage.getByRole("button", { name: "Preview file" }).click()
    await expect(ownerPage.getByRole("table", { name: "Preview rows" })).toContainText("BROWSER-IDLI")
    await ownerPage.getByRole("button", { name: "Import rows" }).click()
    await expect(ownerPage.locator('[data-slot="toast"]').filter({ hasText: "Products import finished." })).toContainText("1 saved")
    await ownerPage.getByRole("link", { name: "Catalog", exact: true }).click()
    await ownerPage.getByRole("navigation", { name: "Catalog tabs" }).getByRole("link", { name: "Categories" }).click()
    const catalogTrail = ownerPage.getByRole("navigation", { name: "breadcrumb" })
    await expect(catalogTrail.getByRole("link", { name: "Catalog" })).toHaveAttribute("href", "/workspace/products")
    await expect(catalogTrail.getByRole("link", { name: "Categories" })).toHaveAttribute("aria-current", "page")
    await ownerPage.getByRole("button", { name: "Create category" }).click()
    const category = ownerPage.getByRole("dialog", { name: "Create category" })
    await category.getByLabel("Name", { exact: true }).fill("Browser drinks")
    await category.getByLabel("Description", { exact: true }).fill("Hot and cold drinks")
    await category.getByRole("button", { name: "Create", exact: true }).click()
    const categoriesTable = ownerPage.getByRole("table", { name: "Categories", exact: true })
    const drinks = categoriesTable.getByRole("row").filter({ hasText: "Browser drinks" })
    const categoryBadge = drinks.locator('[data-slot="badge"]')
    await expect(drinks.getByText("Hot and cold drinks", { exact: true })).toBeVisible()
    await expect(categoryBadge).toHaveText("Active")
    await expect(categoryBadge).toHaveAttribute("data-status", "active")
    await expect(drinks.getByRole("button", { name: "Active", exact: true })).toHaveCount(0)
    await drinks.getByRole("button", { name: "View", exact: true }).click()
    const categoryDetails = ownerPage.getByRole("dialog", { name: "Category details" })
    const activity = categoryDetails.getByRole("switch", { name: "Status", exact: true })
    await expect(activity).toBeChecked()
    const categoryPatch = (url: URL) => /^\/api\/v1\/categories\/[^/]+$/.test(url.pathname)
    const releaseCategoryPatch = Promise.withResolvers<void>()
    const categoryPatchContinued = Promise.withResolvers<void>()
    let interceptedCategoryPatch = false
    await ownerPage.route(categoryPatch, async route => {
      if (route.request().method() !== "PATCH") return route.fallback()
      interceptedCategoryPatch = true
      await releaseCategoryPatch.promise
      try {
        await route.continue()
      } finally {
        categoryPatchContinued.resolve()
      }
    })
    try {
      await activity.click()
      await expect.poll(() => interceptedCategoryPatch).toBe(true)
      await expect(activity).toBeDisabled()
    } finally {
      releaseCategoryPatch.resolve()
      if (interceptedCategoryPatch) await categoryPatchContinued.promise
      await ownerPage.unroute(categoryPatch)
    }
    await expect(activity).not.toBeChecked()
    await categoryDetails.getByRole("button", { name: "Close panel", exact: true }).click()
    await expect(categoryBadge).toHaveText("Inactive")
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "category-activity-desktop.png"), animations: "disabled" })
    await drinks.getByRole("button", { name: "View", exact: true }).click()
    await activity.click()
    await expect(activity).toBeChecked()
    await categoryDetails.getByRole("button", { name: "Close panel", exact: true }).click()
    await expect(categoryBadge).toHaveText("Active")
    await ownerPage.getByRole("link", { name: "Management", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Create staff member" }).click()
    const staffForm = ownerPage.getByRole("dialog", { name: "Create staff member" })
    await staffForm.getByLabel("Full name").fill("Browser Staff")
    await staffForm.getByLabel("Username").fill("browser_staff")
    await staffForm.getByLabel("Email", { exact: true }).fill("browser-staff@example.test")
    await expect(staffForm.getByText("Main", { exact: true })).toBeVisible()
    await staffForm.getByRole("checkbox", { name: "Main" }).check()
    await staffForm.getByRole("button", { name: "Create", exact: true }).click()
    await expect(ownerPage.getByText("Browser Staff", { exact: true })).toBeVisible()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Send invitation" }).click()
    let invitation = ""
    await expect.poll(async () => {
      const response = await request.get("http://127.0.0.1:41097/_fixture/platform-mail", {
        params: { email: "browser-staff@example.test" },
      })
      const messages: string[] = await response.json()
      invitation = messages[0]?.match(/https?:\/\/[^\s]+\/account-password\?[^\s]+/)?.[0] ?? ""
      return Boolean(invitation)
    }).toBe(true)
    await ownerPage.keyboard.press("Escape")
    const staff = await browser.newContext()
    try {
      const staffPage = await staff.newPage()
      staffPage.setDefaultTimeout(10_000)
      staffPage.on("pageerror", error => vendorPageErrors.push(error.message))
      const staffAnalyticsRequests: string[] = []
      staffPage.on("request", request => {
        if (new URL(request.url()).pathname.endsWith("/api/v1/analytics")) staffAnalyticsRequests.push(request.url())
      })
      await staffPage.goto(invitation)
      await staffPage.getByLabel("New password").fill(password)
      await staffPage.getByLabel("Confirm password").fill(password)
      await staffPage.getByRole("button", { name: "Save password" }).click()
      await expect(staffPage.locator('[data-slot="toast-title"]').getByText("Password saved.", { exact: true })).toBeVisible()
      await staffPage.goto(vendorSignIn)
      await staffPage.getByLabel("Email or username").fill("browser_staff")
      await staffPage.getByLabel("Password", { exact: true }).fill(password)
      await staffPage.getByRole("button", { name: "Sign in", exact: true }).click()
      await expect(staffPage).toHaveURL(frontend + "/dashboard")
      await expect(staffPage.getByRole("heading", { name: /^Good day,/ })).toBeVisible()
      await expect(staffPage.getByRole("heading", { name: "Shift tools" })).toBeVisible()
      await expect(staffPage.getByRole("heading", { name: "Order activity" })).toBeVisible()
      await expect(staffPage.getByText("No orders in your workspace yet.")).toBeVisible()
      await expect(staffPage.getByRole("heading", { name: "Sales overview" })).toHaveCount(0)
      expect(staffAnalyticsRequests).toEqual([])
      if (captureDir) {
        await staffPage.setViewportSize({ width: 390, height: 844 })
        expect(await staffPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
        await staffPage.screenshot({ path: join(captureDir, "dashboard-staff-mobile.png"), animations: "disabled" })
        await staffPage.setViewportSize({ width: 1280, height: 720 })
      }
      await staffPage.goto(frontend + "/home")
      await expect(staffPage).toHaveURL(frontend + "/dashboard")
      await expect(staffPage.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)
      await expect(staffPage.getByRole("link", { name: "Staff", exact: true })).toHaveCount(0)
      await staffPage.goto(frontend + "/workspace/staff")
      await expect(staffPage).toHaveURL(frontend + "/dashboard")
      await staffPage.getByRole("link", { name: "Catalog", exact: true }).click()
      const tabs = staffPage.getByRole("navigation", { name: "Catalog tabs" })
      await expect(tabs.getByRole("link", { name: "Pricing rules" })).toHaveCount(0)
      await tabs.getByRole("link", { name: "Categories", exact: true }).press("Enter")
      await expect(tabs.getByRole("link", { name: "Categories" })).toHaveAttribute("aria-current", "page")
      await expect(staffPage.getByText("Browser drinks", { exact: true })).toBeVisible()
      const staffCategory = staffPage.getByRole("row").filter({ hasText: "Browser drinks" })
      await expect(staffCategory.locator('[data-slot="badge"]')).toHaveText("Active")
      await staffCategory.getByRole("button", { name: "View", exact: true }).click()
      const staffCategoryDetails = staffPage.getByRole("dialog", { name: "Category details" })
      await expect(staffCategoryDetails.getByText("Active", { exact: true }).last()).toBeVisible()
      await expect(staffCategoryDetails.getByRole("switch")).toHaveCount(0)
      await expect(staffPage.getByRole("button", { name: "Create category" })).toHaveCount(0)
    } finally {
      await staff.close()
    }
    await ownerPage.getByRole("link", { name: "Catalog", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Create product" }).click()
    const product = ownerPage.getByRole("dialog", { name: "Create product" })
    await product.getByLabel("Name", { exact: true }).fill("Browser coffee")
    await product.getByLabel("Price in minor units").fill("2500")
    await product.getByRole("button", { name: "Create", exact: true }).click()
    await expect(ownerPage.getByText("Browser coffee", { exact: true })).toBeVisible()
    const productSearchForm = ownerPage.getByRole("search", { name: "Search products" })
    const productSearch = productSearchForm.getByRole("searchbox", { name: "Search products" })
    const submitProductSearch = productSearchForm.getByRole("button", { name: "Search", exact: true })
    await ownerPage.getByRole("group", { name: "Product catalog view" }).getByRole("button", { name: "List", exact: true }).click()
    const productTable = ownerPage.getByRole("table", { name: "Products", exact: true })
    await expect(productSearch).toHaveAttribute("placeholder", "Product name or SKU")
    const productSearchField = productSearchForm.locator('[data-slot="input-group"]')
    await expect(productSearchField).toHaveCSS("border-top-left-radius", "5px")
    await expect(productSearchField.getByRole("button", { name: "Search", exact: true })).toHaveCount(0)
    await expect(submitProductSearch).toHaveCSS("height", "20px")
    await productSearch.fill("Browser coffee")
    await productSearch.press("Enter")
    await expect(productTable.getByText("Browser coffee", { exact: true })).toBeVisible()
    await expect(productSearch).toBeFocused()
    await expect(productTable.getByText("Browser imported idli")).toHaveCount(0)
    await productSearch.fill("no matching product")
    await expect(ownerPage.getByText("No records match your search or filters.")).toBeVisible()
    await ownerPage.getByRole("search", { name: "Search products" }).getByRole("button", { name: "Clear search" }).click()
    await expect(productSearch).toBeFocused()
    await expect(productSearch).toHaveValue("")
    await expect(productTable.getByText("Browser imported idli")).toBeVisible()
    const productSummary = ownerPage.getByRole("region", { name: "Products summary" })
    await expect(productSummary.getByText("Tracked stock")).toBeVisible()
    const metricBounds = (await productSummary.boundingBox())!
    const searchBounds = (await productSearchForm.boundingBox())!
    expect(metricBounds.y + metricBounds.height).toBeLessThanOrEqual(searchBounds.y)
    const productRow = productTable.getByRole("row", { name: /Browser coffee/ })
    await expect(productTable.getByRole("columnheader", { name: "Actions" })).toHaveCSS("position", "static")
    await expect(productRow.getByRole("button", { name: "View", exact: true })).toHaveCSS("height", "20px")
    await expect(productRow.getByRole("button", { name: "Delete Browser coffee" })).toHaveCSS("height", "20px")
    await productRow.getByRole("button", { name: "View", exact: true }).click()
    const details = ownerPage.getByRole("dialog", { name: "Product details" })
    const footerEdit = details.locator('[data-slot="sheet-footer"]').getByRole("button", { name: "Edit", exact: true })
    await expect(footerEdit).toBeVisible()
    await expect(details.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "product-details-desktop.png"), animations: "disabled" })
    await footerEdit.click()
    await expect(ownerPage.getByRole("dialog", { name: "Edit product" }).getByLabel("Name", { exact: true })).toHaveValue("Browser coffee")
    await ownerPage.getByRole("button", { name: "Cancel", exact: true }).click()
    await productRow.getByRole("button", { name: "Delete Browser coffee" }).click()
    const deleteProduct = ownerPage.getByRole("dialog", { name: "Delete product" })
    await expect(deleteProduct.getByText("Remove Browser coffee from the active workspace.")).toBeVisible()
    await deleteProduct.getByRole("button", { name: "Cancel" }).click()
    await expect(productRow).toBeVisible()
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "catalog-tabs-desktop.png"), animations: "disabled" })
    const ownerDesktop = ownerPage.viewportSize()!
    await ownerPage.setViewportSize({ width: 390, height: 844 })
    const catalog = ownerPage.getByRole("navigation", { name: "Catalog tabs" })
    await ownerPage.getByRole("group", { name: "Product catalog view" }).getByRole("button", { name: "Gallery", exact: true }).click()
    const mobileProducts = ownerPage.getByRole("list", { name: "Products" })
    const coffeeCard = mobileProducts.getByRole("listitem").filter({ hasText: "Browser coffee" })
    await expect(coffeeCard.getByRole("button", { name: "View", exact: true })).toBeVisible()
    await expect(coffeeCard.getByRole("button", { name: "Delete Browser coffee" })).toBeVisible()
    await expect(ownerPage.getByRole("table", { name: "Products", exact: true })).toHaveCount(0)
    const pricing = catalog.getByRole("link", { name: "Pricing rules" })
    const pricingResponse = Promise.withResolvers<void>()
    const accountRequests: string[] = []
    const countAccountRequest = (request: { url(): string }) => {
      if (/\/api\/v1\/users\/[^/]+$/.test(new URL(request.url()).pathname)) accountRequests.push(request.url())
    }
    ownerPage.on("request", countAccountRequest)
    await ownerPage.route(/\/api\/v1\/pricing_rules\?/, async route => {
      await pricingResponse.promise
      await route.continue()
    }, { times: 1 })
    try {
      await pricing.click()
      await expect(ownerPage).toHaveURL(frontend + "/workspace/pricing")
      await expect(pricing).toHaveAttribute("aria-current", "page")
      await expect(catalog.locator('[aria-current="page"]')).toHaveCount(1)
      await expect(ownerPage.getByRole("heading", { name: "Pricing rules", exact: true })).toBeVisible()
      await expect(ownerPage.getByRole("status").filter({ hasText: "Loading pricing rules" })).toBeVisible()
      await expect(ownerPage.getByRole("navigation", { name: "breadcrumb" }).getByText("Pricing rules")).toBeVisible()
      expect(accountRequests).toEqual([])
      if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "catalog-tab-loading-mobile.png"), animations: "disabled" })
    } finally {
      pricingResponse.resolve()
      ownerPage.off("request", countAccountRequest)
    }
    await expect(pricing).toBeInViewport({ ratio: 0.95 })
    await expect(ownerPage.getByRole("button", { name: "Create pricing rule" })).toBeInViewport({ ratio: 1 })
    await expect(ownerPage.getByRole("region", { name: "Workspace content" }).getByText("No records found.", { exact: true })).toBeVisible()
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "catalog-tabs-mobile.png"), animations: "disabled" })
    await ownerPage.getByRole("button", { name: "Create pricing rule" }).click()
    const pricingForm = ownerPage.getByRole("dialog", { name: "Create pricing rule" })
    await pricingForm.getByLabel("Name", { exact: true }).fill("Courtesy discount")
    await pricingForm.getByRole("combobox", { name: "Type", exact: true }).click()
    await ownerPage.getByRole("option", { name: "Discount", exact: true }).click()
    await pricingForm.getByRole("combobox", { name: "Value type" }).click()
    await ownerPage.getByRole("option", { name: "Percent", exact: true }).click()
    await pricingForm.getByLabel("Value in basis points or minor units").fill("1000")
    await pricingForm.getByRole("button", { name: "Create", exact: true }).click()
    const pricingRow = ownerPage.getByRole("row").filter({ hasText: "Courtesy discount" })
    await pricingRow.getByRole("button", { name: "View", exact: true }).click()
    const pricingDetails = ownerPage.getByRole("dialog", { name: "Pricing rule details" })
    await expect(pricingDetails).toHaveAccessibleDescription("Courtesy discount")
    await expect(pricingDetails.getByText("10%", { exact: true })).toBeVisible()
    await expect(pricingDetails.getByText("Percentage", { exact: true })).toBeVisible()
    await expect(pricingDetails.getByText("Active", { exact: true })).toBeVisible()
    if (captureDir) {
      await ownerPage.screenshot({ path: join(captureDir, "pricing-details-mobile.png"), animations: "disabled" })
      await ownerPage.setViewportSize(ownerDesktop)
      await ownerPage.screenshot({ path: join(captureDir, "pricing-details-desktop.png"), animations: "disabled" })
    }
    await pricingDetails.getByRole("button", { name: "Close", exact: true }).click()
    await ownerPage.goBack()
    await expect(catalog.getByRole("link", { name: "Products" })).toHaveAttribute("aria-current", "page")
    await ownerPage.setViewportSize(ownerDesktop)
    await catalog.getByRole("link", { name: "Menus", exact: true }).click()
    const longDescription = "Breakfast dishes, hot drinks, and freshly made specials available every morning at the main counter."
    for (const [name, description] of [["Morning menu", longDescription], ["Evening menu", "Dinner specials"]]) {
      await ownerPage.getByRole("button", { name: "Create menu" }).click()
      const menuForm = ownerPage.getByRole("dialog", { name: "Create menu" })
      await menuForm.getByLabel("Name", { exact: true }).fill(name)
      await menuForm.getByLabel("Description", { exact: true }).fill(description)
      await menuForm.getByRole("button", { name: "Create", exact: true }).click()
      await expect(menuForm).toBeHidden()
    }
    const menuTable = ownerPage.getByRole("table", { name: "Menus", exact: true })
    await expect(menuTable.getByRole("columnheader", { name: "Description", exact: true })).toBeVisible()
    const shortText = menuTable.getByText("Dinner specials", { exact: true })
    await shortText.hover()
    await expect(shortText).not.toHaveAttribute("tabindex", "0")
    await expect(ownerPage.getByRole("tooltip")).toHaveCount(0)
    const clippedText = menuTable.getByText(longDescription, { exact: true })
    await expect(clippedText).toHaveAttribute("tabindex", "0")
    await expect(clippedText).toHaveCSS("text-overflow", "ellipsis")
    await clippedText.hover()
    const descriptionTooltip = ownerPage.getByRole("tooltip")
    await expect(descriptionTooltip).toHaveText(longDescription)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "menus-description-tooltip.png"), animations: "disabled" })
    await clippedText.press("Escape")
    await expect(descriptionTooltip).toBeHidden()
    const morningMenu = menuTable.getByRole("row", { name: /Morning menu/ })
    await morningMenu.getByRole("button", { name: "View", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Edit", exact: true }).click()
    const editMenu = ownerPage.getByRole("dialog", { name: "Edit menu" })
    await editMenu.getByRole("checkbox", { name: "Browser coffee", exact: true }).check()
    await editMenu.getByRole("button", { name: "Update", exact: true }).click()
    await expect(editMenu).toBeHidden()
    await morningMenu.getByRole("button", { name: "View", exact: true }).click()
    const menuActive = ownerPage.getByRole("dialog", { name: "Menu details" }).getByRole("switch", { name: "Status", exact: true })
    await menuActive.click()
    await expect(menuActive).toBeChecked()
    await ownerPage.getByRole("button", { name: "Publish menu", exact: true }).click()
    await expect(ownerPage.getByRole("link", { name: "Open public menu" })).toBeVisible()
    await menuActive.click()
    const deactivateMenu = ownerPage.getByRole("dialog", { name: "Deactivate menu" })
    await expect(deactivateMenu.getByText(/revokes its public link/)).toBeVisible()
    await deactivateMenu.getByRole("button", { name: "Cancel", exact: true }).click()
    await expect(menuActive).toBeChecked()
    const publicPath = (await ownerPage.getByRole("link", { name: "Open public menu" }).getAttribute("href"))!
    const publicContext = await browser.newContext()
    try {
      const publicPage = await publicContext.newPage()
      const publicRead = publicPage.waitForResponse(response => new URL(response.url()).pathname.startsWith("/api/v1/public/menus/"))
      await publicPage.goto(frontend + publicPath)
      expect((await publicRead).status()).toBe(200)
      await expect(publicPage.getByRole("heading", { name: "Morning menu", exact: true })).toBeVisible()
      await expect(publicPage.getByRole("heading", { name: "Browser coffee", exact: true })).toBeVisible()
      const menuSearch = publicPage.getByRole("search", { name: "Search menu" })
      await menuSearch.getByRole("searchbox").fill("definitely-no-such-menu-item")
      await menuSearch.getByRole("button", { name: "Search", exact: true }).click()
      await expect(publicPage.getByText("No items match these filters.")).toBeVisible()
      await expect(publicPage).toHaveURL(/q=definitely-no-such-menu-item/)
      await menuSearch.getByRole("button", { name: "Clear search" }).click()
      await expect(publicPage.getByRole("heading", { name: "Browser coffee", exact: true })).toBeVisible()
      await ownerPage.getByRole("button", { name: "Unpublish menu" }).click()
      await expect(ownerPage.getByRole("dialog", { name: "Menu details" })).toBeHidden()
      await publicPage.reload()
      await expect(publicPage.getByRole("heading", { name: "Menu unavailable" })).toBeVisible()
    } finally {
      await publicContext.close()
    }
    await ownerPage.getByRole("link", { name: "Operations", exact: true }).click()
    const inventoryView = ownerPage.getByRole("group", { name: "Inventory view" })
    const balances = inventoryView.getByRole("button", { name: "Stock balances" })
    const ledger = inventoryView.getByRole("button", { name: "Connected order ledger" })
    await expect(balances).toHaveAttribute("aria-pressed", "true")
    await expect(ownerPage.getByRole("region", { name: "Inventory summary" })).toBeVisible()
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "inventory-toolbar-desktop.png"), animations: "disabled" })
    await ledger.click()
    await expect(ownerPage).toHaveURL(frontend + "/workspace/inventory?view=ledger")
    await expect(ledger).toHaveAttribute("aria-pressed", "true")
    await expect(ownerPage.getByRole("searchbox", { name: "Search inventory" })).toHaveAttribute("placeholder", "Stock movement reason")
    await balances.click()
    await expect(ownerPage).toHaveURL(frontend + "/workspace/inventory")
    await ownerPage.getByRole("link", { name: "Orders", exact: true }).click()
    const orderActivity = ownerPage.getByRole("region", { name: "Order activity" })
    for (const label of ["Today’s orders", "Awaiting completion", "Completed today", "Cancelled today"]) {
      await expect(orderActivity.getByText(label, { exact: true })).toBeVisible()
    }
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "orders-summary-desktop.png"), animations: "disabled" })
    await ownerPage.getByRole("button", { name: "New order", exact: true }).click()
    const orderForm = ownerPage.getByRole("dialog", { name: "New order" })
    await orderForm.getByRole("searchbox", { name: "Search products" }).fill("Browser coffee")
    await orderForm.getByRole("button", { name: "Add Browser coffee", exact: true }).click()
    await expect(orderForm.getByRole("heading", { name: "Current draft items" })).toBeVisible()
    await expect(orderForm.getByRole("definition").filter({ hasText: "25.00" })).toHaveCount(3)
    await orderForm.getByRole("combobox", { name: "Menu", exact: true }).click()
    await ownerPage.getByRole("option", { name: "Morning menu", exact: true }).click()
    await orderForm.getByRole("button", { name: "Increase quantity for item 1" }).click()
    await expect(orderForm.getByRole("definition").filter({ hasText: "50.00" })).toHaveCount(3)
    await orderForm.getByRole("button", { name: "Decrease quantity for item 1" }).click()
    await orderForm.getByLabel("Discount in minor units").fill("100")
    await expect(orderForm.getByRole("definition").filter({ hasText: "24.00" })).toHaveCount(2)
    await orderForm.getByLabel("Discount in minor units").clear()
    await expect(orderForm.getByRole("definition").filter({ hasText: "25.00" })).toHaveCount(3)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "new-order-desktop.png"), animations: "disabled" })
    await orderForm.getByRole("button", { name: "Save draft" }).click()
    await expect(orderForm).toBeHidden()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    const order = ownerPage.getByRole("dialog", { name: "Order details" })
    await order.getByRole("button", { name: "Edit draft" }).click()
    const draft = ownerPage.getByRole("dialog", { name: "Edit order" })
    await expect(draft.getByLabel("Product 1")).not.toHaveValue("")
    await draft.getByLabel("Customer name").fill("Counter pickup")
    await expect(draft.getByRole("definition").filter({ hasText: "25.00" })).toHaveCount(3)
    await draft.getByRole("button", { name: "Save changes" }).click()
    await expect(draft).toBeHidden()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await order.getByRole("button", { name: "Confirm order" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Order confirmed.", { exact: true })).toBeVisible()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await order.getByRole("button", { name: "Edit order", exact: true }).click()
    await draft.getByLabel("Customer name").fill("Confirmed pickup")
    await expect(draft.getByRole("definition").filter({ hasText: "25.00" })).toHaveCount(3)
    await draft.getByRole("button", { name: "Save changes" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Order updated.", { exact: true })).toBeVisible()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await order.getByRole("button", { name: "Record payment" }).click()
    const paymentDialog = ownerPage.getByRole("dialog", { name: "Record payment" })
    await paymentDialog.getByRole("radio", { name: "Cash", exact: true }).check()
    await paymentDialog.getByRole("button", { name: "Record payment" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Payment recorded.", { exact: true })).toBeVisible()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await order.getByRole("button", { name: "Complete order" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Order completed.", { exact: true })).toBeVisible()
    await ownerPage.getByRole("button", { name: "View", exact: true }).click()
    await order.getByRole("link", { name: "View bill" }).click()
    await expect(ownerPage.getByRole("heading", { name: /^Bill / })).toBeVisible()
    await expect(ownerPage.getByRole("img", { name: "Bill retrieval QR code" })).toBeVisible()
    await expect(ownerPage.getByRole("row", { name: /Browser coffee/ }).getByRole("cell", { name: "₹25.00", exact: true })).toBeVisible()
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "bill-desktop.png"), animations: "disabled" })
    await ownerPage.getByRole("link", { name: "Back to orders" }).click()
    const orderSearch = ownerPage.getByRole("search", { name: "Search orders" })
    const statusFilter = orderSearch.getByLabel("Status", { exact: true })
    const queryBox = (await orderSearch.getByRole("searchbox").boundingBox())!
    const filterBox = (await statusFilter.boundingBox())!
    const submitBox = (await orderSearch.getByRole("button", { name: "Search", exact: true }).boundingBox())!
    expect(queryBox.x + queryBox.width).toBeLessThanOrEqual(filterBox.x)
    expect(filterBox.x + filterBox.width).toBeLessThanOrEqual(submitBox.x)
    expect(Math.abs(queryBox.y + queryBox.height / 2 - submitBox.y - submitBox.height / 2)).toBeLessThan(3)
    await statusFilter.click()
    await ownerPage.getByRole("option", { name: "Draft", exact: true }).click()
    await expect(ownerPage.getByText("No records match your search or filters.")).toBeVisible()
    await statusFilter.click()
    await ownerPage.getByRole("option", { name: "Completed", exact: true }).click()
    const ordersTable = ownerPage.getByRole("table")
    await expect(ordersTable.getByRole("cell", { name: "Completed", exact: true })).toBeVisible()
    const ordersDesktop = ownerPage.viewportSize()!
    if (captureDir) {
      await ownerPage.setViewportSize({ width: 1440, height: 900 })
      await ownerPage.screenshot({ path: join(captureDir, "orders-desktop.png"), animations: "disabled" })
    }
    await ownerPage.setViewportSize({ width: 320, height: 760 })
    const mobileOrder = ordersTable.getByRole("button", { name: /^View order / })
    await expect(mobileOrder).toBeInViewport({ ratio: 1 })
    expect(await ownerPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await ownerPage.setViewportSize({ width: 390, height: 844 })
    expect(await ownerPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "orders-mobile.png"), animations: "disabled" })
    await expect(mobileOrder).toBeInViewport({ ratio: 1 })
    await mobileOrder.click()
    await expect(order).toBeVisible()
    await expect(order).toHaveCSS("width", "382px")
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "order-sheet-mobile.png"), animations: "disabled" })
    await ownerPage.keyboard.press("Escape")
    await expect(order).toBeHidden()
    const notificationsUrl = /\/api\/v1\/notifications\?/
    await ownerPage.route(notificationsUrl, route => {
      const requested = Number(new URL(route.request().url()).searchParams.get("page"))
      return route.fulfill({ json: {
        status: "success", message: "Notifications fetched", data: [{
          uuid: requested === 1 ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          text: requested === 1 ? "New order received" : "Earlier order completed", read_at: null,
          created_time: new Date().toISOString(),
        }], pagination: { count: 25, current_page: requested, total_page_count: 2, total_record_count: 26 },
      } })
    })
    await ownerPage.getByRole("link", { name: "Open notifications" }).click()
    await expect(ownerPage).toHaveURL(/\/workspace\/notifications/)
    const firstNotice = ownerPage.getByRole("button", { name: /New order received/ })
    await firstNotice.click()
    await expect(firstNotice).toHaveAttribute("aria-expanded", "true")
    await expect(ownerPage.getByRole("button", { name: "Mark as read", exact: true })).toBeVisible()
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "notification-accordion-mobile.png"), animations: "disabled" })
    await ownerPage.getByRole("link", { name: "Go to next page" }).click()
    await expect(ownerPage.getByRole("button", { name: /Earlier order completed/ })).toBeVisible()
    await ownerPage.getByRole("link", { name: "Go to previous page" }).click()
    await expect(firstNotice).toBeVisible()
    await ownerPage.unroute(notificationsUrl)
    await ownerPage.goto(frontend + "/workspace/notifications", { waitUntil: "domcontentloaded" })
    const notificationSearch = ownerPage.getByRole("search", { name: "Search notifications" })
    const markRead = notificationSearch.getByRole("button", { name: "Mark all as read" })
    await expect(markRead).toBeInViewport({ ratio: 1 })
    const notificationInput = notificationSearch.getByRole("searchbox")
    const notificationBox = (await notificationInput.boundingBox())!
    const markReadBox = (await markRead.boundingBox())!
    expect(Math.abs(notificationBox.y + notificationBox.height / 2 - markReadBox.y - markReadBox.height / 2)).toBeLessThan(3)
    await ownerPage.route(url => url.pathname === "/api/v1/notifications/read-all", route => route.fulfill({
      status: 503, json: { status: "fail", data: [], message: "Could not mark notifications as read." },
    }), { times: 1 })
    await markRead.click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Could not mark notifications as read.", { exact: true })).toBeVisible()
    await markRead.click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Notifications marked as read.", { exact: true })).toBeVisible()
    await expect(ownerPage.getByRole("region", { name: "Workspace content" }).getByText("Notifications marked as read.")).toHaveCount(0)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "notifications-toast-mobile.png"), animations: "disabled" })
    await ownerPage.setViewportSize(ordersDesktop)
    const sales = ownerPage.getByRole("region", { name: "Trading overview" })
    const analyticsUrl = "**/api/v1/analytics?*"
    await ownerPage.route(analyticsUrl, route => route.fulfill({ status: 503, json: { message: "Unavailable" } }))
    await ownerPage.goto(frontend + "/dashboard")
    await expect(sales.getByRole("alert")).toContainText("Sales data couldn’t be loaded.")
    await expect(ownerPage.getByRole("region", { name: "Recent orders" }).getByText("Completed", { exact: true })).toBeVisible()
    await ownerPage.unroute(analyticsUrl)
    await sales.getByRole("button", { name: "Try again" }).click()
    await expect(sales.getByRole("region", { name: "Trading metrics" }).getByText("Paid sales", { exact: true })).toBeVisible()
    await expect(sales.getByRole("img", { name: /^Paid sales\./ }).locator("svg")).toBeVisible()
    await sales.getByRole("checkbox", { name: "Compare prior period" }).uncheck()
    await expect(sales.getByRole("button", { name: "Prior period", exact: true })).toHaveCount(0)
    await expect(sales.getByRole("combobox", { name: "Chart metric" })).toBeVisible()
    const download = ownerPage.waitForEvent("download")
    await sales.getByRole("group", { name: "Report options" }).getByRole("button", { name: "Export CSV" }).click()
    expect((await download).suggestedFilename()).toBe("trading-report.csv")
    const chart = sales.getByRole("img", { name: /^Order mix\./ })
    await expect(chart.locator("svg")).toBeVisible()
    await ownerPage.getByRole("combobox", { name: "Period", exact: true }).click()
    await ownerPage.getByRole("option", { name: "Today", exact: true }).click()
    await expect(chart.locator("svg")).toBeVisible()
    if (captureDir) {
      await ownerPage.setViewportSize({ width: 1487, height: 1058 })
      await ownerPage.screenshot({ path: join(captureDir, "dashboard-owner-desktop.png"), animations: "disabled" })
    }
    await ownerPage.setViewportSize({ width: 1280, height: 640 })
    await checkWorkspaceScroll(ownerPage)
    await expect(ownerPage.locator(".workspace-header")).toHaveCSS("height", "44px")
    await expect(ownerPage.locator('[data-slot="sidebar-container"]')).toHaveCSS("width", "176px")
    await expect(ownerPage.locator(".workspace-sidebar-header").getByText(business, { exact: true })).toBeVisible()
    await expect(ownerPage.getByRole("link", { name: "Bizly home" })).toHaveCount(0)

    await ownerPage.setViewportSize({ width: 390, height: 844 })
    await checkWorkspaceScroll(ownerPage)
    expect(await ownerPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await expect(ownerPage.locator(".workspace-header")).toHaveCSS("height", "42px")
    await expect(ownerPage.getByRole("navigation", { name: "Quick navigation" }).getByRole("link", { name: "Cash" })).toBeVisible()
    await ownerPage.getByRole("button", { name: "Toggle Sidebar" }).click()
    const mobileSidebar = ownerPage.getByRole("dialog", { name: "Sidebar" })
    await expect(mobileSidebar.getByText(business, { exact: true })).toBeVisible()
    await expect(mobileSidebar.getByRole("link", { name: "Bizly home" })).toHaveCount(0)
    await expect(mobileSidebar).toHaveCSS("width", "196px")
    await ownerPage.keyboard.press("Escape")
    await expect(mobileSidebar).toBeHidden()
    await ownerPage.getByRole("region", { name: "Workspace content" }).evaluate(element => { element.scrollTop = 0 })
    if (captureDir) {
      await ownerPage.screenshot({ path: join(captureDir, "dashboard-owner-mobile.png"), animations: "disabled", fullPage: true })
    }
    await ownerPage.setViewportSize(ordersDesktop)
    await ownerPage.getByRole("link", { name: "Analytics", exact: true }).click()
    await expect(ownerPage.getByRole("heading", { name: "Analytics" })).toBeVisible()
    await expect.poll(() => ownerPage.getByRole("region", { name: "Workspace content" }).evaluate(element => element.scrollTop)).toBe(0)
    await ownerPage.getByRole("button", { name: "Find a page" }).click()
    const finder = ownerPage.getByRole("dialog", { name: "Find a page" })
    await finder.getByRole("combobox", { name: "Search pages" }).fill("Audit log")
    await expect(finder.getByRole("option", { name: "Audit log" })).toBeVisible()
    await expect(finder.getByRole("option", { name: "Vendors", exact: true })).toHaveCount(0)
    if (captureDir) await ownerPage.screenshot({ path: join(captureDir, "workspace-page-finder.png"), animations: "disabled" })
    await ownerPage.keyboard.press("Escape")
    await expect(finder).toBeHidden()
    await ownerPage.getByRole("button", { name: "Columns", exact: true }).click()
    await expect(ownerPage.getByRole("button", { name: "Columns", exact: true })).toHaveAttribute("aria-pressed", "true")
    await expect(ownerPage.getByRole("img", { name: /^Paid sales\./ }).locator("svg")).toBeVisible()
    await expect(ownerPage.getByText("Order activity heatmap", { exact: true })).toBeVisible()
    for (const width of [1440, 390]) {
      await ownerPage.setViewportSize({ width, height: 900 })
      expect(await ownerPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      if (captureDir) {
        await ownerPage.getByText("Sales performance", { exact: true }).scrollIntoViewIfNeeded()
        await ownerPage.screenshot({ path: join(captureDir, `analytics-${width}.png`), animations: "disabled" })
      }
    }
    await ownerPage.setViewportSize(ordersDesktop)
    const salesBreakdown = ownerPage.getByRole("table", { name: "Analytics", exact: true })
    await expect(salesBreakdown.getByRole("cell", { name: /25\.00/ })).toHaveCount(3)
    await expect(ownerPage.getByRole("table", { name: "Sales by staff" }).getByRole("cell", { name: /25\.00/ })).toBeVisible()
    await ownerPage.getByRole("link", { name: "Management", exact: true }).click()
    await ownerPage.getByRole("link", { name: "Audit log", exact: true }).click()
    await ownerPage.getByLabel("Actor", { exact: true }).fill(email)
    await ownerPage.getByLabel("Event type", { exact: true }).fill("order.confirmed")
    await ownerPage.getByRole("button", { name: "Search", exact: true }).click()
    await expect(ownerPage.getByRole("table", { name: "Audit log" }).getByText("order.confirmed", { exact: true })).toBeVisible()
    await ownerPage.getByRole("link", { name: "Settings", exact: true }).click()
    const settings = ownerPage.getByRole("navigation", { name: "Settings tabs" })
    await settings.getByRole("link", { name: "Color palette" }).click()
    await expect(settings.getByRole("link", { name: "Color palette" })).toHaveAttribute("aria-current", "page")
    await expect(ownerPage.getByRole("button", { name: /Emerald Estate/ })).toBeVisible()
    await settings.getByRole("link", { name: "Workspace" }).click()
    await ownerPage.getByRole("button", { name: "Edit business profile" }).click()
    const profile = ownerPage.getByRole("dialog", { name: "Business profile" })
    await expect(profile.getByLabel("Business description")).toHaveValue("Roasts specialty coffee.")
    await expect(profile.getByLabel("Vendor logo URL")).toHaveValue(uploadedLogoPath)
    await profile.getByLabel("Business description").fill("Roasts and serves specialty coffee.")
    await profile.getByLabel("Vendor logo URL").fill("https://example.test/browser-logo.png")
    await profile.getByRole("button", { name: "Update", exact: true }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Business profile saved.", { exact: true })).toBeVisible()
    await profile.getByRole("button", { name: "Cancel" }).click()
    await ownerPage.getByRole("button", { name: "Check held uploads" }).click()
    const uploads = ownerPage.getByRole("dialog", { name: "Held uploads" })
    await expect(uploads.getByText("No account-related uploads to review.")).toBeVisible()
    await uploads.getByRole("button", { name: "Close" }).click()
    await ownerPage.getByRole("button", { name: "Request account deletion" }).click()
    const deletion = ownerPage.getByRole("dialog", { name: "Request account deletion" })
    await deletion.getByLabel("Reason").fill("Browser owner deletion request")
    await deletion.getByRole("button", { name: "Submit request" }).click()
    await expect(ownerPage.locator('[data-slot="toast-title"]').getByText("Deletion request submitted for platform review.", { exact: true })).toBeVisible()
    for (const [route, heading, summary] of [
      ["cash", "Cash sessions", "Session statuses"],
      ["locations", "Locations", "Locations summary"],
      ["devices", "Devices", "Devices summary"],
      ["reconciliation", "Reconciliation", "Reconciliation summary"],
    ]) {
      await ownerPage.goto(frontend + "/workspace/" + route)
      await expect(ownerPage.getByRole("heading", { name: heading, exact: true })).toBeVisible()
      await expect(ownerPage.getByRole("region", { name: summary, exact: true })).toBeVisible()
    }
    await ownerPage.goto(frontend + "/platform/vendors")
    await expect(ownerPage).toHaveURL(frontend + "/platform")
    expect(vendorPageErrors).toEqual([])
  } finally {
    await owner.close()
  }

  await page.getByRole("button", { name: "Refresh", exact: true }).click()
  await page.getByRole("button", { name: business }).click()
  const detail = vendorDrawer.getByRole("region", { name: "Vendor details" })
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()
  await expect(detail.getByText(/Browser owner deletion request/)).toBeVisible()
  await expect(detail.getByText("Roasts and serves specialty coffee.")).toBeVisible()
  await expect(detail.getByText("https://example.test/browser-logo.png", { exact: true })).toBeVisible()
  await detail.getByRole("button", { name: "Edit business profile" }).click()
  await detail.getByRole("tab", { name: "Upload image" }).click()
  await detail.getByLabel("Vendor logo image").setInputFiles(logo)
  await vendorDrawer.getByRole("button", { name: "Update", exact: true }).click()
  await expect(detail.getByText(uploadedLogoPath)).toBeVisible()
  await detail.getByRole("button", { name: "Manage images" }).click()
  await expect(detail.getByRole("button", { name: /^Vendor logo ·/ })).toHaveCount(2)
  await detail.getByRole("button", { name: "Record payment" }).click()
  await detail.getByLabel("Payment reference").fill("browser-payment")
  await detail.getByLabel("Amount in INR minor units").fill("1250")
  const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  await detail.getByLabel("Payment date and time").fill(localDate(new Date()))
  await detail.getByLabel("Expiry date and time").fill(localDate(new Date(Date.now() + 86400000)))
  await vendorDrawer.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/browser-payment · paid/)).toBeVisible()
  await detail.getByRole("button", { name: "Suspend" }).click()
  await detail.getByLabel("Reason").fill("Browser verification")
  await vendorDrawer.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Suspended · Database ready/i)).toBeVisible()
  await detail.getByRole("button", { name: "Resume" }).click()
  await detail.getByLabel("Reason").fill("Browser verification complete")
  await vendorDrawer.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()

  await detail.getByRole("button", { name: "Schedule deletion" }).click()
  await detail.getByLabel("Reason").fill("Browser deletion test")
  await detail.getByLabel("Type Browser Vendor to confirm").fill(business)
  await vendorDrawer.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Pending deletion · Database ready/i)).toBeVisible()
  await detail.getByRole("button", { name: "Restore" }).click()
  await detail.getByLabel("Reason").fill("Browser restore test")
  await vendorDrawer.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()

  await vendorDrawer.getByRole("button", { name: "Close", exact: true }).click()
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(frontend + "/platform")
  await page.goto(frontend + "/platform/overview")
  await expect(page).toHaveURL(frontend + "/platform")
})

test("platform recovery enrolls a passkey and later logins require it", async ({ page, context, request }) => {
  test.setTimeout(90_000)
  const api = "http://127.0.0.1:41097"
  const frontend = "http://localhost:4178"
  const oldLogin = await request.post(api + "/api/v1/platform/auth/sign-in", { data: {
    email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD,
  } })
  expect(oldLogin.ok()).toBe(true)
  const [oldSession] = (await oldLogin.json()).data
  const configured = await request.post(api + "/_fixture/enable-platform-passkey")
  const { setupCode } = await configured.json()
  const revoked = await request.get(api + "/api/v1/platform/auth/me", {
    headers: { Authorization: "Bearer " + oldSession.access_token },
  })
  expect(revoked.status()).toBe(401)
  const browser = await context.newCDPSession(page)
  await browser.send("WebAuthn.enable")
  await browser.send("WebAuthn.addVirtualAuthenticator", { options: {
    protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true,
    isUserVerified: true, automaticPresenceSimulation: true,
  } })
  const signIn = async () => {
    await page.getByLabel("Email or username").fill(process.env.SUPER_ADMIN_EMAIL!)
    await page.getByLabel("Password", { exact: true }).fill(process.env.SUPER_ADMIN_PASSWORD!)
    const responses = Promise.all([
      page.waitForResponse(response => response.url() === api + "/api/v1/platform/auth/sign-in" && response.request().method() === "POST"),
      page.waitForResponse(response => response.url() === api + "/api/v1/platform/auth/sign-in" &&
        response.request().method() === "POST" && !!response.request().postDataJSON()?.passkey_response),
    ])
    await page.getByRole("button", { name: "Sign in", exact: true }).click()
    for (const response of await responses) expect(response.status()).toBe(200)
    await expect(page).toHaveURL(frontend + "/platform/overview")
  }
  await page.goto(frontend + "/platform")
  await page.getByText("Set up or recover a passkey").click()
  await page.getByLabel("Administrator setup code").fill(setupCode)
  await signIn()
  const passwordOnly = await request.post(api + "/api/v1/platform/auth/sign-in", { data: {
    email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD,
  } })
  expect(passwordOnly.ok()).toBe(true)
  const [challenge] = (await passwordOnly.json()).data
  expect(challenge.passkey_mode).toBe("authenticate")
  expect(challenge.access_token).toBeUndefined()
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(frontend + "/platform")
  await signIn()
})
