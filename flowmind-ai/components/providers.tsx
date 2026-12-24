"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <TooltipPrimitive.Provider delayDuration={200}>
        {children}
        <Toaster position="top-right" richColors closeButton />
      </TooltipPrimitive.Provider>
    </ThemeProvider>
  );
}
