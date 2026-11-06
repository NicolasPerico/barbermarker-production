import { Prisma } from "@prisma/client";

/**
 * As colunas DateTime do Prisma são "timestamp without time zone" gravadas em UTC.
 * Em SQL manual, comparar com um parâmetro Date deixaria o fuso da sessão do banco interferir.
 * Estes auxiliares fixam tudo em UTC e convertem para o fuso da barbearia só onde se pede.
 */
export const utcParam = (d: Date) => Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/** Coluna (UTC) → horário local da barbearia. `column` vem sempre do código, nunca do usuário. */
export const localTs = (column: string, tz: string) => Prisma.sql`((${Prisma.raw(`"${column}"`)} AT TIME ZONE 'UTC') AT TIME ZONE ${tz})`;
