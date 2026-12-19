# 🚲 VeloCity

### Smart Bicycles. Smarter Neighbourhoods. Greener Cities.

VeloCity is a smart bicycle-sharing platform designed to promote sustainable urban mobility.

---

## ✨ Project Overview

VeloCity connects users, bicycle stations, and platform administrators through a unified digital platform.

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js, Express.js |
| Database | PostgreSQL, PostGIS |
| Caching | Redis |
| Real-time | Socket.IO |
| Maps | Leaflet |
| Styling | Tailwind CSS |
| Deployment | Vercel, Render |

## 📁 Project Structure

    velocity/
    ├── apps/
    │   ├── api/
    │   └── web/
    ├── db/
    │   └── migrations/
    ├── docker-compose.yml
    ├── package.json
    ├── package-lock.json
    └── README.md

## ⚙️ Getting Started

### 1. Clone the Repository

    git clone https://github.com/dinaaz-khan/p1.git

### 2. Navigate to the Project

    cd p1

### 3. Install Dependencies

    npm install

### 4. Start Database Services

    docker compose up -d

### 5. Run Migrations

    npm run db:migrate

### 6. Start the Application

    npm run dev

## 📜 Available Commands

| Command | Description |
|---|---|
| `npm run dev` | Start frontend and backend |
| `npm run dev:api` | Start backend |
| `npm run dev:web` | Start frontend |
| `npm run db:migrate` | Run migrations |
| `npm run test:api` | Run API tests |
| `npm run build:web` | Build frontend |

## 🌐 Deployment

- **Frontend:** Vercel
- **Backend:** Render
- **Database:** PostgreSQL
- **Cache:** Redis
- **Repository:** GitHub

Production signup and login OTPs are sent using AWS SNS. Set `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` as Render API environment secrets for an AWS identity with `sns:Publish` permission. Do not commit credentials. Ensure SNS SMS is enabled for your AWS account and destination countries; new accounts may be restricted to verified numbers until production SMS access is approved.

For judge access without SMS, configure `JUDGE_DEMO_EMAIL`, `JUDGE_DEMO_PASSWORD` (at least 20 characters), and a dedicated valid `JUDGE_DEMO_PHONE` as Render API environment secrets. Optionally set `JUDGE_DEMO_NAME`. Set `VITE_JUDGE_DEMO_LOGIN=true` in Vercel and redeploy the frontend to show the user judge-login option.

For manager judging, use a separate read-only demo identity: configure `JUDGE_MANAGER_DEMO_EMAIL`, `JUDGE_MANAGER_DEMO_PASSWORD` (at least 20 characters), and a dedicated valid `JUDGE_MANAGER_DEMO_PHONE` as Render secrets. Optionally set `JUDGE_MANAGER_DEMO_NAME`. Set `VITE_JUDGE_MANAGER_DEMO_LOGIN=true` in Vercel. This account can only view aggregate dashboard metrics; manager records, personal data, and write actions are blocked. The demo accounts are created on first successful login; configured email/phone values must not already belong to another account. Never expose real manager credentials. Share judge credentials privately. After judging, unset the Render demo credentials and Vercel flags, then delete both demo users by their configured emails to revoke their refresh sessions.

## 🎯 Project Vision

VeloCity aims to create a smarter and more sustainable urban transportation ecosystem.

**Smart Bicycles. Smarter Neighbourhoods. Greener Cities.**
