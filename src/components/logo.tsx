import { Scissors } from "lucide-react";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  size = "md",
  showText = true,
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
  showText?: boolean;
}) {
  const icon = {
    sm: "h-5 w-5",
    md: "h-6 w-6",
    lg: "h-8 w-8",
  }[size];
  const text = {
    sm: "text-base",
    md: "text-lg",
    lg: "text-2xl",
  }[size];

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <span className="flex items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-sm">
        <Scissors className={cn(icon, "p-1")} strokeWidth={2.4} />
      </span>
      {showText && (
        <span className={cn("font-bold tracking-tight", text)}>
          ADS<span className="text-brand">BARBER</span>
        </span>
      )}
    </div>
  );
}
