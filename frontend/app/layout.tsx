import './globals.css'
import type { Metadata, Viewport } from 'next'
import Providers from './providers'

export const metadata: Metadata = {
  title: 'AgroVolt OS — Rural Energy-to-Market Operating System',
  description: "AgroVolt OS: one app for farmers, tenant cultivators, MSMEs and rural technicians — solar feasibility & DPR, crop and panel vision, grain grading, hold-or-sell, MSME subsidies and QC, skill passports, carbon income and climate relief — in Hindi, English and Odia.",
  keywords: ['agrivoltaic', 'solar farming', 'AI', 'crop intelligence', 'carbon credits', 'India'],
  authors: [{ name: 'Team Quantum Quirtz' }],
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'AgroVolt', statusBarStyle: 'default' },
  openGraph: {
    title: 'AgroVolt OS — Power, grow, grade, sell, process and earn',
    description: "Bharat's Rural Energy-to-Market Operating System",
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#047857',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  )
}
