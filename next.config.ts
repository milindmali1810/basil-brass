import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  // Node-only mail libraries must not be bundled.
  serverExternalPackages: ["imapflow", "nodemailer", "mailparser", "exceljs"],
};

export default withWorkflow(nextConfig);
