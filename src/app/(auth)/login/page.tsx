import { redirectIfSignedIn } from "../redirect-if-signed-in";
import { LoginForm } from "@/components/forms/login-form";
import { demoExists } from "@/server/services/account";
import { DEMO_ADMIN, DEMO_MEMBER, DEMO_PASSWORD } from "@/server/seed/constants";

export const metadata = { title: "Sign in" };
export const dynamic = "force-dynamic"; // demoExists() reads the database on every request

export default async function LoginPage() {
  await redirectIfSignedIn();
  const demo = demoExists()
    ? {
        password: DEMO_PASSWORD,
        accounts: [
          { role: "Admin", email: DEMO_ADMIN },
          { role: "Member", email: DEMO_MEMBER },
        ],
      }
    : undefined;
  return <LoginForm demo={demo} />;
}
