import { Repeat } from "lucide-react";

interface RepeatSectionProps {
  value: boolean; // true = every day
  onChange: (next: boolean) => void;
}

const OPTIONS: { value: boolean; label: string }[] = [
  { value: false, label: "Once" },
  { value: true, label: "Every day" },
];

function RepeatSection({ value, onChange }: RepeatSectionProps) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
        Repeat
      </p>
      <div className="mt-2 flex gap-1 rounded-2xl bg-gray-50 p-1">
        {OPTIONS.map((option) => {
          const isSelected = value === option.value;
          return (
            <button
              key={option.label}
              type="button"
              onClick={() => onChange(option.value)}
              aria-pressed={isSelected}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-medium transition-colors ${
                isSelected
                  ? "bg-white text-emerald-800 shadow-sm"
                  : "text-gray-500"
              }`}
            >
              {option.value && <Repeat className="h-3.5 w-3.5" />}
              {option.label}
            </button>
          );
        })}
      </div>
      {value && (
        <p className="mt-1.5 text-xs text-gray-400">
          Comes back every day at the same time, starting on the due date.
        </p>
      )}
    </div>
  );
}

export default RepeatSection;
