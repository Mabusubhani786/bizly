# Bizly multi-vendor roles, pages, and layout

This inventory reflects the current working tree. Each vendor has its own workspace. Owners and Staff share vendor routes, with access determined by the signed-in organization, account role, and applicable grants. [Implemented feature overview](MULTI_VENDOR_PROJECT_OVERVIEW.md)

## Account roles

| Role | Scope | Responsibilities | Entry |
| --- | --- | --- | --- |
| Super Admin (`SUPER_ADMIN`, ID 1) | Parent platform | Manages vendors, plans, onboarding, subscriptions, account lifecycle, and health. Reviews aggregate operations through Platform Overview. | `/platform` → `/platform/overview` |
| Vendor Owner (`VENDOR_OWNER`, ID 2) | One vendor | Manages the vendor's business profile, staff, locations, devices, catalog, pricing, stock, sales, cash review, analytics, reconciliation, and audit history. | `/<customer_code>/sign-in` → `/dashboard` or `/settings` when setup is required |
| Vendor Staff (`VENDOR_STAFF`, ID 3) | One vendor and assigned locations for scoped operations | Takes orders, records payments, and uses cash sessions. Owners control additional action permissions, discount limits, and access to revenue. | `/<customer_code>/sign-in` → `/dashboard` |

Customers and visitors use public or token-based routes. A prepared device uses the assigned Owner or Staff account and an offline PIN. [Role definitions](../backend/src/modules/role.definitions.ts) · [Tenant access rules](../backend/src/router/tenant-access.ts)

### Staff permissions

| Requirement | Access it grants |
| --- | --- |
| `catalog.edit` | Change product availability. |
| `inventory.adjust` | Open Inventory, read stock balances and the ledger, and record permitted stock adjustments. |
| `order.edit` | Edit eligible orders. |
| `order.cancel` | Cancel eligible orders. |
| `order.return` | Record permitted returns. |
| Revenue visibility | Open Analytics and see the revenue sections governed by this setting. |
| Discount limits and location assignments | Set the Staff account's discount ceiling and the sites available for location-scoped work. |

## Screen layouts

| Layout | Sidebar and header | Main content |
| --- | --- | --- |
| Platform | Bizly Platform sidebar with a Platform entry. Its footer shows the Color palette link, account details, and Sign out. The header has a sidebar toggle, breadcrumbs, and Find a page. | A scrollable content region with Overview, Vendors, and Plans tabs. Health appears on cards, Vendors has a paginated directory, and Plans uses paginated cards. Create, view, and edit actions open side panels where available. |
| Vendor workspace | Bizly sidebar with the organization code when expanded. It collapses to icons on desktop and opens as a drawer on mobile. The footer account menu offers Change password and Log out, plus Settings for Owners. The header has a sidebar toggle, breadcrumbs, Find a page, Notifications, and a theme control. | The content region scrolls below the header. Sidebar groups open their first accessible page and display permitted child tabs. Searchable lists offer filters and live search where supported, with pagination and side panels where available. |
| Account and standalone pages | Account, public, bill, and offline screens sit outside the platform and vendor sidebars. | Account screens use form layouts. Published Menu and Bill have dedicated views. Offline sales has PIN unlock, device sales, and sync status. |

[Platform layout](../frontend/src/routes/__platformLayout.tsx) · [Vendor layout](../frontend/src/routes/__mainLayout.tsx) · [Workspace header](../frontend/src/components/workspace-header.tsx)

Find a page opens with Ctrl+K or Cmd+K and lists pages available to the signed-in role.

Both workspaces use the Atelier Palatial v20 reference’s 44 px desktop header and 176 px sidebar. The sidebar collapses to an 80 px icon rail. At 820 px and below, the 42 px header, 196 px drawer, and role-specific bottom navigation take over. Appearance is available from both headers and offers the reference’s eight light and eight dark themes.

Record details, forms, and checkout open in a full-height sheet anchored to the right edge. The sheet fills the viewport width on mobile. Its body scrolls independently while the footer keeps Close or Cancel and the record actions within reach.

Manrope is used for navigation, body text, tables, and charts. Playfair Display is used for page and display headings. The reference also supplies the brand mark, navigation glyphs, and common action icons. Account screens use a photographic split layout on desktop and a single form panel on mobile. [Reference stylesheet](../UI_UX_Reference/bizly-ui/css/compact.css)

## Navigation by role

| Role | Sidebar in display order |
| --- | --- |
| Super Admin | Platform |
| Vendor Owner | Dashboard → Orders → Catalog → Operations → Analytics → Notifications → Management → Settings |
| Vendor Staff | Dashboard → Orders → Catalog → Operations → Analytics when revenue visibility is enabled → Notifications → Management |

### Super Admin pages

| Tab | Route | Page contents and actions |
| --- | --- | --- |
| Overview | `/platform/overview` | Platform health, vendor and plan counts, background jobs, and aggregate trading and sync figures. |
| Vendors | `/platform/vendors` | Search and filter by business type, status, or plan. Create vendors, review account and site details, manage media, record subscription payments, change plans, and review onboarding and lifecycle actions. |
| Plans | `/platform/plans` | Search by name or code and filter by availability. Create, view, and edit plans with staff and location limits, price, currency, billing period, and availability. |

