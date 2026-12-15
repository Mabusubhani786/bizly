# M13 · Bulk import

**PRD coverage** — F-22. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Vendor owners open **Operations → Catalog import**. The page guides them through categories, products, menus, pricing rules, and inventory in dependency order. Each step has a CSV template, file preview, explicit import action, and row results. Owners can skip steps and review earlier batches and download their reports below the wizard.

- [Backend entry point](../../../backend/src/controllers/import.controller.ts)
- [Guided import page](../../../frontend/src/components/pages/catalog-import.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · import_batch, import_row, category, product, menu, stock_movement

## File formats and order

Use CSV, XLS, XLSX, or JSON up to 512 KB. For Excel, put the template headers in the first worksheet. A JSON array supplies rows for one step. A combined JSON file, such as the [tiffin catalog](../../../backend/drizzle/seeds/tiffin-catalog.json), can be reused across all five steps.

To upload the tiffin catalog one step at a time, use these files in an INR workspace. Product prices and fixed pricing rules are in paise. Percentage rule values are in basis points. Choose the stock location in the Inventory step.

| Step | JSON file |
| --- | --- |
| Categories | [01-categories.json](../../../backend/drizzle/seeds/tiffin-catalog/01-categories.json) |
| Products | [02-products.json](../../../backend/drizzle/seeds/tiffin-catalog/02-products.json) |
| Menus | [03-menus.json](../../../backend/drizzle/seeds/tiffin-catalog/03-menus.json) |
| Pricing rules | [04-pricing-rules.json](../../../backend/drizzle/seeds/tiffin-catalog/04-pricing-rules.json) |
| Inventory | [05-inventory.json](../../../backend/drizzle/seeds/tiffin-catalog/05-inventory.json) |

1. **Categories** must exist before products refer to their names.
2. **Products** use SKUs to match records and serve as references in later steps. Enter spreadsheet prices in the workspace currency.
3. **Menus** refer to product SKUs. New menus start unpublished.
4. **Pricing rules** use the rule type and name. Spreadsheet percentages use ordinary percentages, such as `10` for 10%.
5. **Inventory** matches tracked SKUs at the selected location. Spreadsheet stock values are physical counts. Opening counts from a combined catalog JSON apply only when there is no stock history for that product at the location.

### Sizes and stock units

Use a distinct SKU and price for each sellable size. Set `variant_name` to the label shown at checkout, `stock_unit` to the unit used to count inventory, and `units_per_sale` to the amount deducted for one sale. Existing SKUs default to one `unit` per sale. Use a new SKU to change a product’s stock unit or conversion.

| Sellable size | Stock unit | Units per sale |
| --- | --- | ---: |
| Half plate, full plate, or 4-piece plate | `piece` | 1, 2, or 4 per SKU |
| Single, full, or family biryani | `portion` | 1, 2, or 4 per SKU |
| 250 g, 500 g, or 1 kg grocery pack | `gram` | 250, 500, or 1,000 per SKU |
| 500 ml bottle | `millilitre` | 500 |

Enter opening stock and low-stock thresholds in the stock unit. A count of 2,000 grams covers four sales of a 500 g pack for that SKU. Each SKU has its own stock allocation, including when two sizes use the same ingredients.

`POST /api/v1/import_batches/preview` checks the file structure and row identities before any writes. `POST /api/v1/import_batches` validates workspace references and saves valid rows in the signed-in owner’s tenant. Open the row report to correct and retry failed rows. Repeating an identical completed upload returns its original report.

Deploy the vendor migrations for pricing-rule import history and sellable product sizes with the backend release.

## Acceptance checks

Test invalid whole-file input, mixed valid/invalid rows, corrected-file reupload, exact money amounts, and tenant isolation.
