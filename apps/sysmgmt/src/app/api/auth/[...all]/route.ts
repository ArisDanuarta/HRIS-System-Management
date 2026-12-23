import { authHandlers } from "@pspk/auth";
import { createSysmgmtAuthPostHandler } from "@/server/auth-gate";

export const GET = authHandlers.GET;
export const POST = createSysmgmtAuthPostHandler();
