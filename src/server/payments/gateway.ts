import { randomBytes } from "node:crypto";
import { centsToReais, reaisToCents } from "@/lib/billing/gateway";

/**
 * Gateway de pagamento da assinatura. Duas implementações:
 * - "asaas": API v3 do Asaas (sandbox ou produção), cobrança recorrente com Pix, boleto e cartão
 *   na página de pagamento do próprio Asaas (dado de cartão nunca passa pelo nosso servidor).
 * - "fake": modo de teste local, sem conta e sem rede. Cria faturas e permite "simular pagamento".
 *   Recusado em produção.
 */

export type GatewayPayment = {
  id: string;
  subscriptionId: string | null;
  externalReference: string | null;
  status: string;
  deleted: boolean;
  amountCents: number;
  dueDate: string; // YYYY-MM-DD
  paymentDate: string | null;
  invoiceUrl: string | null;
  billingType: string | null;
};

export type PixCode = { image: string | null; payload: string; expiresAt: string | null };

export interface Gateway {
  readonly name: "asaas" | "fake";
  readonly label: string;
  ensureCustomer(i: { externalReference: string; name: string; document: string; email: string; phone?: string | null }): Promise<string>;
  createSubscription(i: {
    customerId: string;
    amountCents: number;
    nextDueDate: string;
    description: string;
    externalReference: string;
  }): Promise<{ id: string; payments: GatewayPayment[] }>;
  updateSubscription(id: string, i: { amountCents: number; description: string }): Promise<void>;
  cancelSubscription(id: string): Promise<void>;
  listSubscriptionPayments(id: string): Promise<GatewayPayment[]>;
  /** Confere o pagamento direto na fonte (não confia só no corpo do webhook). null = não dá para conferir. */
  getPayment(id: string): Promise<GatewayPayment | null>;
  pixCode(paymentId: string): Promise<PixCode | null>;
}

export class GatewayError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

// ───────────── Asaas ─────────────

type AsaasPayment = {
  id: string;
  subscription?: string | null;
  externalReference?: string | null;
  status: string;
  deleted?: boolean;
  value: number;
  dueDate: string;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  invoiceUrl?: string | null;
  billingType?: string | null;
};

export function fromAsaasPayment(p: AsaasPayment): GatewayPayment {
  return {
    id: p.id,
    subscriptionId: p.subscription ?? null,
    externalReference: p.externalReference ?? null,
    status: p.status,
    deleted: !!p.deleted,
    amountCents: reaisToCents(p.value),
    dueDate: p.dueDate,
    paymentDate: p.paymentDate ?? p.clientPaymentDate ?? p.confirmedDate ?? null,
    invoiceUrl: p.invoiceUrl ?? null,
    billingType: p.billingType ?? null,
  };
}

class AsaasGateway implements Gateway {
  readonly name = "asaas" as const;
  readonly label: string;
  private readonly base: string;

  constructor(
    private readonly apiKey: string,
    env: string,
  ) {
    const prod = env === "production";
    this.base = prod ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
    this.label = prod ? "Asaas" : "Asaas (sandbox)";
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: {
          access_token: this.apiKey,
          "Content-Type": "application/json",
          "User-Agent": "BarberMarker/1.0",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
    } catch (e) {
      throw new GatewayError(`Sem resposta do Asaas (${(e as Error).name}).`);
    }
    const text = await res.text();
    const data = text ? (JSON.parse(text) as unknown) : {};
    if (!res.ok) {
      const errors = (data as { errors?: { description?: string }[] }).errors;
      throw new GatewayError(errors?.map((e) => e.description).join(" ") || `Asaas respondeu ${res.status}.`, res.status);
    }
    return data as T;
  }

  async ensureCustomer(i: { externalReference: string; name: string; document: string; email: string; phone?: string | null }) {
    const found = await this.call<{ data: { id: string }[] }>("GET", `/customers?externalReference=${encodeURIComponent(i.externalReference)}&limit=1`);
    const body = {
      name: i.name,
      cpfCnpj: i.document,
      email: i.email,
      mobilePhone: i.phone ? i.phone.replace(/\D/g, "") : undefined,
      externalReference: i.externalReference,
    };
    if (found.data[0]) {
      await this.call("PUT", `/customers/${found.data[0].id}`, body);
      return found.data[0].id;
    }
    return (await this.call<{ id: string }>("POST", "/customers", body)).id;
  }

