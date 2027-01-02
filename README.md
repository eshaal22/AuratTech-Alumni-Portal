
<div align="center">

# 💜 AuratTech Alumni Portal

### One Community. Endless Possibilities.

**A Community Platform for the AuratTech Data & AI Fellowship Alumni Network**

Built for the **AuratTech Data & AI Fellowship Alumni Hackathon / Contest 2026–27**.

<br/>

<img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB"/>
<img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white"/>
<img src="https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white"/>
<img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white"/>
<img src="https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white"/>
<img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white"/>

</div>

---

## 🌸 About the Project

The **AuratTech Alumni Portal** is a centralized community platform developed for the AuratTech Data & AI Fellowship alumni network in Pakistan.

Built as part of the **2026–27 Alumni Hackathon / Contest**, the platform aims to create a dedicated digital space where fellows and alumnae can stay connected beyond their fellowship experience.

It brings networking, professional opportunities, knowledge sharing, project collaboration, and community engagement together in one place.

### 🎯 The Problem

Alumni communities often rely on scattered communication channels to share opportunities, stay connected, and collaborate. This makes it difficult to maintain organized information, discover relevant opportunities, and build lasting professional connections.

### 💡 The Solution

A centralized alumni ecosystem where members can:

- Connect with fellow alumni.
- Discover jobs, fellowships, and competitions.
- Share projects and professional achievements.
- Participate in study circles and discussions.
- Stay informed about events and announcements.
- Contribute ideas to improve their community.

---

## ✨ Platform Features

### 👥 Alumni Networking
- Searchable alumni directory.
- Community-visible profiles.
- Guided 5-step profile setup.
- Separate public and private profile information.

### 💼 Opportunities Hub
- Jobs and freelance opportunities.
- Fellowships and exchange programs.
- Competitions and hackathons.
- Career-related opportunities.

### 📅 Events & Announcements
- Upcoming workshops and meetups.
- Community announcements.
- Centralized activity dashboard.

### 💬 Community & Collaboration
- Community feed for posts and updates.
- Study circles for peer learning.
- Threaded discussions and Q&A.
- Projects showcase.
- Feature board for community suggestions.

### 🛡️ Workplace Safety Reviews
- Community-driven workplace reviews.
- Anonymous review submissions.
- Space to share workplace culture experiences.

### ⚙️ Organization Admin Panel
- Review pending registrations.
- Approve or reject alumni accounts.
- Manage community content.
- Administrative access controls.

---

## 🔄 User Onboarding & Approval Workflow

The portal uses an approval-based registration system to maintain a controlled alumni community.

<div align="center">

**01 — Registration**

↓

**02 — Pending Account**

↓

**03 — Admin Review**

↓

**04 — Account Approval**

↓

**05 — Five-Step Profile Setup**

↓

**06 — Alumni Portal Access**

</div>

### How It Works

1. A user registers through Supabase Auth.
2. A pending profile is initialized.
3. An Organization Admin reviews the registration.
4. The admin approves or rejects the account.
5. Approved alumni complete their five-step profile setup.
6. Members can upload their resumes to private Supabase Storage.

---

## 🏗️ Architecture & Technology

The application uses a serverless backend architecture powered by Supabase. The React frontend connects directly to Supabase without requiring a separate Express or SQLite backend.

| Technology | Purpose |
|---|---|
| React | Frontend user interface |
| Vite | Development and build tooling |
| TypeScript | Type-safe development |
| Tailwind CSS | Responsive UI styling |
| Supabase Auth | Authentication |
| PostgreSQL | Relational database |
| Supabase RLS | Database access control |
| Supabase Storage | Private file management |

### 🔐 Security Architecture

Security and data separation are important parts of the platform.

**Authentication & Authorization**
- User authentication through Supabase Auth.
- Admin privileges assigned through trusted `app_metadata`.
- Admin role represented by `{"role": "admin"}`.
- User-editable `user_metadata` is never trusted for admin authorization.

**Database Structure**

| Table | Purpose |
|---|---|
| `public.profiles` | Community-visible alumni profiles |
| `public.profile_private` | Private contact information and file metadata |
| Community tables | Opportunities, events, feed, study circles, projects, discussions, and reviews |

**Row-Level Security (RLS)**
- RLS policies enforce access control at the database level.
- Access to protected records is controlled through database policies.

**Private Supabase Storage**

| Bucket | Purpose |
|---|---|
| `resumes` | Private resume PDF storage |
| `avatars` | Private profile photo storage |

Resume files are stored under individual user IDs and accessed through short-lived signed URLs.

---

## 🚀 Setup & Local Installation

### Prerequisites

- Node.js
- npm
- Supabase account
- Git

### 1. Clone the Repository

```bash
git clone YOUR_REPOSITORY_URL
cd YOUR_PROJECT_FOLDER
```

### 2. Configure Supabase

1. Create a Supabase project.
2. Open the Supabase SQL Editor.
3. Run the setup script:

```text
supabase/setup.sql
```

The script creates the database tables, RLS policies, and private storage buckets.

Then run the contest features script, which adds peer messaging, company partners, forms and surveys, freelancing gigs and skill-share teams:

```text
supabase/contest-features.sql
```

Run it again whenever you rerun `setup.sql`, because `setup.sql` resets access to the `private` schema that these policies use.

**Note:** Review the setup script before rerunning it on an existing project, particularly if it contains policies or operations that may affect existing data.

### 3. Configure Environment Variables

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

> **Security Warning:** Never expose your Supabase `service_role` key or secret key in frontend code.

### 4. Assign Organization Admin Access

Grant administrative access through a trusted administrative process, such as the Supabase Dashboard or a server-side Admin API.

Example `app_metadata`:

```json
{
  "role": "admin"
}
```

Never allow users to assign themselves administrative privileges.

### 5. Install Dependencies

```powershell
npm install
```

### 6. Start the Development Server

```powershell
npm run dev
```

Open the local development URL displayed in your terminal.

---

## 📂 Project Structure

```text
AuratTech-Alumni-Portal/
│
├── supabase/
│   └── setup.sql
│
├── src/
│   ├── components/
│   ├── pages/
│   └── ...
│
├── .env
├── package.json
├── package-lock.json
└── README.md
```

---

## 🌱 Project Impact & Vision

The portal is designed to support a stronger and more connected alumni ecosystem.

Its broader goals include:

- **Connection:** Strengthening relationships across fellowship cohorts.
- **Opportunity:** Making professional opportunities easier to discover.
- **Collaboration:** Encouraging peer learning and project partnerships.
- **Visibility:** Giving alumni a space to showcase their work.
- **Community:** Creating a structured space for communication and feedback.

The vision is to make the fellowship experience continue through an active, collaborative alumni network.

---

## 🏆 Hackathon Project

**Event:** AuratTech Data & AI Fellowship Alumni Hackathon / Contest

**Edition:** 2026–27

**Project:** AuratTech Alumni Portal

**Focus:** Alumni Networking, Community Engagement, Professional Opportunities & Collaboration.

---

## 👩‍💻 License & Acknowledgment

Built for the **AuratTech Data & AI Fellowship Alumni Network** as part of its 2026–27 Alumni Hackathon / Contest.

Created with a focus on community, collaboration, and meaningful opportunities.

---

<div align="center">

### 💜 Beyond the Fellowship, Into the Future.

**Connecting People. Creating Opportunities. Building Community.**

</div>
