import type { SVGProps } from "react";

function Icon({ children, ...p }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...p}
    >
      {children}
    </svg>
  );
}

export const ChatIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3.5 5.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-3.5 3v-3h0a2 2 0 0 1-2-2z" /></Icon>
);
export const FileIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M5 2.5h6l4 4v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z" /><path d="M11 2.5v4h4" /></Icon>
);
export const PlusIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M10 4v12M4 10h12" /></Icon>
);
export const ChevronIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m6 8 4 4 4-4" /></Icon>
);
export const SendIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3.5 10 16.5 3.5 12 16.5l-2.2-5.3z" /><path d="m9.8 11.2 3-3" /></Icon>
);
export const TrashIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6" /></Icon>
);
export const PencilIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m12.5 4.5 3 3L7 16H4v-3z" /></Icon>
);
export const UploadIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M10 13V3.5M6.5 7 10 3.5 13.5 7M4 13v3h12v-3" /></Icon>
);
export const DownloadIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M10 3.5V13M6.5 9.5 10 13l3.5-3.5M4 15.5h12" /></Icon>
);
export const RefreshIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3h-3" /></Icon>
);
export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><circle cx="9" cy="9" r="5" /><path d="m13 13 3.5 3.5" /></Icon>
);
export const MenuIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M3.5 6h13M3.5 10h13M3.5 14h13" /></Icon>
);
export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m5 5 10 10M15 5 5 15" /></Icon>
);
export const LogoutIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="M8 3.5H5a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3M12 6.5 15.5 10 12 13.5M15.5 10H8" /></Icon>
);
export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <Icon {...p}><path d="m4.5 10.5 3.5 3.5 7.5-8" /></Icon>
);

/** The mark: a page with a note in its margin. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="3" fill="var(--accent)" />
      <path d="M8 3v18" stroke="var(--accent-ink)" strokeOpacity="0.55" strokeWidth="1.4" />
      <path d="M11.5 9h5M11.5 12.5h5M11.5 16h3" stroke="var(--accent-ink)" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
