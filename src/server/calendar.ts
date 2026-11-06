import type { CalendarEvent } from "@/lib/integrations";

export function appointmentCalendarEvent(a: {
  id: string;
  startsAt: Date;
  endsAt: Date;
  barbershop: { name: string; addressLine: string | null; city: string | null; state: string | null };
  service: { name: string };
  professional: { displayName: string | null; user: { name: string } };
}): CalendarEvent {
  const pro = a.professional.displayName ?? a.professional.user.name;
  return {
    uid: a.id,
    title: `${a.service.name} na ${a.barbershop.name}`,
    description: `${a.service.name} com ${pro}. Para cancelar, use Meus agendamentos no BarberMarker.`,
    location: [a.barbershop.name, a.barbershop.addressLine, a.barbershop.city, a.barbershop.state].filter(Boolean).join(", "),
    startsAt: a.startsAt,
    endsAt: a.endsAt,
  };
}
