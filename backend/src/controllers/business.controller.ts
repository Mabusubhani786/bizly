import { eq } from "drizzle-orm";
import RestController, { RequestError } from "@/helper/rest.controller.ts";
import { business } from "../../drizzle/schema.ts";

export default new RestController(business, {
  resource: "business",
  singleton: { upsertOn: business.business_key },
  filter: () => eq(business.business_key, "business"),
  writable: ["name", "business_description", "logo_url", "address", "phone", "email", "country", "timezone", "currency_code",
    "currency_exponent", "tax_registration_number", "receipt_header", "receipt_footer",
    "week_starts_on", "negative_stock_policy", "return_window_days", "setup_completed"],
  preSave(values) {
    if (values.business_description && values.business_description.length > 500) {
      throw new RequestError("Business description must be at most 500 characters.");
    }
    if (values.logo_url && !/^https?:\/\/[^\s]+$/i.test(values.logo_url)) {
      throw new RequestError("Invalid logo URL");
    }
    if (values.country !== undefined) values.country = values.country.toUpperCase();
    if (values.currency_code !== undefined) values.currency_code = values.currency_code.toUpperCase();
    if (values.email != null) values.email = values.email.toLowerCase();
  },
});
