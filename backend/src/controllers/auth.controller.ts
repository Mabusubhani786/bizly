/**
 * The auth endpoints already exist and work in jwt_user.controller.ts. This is
 * a thin alias so the router can expose them as /api/v1/auth/* without copying
 * ~300 lines of token logic into a second home.
 *
 * ponytail: alias layer, not a reimplementation. If the endpoints ever need
 * auth-specific behaviour that jwt_user.controller shouldn't own, move the
 * implementation here and delete the old one — don't maintain both.
 */
import jwtUserController from "@/controllers/jwt_user.controller.ts";

export default {
  /** POST /api/v1/auth/sign-in  { user_name | email | identifier, password } */
  signIn: jwtUserController.createToken,
  /** POST /api/v1/auth/refresh { refresh_token } -> rotates the pair */
  refresh: jwtUserController.refreshToken,
  /** POST /api/v1/auth/revoke  { access_token, refresh_token? } */
  revoke: jwtUserController.revokeToken,
  /** GET  /api/v1/auth/me      Authorization: Bearer <access_token> */
  me: jwtUserController.me,
};
