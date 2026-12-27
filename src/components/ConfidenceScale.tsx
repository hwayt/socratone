import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { CONFIDENCE_LABELS } from "@/lib/surveys";

interface ConfidenceScaleProps {
  id: string;
  value: number | null;
  onChange: (value: number | null) => void;
}

/** 1-5 interview-confidence picker, with the end labels shown and every label available to screen readers. */
export const ConfidenceScale = ({ id, value, onChange }: ConfidenceScaleProps) => (
  <div className="space-y-1">
    <ToggleGroup
      id={id}
      type="single"
      variant="outline"
      value={value ? String(value) : ""}
      onValueChange={(v) => onChange(v ? Number(v) : null)}
      className="justify-start"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <ToggleGroupItem key={n} value={String(n)} aria-label={`${n}: ${CONFIDENCE_LABELS[n]}`} className="w-10">
          {n}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
    <div className="flex justify-between text-xs text-muted-foreground max-w-[14.5rem]">
      <span>{CONFIDENCE_LABELS[1]}</span>
      <span>{CONFIDENCE_LABELS[5]}</span>
    </div>
  </div>
);
