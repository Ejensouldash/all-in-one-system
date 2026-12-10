"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ArrowLeft, Check, Copy, Printer } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import { bdPrimaryButtonClass, bdSecondaryButtonClass } from "@/components/business-development/request-ui"
import { CAR_REQUEST_URL } from "@/lib/business-development/car-booking"
import logo from "../../../../../public/assets/BubblesO2_Logo.png"

const STEPS = [
  "Scan QR dan isi borang. Tak perlu log masuk.",
  "Tunggu kelulusan admin.",
  "Ambil kunci, tekan “Dah Ambil Kunci”.",
  "Pulangkan kunci, tekan “Dah Pulang”.",
]

export function CarQrPoster() {
  const [copied, setCopied] = useState(false)

  return (
    <main className="mx-auto max-w-2xl px-4 py-6 print:max-w-none print:p-0">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/business-development/cars" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" /> Car Requests
        </Link>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(CAR_REQUEST_URL)
              setCopied(true)
            }}
            className={bdSecondaryButtonClass}
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy link"}
          </button>
          <button type="button" onClick={() => window.print()} className={bdPrimaryButtonClass}>
            <Printer className="h-4 w-4" /> Print A4
          </button>
        </div>
      </div>

      <section className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-8 py-10 text-center shadow-sm print:border-0 print:shadow-none">
        <Image src={logo} alt="Bubbles O2" sizes="320px" className="h-16 w-auto" priority />
        <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900">Pinjam Kereta Syarikat</h1>
        <p className="mt-2 text-lg text-slate-600">Scan untuk buat permohonan</p>
        <QRCodeSVG value={CAR_REQUEST_URL} size={300} level="M" marginSize={4} className="mt-4" />
        <p className="text-sm text-slate-500">{CAR_REQUEST_URL.replace("https://", "")}</p>
        <ol className="mt-8 w-full max-w-md space-y-3 text-left">
          {STEPS.map((step, index) => (
            <li key={step} className="flex items-center gap-3 text-lg text-slate-800">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-teal-700 text-base font-bold text-teal-700">
                {index + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
