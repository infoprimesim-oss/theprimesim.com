/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // The back office moved to its own app and domain (admin/ → admin.theprimesim.com), with
  // dedicated admin accounts, RBAC and mandatory MFA. Old links keep working.
  async redirects() {
    return [
      { source: "/admin", destination: "https://admin.theprimesim.com/", permanent: false },
      { source: "/admin/:path*", destination: "https://admin.theprimesim.com/:path*", permanent: false },
      { source: "/login", destination: "https://admin.theprimesim.com/login", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" }, // self: in-app calling
        ],
      },
    ];
  },
};
export default nextConfig;
