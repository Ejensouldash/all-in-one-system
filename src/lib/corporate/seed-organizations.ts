import "server-only"

import { prisma } from "@/lib/prisma"
import type {
  CorporateExtractionMode,
  CorporateSourceRole,
} from "@prisma/client"

export interface DefaultOrganizationPreset {
  code: string
  name: string
  shortName: string
  category: string
  officialDomain: string
  extractionMode: CorporateExtractionMode
  includeOnlyExecutives: boolean
  customInstructions?: string
  sourceUrls: Array<{
    url: string
    role: CorporateSourceRole
    adapterKey?: string
  }>
}

export const DEFAULT_CORPORATE_ORGANIZATIONS: DefaultOrganizationPreset[] = [
  {
    code: "smecorp",
    name: "SME Corporation Malaysia",
    shortName: "SME Corp",
    category: "GOVERNMENT_AGENCY",
    officialDomain: "smecorp.gov.my",
    extractionMode: "AUTO_HYBRID",
    includeOnlyExecutives: true,
    customInstructions:
      "Focus on Chief Executive Officer, Deputy Chief Executive Officers, Senior Directors, and Division Directors. Match phone/email from Staff Directory.",
    sourceUrls: [
      {
        url: "https://smecorp.gov.my/index.php/en/about/2015-12-21-08-49-11/management-team",
        role: "MANAGEMENT_TEAM",
        adapterKey: "smecorp",
      },
      {
        url: "https://smecorp.gov.my/index.php/en/contact-us-2/2015-12-21-11-24-56/staff-directory",
        role: "STAFF_DIRECTORY",
        adapterKey: "smecorp",
      },
    ],
  },
  {
    code: "smebank",
    name: "Small Medium Enterprise Development Bank Malaysia Berhad",
    shortName: "SME Bank",
    category: "BANK_DFI",
    officialDomain: "smebank.com.my",
    extractionMode: "WEB_SEARCH",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract current Chairman, Board of Directors, Group President / CEO, Chief Financial Officer, and C-Suite / Senior Management Team of SME Bank Malaysia (subsidiary of BPMB Group).",
    sourceUrls: [],
  },
  {
    code: "matrade",
    name: "Malaysia External Trade Development Corporation",
    shortName: "MATRADE",
    category: "GOVERNMENT_AGENCY",
    officialDomain: "matrade.gov.my",
    extractionMode: "AUTO_HYBRID",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Chairman, Chief Executive Officer, Deputy CEOs, Senior Directors, and Directors from Senior Management and cross-check email/phone from Staff Directory.",
    sourceUrls: [
      {
        url: "https://www.matrade.gov.my/en/about-matrade/corporate-info/matrade-senior-management",
        role: "MANAGEMENT_TEAM",
        adapterKey: "matrade",
      },
      {
        url: "https://www.matrade.gov.my/ms/about-matrade/contactus/staff-directory",
        role: "STAFF_DIRECTORY",
        adapterKey: "matrade",
      },
    ],
  },
  {
    code: "mara",
    name: "Majlis Amanah Rakyat",
    shortName: "MARA",
    category: "GOVERNMENT_AGENCY",
    officialDomain: "mara.gov.my",
    extractionMode: "AUTO_HYBRID",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Chairman, Director General (Ketua Pengarah), Deputy Director Generals (Timbalan Ketua Pengarah), Senior Directors, and Division Directors from MARA Management Team and Direktori Telefon.",
    sourceUrls: [
      {
        url: "https://www.mara.gov.my/en/index/mara-info/organisation-chart/mara-management-team/",
        role: "MANAGEMENT_TEAM",
        adapterKey: "mara",
      },
      {
        url: "https://aplikasi.mara.gov.my/albumadmin/direktoritelefon.aspx",
        role: "STAFF_DIRECTORY",
        adapterKey: "mara_aspx",
      },
    ],
  },
  {
    code: "msn",
    name: "Majlis Sukan Negara Malaysia",
    shortName: "MSN",
    category: "SPORTS_BODY",
    officialDomain: "nsc.gov.my",
    extractionMode: "AUTO_HYBRID",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Director General (Ketua Pengarah), Deputy Director Generals (Timbalan Ketua Pengarah), and Division Directors (Pengarah Bahagian) from MSN Direktori & Carta Organisasi.",
    sourceUrls: [
      {
        url: "https://www.nsc.gov.my/direktori-3/",
        role: "STAFF_DIRECTORY",
        adapterKey: "msn",
      },
      {
        url: "https://www.nsc.gov.my/carta-organisai/",
        role: "ORG_CHART",
        adapterKey: "msn",
      },
    ],
  },
  {
    code: "mfl",
    name: "Malaysian Football League",
    shortName: "MFL",
    category: "SPORTS_BODY",
    officialDomain: "malaysianfootballleague.com",
    extractionMode: "WEB_SEARCH",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract President, Chief Executive Officer (CEO), Chief Operating Officer (COO), and current Board of Directors (Ahli Lembaga Pengarah) of Malaysian Football League (MFL).",
    sourceUrls: [],
  },
  {
    code: "kkm",
    name: "Kementerian Kesihatan Malaysia",
    shortName: "KKM",
    category: "MINISTRY",
    officialDomain: "moh.gov.my",
    extractionMode: "WEB_SEARCH",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Pengurusan Tertinggi KKM: Minister of Health (Menteri Kesihatan), Deputy Minister, Secretary-General (Ketua Setiausaha / KSU), Director-General of Health (Ketua Pengarah Kesihatan / KPK), Deputy Secretary-Generals (TKSU), and Deputy Director-Generals (TKPK).",
    sourceUrls: [],
  },
  {
    code: "kuskop",
    name: "Kementerian Pembangunan Usahawan dan Koperasi",
    shortName: "KUSKOP",
    category: "MINISTRY",
    officialDomain: "kuskop.gov.my",
    extractionMode: "WEB_SEARCH",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Pengurusan Tertinggi KUSKOP: Minister (Menteri), Deputy Minister (Timbalan Menteri), Secretary-General (Ketua Setiausaha / KSU), Deputy Secretary-Generals (TKSU), and Division Heads (Setiausaha Bahagian).",
    sourceUrls: [],
  },
  {
    code: "upen-ns",
    name: "Unit Perancang Ekonomi Negeri Sembilan",
    shortName: "UPEN (NS)",
    category: "STATE_AGENCY",
    officialDomain: "ns.gov.my",
    extractionMode: "WEB_SEARCH",
    includeOnlyExecutives: true,
    customInstructions:
      "Extract Pengurusan Tertinggi UPEN Negeri Sembilan (Pengarah UPEN / Timbalan Setiausaha Kerajaan Pembangunan, Timbalan Pengarah, Ketua Penolong Pengarah) from ns.gov.my.",
    sourceUrls: [],
  },
]

