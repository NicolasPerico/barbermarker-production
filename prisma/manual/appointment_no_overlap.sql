-- Trava no banco: um profissional não pode ter dois agendamentos ativos sobrepostos,
-- mesmo com requisições simultâneas. Pode rodar quantas vezes quiser (é idempotente).
--
-- As colunas do Prisma (DateTime) são "timestamp without time zone" gravadas em UTC.
-- Por isso usamos tsrange: tstzrange exigiria converter fuso, e o PostgreSQL recusa
-- expressões dependentes de fuso dentro de uma constraint.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment" DROP CONSTRAINT IF EXISTS appointment_no_overlap;

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_no_overlap
  EXCLUDE USING gist (
    "professionalId" WITH =,
    tsrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('CANCELED', 'NO_SHOW'));
