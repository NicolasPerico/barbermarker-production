import type { PermissionCode } from "./catalog";

// Grupos criados automaticamente em toda barbearia nova. O dono pode editar ou apagar.
export const DEFAULT_GROUPS: { name: string; description: string; codes: PermissionCode[] }[] = [
  {
    name: "Gerente",
    description: "Opera a barbearia no dia a dia, sem mexer em grupos nem no financeiro.",
    codes: [
      "staff.list", "agenda.view", "appointments.manage", "schedule.manage", "services.manage", "products.manage",
      "stock.manage", "sales.view", "sales.create", "sales.finalize", "reports.view",
    ],
  },
  {
    name: "Recepcionista",
    description: "Cuida da agenda e acompanha as vendas.",
    codes: ["agenda.view", "appointments.manage", "sales.view", "sales.create"],
  },
  {
    name: "Barbeiro",
    description: "Atende a própria agenda, cuida do próprio expediente e registra vendas para conferência.",
    codes: ["agenda.view", "sales.create"],
  },
];
