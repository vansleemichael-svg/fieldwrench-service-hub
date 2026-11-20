import { useState } from "react";
import { Check, Circle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Mirrors adminCreateAccount's existing 8–200 character validation. Renders as two side-by-side fields. idPrefix keeps field ids unique when rendered more than once on a page. */
export function AccountPasswords({ idPrefix = "nu" }: { idPrefix?: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const lengthOk = password.length >= 8 && password.length <= 200;
  const matches = password.length > 0 && confirm === password;

  return <>
    <div className="min-w-0 space-y-1">
      <Label htmlFor={`${idPrefix}-pw`}>Password</Label>
      <div className="relative">
        <Input id={`${idPrefix}-pw`} name="password" type={visible ? "text" : "password"} required minLength={8} maxLength={200} autoComplete="new-password" autoCapitalize="none" spellCheck={false} className="h-10 pr-10" value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={`${idPrefix}-pw-requirements`} />
        <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-10 w-10" aria-label={visible ? "Hide password" : "View password"} title={visible ? "Hide password" : "View password"} aria-pressed={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
      <p id={`${idPrefix}-pw-requirements`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {lengthOk ? <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" /> : <Circle className="size-3.5 shrink-0" aria-hidden="true" />}
        <span className="sr-only">{lengthOk ? "Met: " : "Not met: "}</span>8–200 characters
      </p>
    </div>
    <div className="min-w-0 space-y-1">
      <Label htmlFor={`${idPrefix}-pw2`}>Confirm password</Label>
      <div className="relative">
        <Input id={`${idPrefix}-pw2`} name="password2" type={confirmVisible ? "text" : "password"} required minLength={8} maxLength={200} autoComplete="new-password" autoCapitalize="none" spellCheck={false} className="h-10 pr-10" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-describedby={`${idPrefix}-pw-match`} />
        <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-10 w-10" aria-label={confirmVisible ? "Hide confirm password" : "View confirm password"} title={confirmVisible ? "Hide confirm password" : "View confirm password"} aria-pressed={confirmVisible} onClick={() => setConfirmVisible((v) => !v)}>
          {confirmVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </Button>
      </div>
      <p id={`${idPrefix}-pw-match`} className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {matches ? <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" /> : <Circle className="size-3.5 shrink-0" aria-hidden="true" />}
        <span className="sr-only">{matches ? "Met: " : "Not met: "}</span>Passwords match
      </p>
    </div>
  </>;
}
