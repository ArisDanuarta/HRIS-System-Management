import { NextRequest, NextResponse } from "next/server";
import { saveOffboardingDocumentFromFormData } from "../../../../server/services/offboarding/document.service";

export const dynamic = "force-dynamic";

/**
 * Route Handler unggah dokumen offboarding (hingga 5 MB, melewati batas 2 MB Server Action).
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const result = await saveOffboardingDocumentFromFormData(formData);

    if (!result.success) {
      const status = result.message.includes("Sesi Anda")
        ? 401
        : result.message.includes("tidak memiliki izin")
          ? 403
          : 400;
      return NextResponse.json(result, { status });
    }

    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json(
      { success: false, message: "Format permintaan unggahan tidak valid." },
      { status: 400 },
    );
  }
}
