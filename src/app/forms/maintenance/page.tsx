import { redirect } from "next/navigation"
import { Wrench } from "lucide-react"
import { MaintenanceTabs } from "@/components/forms/MaintenanceTabs"
import {
  MaintenanceFormsGrid,
  type GmpFormCategory,
  type GmpFormItem,
} from "./MaintenanceFormsGrid"
import { getAccessInfo, hasAnyModule, canAccessFms } from "@/lib/access"
import { listMyMaintenanceDrafts } from "@/app/actions/maintenance-drafts"
import { draftKeyToSlug } from "./_components/formTypes"

export const metadata = {
  title: "GMP Checklists",
}

export const dynamic = "force-dynamic"

const productionForms: GmpFormItem[] = [
  {
    code: "SGMP/02/LIR",
    name: "Lighting Inspection Records",
    iconName: "lightbulb",
    href: "/forms/maintenance/lighting",
  },
  {
    code: "SGMP/05",
    name: "Cleaning & Sanitization Inspection Records (All Areas)",
    iconName: "brush",
    href: "/forms/maintenance/cleaning",
  },
  {
    code: "SGMP/05/CIP",
    name: "CIP Cleaning in Place Record",
    iconName: "sparkles",
    href: "/forms/maintenance/cip",
  },
  {
    code: "SGMP/07/WDIR",
    name: "Waste Disposal Inspection Record",
    iconName: "clipboard-list",
    href: "/forms/maintenance/waste-disposal",
  },
  {
    code: "SGMP/07/WMDR",
    name: "Waste Management Disposal Record",
    iconName: "trash-2",
    href: "/forms/maintenance/waste-management",
  },
  {
    code: "SGMP/08/LFCR",
    name: "Lighting Fixtures Cleaning Record",
    iconName: "clipboard-list",
    href: "/forms/maintenance/lfcr",
  },
  {
    code: "SGMP/09/FHDIR",
    name: "Food Handler Daily Inspection Records",
    iconName: "utensils",
    href: "/forms/maintenance/food-handler",
  },
  {
    code: "SGMP/10/IEML",
    name: "Instrument Master List",
    iconName: "clipboard-list",
    href: "/forms/maintenance/ieml",
  },
  {
    code: "SGMP/10/ExCS",
    name: "External Calibration Schedule",
    iconName: "calendar-clock",
    href: "/forms/maintenance/excs",
  },
  {
    code: "SGMP/11/MER",
    name: "Monitoring of Equipment Records",
    iconName: "activity",
    href: "/forms/maintenance/mer",
  },
  {
    code: "SGMP/12/MGL",
    name: "Monthly Glass Log Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mgl",
  },
  {
    code: "SGMP/12/MGB",
    name: "Monthly Glass Breakage Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mgb",
  },
  {
    code: "SGMP/13/MWL",
    name: "Monthly Wood Log Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mwl",
  },
  {
    code: "SGMP/13/MWB",
    name: "Monthly Wood Breakage Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mwb",
  },
  {
    code: "SGMP/13/MPL",
    name: "Monthly Plastic Log Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mpl",
  },
  {
    code: "SGMP/13/MPB",
    name: "Monthly Plastic Breakage Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/mpb",
  },
  {
    code: "SGMP/17/CCR",
    name: "Chemical Control Records",
    iconName: "flask-conical",
    href: "/forms/maintenance/chemical-control",
  },
  {
    code: "SGMP/17/CCLR",
    name: "Chemical Control List Record",
    iconName: "flask-conical",
    href: "/forms/maintenance/cclr",
  },
  {
    code: "SGMP/19/FUV",
    name: "Hazard and Process Control Records",
    iconName: "droplets",
    href: "/forms/maintenance/fuv",
  },
  {
    code: "SGMP/19/FBSR",
    name: "Filtration Backwash System Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/fbsr",
  },
  {
    code: "WELL FLOWRATE",
    name: "Well Flowrate Monitoring Record (Wells 2, 3, 4, 7, 8, 12)",
    iconName: "droplets",
    href: "/forms/maintenance/well-flowrate",
  },
  {
    code: "UV MACHINE 3 IN 1 CHECKLIST",
    name: "UV Machine 3 In 1 Daily Checklist (Line 1: 800ml & Line 2: 425ml)",
    iconName: "zap",
    href: "/forms/maintenance/uv-machine-3-in-1",
  },
  {
    code: "WATER QUALITY TESTING RO",
    name: "RO Water Quality Testing Record (pH, Turbidity, Colour, Smell, Conductivity & UV)",
    iconName: "droplets",
    href: "/forms/maintenance/water-quality-ro",
  },
]


