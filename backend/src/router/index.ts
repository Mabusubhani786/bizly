import type { FastifyInstance } from "fastify";
import authController from "@/controllers/auth.controller.ts";
import customerController from "@/controllers/customer.controller.ts";
import { healthCheckHandler } from "@/controllers/health.controller.ts";
import jwtUserController from "@/controllers/jwt_user.controller.ts";
import roleController from "@/controllers/role.controller.ts";
import userController from "@/controllers/user.controller.ts";

/**
 * Every route is mounted under this one prefix. Change it here and the whole
 * API moves with it.
 */
const API_PREFIX = "/api/v1";

const route = (path: string): string => `${API_PREFIX}${path}`;

const pingHandler = async () => {
  return "pong\n";
};

const registerRoutes = async (server: FastifyInstance) => {
  server.get(route("/ping"), pingHandler);
  server.get(route("/health"), healthCheckHandler);

  // Auth: sign-in / refresh / revoke / validate.
  server.post(route("/auth/sign-in"), authController.signIn);
  server.post(route("/auth/refresh"), authController.refresh);
  server.post(route("/auth/revoke"), authController.revoke);
  server.get(route("/auth/me"), authController.me);

  // Legacy aliases from the pre-/api/v1 layout.
  server.post(route("/jwt_user/token"), jwtUserController.createToken);
  server.post(route("/jwt_user/refresh"), jwtUserController.refreshToken);
  server.post(route("/jwt_user/revoke"), jwtUserController.revokeToken);

  server.post(route("/users"), userController.create);
  server.get(route("/users"), userController.getAll);
  server.get(route("/users/:id"), userController.getById);
  server.put(route("/users/:id"), userController.update);
  server.patch(route("/users/:id"), userController.update);
  server.delete(route("/users/:id"), userController.remove);

  // Customer (parent DB). `validate` takes customer_code in the POST body, so it
  // no longer collides with the `/customers/:customer_code` param route and needs
  // no ordering guarantee.
  server.post(route("/customers/validate"), customerController.validate);
  server.get(route("/customers/:customer_code"), customerController.getByCode);

  server.get(route("/roles"), roleController.getAll);
  server.get(route("/roles/:role_code"), roleController.getByCode);
};

export default registerRoutes;
