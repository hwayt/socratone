import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

// "2026-11-01" -> the start of that day in the viewer's time zone, as an ISO string. Empty or invalid -> null.
export const sinceToIso = (since?: string): string | null => {
  if (!since || !/^\d{4}-\d{2}-\d{2}$/.test(since)) return null;
  const d = new Date(`${since}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

interface Props {
  value: string;
  onChange: (value: string) => void;
}

export const AnalyticsSinceFilter = ({ value, onChange }: Props) => (
  <div className="flex flex-wrap items-center gap-2">
    <Label htmlFor="analytics-since" className="text-sm">Show data since</Label>
    <Input
      id="analytics-since"
      type="date"
      value={value}
      max={new Date().toLocaleDateString("en-CA")}
      onChange={(e) => onChange(e.target.value)}
      className="w-auto"
    />
    {value && (
      <Button variant="ghost" size="sm" onClick={() => onChange("")}>Clear</Button>
    )}
  </div>
);
