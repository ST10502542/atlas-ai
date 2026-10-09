export const DEMO_SLUG = "atlas-demo";
export const DEMO_DOMAIN = "atlas-demo.example";
export const DEMO_PASSWORD = "atlas-demo-2026"; // public demo value shown on the login page, not a secret
export const DEMO_ADMIN = `admin@${DEMO_DOMAIN}`;
export const DEMO_MEMBER = `member@${DEMO_DOMAIN}`;

/** The demo domain is reserved: signup rejects it, so only the seed can create (and reset) these accounts. */
export const isDemoDomain = (email: string) => email.trim().toLowerCase().endsWith(`@${DEMO_DOMAIN}`);
export const isDemoEmail = (email: string) => [DEMO_ADMIN, DEMO_MEMBER].includes(email.trim().toLowerCase());
