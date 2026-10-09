import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";

const handler = toNextJsHandler(auth);

// Allowlist: the app only needs the session lookup and sign-out over HTTP. Sign-up/sign-in go through the server actions (workspace +
// owner, rate limits); everything else (change-password, update-user, delete-user, ...) is unused, and the shared demo owner must
// not be editable by visitors.
const ALLOWED = new Set(["/api/auth/get-session", "/api/auth/sign-out"]);
const allowed = (req: Request) => ALLOWED.has(new URL(req.url).pathname.replace(/\/+$/, ""));
const notFound = () => new Response(null, { status: 404 });

export const GET = (req: Request) => (allowed(req) ? handler.GET(req) : notFound());
export const POST = (req: Request) => (allowed(req) ? handler.POST(req) : notFound());
