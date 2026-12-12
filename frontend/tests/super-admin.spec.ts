import { expect, test } from "@playwright/test"

const chrome = process.env.BIZLY_CHROME_EXECUTABLE
if (chrome) test.use({ launchOptions: { executablePath: chrome } })

test("platform admin provisions a vendor and its owner activates the account", async ({ page, browser, request }) => {
  test.setTimeout(90_000)
  page.setDefaultTimeout(10_000)
  const frontend = "http://127.0.0.1:4178"
  const business = "Browser Vendor"
  const email = "browser-owner@example.test"
  const password = "BrowserOwner!2026"

  await page.goto(frontend + "/platform")
  await page.getByLabel("Email or username").fill(process.env.SUPER_ADMIN_EMAIL!)
  await page.getByLabel("Password", { exact: true }).fill(process.env.SUPER_ADMIN_PASSWORD!)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible()

  const accountUrl = "**/api/v1/platform/auth/me"
  await page.route(accountUrl, route => route.fulfill({ status: 503, json: { message: "Platform sign-in is unavailable" } }))
  await page.goto(frontend + "/platform")
  await expect(page.getByRole("status")).toContainText("We couldn’t verify your session")
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible()
  await page.unroute(accountUrl)
  await page.reload()
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible()

  await page.getByRole("link", { name: "Plans" }).click()
  await page.getByRole("button", { name: "Create plan" }).click()
  const planEditor = page.getByRole("dialog", { name: "Create plan" })
  await planEditor.getByLabel("Plan name").fill("Browser Plan")
  await planEditor.getByLabel("Plan code").fill("browser")
  await planEditor.getByRole("button", { name: "Save plan" }).click()
  await expect(page.getByRole("heading", { name: "Browser Plan" })).toBeVisible()
  const planCard = page.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "Browser Plan", exact: true }) })
  await planCard.getByRole("button", { name: "View plan" }).click()
  const planViewer = page.getByRole("dialog", { name: "Browser Plan" })
  await expect(planViewer.getByText("browser", { exact: true })).toBeVisible()
  await planViewer.getByRole("button", { name: "Edit plan" }).click()
  const updatePlan = page.getByRole("dialog", { name: "Edit Browser Plan" })
  await expect(updatePlan.getByRole("checkbox", { name: "Available for assignment" })).toBeChecked()
  await updatePlan.getByRole("combobox", { name: "Billing period" }).selectOption("yearly")
  await updatePlan.getByRole("button", { name: "Save plan" }).click()
  await expect(planCard.getByText("Active · yearly")).toBeVisible()

  const vendorsUrl = /\/api\/v1\/platform\/vendors\?/
  const vendorResponse = Promise.withResolvers<void>()
  await page.route(vendorsUrl, async route => {
    await vendorResponse.promise
    await route.continue()
  }, { times: 1 })
  const desktop = page.viewportSize()!
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("link", { name: "Vendors" }).waitFor({ state: "hidden" })
  await page.getByRole("button", { name: "Toggle Sidebar" }).click()
  try {
    await page.getByRole("link", { name: "Vendors" }).click()
    await expect(page.getByRole("dialog")).toBeHidden()
    await expect(page).toHaveURL(/\/platform\/vendors/)
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toHaveText("Vendors")
    await expect(page.getByRole("region", { name: "Loading Vendors" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Plans", exact: true })).toHaveCount(0)
  } finally {
    vendorResponse.resolve()
  }
  await page.getByRole("button", { name: "Create vendor" }).click()
  const form = page.getByRole("dialog", { name: "Create vendor" })
  await expect(form).toBeVisible()
  expect((await form.boundingBox())?.width).toBe(390)
  await form.getByLabel("Business name").fill(business)
  await form.getByLabel("Business type", { exact: true }).selectOption("other")
  await form.getByLabel("Custom business type").fill("Coffee roaster")
  await form.getByLabel("Business description").fill("Roasts specialty coffee.")
  await form.getByLabel("Vendor logo URL").fill("https://example.test/browser-logo.png")
  await form.getByLabel("Owner name").fill("Browser Owner")
  await form.getByLabel("Owner email").fill(email)
  await form.getByLabel("Owner phone").fill("+919876543210")
  await form.getByLabel("Plan", { exact: true }).selectOption({ label: "Browser Plan" })
  await form.getByRole("button", { name: "Create vendor" }).click()
  const vendorDrawer = page.getByRole("dialog", { name: business })
  await expect(vendorDrawer.getByRole("region", { name: "Vendor details" })).toBeVisible()
  await expect(vendorDrawer.getByText("Coffee roaster", { exact: true })).toBeVisible()
  await expect(vendorDrawer.getByText("https://example.test/browser-logo.png", { exact: true })).toBeVisible()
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
  try {
    const ownerPage = await owner.newPage()
    await ownerPage.goto(activation)
    await ownerPage.getByLabel("Password", { exact: true }).fill(password)
    await ownerPage.getByLabel("Confirm password").fill(password)
    await ownerPage.getByRole("button", { name: "Activate account" }).click()
    await ownerPage.getByRole("link", { name: "Sign in to your workspace" }).click()
    await ownerPage.getByLabel("Email or username").fill(email)
    await ownerPage.getByLabel("Password", { exact: true }).fill(password)
    await ownerPage.getByRole("button", { name: "Sign in", exact: true }).click()
    await expect(ownerPage).not.toHaveURL(/sign-in$/)
    await ownerPage.getByRole("link", { name: "Settings", exact: true }).click()
    await ownerPage.getByRole("button", { name: "Edit business profile" }).click()
    const profile = ownerPage.getByRole("dialog", { name: "Business profile" })
    await expect(profile.getByLabel("Business description")).toHaveValue("Roasts specialty coffee.")
    await profile.getByLabel("Business description").fill("Roasts and serves specialty coffee.")
    await profile.getByRole("button", { name: "Save business profile" }).click()
    await expect(profile.getByText("Business profile saved.")).toBeVisible()
    await profile.getByRole("button", { name: "Close" }).click()
    await ownerPage.getByRole("button", { name: "Check held uploads" }).click()
    const uploads = ownerPage.getByRole("dialog", { name: "Held uploads" })
    await expect(uploads.getByText("No account-related uploads to review.")).toBeVisible()
    await uploads.getByRole("button", { name: "Close" }).click()
    await ownerPage.getByRole("button", { name: "Request account deletion" }).click()
    const deletion = ownerPage.getByRole("dialog", { name: "Request account deletion" })
    await deletion.getByLabel("Reason").fill("Browser owner deletion request")
    await deletion.getByRole("button", { name: "Submit request" }).click()
    await expect(ownerPage.getByText("Deletion request submitted for platform review.")).toBeVisible()
    await ownerPage.goto(frontend + "/platform/vendors")
    await expect(ownerPage).toHaveURL(frontend + "/platform")
  } finally {
    await owner.close()
  }

  await page.getByRole("button", { name: "Refresh", exact: true }).click()
  await page.getByRole("button", { name: business }).click()
  const detail = vendorDrawer.getByRole("region", { name: "Vendor details" })
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()
  await expect(detail.getByText(/Browser owner deletion request/)).toBeVisible()
  await expect(detail.getByText("Roasts and serves specialty coffee.")).toBeVisible()
  await detail.getByRole("button", { name: "Manage images" }).click()
  await detail.getByLabel("Image file").setInputFiles({
    name: "vendor-logo.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXx0AAAAASUVORK5CYII=", "base64"),
  })
  await detail.getByRole("button", { name: "Upload image" }).click()
  await expect(detail.getByRole("button", { name: /^Vendor logo ·/ })).toBeVisible()
  await detail.getByRole("button", { name: "Record payment" }).click()
  await detail.getByLabel("Payment reference").fill("browser-payment")
  await detail.getByLabel("Amount in INR minor units").fill("1250")
  const localDate = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  await detail.getByLabel("Payment date and time").fill(localDate(new Date()))
  await detail.getByLabel("Expiry date and time").fill(localDate(new Date(Date.now() + 86400000)))
  await detail.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/browser-payment · paid/)).toBeVisible()
  await detail.getByRole("button", { name: "Suspend" }).click()
  await detail.getByLabel("Reason").fill("Browser verification")
  await detail.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Suspended · Database ready/i)).toBeVisible()
  await detail.getByRole("button", { name: "Resume" }).click()
  await detail.getByLabel("Reason").fill("Browser verification complete")
  await detail.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()

  await detail.getByRole("button", { name: "Schedule deletion" }).click()
  await detail.getByLabel("Reason").fill("Browser deletion test")
  await detail.getByLabel("Type Browser Vendor to confirm").fill(business)
  await detail.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Pending deletion · Database ready/i)).toBeVisible()
  await detail.getByRole("button", { name: "Restore" }).click()
  await detail.getByLabel("Reason").fill("Browser restore test")
  await detail.getByRole("button", { name: "Confirm" }).click()
  await expect(detail.getByText(/Active · Database ready/i)).toBeVisible()

  await vendorDrawer.getByRole("button", { name: "Close", exact: true }).click()
  await page.getByRole("button", { name: "Sign out" }).click()
  await expect(page).toHaveURL(frontend + "/platform")
  await page.goto(frontend + "/platform/overview")
  await expect(page).toHaveURL(frontend + "/platform")
})
