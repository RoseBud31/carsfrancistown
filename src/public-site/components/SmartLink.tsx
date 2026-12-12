import type { ReactNode } from "react";
import { Link } from "react-router";

/** A link the Owner set in settings: site paths use the router, web addresses open in a new tab. */
export function SmartLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  if (to.startsWith("/") && !to.startsWith("//")) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  if (/^(https:\/\/|mailto:|tel:)/i.test(to)) {
    return (
      <a href={to} className={className} target={to.startsWith("http") ? "_blank" : undefined} rel="noopener">
        {children}
      </a>
    );
  }
  return <span className={className}>{children}</span>;
}
