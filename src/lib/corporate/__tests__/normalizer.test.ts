import test from "node:test"
import assert from "node:assert/strict"
import {
  buildNormalizedNameKey,
  classifySeniority,
  normalizeAndMergeCandidates,
  splitSalutationAndName,
} from "../normalizer"

test("splitSalutationAndName separates Malaysian honorifics and preserves display name", () => {
  const res = splitSalutationAndName("YBhg. Datuk Dr. Hj. Ahmad bin Ali, PhD")
  assert.equal(res.salutation, "YBhg. Datuk Dr. Hj.")
  assert.equal(res.fullName, "Ahmad bin Ali")
  assert.equal(res.normalizedName, "ahmad ali")
})

test("buildNormalizedNameKey matches with and without bin/binti and mid-name honorifics", () => {
  const a = buildNormalizedNameKey("Rizal bin Dato' Nainy")
  const b = buildNormalizedNameKey("YBhg. Rizal Dato' Nainy")
  assert.equal(a, b)
  assert.equal(a, "rizal nainy")
})

test("classifySeniority classifies BM and English leadership titles accurately", () => {
  assert.equal(classifySeniority("Pengerusi"), "BOARD")
  assert.equal(classifySeniority("Ketua Pegawai Eksekutif"), "C_SUITE")
  assert.equal(classifySeniority("Ketua Pengarah"), "C_SUITE")
  assert.equal(classifySeniority("Timbalan Ketua Pengarah (Keusahawanan)"), "SENIOR_MANAGEMENT")
  assert.equal(classifySeniority("Pengarah Bahagian Pembangunan Usahawan"), "DIRECTOR_HEAD")
  assert.equal(classifySeniority("Penolong Pegawai Tadbir"), "OFFICER")
})

test("normalizeAndMergeCandidates merges management roster with staff directory contact details and filters officers", () => {
  const merged = normalizeAndMergeCandidates(
    [
      {
        fullName: "YBhg. Datuk Seri Ahmad bin Hassan",
        designation: "Ketua Pengarah",
        sourceRole: "MANAGEMENT_TEAM",
        sourceUrl: "https://example.gov.my/management",
      },
      {
        fullName: "Ahmad Hassan",
        designation: "Ketua Pengarah",
        division: "Pejabat Ketua Pengarah",
        email: "ahmad@example.gov.my",
        phone: "03-1234 5678",
        sourceRole: "STAFF_DIRECTORY",
        sourceUrl: "https://example.gov.my/directory",
      },
      {
        fullName: "Encik Ali bin Abu",
        designation: "Kerani Pentadbiran",
        email: "ali@example.gov.my",
        sourceRole: "STAFF_DIRECTORY",
      },
      {
        fullName: "Vacant",
        designation: "Director of Finance",
        sourceRole: "MANAGEMENT_TEAM",
      },
    ],
    { includeOnlyExecutives: true }
  )

  assert.equal(merged.length, 1)
  assert.equal(merged[0].salutation, "YBhg. Datuk Seri")
  assert.equal(merged[0].fullName, "Ahmad bin Hassan")
  assert.equal(merged[0].email, "ahmad@example.gov.my")
  assert.equal(merged[0].phone, "03-1234 5678")
  assert.equal(merged[0].division, "Pejabat Ketua Pengarah")
  assert.equal(merged[0].seniority, "C_SUITE")
})
