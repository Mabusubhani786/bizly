import RestController from "@/helper/rest.controller.ts";
import Product, { type IProduct } from "@/schemas/product.schema.ts";

class ProductController extends RestController<IProduct, Partial<IProduct>> {
  protected override readonly model = Product;
  protected override get hasSoftDelete(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["name", "description", "sku"];
  }

  constructor() {
    super({
      tableName: "products",
      schema: "products",
      lookupID: "_id",
      searchAble: true,
      orderBy: "name",
    });
  }
}

export default new ProductController();
