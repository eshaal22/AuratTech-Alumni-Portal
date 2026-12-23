
<div align="center">

# 💜 AuratTech Alumni Portal

### Connecting Talent. Building Community. Creating Opportunities.

A community-driven digital platform built for the **AuratTech Data & AI Fellowship Alumni Network** in Pakistan.

Designed to connect alumni, share opportunities, showcase projects, encourage collaboration, and build a supportive professional community.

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

The AuratTech Alumni Portal is designed to bring fellowship alumni together in one centralized digital space.

Instead of relying on scattered communication channels, the platform provides a structured environment where members can connect, discover opportunities, collaborate on projects, participate in discussions, and stay updated with community activities.

**The goal is simple:** Build a connected alumni ecosystem that supports professional growth, knowledge sharing, and meaningful collaboration.

---

## ✨ Key Features

### 👥 Alumni Community
- Alumni directory with community-visible profiles.
- Guided 5-step profile setup.
- Cohort-based community interaction.
- Separate public and private profile information.

### 💼 Opportunities Board
- Job opportunities and freelance gigs.
- Fellowships and exchange programs.
- Competitions and hackathons.
- Curated opportunities for alumni.

### 📅 Events & Announcements
- Upcoming workshops and meetups.
- Community announcements.
- Centralized dashboard updates.

### 💬 Community & Collaboration
- Community feed for posts and updates.
- Study circles for peer learning.
- Threaded discussions and Q&A.
- Projects showcase for alumni work.
- Feature board for suggestions and ideas.

### 🛡️ Workplace Safety Reviews
- Community-driven workplace reviews.
- Anonymous review submissions.
- Space to share workplace culture experiences.

### ⚙️ Organization Admin Panel
- Review pending registrations.
- Approve or reject alumni accounts.
- Manage community content.
- Control administrative access.

---

## 🔐 Authentication & Security Architecture

Security and access control are central to the platform.

The application uses Supabase as its backend infrastructure, eliminating the need for a separate Express or SQLite backend.

| Component | Implementation |
|---|---|
| Authentication | Supabase Auth |
| Database | PostgreSQL |
| Authorization | Row-Level Security (RLS) |
| Admin Roles | Supabase `app_metadata` |
| Resume Storage | Private Supabase Storage |
| Profile Photos | Private Supabase Storage |
| Frontend | React + TypeScript |

### Database Architecture

The platform separates public profile information from sensitive personal information.

**Core Tables**

- `public.profiles` — Community-visible alumni profiles.
- `public.profile_private` — Private contact information and resume metadata.
- Community tables — Opportunities, events, posts, study circles, projects, discussions, feature suggestions, and workplace reviews.

### Security Implementation

- RLS policies enforce database-level access control.
- Admin privileges are assigned through trusted administrative processes using `app_metadata`.
- User-editable `user_metadata` is not trusted for authorization.
- Resume PDFs are stored in private storage.
- Resume access uses short-lived signed URLs.
- Frontend environment variables contain only the Supabase URL and publishable/anon key.

---

## 🔄 User Onboarding Workflow

The platform follows an approval-based registration process.

<div align="center">

**01. Sign Up**

↓

**02. Pending Account**

↓

**03. Admin Review & Approval**

↓

**04. Five-Step Profile Setup**

↓

**05. Access the Alumni Portal**

</div>

### Registration Process

1. A new user registers through Supabase Auth.
2. A pending alumni profile is initialized.
3. An Organization Admin reviews the registration.
4. The admin approves or rejects the account.
5. Approved alumni complete their profile setup.
6. Alumni can upload their resume to private Supabase Storage.

---

## 🏗️ Technology Stack

| Technology | Purpose |
|---|---|
| React | User interface |
| Vite | Frontend development and build tooling |
| TypeScript | Type-safe application development |
| Tailwind CSS | Responsive UI styling |
| Supabase Auth | User authentication |
| PostgreSQL | Relational database |
| Supabase RLS | Database access control |
| Supabase Storage | Private file management |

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
│   ├── ...
│
├── .env
├── package.json
├── package-lock.json
└── README.md
```

---

## 🚀 Getting Started

Follow these steps to run the project locally.

### Prerequisites

- Node.js and npm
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
3. Run the SQL script:

```text
supabase/setup.sql
```

This script sets up the database tables, RLS policies, and private storage buckets.

**Note:** If the project is already initialized, review the SQL script before rerunning it to ensure existing data and policies are handled safely.

### 3. Configure Environment Variables

Create a `.env` file in the project root.

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Never expose your Supabase `service_role` key or secret key in frontend code.

### 4. Configure Organization Admin

Assign the admin role through a trusted administrative process.

Example `app_metadata`:

```json
{
  "role": "admin"
}
```

Do not allow users to grant themselves admin privileges.

### 5. Install Dependencies

```bash
npm install
```

### 6. Start the Development Server

```bash
npm run dev
```

Open the local URL displayed in your terminal.

---

## 🎯 Project Objectives

- Create a centralized alumni networking platform.
- Improve access to professional opportunities.
- Encourage peer-to-peer learning and collaboration.
- Showcase alumni projects and achievements.
- Establish structured community communication.
- Implement secure authentication and role-based access.

---

## 👩‍💻 Built For

**AuratTech Data & AI Fellowship Alumni Network**

A community-focused initiative designed to strengthen connections and create opportunities for alumni across Pakistan.

---

<div align="center">

### 💜 Connecting Alumni, Empowering Futures.

*Built with purpose, collaboration, and community in mind.*

</div>