const logisticsForms: GmpFormItem[] = [
  {
    code: "SGMP/15/RMIR(W)",
    name: "Raw Material Inspection Report (Warehouse)",
    iconName: "clipboard-check",
    href: "/forms/maintenance/rmir-w",
  },
  {
    code: "SGMP/15/MTF",
    name: "Material Transfer Form",
    iconName: "boxes",
    href: "/forms/maintenance/material-transfer",
  },
  {
    code: "SGMP/22/DFGDR",
    name: "Daily Finished Goods Distribution Records",
    iconName: "clipboard-list",
    href: "/forms/maintenance/dfgdr",
  },
  {
    code: "SGMP/22/STF",
    name: "Stock Transfer Form (Auto-sync Handover + Digital Stamps)",
    iconName: "boxes",
    href: "/forms/maintenance/stf",
  },
]

const qcForms: GmpFormItem[] = [
  {
    code: "SGMP/06/PCS",
    name: "Pest Control Schedule Form",
    iconName: "bug",
    href: "/forms/maintenance/pcs",
  },
  {
    code: "SGMP/06/PCDM",
    name: "Pest Control Daily Monitoring Form",
    iconName: "bug",
    href: "/forms/maintenance/pcdm",
  },
  {
    code: "SGMP/06/FTDM",
    name: "Fly Trap Daily Monitoring Form",
    iconName: "bug",
    href: "/forms/maintenance/ftdm",
  },
  {
    code: "SGMP/06/SEF",
    name: "Sensory Evaluation Form",
    iconName: "sparkles",
    href: "/forms/maintenance/sef",
  },
  {
    code: "SGMP/18/DQIP",
    name: "Daily Quality In-Process Records",
    iconName: "flask-conical",
    href: "/forms/maintenance/dqip",
  },
  {
    code: "SGMP/18/QCDR",
    name: "QC Daily Report",
    iconName: "clipboard-check",
    href: "/forms/maintenance/qcdr",
  },
  {
    code: "SGMP/18/FPIR",
    name: "Finished Product Inspection Record",
    iconName: "shield-alert",
    href: "/forms/maintenance/fpir",
  },
  {
    code: "SGMP/18/WQTR",
    name: "Water Quality Testing Record",
    iconName: "droplets",
    href: "/forms/maintenance/wqtr",
  },
  {
    code: "SGMP/21/FIR",
    name: "Finished Goods Product Inspection Record",
    iconName: "shield-alert",
    href: "/forms/maintenance/finished-goods",
  },
  {
    code: "SGMP/22/PR",
    name: "Product Recall",
    iconName: "rotate-ccw",
    href: "/forms/maintenance/product-recall",
  },
  {
    code: "SGMP/21/RSR",
    name: "Retention Sample Record",
    iconName: "bookmark-check",
    href: "/forms/maintenance/retention-sample",
  },
]

const maintenanceForms: GmpFormItem[] = [
  {
    code: "SGMP/03/PMR",
    name: "Preventive Maintenance Records",
    iconName: "shield-alert",
    href: "/forms/maintenance/pmr",
  },
  {
    code: "SGMP/03/PMIR",
    name: "Preventive Maintenance Inspection Records",
    iconName: "shield-alert",
    href: "/forms/maintenance/pmir",
  },
  {
    code: "SGMP/04/MR",
    name: "Maintenance Record",
    iconName: "wrench",
    href: "/forms/maintenance/maintenance-record",
  },
]

