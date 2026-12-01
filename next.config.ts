import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

const nextConfig: NextConfig = {
  // Node-only mail libraries must not be bundled.
  serverExternalPackages: ["imapflow", "nodemailer", "mailparser", "exceljs"],
  // The landing page is a static page built with the design kit (public/index.html + public/assets),
  // kept apart from the React app screens so the two style systems never mix.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
  },
};

export default withWorkflow(nextConfig);
