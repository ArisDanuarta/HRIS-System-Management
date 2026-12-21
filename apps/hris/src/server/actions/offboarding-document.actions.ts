"use server";

import { saveOffboardingDocumentFromFormData } from "../services/offboarding/document.service";

export async function uploadOffboardingDocumentAction(formData: FormData) {
  return saveOffboardingDocumentFromFormData(formData);
}
