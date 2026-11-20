import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function NewWorkOrderButton({ customer, location, here = false, className }: { customer?: string | undefined; location?: string | undefined; here?: boolean; className?: string }) {
  return <Button asChild className={cn("min-h-11 w-full md:w-auto", className)}><Link to="/work-orders/new" search={{ ...(customer ? { customer } : {}), ...(location ? { location } : {}) }}><Plus />{here ? "New work order here" : "New work order"}</Link></Button>;
}