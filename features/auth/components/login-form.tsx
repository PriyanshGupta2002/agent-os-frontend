"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { isAxiosError } from "axios";
import { Eye, EyeOff } from "lucide-react";

import { loginSchema, type LoginFormValues } from "../types/auth.schema";
import { useLogin } from "../hooks/use-auth";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupButton,
} from "@/components/ui/input-group";

export function LoginForm() {
  const router = useRouter();
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = (values: LoginFormValues) => {
    login.mutate(values, {
      onSuccess: () => {
        const requestedCallback = new URLSearchParams(
          window.location.search,
        ).get("callbackUrl");
        let destination = "/dashboard";

        if (
          requestedCallback?.startsWith("/") &&
          !requestedCallback.startsWith("//")
        ) {
          const callbackUrl = new URL(
            requestedCallback,
            window.location.origin,
          );
          if (callbackUrl.origin === window.location.origin) {
            destination = `${callbackUrl.pathname}${callbackUrl.search}${callbackUrl.hash}`;
          }
        }

        router.replace(destination);
        router.refresh();
      },
    });
  };

  const apiError = isAxiosError(login.error)
    ? login.error.response?.data?.detail
    : undefined;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
      <Field data-invalid={!!errors.email}>
        <FieldLabel htmlFor="email">Email address</FieldLabel>
        <Input
          id="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          aria-invalid={!!errors.email}
          {...register("email")}
        />
        {errors.email && <FieldError>{errors.email.message}</FieldError>}
      </Field>

      <Field data-invalid={!!errors.password}>
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <InputGroup>
          <InputGroupInput
            id="password"
            type={showPassword ? "text" : "password"}
            placeholder="Enter your password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...register("password")}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff /> : <Eye />}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {errors.password && <FieldError>{errors.password.message}</FieldError>}
      </Field>

      {login.isError && (
        <FieldError>
          {apiError || "Something went wrong. Please try again."}
        </FieldError>
      )}

      <Button type="submit" className="w-full" disabled={login.isPending}>
        {login.isPending && <Spinner />}
        {login.isPending ? "Signing in..." : "Sign in"}
      </Button>

      <FieldDescription className="text-center">
        Don&apos;t have an account?{" "}
        <Link
          href="/register"
          onClick={(event) => {
            const callbackUrl = new URLSearchParams(
              window.location.search,
            ).get("callbackUrl");
            if (callbackUrl) {
              event.preventDefault();
              router.push(`/register?callbackUrl=${encodeURIComponent(callbackUrl)}`);
            }
          }}
          className="font-medium text-primary hover:underline"
        >
          Create account
        </Link>
      </FieldDescription>
    </form>
  );
}
