export interface TimesheetAccessInput {
  wageType?: string | null;
  timesheetEnabled?: boolean | null;
}

/**
 * Menentukan apakah seorang pegawai berhak mengakses fitur pencatatan dan pengajuan Timesheet.
 * Berlaku untuk pegawai kontrak per jam (HOURLY) maupun pegawai bulanan (MONTHLY)
 * yang diaktifkan pencatatan timesheet-nya secara eksplisit oleh HR.
 */
export function canUseTimesheet(input: TimesheetAccessInput): boolean {
  return input.wageType === "HOURLY" || Boolean(input.timesheetEnabled);
}
