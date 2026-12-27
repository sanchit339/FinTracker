import type { SVGProps } from "react";

export function BuildingIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="24" height="24" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="4" y="3" width="16" height="18" rx="3"/>
      <path d="M8 7h0"/>
      <path d="M12 7h0"/>
      <path d="M16 7h0"/>
      <path d="M8 11h0"/>
      <path d="M12 11h0"/>
      <path d="M16 11h0"/>
      <path d="M10 21V17a2 2 0 0 1 4 0V21"/>
    </svg>
  );
}
