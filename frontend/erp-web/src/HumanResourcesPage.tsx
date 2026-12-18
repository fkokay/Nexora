import AdvancedDataGrid from "./AdvancedDataGrid";
import { screenViewGridDefaults } from "./screenViewGridLayout";
import EmployeeFilters from "./human-resources/components/EmployeeFilters";
import EmployeeGrid from "./human-resources/components/EmployeeGrid";
import type {
  Employee,
  EmployeeScreenField,
} from "./human-resources/components/types";
import { Fragment, useEffect, useRef, useState } from "react";
import { Check, Download } from "lucide-react";
import { authenticatedFetch } from "./authApi";
import { dropPageParam, usePageParams } from "./pageNavigation";
import SearchableRecordPicker from "./SearchableRecordPicker";
import { localDateString } from "./dateUtils";
import { confirmDialog, promptDialog } from "./confirmDialog";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { ActionBarSlot } from "./action-bar/ActionBarSlot";
import { ListChipGroup, ListToolbar } from "./list-page/ListToolbar";
import { NativeListWorkspace } from "./list-page/NativeListWorkspace";
import "./human-resources.css";
import ModuleRecordForm from "./human-resources/components/ModuleRecordForm";
import { focusInvalidHrReportParam, HR_REPORT_FORM_ID, HrPeriodReport } from "./human-resources/components/HrPeriodReport";
import { HrDefinitionRecord, HrDefinitionScreen } from "./human-resources/components/HrDefinition";
import { RecordFormGroup } from "./record-form/RecordForm";
import { HrStatusTag, hrStatusLabel } from "./human-resources/hrStatus";
import { HrListFooter, HrRecordPanel, hrGridSelection, hrRowProps } from "./human-resources/hrList";
import type { GridExportActions } from "./AdvancedDataGrid";
import { csvExportCommand } from "./commands/gridCommands";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { MenuCommand, PageCommands } from "./commands/types";
import { FormSaveCommand } from "./record-form/FormSaveCommand";
type Leave = {
  id: string;
  employeeId: string;
  employee: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  requestedDays: number;
  note: string | null;
  status: string;
  requestedByUserId: string;
  reviewedByUserId: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
  rowVersion: string;
  canCancel: boolean;
};
type Attendance = {
  id: string;
  employeeId: string;
  employee: string;
  workDate: string;
  workedMinutes: number;
  overtimeMinutes: number;
  note: string | null;
  recordedByUserId: string;
  approvalStatus: string;
  approvedByUserId: string | null;
  approvedAt: string | null;
  createdAt: string;
  rowVersion: string;
};
type RuleSet = {
  id: string;
  taxYear: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  version: number;
  rulesJson: string;
  officialSourceUrl: string;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type PayrollCompensation = {
  id: string;
  employeeId: string;
  employee: string;
  targetKind: "Gross" | "Net";
  amount: number;
  currencyCode: string;
  payBasisCode: string;
  effectiveFrom: string;
  version: number;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type PayrollCompensationAccess = {
  view: boolean;
  change: boolean;
  approve: boolean;
};
type PayrollCompensationEmployee = {
  id: string;
  personnelCode: string;
  fullName: string;
};
type PayrollPriorEmployerTaxBase = {
  id: string;
  employeeId: string;
  employee: string;
  taxYear: number;
  declarationKind: "HasPriorEmployer" | "NoPriorEmployer";
  baseEntriesJson: string;
  evidenceReference: string;
  version: number;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type PayrollRun = {
  id: string;
  periodKind: string;
  periodStart: string;
  periodEnd: string;
  profileCode: string;
  status: string;
  employeeCount: number;
  snapshotSha256: string;
  blockersJson: string;
  createdAt: string;
  createdByUserId: string;
};
type PayrollRunSnapshotDetail = PayrollRun & { snapshotJson: string };
type PayrollComponentPreview = {
  runId: string;
  stage: string;
  payrollResultCreated: boolean;
  warning: string;
  employees: {
    employeeId: string;
    personnelCode: string;
    fullName: string;
    targetKind: "Gross" | "Net";
    targetAmount: number;
    periodTargetAmount: number;
    grossCandidate: number;
    grossEarnings: number;
    employeeDeductions: number;
    netPay: number;
    baseAggregates: {
      mappingType: string;
      targetCode: string;
      amount: number;
      unit: string;
    }[];
    components: {
      key: string;
      label: string;
      category: string;
      amount: number;
      unit: string;
      mappingCodes: Record<string, string>;
      mappingTreatments: Record<string, string>;
    }[];
  }[];
};
type PayrollRunCalculation = {
  id: string;
  runId: string;
  version: number;
  runSnapshotSha256: string;
  resultSha256: string;
  status: string;
  resultJson: string;
  createdByUserId: string;
  createdAt: string;
  approvedByUserId: string | null;
  approvedAt: string | null;
};
type Payroll1003ATarget = { runId: string; calculationId: string };
type PayrollEmployeeWorkplaceAssignment = {
  id: string;
  employeeId: string;
  employee: string;
  workplaceCode: string;
  effectiveFrom: string;
  version: number;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type PayrollWorkplaceCalendar = {
  id: string;
  workplaceCode: string;
  effectiveFrom: string;
  version: number;
  weeklyMinutesJson: string;
  dateOverridesJson: string;
  policyReference: string;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type PayrollEmployeeCalendarOverride = {
  id: string;
  employeeId: string;
  employee: string;
  effectiveFrom: string;
  version: number;
  weeklyMinutesJson: string;
  dateOverridesJson: string;
  policyReference: string;
  status: string;
  createdByUserId: string;
  approvedByUserId: string | null;
  createdAt: string;
  approvedAt: string | null;
  canApprove: boolean;
  rowVersion: string;
};
type CalendarKind = "assignments" | "calendars" | "overrides";
type HrSummary = {
  from: string;
  to: string;
  employeesAtPeriodEnd: number;
  attendanceRecordCount: number;
  employeesWithAttendance: number;
  workedMinutes: number;
  overtimeMinutes: number;
  leaveRequestCount: number;
  requestedLeaveDays: number;
  leaveStatuses: {
    status: string;
    requestCount: number;
    requestedDays: number;
  }[];
};
type Section =
  | "employees"
  | "leave"
  | "attendance"
  | "report"
  | "rules"
  | "compensation"
  | "runs"
  | "calendar";

async function request<T>(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await authenticatedFetch(path, token, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const validation =
      body?.errors && typeof body.errors === "object"
        ? Object.values(body.errors)
            .flat()
            .find((value) => typeof value === "string" && value.trim())
        : undefined;
    const text = (value: unknown) =>
      typeof value === "string" && value.trim() ? value : undefined;
    throw new HrRequestError(
      (validation as string | undefined) ??
        text(body?.detail) ??
        text(body?.error) ??
        text(body?.title) ??
        `İstek başarısız (${response.status})`,
      response.status,
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

/** API failure with its HTTP status, so the page can tell retryable failures (5xx) from business rules. */
class HrRequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Only network failures and server errors are worth retrying; 4xx answers are business/validation rules. */
function isRetryableHrError(error: unknown) {
  if (error instanceof HrRequestError) return error.status >= 500;
  return error instanceof TypeError;
}

/** "2026-12-07" → "07.12.2026" without going through Date (no timezone shifts). */
function formatHrDate(value: string | null | undefined) {
  if (!value) return "—";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
}

/** "07.12 – 09.12.2026"; both dates in full when the years differ. */
function formatHrDateRange(start: string, end: string) {
  const a = start.match(/^(\d{4})-(\d{2})-(\d{2})/),
    b = end.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!a || !b) return `${formatHrDate(start)} – ${formatHrDate(end)}`;
  if (start.slice(0, 10) === end.slice(0, 10)) return formatHrDate(start);
  return a[1] === b[1]
    ? `${a[3]}.${a[2]} – ${b[3]}.${b[2]}.${b[1]}`
    : `${formatHrDate(start)} – ${formatHrDate(end)}`;
}

/** Inclusive calendar days between two yyyy-mm-dd dates; 0 when invalid or reversed. */
function hrCalendarDays(start: string, end: string) {
  const parse = (value: string) => {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match
      ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : NaN;
  };
  const days = Math.round((parse(end) - parse(start)) / 86_400_000) + 1;
  return Number.isFinite(days) && days > 0 ? days : 0;
}

function hrTokenUserId(token: string) {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(
      atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")),
    ) as { sub?: unknown };
    return typeof decoded.sub === "string" ? decoded.sub.toLowerCase() : null;
  } catch {
    return null;
  }
}

const today = localDateString();

const hrErrorTranslations: Record<string, string> = {
  "Personel kodu veya kullanıcı eşlemesi bu firmada zaten kullanılıyor.":
    "This employee code or user link is already in use for this company.",
  "Personel kaydı başka bir kullanıcı tarafından değiştirildi; yenileyip tekrar deneyin.":
    "This employee record was changed by another user. Refresh and try again.",
  "Güncel kayıt sürümü zorunludur.": "The current record version is required.",
  "Çalışan, standart izin türü (Annual/Health/Unpaid/Excuse/Other), geçerli tarih aralığı ve pozitif izin günü girin; gün sayısı tarih aralığındaki takvim gününü aşamaz.":
    "Enter an employee, leave type, valid date range, and positive leave days no greater than the calendar days in the selected range.",
  "Aktif personel bulunamadı.": "No active employee was found.",
  "Bu tarih aralığı mevcut bir izin talebiyle çakışıyor.":
    "This date range overlaps an existing leave request.",
  "Bu izin talebi başka bir bekleyen veya onaylı izinle çakışıyor; çakışan talebi önce karara bağlayın.":
    "This leave request overlaps another pending or approved request. Resolve the overlapping request first.",
  "İzin tarihleri eşzamanlı güncellendi; listeyi yenileyip tekrar deneyin.":
    "Leave dates changed concurrently. Refresh the list and try again.",
  "Not en fazla 1000 karakter olabilir.":
    "The note cannot exceed 1,000 characters.",
  "Yalnız bekleyen izin talepleri karara bağlanabilir.":
    "Only pending leave requests can be reviewed.",
  "Talebi oluşturan kullanıcı kendi talebini onaylayamaz.":
    "The user who submitted a request cannot approve their own request.",
  "Geçerli kayıt sürümü zorunludur.": "A valid record version is required.",
  "İzin talebi başka bir kullanıcı tarafından değiştirildi.":
    "This leave request was changed by another user.",
  "Yalnız bekleyen izin talepleri iptal edilebilir.":
    "Only pending leave requests can be cancelled.",
  "Bitiş tarihi başlangıç tarihinden önce olamaz.":
    "The end date cannot be earlier than the start date.",
  "Çalışan ve günlük toplamı 1440 dakikayı aşmayan geçerli süreler girin.":
    "Enter valid work and overtime durations with a daily total of no more than 1,440 minutes.",
  "Personel bulunamadı.": "Employee was not found.",
  "Puantaj tarihi işe giriş ve varsa işten ayrılış tarihleri arasında olmalıdır.":
    "The attendance date must fall within the employee's recorded employment dates.",
  "İzin tarihleri işe giriş ve varsa işten ayrılış tarihleri arasında olmalıdır.":
    "Leave dates must fall within the employee's recorded employment dates.",
  "Bu personel için tarihte puantaj kaydı var; listeyi yenileyip düzeltme uç noktasını kullanın.":
    "An attendance record already exists for this employee and date. Refresh the list and use the correction action.",
  "Bu personel için tarihte puantaj kaydı var; düzeltme uç noktasını kullanın.":
    "An attendance record already exists for this employee and date. Use the correction action.",
  "Geçerli süreler ve güncel kayıt sürümü zorunludur.":
    "Valid durations and the current record version are required.",
  "Bu personel için hedef tarihte zaten bir puantaj kaydı var.":
    "An attendance record already exists for this employee on the selected date.",
  "Puantaj kaydı başka bir kullanıcı tarafından değiştirildi.":
    "This attendance record was changed by another user.",
  "Türkiye kural seti için vergi yılı, geçerli tarih aralığı, HTTPS kaynak bağlantısı ve 64 KiB sınırındaki JSON kurallar zorunludur.":
    "A tax year, valid date range, HTTPS source link, and JSON rules within the 64 KiB limit are required for a Türkiye rule set.",
  "1003A XML üretimi için bu dönemi kapsayan, ikinci kişi tarafından onaylanmış 1003A/MUHSGK_21 profili ve işveren bilgileri bulunmalıdır.":
    "The period must have a second-person-approved 1003A/MUHSGK_21 profile with employer details before XML can be generated.",
  "Kural setini oluşturan kullanıcı kendi değişikliğini onaylayamaz.":
    "The user who created a rule set cannot approve their own change.",
  "Taslak kural seti ve güncel kayıt sürümü gerekli.":
    "A draft rule set and the current record version are required.",
  "Kural seti başka bir kullanıcı tarafından değiştirildi.":
    "This rule set was changed by another user.",
  "Parametre şeması için schemaVersion=1 zorunludur.":
    "The parameter set must use schemaVersion 1.",
  "Parametreler bir JSON dizisi olmalı ve en fazla 512 kayıt içermelidir.":
    "Parameters must be a JSON array with no more than 512 entries.",
  "Ödeme esasları JSON dizisi olmalı ve en fazla 128 kayıt içermelidir.":
    "Pay bases must be a JSON array with no more than 128 entries.",
  "Her ödeme esası için kod, etiket, geçerli birim, profil ve kural seti zarfı içi yürürlük tarihleri zorunludur.":
    "Each pay basis needs a code, label, valid unit, profile, and effective dates within the rule-set period.",
  "Her parametrede geçerli key, label, valueType/value, unit, profile ve zarf içinde kalan yürürlük tarihleri zorunludur.":
    "Each parameter needs a valid key, label, type/value, unit, profile, and effective dates within the rule-set period.",
  "Her parametre için 1–16 kaynak girdisi zorunludur.":
    "Each parameter needs between one and 16 source references.",
  "Her bordro parametresi, kalemi ve eşlemesi resmi HTTPS kaynağı ile şirket içi politika belge/referansını birlikte içermelidir.":
    "Each payroll parameter, component, and mapping needs both an official HTTPS source and an internal company policy document or reference.",
  "Kaynak türü official veya employerPolicy olmalı ve belge/referans alanı girilmelidir.":
    "Each source needs a reference and must be official or an employer policy.",
  "Resmi kaynak için HTTPS URL zorunludur.":
    "Official sources require an HTTPS URL.",
  "Parametre kaynağı URL’si HTTPS olmalıdır.":
    "Parameter source URLs must use HTTPS.",
  "Hesap önizlemesi en fazla 5.000 çalışan-kalem çifti hesaplar; grubu daha küçük run taslaklarına bölün.":
    "A component preview is limited to 5,000 employee-component pairs. Split the group into smaller run drafts.",
  "Aynı yürürlük tarihi için başka bir taslak eşzamanlı kaydedildi; listeyi yenileyip tekrar deneyin.":
    "Another draft for the same effective date was saved at the same time. Refresh the list and try again.",
  "Personel, Gross/Net hedefi, dört ondalık basamağı aşmayan pozitif tutar, üç harfli para birimi, ödeme esası kodu ve yürürlük başlangıcı zorunludur.":
    "Enter an employee, Gross/Net target, positive amount with at most four decimal places, three-letter currency code, pay-basis code, and effective date.",
  "Ücret yürürlük tarihi personelin kayıtlı istihdam aralığı dışında olamaz.":
    "The compensation effective date must fall within the employee’s recorded employment dates.",
  "Ücret değişikliğini oluşturan kullanıcı kendi değişikliğini onaylayamaz.":
    "The user who requested a compensation change cannot approve it.",
  "Ücret değişikliğini oluşturan kullanıcı kendi değişikliğini reddedemez.":
    "The user who requested a compensation change cannot reject it.",
  "Bekleyen ücret değişikliği ve güncel kayıt sürümü gerekli.":
    "A pending compensation change and the current record version are required.",
  "Bu personel ve yürürlük tarihi için onaylı ücret kaydı zaten var; yeni sürümün yürürlük tarihini seçin.":
    "An approved compensation record already exists for this employee and effective date. Choose another effective date.",
  "Bu personel ve yürürlük tarihi için başka bir ücret sürümü onaylandı.":
    "Another compensation version was approved for this employee and effective date.",
  "Kurallar geçerli JSON olmalıdır.": "Rules must be valid JSON.",
  "Başlangıç ve bitiş tarihi girin; bitiş başlangıçtan önce olamaz.":
    "Enter start and end dates; the end date cannot be earlier than the start date.",
  "Rapor dönemi en fazla 366 takvim günü olabilir.":
    "The report period can cover no more than 366 calendar days.",
};

function localizeHrError(error: unknown, isEn: boolean): string {
  const message = error instanceof Error ? error.message : String(error);
  if (!isEn) return message;
  const status = message.match(/^İstek başarısız \((\d{3})\)$/);
  if (status) return `Request failed (${status[1]}).`;
  if (message === "One or more validation errors occurred.")
    return "Please check the entered information and try again.";
  if (
    message.startsWith("'") &&
    message.includes("' parametresinin '") &&
    message.includes("yürürlük aralıkları çakışamaz.")
  )
    return "Effective date ranges for the same parameter and profile cannot overlap.";
  return hrErrorTranslations[message] ?? message;
}


function leaveTypeLabel(leaveType: string, isEn: boolean): string {
  const labels: Record<string, [string, string]> = {
    Annual: ["Yıllık", "Annual"],
    Health: ["Sağlık", "Health"],
    Unpaid: ["Ücretsiz", "Unpaid"],
    Excuse: ["Mazeret", "Excuse"],
    Other: ["Diğer", "Other"],
  };
  return labels[leaveType]?.[isEn ? 1 : 0] ?? leaveType;
}

function payrollBlockerLabel(
  code: string,
  isEn: boolean,
  employees: Employee[],
): string {
  const [key, employeeId] = code.split(":");
  const employee = employeeId
    ? employees.find((x) => x.id === employeeId)
    : undefined;
  const person = employee?.personnelCode ?? employeeId;
  const labels: Record<string, [string, string]> = {
    "calculation-engine-not-enabled": [
      "Onaylı bordro tahakkuku etkin değil; formül önizlemesi nihai sonuç oluşturmaz.",
      "Approved payroll accrual is not enabled; formula preview does not create a final result.",
    ],
    "employer-declaration-profile-not-approved": [
      "Firma için onaylı 1003A/1003B beyan profili yok.",
      "No approved 1003A/1003B declaration profile is configured for this company.",
    ],
    "declaration-business-validation-not-configured": [
      "Beyan türüne özel GİB iş kuralı doğrulaması yapılandırılmadı.",
      "Form-specific GIB business-rule validation is not configured.",
    ],
    "tax-social-security-accounting-mappings-not-configured": [
      "Vergi, SGK veya muhasebe eşlemeleri firma için onaylanmamış.",
      "Tax, social security, and accounting mappings are not approved for this company.",
    ],
    "period-crosses-tax-year-boundary": [
      "Dönem birden fazla vergi yılına taşıyor.",
      "The period crosses a tax-year boundary.",
    ],
    "approved-rule-set-missing": [
      "Dönemi kapsayan onaylı kural seti yok.",
      "No approved rule set covers the period.",
    ],
    "approved-rule-set-ambiguous": [
      "Dönemi kapsayan birden fazla onaylı kural seti var.",
      "Multiple approved rule sets cover the period.",
    ],
    "approved-rule-set-incomplete": [
      "Onaylı kural setinde eksik veya geçersiz parametre, formül ya da eşleme var.",
      "The approved rule set has missing or invalid parameters, formulas, or mappings.",
    ],
    "approved-rule-set-profile-incomplete": [
      "Seçilen profil ve dönem için parametre, kalem veya eşleme kapsamı eksik.",
      "Parameter, component, or mapping coverage is missing for the selected profile and period.",
    ],
    "employee-outside-employment": [
      "Personelin çalışma aralığı seçilen dönemle uyuşmuyor.",
      "The employee employment dates do not overlap the selected period.",
    ],
    "employment-proration-not-configured": [
      "Dönem içi işe giriş/ayrılış için onaylı kıst ücret kuralı yok.",
      "No approved partial-period proration rule covers the hire or termination date.",
    ],
    "approved-compensation-missing": [
      "Onaylı ücret kaydı bulunamadı.",
      "No approved compensation record was found.",
    ],
    "pay-basis-mapping-missing": [
      "Ücret ödeme esası için bu profil ve dönem aralığında onaylı eşleme yok.",
      "No approved mapping covers this pay basis, profile, and period.",
    ],
    "compensation-change-within-period": [
      "Dönem içinde ücret değişikliği var; dönem içi dağıtım kuralı gerekli.",
      "Compensation changes within the period; an approved proration rule is required.",
    ],
    "attendance-period-completeness-not-confirmed": [
      "Puantajın dönem için tam olduğu doğrulanmadı; eksik günler sıfır sayılamaz.",
      "Attendance completeness for the period is unconfirmed; missing days cannot be treated as zero.",
    ],
    "workplace-assignment-missing": [
      "Dönem başında geçerli onaylı işyeri ataması yok.",
      "No approved workplace assignment is effective at period start.",
    ],
    "workplace-assignment-change-within-period": [
      "İşyeri ataması dönem içinde değişiyor; tek takvimle tamlık doğrulanamıyor.",
      "The workplace assignment changes inside the period; completeness cannot be checked against one calendar.",
    ],
    "workplace-calendar-missing": [
      "İşyeri için dönemi kapsayan onaylı çalışma takvimi yok.",
      "No approved workplace calendar covers the period.",
    ],
    "workplace-calendar-change-within-period": [
      "İşyeri çalışma takvimi dönem içinde değişiyor.",
      "The workplace calendar changes inside the period.",
    ],
    "employee-calendar-override-change-within-period": [
      "Kişisel çalışma takvimi istisnası dönem içinde değişiyor.",
      "The employee calendar override changes inside the period.",
    ],
    "approved-work-calendar-invalid": [
      "Onaylı çalışma takvimi geçersiz.",
      "The approved work calendar is invalid.",
    ],
    "attendance-days-missing": [
      "Takvimde beklenen en az bir çalışma günü için açık puantaj kaydı yok.",
      "At least one scheduled workday has no explicit attendance entry.",
    ],
    "attendance-approval-pending": [
      "Dönemde onay bekleyen puantaj kaydı var.",
      "The period contains attendance awaiting approval.",
    ],
    "pending-leave-decision": [
      "Bekleyen izin talebi karara bağlanmalı.",
      "A pending leave request must be resolved.",
    ],
    "leave-crosses-period-boundary": [
      "İzin talebi dönem sınırını aşıyor; günleri döneme dağıtma kuralı yok.",
      "A leave request crosses the period boundary; no approved rule allocates its days to this period.",
    ],
    "leave-pay-effects-not-configured": [
      "İzin ücret etkisi firma için onaylanmamış.",
      "Leave pay effects are not approved for this company.",
    ],
    "overtime-pay-effects-not-configured": [
      "Fazla mesai ücret etkisi firma için onaylanmamış.",
      "Overtime pay effects are not approved for this company.",
    ],
    "same-employer-ytd-source-integrity-failed": [
      "Önceki aynı işveren formül sonucunun bütünlüğü doğrulanamadı.",
      "A prior same-employer formula result failed its integrity check.",
    ],
    "same-employer-ytd-periods-incomplete": [
      "Vergi yılı başından dönem başlangıcına kadar kesintisiz onaylı aynı işveren dönemleri yok.",
      "Approved same-employer periods do not continuously cover the year-to-date range.",
    ],
    "work-calendar-period-not-confirmed": [
      "Planlı süre için dönemi kapsayan onaylı iş takvimi doğrulanamadı.",
      "No approved work calendar could confirm the scheduled time for this period.",
    ],
  };
  if (key === "prior-employer-tax-base-declaration-missing")
    return isEn
      ? `A ${code.split(":")[2]} prior-employer status/tax-base declaration for ${person} is missing or unapproved.`
      : `${person} için ${code.split(":")[2]} vergi yılı önceki işveren beyanı eksik veya onaysız.`;
  const text = labels[key]?.[isEn ? 1 : 0] ?? code;
  return person && key !== code ? `${text} (${person})` : text;
}

function formatPayrollSnapshot(snapshotJson: string): string {
  try {
    return JSON.stringify(JSON.parse(snapshotJson), null, 2);
  } catch {
    return snapshotJson;
  }
}

type HrDefaultScreenField = EmployeeScreenField & { enLabel: string };
const hrCompensationDefaultFields: HrDefaultScreenField[] = [
  { key: "employee", label: "Personel", enLabel: "Employee", visible: true, position: 0 },
  { key: "targetKind", label: "Hedef", enLabel: "Target", visible: true, position: 1 },
  { key: "amount", label: "Tutar", enLabel: "Amount", visible: true, position: 2 },
  { key: "currencyCode", label: "Para birimi", enLabel: "Currency", visible: true, position: 3 },
  { key: "payBasisCode", label: "Ödeme esası", enLabel: "Pay basis", visible: true, position: 4 },
  { key: "effectiveFrom", label: "Yürürlük", enLabel: "Effective", visible: true, position: 5 },
  { key: "status", label: "Durum", enLabel: "Status", visible: true, position: 6 },
  { key: "actions", label: "İşlem", enLabel: "Action", visible: true, position: 7, fixed: true },
];
const hrTaxDeclarationDefaultFields: HrDefaultScreenField[] = [
  { key: "employee", label: "Personel", enLabel: "Employee", visible: true, position: 0 },
  { key: "taxYear", label: "Yıl / sürüm", enLabel: "Year / version", visible: true, position: 1 },
  { key: "declarationKind", label: "Beyan türü", enLabel: "Declaration", visible: true, position: 2 },
  { key: "baseEntries", label: "Matrahlar", enLabel: "Base entries", visible: true, position: 3 },
  { key: "evidenceReference", label: "Kanıt ref.", enLabel: "Evidence ref.", visible: true, position: 4 },
  { key: "status", label: "Durum", enLabel: "Status", visible: true, position: 5 },
  { key: "actions", label: "İşlem", enLabel: "Action", visible: true, position: 6, fixed: true },
];
const hrPayrollDraftDefaultFields: HrDefaultScreenField[] = [
  { key: "period", label: "Dönem", enLabel: "Period", visible: true, position: 0 },
  { key: "profileCode", label: "Profil", enLabel: "Profile", visible: true, position: 1 },
  { key: "employeeCount", label: "Personel", enLabel: "Employees", visible: true, position: 2 },
  { key: "status", label: "Durum", enLabel: "Status", visible: true, position: 3 },
  { key: "blockers", label: "Engeller", enLabel: "Blockers", visible: true, position: 4 },
  { key: "snapshotSha256", label: "SHA-256", enLabel: "SHA-256", visible: true, position: 5 },
  { key: "createdAt", label: "Oluşturulma", enLabel: "Created", visible: true, position: 6 },
  { key: "actions", label: "Snapshot", enLabel: "Snapshot", visible: true, position: 7, fixed: true },
];
const hrPayrollRuleSetDefaultFields: HrDefaultScreenField[] = [
  { key: "taxYear", label: "Yıl", enLabel: "Year", visible: true, position: 0 },
  { key: "effectivePeriod", label: "Geçerlilik", enLabel: "Effective", visible: true, position: 1 },
  { key: "version", label: "Sürüm", enLabel: "Version", visible: true, position: 2 },
  { key: "officialSourceUrl", label: "Kaynak", enLabel: "Source", visible: true, position: 3 },
  { key: "rules", label: "Parametreler", enLabel: "Parameters", visible: true, position: 4 },
  { key: "status", label: "Durum", enLabel: "Status", visible: true, position: 5 },
  { key: "approvedAt", label: "Onay tarihi", enLabel: "Approved at", visible: false, position: 6 },
  { key: "actions", label: "İşlem", enLabel: "Action", visible: true, position: 7, fixed: true },
];
function hrMergeScreenFields(
  defaults: HrDefaultScreenField[],
  returned: EmployeeScreenField[],
): EmployeeScreenField[] {
  const allowed = new Set(defaults.map((field) => field.key));
  const fields = returned
    .filter((field) => field && allowed.has(field.key))
    .map((field) => ({ ...field }));
  if (!fields.length) return defaults;
  const actions = fields.find((field) => field.key === "actions");
  if (actions) {
    actions.fixed = true;
    actions.visible = true;
  } else {
    const fallback = defaults.find((field) => field.key === "actions");
    if (fallback)
      fields.push({
        ...fallback,
        position: Math.max(...fields.map((field) => field.position)) + 1,
      });
  }
  return fields;
}
function hrVisibleScreenFields(fields: EmployeeScreenField[]) {
  return fields
    .filter((field) => field.key === "actions" || field.visible)
    .sort(
      (a, b) =>
        (a.key === "actions" ? 1 : 0) - (b.key === "actions" ? 1 : 0) ||
        a.position - b.position,
    );
}
function hrScreenFieldLabel(
  defaults: HrDefaultScreenField[],
  field: EmployeeScreenField,
  isEn: boolean,
) {
  const fallback = defaults.find((item) => item.key === field.key);
  return isEn && fallback && fallback.label === field.label
    ? fallback.enLabel
    : field.label;
}
function hrScreenFieldStyle(field: EmployeeScreenField) {
  return field.width
    ? { width: field.width, minWidth: field.width }
    : undefined;
}

export default function HumanResourcesPage({
  token,
  role,
  locale = "tr",
  initialSection = "employees",
  rulesOnly = false,
  recordParamPage,
  onNavigate,
}: {
  token: string;
  role: string;
  locale?: "tr" | "en";
  /** Opening tab; the hr-* system page keys open their own tab when they render this legacy screen. */
  initialSection?: Section;
  /** The standalone Rules route never loads or renders other payroll or HR data. */
  rulesOnly?: boolean;
  onNavigate?: (page: string) => void;
  /** Sekme anahtarı (`hr-employee-create`): sistem personel listesinin `employeeId` sayfa parametresi o personeli açar. */
  recordParamPage?: string;
}) {
  const isEn = locale === "en",
    admin = role === "TenantAdmin";
  const [section, setSection] = useState<Section>(rulesOnly ? "rules" : initialSection === "report" && !admin ? "employees" : initialSection),
    [employees, setEmployees] = useState<Employee[]>([]),
    [leaves, setLeaves] = useState<Leave[]>([]),
    [attendance, setAttendance] = useState<Attendance[]>([]),
    [rules, setRules] = useState<RuleSet[]>([]),
    [compensationAccess, setCompensationAccess] =
      useState<PayrollCompensationAccess>({
        view: false,
        change: false,
        approve: false,
      }),
    [compensations, setCompensations] = useState<PayrollCompensation[]>([]),
    [compensationEmployees, setCompensationEmployees] = useState<
      PayrollCompensationEmployee[]
    >([]),
    [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]),
    [selectedRunSnapshot, setSelectedRunSnapshot] =
      useState<PayrollRunSnapshotDetail | null>(null),
    [selectedRunPreview, setSelectedRunPreview] =
      useState<PayrollComponentPreview | null>(null);
  const [leaveSearch, setLeaveSearch] = useState(""),
    [attendanceSearch, setAttendanceSearch] = useState(""),
    [compensationSearch, setCompensationSearch] = useState(""),
    [payrollRunSearch, setPayrollRunSearch] = useState("");
  // Status chips of the list toolbars ("" = all) and the toolbar element hosting grid tools.
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState(""),
    [leaveStatusFilter, setLeaveStatusFilter] = useState("Requested"),
    [attendanceStatusFilter, setAttendanceStatusFilter] = useState(""),
    [compensationStatusFilter, setCompensationStatusFilter] = useState(""),
    [gridToolsSlot, setGridToolsSlot] = useState<HTMLDivElement | null>(null);
  const [selectedRunCalculations, setSelectedRunCalculations] = useState<
    PayrollRunCalculation[]
  >([]);
  const [payroll1003ATarget, setPayroll1003ATarget] =
      useState<Payroll1003ATarget | null>(null),
    [payroll1003AJson, setPayroll1003AJson] = useState("");
  const [employeeScreenFields, setEmployeeScreenFields] = useState<
    EmployeeScreenField[]
  >([
    {
      key: "personnelCode",
      label: "Personel kodu",
      visible: true,
      position: 0,
    },
    { key: "fullName", label: "Ad soyad", visible: true, position: 1 },
    { key: "department", label: "Departman", visible: true, position: 2 },
    { key: "jobTitle", label: "Görev", visible: true, position: 3 },
    {
      key: "employmentCategory",
      label: "Çalışan kategorisi",
      visible: true,
      position: 4,
    },
    { key: "status", label: "Durum", visible: true, position: 5 },
    {
      key: "actions",
      label: "İşlemler",
      visible: true,
      position: 6,
      fixed: true,
    },
  ]);
  const [leaveScreenFields, setLeaveScreenFields] = useState<
    EmployeeScreenField[]
  >([
    { key: "employee", label: "Personel", visible: true, position: 0 },
    { key: "leaveType", label: "Tür", visible: true, position: 1 },
    { key: "startDate", label: "Başlangıç", visible: true, position: 2 },
    { key: "endDate", label: "Bitiş", visible: true, position: 3 },
    { key: "requestedDays", label: "Gün", visible: true, position: 4 },
    { key: "status", label: "Durum", visible: true, position: 5 },
    { key: "actions", label: "İşlem", visible: true, position: 6, fixed: true },
  ]);
  const [attendanceScreenFields, setAttendanceScreenFields] = useState<
    EmployeeScreenField[]
  >([
    { key: "employee", label: "Personel", visible: true, position: 0 },
    { key: "workDate", label: "Tarih", visible: true, position: 1 },
    { key: "workedMinutes", label: "Çalışma", visible: true, position: 2 },
    {
      key: "overtimeMinutes",
      label: "Fazla mesai",
      visible: true,
      position: 3,
    },
    { key: "note", label: "Not", visible: true, position: 4 },
    { key: "actions", label: "İşlem", visible: true, position: 5, fixed: true },
  ]);
  const [workplaceAssignmentScreenFields, setWorkplaceAssignmentScreenFields] =
    useState<EmployeeScreenField[]>([
      { key: "employee", label: "Personel", visible: true, position: 0 },
      { key: "workplaceCode", label: "İşyeri", visible: true, position: 1 },
      { key: "effectiveFrom", label: "Yürürlük", visible: true, position: 2 },
      {
        key: "versionStatus",
        label: "Sürüm / durum",
        visible: true,
        position: 3,
      },
      {
        key: "actions",
        label: "İşlem",
        visible: true,
        position: 4,
        fixed: true,
      },
    ]);
  const [workplaceCalendarScreenFields, setWorkplaceCalendarScreenFields] =
    useState<EmployeeScreenField[]>([
      { key: "workplaceCode", label: "İşyeri", visible: true, position: 0 },
      { key: "effectiveFrom", label: "Yürürlük", visible: true, position: 1 },
      {
        key: "versionStatus",
        label: "Sürüm / durum",
        visible: true,
        position: 2,
      },
      { key: "policyReference", label: "Politika", visible: true, position: 3 },
      { key: "calendar", label: "Takvim JSON", visible: true, position: 4 },
      {
        key: "actions",
        label: "İşlem",
        visible: true,
        position: 5,
        fixed: true,
      },
    ]);
  const [
    employeeCalendarOverrideScreenFields,
    setEmployeeCalendarOverrideScreenFields,
  ] = useState<EmployeeScreenField[]>([
    { key: "employee", label: "Personel", visible: true, position: 0 },
    { key: "effectiveFrom", label: "Yürürlük", visible: true, position: 1 },
    {
      key: "versionStatus",
      label: "Sürüm / durum",
      visible: true,
      position: 2,
    },
    { key: "policyReference", label: "Politika", visible: true, position: 3 },
    { key: "actions", label: "İşlem", visible: true, position: 4, fixed: true },
  ]);
  const [compensationScreenFields, setCompensationScreenFields] = useState<
      EmployeeScreenField[]
    >(hrCompensationDefaultFields),
    [taxDeclarationScreenFields, setTaxDeclarationScreenFields] = useState<
      EmployeeScreenField[]
    >(hrTaxDeclarationDefaultFields),
    [payrollDraftScreenFields, setPayrollDraftScreenFields] = useState<
      EmployeeScreenField[]
    >(hrPayrollDraftDefaultFields),
    [payrollRuleSetScreenFields, setPayrollRuleSetScreenFields] = useState<
      EmployeeScreenField[]
    >(hrPayrollRuleSetDefaultFields);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setErrorText] = useState(""),
    [errorRetryable, setErrorRetryable] = useState(false),
    [message, setMessage] = useState("");
  // Plain messages (client validation, clearing) are never retryable; API failures go through reportError.
  const setError = (value: string) => {
    setErrorText(value);
    setErrorRetryable(false);
  };
  const reportError = (e: unknown) => {
    setErrorText(localizeHrError(e, isEn));
    setErrorRetryable(isRetryableHrError(e));
  };
  const currentUserId = hrTokenUserId(token);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [creatingEmployee, setCreatingEmployee] = useState(false);
  const employeeDialog = useRef<HTMLDialogElement>(null);
  const stayAfterEmployeeCreate = useRef(false);
  const leaveForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!creatingEmployee) return;
    const dialog = employeeDialog.current;
    dialog?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [creatingEmployee]);
  // Current row of the visible list tab (list type); reset when the tab changes.
  const [hrCurrent, setHrCurrent] = useState<string | null>(null);
  const [hrGridReset, setHrGridReset] = useState(0);
  // Definition screens (Bordro kural setleri, İşyeri ve takvim): Yeni (F2) opened the create form in the right pane.
  const [hrCreating, setHrCreating] = useState(false),
    [calendarKind, setCalendarKind] = useState<CalendarKind>("assignments");
  const hrGridExportRef = useRef<GridExportActions | null>(null);
  const [ruleSearchHost, setRuleSearchHost] = useState<HTMLDivElement | null>(null);
  const [openedRuleSetId, setOpenedRuleSetId] = useState<string | null>(null);
  const [visibleRuleCount, setVisibleRuleCount] = useState(0);
  const [ruleListReadToken, setRuleListReadToken] = useState<string | null>(null);
  const ruleListRead = useRef<symbol | null>(null);
  const payrollRuleList = rulesOnly && admin;
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null),
    [editingAttendance, setEditingAttendance] = useState<Attendance | null>(
      null,
    );
  const [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [department, setDepartment] = useState(""),
    [job, setJob] = useState(""),
    [employmentCategory, setEmploymentCategory] = useState(""),
    [email, setEmail] = useState(""),
    [linkedUserId, setLinkedUserId] = useState(""),
    [hireDate, setHireDate] = useState(today);
  const [employeeId, setEmployeeId] = useState(""),
    [leaveType, setLeaveType] = useState("Annual"),
    [startDate, setStartDate] = useState(today),
    [endDate, setEndDate] = useState(today),
    [days, setDays] = useState("1"),
    [daysTouched, setDaysTouched] = useState(false),
    [leaveNote, setLeaveNote] = useState("");
  // True once the user changed the leave create form and until it is saved: the panel that hides the form says so.
  const [leaveDraftDirty, setLeaveDraftDirty] = useState(false);
  const [workDate, setWorkDate] = useState(today),
    [workedMinutes, setWorkedMinutes] = useState("480"),
    [overtimeMinutes, setOvertimeMinutes] = useState("0"),
    [attendanceNote, setAttendanceNote] = useState("");
  const [reportFrom, setReportFrom] = useState(`${today.slice(0, 7)}-01`),
    [reportTo, setReportTo] = useState(today),
    [summary, setSummary] = useState<HrSummary | null>(null),
    [reportParamsOpen, setReportParamsOpen] = useState(true),
    // Set when a run found an empty date while the parameters were hidden: once they are shown, focus that field.
    [reportParamsFocusPending, setReportParamsFocusPending] = useState(false);
  useEffect(() => {
    if (!reportParamsFocusPending || !reportParamsOpen) return;
    setReportParamsFocusPending(false);
    const form = document.getElementById(HR_REPORT_FORM_ID) as HTMLFormElement | null;
    if (form) focusInvalidHrReportParam(form);
  }, [reportParamsFocusPending, reportParamsOpen]);
  const [taxYear, setTaxYear] = useState("2026"),
    [effectiveFrom, setEffectiveFrom] = useState(today),
    [effectiveTo, setEffectiveTo] = useState(""),
    [source, setSource] = useState(""),
    [rulesJson, setRulesJson] = useState('{"schemaVersion":1,"parameters":[]}'),
    [declarationPeriodRuleRef, setDeclarationPeriodRuleRef] = useState(""),
    [declarationEmployerPolicyRef, setDeclarationEmployerPolicyRef] =
      useState(""),
    [declarationTaxOffice, setDeclarationTaxOffice] = useState(""),
    [declarationTaxNumber, setDeclarationTaxNumber] = useState(""),
    [declarationEmployerTitle, setDeclarationEmployerTitle] = useState(""),
    [declarationPhoneArea, setDeclarationPhoneArea] = useState(""),
    [declarationPhoneNumber, setDeclarationPhoneNumber] = useState(""),
    [declarationBranchNumber, setDeclarationBranchNumber] = useState("");
  const [compensationEmployeeId, setCompensationEmployeeId] = useState(""),
    [compensationTarget, setCompensationTarget] = useState<"Gross" | "Net">(
      "Gross",
    ),
    [compensationAmount, setCompensationAmount] = useState(""),
    [compensationCurrency, setCompensationCurrency] = useState(""),
    [compensationPayBasis, setCompensationPayBasis] = useState(""),
    [compensationEffectiveFrom, setCompensationEffectiveFrom] = useState(today);
  const [priorBases, setPriorBases] = useState<PayrollPriorEmployerTaxBase[]>(
      [],
    ),
    [priorBaseEmployeeId, setPriorBaseEmployeeId] = useState(""),
    [priorBaseTaxYear, setPriorBaseTaxYear] = useState("2026"),
    [priorBaseKind, setPriorBaseKind] = useState<
      "HasPriorEmployer" | "NoPriorEmployer"
    >("NoPriorEmployer"),
    [priorBaseEntries, setPriorBaseEntries] = useState("[]"),
    [priorBaseEvidence, setPriorBaseEvidence] = useState("");
  const [runPeriodKind, setRunPeriodKind] = useState<
      "CalendarMonth" | "EmployerDefined"
    >("CalendarMonth"),
    [runPeriodStart, setRunPeriodStart] = useState(`${today.slice(0, 7)}-01`),
    [runPeriodEnd, setRunPeriodEnd] = useState(
      `${today.slice(0, 7)}-${String(new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()).padStart(2, "0")}`,
    ),
    [runEmployeeIds, setRunEmployeeIds] = useState<string[]>([]),
    [runEmployeeSearch, setRunEmployeeSearch] = useState("");
  const [workplaceAssignments, setWorkplaceAssignments] = useState<
      PayrollEmployeeWorkplaceAssignment[]
    >([]),
    [workplaceCalendars, setWorkplaceCalendars] = useState<
      PayrollWorkplaceCalendar[]
    >([]),
    [employeeCalendarOverrides, setEmployeeCalendarOverrides] = useState<
      PayrollEmployeeCalendarOverride[]
    >([]);
  const [calendarWorkplaceCode, setCalendarWorkplaceCode] = useState("MAIN"),
    [calendarEffectiveFrom, setCalendarEffectiveFrom] = useState(today),
    [calendarWeeklyMinutes, setCalendarWeeklyMinutes] = useState(
      '{"Monday":480,"Tuesday":480,"Wednesday":480,"Thursday":480,"Friday":480,"Saturday":0,"Sunday":0}',
    ),
    [calendarDateOverrides, setCalendarDateOverrides] = useState("[]"),
    [calendarPolicyReference, setCalendarPolicyReference] = useState(""),
    [assignmentEmployeeId, setAssignmentEmployeeId] = useState(""),
    [assignmentWorkplaceCode, setAssignmentWorkplaceCode] = useState("MAIN"),
    [assignmentEffectiveFrom, setAssignmentEffectiveFrom] = useState(today),
    [overrideEmployeeId, setOverrideEmployeeId] = useState(""),
    [overrideEffectiveFrom, setOverrideEffectiveFrom] = useState(today),
    [overrideWeeklyMinutes, setOverrideWeeklyMinutes] = useState(
      '{"Monday":480,"Tuesday":480,"Wednesday":480,"Thursday":480,"Friday":480,"Saturday":0,"Sunday":0}',
    ),
    [overrideDateOverrides, setOverrideDateOverrides] = useState("[]"),
    [overridePolicyReference, setOverridePolicyReference] = useState("");

  async function reload() {
    const ruleRead = rulesOnly ? Symbol() : null;
    if (ruleRead) ruleListRead.current = ruleRead;
    const stillCurrent = () => !ruleRead || ruleRead === ruleListRead.current;
    setLoading(true);
    setError("");
    try {
      if (rulesOnly) {
        const nextRules = admin ? await request<RuleSet[]>(token, "/api/hr/payroll/rule-sets/") : [];
        if (stillCurrent()) {
          setRules(nextRules);
          setRuleListReadToken(token);
        }
        return;
      }
      const [e, l, a, r, compAccess] = await Promise.all([
        request<Employee[]>(token, "/api/hr/employees/"),
        request<Leave[]>(token, "/api/hr/leave-requests/"),
        request<Attendance[]>(token, "/api/hr/attendance/"),
        admin
          ? request<RuleSet[]>(token, "/api/hr/payroll/rule-sets/")
          : Promise.resolve([]),
        request<PayrollCompensationAccess>(
          token,
          "/api/hr/payroll/compensation/capabilities",
        ),
      ]);
      const [compRows, compEmployees, runs, baseRows] = await Promise.all([
        compAccess.view
          ? request<PayrollCompensation[]>(
              token,
              "/api/hr/payroll/compensation/",
            )
          : Promise.resolve([]),
        compAccess.view && compAccess.change
          ? request<PayrollCompensationEmployee[]>(
              token,
              "/api/hr/payroll/compensation/employees",
            )
          : Promise.resolve([]),
        compAccess.view
          ? request<PayrollRun[]>(token, "/api/hr/payroll/runs/")
          : Promise.resolve([]),
        compAccess.view
          ? request<PayrollPriorEmployerTaxBase[]>(
              token,
              "/api/hr/payroll/compensation/prior-employer-tax-bases",
            )
          : Promise.resolve([]),
      ]);
      let assignmentRows: PayrollEmployeeWorkplaceAssignment[] = [],
        calendarRows: PayrollWorkplaceCalendar[] = [],
        overrideRows: PayrollEmployeeCalendarOverride[] = [];
      if (admin)
        [assignmentRows, calendarRows, overrideRows] = await Promise.all([
          request<PayrollEmployeeWorkplaceAssignment[]>(
            token,
            "/api/hr/payroll/workplace-assignments/",
          ),
          request<PayrollWorkplaceCalendar[]>(
            token,
            "/api/hr/payroll/workplace-calendars/",
          ),
          request<PayrollEmployeeCalendarOverride[]>(
            token,
            "/api/hr/payroll/employee-calendar-overrides/",
          ),
        ]);
      setWorkplaceAssignments(assignmentRows);
      setWorkplaceCalendars(calendarRows);
      setEmployeeCalendarOverrides(overrideRows);
      setEmployees(e);
      setLeaves(l);
      setAttendance(a);
      setRules(r);
      setCompensationAccess(compAccess);
      setCompensations(compRows);
      setCompensationEmployees(compEmployees);
      setPayrollRuns(runs);
      setPriorBases(baseRows);
      if (!employeeId && e.length) setEmployeeId(e[0].id);
      if (!compensationEmployeeId && compEmployees.length)
        setCompensationEmployeeId(compEmployees[0].id);
      if (!priorBaseEmployeeId && compEmployees.length)
        setPriorBaseEmployeeId(compEmployees[0].id);
    } catch (e) {
      if (!stillCurrent()) return;
      if (rulesOnly) {
        setRules([]);
        setRuleListReadToken(token);
      }
      reportError(e);
    } finally {
      if (stillCurrent()) setLoading(false);
    }
  }
  useEffect(() => {
    void reload();
    return () => { ruleListRead.current = null; };
  }, [token, admin, rulesOnly]);
  useEffect(() => {
    if (rulesOnly) return;
    let cancelled = false;
    void request<{ fields: EmployeeScreenField[] }>(
      token,
      "/api/screen-views/hr-employees/active",
    )
      .then((view) => {
        if (cancelled || !Array.isArray(view.fields)) return;
        const allowed = new Set([
          "personnelCode",
          "fullName",
          "department",
          "jobTitle",
          "employmentCategory",
          "status",
          "actions",
        ]);
        const fields = view.fields.filter((field) => allowed.has(field.key));
        if (fields.length && !cancelled) setEmployeeScreenFields(fields);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, rulesOnly]);
  useEffect(() => {
    if (rulesOnly) return;
    let cancelled = false;
    void request<{ fields: EmployeeScreenField[] }>(
      token,
      "/api/screen-views/hr-leave-requests/active",
    )
      .then((view) => {
        if (cancelled || !Array.isArray(view.fields)) return;
        const allowed = new Set([
          "employee",
          "leaveType",
          "startDate",
          "endDate",
          "requestedDays",
          "status",
          "actions",
        ]);
        const fields = view.fields.filter((field) => allowed.has(field.key));
        if (!fields.some((field) => field.key === "actions"))
          fields.push({
            key: "actions",
            label: isEn ? "Action" : "İşlem",
            visible: true,
            position: fields.length,
            fixed: true,
          });
        if (!cancelled) setLeaveScreenFields(fields);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, isEn, rulesOnly]);
  useEffect(() => {
    if (rulesOnly) return;
    let cancelled = false;
    void request<{ fields: EmployeeScreenField[] }>(
      token,
      "/api/screen-views/hr-attendance/active",
    )
      .then((view) => {
        if (cancelled || !Array.isArray(view.fields)) return;
        const allowed = new Set([
          "employee",
          "workDate",
          "workedMinutes",
          "overtimeMinutes",
          "note",
          "actions",
        ]);
        const fields = view.fields.filter((field) => allowed.has(field.key));
        if (!fields.some((field) => field.key === "actions"))
          fields.push({
            key: "actions",
            label: isEn ? "Action" : "İşlem",
            visible: true,
            position: fields.length,
            fixed: true,
          });
        if (!cancelled) setAttendanceScreenFields(fields);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, isEn, rulesOnly]);
  useEffect(() => {
    if (rulesOnly) return;
    let cancelled = false;
    const load = async (
      key: string,
      allowedKeys: string[],
      setFields: (fields: EmployeeScreenField[]) => void,
    ) => {
      try {
        const view = await request<{ fields: EmployeeScreenField[] }>(
          token,
          `/api/screen-views/${key}/active`,
        );
        if (cancelled || !Array.isArray(view.fields)) return;
        const fields = view.fields.filter((field) =>
          allowedKeys.includes(field.key),
        );
        if (!fields.some((field) => field.key === "actions"))
          fields.push({
            key: "actions",
            label: isEn ? "Action" : "İşlem",
            visible: true,
            position: fields.length,
            fixed: true,
          });
        else
          fields.forEach((field) => {
            if (field.key === "actions") field.fixed = true;
          });
        if (!cancelled) setFields(fields);
      } catch {}
    };
    void Promise.all([
      load(
        "hr-workplace-assignments",
        [
          "employee",
          "workplaceCode",
          "effectiveFrom",
          "versionStatus",
          "actions",
        ],
        setWorkplaceAssignmentScreenFields,
      ),
      load(
        "hr-workplace-calendars",
        [
          "workplaceCode",
          "effectiveFrom",
          "versionStatus",
          "policyReference",
          "calendar",
          "actions",
        ],
        setWorkplaceCalendarScreenFields,
      ),
      load(
        "hr-employee-calendar-overrides",
        [
          "employee",
          "effectiveFrom",
          "versionStatus",
          "policyReference",
          "actions",
        ],
        setEmployeeCalendarOverrideScreenFields,
      ),
    ]);
    return () => {
      cancelled = true;
    };
  }, [token, isEn, rulesOnly]);
  function resetEmployeeCreate() {
    setCode("");
    setName("");
    setDepartment("");
    setJob("");
    setEmploymentCategory("");
    setEmail("");
    setLinkedUserId("");
    setHireDate(today);
  }
  const compensationViewAllowed = compensationAccess.view;
  useEffect(() => {
    const targets: [
      string,
      HrDefaultScreenField[],
      (fields: EmployeeScreenField[]) => void,
    ][] = [];
    if (section === "compensation" && compensationViewAllowed)
      targets.push(
        [
          "hr-compensation-records",
          hrCompensationDefaultFields,
          setCompensationScreenFields,
        ],
        [
          "hr-tax-declarations",
          hrTaxDeclarationDefaultFields,
          setTaxDeclarationScreenFields,
        ],
      );
    if (section === "runs" && compensationViewAllowed)
      targets.push([
        "hr-payroll-drafts",
        hrPayrollDraftDefaultFields,
        setPayrollDraftScreenFields,
      ]);
    if (section === "rules" && admin)
      targets.push([
        "hr-payroll-rule-sets",
        hrPayrollRuleSetDefaultFields,
        setPayrollRuleSetScreenFields,
      ]);
    if (!targets.length) return;
    let cancelled = false;
    targets.forEach(([key, defaults, setFields]) => {
      void request<{ fields: EmployeeScreenField[] }>(
        token,
        `/api/screen-views/${key}/active`,
      )
        .then((view) => {
          if (cancelled || !Array.isArray(view.fields)) return;
          setFields(hrMergeScreenFields(defaults, view.fields));
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [token, section, admin, compensationViewAllowed]);
  async function submit(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      await reload();
      return true;
    } catch (e) {
      reportError(e);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function viewPayrollRunSnapshot(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setSelectedRunSnapshot(
        await request<PayrollRunSnapshotDetail>(
          token,
          `/api/hr/payroll/runs/${id}`,
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function previewPayrollRunComponents(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    setSelectedRunPreview(null);
    try {
      setSelectedRunPreview(
        await request<PayrollComponentPreview>(
          token,
          `/api/hr/payroll/runs/${id}/component-preview`,
          { method: "POST" },
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function calculatePayrollRun(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request<PayrollRunCalculation>(
        token,
        `/api/hr/payroll/runs/${id}/calculate`,
        { method: "POST" },
      );
      setSelectedRunCalculations(
        await request<PayrollRunCalculation[]>(
          token,
          `/api/hr/payroll/runs/${id}/calculations`,
        ),
      );
      setMessage(
        tr(
          "İç formül sonucu ikinci yetkili incelemesine kaydedildi. Bu yasal tahakkuk değildir.",
          "Internal formula result saved for second-person review. This is not a statutory payroll result.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function viewPayrollRunCalculations(id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setSelectedRunCalculations(
        await request<PayrollRunCalculation[]>(
          token,
          `/api/hr/payroll/runs/${id}/calculations`,
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function approvePayrollRunCalculation(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request<PayrollRunCalculation>(
        token,
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/approve`,
        { method: "POST" },
      );
      setSelectedRunCalculations(
        await request<PayrollRunCalculation[]>(
          token,
          `/api/hr/payroll/runs/${runId}/calculations`,
        ),
      );
      setMessage(
        tr(
          "İç formül taslağı ikinci yetkili tarafından onaylandı; resmi bordro sonucu değildir.",
          "Internal formula draft approved by a second reviewer; it is not an official payroll result.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function rejectPayrollRunCalculation(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request<PayrollRunCalculation>(
        token,
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/reject`,
        { method: "POST" },
      );
      setSelectedRunCalculations(
        await request<PayrollRunCalculation[]>(
          token,
          `/api/hr/payroll/runs/${runId}/calculations`,
        ),
      );
      setMessage(
        tr("İç formül taslağı reddedildi.", "Internal formula draft rejected."),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function finalizePayrollRunCalculation(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request<{ status: string; officialPayrollResult: boolean }>(
        token,
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/finalize`,
        { method: "POST" },
      );
      setSelectedRunCalculations(
        await request<PayrollRunCalculation[]>(
          token,
          `/api/hr/payroll/runs/${runId}/calculations`,
        ),
      );
      setMessage(
        tr(
          "İç sonuç kesinleştirildi. Bu işlem yasal tahakkuk veya resmi beyan değildir.",
          "Internal result finalized. This is not a statutory accrual or official declaration.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function downloadPayrollManualPackage(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/manual-package`,
        token,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.title ?? `İstek başarısız (${response.status})`);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bordro-manuel-paket-${runId}.zip`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        tr(
          "Manuel inceleme paketi indirildi; resmi beyan dosyası değildir.",
          "Manual review package downloaded; this is not an official declaration file.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function downloadInternalPayslips(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/payslips`,
        token,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error ?? body?.title ?? `İstek başarısız (${response.status})`,
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ic-bordro-ozetleri-${runId}.html`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        tr(
          "İç bordro özetleri indirildi. Yazdır ekranından PDF olarak kaydedebilirsiniz; resmi bordro pusulası değildir.",
          "Internal payroll summaries downloaded. Save as PDF from the print dialog; these are not official payslips.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function downloadPayrollVoucherDraft(
    runId: string,
    calculationId: string,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/voucher-draft`,
        token,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error ?? body?.title ?? `İstek başarısız (${response.status})`,
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bordro-yevmiye-taslagi-${runId}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        tr(
          "Dengeli yevmiye taslağı indirildi. Bu dosya yevmiyeye kaydedilmez ve resmi tahakkuk değildir.",
          "Balanced voucher draft downloaded. It is not posted and is not a statutory accrual.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function postPayrollVoucher(runId: string, calculationId: string) {
    if (
      !(await confirmDialog({
        title: tr(
          "İç bordro sonucu yevmiyeye kaydedilsin mi?",
          "Post internal payroll result to the ledger?",
        ),
        message: tr(
          "Kesinleşmiş iç bordro sonucu şirket yevmiyesine kaydedilecek. Bu işlem resmi bordro tahakkuku veya beyan değildir.",
          "The finalized internal payroll result will be posted to the company ledger. This is not a statutory payroll accrual or filing.",
        ),
        tone: "warning",
        confirmLabel: tr("Yevmiyeye kaydet", "Post to ledger"),
        cancelLabel: tr("Vazgeç", "Cancel"),
      }))
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/post-voucher`,
        token,
        { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          body?.error ?? body?.title ?? `İstek başarısız (${response.status})`,
        );
      setMessage(
        tr(
          `İç bordro yevmiyesi kaydedildi. Fiş: ${body?.code ?? body?.journalEntryId}. Bu işlem resmi bordro tahakkuku değildir.`,
          `Internal payroll voucher posted. Entry: ${body?.code ?? body?.journalEntryId}. This is not a statutory payroll accrual.`,
        ),
      );
      await viewPayrollRunCalculations(runId);
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function reversePayrollVoucher(runId: string, calculationId: string) {
    if (
      !(await confirmDialog({
        title: tr(
          "Bordro yevmiyesi ters kaydedilsin mi?",
          "Reverse the payroll voucher?",
        ),
        message: tr(
          "Kesinleşmiş iç bordro yevmiyesine ters kayıt eklenecek ve yeni bir düzeltme taslağı oluşturulacak. Ters kayıt resmi tahakkuku iptal etmez.",
          "A reversing entry will be posted for this finalized internal payroll voucher and a new correction draft will be created. Reversal does not cancel a statutory accrual.",
        ),
        tone: "warning",
        confirmLabel: tr("Devam", "Continue"),
        cancelLabel: tr("Vazgeç", "Cancel"),
      }))
    )
      return;
    const reason = await promptDialog({
      title: tr("Ters kayıt gerekçesi", "Reason for reversal"),
      label: tr("Gerekçe", "Reason"),
      required: true,
      multiline: true,
      tone: "warning",
      confirmLabel: tr("Ters kaydı oluştur", "Post reversal"),
      cancelLabel: tr("Vazgeç", "Cancel"),
    });
    if (!reason?.trim()) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${runId}/calculations/${calculationId}/reverse-voucher`,
        token,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ entryDate: today, reason: reason.trim() }),
        },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          body?.error ?? body?.title ?? `İstek başarısız (${response.status})`,
        );
      setMessage(
        tr(
          `Ters kayıt ${body?.code ?? body?.journalEntryId} yevmiyeye kaydedildi. Devam etmek için düzeltme taslağı oluşturun.`,
          `Reversal ${body?.code ?? body?.journalEntryId} was posted. Create a correction draft to continue.`,
        ),
      );
      await viewPayrollRunCalculations(runId);
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function openPayroll1003AEditor(item: PayrollRunCalculation) {
    setBusy(true);
    setError("");
    try {
      const run =
        selectedRunSnapshot?.id === item.runId
          ? selectedRunSnapshot
          : await request<PayrollRunSnapshotDetail>(
              token,
              `/api/hr/payroll/runs/${item.runId}`,
            );
      const snapshot = JSON.parse(run.snapshotJson) as {
        ruleSets?: {
          status?: string;
          Status?: string;
          effectiveFrom?: string;
          EffectiveFrom?: string;
          effectiveTo?: string | null;
          EffectiveTo?: string | null;
          rulesJson?: string;
          RulesJson?: string;
        }[];
      };
      const approvedRuleSets = (snapshot.ruleSets ?? []).filter((rule) => {
        const status = rule.status ?? rule.Status,
          from = rule.effectiveFrom ?? rule.EffectiveFrom ?? "",
          to = rule.effectiveTo ?? rule.EffectiveTo;
        return (
          status === "Approved" &&
          from <= run.periodStart &&
          (!to || to >= run.periodEnd)
        );
      });
      let employerProfile: Record<string, string> | null = null;
      for (const rule of approvedRuleSets) {
        const rules = JSON.parse(rule.rulesJson ?? rule.RulesJson ?? "{}") as {
          declarations?: {
            declarationCode: string;
            schemaVersion: string;
            profile: string;
            format: string;
            effectiveFrom: string;
            effectiveTo: string | null;
            employerProfile?: Record<string, string>;
          }[];
        };
        const declaration = rules.declarations?.find(
          (entry) =>
            entry.declarationCode === "1003A" &&
            entry.schemaVersion === "MUHSGK_21" &&
            entry.profile === run.profileCode &&
            entry.format === "XML" &&
            entry.effectiveFrom <= run.periodStart &&
            (!entry.effectiveTo || entry.effectiveTo >= run.periodEnd),
        );
        if (declaration?.employerProfile) {
          employerProfile = declaration.employerProfile;
          break;
        }
      }
      if (!employerProfile)
        throw new Error(
          tr(
            "Bu bordro snapshot’ında onaylı 1003A işveren profili yok. Profil onayından sonra yeni bordro taslağı oluşturun.",
            "This payroll snapshot has no approved 1003A employer profile. Create a new payroll draft after the profile is approved.",
          ),
        );
      const result = JSON.parse(item.resultJson) as PayrollComponentPreview;
      const blank = {
        taxOfficeCode: employerProfile.taxOfficeCode ?? "",
        taxNumber: employerProfile.taxNumber ?? "",
        employerTitle: employerProfile.employerTitle ?? "",
        phoneAreaCode: employerProfile.phoneAreaCode ?? "",
        phoneNumber: employerProfile.phoneNumber ?? "",
        branchNumber: employerProfile.branchNumber ?? "",
        futureDeclarationFlag: "",
        withholdingLines: [{ code: "", grossAmount: 0, withheldAmount: 0 }],
        employees: (result.employees ?? []).map((employee) => ({
          employeeId: employee.employeeId,
          documentNature: "",
          documentType: "",
          lawCode: "",
          newUnitCode: "",
          oldUnitCode: "",
          workplaceSerialNumber: "",
          provinceCode: "",
          subcontractorNumber: "",
          nationalIdentityNumber: "",
          firstName: "",
          lastName: "",
          premiumDays: 0,
          earnedWage: 0,
          bonusAndPremium: 0,
          professionCode: "",
          restReportWorkFlag: "",
          accrualReasonCode: "",
          incomeTaxBase: 0,
          calculatedIncomeTax: 0,
          minimumWageIncomeTaxExemption: 0,
          incomeTaxWithheld: 0,
          minimumWageStampTaxExemption: 0,
          stampTaxWithheld: 0,
        })),
      };
      setPayroll1003ATarget({ runId: item.runId, calculationId: item.id });
      setPayroll1003AJson(JSON.stringify(blank, null, 2));
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  function downloadPayroll1003ATemplate() {
    const blob = new Blob([payroll1003AJson], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "MUHSGK_21_beyan-veri-sablonu.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function importPayroll1003ATemplate() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const value = await file.text();
        JSON.parse(value);
        setPayroll1003AJson(value);
        setError("");
        setMessage(
          tr(
            "Beyan veri taslağı yüklendi. İndirmeden önce dönem, çalışanlar ve toplamları kontrol edin.",
            "Declaration data template loaded. Review the period, employees and totals before generating the file.",
          ),
        );
      } catch {
        setError(
          tr(
            "JSON taslağı okunamadı veya geçerli JSON değil.",
            "Could not read the JSON template or it is invalid JSON.",
          ),
        );
      }
    };
    input.click();
  }
  async function generatePayroll1003A() {
    if (!payroll1003ATarget) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let payload: unknown;
      try {
        payload = JSON.parse(payroll1003AJson);
      } catch {
        throw new Error(
          tr(
            "1003A verileri geçerli JSON değil.",
            "1003A data is not valid JSON.",
          ),
        );
      }
      const response = await authenticatedFetch(
        `/api/hr/payroll/runs/${payroll1003ATarget.runId}/calculations/${payroll1003ATarget.calculationId}/1003a-xml`,
        token,
        { method: "POST", body: JSON.stringify(payload) },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        const details = body?.errors?.declaration?.join?.(" ");
        throw new Error(
          details ??
            body?.error ??
            body?.title ??
            `İstek başarısız (${response.status})`,
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
      const plainName = disposition.match(/filename="?([^";]+)"?/i)?.[1];
      let downloadName = "MUHSGK_21_beyan.xml";
      try {
        downloadName = encodedName
          ? decodeURIComponent(encodedName)
          : (plainName ?? downloadName);
      } catch {
        downloadName = plainName ?? downloadName;
      }
      link.download = downloadName.replace(/[\\/:*?"<>|]/g, "_");
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(
        tr(
          "1003A XML oluşturuldu ve GİB XSD yapısına göre doğrulandı. GİB iş kuralları ve kabulü ayrıca kontrol edilmelidir.",
          "1003A XML generated and validated against the GIB XSD. GIB business rules and acceptance still require separate validation.",
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function createPayrollCorrection(runId: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const source =
        selectedRunSnapshot?.id === runId
          ? selectedRunSnapshot
          : await request<PayrollRunSnapshotDetail>(
              token,
              `/api/hr/payroll/runs/${runId}`,
            );
      const snapshot = JSON.parse(source.snapshotJson);
      const employeeIds = (snapshot.employees ?? []).map(
        (x: { id: string }) => x.id,
      );
      if (!employeeIds.length)
        throw new Error("Düzeltme için kaynak personel listesi bulunamadı.");
      await request<PayrollRun>(token, "/api/hr/payroll/runs/", {
        method: "POST",
        body: JSON.stringify({
          periodKind: source.periodKind,
          periodStart: source.periodStart,
          periodEnd: source.periodEnd,
          profileCode: source.profileCode,
          employeeIds,
          correctionOfRunId: runId,
        }),
      });
      setSelectedRunSnapshot(null);
      setSelectedRunCalculations([]);
      setMessage(
        tr(
          "Düzeltme için yeni, kaynak bordroya bağlı taslak oluşturuldu.",
          "A new correction draft linked to the source payroll was created.",
        ),
      );
      await reload();
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function importEmployeeRows(rows: Record<string, unknown>[]) {
    if (!admin)
      throw new Error(
        tr(
          "Personel içe aktarma yalnızca firma yöneticisine açıktır.",
          "Employee imports are restricted to tenant administrators.",
        ),
      );
    let imported = 0;
    for (let index = 0; index < rows.length; index++) {
      const row = rows[index],
        fields = Object.entries(row).map(
          ([key, value]) =>
            [
              key.trim().toLocaleLowerCase("tr-TR"),
              String(value ?? "").trim(),
            ] as const,
        ),
        read = (...names: string[]) =>
          fields.find(([key]) => names.includes(key))?.[1] ?? "",
        personnelCode = read("personel kodu", "personnel code", "code"),
        fullName = read("ad soyad", "full name", "name");
      if (!personnelCode || !fullName)
        throw new Error(
          tr(
            `Excel satır ${index + 2}: personel kodu ve ad soyad zorunludur.`,
            `Excel row ${index + 2}: personnel code and full name are required.`,
          ),
        );
      try {
        await request<Employee>(token, "/api/hr/employees/", {
          method: "POST",
          body: JSON.stringify({
            personnelCode,
            fullName,
            department: read("departman", "department") || null,
            jobTitle: read("görev", "job title") || null,
            employmentCategory:
              read("çalışan kategorisi", "employment category", "category") ||
              null,
            workEmail: read("iş e-postası", "work email", "email") || null,
            hireDate: read("işe giriş tarihi", "hire date") || today,
            terminationDate: null,
            userId: null,
          }),
        });
        imported++;
      } catch (error) {
        throw new Error(
          tr(
            `${imported} personel eklendi. Excel satır ${index + 2} kaydedilemedi: ${(error as Error).message}`,
            `${imported} employees were added. Excel row ${index + 2} failed: ${(error as Error).message}`,
          ),
        );
      }
    }
    await reload();
    setMessage(
      tr(
        `${imported} personel Excel'den aktarıldı.`,
        `${imported} employees imported from Excel.`,
      ),
    );
  }
  async function saveEmployeeGridEdits(
    changes: { key: string; values: Record<string, string> }[],
  ) {
    if (!admin)
      throw new Error(
        tr(
          "Personel güncelleme yalnızca firma yöneticisine açıktır.",
          "Employee updates are restricted to tenant administrators.",
        ),
      );
    for (const change of changes) {
      const current = employees.find((employee) => employee.id === change.key);
      if (!current)
        throw new Error(
          tr(
            "Güncellenecek personel bulunamadı; listeyi yenileyin.",
            "Employee to update was not found; refresh the list.",
          ),
        );
      const values = { ...current };
      for (const [label, value] of Object.entries(change.values)) {
        const field = employeeVisibleFields.find(
          (item) => employeeFieldLabel(item) === label,
        )?.key;
        if (field === "personnelCode") values.personnelCode = value;
        else if (field === "department") values.department = value || null;
        else if (field === "jobTitle") values.jobTitle = value || null;
        else if (field === "employmentCategory")
          values.employmentCategory = value || null;
      }
      await request<Employee>(token, `/api/hr/employees/${current.id}`, {
        method: "PUT",
        body: JSON.stringify({
          personnelCode: values.personnelCode,
          fullName: values.fullName,
          department: values.department,
          jobTitle: values.jobTitle,
          employmentCategory: values.employmentCategory,
          workEmail: values.workEmail,
          hireDate: values.hireDate,
          terminationDate: values.terminationDate,
          userId: values.userId,
          rowVersion: values.rowVersion,
        }),
      });
    }
    await reload();
    setMessage(
      tr(
        `${changes.length} personel kaydı güncellendi.`,
        `${changes.length} employee records updated.`,
      ),
    );
  }
  /**
   * Raporu çalıştır (button, F9, İşlemler): never sends an empty date. With the parameters shown the form's own
   * validation decides; hidden, the form is not rendered, so the same required-date check opens the parameters and
   * focuses the first empty field instead.
   */
  function runReport() {
    const form = document.getElementById(HR_REPORT_FORM_ID) as HTMLFormElement | null;
    if (form ? !form.checkValidity() : !reportFrom || !reportTo) {
      if (form) focusInvalidHrReportParam(form);
      else {
        setReportParamsOpen(true);
        setReportParamsFocusPending(true);
      }
      return;
    }
    void loadSummary();
  }
  async function loadSummary() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setSummary(
        await request<HrSummary>(
          token,
          `/api/hr/period-summary?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`,
        ),
      );
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  async function exportSummary() {
    setBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch(
        `/api/hr/period-summary.csv?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`,
        token,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.errors?.period?.[0] ??
            body?.title ??
            `İstek başarısız (${response.status})`,
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hr-summary-${reportFrom.replaceAll("-", "")}-${reportTo.replaceAll("-", "")}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
    }
  }
  function updatePayroll1003AField(path: (string | number)[], value: string) {
    try {
      const document = JSON.parse(payroll1003AJson) as Record<string, unknown>;
      let current: Record<string, unknown> | unknown[] = document;
      for (const segment of path.slice(0, -1))
        current = (current as Record<string | number, unknown>)[segment] as
          | Record<string, unknown>
          | unknown[];
      const key = path[path.length - 1];
      const parent = current as Record<string | number, unknown>;
      const previous = parent[key];
      parent[key] =
        typeof previous === "number"
          ? value.trim() === ""
            ? 0
            : Number(value)
          : value;
      setPayroll1003AJson(JSON.stringify(document, null, 2));
    } catch {
      setError(
        tr(
          "Önce geçerli JSON taslağı yükleyin.",
          "Load a valid JSON template first.",
        ),
      );
    }
  }
  function addPayroll1003AProfile() {
    setError("");
    setMessage("");
    const digits = (value: string, length: number) =>
      new RegExp(`^[0-9]{${length}}$`).test(value);
    if (
      !source.startsWith("https://") ||
      !declarationPeriodRuleRef.trim() ||
      !declarationEmployerPolicyRef.trim() ||
      !digits(declarationTaxOffice, 6) ||
      /^0+$/.test(declarationTaxOffice) ||
      !digits(declarationTaxNumber, 10) ||
      /^0+$/.test(declarationTaxNumber) ||
      !declarationEmployerTitle.trim() ||
      declarationEmployerTitle.length > 80 ||
      !digits(declarationPhoneArea, 3) ||
      !digits(declarationPhoneNumber, 7) ||
      !declarationBranchNumber.trim() ||
      declarationBranchNumber.length > 10
    ) {
      setError(
        tr(
          "HTTPS resmî kaynak, dönem ve şirket politika referansları ile geçerli vergi dairesi, VKN, unvan, telefon ve şube bilgilerini girin.",
          "Enter an HTTPS official source, period and employer policy references, and valid tax office, tax number, title, phone and branch details.",
        ),
      );
      return;
    }
    try {
      const rules = JSON.parse(rulesJson) as Record<string, unknown>;
      if (
        !rules ||
        typeof rules !== "object" ||
        Array.isArray(rules) ||
        rules.schemaVersion !== 1
      ) {
        throw new Error(
          tr(
            "Kural verisi schemaVersion=1 olan JSON nesnesi olmalıdır.",
            "Rule data must be a JSON object with schemaVersion=1.",
          ),
        );
      }
      const declarations = Array.isArray(rules.declarations)
        ? (rules.declarations as Record<string, unknown>[])
        : [];
      if (
        declarations.some(
          (item) =>
            item.declarationCode === "1003A" &&
            item.profile === "TR-4A-PRIVATE",
        )
      ) {
        throw new Error(
          tr(
            "Bu kural taslağında 1003A profili zaten var; JSON içindeki profili güncelleyin.",
            "This draft already has a 1003A profile; update the existing profile in the JSON.",
          ),
        );
      }
      declarations.push({
        declarationCode: "1003A",
        format: "XML",
        schemaVersion: "MUHSGK_21",
        profile: "TR-4A-PRIVATE",
        periodRuleRef: declarationPeriodRuleRef.trim(),
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        employerProfile: {
          taxOfficeCode: declarationTaxOffice,
          taxNumber: declarationTaxNumber,
          employerTitle: declarationEmployerTitle.trim(),
          phoneAreaCode: declarationPhoneArea,
          phoneNumber: declarationPhoneNumber,
          branchNumber: declarationBranchNumber.trim(),
        },
        sources: [
          {
            kind: "official",
            reference: "GIB e-Beyanname developer guide V133.0",
            url: source.trim(),
          },
          {
            kind: "employerPolicy",
            reference: declarationEmployerPolicyRef.trim(),
            url: null,
          },
        ],
      });
      rules.declarations = declarations;
      setRulesJson(JSON.stringify(rules, null, 2));
      setMessage(
        tr(
          "1003A işveren profili taslak JSON’a eklendi. Yetki ve verileri doğrulayıp farklı bir yetkiliye onaylatın.",
          "1003A employer profile draft added to JSON. Verify authority and data, then have another authorized user approve it.",
        ),
      );
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tr("Kural JSON verisi okunamadı.", "Could not read rule JSON."),
      );
    }
  }
  const tr = (turkish: string, english: string) => (isEn ? english : turkish);
  const employeeVisibleFields = employeeScreenFields
    .filter((field) => field.visible && field.key !== "actions")
    .sort((a, b) => a.position - b.position);
  const employeeRows = employees.filter((employee) =>
    (!employeeStatusFilter || employee.status === employeeStatusFilter) &&
    `${employee.personnelCode} ${employee.fullName} ${employee.department ?? ""} ${employee.jobTitle ?? ""} ${employee.employmentCategory ?? ""}`
      .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
      .includes(
        employeeSearch
          .trim()
          .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR"),
      ),
  );
  const hrEmployeeOptions = employees.map((employee) => ({
    id: employee.id,
    label: `${employee.personnelCode} · ${employee.fullName}`,
    description: employee.department || undefined,
  }));
  const activeHrEmployeeOptions = employees
    .filter((employee) => employee.status === "Active")
    .map((employee) => ({
      id: employee.id,
      label: `${employee.personnelCode} · ${employee.fullName}`,
      description: employee.department || undefined,
    }));
  const normalizedRunEmployeeSearch = runEmployeeSearch
    .trim()
    .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR");
  const runEmployeeOptionRows = employees
    .filter(
      (employee) =>
        runEmployeeIds.includes(employee.id) ||
        !normalizedRunEmployeeSearch ||
        `${employee.personnelCode} ${employee.fullName} ${employee.department ?? ""}`
          .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
          .includes(normalizedRunEmployeeSearch),
    )
    .slice(0, 50);
  let declarationDraft: Record<string, unknown> = {};
  try {
    declarationDraft = JSON.parse(payroll1003AJson) as Record<string, unknown>;
  } catch {}
  const declarationEmployees = Array.isArray(declarationDraft.employees)
    ? (declarationDraft.employees as Record<string, unknown>[])
    : [];
  const declarationResult = selectedRunCalculations.find(
    (item) => item.id === payroll1003ATarget?.calculationId,
  );
  let expectedGrossByEmployee = new Map<string, number>();
  try {
    const result = declarationResult
      ? (JSON.parse(declarationResult.resultJson) as PayrollComponentPreview)
      : null;
    expectedGrossByEmployee = new Map(
      (result?.employees ?? []).map((employee) => [
        employee.employeeId,
        employee.grossEarnings,
      ]),
    );
  } catch {}
  const cents = (value: unknown) => Math.round(Number(value ?? 0) * 100);
  const expectedDeclarationGross =
    [...expectedGrossByEmployee.values()].reduce(
      (sum, amount) => sum + cents(amount),
      0,
    ) / 100;
  const declaredEmployeeGross =
    declarationEmployees.reduce(
      (sum, employee) =>
        sum + cents(employee.earnedWage) + cents(employee.bonusAndPremium),
      0,
    ) / 100;
  const employeeGrossReconciled =
    expectedGrossByEmployee.size === declarationEmployees.length &&
    declarationEmployees.every(
      (employee) =>
        expectedGrossByEmployee.has(String(employee.employeeId)) &&
        cents(employee.earnedWage) + cents(employee.bonusAndPremium) ===
          cents(expectedGrossByEmployee.get(String(employee.employeeId))),
    );
  const declarationWithholdingLines = Array.isArray(
    declarationDraft.withholdingLines,
  )
    ? (declarationDraft.withholdingLines as Record<string, unknown>[])
    : [];
  const withholdingGross =
    declarationWithholdingLines.reduce(
      (sum, line) => sum + cents(line.grossAmount),
      0,
    ) / 100;
  const withholdingTotal =
    declarationWithholdingLines.reduce(
      (sum, line) => sum + cents(line.withheldAmount),
      0,
    ) / 100;
  const employeeWithholdingTotal =
    declarationEmployees.reduce(
      (sum, employee) => sum + cents(employee.incomeTaxWithheld),
      0,
    ) / 100;
  const withholdingGrossReconciled =
    cents(withholdingGross) === cents(expectedDeclarationGross);
  const withholdingTaxReconciled =
    cents(withholdingTotal) === cents(employeeWithholdingTotal);
  const declarationTotalsReconciled =
    employeeGrossReconciled &&
    withholdingGrossReconciled &&
    withholdingTaxReconciled;
  const hasDigits = (value: unknown, length: number, nonZero = false) =>
    typeof value === "string" &&
    new RegExp(`^[0-9]{${length}}$`).test(value) &&
    (!nonZero || /[1-9]/.test(value));
  const hasAmount = (value: unknown) =>
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
  const declarationEmployerComplete =
    hasDigits(declarationDraft.taxOfficeCode, 6, true) &&
    hasDigits(declarationDraft.taxNumber, 10, true) &&
    typeof declarationDraft.employerTitle === "string" &&
    declarationDraft.employerTitle.trim().length > 0 &&
    declarationDraft.employerTitle.length <= 80 &&
    hasDigits(declarationDraft.phoneAreaCode, 3) &&
    hasDigits(declarationDraft.phoneNumber, 7) &&
    typeof declarationDraft.branchNumber === "string" &&
    declarationDraft.branchNumber.length <= 10 &&
    ["1", "2"].includes(String(declarationDraft.futureDeclarationFlag));
  const declarationWithholdingComplete =
    declarationWithholdingLines.length > 0 &&
    declarationWithholdingLines.every(
      (line) =>
        typeof line.code === "string" &&
        line.code.trim() === line.code &&
        line.code.length > 0 &&
        line.code.length <= 20 &&
        hasAmount(line.grossAmount) &&
        hasAmount(line.withheldAmount) &&
        Number(line.withheldAmount) <= Number(line.grossAmount),
    );
  const declarationEmployeesComplete =
    expectedGrossByEmployee.size === declarationEmployees.length &&
    declarationEmployees.every(
      (employee) =>
        expectedGrossByEmployee.has(String(employee.employeeId)) &&
        ["A", "E", "I"].includes(String(employee.documentNature)) &&
        typeof employee.documentType === "string" &&
        employee.documentType.trim() === employee.documentType &&
        employee.documentType.length > 0 &&
        employee.documentType.length <= 20 &&
        hasDigits(employee.lawCode, 5) &&
        hasDigits(employee.newUnitCode, 2) &&
        hasDigits(employee.oldUnitCode, 2) &&
        hasDigits(employee.workplaceSerialNumber, 7) &&
        hasDigits(employee.provinceCode, 2) &&
        hasDigits(employee.subcontractorNumber, 3) &&
        hasDigits(employee.nationalIdentityNumber, 11, true) &&
        typeof employee.firstName === "string" &&
        employee.firstName.trim().length > 0 &&
        employee.firstName.length <= 100 &&
        typeof employee.lastName === "string" &&
        employee.lastName.trim().length > 0 &&
        employee.lastName.length <= 100 &&
        Number.isInteger(employee.premiumDays) &&
        Number(employee.premiumDays) >= 0 &&
        Number(employee.premiumDays) <= 90 &&
        [
          "earnedWage",
          "bonusAndPremium",
          "incomeTaxBase",
          "calculatedIncomeTax",
          "minimumWageIncomeTaxExemption",
          "incomeTaxWithheld",
          "minimumWageStampTaxExemption",
          "stampTaxWithheld",
        ].every((key) => hasAmount(employee[key])) &&
        typeof employee.professionCode === "string" &&
        /^[0-9]{4}\.[0-9]{2}$/.test(employee.professionCode) &&
        typeof employee.restReportWorkFlag === "string" &&
        employee.restReportWorkFlag.trim().length > 0 &&
        employee.restReportWorkFlag.length <= 20 &&
        typeof employee.accrualReasonCode === "string" &&
        employee.accrualReasonCode.trim().length > 0 &&
        employee.accrualReasonCode.length <= 20,
    );
  const declarationCanGenerate =
    declarationTotalsReconciled &&
    declarationEmployerComplete &&
    declarationWithholdingComplete &&
    declarationEmployeesComplete;
  const declarationEmployeeName = (id: string) => {
    try {
      const result = declarationResult
        ? (JSON.parse(declarationResult.resultJson) as PayrollComponentPreview)
        : null;
      const employee = result?.employees.find((row) => row.employeeId === id);
      return employee ? `${employee.personnelCode} · ${employee.fullName}` : id;
    } catch {
      return id;
    }
  };
  const declarationField = (
    path: (string | number)[],
    label: string,
    numeric = false,
  ) => {
    let value: unknown = declarationDraft;
    for (const part of path)
      value = (value as Record<string | number, unknown> | undefined)?.[part];
    return (
      <label key={path.join("-")}>
        {label}
        <input
          type={numeric ? "number" : "text"}
          step={numeric ? "0.01" : undefined}
          value={value == null ? "" : String(value)}
          onChange={(event) =>
            updatePayroll1003AField(path, event.target.value)
          }
        />
      </label>
    );
  };
  const employeeFieldLabel = (field: EmployeeScreenField) => {
    const defaultLabels: Record<string, [string, string]> = {
      personnelCode: ["Personel kodu", "Code"],
      fullName: ["Ad soyad", "Name"],
      department: ["Departman", "Department"],
      jobTitle: ["Görev", "Job title"],
      employmentCategory: ["Çalışan kategorisi", "Employment category"],
      status: ["Durum", "Status"],
      actions: ["İşlemler", "Actions"],
    };
    const defaults = defaultLabels[field.key];
    return isEn && defaults?.[0] === field.label ? defaults[1] : field.label;
  };
  // The date range is rendered in the start date column, so the end date gets no column of its own.
  const leaveVisibleFields = leaveScreenFields
    .filter(
      (field) =>
        field.key !== "endDate" && field.key !== "actions" && field.visible,
    )
    .sort((a, b) => a.position - b.position);
  const employeesById = new Map(employees.map((item) => [item.id, item]));
  const normalizeHrSearch = (value: string) =>
    value.trim().toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR");
  const leaveRows = leaves.filter((item) =>
    (!leaveStatusFilter || item.status === leaveStatusFilter) &&
    `${item.employee} ${employeesById.get(item.employeeId)?.department ?? ""} ${leaveTypeLabel(item.leaveType, isEn)} ${item.startDate} ${item.endDate} ${formatHrDate(item.startDate)} ${formatHrDate(item.endDate)} ${hrStatusLabel(item.status, isEn)}`
      .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
      .includes(normalizeHrSearch(leaveSearch)),
  );
  const leaveFieldLabel = (field: EmployeeScreenField) => {
    const defaults: Record<string, [string, string]> = {
      employee: ["Personel", "Employee"],
      leaveType: ["Tür", "Type"],
      startDate: ["Başlangıç", "Start"],
      endDate: ["Bitiş", "End"],
      requestedDays: ["Gün", "Days"],
      status: ["Durum", "Status"],
      actions: ["İşlem", "Action"],
    };
    // The start date column shows the whole range; keep a tenant-renamed label as is.
    if (field.key === "startDate" && field.label === "Başlangıç")
      return tr("Tarih aralığı", "Date range");
    const value = defaults[field.key];
    return isEn && value?.[0] === field.label ? value[1] : field.label;
  };
  const leaveCalendarDays = hrCalendarDays(startDate, endDate);
  const isOwnLeaveRequest = (item: Leave) =>
    !!currentUserId && item.requestedByUserId?.toLowerCase() === currentUserId;
  const leaveSaveDisabled =
    !employeeId ||
    !employees.some((x) => x.id === employeeId && x.status === "Active") ||
    !leaveCalendarDays;
  // Requested days follow the selected range until the user types their own value.
  const updateLeaveRange = (start: string, end: string) => {
    setStartDate(start);
    setEndDate(end);
    const span = hrCalendarDays(start, end);
    if (!daysTouched && span) setDays(String(span));
    else if (span && Number(days) > span) setDays(String(span));
  };
  const attendanceVisibleFields: EmployeeScreenField[] = [
    ...attendanceScreenFields.filter(
      (field) => field.key !== "actions" && field.visible,
    ),
    {
      key: "approvalStatus",
      label: tr("Onay durumu", "Approval"),
      visible: true,
      position: attendanceScreenFields.length,
    },
  ].sort((a, b) => a.position - b.position);
  const attendanceFieldLabel = (field: EmployeeScreenField) => {
    const defaults: Record<string, [string, string]> = {
      employee: ["Personel", "Employee"],
      workDate: ["Tarih", "Date"],
      workedMinutes: ["Çalışma", "Worked"],
      overtimeMinutes: ["Fazla mesai", "Overtime"],
      note: ["Not", "Note"],
      approvalStatus: ["Onay durumu", "Approval"],
      actions: ["İşlem", "Action"],
    };
    const value = defaults[field.key];
    return isEn && value?.[0] === field.label ? value[1] : field.label;
  };
  const attendanceRows = attendance.filter((item) =>
    (!attendanceStatusFilter || item.approvalStatus === attendanceStatusFilter) &&
    `${item.employee} ${item.workDate} ${formatHrDate(item.workDate)} ${item.note ?? ""} ${item.approvalStatus}`
      .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
      .includes(normalizeHrSearch(attendanceSearch)),
  );
  const compensationRows = compensations.filter((item) =>
    (!compensationStatusFilter || item.status === compensationStatusFilter) &&
    `${item.employee} ${item.targetKind} ${item.currencyCode} ${item.payBasisCode} ${item.effectiveFrom} ${item.status}`
      .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
      .includes(normalizeHrSearch(compensationSearch)),
  );
  const payrollRunRows = payrollRuns.filter((item) =>
    `${item.periodStart} ${item.periodEnd} ${item.profileCode} ${item.status} ${item.snapshotSha256}`
      .toLocaleLowerCase(locale === "en" ? "en-US" : "tr-TR")
      .includes(normalizeHrSearch(payrollRunSearch)),
  );
  const workplaceAssignmentVisibleFields = workplaceAssignmentScreenFields
    .filter((field) => field.key !== "actions" && field.visible)
    .sort((a, b) => a.position - b.position);
  const workplaceCalendarVisibleFields = workplaceCalendarScreenFields
    .filter((field) => field.key !== "actions" && field.visible)
    .sort((a, b) => a.position - b.position);
  const employeeCalendarOverrideVisibleFields =
    employeeCalendarOverrideScreenFields
      .filter((field) => field.key !== "actions" && field.visible)
      .sort((a, b) => a.position - b.position);
  const calendarFieldLabel = (field: EmployeeScreenField) => {
    const defaults: Record<string, [string, string]> = {
      employee: ["Personel", "Employee"],
      workplaceCode: ["İşyeri", "Workplace"],
      effectiveFrom: ["Yürürlük", "Effective"],
      versionStatus: ["Sürüm / durum", "Version / status"],
      policyReference: ["Politika", "Policy"],
      calendar: ["Takvim JSON", "Calendar JSON"],
      actions: ["İşlem", "Action"],
    };
    const value = defaults[field.key];
    return isEn && value?.[0] === field.label ? value[1] : field.label;
  };
  const compensationVisibleFields = hrVisibleScreenFields(
    compensationScreenFields,
  ).filter((field) => field.key !== "actions");
  const taxDeclarationVisibleFields = hrVisibleScreenFields(
    taxDeclarationScreenFields,
  );
  const payrollDraftVisibleFields = hrVisibleScreenFields(
    payrollDraftScreenFields,
  );
  // List type: the former row buttons are in İşlemler, so the grid drops the actions column.
  const payrollDraftGridFields = payrollDraftVisibleFields.filter((field) => field.key !== "actions");
  const payrollRuleSetVisibleFields = hrVisibleScreenFields(
    payrollRuleSetScreenFields,
  );
  // Definition screen: Onayla moved to İşlemler, so the grid drops the actions column.
  const ruleSetGridFields = payrollRuleSetVisibleFields.filter((field) => field.key !== "actions");
  const payrollRuleSetWidths: Record<string, number> = {
    taxYear: 92, effectivePeriod: 210, version: 92, officialSourceUrl: 200, rules: 155, status: 125, approvedAt: 155,
  };
  const tabs: [Section, string][] = [
    ["employees", tr("Personel", "Employees")],
    ["leave", tr("İzinler", "Leave")],
    ["attendance", tr("Puantaj & fazla mesai", "Attendance & overtime")],
    ...(admin
      ? [["report", tr("Dönem özeti", "Period summary")] as [Section, string]]
      : []),
    ...(compensationAccess.view ||
    compensationAccess.change ||
    compensationAccess.approve
      ? [
          ["compensation", tr("Ücret kayıtları", "Compensation")] as [
            Section,
            string,
          ],
        ]
      : []),
    ...(compensationAccess.view || compensationAccess.change
      ? [
          ["runs", tr("Bordro taslakları", "Payroll drafts")] as [
            Section,
            string,
          ],
        ]
      : []),
    ...(!onNavigate ? [["rules", tr("Bordro kural setleri", "Payroll rule sets")] as [Section, string]] : []),
    ...(admin
      ? [
          ["calendar", tr("İşyeri ve takvim", "Workplaces & calendars")] as [
            Section,
            string,
          ],
        ]
      : []),
  ];
  // Record count of list tabs; null on tabs that are not a record list.
  // Those tabs have no list toolbar, so the header keeps the refresh button for them.
  const tabCounts: Partial<Record<Section, number>> = {
    employees: employees.length,
    leave: leaves.length,
    attendance: attendance.length,
  };
  // Notices and errors belong to the tab that produced them.
  const changeSection = (next: Section) => {
    if (next === section) return;
    setError("");
    setMessage("");
    setHrCurrent(null);
    setHrCreating(false);
    setSection(next);
    const page = ({ employees: "hr-employees", leave: "hr-leave-requests", attendance: "hr-attendance", report: "hr-period-summary" } as Partial<Record<Section, string>>)[next];
    if (page) onNavigate?.(page);
  };
  const focusCreateForm = (id: string) => {
    const host = document.getElementById(id);
    host?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    host
      ?.querySelector<HTMLElement>(
        "button.searchable-record-trigger, input:not([readonly]):not([type='hidden']), select",
      )
      ?.focus({ preventScroll: true });
  };
  const sectionCount: number | null =
    section === "employees"
      ? employees.length
      : section === "leave"
        ? leaves.length
        : section === "attendance"
          ? attendance.length
          : section === "compensation" && compensationAccess.view
            ? compensations.length
            : section === "runs" && compensationAccess.view
              ? payrollRuns.length
              : null;
  const sectionDescription =
    rulesOnly ? tr("Firmanın bordro kural setleri ve sürümleri.", "Company payroll rule sets and versions.") :
    section === "compensation" || section === "runs"
      ? tr("Ücret kayıtları ve bordro taslakları.", "Compensation records and payroll drafts.")
      : section === "employees"
      ? tr(
          "Yalnız temel iş bilgileri tutulur. Kimlik, banka ve sağlık bilgileri istenmez.",
          "Only basic work details are stored. No national ID, banking or health data is requested.",
        )
      : section === "attendance"
        ? tr(
            "Dakika cinsinden puantaj kaydedilir; bordroda kullanılmadan önce başka bir yönetici tarafından onaylanmalıdır.",
            "Work and overtime are recorded in minutes and must be approved by another administrator before payroll use.",
          )
        : tr(
            "Firma personeli, izin talepleri ve puantaj kayıtları.",
            "Tenant employees, leave requests and attendance records.",
          );
  const refreshList = () => {
    if (!busy) void reload();
  };
  // Header buttons of each tab moved to the action bar: Yeni (F2) is the tab's create action, Yenile reloads.
  const busyReason = busy ? tr("İşlem sürüyor…", "An operation is in progress…") : undefined;
  const hrNew =
    section === "employees" && admin
      ? () => {
          setError("");
          setCreatingEmployee(true);
        }
      : section === "leave" && !loading
        ? () => {
            // The create form takes the panel's place again.
            setHrCurrent(null);
            window.setTimeout(() => focusCreateForm("hr-leave-create"), 0);
          }
        : section === "attendance" && admin && !loading
          ? () => focusCreateForm("hr-attendance-create")
          : null;
  // List type (pass 2): the current row of the visible tab drives the right panel, Aç and İşlemler. The former
  // row buttons (Onayla / Reddet / İptal et / Düzelt / Düzenle) are here with their conditions.
  const currentEmployee = section === "employees" ? employeeRows.find((x) => x.id === hrCurrent) : undefined;
  const currentLeave = section === "leave" ? leaveRows.find((x) => x.id === hrCurrent) : undefined;
  const currentAttendance = section === "attendance" ? attendanceRows.find((x) => x.id === hrCurrent) : undefined;
  const currentCompensation =
    section === "compensation" && compensationAccess.view ? compensationRows.find((x) => x.id === hrCurrent) : undefined;
  const pickFirst = tr("Önce bir kayıt seçin", "Select a record first");
  const currentRun = section === "runs" && compensationAccess.view ? payrollRunRows.find((x) => x.id === hrCurrent) : undefined;
  const adminOnly = tr("Yalnız firma yöneticisi düzenleyebilir", "Only a company administrator can edit");
  // Sistem personel listesi kartı `hr-employee-create` sekmesinde `employeeId` parametresiyle açar (kart sistem sayfası
  // yayımlı değilken bu eski ekran çizilir): personel sekmesi açılır, kayıt seçilir ve yöneticiye düzenleme formu gelir.
  // Parametre sekmenin açık kaydıdır: düzenleme formu kapanınca silinir (aynı personel yeniden açılabilir); parametresiz
  // "Yeni personel" açık formu kapatır.
  const paramEmployeeId = usePageParams(recordParamPage).employeeId ?? "";
  const employeeParamRequest = useRef(0);
  const paramEmployeeOpened = useRef("");
  useEffect(() => {
    const requestId = ++employeeParamRequest.current;
    if (!paramEmployeeId) {
      if (paramEmployeeOpened.current) setEditingEmployee(null);
      paramEmployeeOpened.current = "";
      return;
    }
    changeSection("employees");
    void request<Employee>(token, `/api/hr/employees/${encodeURIComponent(paramEmployeeId)}`)
      .then((employee) => {
        if (requestId !== employeeParamRequest.current) return;
        setHrCurrent(employee.id);
        // Formu olmayan (yönetici olmayan) kullanıcıda kayıt yalnız seçilir: parametre hemen silinir.
        if (!admin) {
          if (recordParamPage) dropPageParam(recordParamPage, "employeeId");
          return;
        }
        paramEmployeeOpened.current = employee.id;
        setEditingEmployee(employee);
      })
      .catch((e) => {
        if (requestId !== employeeParamRequest.current) return;
        reportError(e);
        if (recordParamPage) dropPageParam(recordParamPage, "employeeId");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramEmployeeId, token]);
  useEffect(() => {
    if (editingEmployee || !paramEmployeeOpened.current || !recordParamPage) return;
    paramEmployeeOpened.current = "";
    dropPageParam(recordParamPage, "employeeId");
  }, [editingEmployee, recordParamPage]);
  /** Aç / Enter / double click: the record's existing edit form; otherwise the focus moves to its panel. */
  function openHrRecord(id: string) {
    setHrCurrent(id);
    if (section === "employees" && admin) {
      const employee = employees.find((x) => x.id === id);
      if (employee) setEditingEmployee(employee);
      return;
    }
    if (section === "attendance" && admin) {
      const record = attendance.find((x) => x.id === id);
      if (record) setEditingAttendance(record);
      return;
    }
    if (section === "runs") {
      // A draft has no edit form: Aç shows its immutable inputs below the list (former "Girdileri incele").
      void viewPayrollRunSnapshot(id);
      return;
    }
    window.setTimeout(() => document.querySelector<HTMLElement>(".hr-ld")?.focus(), 0);
  }
  const hrMore: MenuCommand[] = [];
  if (currentLeave) {
    const canReview = admin && currentLeave.status === "Requested";
    const own = isOwnLeaveRequest(currentLeave);
    const reviewReason = own ? tr("Başka bir yönetici onaylamalı", "Another administrator must review this") : busyReason;
    if (canReview) {
      hrMore.push({
        id: "leave-approve",
        label: tr("Onayla", "Approve"),
        disabledReason: reviewReason,
        run: () =>
          void submit(
            () =>
              request(token, `/api/hr/leave-requests/${currentLeave.id}/review`, {
                method: "POST",
                body: JSON.stringify({ approve: true, rowVersion: currentLeave.rowVersion }),
              }),
            tr("İzin onaylandı.", "Leave approved."),
          ),
      });
      hrMore.push({
        id: "leave-reject",
        label: tr("Reddet", "Reject"),
        disabledReason: reviewReason,
        run: () =>
          void submit(
            () =>
              request(token, `/api/hr/leave-requests/${currentLeave.id}/review`, {
                method: "POST",
                body: JSON.stringify({ approve: false, rowVersion: currentLeave.rowVersion }),
              }),
            tr("İzin reddedildi.", "Leave rejected."),
          ),
      });
    }
    if (currentLeave.canCancel)
      hrMore.push({
        id: "leave-cancel",
        label: tr("İptal et", "Cancel"),
        disabledReason: busyReason,
        run: () =>
          void submit(
            () =>
              request(token, `/api/hr/leave-requests/${currentLeave.id}/cancel`, {
                method: "POST",
                body: JSON.stringify({ rowVersion: currentLeave.rowVersion }),
              }),
            tr("İzin talebi iptal edildi.", "Leave request cancelled."),
          ),
      });
  }
  if (currentAttendance && admin && currentAttendance.approvalStatus === "PendingApproval")
    hrMore.push({
      id: "attendance-approve",
      label: tr("Onayla", "Approve"),
      disabledReason: busyReason,
      run: () =>
        void submit(
          () =>
            request(token, `/api/hr/attendance/${currentAttendance.id}/approve`, {
              method: "POST",
              body: JSON.stringify({ rowVersion: currentAttendance.rowVersion }),
            }),
          tr("Puantaj onaylandı.", "Attendance approved."),
        ),
    });
  if (currentCompensation && compensationAccess.approve && currentCompensation.canApprove) {
    hrMore.push({
      id: "compensation-approve",
      label: tr("Onayla", "Approve"),
      disabledReason: busyReason,
      run: () =>
        void submit(
          () =>
            request(token, `/api/hr/payroll/compensation/${currentCompensation.id}/approve`, {
              method: "POST",
              body: JSON.stringify({ rowVersion: currentCompensation.rowVersion }),
            }),
          tr("Ücret değişikliği onaylandı.", "Compensation change approved."),
        ),
    });
    hrMore.push({
      id: "compensation-reject",
      label: tr("Reddet", "Reject"),
      disabledReason: busyReason,
      run: () =>
        void submit(
          () =>
            request(token, `/api/hr/payroll/compensation/${currentCompensation.id}/reject`, {
              method: "POST",
              body: JSON.stringify({ rowVersion: currentCompensation.rowVersion }),
            }),
          tr("Ücret değişikliği reddedildi.", "Compensation change rejected."),
        ),
    });
  }
  if (currentRun) {
    // Former row buttons of Bordro taslakları, with their conditions (busy; Formül taslağı needs the change right).
    hrMore.push(
      { id: "run-snapshot", label: tr("Girdileri incele", "Inspect inputs"), disabledReason: busyReason, run: () => void viewPayrollRunSnapshot(currentRun.id) },
      { id: "run-preview", label: tr("Hesap önizlemesi", "Preview calculation"), disabledReason: busyReason, run: () => void previewPayrollRunComponents(currentRun.id) },
    );
    if (compensationAccess.change)
      hrMore.push({
        id: "run-calculate",
        label: tr("Formül taslağını kaydet", "Save formula draft"),
        disabledReason: busyReason,
        run: () => void calculatePayrollRun(currentRun.id),
      });
    hrMore.push({
      id: "run-calculations",
      label: tr("Kayıtlı sonuçlar", "Saved results"),
      disabledReason: busyReason,
      run: () => void viewPayrollRunCalculations(currentRun.id),
    });
  }
  const listTab =
    section === "employees" ||
    section === "leave" ||
    section === "attendance" ||
    (section === "compensation" && compensationAccess.view) ||
    (section === "runs" && compensationAccess.view);
  if (listTab) hrMore.push(csvExportCommand(hrGridExportRef));
  // Definition screens (mockup 04 "Tanım ekranı"): the current row is shown read-only on the right (no PUT; a change is
  // a new version sent for approval), Yeni (F2) opens the create form there, Onayla / Reddet are in İşlemler.
  const definitionSection = admin && (section === "rules" || section === "calendar");
  const loadedRuleSets = !rulesOnly || ruleListReadToken === token ? rules : [];
  const currentRuleSet = section === "rules" && admin ? loadedRuleSets.find((x) => x.id === hrCurrent) : undefined;
  const currentAssignment =
    section === "calendar" && admin && calendarKind === "assignments" ? workplaceAssignments.find((x) => x.id === hrCurrent) : undefined;
  const currentWorkplaceCalendar =
    section === "calendar" && admin && calendarKind === "calendars" ? workplaceCalendars.find((x) => x.id === hrCurrent) : undefined;
  const currentCalendarOverride =
    section === "calendar" && admin && calendarKind === "overrides" ? employeeCalendarOverrides.find((x) => x.id === hrCurrent) : undefined;
  const definitionCurrent = currentRuleSet ?? currentAssignment ?? currentWorkplaceCalendar ?? currentCalendarOverride;
  function selectDefinitionRow(id: string | null) {
    setHrCurrent(id);
    if (id) setHrCreating(false);
    if (payrollRuleList && id !== openedRuleSetId) setOpenedRuleSetId(null);
  }
  function openDefinitionRecord(id: string) {
    selectDefinitionRow(id);
    if (payrollRuleList) setOpenedRuleSetId(id);
    window.setTimeout(() => document.querySelector<HTMLElement>(".hr-def-record")?.focus(), 0);
  }
  function closeDefinition() {
    setHrCreating(false);
    setHrCurrent(null);
    setOpenedRuleSetId(null);
  }
  function changeCalendarKind(kind: CalendarKind) {
    setCalendarKind(kind);
    closeDefinition();
  }
  const calendarKinds: [CalendarKind, string][] = [
    ["assignments", tr("İşyeri atamaları", "Workplace assignments")],
    ["calendars", tr("İşyeri takvimleri", "Workplace calendars")],
    ["overrides", tr("Personel istisnaları", "Employee overrides")],
  ];
  const definitionNote = (row: { canApprove: boolean }) =>
    row.canApprove
      ? tr("Onayla / Reddet: İşlemler (Alt+İ).", "Approve / Reject: Actions (Alt+İ).")
      : tr(
          "Kayıt değiştirilmez; değişiklik yeni sürüm olarak onaya gönderilir (F2).",
          "Records are not edited; a change is submitted as a new version (F2).",
        );
  const approvedAt = (value: string | null) => (value ? new Date(value).toLocaleString(isEn ? "en-US" : "tr-TR") : "—");
  const closeRecordLabel = tr("Kaydı kapat", "Close the record");
  const currentAssignmentRecord = currentAssignment ? (
    <HrDefinitionRecord
      label={tr("İşyeri ataması kaydı", "Workplace assignment record")}
      code={`v${currentAssignment.version}`}
      title={currentAssignment.employee}
      status={<HrStatusTag status={currentAssignment.status} isEn={isEn} />}
      facts={[
        { label: tr("İşyeri kodu", "Workplace code"), value: currentAssignment.workplaceCode },
        { label: tr("Yürürlük başlangıcı", "Effective from"), value: formatHrDate(currentAssignment.effectiveFrom) },
        { label: tr("Onay", "Approved"), value: approvedAt(currentAssignment.approvedAt) },
      ]}
      note={definitionNote(currentAssignment)}
      onClose={closeDefinition}
      closeLabel={closeRecordLabel}
    />
  ) : null;
  const calendarRecord = (row: PayrollWorkplaceCalendar | PayrollEmployeeCalendarOverride, label: string, title: string) => (
    <HrDefinitionRecord
      label={label}
      code={`v${row.version}`}
      title={title}
      status={<HrStatusTag status={row.status} isEn={isEn} />}
      facts={[
        { label: tr("Yürürlük başlangıcı", "Effective from"), value: formatHrDate(row.effectiveFrom) },
        { label: tr("Politika belge/ref.", "Policy document/ref."), value: row.policyReference || "—" },
        { label: tr("Onay", "Approved"), value: approvedAt(row.approvedAt) },
      ]}
      data={[
        { title: tr("Haftalık beklenen dakika JSON", "Weekly expected minutes JSON"), text: row.weeklyMinutesJson },
        { title: tr("Tarih istisnaları JSON", "Date exceptions JSON"), text: row.dateOverridesJson },
      ]}
      note={definitionNote(row)}
      onClose={closeDefinition}
      closeLabel={closeRecordLabel}
    />
  );
  const currentWorkplaceCalendarRecord = currentWorkplaceCalendar
    ? calendarRecord(currentWorkplaceCalendar, tr("İşyeri takvimi kaydı", "Workplace calendar record"), currentWorkplaceCalendar.workplaceCode)
    : null;
  const currentCalendarOverrideRecord = currentCalendarOverride
    ? calendarRecord(currentCalendarOverride, tr("Personel takvim istisnası kaydı", "Employee calendar override record"), currentCalendarOverride.employee)
    : null;
  const definitionMore: MenuCommand[] = [];
  const reviewCommands = (base: string, id: string, rowVersion: string, approved: string, rejected?: string) => {
    const review = (action: "approve" | "reject", message: string) => () =>
      void submit(
        () => request(token, `${base}${id}/${action}`, { method: "POST", body: JSON.stringify({ rowVersion }) }),
        message,
      );
    definitionMore.push({ id: "definition-approve", label: tr("Onayla", "Approve"), disabledReason: busyReason, run: review("approve", approved) });
    if (rejected)
      definitionMore.push({ id: "definition-reject", label: tr("Reddet", "Reject"), disabledReason: busyReason, run: review("reject", rejected) });
  };
  // Same conditions as the former row buttons: a rule set has Onayla only (Draft + canApprove), the others both.
  if (currentRuleSet && currentRuleSet.status === "Draft" && currentRuleSet.canApprove)
    reviewCommands("/api/hr/payroll/rule-sets/", currentRuleSet.id, currentRuleSet.rowVersion, tr("Kural seti onaylandı.", "Rule set approved."));
  if (currentAssignment?.canApprove)
    reviewCommands(
      "/api/hr/payroll/workplace-assignments/",
      currentAssignment.id,
      currentAssignment.rowVersion,
      tr("İşyeri ataması onaylandı.", "Workplace assignment approved."),
      tr("İşyeri ataması reddedildi.", "Workplace assignment rejected."),
    );
  if (currentWorkplaceCalendar?.canApprove)
    reviewCommands(
      "/api/hr/payroll/workplace-calendars/",
      currentWorkplaceCalendar.id,
      currentWorkplaceCalendar.rowVersion,
      tr("Takvim onaylandı.", "Calendar approved."),
      tr("Takvim reddedildi.", "Calendar rejected."),
    );
  if (currentCalendarOverride?.canApprove)
    reviewCommands(
      "/api/hr/payroll/employee-calendar-overrides/",
      currentCalendarOverride.id,
      currentCalendarOverride.rowVersion,
      tr("Kişi takvimi onaylandı.", "Employee calendar approved."),
      tr("Kişi takvimi reddedildi.", "Employee calendar rejected."),
    );
  const definitionCommands: PageCommands | null = definitionSection
    ? {
        refresh: { disabledReason: loading ? tr("Yükleniyor…", "Loading…") : busyReason, run: () => void reload() },
        new: {
          primary: true,
          disabledReason: busyReason,
          run: () => {
            setHrCurrent(null);
            setOpenedRuleSetId(null);
            setHrCreating(true);
          },
        },
        open: payrollRuleList ? {
          disabledReason: tr("Kural seti değiştirilemez; yeni sürüm oluşturun.", "Rule sets cannot be edited; create a new version."),
        } : {
          disabledReason: definitionCurrent ? busyReason : pickFirst,
          run: () => {
            if (definitionCurrent) openDefinitionRecord(definitionCurrent.id);
          },
        },
        delete: {
          disabledReason: definitionCurrent
            ? tr(
                "Tanım kayıtları silinemez; değişiklik yeni sürüm olarak onaya gönderilir.",
                "Definition records cannot be deleted; a change is submitted as a new version.",
              )
            : pickFirst,
        },
        ...(payrollRuleList ? {
          view: {
            disabledReason: currentRuleSet ? busyReason : pickFirst,
            run: () => { if (currentRuleSet) openDefinitionRecord(currentRuleSet.id); },
          },
          export: {
            disabledReason: loading ? tr("Yükleniyor…", "Loading…")
              : busyReason || (!visibleRuleCount ? tr("Dışa aktarılacak kayıt yok.", "There are no rows to export.") : undefined),
            run: () => { void hrGridExportRef.current?.exportExcel(); },
          },
        } : {}),
        more: definitionMore,
      }
    : null;
  const hrReset = (search: string, status: string, defaultStatus: string, setSearch: (value: string) => void, setStatus: (value: string) => void) => ({
    label: tr("Sıfırla", "Reset"),
    enabled: Boolean(search || status !== defaultStatus),
    run: () => {
      setSearch("");
      setStatus(defaultStatus);
      setHrCurrent(null);
      setHrGridReset((key) => key + 1);
    },
  });
  const hrCurrentRecord = currentEmployee ?? currentLeave ?? currentAttendance ?? currentCompensation ?? currentRun;
  // Dönem özeti is a report (mockup 04): record commands are unavailable, Excel downloads the summary CSV.
  const notInReport = tr("Raporda kullanılamaz", "Not available in a report");
  const reportCommands: PageCommands | null =
    section === "report" && admin
      ? {
          new: { disabledReason: notInReport },
          open: { disabledReason: notInReport },
          save: { disabledReason: notInReport },
          delete: { disabledReason: notInReport },
          export: { disabledReason: busyReason, run: () => void exportSummary() },
          more: [
            {
              id: "report-run",
              label: tr("Raporu çalıştır", "Run report"),
              shortcut: "F9",
              disabledReason: busyReason,
              run: runReport,
            },
            {
              id: "report-params",
              label: reportParamsOpen ? tr("Parametreleri gizle", "Hide parameters") : tr("Parametreleri göster", "Show parameters"),
              shortcut: "Ctrl+.",
              run: () => setReportParamsOpen((open) => !open),
            },
          ],
        }
      : null;
  const hrCommands: PageCommands = definitionCommands ?? (reportCommands ? {
    refresh: { disabledReason: loading ? tr("Yükleniyor…", "Loading…") : busyReason, run: () => void reload() },
    ...reportCommands,
  } : {
    refresh: { disabledReason: loading ? tr("Yükleniyor…", "Loading…") : busyReason, run: () => void reload() },
    ...(hrNew ? { new: { primary: true, disabledReason: busyReason, run: hrNew } } : {}),
    ...(listTab
      ? {
          open: {
            disabledReason: !hrCurrentRecord
              ? pickFirst
              : (section === "employees" || section === "attendance") && !admin
                ? adminOnly
                : busyReason,
            run: () => {
              if (hrCurrentRecord) openHrRecord(hrCurrentRecord.id);
            },
          },
          delete: {
            disabledReason: !hrCurrentRecord
              ? pickFirst
              : section === "employees"
                ? tr("Personel kaydı silinemez; durumunu düzenleme formundan değiştirin.", "Employee records cannot be deleted; change the status in the edit form.")
                : section === "leave"
                  ? tr("İzin talebi silinemez; İşlemler'den iptal edin.", "Leave requests cannot be deleted; cancel from Actions.")
                  : section === "attendance"
                    ? tr("Puantaj kaydı silinemez; Aç ile düzeltin.", "Attendance records cannot be deleted; correct them with Open.")
                    : section === "runs"
                      ? tr("Bordro taslağı silinemez.", "Payroll drafts cannot be deleted.")
                      : tr("Ücret kaydı silinemez; yeni sürüm girin.", "Compensation records cannot be deleted; enter a new version."),
          },
        }
      : {}),
    more: hrMore,
  });
  const closePanel = () => setHrCurrent(null);
  const closeLabel = tr("Detay panelini kapat", "Close the detail panel");
  const hrPanel = currentEmployee ? (
    <HrRecordPanel
      label={tr("Personel özeti", "Employee summary")}
      code={currentEmployee.personnelCode}
      title={currentEmployee.fullName}
      tags={<HrStatusTag status={currentEmployee.status} isEn={isEn} />}
      facts={[
        { label: tr("Departman", "Department"), value: currentEmployee.department || "—" },
        { label: tr("Görev", "Job title"), value: currentEmployee.jobTitle || "—" },
        { label: tr("İşe giriş", "Hire date"), value: formatHrDate(currentEmployee.hireDate) },
        { label: tr("E-posta", "Email"), value: currentEmployee.workEmail || "—" },
      ]}
      onClose={closePanel}
      closeLabel={closeLabel}
    />
  ) : currentLeave ? (
    <HrRecordPanel
      label={tr("İzin talebi özeti", "Leave request summary")}
      title={employeesById.get(currentLeave.employeeId)?.fullName ?? currentLeave.employee}
      tags={<HrStatusTag status={currentLeave.status} isEn={isEn} />}
      facts={[
        { label: tr("İzin türü", "Leave type"), value: leaveTypeLabel(currentLeave.leaveType, isEn) },
        { label: tr("Tarih", "Dates"), value: formatHrDateRange(currentLeave.startDate, currentLeave.endDate) },
        { label: tr("Talep edilen gün", "Requested days"), value: currentLeave.requestedDays.toLocaleString(isEn ? "en-US" : "tr-TR") },
        { label: tr("Not", "Note"), value: currentLeave.note || "—" },
      ]}
      note={
        <>
          {leaveDraftDirty && (
            <span className="hr-ld-draft" role="status">
              {tr("Kaydedilmemiş izin talebi var — Yeni (F2)", "Unsaved leave request — New (F2)")}
            </span>
          )}
          {admin && currentLeave.status === "Requested" && isOwnLeaveRequest(currentLeave)
            ? tr("Başka bir yönetici onaylamalı", "Another administrator must review this")
            : !leaveDraftDirty && tr("Yeni talep için Yeni (F2).", "Use New (F2) for a new request.")}
        </>
      }
      onClose={closePanel}
      closeLabel={closeLabel}
    />
  ) : currentAttendance ? (
    <HrRecordPanel
      label={tr("Puantaj özeti", "Attendance summary")}
      title={currentAttendance.employee}
      tags={<HrStatusTag status={currentAttendance.approvalStatus} isEn={isEn} />}
      facts={[
        { label: tr("Tarih", "Date"), value: formatHrDate(currentAttendance.workDate) },
        { label: tr("Çalışma", "Worked"), value: `${Math.floor(currentAttendance.workedMinutes / 60)}:${String(currentAttendance.workedMinutes % 60).padStart(2, "0")}` },
        { label: tr("Fazla mesai", "Overtime"), value: `${Math.floor(currentAttendance.overtimeMinutes / 60)}:${String(currentAttendance.overtimeMinutes % 60).padStart(2, "0")}` },
        { label: tr("Not", "Note"), value: currentAttendance.note || "—" },
      ]}
      onClose={closePanel}
      closeLabel={closeLabel}
    />
  ) : currentCompensation ? (
    <HrRecordPanel
      label={tr("Ücret kaydı özeti", "Compensation summary")}
      title={currentCompensation.employee}
      tags={<HrStatusTag status={currentCompensation.status} isEn={isEn} />}
      facts={[
        {
          label: tr("Tutar", "Amount"),
          value: `${currentCompensation.amount.toLocaleString(isEn ? "en-US" : "tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${currentCompensation.currencyCode}`,
        },
        { label: tr("Tür", "Kind"), value: currentCompensation.targetKind === "Gross" ? tr("Brüt", "Gross") : tr("Net", "Net") },
        { label: tr("Geçerlilik", "Effective"), value: `${formatHrDate(currentCompensation.effectiveFrom)} · v${currentCompensation.version}` },
      ]}
      onClose={closePanel}
      closeLabel={closeLabel}
    />
  ) : null;

  return (
    <div className="hr-page list-v2" aria-busy={loading || busy}>
      <PageCommandsSlot commands={hrCommands} />
      <ListPageHeader
        title={rulesOnly ? tr("Bordro Kural Setleri", "Payroll Rule Sets")
          : section === "compensation" || section === "runs" ? tr("Bordro ve ücret", "Payroll and pay")
          : section === "attendance" ? tr("Puantaj", "Attendance")
          : section === "leave" ? tr("İzin talepleri", "Leave requests")
            : section === "report" ? tr("Dönem özeti", "Period summary")
              : tr("Personel", "Employees")}
        description={sectionDescription}
        count={loading ? null : sectionCount}
        renderBelowHeading={payrollRuleList ? () => null : undefined}
      >{payrollRuleList && <div className="list-template hr-payroll-rule-search" data-list-workspace ref={setRuleSearchHost} />}</ListPageHeader>
      {!rulesOnly && <div
        className="hr-tabs"
        role="tablist"
        aria-label={tr(
          "İnsan kaynakları bölümleri",
          "Human resources sections",
        )}
      >
        {tabs.map(([key, label]) => (
          <button
            id={`hr-tab-${key}`}
            key={key}
            role="tab"
            type="button"
            aria-controls="hr-panel-content"
            aria-selected={section === key}
            tabIndex={section === key ? 0 : -1}
            className={section === key ? "active" : ""}
            onClick={() => changeSection(key)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                const index = tabs.findIndex(([tab]) => tab === key);
                const next =
                  tabs[
                    (index +
                      (event.key === "ArrowRight" ? 1 : tabs.length - 1)) %
                      tabs.length
                  ][0];
                changeSection(next);
                document.getElementById(`hr-tab-${next}`)?.focus();
              }
            }}
          >
            <span>{label}</span>
            {!loading && tabCounts[key] != null && (
              <span className="hr-tab-count">
                {tabCounts[key]!.toLocaleString("tr-TR")}
              </span>
            )}
          </button>
        ))}
      </div>}
      {!rulesOnly && admin && onNavigate && (section === "compensation" || section === "runs") && (
        <div className="hr-payroll-rule-navigation">
          <button type="button" className="secondary" onClick={() => onNavigate("hr-payroll-rule-sets")}>
            {tr("Bordro Kural Setleri", "Payroll Rule Sets")}
          </button>
        </div>
      )}
      {error && !(section === "employees" && creatingEmployee) && (
        <div className="hr-alert" role="alert">
          <span>{error}</span>
          {errorRetryable && (
            <button
              type="button"
              className="secondary"
              onClick={() => void reload()}
              disabled={loading}
            >
              {tr("Tekrar dene", "Try again")}
            </button>
          )}
        </div>
      )}
      {message && (
        <div className="hr-success" role="status">
          {message}
        </div>
      )}
      <div
        id="hr-panel-content"
        role={rulesOnly ? undefined : "tabpanel"}
        aria-labelledby={rulesOnly ? undefined : `hr-tab-${section}`}
        tabIndex={rulesOnly ? undefined : 0}
        className="hr-content"
      >
        {loading && (!payrollRuleList || ruleListReadToken !== token) ? (
          <div className="hr-state" role="status">
            <span className="hr-spinner" aria-hidden="true" />
            <span>
              {tr(
                "İnsan kaynakları verileri yükleniyor…",
                "Loading human resources data…",
              )}
            </span>
          </div>
        ) : (
          <>
            {section === "employees" && (
              <>
                <EmployeeFilters
                  search={employeeSearch}
                    filterReset={hrReset(employeeSearch, employeeStatusFilter, "", setEmployeeSearch, setEmployeeStatusFilter)}
                  onSearchChange={setEmployeeSearch}
                  statusFilter={employeeStatusFilter}
                  onStatusChange={setEmployeeStatusFilter}
                  activeCount={employees.filter((x) => x.status === "Active").length}
                  terminatedCount={employees.filter((x) => x.status === "Terminated").length}
                  isEnglish={isEn}
                  statusLabel={hrStatusLabel}
                  toolsSlotRef={setGridToolsSlot}
                  onRefresh={refreshList}
                  translate={tr}
                />
                <div className={`hr-employee-workspace sales-list-body hr-list-body${hrPanel ? " has-detail" : ""}`}>
                  <div
                    className={`hr-panel hr-employee-directory list-v2-list${employees.length === 0 ? " is-empty" : ""}`}
                  >
                    <EmployeeGrid
                      selectionResetKey={hrGridReset}
                      rows={employeeRows}
                      fields={employeeVisibleFields}
                      fieldLabel={employeeFieldLabel}
                      isEnglish={isEn}
                      isAdmin={admin}
                      busy={busy}
                      search={employeeSearch || employeeStatusFilter}
                      totalCount={employees.length}
                      toolbarContainer={employees.length ? gridToolsSlot : undefined}
                      onImportRows={importEmployeeRows}
                      onEditRows={saveEmployeeGridEdits}
                      translate={tr}
                      statusLabel={hrStatusLabel}
                      selection={hrGridSelection(hrCurrent, setHrCurrent, hrGridExportRef, isEn)}
                      onOpen={openHrRecord}
                    />
                    <HrListFooter shown={employeeRows.length} loaded={employees.length} cap={1000} isEn={isEn} />
                  </div>
                  {hrPanel}
                </div>
                {admin && editingEmployee && (
                  <div className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr("Personel bilgilerini düzenle", "Edit employee")}
                      mode="edit"
                      busy={busy}
                      saveLabel={tr("Değişiklikleri kaydet", "Save changes")}
                      onCancel={() => setEditingEmployee(null)}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const current = editingEmployee;
                        void submit(
                          () =>
                            request<Employee>(
                              token,
                              `/api/hr/employees/${current.id}`,
                              {
                                method: "PUT",
                                body: JSON.stringify({
                                  personnelCode: current.personnelCode,
                                  fullName: current.fullName,
                                  department: current.department,
                                  jobTitle: current.jobTitle,
                                  employmentCategory:
                                    current.employmentCategory,
                                  workEmail: current.workEmail,
                                  hireDate: current.hireDate,
                                  terminationDate:
                                    current.terminationDate || null,
                                  userId: current.userId,
                                  rowVersion: current.rowVersion,
                                }),
                              },
                            ),
                          tr("Personel güncellendi.", "Employee updated."),
                        );
                        setEditingEmployee(null);
                      }}
>
<p className="hrp-note">
                          {tr(
                            "İşten ayrılış tarihi son aktif gündür; çalışan o gün boyunca aktif kalır, kayıt silinmez.",
                            "The termination date is the last active day; the employee remains active through that date and the record is retained.",
                          )}
</p>
<RecordFormGroup title={tr("Personel Kimliği", "Employee identity")} bodyClassName="rf-identity">
                      <label>
                        {tr("Personel kodu", "Personnel code")}
                        <input
                          value={editingEmployee.personnelCode}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              personnelCode: e.target.value,
                            })
                          }
                          required
                          maxLength={40}
                        />
                      </label>
                      <label>
                        {tr("Ad soyad", "Full name")}
                        <input
                          value={editingEmployee.fullName}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              fullName: e.target.value,
                            })
                          }
                          required
                          maxLength={160}
                        />
                      </label>
                      <label>
                        {tr("Departman", "Department")}
                        <input
                          value={editingEmployee.department || ""}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              department: e.target.value || null,
                            })
                          }
                          maxLength={120}
                        />
                      </label>
                      <label>
                        {tr("Görev", "Job title")}
                        <input
                          value={editingEmployee.jobTitle || ""}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              jobTitle: e.target.value || null,
                            })
                          }
                          maxLength={120}
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("İstihdam", "Employment")} bodyClassName="hrp-grid">
                      <label>
                        {tr(
                          "Çalışan kategorisi (firma tanımlı)",
                          "Employee category (company-defined)",
                        )}
                        <input
                          value={editingEmployee.employmentCategory || ""}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              employmentCategory: e.target.value || null,
                            })
                          }
                          maxLength={80}
                        />
                      </label>
                      <label>
                        {tr("İş e-postası", "Work email")}
                        <input
                          type="email"
                          value={editingEmployee.workEmail || ""}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              workEmail: e.target.value || null,
                            })
                          }
                        />
                      </label>
                      <label>
                        {tr("İşe giriş tarihi", "Hire date")}
                        <input
                          type="date"
                          value={editingEmployee.hireDate}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              hireDate: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {tr(
                          "İşten ayrılış tarihi (boşsa aktif)",
                          "Termination date (blank means active)",
                        )}
                        <input
                          type="date"
                          value={editingEmployee.terminationDate || ""}
                          onChange={(e) =>
                            setEditingEmployee({
                              ...editingEmployee,
                              terminationDate: e.target.value || null,
                            })
                          }
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
                {admin && creatingEmployee && (
                  <dialog
                    ref={employeeDialog}
                    className="hr-panel hr-employee-form hr-employee-dialog hrp-dialog-shell"
                    aria-label={tr("Personel ekle", "Add employee")}
                    onCancel={(event) => {
                      event.preventDefault();
                      if (!busy) setCreatingEmployee(false);
                    }}
                  >
                    <ModuleRecordForm
                      title={tr("Personel ekle", "Add employee")}
                      mode="create"
                      busy={busy}
                      saveLabel={tr("Personel ekle", "Add employee")}
                      onCancel={() => {
                        if (!busy) setCreatingEmployee(false);
                      }}
                      onSaveIntent={(stay) => {
                        stayAfterEmployeeCreate.current = stay;
                      }}
                      onReset={resetEmployeeCreate}
                      error={error}
                      onDismissError={() => setError("")}
                      status={
                        <>
                          <span>
                        {tr(
                          "Temel iş bilgilerini girerek firma personel listesine ekleyin.",
                          "Add an employee to the company directory with their basic work details.",
                        )}
                          </span>
                          {message && (
                            <span className="rf-status-notice">{message}</span>
                          )}
                        </>
                      }
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit(
                          () =>
                            request(token, "/api/hr/employees/", {
                              method: "POST",
                              body: JSON.stringify({
                                personnelCode: code,
                                fullName: name,
                                department: department || null,
                                jobTitle: job || null,
                                employmentCategory: employmentCategory || null,
                                workEmail: email || null,
                                hireDate,
                                terminationDate: null,
                                userId: linkedUserId || null,
                              }),
                            }),
                          tr("Personel kaydedildi.", "Employee saved."),
                        ).then((saved) => {
                          if (saved) {
                            resetEmployeeCreate();
                            if (!stayAfterEmployeeCreate.current)
                              setCreatingEmployee(false);
                          }
                        });
                      }}
>
<RecordFormGroup title={tr("Personel Kimliği", "Employee identity")} bodyClassName="rf-identity">
                      <label>
                        {tr("Personel kodu", "Personnel code")}
                        <input
                          autoFocus
                          value={code}
                          onChange={(e) => setCode(e.target.value)}
                          required
                          maxLength={40}
                        />
                      </label>
                      <label>
                        {tr("Ad soyad", "Full name")}
                        <input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          required
                          maxLength={160}
                        />
                      </label>
                      <label>
                        {tr("Departman", "Department")}
                        <input
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          maxLength={120}
                        />
                      </label>
                      <label>
                        {tr("Görev", "Job title")}
                        <input
                          value={job}
                          onChange={(e) => setJob(e.target.value)}
                          maxLength={120}
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("İstihdam ve Erişim", "Employment and access")} bodyClassName="hrp-grid">
                      <label>
                        {tr(
                          "Çalışan kategorisi (firma tanımlı)",
                          "Employee category (company-defined)",
                        )}
                        <input
                          value={employmentCategory}
                          onChange={(e) =>
                            setEmploymentCategory(e.target.value)
                          }
                          maxLength={80}
                        />
                      </label>
                      <label>
                        {tr("İş e-postası", "Work email")}
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                        />
                      </label>
                      <label>
                        {tr(
                          "Kullanıcı kimliği (isteğe bağlı)",
                          "Linked user ID (optional)",
                        )}
                        <input
                          value={linkedUserId}
                          onChange={(e) => setLinkedUserId(e.target.value)}
                          placeholder="GUID"
                        />
                      </label>
                      <label>
                        {tr("İşe giriş tarihi", "Hire date")}
                        <input
                          type="date"
                          value={hireDate}
                          onChange={(e) => setHireDate(e.target.value)}
                          required
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </dialog>
                )}
              </>
            )}
            {section === "leave" && (
              <div className="hr-side-layout">
                <div className="hr-side-main">
                  <ListToolbar
                    search={leaveSearch}
                    filterReset={hrReset(leaveSearch, leaveStatusFilter, "Requested", setLeaveSearch, setLeaveStatusFilter)}
                    onSearchChange={setLeaveSearch}
                    searchLabel={tr("İzin ara", "Search leave")}
                    searchPlaceholder={tr("Personel, izin türü veya tarih", "Employee, leave type or date")}
                    toolsSlotRef={setGridToolsSlot}
                    onRefresh={refreshList}
                  >
                    <ListChipGroup
                      label={tr("Durum", "Status")}
                      value={leaveStatusFilter}
                      onChange={setLeaveStatusFilter}
                      options={[
                        ...["Requested", "Approved", "Rejected"].map((status) => ({
                          value: status,
                          label: hrStatusLabel(status, isEn),
                          count: leaves.filter((item) => item.status === status).length,
                        })),
                        { value: "", label: tr("Tümü", "All"), count: leaves.length },
                      ]}
                    />
                  </ListToolbar>
                  <div className="hr-panel list-v2-list">
                    <div className="hr-table-wrap">
                      <AdvancedDataGrid
                        className="hr-table hr-leave-table"
                        key={hrGridReset} gridId="hr-leave-requests-v2"
                        {...screenViewGridDefaults(leaveVisibleFields)}
                        hideSearch
                        enableRowSelection={false}
                        toolbarContainer={gridToolsSlot}
                        {...hrGridSelection(hrCurrent, setHrCurrent, hrGridExportRef, isEn)}
                      >
                        <thead>
                          <tr>
                            {leaveVisibleFields.map((field) => (
                              <th
                                key={field.key}
                                className={field.key === "actions" ? "hr-col-actions" : field.key === "requestedDays" ? "hr-col-number" : undefined}
                                style={
                                  field.width
                                    ? { width: field.width, minWidth: field.width }
                                    : undefined
                                }
                              >
                                {leaveFieldLabel(field)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {leaveRows.map((x) => {
                            const person = employeesById.get(x.employeeId);
                            return (
                              <tr key={x.id} {...hrRowProps(x.id, openHrRecord)}>
                                {leaveVisibleFields.map((field) => {
                                  const label = leaveFieldLabel(field);
                                  const style = field.width
                                    ? { width: field.width, minWidth: field.width }
                                    : undefined;
                                  const value =
                                    field.key === "employee" ? (
                                      <>
                                        <b>{person?.fullName ?? x.employee}</b>
                                        {person && (
                                          <small>
                                            {[person.personnelCode, person.department].filter(Boolean).join(" · ")}
                                          </small>
                                        )}
                                      </>
                                    ) : field.key === "leaveType" ? (
                                      leaveTypeLabel(x.leaveType, isEn)
                                    ) : field.key === "startDate" ? (
                                      <span className="hr-nowrap">{formatHrDateRange(x.startDate, x.endDate)}</span>
                                    ) : field.key === "requestedDays" ? (
                                      x.requestedDays.toLocaleString("tr-TR")
                                    ) : field.key === "status" ? (
                                      <HrStatusTag status={x.status} isEn={isEn} />
                                    ) : null;
                                  return (
                                    <td
                                      key={field.key}
                                      className={field.key === "requestedDays" ? "hr-col-number" : undefined}
                                      style={style}
                                      data-label={label}
                                    >
                                      {value}
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                          {!leaveRows.length && (
                            <tr>
                              <td colSpan={leaveVisibleFields.length}>
                                {leaves.length
                                  ? tr("Filtreye uygun izin talebi yok.", "No leave requests match these filters.")
                                  : tr("İzin talebi yok.", "No leave requests.")}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </AdvancedDataGrid>
                    </div>
                    <HrListFooter shown={leaveRows.length} loaded={leaves.length} cap={500} isEn={isEn} />
                  </div>
                </div>
                {hrPanel ?? (
                <aside
                  id="hr-leave-create"
                  className="hr-side-panel"
                  aria-labelledby="hr-leave-create-title"
                >
                  <h2 id="hr-leave-create-title">{tr("İzin talebi", "Leave request")}</h2>
                  {/* Not a RecordForm: the side form saves through the bar's Kaydet (Ctrl+S); the list keeps Yeni primary. */}
                  <FormSaveCommand
                    formRef={leaveForm}
                    primary={false}
                    disabledReason={busy ? tr("Kaydediliyor…", "Saving…") : leaveSaveDisabled ? tr("Önce aktif bir personel ve geçerli bir tarih aralığı seçin", "Choose an active employee and a valid date range first") : undefined}
                  />
                  <form
                    ref={leaveForm}
                    className="hr-side-form"
                    onChange={() => setLeaveDraftDirty(true)}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (leaveSaveDisabled || busy) return;
                      void submit(
                        () =>
                          request(token, "/api/hr/leave-requests/", {
                            method: "POST",
                            body: JSON.stringify({
                              employeeId,
                              leaveType,
                              startDate,
                              endDate,
                              requestedDays: Number(days),
                              note: leaveNote || null,
                            }),
                          }),
                        tr("İzin talebi oluşturuldu.", "Leave request submitted."),
                      ).then((saved) => {
                        if (!saved) return;
                        setLeaveNote("");
                        setDaysTouched(false);
                        setLeaveDraftDirty(false);
                      });
                    }}
                  >
                    <label>
                      {tr("Personel", "Employee")}
                      <SearchableRecordPicker
                        options={activeHrEmployeeOptions}
                        selectedId={employeeId}
                        onSelect={(id) => {
                          setEmployeeId(id);
                          setLeaveDraftDirty(true);
                        }}
                        title={tr("Personel seçin", "Select employee")}
                        placeholder={tr("Personel seçin", "Select employee")}
                        searchPlaceholder={tr("Kod veya adla ara", "Search by code or name")}
                        emptyMessage={tr("Eşleşen aktif personel yok.", "No matching active employees.")}
                        required
                      />
                    </label>
                    <label>
                      {tr("İzin türü", "Leave type")}
                      <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} required>
                        <option value="Annual">{tr("Yıllık", "Annual")}</option>
                        <option value="Health">{tr("Sağlık", "Health")}</option>
                        <option value="Unpaid">{tr("Ücretsiz", "Unpaid")}</option>
                        <option value="Excuse">{tr("Mazeret", "Excuse")}</option>
                        <option value="Other">{tr("Diğer", "Other")}</option>
                      </select>
                    </label>
                    <div className="hr-side-pair">
                      <label>
                        {tr("Başlangıç", "Start date")}
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => updateLeaveRange(e.target.value, endDate)}
                          required
                        />
                      </label>
                      <label>
                        {tr("Bitiş", "End date")}
                        <input
                          type="date"
                          value={endDate}
                          min={startDate || undefined}
                          onChange={(e) => updateLeaveRange(startDate, e.target.value)}
                          required
                        />
                      </label>
                    </div>
                    <p className="hr-side-hint" aria-live="polite">
                      {leaveCalendarDays
                        ? isEn
                          ? `${leaveCalendarDays} calendar days`
                          : `${leaveCalendarDays} takvim günü`
                        : tr("Bitiş başlangıçtan önce olamaz.", "The end date cannot be before the start date.")}
                    </p>
                    <label>
                      {tr("Talep edilen gün", "Requested days")}
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        max={leaveCalendarDays || undefined}
                        value={days}
                        onChange={(e) => {
                          setDays(e.target.value);
                          setDaysTouched(true);
                        }}
                        required
                      />
                    </label>
                    <label>
                      {tr("Not", "Note")}
                      <textarea
                        rows={3}
                        value={leaveNote}
                        onChange={(e) => setLeaveNote(e.target.value)}
                        maxLength={1000}
                        placeholder={tr("İsteğe bağlı", "Optional")}
                      />
                    </label>
                    <button
                      type="submit"
                      className="primary hr-side-submit"
                      disabled={busy || leaveSaveDisabled}
                    >
                      {busy ? tr("Kaydediliyor…", "Saving…") : tr("Talep et", "Submit")}
                      <kbd>Ctrl+S</kbd>
                    </button>
                  </form>
                </aside>
                )}
              </div>
            )}
            {section === "attendance" && (
              <>
                <ListToolbar
                  search={attendanceSearch}
                    filterReset={hrReset(attendanceSearch, attendanceStatusFilter, "", setAttendanceSearch, setAttendanceStatusFilter)}
                  onSearchChange={setAttendanceSearch}
                  searchLabel={tr("Puantaj ara", "Search attendance")}
                  searchPlaceholder={tr("Personel, tarih veya not", "Employee, date or note")}
                  toolsSlotRef={setGridToolsSlot}
                  onRefresh={refreshList}
                >
                  <ListChipGroup
                    label={tr("Durum", "Status")}
                    value={attendanceStatusFilter}
                    onChange={setAttendanceStatusFilter}
                    allowClear
                    hideEmpty
                    options={["PendingApproval", "Approved", "Rejected"].map((status) => ({
                      value: status,
                      label: hrStatusLabel(status, isEn),
                      count: attendance.filter((item) => item.approvalStatus === status).length,
                    }))}
                  />
                </ListToolbar>
                <div className={`sales-list-body hr-list-body${hrPanel ? " has-detail" : ""}`}>
                <div className="hr-panel list-v2-list">
                  <div className="hr-table-wrap">
                    <AdvancedDataGrid className="hr-table" key={hrGridReset} gridId="hr-attendance" {...screenViewGridDefaults(attendanceVisibleFields)} hideSearch toolbarContainer={gridToolsSlot} {...hrGridSelection(hrCurrent, setHrCurrent, hrGridExportRef, isEn)}>
                      <thead>
                        <tr>
                          {attendanceVisibleFields.map((field) => (
                            <th
                              key={field.key}
                              style={
                                field.width
                                  ? {
                                      width: field.width,
                                      minWidth: field.width,
                                    }
                                  : undefined
                              }
                            >
                              {attendanceFieldLabel(field)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                          {attendanceRows.map((x) => (
                          <tr key={x.id} {...hrRowProps(x.id, openHrRecord)}>
                            {attendanceVisibleFields.map((field) => {
                              const label = attendanceFieldLabel(field);
                              const value =
                                field.key === "employee" ? (
                                  x.employee
                                ) : field.key === "workDate" ? (
                                  formatHrDate(x.workDate)
                                ) : field.key === "workedMinutes" ? (
                                  `${Math.floor(x.workedMinutes / 60)}${tr(" sa", " h")} ${x.workedMinutes % 60}${tr(" dk", " min")}`
                                ) : field.key === "overtimeMinutes" ? (
                                  `${Math.floor(x.overtimeMinutes / 60)}${tr(" sa", " h")} ${x.overtimeMinutes % 60}${tr(" dk", " min")}`
                                ) : field.key === "approvalStatus" ? (
                                  <HrStatusTag status={x.approvalStatus} isEn={isEn} />
                                ) : field.key === "note" ? (
                                  x.note || "—"
                                ) : null;
                              return (
                                <td
                                  key={field.key}
                                  style={
                                    field.width
                                      ? {
                                          width: field.width,
                                          minWidth: field.width,
                                        }
                                      : undefined
                                  }
                                  data-label={label}
                                >
                                  {value}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                        {!attendanceRows.length && (
                          <tr>
                            <td
                              colSpan={Math.max(
                                1,
                                attendanceVisibleFields.length,
                              )}
                            >
                              {tr(
                                "Puantaj kaydı yok.",
                                "No attendance records.",
                              )}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </AdvancedDataGrid>
                  </div>
                  <HrListFooter shown={attendanceRows.length} loaded={attendance.length} cap={500} isEn={isEn} />
                </div>
                {hrPanel}
                </div>
                {admin && editingAttendance && (
                  <div className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr("Puantaj düzelt", "Correct attendance")}
                      mode="edit"
                      busy={busy}
                      saveLabel={tr("Düzeltmeyi kaydet", "Save correction")}
                      onCancel={() => setEditingAttendance(null)}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const current = editingAttendance;
                        void submit(
                          () =>
                            request(token, `/api/hr/attendance/${current.id}`, {
                              method: "PUT",
                              body: JSON.stringify({
                                employeeId: current.employeeId,
                                workDate: current.workDate,
                                workedMinutes: current.workedMinutes,
                                overtimeMinutes: current.overtimeMinutes,
                                note: current.note,
                                rowVersion: current.rowVersion,
                              }),
                            }),
                          tr("Puantaj düzeltildi.", "Attendance corrected."),
                        );
                        setEditingAttendance(null);
                      }}
>
<RecordFormGroup title={tr("Puantaj Kaydı", "Attendance record")} bodyClassName="rf-identity hrp-identity-even">
                      <label>
                        {tr("Personel", "Employee")}
                        <input value={editingAttendance.employee} readOnly />
                      </label>
                      <label>
                        {tr("Tarih", "Date")}
                        <input
                          type="date"
                          value={editingAttendance.workDate}
                          onChange={(e) =>
                            setEditingAttendance({
                              ...editingAttendance,
                              workDate: e.target.value,
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {tr("Çalışılan dakika", "Worked minutes")}
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={editingAttendance.workedMinutes}
                          onChange={(e) =>
                            setEditingAttendance({
                              ...editingAttendance,
                              workedMinutes: Number(e.target.value),
                            })
                          }
                          required
                        />
                      </label>
                      <label>
                        {tr("Fazla mesai dakika", "Overtime minutes")}
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={editingAttendance.overtimeMinutes}
                          onChange={(e) =>
                            setEditingAttendance({
                              ...editingAttendance,
                              overtimeMinutes: Number(e.target.value),
                            })
                          }
                          required
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Not", "Note")}>
                      <label className="wide">
                        {tr("Not", "Note")}
                        <input
                          value={editingAttendance.note || ""}
                          onChange={(e) =>
                            setEditingAttendance({
                              ...editingAttendance,
                              note: e.target.value || null,
                            })
                          }
                          maxLength={1000}
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
                {admin && (
                  <div id="hr-attendance-create" className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr("Puantaj gir", "Record attendance")}
                      mode="create"
                      busy={busy}
                      saveDisabled={!employeeId}
                      saveLabel={tr("Kaydet", "Save")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit(
                          () =>
                            request(token, "/api/hr/attendance/", {
                              method: "POST",
                              body: JSON.stringify({
                                employeeId,
                                workDate,
                                workedMinutes: Number(workedMinutes),
                                overtimeMinutes: Number(overtimeMinutes),
                                note: attendanceNote || null,
                              }),
                            }),
                          tr("Puantaj kaydedildi.", "Attendance saved."),
                        );
                      }}
>
<p className="hrp-note">
                      {tr(
                        "Kayıt, istihdam tarihleri içindeki girilmiş günlük dakikalardır; sistem çalışma takvimi veya eksik gün varsaymaz.",
                        "This stores entered daily minutes within employment dates; the system does not infer a work calendar or missing days.",
                      )}
</p>
<RecordFormGroup title={tr("Puantaj Kaydı", "Attendance record")} bodyClassName="rf-identity hrp-identity-even">
                      <label>
                        {tr("Personel", "Employee")}
                        <SearchableRecordPicker
                          options={hrEmployeeOptions}
                          selectedId={employeeId}
                          onSelect={setEmployeeId}
                          title={tr("Personel seçin", "Select employee")}
                          placeholder={tr("Personel seçin", "Select employee")}
                          searchPlaceholder={tr(
                            "Kod veya adla ara",
                            "Search by code or name",
                          )}
                          emptyMessage={tr(
                            "Eşleşen personel yok.",
                            "No matching employees.",
                          )}
                          required
                        />
                      </label>
                      <label>
                        {tr("Tarih", "Date")}
                        <input
                          type="date"
                          value={workDate}
                          onChange={(e) => setWorkDate(e.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {tr("Çalışılan dakika", "Worked minutes")}
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={workedMinutes}
                          onChange={(e) => setWorkedMinutes(e.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {tr("Fazla mesai dakika", "Overtime minutes")}
                        <input
                          type="number"
                          min="0"
                          max="1440"
                          value={overtimeMinutes}
                          onChange={(e) => setOvertimeMinutes(e.target.value)}
                          required
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Not", "Note")}>
                      <label className="wide">
                        {tr("Not", "Note")}
                        <input
                          value={attendanceNote}
                          onChange={(e) => setAttendanceNote(e.target.value)}
                          maxLength={1000}
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
              </>
            )}
            {section === "report" && admin && (
              <HrPeriodReport
                tr={tr}
                isEn={isEn}
                from={reportFrom}
                to={reportTo}
                onFromChange={setReportFrom}
                onToChange={setReportTo}
                onRun={runReport}
                busy={busy}
                summary={summary}
                paramsOpen={reportParamsOpen}
                onParamsOpenChange={setReportParamsOpen}
                statusLabel={(status) => hrStatusLabel(status, isEn)}
                formatDate={formatHrDate}
              />
            )}
            {section === "compensation" && (
              <>
                {!compensationAccess.view && compensationAccess.change && (
                  <div className="hr-policy-note">
                    {tr(
                      "Ücret kayıtları ve çalışan listesi gizli kalır. Değişiklik talebi için yetkili kaynaktan bilinen personel GUID değerini girin.",
                      "Salary records and the employee list remain hidden. Enter the employee GUID from an authorized source to request a change.",
                    )}
                  </div>
                )}
                {compensationAccess.view && (
                  <>
                  <ListToolbar
                    search={compensationSearch}
                    filterReset={hrReset(compensationSearch, compensationStatusFilter, "", setCompensationSearch, setCompensationStatusFilter)}
                    onSearchChange={setCompensationSearch}
                    searchLabel={tr("Ücret kaydı ara", "Search compensation")}
                    searchPlaceholder={tr("Personel, para birimi veya durum", "Employee, currency or status")}
                    toolsSlotRef={setGridToolsSlot}
                    onRefresh={refreshList}
                  >
                    <ListChipGroup
                      label={tr("Durum", "Status")}
                      value={compensationStatusFilter}
                      onChange={setCompensationStatusFilter}
                      allowClear
                      hideEmpty
                      options={["PendingApproval", "Approved", "Rejected"].map((status) => ({
                        value: status,
                        label: hrStatusLabel(status, isEn),
                        count: compensations.filter((item) => item.status === status).length,
                      }))}
                    />
                  </ListToolbar>
                  <div className={`sales-list-body hr-list-body${hrPanel ? " has-detail" : ""}`}>
                  <div className="hr-panel list-v2-list">
                    <p className="hr-footnote">
                      {tr(
                        "Yalnız onaylı kayıtlar yürürlüğe girer. Yeni tutar değişiklikleri ikinci yetkili onayı bekler.",
                        "Only approved records take effect. New compensation changes require a second authorized approver.",
                      )}
                    </p>
                    <div className="hr-table-wrap">
                      <AdvancedDataGrid
                        className="hr-table"
                        key={hrGridReset} gridId="hr-compensation-records"
                        {...screenViewGridDefaults(compensationVisibleFields)}
                        hideSearch
                        toolbarContainer={gridToolsSlot}
                        {...hrGridSelection(hrCurrent, setHrCurrent, hrGridExportRef, isEn)}
                      >
                        <thead>
                          <tr>
                            {compensationVisibleFields.map((field) => (
                              <th
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {hrScreenFieldLabel(
                                  hrCompensationDefaultFields,
                                  field,
                                  isEn,
                                )}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {compensationRows.map((x) => (
                            <tr key={x.id} {...hrRowProps(x.id, openHrRecord)}>
                              {compensationVisibleFields.map((field) => (
                              <td
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {field.key === "employee" ? (
                                  x.employee
                                ) : field.key === "targetKind" ? (
                                  x.targetKind === "Gross"
                                    ? tr("Brüt", "Gross")
                                    : tr("Net", "Net")
                                ) : field.key === "amount" ? (
                                  x.amount.toLocaleString(
                                    isEn ? "en-US" : "tr-TR",
                                    {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 4,
                                    },
                                  )
                                ) : field.key === "currencyCode" ? (
                                  x.currencyCode
                                ) : field.key === "payBasisCode" ? (
                                  x.payBasisCode
                                ) : field.key === "effectiveFrom" ? (
                                  <>
                                    {formatHrDate(x.effectiveFrom)} · v{x.version}
                                  </>
                                ) : field.key === "status" ? (
                                  <HrStatusTag status={x.status} isEn={isEn} />
                                ) : null}
                              </td>
                              ))}
                            </tr>
                          ))}
                          {!compensationRows.length && (
                            <tr>
                              <td
                                colSpan={Math.max(
                                  1,
                                  compensationVisibleFields.length,
                                )}
                              >
                                {tr(
                                  "Ücret kaydı yok.",
                                  "No compensation records.",
                                )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </AdvancedDataGrid>
                    </div>
                    <HrListFooter shown={compensationRows.length} loaded={compensations.length} cap={500} isEn={isEn} />
                  </div>
                  {hrPanel}
                  </div>
                  </>
                )}
                {compensationAccess.change && (
                  <div className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr(
                        "Ücret değişikliği talebi",
                        "Request compensation change",
                      )}
                      mode="create"
                      busy={busy}
                      saveDisabled={!compensationEmployeeId}
                      saveLabel={tr("Onaya gönder", "Submit for approval")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit(
                          () =>
                            request(token, "/api/hr/payroll/compensation/", {
                              method: "POST",
                              body: JSON.stringify({
                                employeeId: compensationEmployeeId,
                                targetKind: compensationTarget,
                                amount: Number(compensationAmount),
                                currencyCode: compensationCurrency,
                                payBasisCode: compensationPayBasis,
                                effectiveFrom: compensationEffectiveFrom,
                              }),
                            }),
                          tr(
                            "Ücret değişikliği onaya gönderildi.",
                            "Compensation change submitted for approval.",
                          ),
                        );
                      }}
>
<p className="hrp-note">
                      {tr(
                        "Tutar, para birimi ve firma tanımlı ödeme esası girilir. Kayıt ikinci yetkili onayına kadar etkin değildir.",
                        "Enter the amount, currency, and employer-defined pay basis. The record is inactive until a second authorized user approves it.",
                      )}
</p>
<RecordFormGroup title={tr("Ücret Değişikliği", "Compensation change")} bodyClassName="rf-identity hrp-identity-even">
                      {compensationEmployees.length > 0 ? (
                        <label>
                          {tr("Personel", "Employee")}
                          <SearchableRecordPicker
                            options={compensationEmployees.map((x) => ({
                              id: x.id,
                              label: `${x.personnelCode} · ${x.fullName}`,
                            }))}
                            selectedId={compensationEmployeeId}
                            onSelect={setCompensationEmployeeId}
                            title={tr("Personel seçin", "Select employee")}
                            placeholder={tr(
                              "Personel seçin",
                              "Select employee",
                            )}
                            searchPlaceholder={tr(
                              "Kod veya adla ara",
                              "Search by code or name",
                            )}
                            emptyMessage={tr(
                              "Eşleşen personel yok.",
                              "No matching employees.",
                            )}
                            required
                          />
                        </label>
                      ) : (
                        <label>
                          {tr("Personel kimliği (GUID)", "Employee ID (GUID)")}
                          <input
                            value={compensationEmployeeId}
                            onChange={(e) =>
                              setCompensationEmployeeId(e.target.value)
                            }
                            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                            maxLength={36}
                            required
                          />
                        </label>
                      )}
                      <label>
                        {tr("Hedef türü", "Target kind")}
                        <select
                          value={compensationTarget}
                          onChange={(e) =>
                            setCompensationTarget(
                              e.target.value as "Gross" | "Net",
                            )
                          }
                        >
                          <option value="Gross">{tr("Brüt", "Gross")}</option>
                          <option value="Net">{tr("Net", "Net")}</option>
                        </select>
                      </label>
                      <label>
                        {tr("Tutar", "Amount")}
                        <input
                          type="number"
                          min="0.0001"
                          max="99999999999999.9999"
                          step="0.0001"
                          value={compensationAmount}
                          onChange={(e) =>
                            setCompensationAmount(e.target.value)
                          }
                          required
                        />
                      </label>
                      <label>
                        {tr("Para birimi", "Currency code")}
                        <input
                          value={compensationCurrency}
                          onChange={(e) =>
                            setCompensationCurrency(
                              e.target.value.toUpperCase(),
                            )
                          }
                          pattern="[A-Z]{3}"
                          maxLength={3}
                          required
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Ödeme Esası ve Yürürlük", "Pay basis and effective date")} bodyClassName="hrp-grid">
                      <label>
                        {tr("Ödeme esası kodu", "Pay basis code")}
                        <input
                          value={compensationPayBasis}
                          onChange={(e) =>
                            setCompensationPayBasis(e.target.value)
                          }
                          placeholder={tr("Örn. monthly", "e.g. monthly")}
                          maxLength={40}
                          required
                        />
                      </label>
                      <label>
                        {tr("Yürürlük başlangıcı", "Effective from")}
                        <input
                          type="date"
                          value={compensationEffectiveFrom}
                          onChange={(e) =>
                            setCompensationEffectiveFrom(e.target.value)
                          }
                          required
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
                {compensationAccess.change && (
                  <div className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr(
                        "Önceki işveren / matrah beyanı",
                        "Prior-employer / tax-base declaration",
                      )}
                      mode="create"
                      busy={busy}
                      saveDisabled={!priorBaseEmployeeId}
                      saveLabel={tr("Onaya gönder", "Submit for approval")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        let entries: unknown;
                        try {
                          entries = JSON.parse(priorBaseEntries);
                        } catch {
                          setError(
                            tr(
                              "Matrah kalemleri geçerli JSON olmalıdır.",
                              "Base entries must be valid JSON.",
                            ),
                          );
                          return;
                        }
                        void submit(
                          () =>
                            request(
                              token,
                              "/api/hr/payroll/compensation/prior-employer-tax-bases",
                              {
                                method: "POST",
                                body: JSON.stringify({
                                  employeeId: priorBaseEmployeeId,
                                  taxYear: Number(priorBaseTaxYear),
                                  declarationKind: priorBaseKind,
                                  baseEntries: entries,
                                  evidenceReference: priorBaseEvidence,
                                }),
                              },
                            ),
                          tr(
                            "Beyan ikinci yetkili onayına gönderildi.",
                            "Declaration submitted for second approval.",
                          ),
                        );
                      }}
>
<p className="hrp-note">
                      {tr(
                        "Beyan çalışan ve vergi yılı için kaydedilir; tutarı oluşturan matrah kodu, açıklama ve birim firma/mali müşavir tarafından tanımlanır. Belge referansı zorunludur. Bu kayıt tek başına yasal sınıflama veya bordro hesabı yapmaz.",
                        "The declaration is recorded per employee and tax year. Base codes, labels, and units are employer/CPA-defined. An evidence reference is required. This record does not determine statutory classification or calculate payroll.",
                      )}
</p>
<RecordFormGroup title={tr("Beyan", "Declaration")} bodyClassName="rf-identity hrp-identity-even">
                      {compensationEmployees.length > 0 ? (
                        <label>
                          {tr("Personel", "Employee")}
                          <SearchableRecordPicker
                            options={compensationEmployees.map((x) => ({
                              id: x.id,
                              label: `${x.personnelCode} · ${x.fullName}`,
                            }))}
                            selectedId={priorBaseEmployeeId}
                            onSelect={setPriorBaseEmployeeId}
                            title={tr("Personel seçin", "Select employee")}
                            placeholder={tr("Seçin", "Select")}
                            searchPlaceholder={tr(
                              "Kod veya adla ara",
                              "Search by code or name",
                            )}
                            emptyMessage={tr(
                              "Eşleşen personel yok.",
                              "No matching employees.",
                            )}
                            required
                          />
                        </label>
                      ) : (
                        <label>
                          {tr("Personel kimliği (GUID)", "Employee ID (GUID)")}
                          <input
                            value={priorBaseEmployeeId}
                            onChange={(e) =>
                              setPriorBaseEmployeeId(e.target.value)
                            }
                            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
                            maxLength={36}
                            required
                          />
                        </label>
                      )}
                      <label>
                        {tr("Vergi yılı", "Tax year")}
                        <input
                          type="number"
                          min="2000"
                          max="2100"
                          value={priorBaseTaxYear}
                          onChange={(e) => setPriorBaseTaxYear(e.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {tr("Beyan", "Declaration")}
                        <select
                          value={priorBaseKind}
                          onChange={(e) => {
                            const next = e.target.value as typeof priorBaseKind;
                            setPriorBaseKind(next);
                            if (next === "NoPriorEmployer")
                              setPriorBaseEntries("[]");
                          }}
                        >
                          <option value="NoPriorEmployer">
                            {tr("Önceki işveren yok", "No prior employer")}
                          </option>
                          <option value="HasPriorEmployer">
                            {tr(
                              "Önceki işveren/matrah var",
                              "Prior employer/tax base exists",
                            )}
                          </option>
                        </select>
                      </label>
                      <label>
                        {tr(
                          "Beyan veya belge referansı",
                          "Declaration or evidence reference",
                        )}
                        <input
                          value={priorBaseEvidence}
                          onChange={(e) => setPriorBaseEvidence(e.target.value)}
                          maxLength={300}
                          required
                          placeholder={tr(
                            "Belge numarası veya güvenli kasa referansı",
                            "Document number or secure vault reference",
                          )}
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Matrah Kalemleri", "Tax-base entries")}>
                      <label className="wide">
                        {tr("Matrah kalemleri JSON", "Tax-base entries JSON")}
                        <textarea
                          value={priorBaseEntries}
                          onChange={(e) => setPriorBaseEntries(e.target.value)}
                          rows={3}
                          required
                          disabled={priorBaseKind === "NoPriorEmployer"}
                          placeholder='[{"code":"employer-approved-code","label":"Employer-defined label","amount":0,"unit":"TRY"}]'
                        />
                      </label>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
                {compensationAccess.view && (
                  <div className="hr-panel">
                    <h3>
                      {tr(
                        "Önceki işveren beyanları",
                        "Prior-employer declarations",
                      )}
                    </h3>
                    <div className="hr-table-wrap">
                      <AdvancedDataGrid
                        className="hr-table"
                        gridId="hr-tax-declarations"
                        {...screenViewGridDefaults(taxDeclarationVisibleFields)}
                      >
                        <thead>
                          <tr>
                            {taxDeclarationVisibleFields.map((field) => (
                              <th
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {hrScreenFieldLabel(
                                  hrTaxDeclarationDefaultFields,
                                  field,
                                  isEn,
                                )}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {priorBases.map((x) => (
                            <tr key={x.id}>
                              {taxDeclarationVisibleFields.map((field) => (
                              <td
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {field.key === "employee" ? (
                                  x.employee
                                ) : field.key === "taxYear" ? (
                                  <>
                                    {x.taxYear} · v{x.version}
                                  </>
                                ) : field.key === "declarationKind" ? (
                                  x.declarationKind === "HasPriorEmployer"
                                    ? tr(
                                        "Önceki işveren var",
                                        "Prior employer exists",
                                      )
                                    : tr(
                                        "Önceki işveren yok",
                                        "No prior employer",
                                      )
                                ) : field.key === "baseEntries" ? (
                                  <details>
                                    <summary>{tr("Görüntüle", "View")}</summary>
                                    <pre>
                                      {JSON.stringify(
                                        JSON.parse(x.baseEntriesJson),
                                        null,
                                        2,
                                      )}
                                    </pre>
                                  </details>
                                ) : field.key === "evidenceReference" ? (
                                  x.evidenceReference
                                ) : field.key === "status" ? (
                                  <HrStatusTag status={x.status} isEn={isEn} />
                                ) : field.key === "actions" ? (
                                compensationAccess.approve && x.canApprove && (
                                  <div className="hr-actions">
                                    <button
                                      className="secondary"
                                      disabled={busy}
                                      onClick={() =>
                                        void submit(
                                          () =>
                                            request(
                                              token,
                                              `/api/hr/payroll/compensation/prior-employer-tax-bases/${x.id}/approve`,
                                              {
                                                method: "POST",
                                                body: JSON.stringify({
                                                  rowVersion: x.rowVersion,
                                                }),
                                              },
                                            ),
                                          tr(
                                            "Beyan onaylandı.",
                                            "Declaration approved.",
                                          ),
                                        )
                                      }
                                    >
                                      <Check size={15} />
                                      {tr("Onayla", "Approve")}
                                    </button>
                                    <button
                                      className="secondary"
                                      disabled={busy}
                                      onClick={() =>
                                        void submit(
                                          () =>
                                            request(
                                              token,
                                              `/api/hr/payroll/compensation/prior-employer-tax-bases/${x.id}/reject`,
                                              {
                                                method: "POST",
                                                body: JSON.stringify({
                                                  rowVersion: x.rowVersion,
                                                }),
                                              },
                                            ),
                                          tr(
                                            "Beyan reddedildi.",
                                            "Declaration rejected.",
                                          ),
                                        )
                                      }
                                    >
                                      {tr("Reddet", "Reject")}
                                    </button>
                                  </div>
                                )
                                ) : null}
                              </td>
                              ))}
                            </tr>
                          ))}
                          {!priorBases.length && (
                            <tr>
                              <td
                                colSpan={Math.max(
                                  1,
                                  taxDeclarationVisibleFields.length,
                                )}
                              >
                                {tr("Beyan yok.", "No declarations.")}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </AdvancedDataGrid>
                    </div>
                  </div>
                )}
                {!compensationAccess.view && compensationAccess.approve && (
                  <div className="hr-policy-note">
                    {tr(
                      "Onay taleplerini görüntülemek için ayrıca Ücretleri görüntüle yetkisi gerekir.",
                      "Approvers also need the View compensation permission to see pending requests.",
                    )}
                  </div>
                )}
              </>
            )}
            {section === "runs" && (
              <>
                {compensationAccess.change && compensationAccess.view && (
                  <div className="hr-panel hrp-form-panel">
                    <ModuleRecordForm
                      title={tr(
                        "Bloke bordro taslağı oluştur",
                        "Create blocked payroll draft",
                      )}
                      mode="create"
                      busy={busy}
                      saveDisabled={runEmployeeIds.length === 0}
                      saveLabel={tr("Bloke taslak oluştur", "Create blocked draft")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submit(
                          () =>
                            request<PayrollRun>(
                              token,
                              "/api/hr/payroll/runs/",
                              {
                                method: "POST",
                                body: JSON.stringify({
                                  periodKind: runPeriodKind,
                                  periodStart: runPeriodStart,
                                  periodEnd: runPeriodEnd,
                                  profileCode: "TR-4A-PRIVATE",
                                  employeeIds: runEmployeeIds,
                                }),
                              },
                            ),
                          tr(
                            "Bloke bordro taslağı oluşturuldu.",
                            "Blocked payroll draft created.",
                          ),
                        );
                      }}
>
<p className="hrp-note">
                      {tr(
                        "Seçilen personel ve dönem için ücret, puantaj, izin ve onaylı kural sürümleri değişmez snapshot olarak kaydedilir. Formül önizlemesi ve iç inceleme taslağı saklanabilir; bordro tahakkuku oluşturulmaz.",
                        "Compensation, attendance, leave, and approved rule versions are saved as an immutable snapshot. Formula preview and internal review draft can be saved; no payroll accrual is created.",
                      )}
</p>
<RecordFormGroup title={tr("Bordro Dönemi", "Payroll period")} bodyClassName="rf-identity hrp-identity-even">
                      <label>
                        {tr("Dönem türü", "Period type")}
                        <select
                          value={runPeriodKind}
                          onChange={(e) => {
                            const next = e.target.value as
                              | "CalendarMonth"
                              | "EmployerDefined";
                            setRunPeriodKind(next);
                            if (next === "CalendarMonth") {
                              const monthValue = runPeriodStart.slice(0, 7);
                              const [year, month] = monthValue
                                .split("-")
                                .map(Number);
                              setRunPeriodStart(`${monthValue}-01`);
                              setRunPeriodEnd(
                                `${monthValue}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`,
                              );
                            }
                          }}
                        >
                          <option value="CalendarMonth">
                            {tr("Takvim ayı", "Calendar month")}
                          </option>
                          <option value="EmployerDefined">
                            {tr(
                              "Firma dönemi (iç taslak)",
                              "Employer period (internal draft)",
                            )}
                          </option>
                        </select>
                      </label>
                      {runPeriodKind === "CalendarMonth" ? (
                        <label>
                          {tr("Ay", "Month")}
                          <input
                            type="month"
                            value={runPeriodStart.slice(0, 7)}
                            onChange={(e) => {
                              const [year, month] = e.target.value
                                .split("-")
                                .map(Number);
                              if (!year || !month) return;
                              setRunPeriodStart(`${e.target.value}-01`);
                              setRunPeriodEnd(
                                `${e.target.value}-${String(new Date(year, month, 0).getDate()).padStart(2, "0")}`,
                              );
                            }}
                            required
                          />
                        </label>
                      ) : (
                        <>
                          <label>
                            {tr("Dönem başlangıcı", "Period start")}
                            <input
                              type="date"
                              value={runPeriodStart}
                              onChange={(e) =>
                                setRunPeriodStart(e.target.value)
                              }
                              required
                            />
                          </label>
                          <label>
                            {tr("Dönem bitişi", "Period end")}
                            <input
                              type="date"
                              value={runPeriodEnd}
                              onChange={(e) => setRunPeriodEnd(e.target.value)}
                              required
                            />
                          </label>
                        </>
                      )}
</RecordFormGroup>
<RecordFormGroup title={tr("Bordro Personeli", "Payroll employees")}>
                      <label className="wide">
                        {tr("Personeller", "Employees")}
                        <div className="hr-employee-multi-picker">
                          <input
                            type="search"
                            value={runEmployeeSearch}
                            onChange={(e) =>
                              setRunEmployeeSearch(e.target.value)
                            }
                            placeholder={tr(
                              "Personel kodu veya adıyla ara",
                              "Search employee code or name",
                            )}
                            aria-label={tr(
                              "Bordro personeli ara",
                              "Search payroll employees",
                            )}
                          />
                          <select
                            multiple
                            size={Math.min(
                              8,
                              Math.max(3, runEmployeeOptionRows.length),
                            )}
                            value={runEmployeeIds}
                            onChange={(e) =>
                              setRunEmployeeIds(
                                Array.from(
                                  e.target.selectedOptions,
                                  (option) => option.value,
                                ),
                              )
                            }
                            aria-label={tr(
                              "Bordroya dahil edilecek personeller",
                              "Employees included in payroll",
                            )}
                          >
                            {runEmployeeOptionRows.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.personnelCode} · {x.fullName}
                              </option>
                            ))}
                          </select>
                          <small>
                            {tr(
                              `${runEmployeeIds.length} seçili · en fazla 50 eşleşme gösteriliyor; daha fazla personel için aramayı daraltın.`,
                              `${runEmployeeIds.length} selected · showing up to 50 matches; narrow the search for more employees.`,
                            )}
                          </small>
                        </div>
                      </label>
                      <div className="wide hr-policy-note">
                        {tr(
                          "Özel sektör 4/a başlangıç profili. Firma dönemi yalnızca iç taslaktır; resmî beyan dönemi ayrıca onaylı yasal dönem kuralını izler.",
                          "Initial private-sector 4/a profile. Employer periods are internal drafts; official declarations follow a separately approved legal period rule.",
                        )}
                      </div>
</RecordFormGroup>
</ModuleRecordForm>
                  </div>
                )}
                {compensationAccess.view && (
                  <>
                  <ListToolbar
                    search={payrollRunSearch}
                    onSearchChange={setPayrollRunSearch}
                    searchLabel={tr("Taslak ara", "Search drafts")}
                    searchPlaceholder={tr("Dönem veya profil", "Period or profile")}
                    toolsSlotRef={setGridToolsSlot}
                    onRefresh={refreshList}
                  />
                  <div className="hr-panel list-v2-list">
                    <div className="hr-table-wrap">
                      <AdvancedDataGrid
                        className="hr-table"
                        gridId="hr-payroll-drafts"
                        {...screenViewGridDefaults(payrollDraftGridFields)}
                        {...hrGridSelection(hrCurrent, setHrCurrent, hrGridExportRef, isEn)}
                        aria-label={tr("Bordro taslağı kayıtları", "Payroll draft records")}
                        hideSearch
                        toolbarContainer={gridToolsSlot}
                      >
                        <thead>
                          <tr>
                            {payrollDraftGridFields.map((field) => (
                              <th
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {hrScreenFieldLabel(
                                  hrPayrollDraftDefaultFields,
                                  field,
                                  isEn,
                                )}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {payrollRunRows.map((run) => {
                            let blockers: string[] = [];
                            try {
                              blockers = JSON.parse(run.blockersJson);
                            } catch {}
                            return (
                              <tr key={run.id} {...hrRowProps(run.id, openHrRecord)}>
                                {payrollDraftGridFields.map((field) => (
                                <td
                                  key={field.key}
                                  style={hrScreenFieldStyle(field)}
                                >
                                  {field.key === "period" ? (
                                  <>
                                  {formatHrDate(run.periodStart)} – {formatHrDate(run.periodEnd)}
                                  <br />
                                  <small>
                                    {run.periodKind === "EmployerDefined"
                                      ? tr("Firma dönemi", "Employer period")
                                      : tr("Takvim ayı", "Calendar month")}
                                  </small>
                                  </>
                                  ) : field.key === "profileCode" ? (
                                    run.profileCode
                                  ) : field.key === "employeeCount" ? (
                                    run.employeeCount
                                  ) : field.key === "status" ? (
                                  <span className="hr-status">
                                    {tr("Bloke", "Blocked")}
                                  </span>
                                  ) : field.key === "blockers" ? (
                                  blockers.map((x) => (
                                    <div key={x}>
                                      {payrollBlockerLabel(x, isEn, employees)}
                                    </div>
                                  ))
                                  ) : field.key === "snapshotSha256" ? (
                                  <code>
                                    {run.snapshotSha256.slice(0, 16)}…
                                  </code>
                                  ) : field.key === "createdAt" ? (
                                  new Date(run.createdAt).toLocaleString(
                                    isEn ? "en-US" : "tr-TR",
                                  )
                                  ) : null}
                                </td>
                                ))}
                              </tr>
                            );
                          })}
                          {!payrollRunRows.length && (
                            <tr>
                              <td
                                colSpan={Math.max(
                                  1,
                                  payrollDraftGridFields.length,
                                )}
                              >
                                {tr(
                                  "Henüz bordro taslağı yok.",
                                  "No payroll drafts yet.",
                                )}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </AdvancedDataGrid>
                    </div>
                    <HrListFooter shown={payrollRunRows.length} loaded={payrollRuns.length} cap={100} isEn={isEn} />
                    {selectedRunSnapshot && (
                      <div className="hr-panel">
                        <h3>
                          {tr(
                            "Değişmez bordro girdileri",
                            "Immutable payroll inputs",
                          )}
                        </h3>
                        <p className="hr-footnote">
                          {formatHrDate(selectedRunSnapshot.periodStart)} –{" "}
                          {formatHrDate(selectedRunSnapshot.periodEnd)} · SHA-256:{" "}
                          {selectedRunSnapshot.snapshotSha256}
                        </p>
                        <pre
                          style={{
                            maxHeight: 480,
                            overflow: "auto",
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {formatPayrollSnapshot(
                            selectedRunSnapshot.snapshotJson,
                          )}
                        </pre>
                      </div>
                    )}
                    {selectedRunCalculations.length > 0 && (
                      <div className="hr-panel">
                        <h3>
                          {tr(
                            "Saklanan iç formül taslakları",
                            "Saved internal formula drafts",
                          )}
                        </h3>
                        <p className="hr-policy-note">
                          {tr(
                            "Onay durumu yalnızca iç formül taslağı incelemesini gösterir; bordro tahakkuku veya resmi beyan anlamına gelmez.",
                            "Approval status records internal formula draft review only; it does not mean payroll accrual or official filing.",
                          )}
                        </p>
                        {selectedRunCalculations.map((item) => (
                          <div key={item.id}>
                            <p>
                              v{item.version} ·{" "}
                              {hrStatusLabel(item.status, isEn)} · SHA-256:{" "}
                              <code>{item.resultSha256}</code>
                            </p>
                            {item.status === "PendingApproval" &&
                              compensationAccess.approve && (
                                <>
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void approvePayrollRunCalculation(
                                        item.runId,
                                        item.id,
                                      )
                                    }
                                  >
                                    <Check size={15} />
                                    {tr(
                                      "İkinci yetkili onayı",
                                      "Approve as second reviewer",
                                    )}
                                  </button>
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void rejectPayrollRunCalculation(
                                        item.runId,
                                        item.id,
                                      )
                                    }
                                  >
                                    {tr("Reddet", "Reject")}
                                  </button>
                                </>
                              )}
                            {item.status === "Approved" &&
                              compensationAccess.approve && (
                                <button
                                  className="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void finalizePayrollRunCalculation(
                                      item.runId,
                                      item.id,
                                    )
                                  }
                                >
                                  {tr(
                                    "Kesinleştir (iç sonuç)",
                                    "Finalize (internal result)",
                                  )}
                                </button>
                              )}
                            {item.status === "Finalized" && (
                              <>
                                <button
                                  className="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void downloadInternalPayslips(
                                      item.runId,
                                      item.id,
                                    )
                                  }
                                >
                                  Bordro pusulalarını indir
                                </button>
                                <button
                                  className="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void downloadPayrollManualPackage(
                                      item.runId,
                                      item.id,
                                    )
                                  }
                                >
                                  <Download size={15} />
                                  {tr(
                                    "Manuel paketi indir",
                                    "Download manual package",
                                  )}
                                </button>
                                <button
                                  className="secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    void downloadPayrollVoucherDraft(
                                      item.runId,
                                      item.id,
                                    )
                                  }
                                >
                                  {tr(
                                    "Yevmiye taslağı indir",
                                    "Download voucher draft",
                                  )}
                                </button>
                                {admin && (
                                  <button
                                    className="primary"
                                    disabled={busy}
                                    onClick={() =>
                                      void postPayrollVoucher(
                                        item.runId,
                                        item.id,
                                      )
                                    }
                                  >
                                    {tr("Yevmiyeye kaydet", "Post to ledger")}
                                  </button>
                                )}
                                {admin && (
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void reversePayrollVoucher(
                                        item.runId,
                                        item.id,
                                      )
                                    }
                                  >
                                    {tr(
                                      "Yevmiyeyi ters çevir",
                                      "Reverse voucher",
                                    )}
                                  </button>
                                )}
                                {compensationAccess.approve && (
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void openPayroll1003AEditor(item)
                                    }
                                  >
                                    {tr(
                                      "1003A XML verilerini gir",
                                      "Enter 1003A XML data",
                                    )}
                                  </button>
                                )}
                                {compensationAccess.change && (
                                  <button
                                    className="secondary"
                                    disabled={busy}
                                    onClick={() =>
                                      void createPayrollCorrection(item.runId)
                                    }
                                  >
                                    {tr(
                                      "Düzeltme taslağı oluştur",
                                      "Create correction draft",
                                    )}
                                  </button>
                                )}
                              </>
                            )}
                            <pre
                              style={{
                                maxHeight: 360,
                                overflow: "auto",
                                whiteSpace: "pre-wrap",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {item.resultJson}
                            </pre>
                          </div>
                        ))}
                      </div>
                    )}
                    {payroll1003ATarget && (
                      <div className="hr-panel">
                        <h3>
                          {tr("1003A GİB XML verileri", "1003A GIB XML data")}
                        </h3>
                        <p className="hr-policy-note">
                          {tr(
                            "Gerçek firma ve çalışan beyan verilerini girin. Sıfırdan oluşan vergi dairesi, VKN ve T.C. kimlik numaraları reddedilir; numaraların gerçekliği, kontrol basamakları veya kurum sicilleri sorgulanmaz. Dönem, SGK belge/kanun/meslek kodları ile yasal matrah ve kesintileri doğrulayın. XML yalnız GİB V133.0 XSD yapısına göre kontrol edilir; bu işlem GİB iş kuralı doğrulaması veya resmî kabul değildir.",
                            "Enter the actual employer and employee declaration data. Tax office, VKN and national ID numbers made entirely of zeros are rejected; the numbers are not verified for authenticity, check digits or registry status. Verify the period, SGK document/law/profession codes and legal tax bases and withholdings. XML is checked against GIB V133.0 XSD structure only; this does not validate GIB business rules or constitute official acceptance.",
                          )}
                        </p>
                        <div className="hr-actions">
                          <button
                            className="secondary"
                            onClick={downloadPayroll1003ATemplate}
                          >
                            {tr(
                              "JSON şablonunu indir",
                              "Download JSON template",
                            )}
                          </button>
                          <button
                            className="secondary"
                            onClick={importPayroll1003ATemplate}
                          >
                            {tr("JSON taslağını yükle", "Load JSON template")}
                          </button>
                        </div>
                        <div className="hr-form" style={{ marginTop: 12 }}>
                          <h4 className="wide">
                            {tr("İşveren bilgileri", "Employer details")}
                          </h4>
                          {[
                            [
                              "taxOfficeCode",
                              "Vergi dairesi kodu",
                              "Tax office code",
                            ],
                            ["taxNumber", "VKN", "Tax number"],
                            [
                              "employerTitle",
                              "İşveren unvanı",
                              "Employer title",
                            ],
                            [
                              "phoneAreaCode",
                              "Telefon alan kodu",
                              "Phone area code",
                            ],
                            ["phoneNumber", "Telefon numarası", "Phone number"],
                            ["branchNumber", "Şube numarası", "Branch number"],
                            [
                              "futureDeclarationFlag",
                              "Gelecek dönem beyanı (1/2)",
                              "Future declaration (1/2)",
                            ],
                          ].map(([key, trLabel, enLabel]) =>
                            declarationField([key], tr(trLabel, enLabel)),
                          )}
                          <h4 className="wide">
                            {tr("Stopaj bildirimi", "Withholding lines")}
                          </h4>
                          {(Array.isArray(declarationDraft.withholdingLines)
                            ? (declarationDraft.withholdingLines as Record<
                                string,
                                unknown
                              >[])
                            : []
                          ).map((_, index) => (
                            <Fragment key={index}>
                              {declarationField(
                                ["withholdingLines", index, "code"],
                                tr(
                                  `Satır ${index + 1} kodu`,
                                  `Line ${index + 1} code`,
                                ),
                              )}
                              {declarationField(
                                ["withholdingLines", index, "grossAmount"],
                                tr(
                                  `Satır ${index + 1} gayrisafi tutarı`,
                                  `Line ${index + 1} gross amount`,
                                ),
                                true,
                              )}
                              {declarationField(
                                ["withholdingLines", index, "withheldAmount"],
                                tr(
                                  `Satır ${index + 1} kesinti tutarı`,
                                  `Line ${index + 1} withholding amount`,
                                ),
                                true,
                              )}
                            </Fragment>
                          ))}
                          <h4 className="wide">
                            {tr(
                              "Çalışan SGK ve vergi satırları",
                              "Employee SGK and tax rows",
                            )}
                          </h4>
                          <p className="hr-footnote wide">
                            {tr(
                              "Kesinleştirilmiş iç sonuç brüt toplamı (referans):",
                              "Finalized internal result gross total (reference):",
                            )}{" "}
                            {expectedDeclarationGross.toLocaleString(
                              isEn ? "en-US" : "tr-TR",
                              {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              },
                            )}{" "}
                            TRY.{" "}
                            {tr(
                              "Her çalışanın ücret ve prim dağılımını gerçek beyan kaydına göre girin.",
                              "Enter each employee’s wage and bonus split from the actual declaration record.",
                            )}
                          </p>
                          <div className="hr-panel wide">
                            <strong>
                              {tr(
                                "Tutar mutabakat\u0131",
                                "Amount reconciliation",
                              )}
                            </strong>
                            <div>
                              {tr(
                                "\u00c7al\u0131\u015fan sat\u0131r br\u00fct toplam\u0131",
                                "Employee row gross total",
                              )}
                              :{" "}
                              {declaredEmployeeGross.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              /{" "}
                              {expectedDeclarationGross.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              TRY ·{" "}
                              <span className="hr-status">
                                {employeeGrossReconciled
                                  ? tr("E\u015fle\u015fti", "Matched")
                                  : tr("E\u015fle\u015fmiyor", "Mismatch")}
                              </span>
                            </div>
                            <div>
                              {tr(
                                "Stopaj gayrisafi toplam\u0131",
                                "Withholding gross total",
                              )}
                              :{" "}
                              {withholdingGross.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              /{" "}
                              {expectedDeclarationGross.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              TRY ·{" "}
                              <span className="hr-status">
                                {withholdingGrossReconciled
                                  ? tr("Matched", "Matched")
                                  : tr("Mismatch", "Mismatch")}
                              </span>
                            </div>
                            <div>
                              {tr(
                                "Stopaj kesintisi / \u00e7al\u0131\u015fan gelir vergisi kesintisi",
                                "Withholding total / employee income tax withheld",
                              )}
                              :{" "}
                              {withholdingTotal.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              /{" "}
                              {employeeWithholdingTotal.toLocaleString(
                                isEn ? "en-US" : "tr-TR",
                                {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                },
                              )}{" "}
                              TRY ·{" "}
                              <span className="hr-status">
                                {withholdingTaxReconciled
                                  ? tr("Matched", "Matched")
                                  : tr("Mismatch", "Mismatch")}
                              </span>
                            </div>
                            {!declarationTotalsReconciled && (
                              <p>
                                {tr(
                                  "XML indirmeden \u00f6nce bu tutarlar\u0131 e\u015fle\u015ftirin.",
                                  "Reconcile these amounts before downloading XML.",
                                )}
                              </p>
                            )}
                          </div>
                          {declarationEmployees.map((employee, index) => (
                            <div
                              className="hr-panel wide"
                              key={String(employee.employeeId ?? index)}
                            >
                              <strong>
                                {declarationEmployeeName(
                                  String(employee.employeeId ?? ""),
                                )}{" "}
                                · {tr("Referans brüt", "Reference gross")}:{" "}
                                {Number(
                                  expectedGrossByEmployee.get(
                                    String(employee.employeeId ?? ""),
                                  ) ?? 0,
                                ).toLocaleString(isEn ? "en-US" : "tr-TR", {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                })}{" "}
                                TRY
                              </strong>
                              <div className="hr-form">
                                {[
                                  [
                                    "documentNature",
                                    "Belge mahiyeti",
                                    "Document nature",
                                    false,
                                  ],
                                  [
                                    "documentType",
                                    "Belge türü",
                                    "Document type",
                                    false,
                                  ],
                                  ["lawCode", "Kanun kodu", "Law code", false],
                                  [
                                    "newUnitCode",
                                    "Yeni ünite kodu",
                                    "New unit code",
                                    false,
                                  ],
                                  [
                                    "oldUnitCode",
                                    "Eski ünite kodu",
                                    "Old unit code",
                                    false,
                                  ],
                                  [
                                    "workplaceSerialNumber",
                                    "İşyeri sıra no",
                                    "Workplace serial no",
                                    false,
                                  ],
                                  [
                                    "provinceCode",
                                    "İl kodu",
                                    "Province code",
                                    false,
                                  ],
                                  [
                                    "subcontractorNumber",
                                    "Aracı sıra no",
                                    "Subcontractor no",
                                    false,
                                  ],
                                  [
                                    "nationalIdentityNumber",
                                    "T.C. kimlik no",
                                    "National ID",
                                    false,
                                  ],
                                  ["firstName", "Ad", "First name", false],
                                  ["lastName", "Soyad", "Last name", false],
                                  [
                                    "premiumDays",
                                    "Prim gün sayısı",
                                    "Premium days",
                                    true,
                                  ],
                                  [
                                    "earnedWage",
                                    "Hak edilen ücret",
                                    "Earned wage",
                                    true,
                                  ],
                                  [
                                    "bonusAndPremium",
                                    "Prim ve ikramiye",
                                    "Bonus and premium",
                                    true,
                                  ],
                                  [
                                    "professionCode",
                                    "Meslek kodu (0000.00)",
                                    "Profession code",
                                    false,
                                  ],
                                  [
                                    "restReportWorkFlag",
                                    "Rapor/çalışma kodu",
                                    "Report/work flag",
                                    false,
                                  ],
                                  [
                                    "accrualReasonCode",
                                    "Tahakkuk nedeni kodu",
                                    "Accrual reason code",
                                    false,
                                  ],
                                  [
                                    "incomeTaxBase",
                                    "Gelir vergisi matrahı",
                                    "Income tax base",
                                    true,
                                  ],
                                  [
                                    "calculatedIncomeTax",
                                    "Hesaplanan gelir vergisi",
                                    "Calculated income tax",
                                    true,
                                  ],
                                  [
                                    "minimumWageIncomeTaxExemption",
                                    "Asgari ücret GV istisnası",
                                    "Minimum wage income tax exemption",
                                    true,
                                  ],
                                  [
                                    "incomeTaxWithheld",
                                    "Kesilen gelir vergisi",
                                    "Income tax withheld",
                                    true,
                                  ],
                                  [
                                    "minimumWageStampTaxExemption",
                                    "Asgari ücret damga vergisi istisnası",
                                    "Minimum wage stamp tax exemption",
                                    true,
                                  ],
                                  [
                                    "stampTaxWithheld",
                                    "Kesilen damga vergisi",
                                    "Stamp tax withheld",
                                    true,
                                  ],
                                ].map(([key, trLabel, enLabel, numeric]) =>
                                  declarationField(
                                    ["employees", index, String(key)],
                                    tr(String(trLabel), String(enLabel)),
                                    Boolean(numeric),
                                  ),
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                        <details className="wide">
                          <summary>
                            {tr(
                              "Gelişmiş: JSON verisini düzenle",
                              "Advanced: edit JSON data",
                            )}
                          </summary>
                          <textarea
                            aria-label={tr(
                              "1003A beyan JSON verisi",
                              "1003A declaration JSON data",
                            )}
                            value={payroll1003AJson}
                            onChange={(event) =>
                              setPayroll1003AJson(event.target.value)
                            }
                            rows={18}
                            style={{
                              width: "100%",
                              fontFamily: "monospace",
                              fontSize: 12,
                            }}
                          />
                        </details>
                        <p className="hr-footnote">
                          {declarationCanGenerate
                            ? tr(
                                "Zorunlu alan biçimleri ve tutar mutabakatları tamam.",
                                "Required field formats and amount reconciliations are complete.",
                              )
                            : tr(
                                "XML indirmek için zorunlu alan biçimlerini ve tutar mutabakatlarını tamamlayın.",
                                "Complete required field formats and amount reconciliations before downloading XML.",
                              )}
                        </p>
                        <div className="hr-actions">
                          <button
                            className="primary"
                            disabled={busy || !declarationCanGenerate}
                            onClick={() => void generatePayroll1003A()}
                          >
                            <Download size={15} />
                            {tr(
                              "Şema doğrulamalı XML indir",
                              "Download schema-validated XML",
                            )}
                          </button>
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() => {
                              setPayroll1003ATarget(null);
                              setPayroll1003AJson("");
                            }}
                          >
                            {tr("Kapat", "Close")}
                          </button>
                        </div>
                      </div>
                    )}
                    {selectedRunPreview && (
                      <div className="hr-panel">
                        <h3>
                          {tr(
                            "Formül ve brüt/net önizlemesi — tahakkuk değildir",
                            "Formula and gross/net preview — not a payroll result",
                          )}
                        </h3>
                        <p className="hr-policy-note">
                          {tr(
                            "Bu, onaylı firma formülleriyle hesaplanan bir brüt/net önizlemesidir; saklanan veya onaylanmış bordro tahakkuku ve resmî beyan sonucu değildir.",
                            "This previews gross/net values from company-approved formulas; it is not a persisted or approved payroll result or an official declaration.",
                          )}
                        </p>
                        <pre
                          style={{
                            maxHeight: 480,
                            overflow: "auto",
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {JSON.stringify(
                            {
                              runId: selectedRunPreview.runId,
                              stage: selectedRunPreview.stage,
                              payrollResultCreated:
                                selectedRunPreview.payrollResultCreated,
                              employees: selectedRunPreview.employees,
                            },
                            null,
                            2,
                          )}
                        </pre>
                      </div>
                    )}
                  </div>
                  </>
                )}
              </>
            )}
            {section === "rules" &&
              (admin ? (
                <>
                  <div className="hr-policy-note">
                    {tr(
                      "Türkiye bordro kural setleri kaynak bağlantısı ve ikinci kişi onayıyla saklanır. Parametreler tür, değer, birim, profil, yürürlük ve kaynak bilgisi taşır. Bordro kalemleri firma özelinde eklenebilir; her kalemde birimle uyumlu formül ve açık vergi, SGK, muhasebe, beyan eşlemesi gerekir. 2026 resmi 4/a oran referansları dokümantasyondadır ancak firma kurallarına otomatik yüklenmez veya onaylanmaz. GİB 1003A/1003B şemaları yapısal doğrulama içindir; beyan iş kuralı doğrulaması ve dosya üretimi bu ekranda yapılmaz.",
                      "Turkish payroll rule sets are stored with source links and second-person approval. Parameters carry type, value, unit, profile, effective dates, and sources. Payroll items are employer-specific; each needs a unit-matched formula and explicit tax, social security, accounting, and declaration mappings. Official 2026 4/a references are documented but are not automatically loaded into or approved as company rules. GIB 1003A/1003B schemas are for structural validation; this screen does not perform declaration business validation or file generation.",
                    )}
                  </div>
                  <HrDefinitionScreen
                    paneLabel={tr("Kural seti kaydı", "Rule set record")}
                    expandListWhenClosed
                    creating={hrCreating}
                    onClose={closeDefinition}
                    emptyText={tr(
                      "Bir kural seti seçin ya da F2 ile kaynaklı taslak oluşturun.",
                      "Select a rule set or create a sourced draft with F2.",
                    )}
                    record={currentRuleSet && (!payrollRuleList || currentRuleSet.id === openedRuleSetId) ? (
                      <HrDefinitionRecord
                        label={tr("Kural seti kaydı", "Rule set record")}
                        code={`v${currentRuleSet.version}`}
                        title={`${tr("Vergi yılı", "Tax year")} ${currentRuleSet.taxYear}`}
                        status={<HrStatusTag status={currentRuleSet.status} isEn={isEn} />}
                        facts={[
                          { label: tr("Geçerlilik", "Effective"), value: <>{formatHrDate(currentRuleSet.effectiveFrom)} – {currentRuleSet.effectiveTo ? formatHrDate(currentRuleSet.effectiveTo) : "…"}</> },
                          { label: tr("Resmî kaynak", "Official source"), value: <a href={currentRuleSet.officialSourceUrl} target="_blank" rel="noreferrer">{currentRuleSet.officialSourceUrl}</a> },
                          { label: tr("Onay", "Approved"), value: currentRuleSet.approvedAt ? new Date(currentRuleSet.approvedAt).toLocaleString(isEn ? "en-US" : "tr-TR") : "—" },
                        ]}
                        data={[{ title: tr("Kural verisi (JSON)", "Rule data (JSON)"), text: currentRuleSet.rulesJson }]}
                        note={definitionNote(currentRuleSet)}
                        onClose={closeDefinition}
                        closeLabel={tr("Kaydı kapat", "Close the record")}
                      />
                    ) : null}
                    list={<NativeListWorkspace embedded className="hr-payroll-rule-list" title={tr("Bordro kural setleri", "Payroll rule sets")}
                      commands={payrollRuleList ? <ActionBarSlot /> : undefined}>
                    <div className="customer-table-wrap tenant-page-data-grid-wrap">
                      <AdvancedDataGrid
                        className="customer-table tenant-page-grid-table"
                        gridId="hr-payroll-rule-sets"
                        {...screenViewGridDefaults(ruleSetGridFields, ({ key }) => payrollRuleSetWidths[key])}
                        {...hrGridSelection(hrCurrent, selectDefinitionRow, hrGridExportRef, isEn)}
                        workspaceSettings
                        retainWorkspaceToolbar={!payrollRuleList}
                        searchContainer={payrollRuleList ? ruleSearchHost : undefined}
                        hideExportCommand={payrollRuleList}
                        onVisibleRowsChange={payrollRuleList ? (keys) => setVisibleRuleCount(keys.length) : undefined}
                        fillColumns
                        clientWorkspaceFooter={{ loading }}
                        aria-label={tr("Kural seti kayıtları", "Rule set records")}
                      >
                        <thead>
                          <tr>
                            {ruleSetGridFields.map((field) => (
                              <th
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                              >
                                {hrScreenFieldLabel(
                                  hrPayrollRuleSetDefaultFields,
                                  field,
                                  isEn,
                                )}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {loadedRuleSets.map((x) => (
                            <tr key={x.id} {...hrRowProps(x.id, openDefinitionRecord)}>
                              {ruleSetGridFields.map((field) => (
                              <td
                                key={field.key}
                                style={hrScreenFieldStyle(field)}
                                data-label={hrScreenFieldLabel(
                                  hrPayrollRuleSetDefaultFields,
                                  field,
                                  isEn,
                                )}
                              >
                                {field.key === "taxYear" ? (
                                  x.taxYear
                                ) : field.key === "effectivePeriod" ? (
                                  <>
                                    {formatHrDate(x.effectiveFrom)} – {x.effectiveTo ? formatHrDate(x.effectiveTo) : "…"}
                                  </>
                                ) : field.key === "version" ? (
                                  <>v{x.version}</>
                                ) : field.key === "approvedAt" ? (
                                  x.approvedAt
                                    ? new Date(x.approvedAt).toLocaleString(
                                        isEn ? "en-US" : "tr-TR",
                                      )
                                    : "—"
                                ) : field.key === "officialSourceUrl" ? (
                                <a
                                  href={x.officialSourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {new URL(x.officialSourceUrl).hostname}
                                </a>
                                ) : field.key === "rules" ? (
                                <details>
                                  <summary>{tr("Görüntüle", "View")}</summary>
                                  <pre
                                    style={{
                                      maxWidth: 240,
                                      overflowX: "auto",
                                      whiteSpace: "pre-wrap",
                                    }}
                                  >
                                    {x.rulesJson}
                                  </pre>
                                </details>
                                ) : field.key === "status" ? (
                                <HrStatusTag status={x.status} isEn={isEn} />
                                ) : null}
                              </td>
                              ))}
                            </tr>
                          ))}
                          {!loading && !loadedRuleSets.length && (
                            <tr>
                              <td
                                className="table-empty"
                                colSpan={Math.max(
                                  1,
                                  ruleSetGridFields.length,
                                )}
                              >{tr(
                                "Henüz kural seti yok. Kaynak bağlantısı ekleyerek bir taslak oluşturun.",
                                "No rule sets yet. Create a draft with a source link.",
                              )}</td>
                            </tr>
                          )}
                        </tbody>
                      </AdvancedDataGrid>
                    </div>
                    </NativeListWorkspace>}
                    createForm={
                    <ModuleRecordForm
                      title={tr("Kaynaklı taslak oluştur", "Create sourced draft")}
                      onCancel={closeDefinition}
                      mode="create"
                      busy={busy}
                      saveLabel={tr("Taslak kaydet", "Save draft")}
                      onSubmit={(e) => {
                        e.preventDefault();
                        let parsed: unknown;
                        try {
                          parsed = JSON.parse(rulesJson);
                        } catch {
                          setError(
                            tr(
                              "Kurallar geçerli JSON olmalıdır.",
                              "Rules must be valid JSON.",
                            ),
                          );
                          return;
                        }
                        void submit(
                          () =>
                            request(token, "/api/hr/payroll/rule-sets/", {
                              method: "POST",
                              body: JSON.stringify({
                                taxYear,
                                effectiveFrom,
                                effectiveTo: effectiveTo || null,
                                officialSourceUrl: source,
                                rules: parsed,
                              }),
                            }),
                          tr("Taslak oluşturuldu.", "Draft created."),
                        );
                      }}
>
<RecordFormGroup title={tr("Kural Seti", "Rule set")} bodyClassName="rf-identity hrp-identity-even">
                      <label>
                        {tr("Vergi yılı", "Tax year")}
                        <input
                          value={taxYear}
                          onChange={(e) => setTaxYear(e.target.value)}
                          pattern="20[0-9]{2}"
                          required
                        />
                      </label>
                      <label>
                        {tr("Geçerlilik başlangıcı", "Effective from")}
                        <input
                          type="date"
                          value={effectiveFrom}
                          onChange={(e) => setEffectiveFrom(e.target.value)}
                          required
                        />
                      </label>
                      <label>
                        {tr("Geçerlilik bitişi", "Effective to")}
                        <input
                          type="date"
                          value={effectiveTo}
                          onChange={(e) => setEffectiveTo(e.target.value)}
                        />
                      </label>
                      <label className="wide">
                        {tr("Kaynak URL (HTTPS)", "Source URL (HTTPS)")}
                        <input
                          type="url"
                          value={source}
                          onChange={(e) => setSource(e.target.value)}
                          placeholder="https://"
                          required
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Kural Verisi", "Rule data")}>
                      <label className="wide">
                        {tr("Kural verisi (JSON)", "Rule data (JSON)")}
                        <textarea
                          rows={5}
                          value={rulesJson}
                          onChange={(e) => setRulesJson(e.target.value)}
                          required
                        />
                      </label>
</RecordFormGroup>
<RecordFormGroup title={tr("1003A profil taslağı ekle", "Add a 1003A profile draft")} bodyClassName="hrp-grid">
<p className="hrp-note hrp-span">
                          {tr(
                            "Bu yardımcı yalnız 1003A/MUHSGK_21 profil kaydını ekler. Gerçek beyan yetkisini ve kaynakları kontrol edin; taslak ikinci yetkili onaylayana kadar etkin değildir.",
                            "This helper adds only the 1003A/MUHSGK_21 profile record. Verify actual filing authority and sources; the draft is inactive until a second authorized user approves it.",
                          )}
                        </p>
                        <label>
                          {tr(
                            "Dönem kuralı referansı",
                            "Period rule reference",
                          )}
                          <input
                            value={declarationPeriodRuleRef}
                            onChange={(event) =>
                              setDeclarationPeriodRuleRef(event.target.value)
                            }
                          />
                        </label>
                        <label>
                          {tr(
                            "Şirket politika belge/referansı",
                            "Employer policy document/reference",
                          )}
                          <input
                            value={declarationEmployerPolicyRef}
                            onChange={(event) =>
                              setDeclarationEmployerPolicyRef(
                                event.target.value,
                              )
                            }
                          />
                        </label>
                        <label>
                          {tr(
                            "Vergi dairesi kodu (6 hane)",
                            "Tax office code (6 digits)",
                          )}
                          <input
                            inputMode="numeric"
                            value={declarationTaxOffice}
                            onChange={(event) =>
                              setDeclarationTaxOffice(event.target.value)
                            }
                            maxLength={6}
                          />
                        </label>
                        <label>
                          {tr("VKN (10 hane)", "Tax number (10 digits)")}
                          <input
                            inputMode="numeric"
                            value={declarationTaxNumber}
                            onChange={(event) =>
                              setDeclarationTaxNumber(event.target.value)
                            }
                            maxLength={10}
                          />
                        </label>
                        <label>
                          {tr("İşveren unvanı", "Employer title")}
                          <input
                            value={declarationEmployerTitle}
                            onChange={(event) =>
                              setDeclarationEmployerTitle(event.target.value)
                            }
                            maxLength={80}
                          />
                        </label>
                        <label>
                          {tr(
                            "Telefon alan kodu (3 hane)",
                            "Phone area code (3 digits)",
                          )}
                          <input
                            inputMode="numeric"
                            value={declarationPhoneArea}
                            onChange={(event) =>
                              setDeclarationPhoneArea(event.target.value)
                            }
                            maxLength={3}
                          />
                        </label>
                        <label>
                          {tr(
                            "Telefon numarası (7 hane)",
                            "Phone number (7 digits)",
                          )}
                          <input
                            inputMode="numeric"
                            value={declarationPhoneNumber}
                            onChange={(event) =>
                              setDeclarationPhoneNumber(event.target.value)
                            }
                            maxLength={7}
                          />
                        </label>
                        <label>
                          {tr("Şube numarası", "Branch number")}
                          <input
                            value={declarationBranchNumber}
                            onChange={(event) =>
                              setDeclarationBranchNumber(event.target.value)
                            }
                            maxLength={10}
                          />
                        </label>
                        <button
                          type="button"
className="secondary hrp-group-action"
                          disabled={busy}
                          onClick={addPayroll1003AProfile}
                        >
                          {tr(
                            "1003A profilini JSON’a ekle",
                            "Add 1003A profile to JSON",
                          )}
                        </button>
</RecordFormGroup>
</ModuleRecordForm>
                    }
                  />
                  <p className="hr-footnote">
                    {tr(
                      "Firma kapsamındaki gerekli parametre ve eşlemeler tamamlanıp ikinci yetkili tarafından onaylanana kadar hesaplama bloke kalır; resmi dosya üretimi, seçilmiş şirket profili ile beyan iş kuralı doğrulaması tamamlanana kadar kapalıdır.",
                      "Payroll calculation remains blocked until the company-specific required rules and mappings are complete and approved; official file generation remains disabled until the company profile and declaration business validation are configured.",
                    )}
                  </p>
                </>
              ) : (
                <div className="hr-panel">
                  {tr(
                    "Bordro kural setlerini yalnız firma yöneticileri yönetebilir.",
                    "Only tenant administrators can manage payroll rule sets.",
                  )}
                </div>
              ))}
            {section === "calendar" && admin && (
              <>
                <div className="hr-def-switch" role="tablist" aria-label={tr("İşyeri ve takvim tanımları", "Workplace and calendar definitions")}>
                  {calendarKinds.map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      role="tab"
                      aria-selected={calendarKind === kind}
                      className={calendarKind === kind ? "active" : ""}
                      onClick={() => changeCalendarKind(kind)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {calendarKind === "assignments" && (
                  <HrDefinitionScreen
                    paneLabel={tr("İşyeri ataması kaydı", "Workplace assignment record")}
                    creating={hrCreating}
                    onClose={closeDefinition}
                    emptyText={tr("Bir atama seçin ya da F2 ile yeni atamayı onaya gönderin.", "Select an assignment or submit a new one with F2.")}
                    record={currentAssignmentRecord}
                    list={<>
                  <div className="hr-panel list-v2-list">
                  <div className="hr-table-wrap">
                    <AdvancedDataGrid className="hr-table" gridId="hr-workplace-assignments" {...screenViewGridDefaults(workplaceAssignmentVisibleFields)} {...hrGridSelection(hrCurrent, selectDefinitionRow, hrGridExportRef, isEn)} externalPagination aria-label={tr("İşyeri ataması kayıtları", "Workplace assignment records")}>
                      <thead>
                        <tr>
                          {workplaceAssignmentVisibleFields.map((field) => (
                            <th
                              key={field.key}
                              style={
                                field.width
                                  ? {
                                      width: field.width,
                                      minWidth: field.width,
                                    }
                                  : undefined
                              }
                            >
                              {calendarFieldLabel(field)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {workplaceAssignments.map((x) => (
                          <tr key={x.id} {...hrRowProps(x.id, openDefinitionRecord)}>
                            {workplaceAssignmentVisibleFields.map((field) => (
                              <td
                                key={field.key}
                                style={
                                  field.width
                                    ? {
                                        width: field.width,
                                        minWidth: field.width,
                                      }
                                    : undefined
                                }
                                data-label={calendarFieldLabel(field)}
                              >
                                {field.key === "employee" ? (
                                  x.employee
                                ) : field.key === "workplaceCode" ? (
                                  x.workplaceCode
                                ) : field.key === "effectiveFrom" ? (
                                  formatHrDate(x.effectiveFrom)
                                ) : field.key === "versionStatus" ? (
                                  <>
                                    v{x.version} ·{" "}
                                    {hrStatusLabel(x.status, isEn)}
                                  </>
                                ) : null}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {!workplaceAssignments.length && (
                          <tr>
                            <td
                              colSpan={Math.max(
                                1,
                                workplaceAssignmentVisibleFields.length,
                              )}
                            >
                              {tr("Atama yok.", "No assignments.")}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </AdvancedDataGrid>
                  </div>
                  </div>
                  <HrListFooter shown={workplaceAssignments.length} loaded={workplaceAssignments.length} cap={Number.MAX_SAFE_INTEGER} isEn={isEn} />
                    </>}
                    createForm={
                  <ModuleRecordForm
                    onCancel={closeDefinition}
                    title={tr(
                      "Yürürlük tarihli işyeri atamaları",
                      "Effective-dated workplace assignments",
                    )}
                    mode="create"
                    busy={busy}
                    saveDisabled={!assignmentEmployeeId}
                    saveLabel={tr("Onaya gönder", "Submit for approval")}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submit(
                        () =>
                          request(
                            token,
                            "/api/hr/payroll/workplace-assignments/",
                            {
                              method: "POST",
                              body: JSON.stringify({
                                employeeId: assignmentEmployeeId,
                                workplaceCode: assignmentWorkplaceCode,
                                effectiveFrom: assignmentEffectiveFrom,
                              }),
                            },
                          ),
                        tr(
                          "İşyeri ataması onaya gönderildi.",
                          "Workplace assignment submitted for approval.",
                        ),
                      );
                    }}
>
<p className="hrp-note">
                    {tr(
                      "Personelin işyeri geçmişi değişmez; her yeni atama ikinci yönetici onayından sonra yürürlüğe girer.",
                      "Workplace history is retained; each new assignment takes effect after a second administrator approves it.",
                    )}
</p>
<RecordFormGroup title={tr("İşyeri Ataması", "Workplace assignment")} bodyClassName="rf-identity hrp-identity-even">
                    <label>
                      {tr("Personel", "Employee")}
                      <SearchableRecordPicker
                        options={hrEmployeeOptions}
                        selectedId={assignmentEmployeeId}
                        onSelect={setAssignmentEmployeeId}
                        title={tr("Personel seçin", "Select employee")}
                        placeholder={tr("Seçin", "Select")}
                        searchPlaceholder={tr(
                          "Kod veya adla ara",
                          "Search by code or name",
                        )}
                        emptyMessage={tr(
                          "Eşleşen personel yok.",
                          "No matching employees.",
                        )}
                        required
                      />
                    </label>
                    <label>
                      {tr("İşyeri kodu", "Workplace code")}
                      <input
                        value={assignmentWorkplaceCode}
                        onChange={(e) =>
                          setAssignmentWorkplaceCode(
                            e.target.value.toUpperCase(),
                          )
                        }
                        maxLength={40}
                        required
                      />
                    </label>
                    <label>
                      {tr("Yürürlük başlangıcı", "Effective from")}
                      <input
                        type="date"
                        value={assignmentEffectiveFrom}
                        onChange={(e) =>
                          setAssignmentEffectiveFrom(e.target.value)
                        }
                        required
                      />
                    </label>
</RecordFormGroup>
</ModuleRecordForm>
                    }
                  />
                )}
                {calendarKind === "calendars" && (
                  <HrDefinitionScreen
                    paneLabel={tr("İşyeri takvimi kaydı", "Workplace calendar record")}
                    creating={hrCreating}
                    onClose={closeDefinition}
                    emptyText={tr("Bir takvim seçin ya da F2 ile yeni takvimi onaya gönderin.", "Select a calendar or submit a new one with F2.")}
                    record={currentWorkplaceCalendarRecord}
                    list={<>
                  <div className="hr-panel list-v2-list">
                  <div className="hr-table-wrap">
                    <AdvancedDataGrid className="hr-table" gridId="hr-workplace-calendars" {...screenViewGridDefaults(workplaceCalendarVisibleFields)} {...hrGridSelection(hrCurrent, selectDefinitionRow, hrGridExportRef, isEn)} externalPagination aria-label={tr("İşyeri takvimi kayıtları", "Workplace calendar records")}>
                      <thead>
                        <tr>
                          {workplaceCalendarVisibleFields.map((field) => (
                            <th
                              key={field.key}
                              style={
                                field.width
                                  ? {
                                      width: field.width,
                                      minWidth: field.width,
                                    }
                                  : undefined
                              }
                            >
                              {calendarFieldLabel(field)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {workplaceCalendars.map((x) => (
                          <tr key={x.id} {...hrRowProps(x.id, openDefinitionRecord)}>
                            {workplaceCalendarVisibleFields.map((field) => (
                              <td
                                key={field.key}
                                style={
                                  field.width
                                    ? {
                                        width: field.width,
                                        minWidth: field.width,
                                      }
                                    : undefined
                                }
                                data-label={calendarFieldLabel(field)}
                              >
                                {field.key === "workplaceCode" ? (
                                  x.workplaceCode
                                ) : field.key === "effectiveFrom" ? (
                                  formatHrDate(x.effectiveFrom)
                                ) : field.key === "versionStatus" ? (
                                  <>
                                    v{x.version} ·{" "}
                                    {hrStatusLabel(x.status, isEn)}
                                  </>
                                ) : field.key === "policyReference" ? (
                                  x.policyReference
                                ) : field.key === "calendar" ? (
                                  <details>
                                    <summary>{tr("Görüntüle", "View")}</summary>
                                    <pre>
                                      {JSON.stringify(
                                        {
                                          weeklyMinutes: JSON.parse(
                                            x.weeklyMinutesJson,
                                          ),
                                          dateOverrides: JSON.parse(
                                            x.dateOverridesJson,
                                          ),
                                        },
                                        null,
                                        2,
                                      )}
                                    </pre>
                                  </details>
                                ) : null}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {!workplaceCalendars.length && (
                          <tr>
                            <td
                              colSpan={Math.max(
                                1,
                                workplaceCalendarVisibleFields.length,
                              )}
                            >
                              {tr("Takvim yok.", "No calendars.")}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </AdvancedDataGrid>
                  </div>
                  </div>
                  <HrListFooter shown={workplaceCalendars.length} loaded={workplaceCalendars.length} cap={Number.MAX_SAFE_INTEGER} isEn={isEn} />
                    </>}
                    createForm={
                  <ModuleRecordForm
                    onCancel={closeDefinition}
                    title={tr(
                      "İşyeri çalışma takvimleri",
                      "Workplace work calendars",
                    )}
                    mode="create"
                    busy={busy}
                    saveLabel={tr("Onaya gönder", "Submit for approval")}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submit(
                        () =>
                          request(
                            token,
                            "/api/hr/payroll/workplace-calendars/",
                            {
                              method: "POST",
                              body: JSON.stringify({
                                workplaceCode: calendarWorkplaceCode,
                                effectiveFrom: calendarEffectiveFrom,
                                weeklyMinutesJson: calendarWeeklyMinutes,
                                dateOverridesJson: calendarDateOverrides,
                                policyReference: calendarPolicyReference,
                              }),
                            },
                          ),
                        tr(
                          "Çalışma takvimi onaya gönderildi.",
                          "Work calendar submitted for approval.",
                        ),
                      );
                    }}
>
<p className="hrp-note">
                    {tr(
                      "Haftalık dakikalar JSON nesnesi; tarih istisnaları [{date, expectedMinutes}] dizisidir. Resmî tatiller önceden yüklenmez; firma takvimine eklenmelidir.",
                      "Weekly minutes use a JSON object; date exceptions use a [{date, expectedMinutes}] array. Public holidays are not preloaded and must be entered in the company calendar.",
                    )}
</p>
<RecordFormGroup title={tr("Çalışma Takvimi", "Work calendar")} bodyClassName="rf-identity hrp-identity-even">
                    <label>
                      {tr("İşyeri kodu", "Workplace code")}
                      <input
                        value={calendarWorkplaceCode}
                        onChange={(e) =>
                          setCalendarWorkplaceCode(e.target.value.toUpperCase())
                        }
                        maxLength={40}
                        required
                      />
                    </label>
                    <label>
                      {tr("Yürürlük başlangıcı", "Effective from")}
                      <input
                        type="date"
                        value={calendarEffectiveFrom}
                        onChange={(e) =>
                          setCalendarEffectiveFrom(e.target.value)
                        }
                        required
                      />
                    </label>
                    <label>
                      {tr("Politika belge/ref.", "Policy document/ref.")}
                      <input
                        value={calendarPolicyReference}
                        onChange={(e) =>
                          setCalendarPolicyReference(e.target.value)
                        }
                        maxLength={200}
                        required
                      />
                    </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Takvim Verisi", "Calendar data")}>
<div className="rf-pair">
                    <label>
                      {tr(
                        "Haftalık beklenen dakika JSON",
                        "Weekly expected minutes JSON",
                      )}
                      <textarea
                        value={calendarWeeklyMinutes}
                        onChange={(e) =>
                          setCalendarWeeklyMinutes(e.target.value)
                        }
                        rows={3}
                        required
                      />
                    </label>
                    <label>
                      {tr("Tarih istisnaları JSON", "Date exceptions JSON")}
                      <textarea
                        value={calendarDateOverrides}
                        onChange={(e) =>
                          setCalendarDateOverrides(e.target.value)
                        }
                        rows={2}
                        required
                      />
                    </label>
</div>
</RecordFormGroup>
</ModuleRecordForm>
                    }
                  />
                )}
                {calendarKind === "overrides" && (
                  <HrDefinitionScreen
                    paneLabel={tr("Personel takvim istisnası kaydı", "Employee calendar override record")}
                    creating={hrCreating}
                    onClose={closeDefinition}
                    emptyText={tr("Bir istisna seçin ya da F2 ile yeni istisnayı onaya gönderin.", "Select an override or submit a new one with F2.")}
                    record={currentCalendarOverrideRecord}
                    list={<>
                  <div className="hr-panel list-v2-list">
                  <div className="hr-table-wrap">
                    <AdvancedDataGrid className="hr-table" gridId="hr-employee-calendar-overrides" {...screenViewGridDefaults(employeeCalendarOverrideVisibleFields)} {...hrGridSelection(hrCurrent, selectDefinitionRow, hrGridExportRef, isEn)} externalPagination aria-label={tr("Personel takvim istisnası kayıtları", "Employee calendar override records")}>
                      <thead>
                        <tr>
                          {employeeCalendarOverrideVisibleFields.map(
                            (field) => (
                              <th
                                key={field.key}
                                style={
                                  field.width
                                    ? {
                                        width: field.width,
                                        minWidth: field.width,
                                      }
                                    : undefined
                                }
                              >
                                {calendarFieldLabel(field)}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {employeeCalendarOverrides.map((x) => (
                          <tr key={x.id} {...hrRowProps(x.id, openDefinitionRecord)}>
                            {employeeCalendarOverrideVisibleFields.map(
                              (field) => (
                                <td
                                  key={field.key}
                                  style={
                                    field.width
                                      ? {
                                          width: field.width,
                                          minWidth: field.width,
                                        }
                                      : undefined
                                  }
                                  data-label={calendarFieldLabel(field)}
                                >
                                  {field.key === "employee" ? (
                                    x.employee
                                  ) : field.key === "effectiveFrom" ? (
                                    formatHrDate(x.effectiveFrom)
                                  ) : field.key === "versionStatus" ? (
                                    <>
                                      v{x.version} ·{" "}
                                      {hrStatusLabel(x.status, isEn)}
                                    </>
                                  ) : field.key === "policyReference" ? (
                                    x.policyReference
                                  ) : null}
                                </td>
                              ),
                            )}
                          </tr>
                        ))}
                        {!employeeCalendarOverrides.length && (
                          <tr>
                            <td
                              colSpan={Math.max(
                                1,
                                employeeCalendarOverrideVisibleFields.length,
                              )}
                            >
                              {tr(
                                "Kişi takvimi istisnası yok.",
                                "No employee calendar overrides.",
                              )}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </AdvancedDataGrid>
                  </div>
                  </div>
                  <HrListFooter shown={employeeCalendarOverrides.length} loaded={employeeCalendarOverrides.length} cap={Number.MAX_SAFE_INTEGER} isEn={isEn} />
                    </>}
                    createForm={
                  <ModuleRecordForm
                    onCancel={closeDefinition}
                    title={tr(
                      "Kişi bazlı takvim istisnaları",
                      "Employee calendar overrides",
                    )}
                    mode="create"
                    busy={busy}
                    saveDisabled={!overrideEmployeeId}
                    saveLabel={tr("Onaya gönder", "Submit for approval")}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submit(
                        () =>
                          request(
                            token,
                            "/api/hr/payroll/employee-calendar-overrides/",
                            {
                              method: "POST",
                              body: JSON.stringify({
                                employeeId: overrideEmployeeId,
                                effectiveFrom: overrideEffectiveFrom,
                                weeklyMinutesJson: overrideWeeklyMinutes,
                                dateOverridesJson: overrideDateOverrides,
                                policyReference: overridePolicyReference,
                              }),
                            },
                          ),
                        tr(
                          "Kişi takvimi onaya gönderildi.",
                          "Employee calendar submitted for approval.",
                        ),
                      );
                    }}
>
<p className="hrp-note">
                    {tr(
                      "Bu çizelge, yürürlük döneminde işyeri takviminin tamamının yerine geçer ve ikinci yönetici onayı gerektirir.",
                      "This schedule replaces the workplace calendar for its effective period and requires a second administrator approval.",
                    )}
</p>
<RecordFormGroup title={tr("Kişi Takvimi", "Employee calendar")} bodyClassName="rf-identity hrp-identity-even">
                    <label>
                      {tr("Personel", "Employee")}
                      <SearchableRecordPicker
                        options={hrEmployeeOptions}
                        selectedId={overrideEmployeeId}
                        onSelect={setOverrideEmployeeId}
                        title={tr("Personel seçin", "Select employee")}
                        placeholder={tr("Seçin", "Select")}
                        searchPlaceholder={tr(
                          "Kod veya adla ara",
                          "Search by code or name",
                        )}
                        emptyMessage={tr(
                          "Eşleşen personel yok.",
                          "No matching employees.",
                        )}
                        required
                      />
                    </label>
                    <label>
                      {tr("Yürürlük başlangıcı", "Effective from")}
                      <input
                        type="date"
                        value={overrideEffectiveFrom}
                        onChange={(e) =>
                          setOverrideEffectiveFrom(e.target.value)
                        }
                        required
                      />
                    </label>
                    <label>
                      {tr("Politika belge/ref.", "Policy document/ref.")}
                      <input
                        value={overridePolicyReference}
                        onChange={(e) =>
                          setOverridePolicyReference(e.target.value)
                        }
                        maxLength={200}
                        required
                      />
                    </label>
</RecordFormGroup>
<RecordFormGroup title={tr("Takvim Verisi", "Calendar data")}>
<div className="rf-pair">
                    <label>
                      {tr(
                        "Haftalık beklenen dakika JSON",
                        "Weekly expected minutes JSON",
                      )}
                      <textarea
                        value={overrideWeeklyMinutes}
                        onChange={(e) =>
                          setOverrideWeeklyMinutes(e.target.value)
                        }
                        rows={3}
                        required
                      />
                    </label>
                    <label>
                      {tr("Tarih istisnaları JSON", "Date exceptions JSON")}
                      <textarea
                        value={overrideDateOverrides}
                        onChange={(e) =>
                          setOverrideDateOverrides(e.target.value)
                        }
                        rows={2}
                        required
                      />
                    </label>
</div>
</RecordFormGroup>
</ModuleRecordForm>
                    }
                  />
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
