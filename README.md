# DIET Kullu – D.El.Ed. Academic, Attendance & Internship Portal

District Institute of Education and Training (DIET) Kullu, Jarad, Tehsil Bhunter, District Kullu (H.P.) — D.El.Ed. Trainee Geo-Fenced Attendance, Internship Monitoring & SCERT Solan Academic Portal.

## Features

- **Geo-Fenced Attendance:** OpenStreetMap & Leaflet campus/school boundary verification (Jarad Campus & Practicing Schools) with morning Check-In / evening Check-Out time windows and breach logging.
- **Role-Based Views:** Password-protected **School Admin (Principal / Nodal Officer)** command portal with full approval, roster, diary, and academic authority, plus dedicated **Trainee – Part I** and **Trainee – Part II** portals.
- **Academic & Internship Tracking:** SCERT Solan D.El.Ed. curriculum, assignment submission & internal marks entry, daily internship logs, and leave approval workflow.
- **2026 H.P. Govt. & District Kullu Holiday Calendar:** Gazette, Restricted/Women's, and District Kullu Local Holidays with automatic attendance locks.
- **Free Offline & Cloud Exports:** Client-side Excel (`.xlsx`), PDF muster rolls, offline JSON backup & restore, and optional Google Drive archiving.

## Running Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server:
   ```bash
   npm run dev
   ```
3. Build for production:
   ```bash
   npm run build
   ```

## Free Deployment (Netlify / Vercel / Cloudflare Pages)

- **Build command:** `npm run build`
- **Publish / Output directory:** `dist`
- **Node version:** `22` (pre-configured in `netlify.toml`)
- **Optional environment variables (`VITE_*`):** See `.env.example` if overriding the default Firebase/Google Drive OAuth configuration.
