/**
 * menu (SCHEMA.md §3.6) — a special menu with the F-23 public QR surface.
 *
 * `public_token` is the only unauthenticated entry point in the system, so it is
 * 24 cryptographically random bytes base64url-encoded: not guessable and not
 * enumerable. Sparse, because it is null until the menu is first published.
 *
 * The public response is built from an explicit allow-list (name, description,
 * price, image) in the service layer, never by stripping fields off this
 * document — stripping leaks every field added here later, by default.
 *
 * `items[].price_minor` is deliberately separate from `Product.price_minor`: a
 * menu price applies only inside that menu (EC-15).
 */

import mongoose, { Schema, type Model } from "mongoose";
import { randomBytes } from "node:crypto";
import {
  deletedField,
  optionalMoneyField,
  timestampOptions,
} from "./shared/fields.ts";

export interface IMenuItem {
  product_id: mongoose.Types.ObjectId;
  /** Snapshot, kept in step on rename (§4). */
  name: string;
  /** Overrides the product price inside this menu only. null = use product price. */
  price_minor: number | null;
  display_order: number;
}

export interface IMenu {
  name: string;
  description?: string;
  is_active: boolean;
  /** F-23: the public QR page is live. */
  is_published: boolean;
  public_token?: string;

  items: IMenuItem[];
  is_deleted: boolean;

  created_date?: Date;
  updated_date?: Date;
}

export type MenuDocument = mongoose.Document<unknown, object, IMenu> & IMenu;

const menuItemSchema = new Schema<IMenuItem>(
  {
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    /** Snapshot, kept in step on rename (§4). */
    name: { type: String, required: true, trim: true, maxlength: 200 },
    /** Overrides the product price inside this menu only. null = use product price. */
    price_minor: { ...optionalMoneyField(), default: null },
    display_order: { type: Number, default: 0, min: 0 },
  },
  // `_id: false` so an item is not addressable on its own — it only means
  // something as part of its menu. `product_id` is the natural key.
  { _id: false }
);

export const menuSchema = new Schema<MenuDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },

    is_active: { type: Boolean, default: true },
    is_published: { type: Boolean, default: false },
    public_token: { type: String, trim: true },

    // Embedded, not referenced: read together with the menu and bounded (§1.4).
    items: { type: [menuItemSchema], default: [] },

    ...deletedField(),
  },
  { ...timestampOptions, collection: "menu" }
);

menuSchema.index(
  { name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
// The hottest read in the system: unauthenticated, so it must never scan.
menuSchema.index({ public_token: 1 }, { unique: true, sparse: true });

/** Generates a fresh public token, e.g. on publish or on regeneration. */
export const generatePublicToken = (): string => randomBytes(24).toString("base64url");

export const Menu: Model<MenuDocument> =
  (mongoose.models.Menu as Model<MenuDocument>) ??
  mongoose.model<MenuDocument>("Menu", menuSchema);

export default Menu;
