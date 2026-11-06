export function Field({
  label,
  name,
  errors,
  children,
}: {
  label: string;
  name: string;
  errors?: string[];
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm text-neutral-300">
        {label}
      </label>
      {children}
      {errors?.map((e) => (
        <p key={e} id={`${name}-error`} role="alert" className="mt-1.5 text-[13px] text-red-400">
          {e}
        </p>
      ))}
    </div>
  );
}