const securityForms: GmpFormItem[] = [
  {
    code: "SGMP/14/IVVI",
    name: "Incoming Vehicle Visual Inspection Records",
    iconName: "shield-alert",
    href: "/forms/maintenance/ivvi",
  },
  {
    code: "SGMP/14/VCHIF",
    name: "Vehicle Cleaning & Hygiene Inspection Record",
    iconName: "shield-alert",
    href: "/forms/maintenance/vchif",
  },
]

export default async function MaintenanceDashboard() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance")

  const canMaintenanceForms = hasAnyModule(access, ["GMP_FORMS", "MAINTENANCE_FORMS"])
  // Logistics forms (DFGDR, STF) stay with the warehouse-side holders, as before the pallet ledger was retired.
  const canLogisticsForms = hasAnyModule(access, ["PALLET_LEDGER", "WAREHOUSE"])

  if (!canMaintenanceForms) {
    if (access.modules.includes("MAINTENANCE_DASHBOARD") && canAccessFms(access)) {
      redirect("/forms/maintenance/dashboard")
    }
    if (access.modules.includes("GMP_REPORTS") || access.modules.includes("MAINTENANCE_REPORTS")) {
      redirect("/forms/maintenance/reports")
    }
    if (access.modules.includes("GMP_STAFF_SETTINGS")) {
      redirect("/forms/maintenance/settings/staff")
    }

    redirect("/forms")
  }

  const drafts = canMaintenanceForms ? await listMyMaintenanceDrafts() : { data: [] }
  const draftHrefs = (drafts.data ?? []).map(d => `/forms/maintenance/${draftKeyToSlug(d.formType)}`)

  const categories: GmpFormCategory[] = [
    ...(canLogisticsForms
      ? [
          {
            id: "LOGISTICS_WAREHOUSE",
            name: "Logistics & Warehouse",
            iconName: "warehouse" as const,
            iconClass: "bg-amber-50 text-amber-600 border-amber-100",
            forms: logisticsForms,
          },
        ]
      : []),
    ...(canMaintenanceForms
      ? [
          {
            id: "QUALITY_CONTROL",
            name: "Quality Control (QC)",
            iconName: "flask-conical" as const,
            iconClass: "bg-blue-50 text-blue-600 border-blue-100",
            forms: qcForms,
          },
          {
            id: "PRODUCTION",
            name: "Production",
            iconName: "factory" as const,
            iconClass: "bg-emerald-50 text-emerald-600 border-emerald-100",
            forms: productionForms,
          },
          {
            id: "MAINTENANCE",
            name: "Maintenance",
            iconName: "wrench" as const,
            iconClass: "bg-indigo-50 text-indigo-600 border-indigo-100",
            forms: maintenanceForms,
          },
          {
            id: "SECURITY",
            name: "Security",
            iconName: "shield-check" as const,
            iconClass: "bg-slate-100 text-slate-600 border-slate-200",
            forms: securityForms,
          },
        ]
      : []),
  ]

  return (
    <div className="bg-gray-50 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="mb-6">
          <div className="flex items-center space-x-4 mb-2">
            <Wrench className="h-10 w-10 text-blue-700" />
            <div>
              <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tighter text-gray-900">
                GMP Dashboard
              </h1>
              <p className="font-bold text-gray-500 uppercase tracking-widest text-xs mt-1">
                Digitalized Forms &amp; Records
              </p>
            </div>
          </div>
        </div>

        <MaintenanceTabs userModules={access.isSuperAdmin ? undefined : access.modules} />

        <MaintenanceFormsGrid categories={categories} draftHrefs={draftHrefs} />
      </div>
    </div>
  )
}
