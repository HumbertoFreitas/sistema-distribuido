export const roles = ['garcom', 'cozinha', 'gerente'] as const;
export type Role = typeof roles[number];
export interface AuthUser { id: string; login: string; senhaHash: string; role: Role }
export type PublicUser = Omit<AuthUser, 'senhaHash'>;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const isRole = (value: unknown): value is Role => roles.includes(value as Role);
export function parseUsers(raw: string | undefined): AuthUser[] {
  const data: unknown = JSON.parse(raw ?? 'null');
  if (!Array.isArray(data) || !data.length) throw new Error('Invalid auth configuration');
  const logins = new Set<string>();
  const ids = new Set<string>();
  return data.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid user');
    const u = value as Record<string, unknown>;
    if (!isUuid(u.id) || typeof u.login !== 'string' || !u.login.trim() || !isRole(u.role)
      || typeof u.senhaHash !== 'string' || !/^\$2[aby]\$(0[4-9]|[12][0-9]|3[01])\$[./A-Za-z0-9]{53}$/.test(u.senhaHash)) throw new Error('Invalid user');
    const login = u.login.trim();
    if (logins.has(login) || ids.has(u.id)) throw new Error('Duplicate user');
    logins.add(login); ids.add(u.id);
    return { id: u.id, login, senhaHash: u.senhaHash, role: u.role };
  });
}
export function publicUser({ id, login, role }: AuthUser): PublicUser { return { id, login, role }; }
