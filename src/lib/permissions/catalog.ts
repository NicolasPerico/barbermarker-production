// Catálogo central de permissões. Só a plataforma cria códigos aqui; o seed os grava no banco.

export const PERMISSIONS = [
  { code: "staff.list", module: "equipe", description: "Listar funcionários" },
  { code: "staff.invite", module: "equipe", description: "Convidar funcionários" },
  { code: "staff.edit", module: "equipe", description: "Editar funcionários" },
  { code: "staff.remove", module: "equipe", description: "Remover funcionários" },
  { code: "groups.manage", module: "equipe", description: "Gerenciar grupos de permissões" },
  { code: "agenda.view", module: "agenda", description: "Visualizar agenda" },
  { code: "appointments.manage", module: "agenda", description: "Gerenciar agendamentos de todos" },
  { code: "schedule.manage", module: "agenda", description: "Gerenciar expediente, bloqueios e horário da barbearia" },
  { code: "services.manage", module: "serviços", description: "Gerenciar serviços" },
  { code: "products.manage", module: "estoque", description: "Gerenciar produtos" },
  { code: "stock.manage", module: "estoque", description: "Gerenciar estoque" },
  { code: "sales.view", module: "vendas", description: "Visualizar todas as vendas" },
  { code: "sales.create", module: "vendas", description: "Registrar vendas" },
  { code: "sales.finalize", module: "vendas", description: "Finalizar, cancelar e estornar vendas" },
  { code: "finance.view", module: "financeiro", description: "Visualizar financeiro e faturamento" },
  { code: "finance.manage", module: "financeiro", description: "Lançar e baixar receitas e despesas" },
  { code: "reports.view", module: "relatórios", description: "Visualizar relatórios de operação (agenda, clientes, estoque)" },
  { code: "audit.view", module: "equipe", description: "Visualizar auditoria" },
  { code: "shop.settings", module: "barbearia", description: "Editar a página e os dados da barbearia" },
  { code: "billing.view", module: "plano", description: "Ver plano, uso e cobranças da assinatura e pedir troca de plano" },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

export const PERMISSION_CODES: ReadonlySet<string> = new Set(PERMISSIONS.map((p) => p.code));
