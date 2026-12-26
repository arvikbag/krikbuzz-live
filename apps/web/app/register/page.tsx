import { AuthForm } from "@/components/auth/auth-form";

export const metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div className="py-8">
      <AuthForm mode="register" />
    </div>
  );
}
