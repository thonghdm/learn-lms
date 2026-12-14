import { SignUpForm } from "@/components/auth/sign-up-form";
import { MainNav } from "@/components/layout/main-nav";

export default function SignUpPage() {
  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex flex-1 items-start justify-center px-4 py-4 sm:py-10 md:items-center md:py-16">
        <SignUpForm />
      </main>
    </div>
  );
}