### Vendor workspace pages

| Group | Page and route | Access | Page contents and actions |
| --- | --- | --- | --- |
| Standalone | Dashboard · `/dashboard` | Owner, Staff | Recent orders, Owner shortcuts, and Staff shift tools. Owners and Staff with revenue access also see Trading overview, with trend and order mix cards below the filters and metrics. |
| Standalone | Orders · `/workspace/orders` | Owner, Staff | Four order-count cards appear before search, status filters, and the table. New order opens a drawer with checkout fields, a searchable product catalog, cart quantities, and live totals. Edits, confirmations, external payments, cancellations, and returns follow the order lifecycle and applicable permissions. |
| Catalog | Products · `/workspace/products` | Owner, Staff | Search products, prices, variants, availability, and stock information. Owners maintain products. Staff can change availability with the catalog grant. |
| Catalog | Categories · `/workspace/categories` | Owner, Staff | Browse categories. Owners maintain names, descriptions, display order, and active state. |
| Catalog | Menus · `/workspace/menus` | Owner, Staff | Browse menus. Owners manage products, prices and schedules, and publish or revoke links and QR codes. |
| Catalog | Pricing rules · `/workspace/pricing` | Owner | Manage discounts, taxes, and charges. |
| Operations | Inventory · `/workspace/inventory` | Owner, Staff with `inventory.adjust` | Switch between stock balances and the connected order ledger. View stock health and replenishment charts for the current balances page. Record permitted adjustments. |
| Operations | Cash sessions · `/workspace/cash` | Owner, Staff | Prepare a browser device, open or close a drawer, record cash movements, and view cash session history. Authorized session reviewers can see the cash movement chart. |
| Operations | Reconciliation · `/workspace/reconciliation` | Owner | Review and resolve eligible stock, cash, and device sync exceptions. |
| Operations | Catalog import · `/workspace/imports` | Owner | Preview and import catalog data and location stock counts, then review batch history and download row results. |
| Standalone | Analytics · `/workspace/analytics` | Owner, Staff with revenue visibility | Period and location filters and trading metrics sit above the trend, order mix, heatmap, and breakdown charts. Empty periods show a zero trend and a neutral order mix. The report includes refunds, sync freshness, and top products. Owners also see sales by staff. |
| Standalone | Notifications · `/workspace/notifications` | Owner, Staff | Search personal notices and mark one or all as read. |
| Management | Staff · `/workspace/staff` | Owner | Manage Staff profiles, invitations, permissions, discount limits, revenue visibility, and assigned locations. |
| Management | Locations · `/workspace/locations` | Owner, Staff | Owners manage sites. Staff view their assigned sites. |
| Management | Devices · `/workspace/devices` | Owner | Review readiness and last sync, approve devices, publish snapshots, suspend, or retire a device. |
| Management | Audit log · `/workspace/audit` | Owner | Filter actions by UTC date range, actor, and event type. |
| Settings | Workspace · `/settings` | Owner | Complete setup, manage the business profile and images, review held uploads, or request vendor account deletion. |
| Settings | Color palette · `/settings/color-palette` | Owner | View the theme reference inside the workspace. |

Tabs in each group follow the order shown above. For Staff, Catalog opens Products, Operations opens Inventory when granted and Cash sessions otherwise, and Management opens Locations. [Platform navigation](../frontend/src/config/parent-pages.json) · [Vendor navigation](../frontend/src/config/vendor-pages.json)

## Pages outside the sidebar

| Page | Route | Access and layout |
| --- | --- | --- |
| Platform sign-in | `/platform` | Super Admin form with passkey setup and recovery. |
| Vendor sign-in | `/<customer_code>/sign-in` | Owner and Staff form scoped to the organization code. Uses vendor branding when available. |
| Vendor activation | `/activate` | Invited Owner sets a password using a valid activation link. |
| Account password | `/account-password` | Request a password reset, accept a Staff invitation, reset a password, or change the current password. |
| Offline sales | `/offline-device` | Assigned operator unlocks a prepared browser with its PIN. The page shows saved sales, local bills, connectivity, pending receipts, and sync controls. |
| Published menu | `/public-menu/<token>` | Anyone with a valid link can browse prices and search the published menu. Menus published with category labels also provide category filters. |
| Protected bill | `/bill/<code>` | Authorized vendor users can view a bill from Orders or a QR link and print or save it as a PDF. |
| Color palette | `/color-palette` | Public theme reference linked from the Platform footer. |
| Sign-up and Email verification | `/sign-up`, `/validate` | Visitors see instructions for opening a vendor activation or Staff invitation link. |
| About | `/about` | Owner and Staff can open this informational page directly. |
| Workspace entry | `/`, `/home` | Redirects the signed-in vendor user to Dashboard. |
| Missing page | Unmatched routes, including `/sign-in` | The bare vendor sign-in path explains that an organization-specific link is required. |

The vendor layout redirects accounts that require a password change to Account password. An incomplete Owner setup redirects Dashboard to Settings. Restricted vendor pages redirect to Dashboard. Signed-out platform visitors are sent to Platform sign-in. [Route tree](../frontend/src/routeTree.gen.ts)
