import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "1.5rem",
      screens: { "2xl": "1280px" },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        brand: {
          blue: "#3f7bf7",
          "blue-deep": "#187adc",
          "blue-soft": "#388ce0",
          violet: "#8383eb",
          navy: "#1f2a47",
          ink: "#202020",
          cream: "#f1efee",
          sage: "#e1e4de",
          mist: "#f2f3f5",
          orange: "#ff5d2c",
          green: "#22c55e",
          line: "#e6e6e6",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "4xl": "2rem",
        "5xl": "2.5rem",
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        body: ["Manrope Variable", "Manrope", "Inter Variable", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        braid: "0 1px 2px rgba(16,24,40,0.04), 0 20px 48px -32px rgba(16,24,40,0.32)",
        "braid-lg": "0 2px 6px rgba(16,24,40,0.05), 0 40px 90px -50px rgba(16,24,40,0.45)",
        "braid-cta":
          "inset 0 0 44px 6px rgba(255,255,255,0.42), 0 0 0 4px rgba(255,255,255,0.1), 0 18px 40px -22px rgba(24,122,220,0.8)",
        "braid-pill": "inset 0 1px 0 rgba(255,255,255,0.9), 0 18px 46px -28px rgba(31,42,71,0.45)",
      },
      backgroundImage: {
        "grid-fade":
          "linear-gradient(to right, rgba(15,23,42,.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,.05) 1px, transparent 1px)",
        "braid-cta": "linear-gradient(90deg, #187adc 0%, #8383eb 50%, #388ce0 100%)",
        "braid-hero":
          "radial-gradient(46% 52% at 50% 0%, rgba(237,243,255,.95) 0%, rgba(255,255,255,0) 72%), radial-gradient(34% 44% at 88% 12%, rgba(241,234,255,.8) 0%, rgba(255,255,255,0) 70%), radial-gradient(30% 40% at 6% 22%, rgba(225,228,222,.7) 0%, rgba(255,255,255,0) 72%), #ffffff",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.5" },
          "50%": { opacity: "1" },
        },
        "dash-flow": {
          to: { strokeDashoffset: "-24" },
        },
        marquee: {
          from: { transform: "translate3d(0,0,0)" },
          to: { transform: "translate3d(-50%,0,0)" },
        },
        "gradient-pan": {
          "0%, 100%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        shimmer: "shimmer 3s linear infinite",
        float: "float 6s ease-in-out infinite",
        "pulse-glow": "pulse-glow 3s ease-in-out infinite",
        "dash-flow": "dash-flow 1s linear infinite",
        marquee: "marquee 34s linear infinite",
        "gradient-pan": "gradient-pan 9s ease infinite",
      },
      transitionTimingFunction: {
        braid: "cubic-bezier(0.44, 0, 0.56, 1)",
      },
      maxWidth: {
        "8xl": "88rem",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
