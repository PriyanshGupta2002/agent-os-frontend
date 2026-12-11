import { RegisterForm } from "@/features/auth/components/register-form";

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-8">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary text-xl font-bold text-primary-foreground">
            A
          </div>

          <h1 className="text-3xl font-bold tracking-tight">AgentOS</h1>

          <p className="text-muted-foreground">
            Start building with intelligent AI workflows.
          </p>
        </div>

        <RegisterForm />

        <p className="text-center text-xs text-muted-foreground">
          AgentOS · Your intelligent AI workspace
        </p>
      </div>
    </main>
  );
}
