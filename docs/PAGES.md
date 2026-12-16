# Bizly pages and their purpose

This inventory follows the [frontend route tree](../frontend/src/routeTree.gen.ts), [vendor navigation](../frontend/src/config/vendor-pages.json) and [platform navigation](../frontend/src/config/parent-pages.json). The [project overview](./PROJECT_OVERVIEW.md) explains how the pages fit into the business workflows.

## Sign-in and account access

| Page               | Route                      | Who uses it            | Purpose                                                                                                                                     |
| ------------------ | -------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendor sign-in     | `/<customer_code>/sign-in` | Vendor Owner and Staff | Open the correct vendor workspace and authenticate. The vendor provides the organization-specific link.                                     |
| Platform sign-in   | `/platform`                | Super Admin            | Sign in to platform administration. An existing platform session opens Platform Overview.                                                   |
| Vendor activation  | `/activate`                | Invited Vendor Owner   | Set the initial password using the activation link and prepare the account for its first sign-in.                                           |
| Account password   | `/account-password`        | Vendor Owner and Staff | Request a reset email, accept a staff invitation, set a new password from a reset link, or change the password on an authenticated account. |
| Sign-up            | `/sign-up`                 | Visitor                | Placeholder form for account registration. Vendor onboarding uses provisioning and invitation links.                                        |
| Email verification | `/validate`                | Visitor                | Placeholder form for entering a verification code. Verify and resend actions are unwired.                                                   |

## Platform administration

These pages require a Super Admin session.

| Page     | Route                | Purpose                                                                                                                                                                                       |
| -------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview | `/platform/overview` | Review platform health and trading operations, then follow up in Vendors or Plans.                                                                                                            |
| Vendors  | `/platform/vendors`  | Provision vendors, review activation and provisioning status, manage profiles and plans, record subscription payments, and review lifecycle actions such as suspension, deletion and restore. |
| Plans    | `/platform/plans`    | Review, create and edit subscription plans, including pricing, billing periods, availability, staff limits and location limits.                                                               |

## Vendor workspace

The access column describes who can open each page. The UI and API also check permissions for individual actions and apply location scope where relevant.

| Page                    | Route                       | Access                                  | Purpose                                                                                                                                                                                            |
| ----------------------- | --------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard               | `/dashboard`                | Owner and Staff                         | See recent orders and open common workspaces. Sales cards follow the account's Analytics access.                                                                                                   |
| Orders                  | `/workspace/orders`         | Owner and Staff                         | Browse orders by status, create or edit drafts, confirm sales, record payment, complete orders and open bills. Eligible users can cancel or return items, and Owners can record refund settlement. |
| Products                | `/workspace/products`       | Owner and Staff                         | Browse sellable items, variants, prices, availability and stock. Owners manage product records. Staff with `catalog.edit` can toggle availability.                                                 |
| Categories              | `/workspace/categories`     | Owner and Staff                         | Browse product categories. Owners organize products by maintaining categories and their display order.                                                                                             |
| Menus                   | `/workspace/menus`          | Owner and Staff                         | Build menus from products. Owners can publish a customer-facing link and QR code or revoke publication.                                                                                            |
| Pricing rules           | `/workspace/pricing`        | Owner                                   | Manage discounts, taxes and charges, including whether each rule applies automatically.                                                                                                            |
| Inventory               | `/workspace/inventory`      | Owner and Staff with `inventory.adjust` | Review balances by product and location and inspect the stock movement ledger.                                                                                                                     |
| Cash sessions           | `/workspace/cash`           | Owner and Staff                         | Open and close a drawer, record cash in and out, and view session history. Owners can review session details.                                                                                      |
| Reconciliation          | `/workspace/reconciliation` | Owner                                   | Review exceptions from stock, cash and device uploads and record how they were resolved.                                                                                                           |
| Catalog import          | `/workspace/imports`        | Owner                                   | Import catalog data from CSV or XLSX, review batch history and inspect per-row results.                                                                                                            |
| Analytics               | `/workspace/analytics`      | Owner and Staff with revenue visibility | Review order counts, paid sales, discounts, tax, charges and refunds by time period and location.                                                                                                  |
| Notifications           | `/workspace/notifications`  | Owner and Staff                         | Read operational alerts and mark messages as read.                                                                                                                                                 |
| Staff                   | `/workspace/staff`          | Owner                                   | Invite and manage team members, assign locations, and set permissions, discount limits and revenue visibility.                                                                                     |
| Locations               | `/workspace/locations`      | Owner and Staff                         | View business sites and the default location. Owners manage the location records.                                                                                                                  |
| Devices                 | `/workspace/devices`        | Owner                                   | Review device status and last sync, approve pending devices, publish snapshots and manage the device lifecycle.                                                                                    |
| Audit log               | `/workspace/audit`          | Owner                                   | Search recorded business actions and see the affected record, actor and time.                                                                                                                      |
| Settings                | `/settings`                 | Owner                                   | Finish workspace setup, maintain the business profile and images, review held uploads and request account deletion.                                                                                |
| Workspace color palette | `/settings/color-palette`   | Owner                                   | View the app's color reference from the Settings tabs.                                                                                                                                             |
| About                   | `/about`                    | Owner and Staff                         | Placeholder for product information. The route is hidden from the main navigation.                                                                                                                 |

New Order, Order Details, Record Payment, Cancel and Return open as panels within Orders. Setup opens from Settings. The vendor workspace uses a shared `/workspace/$section` route for its operational pages.

## Shared pages and routing states

| Page or state           | Route                                 | Who uses it                          | Purpose                                                                                                                            |
| ----------------------- | ------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Published menu          | `/public-menu/<token>`                | Customer or anyone with a valid link | Browse published menu items, images and prices without signing in.                                                                 |
| Bill                    | `/bill/<code>`                        | Authorized vendor users              | Retrieve a sale receipt, view line items and payment status, and print or save as PDF. The QR points to this protected route.      |
| Color palette reference | `/color-palette`                      | Visitor                              | View Bizly's palette outside the vendor workspace.                                                                                 |
| Workspace entry         | `/` and `/home`                       | Vendor users                         | Enter the vendor workspace. These routes redirect to Dashboard after the main layout's access checks.                              |
| Page not found          | Unmatched route, including `/sign-in` | Anyone                               | Explain that the page is unavailable. For `/sign-in`, ask for the organization-specific link because the customer code is missing. |
