import RestController from "@/helper/rest.controller.ts";
import Category, { type ICategory } from "@/schemas/category.schema.ts";

/** `hasSoftDelete` keeps deleted rows out of reads and makes DELETE a flag flip. */
class CategoryController extends RestController<ICategory, Partial<ICategory>> {
  protected override readonly model = Category;
  protected override get hasSoftDelete(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["name", "description"];
  }

  constructor() {
    super({
      tableName: "categories",
      schema: "categories",
      lookupID: "_id",
      searchAble: true,
      orderBy: "display_order",
    });
  }
}

export default new CategoryController();
