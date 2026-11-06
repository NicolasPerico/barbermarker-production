export type ActionState =
  | { ok?: boolean; message?: string; errors?: Record<string, string[]>; link?: string }
  | undefined;
