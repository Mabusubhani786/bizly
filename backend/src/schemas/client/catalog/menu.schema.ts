/**
 * Special menu (F-10) with the F-23 public QR surface.
 *
 * `public_token` is the only customer scope on the unauthenticated public route —
 * the one place §8's "customer scope comes from the session" rule does not apply.
 * It is 24 cryptographically random bytes, base64url-encoded, so it cannot be
 * guessed or enumerated.
 *
 * The public response is built from an explicit allow-list in the service layer
 * (name, description, price, image). It is never assembled by stripping fields
 * off this document, because that would leak every new field added here by
 * default. `menuItems.price_minor` is deliberately separate from
 * `Product.price`: a menu price applies only inside that menu (EC-15).
 */

import mongoose, { Schema } from "mongoose";
import { randomBytes } from "node:crypto";
import {
  actorFields,
  optionalMoneyField,
  softDeleteFields,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export const MENU_ITEM_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export interface IMenuItem {
  product_id: mongoose.Types.ObjectId;
  /** Overrides the product price inside this menu only. Null = use product price. */
  price_minor: number | null;
  display_order: number;
}

export interface IMenu {
  customer_id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  image_url?: string;
  menu_items: IMenuItem[];
  display_order: number;

  is_active: boolean;
  /** F-23: a menu with zero products cannot be activated (FR-027). */
  is_published: boolean;
  /** F-23: 24 random bytes, base64url. Sparse — absent until published. */
  public_token?: string;

  /** F-10 schedule is an `[A]` assumption; stored now, applied in P4+. */
  active_days: number[];
  active_from?: string;
  active_to?: string;

  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type MenuDocument = mongoose.Document<unknown, object, IMenu> & IMenu;

const menuItemSchema = new Schema<IMenuItem>(
  {
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    price_minor: { ...optionalMoneyField(), default: null },
    display_order: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

export const menuSchema = new Schema<MenuDocument>(
  {
    customer_id: customerField(),
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    image_url: { type: String, trim: true, maxlength: 500 },
    // Embedded, not referenced: read together with the menu and bounded (stack §9).
    menu_items: { type: [menuItemSchema], default: [] },
    display_order: { type: Number, default: 0, min: 0 },

    is_active: { type: Boolean, default: true },
    is_published: { type: Boolean, default: false },
    public_token: { type: String, trim: true },

    active_days: { type: [Number], default: [], enum: MENU_ITEM_DAYS },
    active_from: { type: String, trim: true, maxlength: 5 },
    active_to: { type: String, trim: true, maxlength: 5 },

    ...softDeleteFields(),
    ...actorFields(),
  },
  { ...timestampOptions, collection: "menu" }
);

menuSchema.index(
  { customer_id: 1, name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
// The single hottest read in F-23: unauthenticated, so it must never scan.
menuSchema.index({ public_token: 1 }, { unique: true, sparse: true });

/** Generates a fresh public token, e.g. on publish or on FR-073 regeneration. */
export const generatePublicToken = (): string =>
  randomBytes(24).toString("base64url");
