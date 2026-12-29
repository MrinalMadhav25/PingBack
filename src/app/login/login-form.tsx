"use client";

import { useActionState } from "react";
import { signIn } from "@/app/login/actions";
import { Button, Input, Notice } from "@/components/ui";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      {state && <Notice tone="error">{state.error}</Notice>}
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        defaultValue={state?.email}
        required
      />
      <Input label="Password" name="password" type="password" autoComplete="current-password" required />
      <Button type="submit" disabled={pending} className="min-h-14 px-5 text-lg">
        {pending ? "Signing in..." : "Sign in"}
      </Button>
    </form>
  );
}
