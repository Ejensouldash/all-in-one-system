import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ['bcryptjs', 'bcrypt'],
  // The PDF report reads the logo off disk at request time, so it must be traced into the
  // serverless bundle — it is not picked up automatically from public/.
  outputFileTracingIncludes: {
    '/api/analytics/report': ['./public/assets/BubblesO2_Logo.png'],
    '/api/business-development/flow-export': ['./public/assets/BubblesO2_Logo.png'],
    '/api/business-development/kpi/[id]/pdf': ['./public/assets/BubblesO2_Logo.png'],
    '/api/reminders/pm/export/excel': ['./src/lib/reminders/templates/SGMP-03-PMS-template.xlsx'],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '20mb',
      allowedOrigins: [
        'localhost:3000',
        '192.168.0.39:3000',
        '192.168.0.188:3000',
        'bubbleso2-aio.vercel.app',
        '*.vercel.app',
        '*.up.railway.app',
        '*.railway.app',
        'aio.bubbleso2.com',
        '*.bubbleso2.com',
      ],
    },
    optimizePackageImports: ['recharts', 'lucide-react', 'date-fns', 'framer-motion', 'exceljs'],
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  async redirects() {
    return [
      // Pallet Transfer Ledger retired (Dec 2026); data stays in the DB.
      {
        source: '/forms/maintenance/pallet-transfer/:path*',
        destination: '/forms/maintenance',
        permanent: false,
      },
      {
        source: '/forms/maintenance/reports/pallet-transfer',
        destination: '/forms/maintenance/reports',
        permanent: false,
      },
      // Customer Care moved from Business Development to Corporate (Dec 2026).
      {
        source: '/business-development/customer-care/:path*',
        destination: '/corporate/customer-care/:path*',
        permanent: false,
      },
      // Petty Cash took the place of the BD quotation generator (Dec 2026).
      {
        source: '/business-development/quotations',
        destination: '/business-development/petty-cash',
        permanent: false,
      },
    ]
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-DNS-Prefetch-Control', value: 'on' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Camera remains available for batch scanning. Geolocation is restricted to this origin
          // and requested only when a warehouse user performs a delivery milestone check-in.
          // Microphone is used by Aria's voice input (chatbot mic button).
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(self)' },
        ],
      },
    ]
  },
};

export default nextConfig;
