import { COLOR_OPTIONS } from '../lib/colors';

export function ColorPicker({
  value,
  onChange,
}: {
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const options = [...COLOR_OPTIONS, ...value.filter((color) => !COLOR_OPTIONS.includes(color))];

  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
        Color
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((color) => (
          <label
            key={color}
            className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 has-[:checked]:border-action has-[:checked]:font-semibold"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-action"
              checked={value.includes(color)}
              onChange={(e) =>
                onChange(
                  e.target.checked ? [...value, color] : value.filter((item) => item !== color),
                )
              }
            />
            {color}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
