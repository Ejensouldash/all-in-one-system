"use client"

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react"
import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { ArrowRight, Car, Loader2 } from "lucide-react"
import { getCarsForPeriod, submitCarRequest, type PublicCar } from "@/app/actions/bd-car-public"
import { malaysiaDay } from "@/lib/business-development/car-booking"
import { LAST_BOOKING_KEY } from "./lastBooking"
// Imported, not linked: files under /assets need a login, and this page has none.
import logo from "../../../../public/assets/BubblesO2_Logo.png"

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-900 outline-none [&[type=date]]:px-2.5 [&[type=time]]:px-2.5 focus:border-teal-600 focus:ring-2 focus:ring-teal-100"

const CAR_STATE: Record<PublicCar["state"], { label: string; className: string }> = {
  FREE: { label: "Kosong", className: "text-emerald-700" },
  REQUESTED: { label: "Ada permohonan lain", className: "text-amber-700" },
  TAKEN: { label: "Tidak kosong", className: "text-slate-400" },
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-slate-700">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
    </label>
  )
}

const noSubscription = () => () => {}

export function CarRequestForm() {
  const router = useRouter()
  const errorRef = useRef<HTMLParagraphElement>(null)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    staffName: "",
    department: "",
    phone: "",
    email: "",
    purpose: "",
    destination: "",
    startDate: "",
    startTime: "08:00",
    endDate: "",
    endTime: "17:00",
    website: "",
  })
  const [vehicleId, setVehicleId] = useState("")
  const lastToken = useSyncExternalStore(
    noSubscription,
    () => localStorage.getItem(LAST_BOOKING_KEY),
    () => null,
  )
  const today = useSyncExternalStore(
    noSubscription,
    () => malaysiaDay(new Date()),
    () => "",
  )

  const start = form.startDate && form.startTime ? `${form.startDate}T${form.startTime}` : ""
  const end = form.endDate && form.endTime ? `${form.endDate}T${form.endTime}` : ""
  const period = start && end ? `${start}|${end}` : ""
  const [result, setResult] = useState<{ period: string; error?: string; cars: PublicCar[] } | null>(null)
  const current = result?.period === period ? result : null

  useEffect(() => {
    if (!period) return
    let stale = false
    // A short pause so stepping through a date or time picker does not send a request per step.
    const timer = setTimeout(async () => {
      const [from, to] = period.split("|")
      const found = await getCarsForPeriod(from, to).catch(() => ({
        error: "Tiada sambungan internet. Sila cuba lagi.",
        cars: [],
      }))
      if (!stale) setResult({ period, ...found })
    }, 350)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [period])

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  const chosen = current?.cars.find((c) => c.id === vehicleId && c.state !== "TAKEN")

  const fail = (message: string) => {
    setError(message)
    requestAnimationFrame(() => errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }))
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!chosen) {
      fail("Sila pilih kereta.")
      return
    }
    startTransition(async () => {
      const res = await submitCarRequest({ ...form, start, end, vehicleId: chosen.id }).catch(() => null)
      if (!res) {
        fail("Tiada sambungan internet. Sila cuba lagi.")
        return
      }
      if (!res.success) {
        fail(res.error)
        return
      }
      try {
        localStorage.setItem(LAST_BOOKING_KEY, res.token)
      } catch {
        // Private browsing: the status link still opens, it just is not remembered.
      }
      router.push(`/public/car-request/${res.token}`)
    })
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-5">
        <Image src={logo} alt="Bubbles O2" sizes="160px" className="h-10 w-auto" priority />
        <h1 className="mt-4 text-2xl font-bold text-slate-900">Pinjam Kereta Syarikat</h1>
        <p className="text-sm text-slate-500">Isi borang ini. Tak perlu log masuk.</p>
      </div>

      {lastToken && (
        <Link
          href={`/public/car-request/${lastToken}`}
          className="mb-4 flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-900"
        >
          Lihat tempahan terakhir anda <ArrowRight className="h-4 w-4" />
        </Link>
      )}

      <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <Field label="Nama" required>
          <input required maxLength={100} autoComplete="name" value={form.staffName} onChange={set("staffName")} className={inputClass} />
        </Field>
        <Field label="Jabatan" required>
          <input required maxLength={100} value={form.department} onChange={set("department")} className={inputClass} />
        </Field>
        <Field label="No. telefon" required>
          <input
            type="tel"
            required
            maxLength={20}
            autoComplete="tel"
            placeholder="0123456789"
            value={form.phone}
            onChange={set("phone")}
            className={inputClass}
          />
        </Field>

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-2.5 gap-y-3">
          <Field label="Tarikh ambil" required>
            <input
              type="date"
              required
              min={today}
              value={form.startDate}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  startDate: e.target.value,
                  endDate: f.endDate < e.target.value ? e.target.value : f.endDate,
                }))
              }
              className={inputClass}
            />
          </Field>
          <Field label="Masa" required>
            <input type="time" required value={form.startTime} onChange={set("startTime")} className={inputClass} />
          </Field>
          <Field label="Tarikh pulang" required>
            <input type="date" required min={form.startDate || today} value={form.endDate} onChange={set("endDate")} className={inputClass} />
          </Field>
          <Field label="Masa" required>
            <input type="time" required value={form.endTime} onChange={set("endTime")} className={inputClass} />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-slate-700">
            Kereta<span className="text-rose-500"> *</span>
          </legend>
          {!period ? (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              Pilih tarikh dulu untuk lihat kereta yang kosong.
            </p>
          ) : !current ? (
            <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Menyemak kereta…
            </p>
          ) : current.error ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{current.error}</p>
          ) : current.cars.length === 0 ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Belum ada kereta didaftarkan. Sila hubungi admin.
            </p>
          ) : (
            <div className="space-y-2">
              {current.cars.map((car) => {
                const taken = car.state === "TAKEN"
                return (
                  <label
                    key={car.id}
                    className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                      taken
                        ? "cursor-not-allowed border-slate-100 bg-slate-50"
                        : chosen?.id === car.id
                          ? "cursor-pointer border-teal-600 bg-teal-50 ring-1 ring-teal-600"
                          : "cursor-pointer border-slate-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="vehicle"
                      className="sr-only"
                      disabled={taken}
                      checked={chosen?.id === car.id}
                      onChange={() => setVehicleId(car.id)}
                    />
                    <Car className={`h-5 w-5 shrink-0 ${taken ? "text-slate-300" : "text-teal-700"}`} />
                    <span className="min-w-0 flex-1">
                      <span className={`block font-semibold ${taken ? "text-slate-400" : "text-slate-900"}`}>{car.name}</span>
                      <span className="block text-sm text-slate-500">{car.plateNo}</span>
                    </span>
                    <span className={`shrink-0 text-right text-sm font-medium ${CAR_STATE[car.state].className}`}>
                      {CAR_STATE[car.state].label}
                    </span>
                  </label>
                )
              })}
            </div>
          )}
        </fieldset>

        <Field label="Destinasi" required>
          <input required maxLength={200} value={form.destination} onChange={set("destination")} className={inputClass} />
        </Field>
        <Field label="Tujuan" required>
          <textarea required rows={2} maxLength={1000} value={form.purpose} onChange={set("purpose")} className={inputClass} />
        </Field>
        <Field label="Email (jika mahu dimaklumkan)">
          <input type="email" maxLength={200} autoComplete="email" value={form.email} onChange={set("email")} className={inputClass} />
        </Field>

        <div className="absolute -left-[9999px]" aria-hidden="true">
          <input tabIndex={-1} autoComplete="off" name="hp_website" value={form.website} onChange={set("website")} />
        </div>

        {error && (
          <p ref={errorRef} role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isPending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
        >
          {isPending && <Loader2 className="h-5 w-5 animate-spin" />} Hantar Permohonan
        </button>
      </form>
    </div>
  )
}
