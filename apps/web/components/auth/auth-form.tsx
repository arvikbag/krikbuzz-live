"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { apiPost, ApiClientError } from "@/lib/api";
import { setAccessToken } from "@/lib/auth-token";
import { useAppStore, type AuthUser } from "@/lib/store";
import { refreshSocketAuth } from "@/lib/socket";
import { Button, FieldError, inputClass, Card } from "@/components/ui";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const registerSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  username: z
    .string()
    .trim()
    .min(3, "At least 3 characters")
    .max(24, "At most 24 characters")
    .regex(/^[a-zA-Z0-9_]+$/, "Letters, numbers and underscores only"),
  password: z.string().min(8, "At least 8 characters").max(128),
});

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  return (
    <Suspense fallback={null}>
      <AuthFormInner mode={mode} />
    </Suspense>
  );
}

function AuthFormInner({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const setUser = useAppStore((s) => s.setUser);
  const [serverError, setServerError] = useState<string | null>(null);
  const isLogin = mode === "login";
  const next = params.get("next");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/profile";

  const form = useForm<LoginValues & Partial<RegisterValues>>({
    resolver: zodResolver(isLogin ? loginSchema : registerSchema) as never,
    defaultValues: { email: "", password: "", username: "" },
  });
  const { register, handleSubmit, formState } = form;
  const errors = formState.errors as Record<string, { message?: string }>;

  const onSubmit = async (values: LoginValues & Partial<RegisterValues>) => {
    setServerError(null);
    try {
      const body = isLogin
        ? { email: values.email, password: values.password }
        : { email: values.email, username: values.username, password: values.password };
      const res = await apiPost<{ user: AuthUser; accessToken: string }>(isLogin ? "/auth/login" : "/auth/register", body);
      setAccessToken(res.accessToken);
      setUser(res.user);
      refreshSocketAuth();
      router.replace(safeNext);
      router.refresh();
    } catch (err) {
      const e = err as ApiClientError;
      setServerError(e.status === 429 ? "Too many attempts. Please wait a few minutes." : e.message);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md p-6 sm:p-8">
      <h1 className="text-xl font-extrabold tracking-tight text-white">{isLogin ? "Sign in" : "Create your account"}</h1>
      <p className="mt-1 text-sm text-slate-400">
        {isLogin ? "Welcome back. Your predictions and chat identity follow you." : "Predict matches, join fan chat and climb the leaderboard."}
      </p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-slate-300">Email</label>
          <input id="email" type="email" autoComplete="email" className={inputClass} aria-invalid={!!errors.email} {...register("email")} />
          <FieldError message={errors.email?.message} />
        </div>

        {!isLogin && (
          <div>
            <label htmlFor="username" className="mb-1.5 block text-xs font-semibold text-slate-300">Username</label>
            <input id="username" autoComplete="username" className={inputClass} aria-invalid={!!errors.username} {...register("username")} />
            <FieldError message={errors.username?.message} />
          </div>
        )}

        <div>
          <label htmlFor="password" className="mb-1.5 block text-xs font-semibold text-slate-300">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={isLogin ? "current-password" : "new-password"}
            className={inputClass}
            aria-invalid={!!errors.password}
            {...register("password")}
          />
          <FieldError message={errors.password?.message} />
        </div>

        {serverError && (
          <p role="alert" className="rounded-xl border border-wicket/30 bg-wicket/10 px-3 py-2 text-sm text-red-200">
            {serverError}
          </p>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? "Please wait…" : isLogin ? "Sign in" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-400">
        {isLogin ? (
          <>New to Krikbuzz? <Link href="/register" className="font-semibold text-live hover:underline">Create an account</Link></>
        ) : (
          <>Already have an account? <Link href="/login" className="font-semibold text-live hover:underline">Sign in</Link></>
        )}
      </p>
      {isLogin && (
        <div className="mt-4 rounded-xl border border-night-700/80 bg-night-950/60 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Quick demo sign-in</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                form.setValue("email", "demo@krikbuzz.live", { shouldValidate: true });
                form.setValue("password", "Demo123!", { shouldValidate: true });
              }}
            >
              Demo Fan
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                form.setValue("email", "admin@krikbuzz.live", { shouldValidate: true });
                form.setValue("password", "Admin123!", { shouldValidate: true });
              }}
            >
              Admin
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Fan: <span className="font-mono text-slate-400">demo@krikbuzz.live</span> · Admin: <span className="font-mono text-slate-400">admin@krikbuzz.live</span>
          </p>
        </div>
      )}
    </Card>
  );
}
