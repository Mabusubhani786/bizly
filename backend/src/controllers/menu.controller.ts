import RestController from "@/helper/rest.controller.ts";
import Menu, { type IMenu } from "@/schemas/menu.schema.ts";

/**
 * No public-menu endpoint here. F-23 reads a menu by `public_token` with no
 * authentication, and that route must build its response from an explicit
 * allow-list — not from this document with fields stripped, which would leak
 * everything added here later. It belongs in its own controller when it ships.
 */
class MenuController extends RestController<IMenu, Partial<IMenu>> {
  protected override readonly model = Menu;
  protected override get hasSoftDelete(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["name", "description"];
  }

  constructor() {
    super({
      tableName: "menus",
      schema: "menus",
      lookupID: "_id",
      searchAble: true,
      orderBy: "name",
    });
  }
}

export default new MenuController();
