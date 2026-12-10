import { CarRequestForm } from "./CarRequestForm"

export const metadata = {
  title: "Pinjam Kereta Syarikat | BubblesO2",
  robots: { index: false, follow: false },
}

export default function PublicCarRequestPage() {
  return (
    <div className="bd-uppercase min-h-screen bg-slate-50 px-4 py-6 sm:py-10">
      <CarRequestForm />
    </div>
  )
}
