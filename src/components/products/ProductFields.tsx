import { Field } from "@/components/forms/Field";
import { centsToInput } from "@/lib/money";

type Values = {
  name: string;
  internalCode: string | null;
  barcode: string | null;
  category: string | null;
  unit: string;
  description: string | null;
  costCents: number;
  priceCents: number;
  minStock: number;
};

export function ProductFields({ idPrefix, values, showInitial }: { idPrefix: string; values?: Values; showInitial?: boolean }) {
  const id = (n: string) => `${idPrefix}-${n}`;
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nome" name={id("name")}>
          <input id={id("name")} name="name" defaultValue={values?.name} required className="field" />
        </Field>
        <Field label="Categoria (opcional)" name={id("category")}>
          <input id={id("category")} name="category" defaultValue={values?.category ?? ""} placeholder="Pomadas, óleos…" className="field" />
        </Field>
        <Field label="Preço de venda (R$)" name={id("price")}>
          <input id={id("price")} name="price" inputMode="decimal" defaultValue={values ? centsToInput(values.priceCents) : ""} placeholder="39,90" required className="field" />
        </Field>
        <Field label="Preço de custo (R$, opcional)" name={id("cost")}>
          <input id={id("cost")} name="cost" inputMode="decimal" defaultValue={values ? centsToInput(values.costCents) : ""} className="field" />
        </Field>
        <Field label="Código interno (opcional)" name={id("internalCode")}>
          <input id={id("internalCode")} name="internalCode" defaultValue={values?.internalCode ?? ""} className="field" />
        </Field>
        <Field label="Código de barras (opcional)" name={id("barcode")}>
          <input id={id("barcode")} name="barcode" inputMode="numeric" defaultValue={values?.barcode ?? ""} className="field" />
        </Field>
        <Field label="Unidade" name={id("unit")}>
          <input id={id("unit")} name="unit" defaultValue={values?.unit ?? "un"} maxLength={10} className="field" />
        </Field>
        <Field label="Avisar quando o estoque chegar a" name={id("minStock")}>
          <input id={id("minStock")} name="minStock" type="number" min={0} defaultValue={values?.minStock ?? 2} required className="field" />
        </Field>
        {showInitial && (
          <Field label="Estoque inicial" name={id("initialQuantity")}>
            <input id={id("initialQuantity")} name="initialQuantity" type="number" min={0} defaultValue={0} className="field" />
          </Field>
        )}
      </div>
      <Field label="Descrição (opcional)" name={id("description")}>
        <textarea id={id("description")} name="description" rows={2} defaultValue={values?.description ?? ""} className="field" />
      </Field>
    </>
  );
}