  async createSubscription(i: { customerId: string; amountCents: number; nextDueDate: string; description: string; externalReference: string }) {
    const sub = await this.call<{ id: string }>("POST", "/subscriptions", {
      customer: i.customerId,
      billingType: "UNDEFINED", // o cliente escolhe Pix, boleto ou cartão na página do Asaas
      value: centsToReais(i.amountCents),
      nextDueDate: i.nextDueDate,
      cycle: "MONTHLY",
      description: i.description,
      externalReference: i.externalReference,
    });
    return { id: sub.id, payments: await this.listSubscriptionPayments(sub.id) };
  }

  async updateSubscription(id: string, i: { amountCents: number; description: string }) {
    await this.call("PUT", `/subscriptions/${id}`, { value: centsToReais(i.amountCents), description: i.description, updatePendingPayments: true });
  }

  async cancelSubscription(id: string) {
    try {
      await this.call("DELETE", `/subscriptions/${id}`);
    } catch (e) {
      if (e instanceof GatewayError && e.status === 404) return; // já não existe
      throw e;
    }
  }

  async listSubscriptionPayments(id: string) {
    const r = await this.call<{ data: AsaasPayment[] }>("GET", `/subscriptions/${id}/payments?limit=20`);
    return r.data.map(fromAsaasPayment);
  }

  async getPayment(id: string) {
    try {
      return fromAsaasPayment(await this.call<AsaasPayment>("GET", `/payments/${id}`));
    } catch (e) {
      if (e instanceof GatewayError && e.status === 404) return null;
      throw e;
    }
  }

  async pixCode(paymentId: string): Promise<PixCode | null> {
    try {
      const r = await this.call<{ encodedImage: string; payload: string; expirationDate?: string }>("GET", `/payments/${paymentId}/pixQrCode`);
      return { image: `data:image/png;base64,${r.encodedImage}`, payload: r.payload, expiresAt: r.expirationDate ?? null };
    } catch {
      return null;
    }
  }
}

// ───────────── Modo de teste ─────────────

const fakeId = (p: string) => `${p}_${randomBytes(8).toString("hex")}`;

class FakeGateway implements Gateway {
  readonly name = "fake" as const;
  readonly label = "Modo de teste (sem cobrança real)";
  async ensureCustomer(i: { externalReference: string }) {
    return `fake_cus_${i.externalReference}`;
  }
  async createSubscription(i: { amountCents: number; nextDueDate: string; externalReference: string }) {
    const id = fakeId("fake_sub");
    return { id, payments: [fakePayment(id, i.externalReference, i.amountCents, i.nextDueDate)] };
  }
  async updateSubscription() {}
  async cancelSubscription() {}
  async listSubscriptionPayments() {
    return []; // não há servidor remoto: o estado vive só nas nossas faturas
  }
  async getPayment() {
    return null;
  }
  async pixCode(paymentId: string): Promise<PixCode> {
    return { image: null, payload: `00020126580014BR.GOV.BCB.PIX-TESTE-${paymentId}`, expiresAt: null };
  }
}

export function fakePayment(subscriptionId: string, externalReference: string, amountCents: number, dueDate: string, status = "PENDING"): GatewayPayment {
  return {
    id: fakeId("fake_pay"),
    subscriptionId,
    externalReference,
    status,
    deleted: false,
    amountCents,
    dueDate,
    paymentDate: null,
    invoiceUrl: null,
    billingType: "UNDEFINED",
  };
}

/** Gateway configurado, ou null (cobrança manual, como na Fase 7). */
export function getGateway(): Gateway | null {
  const kind = (process.env.PAYMENT_GATEWAY ?? "").trim().toLowerCase();
  if (kind === "asaas") {
    // As chaves do Asaas começam com "$aact_"; o carregador do .env trata "$" como variável e estraga a chave.
    // Por isso aceitamos a chave sem o "$" inicial e recolocamos aqui.
    const raw = process.env.ASAAS_API_KEY?.trim();
    const key = raw?.startsWith("aact_") ? `$${raw}` : raw;
    if (!key) {
      console.error("[pagamentos] PAYMENT_GATEWAY=asaas sem ASAAS_API_KEY: cobrança automática desligada.");
      return null;
    }
    return new AsaasGateway(key, (process.env.ASAAS_ENV ?? "sandbox").trim());
  }
  if (kind === "fake") {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_FAKE_GATEWAY !== "1") {
      console.error("[pagamentos] PAYMENT_GATEWAY=fake é recusado em produção.");
      return null;
    }
    return new FakeGateway();
  }
  return null;
}
