export type Role = "garcom" | "cozinha" | "gerente";
export type Usuario = { id: string; login: string; role: Role };
export type Sessao = { token: string; usuario: Usuario };
export type LoginPayload = { login: string; senha: string };