/**
 * Ensures the 9 baseline customer organizations exist in the database.
 * When `onlyIfEmpty` is true (default on page load), skips work if orgs already exist.
 * When `onlyIfEmpty` is false (explicit "Load Missing Defaults"), inserts any missing preset orgs.
 */
export async function ensureDefaultCorporateOrganizations(
  onlyIfEmpty = true
): Promise<{ created: number }> {
  if (onlyIfEmpty) {
    const existingCount = await prisma.corporateOrganization.count()
    if (existingCount > 0) return { created: 0 }
  }

  let created = 0
  for (const preset of DEFAULT_CORPORATE_ORGANIZATIONS) {
    const existing = await prisma.corporateOrganization.findUnique({
      where: { code: preset.code },
      select: { id: true },
    })
    if (existing) continue

    await prisma.corporateOrganization.create({
      data: {
        code: preset.code,
        name: preset.name,
        shortName: preset.shortName,
        category: preset.category,
        officialDomain: preset.officialDomain,
        extractionMode: preset.extractionMode,
        includeOnlyExecutives: preset.includeOnlyExecutives,
        customInstructions: preset.customInstructions,
        sourceUrls: {
          create: preset.sourceUrls.map((s) => ({
            url: s.url,
            role: s.role,
            adapterKey: s.adapterKey ?? null,
          })),
        },
      },
    })
    created += 1
  }

  return { created }
}
