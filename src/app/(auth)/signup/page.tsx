import { redirectIfSignedIn } from "../redirect-if-signed-in";
import { SignupForm } from "@/components/forms/signup-form";

export const metadata = { title: "Create account" };

export default async function SignupPage() {
  await redirectIfSignedIn();
  return <SignupForm />;
}
