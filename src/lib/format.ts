import { localTimeOf } from "./scheduling/time";
import type { Status } from "./scheduling/status";

export const fmtTime = (d: Date, tz: string) => localTimeOf(d, tz);

export function fmtDayShort(d: Date, tz: string) {
  return d.toLocaleDateString("pt-BR", { timeZone: tz, weekday: "short", day: "2-digit", month: "2-digit" });
}

/** "2026-11-05" → "quinta-feira, 5 de novembro" (data civil, sem fuso). */
export function fmtDateLong(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export const STATUS_LABEL: Record<Status, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluído",
  CANCELED: "Cancelado",
  NO_SHOW: "Não compareceu",
};

export const SALE_STATUS_LABEL = { PENDING: "Pendente", COMPLETED: "Finalizada", CANCELED: "Cancelada" } as const;

/** Rótulo do botão que leva a cada status. */
export const STATUS_ACTION: Record<Status, string> = {
  PENDING: "Voltar para pendente",
  CONFIRMED: "Confirmar",
  IN_PROGRESS: "Iniciar atendimento",
  COMPLETED: "Concluir",
  CANCELED: "Cancelar",
  NO_SHOW: "Não compareceu",
};
