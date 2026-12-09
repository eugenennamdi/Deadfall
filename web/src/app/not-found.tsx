import type { Metadata } from "next";
import Link from "next/link";
import { DeadfallMark } from "@/components/BrandAssets";

export const metadata: Metadata = {
  title: "404 · Sector Sealed",
};

export default function NotFound() {
  return (
    <main
      id="vault-arena"
      className="flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center"
    >
      <div className="chamfer-md flex max-w-md flex-col items-center bg-[#0C1017] p-8 shadow-[0_0_0_1px_rgba(241,244,248,0.1)_inset]">
        <DeadfallMark className="mb-5 h-12 w-12 text-[#F1F4F8]" />
        <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[#E5A00D] uppercase">
          404 · Sector Sealed
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-[0.1em] text-[#F1F4F8] uppercase">
          Route Not Mapped
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#8B95A5]">
          The requested sector coordinates do not exist or remain locked behind ciphertext.
        </p>
        <Link
          href="/"
          className="chamfer-sm mt-6 inline-flex h-10 items-center justify-center bg-[#E5A00D] px-6 font-display text-xs font-bold tracking-[0.16em] text-[#07090C] uppercase transition-[transform,background-color] duration-150 hover:bg-[#F0B429] active:scale-[0.97]"
        >
          Return to Breach Ops
        </Link>
      </div>
    </main>
  );
}
