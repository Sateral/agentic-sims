import { Progress } from "@/components/ui/progress";

export function ProgressBar({ value }: { value: number }) {
  return <Progress value={Math.round(value * 100)} className="h-1.5" />;
}
