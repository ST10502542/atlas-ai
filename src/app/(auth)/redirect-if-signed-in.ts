import { redirect } from "next/navigation";
import { requireCtx } from "@/server/context";

/** Signed-in users have no business on /login or /signup. (Not in the layout: /invite must stay reachable.) */
export async function redirectIfSignedIn() {
  if (await requireCtx().then(() => true, () => false)) redirect("/chat");
}
