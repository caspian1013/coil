import type { SVGProps } from "react";

export function CoilIcon({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M13.27 10.54C13.73 10.27 14.5 10.27 15.12 10.74C15.75 11.21 16.19 12.15 16.03 13.17C15.87 14.19 15.08 15.26 13.87 15.72C12.66 16.18 11.06 16 9.83 15.04C8.6 14.08 7.81 12.35 8.02 10.53C8.22 8.72 9.45 6.9 11.34 6C13.23 5.1 15.72 5.2 17.71 6.46C19.7 7.72 21.1 10.14 21.09 12.76C21.09 15.39 19.65 18.12 17.21 19.67C14.77 21.21 11.39 21.49 8.53 20.15C5.67 18.81 3.45 15.87 3 12.48C2.55 9.09 3.93 5.35 6.75 2.97" />
    </svg>
  );
}
