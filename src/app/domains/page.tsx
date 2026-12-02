import { getCurrentUser } from "@/lib/auth/login";
import { DomainsWorkspace } from "./domains-workspace";

/** Domain short link untuk seluruh workspace. Gerbang di layout. */
export default async function DomainsPage() {
  const user = await getCurrentUser();
  return <DomainsWorkspace username={user?.username ?? null} role={user?.role ?? null} />;
}
