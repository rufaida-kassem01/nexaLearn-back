export abstract class RoleReader {
  abstract isAdmin(userId: string): Promise<boolean>;
  abstract hasRole(userId: string, roleName: string): Promise<boolean>;
}

export const ROLE_READER = Symbol('ROLE_READER');
