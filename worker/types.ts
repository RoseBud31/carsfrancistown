import type { Role } from "../src/shared/constants";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: AuthUser;
  };
};
