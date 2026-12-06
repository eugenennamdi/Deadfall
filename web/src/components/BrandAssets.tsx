import type { SVGProps } from "react";

interface MarkProps extends SVGProps<SVGSVGElement> {
  variant?: "color" | "mono";
}

/**
 * DEADFALL Master Brandmark — The Shear Seal (Pass 03 Mathematical Grid 64×64)
 * Two opposing chamfered tungsten drop-jaws across a 45° shear plane clamping
 * the Signal Amber vault core diamond.
 */
export function DeadfallMark({
  variant = "color",
  className = "h-8 w-8",
  ...props
}: MarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M16 8 H46 L35 19 H19 V35 L8 46 V16 Z" fill="currentColor" />
      <path d="M48 56 H18 L29 45 H45 V29 L56 18 V48 Z" fill="currentColor" />
      <polygon
        points="32,21 43,32 32,43 21,32"
        fill={variant === "mono" ? "currentColor" : "#E5A00D"}
      />
    </svg>
  );
}

/**
 * Primary Horizontal Lockup — Shear Seal + Architectural DEADFALL Wordmark
 */
export function DeadfallLogo({
  subtitle,
  compact = false,
}: {
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`flex shrink-0 items-center justify-center bg-[#0C1017] text-[#F1F4F8] shadow-[0_0_0_1px_rgba(241,244,248,0.12)_inset] ${
          compact ? "h-8 w-8" : "h-9 w-9"
        }`}
      >
        <DeadfallMark className={compact ? "h-5 w-5" : "h-6 w-6"} />
      </div>
      <div className="leading-none">
        <div
          className={`font-display font-bold tracking-[0.22em] text-[#F1F4F8] ${
            compact ? "text-base" : "text-[17px]"
          }`}
        >
          DEADFALL
        </div>
        {subtitle && (
          <div className="mt-0.5 font-mono text-[9px] font-medium tracking-[0.16em] text-[#7D8796] uppercase">
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * In-Game Asset: Vault Core (0x0660 Objective)
 * Faceted octagonal containment lock + crystalline core diamond.
 */
export function VaultCoreIcon({ className = "h-6 w-6", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M10 3 H22 L29 10 V22 L22 29 H10 L3 22 V10 Z"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <polygon
        points="16,7.5 24.5,16 16,24.5 7.5,16"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <polygon points="16,12 20,16 16,20 12,16" fill="currentColor" />
    </svg>
  );
}

/**
 * In-Game Asset: Deadfall Snare Trap
 * - "armed": 4 inward steel-crimson shear fangs locked on a live center pressure pin
 * - "disarmed": exact matching outer brackets retracted open + struck 45° disarm slash
 */
export function DeadfallTrapIcon({
  state,
  className = "h-6 w-6",
  ...props
}: SVGProps<SVGSVGElement> & { state: "armed" | "disarmed" }) {
  if (state === "disarmed") {
    return (
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
        <path
          d="M10 4 H13 M19 4 H22 L28 10 V13 M28 19 V22 L22 28 H19 M13 28 H10 L4 22 V19 M4 13 V10 L10 4"
          stroke="currentColor"
          strokeWidth="1.6"
          opacity="0.78"
        />
        <polygon
          points="16,11.5 20.5,16 16,20.5 11.5,16"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <line x1="7" y1="25" x2="25" y2="7" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M10 3 H22 L29 10 V22 L22 29 H10 L3 22 V10 Z"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <polygon points="16,6 19.5,12 12.5,12" fill="currentColor" />
      <polygon points="16,26 19.5,20 12.5,20" fill="currentColor" />
      <polygon points="6,16 12,12.5 12,19.5" fill="currentColor" />
      <polygon points="26,16 20,12.5 20,19.5" fill="currentColor" />
      <polygon points="16,13.5 18.5,16 16,18.5 13.5,16" fill="#F1F4F8" />
    </svg>
  );
}

/**
 * In-Game Asset: Aegis Kinetic Deflector Crest
 */
export function AegisShieldIcon({
  armed = false,
  className = "h-5 w-5",
  ...props
}: SVGProps<SVGSVGElement> & { armed?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M16 3 L27 7.5 V16.5 C27 22.2 22.4 26.6 16 29 C9.6 26.6 5 22.2 5 16.5 V7.5 Z"
        fill="currentColor"
        fillOpacity={armed ? "0.16" : "0.06"}
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M16 8 L22.5 10.8 V16.2 C22.5 19.8 19.8 22.6 16 24.2 C12.2 22.6 9.5 19.8 9.5 16.2 V10.8 Z"
        fill="currentColor"
        fillOpacity={armed ? "1" : "0.35"}
      />
      <polygon points="16,12 19.5,15.5 16,19 12.5,15.5" fill="#07090C" />
    </svg>
  );
}

/**
 * In-Game Asset: dCHIP Confidential ERC-7984 Token Emblem
 */
export function DchipIcon({ className = "h-4 w-4", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M10.5 3 H21.5 L29 10.5 V21.5 L21.5 29 H10.5 L3 21.5 V10.5 Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M12.5 7.5 H19.5 L24.5 12.5 V19.5 L19.5 24.5 H12.5 L7.5 19.5 V12.5 Z"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.58"
      />
      <polygon points="16,11 21,16 16,21 11,16" fill="currentColor" />
    </svg>
  );
}

/**
 * Official Ethereum Foundation multi-facet diamond emblem (ethereum.org geometry)
 */
export function EthereumIcon({ className = "h-3.5 w-3.5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 540 879.4"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        d="M269.9 325.2L0 447.9l269.9 159.6 270-159.6z"
        fill="currentColor"
        fillOpacity="0.6"
      />
      <path d="M0.1 447.8l269.9 159.6V0z" fill="currentColor" fillOpacity="0.48" />
      <path d="M270 0v607.4l269.9-159.6z" fill="currentColor" fillOpacity="0.92" />
      <path d="M0 499l269.9 380.4V658.5z" fill="currentColor" fillOpacity="0.48" />
      <path d="M269.9 658.5v220.9L540 499z" fill="currentColor" fillOpacity="0.92" />
    </svg>
  );
}

/**
 * In-Game Asset: Clear Intel Verified Plate Marker
 */
export function ClearIntelIcon({ className = "h-5 w-5", ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className} {...props}>
      <path
        d="M6 12 V6 H12 M20 6 H26 V12 M26 20 V26 H20 M12 26 H6 V20"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M11.5 16.2 L14.8 19.5 L21 13"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="square"
      />
    </svg>
  );
}
