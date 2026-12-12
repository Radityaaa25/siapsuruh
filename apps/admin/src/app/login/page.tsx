import { AdminLoginForm } from "@/components/admin-login-form";

type LoginPageProps = {
  searchParams: Promise<{
    error?: string;
    signedOut?: string;
    step?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <AdminLoginForm
      initialError={params.error ?? null}
      mfaRequired={params.step === "mfa"}
      signedOut={params.signedOut === "1"}
    />
  );
}
