import { cache } from "react";
import { db } from "@/lib/db";

/** Quantidade de notificações não lidas (para o contador do menu). Uma consulta por requisição. */
export const unreadCount = cache((userId: string) =>
  db.notification.count({ where: { userId, channel: "IN_APP", readAt: null } }),
);
