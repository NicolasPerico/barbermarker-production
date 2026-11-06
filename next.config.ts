import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Permite gerar um build de verificação sem mexer no .next do servidor de desenvolvimento aberto.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  compress: true,
  experimental: {
    // Fotos da página da barbearia chegam já reduzidas pelo navegador; a folga cobre o envio em FormData.
    serverActions: { bodySizeLimit: "3mb" },
    // Volta e avança entre telas já abertas sem ir ao servidor de novo por 30 s (ações limpam esse cache).
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
