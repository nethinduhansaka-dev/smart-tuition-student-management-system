<div align="center">

<img src="docs/assets/stsms-banner.svg" alt="Smart Tuition Student Management System banner" width="100%">

<br>

**A centralized, web-based platform that replaces fragmented paper records at private tuition institutes.**

![Status](https://img.shields.io/badge/status-in%20development-F59E0B?style=for-the-badge)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)

[Overview](#overview) · [Features](#planned-features) · [Architecture](#architecture) · [Technology](#technology-stack) · [Setup](#installation-and-setup) · [Documentation](#documentation) · [Team](#team)

</div>



---

## Overview

**STSMS** is a responsive web application for **Ziyora Institute, Akuressa, Matara**, a private tuition institute with roughly 200 students and 15 teachers. It is developed by Group 11 for **EER4189 – Software Design in Group** at **The Open University of Sri Lanka**.

| | Today (manual) | With STSMS (proposed) |
|---|---|---|
| **Records** | Paper registration, attendance sheets, class cards | One centralized digital record set |
| **Payments** | Handwritten tuition records | Digital payment records |
| **Examinations** | Manually maintained marks | Digital marks and performance tracking |
| **Reports** | Prepared by hand | Generated from stored data |
| **Access** | Physical documents | Role-based access to relevant information |

### Problem → Solution → Benefits

- **Problem:** Student, attendance, payment and examination data live in separate physical records. This causes repeated data entry, slow retrieval, reporting errors and risk of loss or damage.
- **Solution:** A single web platform covering students, teachers, classes, attendance, payments, examinations, reports and notifications, with dashboards per role.
- **Expected benefits:** Centralized information, less repetitive work, easier access for authorized users, more consistent records, simpler reporting and controlled access through RBAC.

The project does not claim that other platforms (Google Classroom, Moodle, OULMS) lack these functions. The gap it targets is combining a tuition institute's operational needs in one system.

---

## Planned Features

| Role | Planned capabilities | Status |
|---|---|---|
| **Administrator** | Student, teacher, course/class and user-account management; payments; examination management; institutional reports; configuration | Planned |
| **Teacher** | Attendance, examination marks, student performance tracking, class and student information | Planned |
| **Student** | Personal information, attendance, results, payment history, announcements | Planned |

| Module | Description |
|---|---|
| Student Management | Registration and student records |
| Teacher Management | Teacher information and records |
| Class & Course Management | Classes, courses, schedules |
| Attendance | Record and monitor attendance |
| Payments | Tuition fee and payment records |
| Examinations | Marks and performance |
| Reporting & Dashboards | Summaries and reports |
| Notifications | Announcements |
| Authentication & RBAC | Role-based access control |



---

## Screenshots

No screenshots yet. Add authentic captures of the running application to `docs/assets/screenshots/` (for example `login.png`, `admin-dashboard.png`, `attendance-management.png`), with personal data removed, then embed them here.

<!-- SCREENSHOT GALLERY INSERTION POINT -->

---

## Architecture

Proposed architecture from the project proposal (conceptual, not yet verified against code):

```mermaid
flowchart TD
    subgraph Users
        A[Administrator]
        T[Teacher]
        S[Student]
    end
    subgraph Client
        F[React.js + Tailwind CSS]
    end
    subgraph Server
        B[Node.js / Express.js REST API]
    end
    subgraph Data
        D[(MongoDB)]
    end
    A --> F
    T --> F
    S --> F
    F -- REST API --> B
    B --> D
```

### Role-Based Access (proposed)

```mermaid
flowchart LR
    A[Administrator] --> A1[Institutional management]
    A --> A2[Reports & configuration]
    T[Teacher] --> T1[Attendance]
    T --> T2[Examination marks]
    T --> T3[Academic information]
    S[Student] --> S1[Personal information]
    S --> S2[Attendance & results]
    S --> S3[Payment information]
```



---

## Technology Stack

| Layer | Technology | Purpose (per proposal) |
|---|---|---|
| Frontend | React.js, Tailwind CSS | Role-specific, responsive interfaces |
| Backend | Node.js, Express.js | REST APIs, authentication, authorization, business logic |
| Database | MongoDB | Users, students, teachers, classes, attendance, payments, examinations |
| UI/UX | Figma | Wireframes and prototypes |
| Collaboration | Git, GitHub, VS Code, Postman | Version control, development, API testing |

---

## Installation and Setup

Setup instructions are not available yet because the application code has not been added. Once it exists, this section will document prerequisites, clone URL, dependency installation, required environment variable names, npm scripts, local URLs and test commands, all taken from the real `package.json` files.

---

## Project Structure

Currently the repository holds documentation and assets only:

```text
.
├── README.md
└── docs/
    └── assets/
        └── stsms-banner.svg
```

---

## Documentation

| Document | Status |
|---|---|
| Project proposal | Available to the team; add its repository path here once committed |
| SRS, design documents, test documentation | Not yet available |

---

## Roadmap

Planned phases, with a 28-week schedule in the proposal:

- [ ] Problem identification and feasibility analysis
- [ ] Requirements engineering and preliminary SRS
- [ ] System design
- [ ] Development (frontend and backend)
- [ ] Integration and testing
- [ ] Deployment
- [ ] Documentation and presentation

Tick items only when verified. **Possible future enhancements (not core requirements):** AI-based performance insights, mobile support, automated notifications.

### Branching

```text
main
└── develop
    ├── feature/student-management
    ├── feature/teacher-class-management
    ├── feature/attendance-examination
    └── feature/payment-reports
```

---

## Team

**Group 11**, Bachelor of Software Engineering (Honours), The Open University of Sri Lanka

| Member | Role |
|---|---|
| F.M.F Ziyadha | Frontend and backend development |
| V.P.N Hansaka | Frontend and backend development |
| K.H.G. Hettiarachchi | Frontend and backend development |


**Supervisor:** W.K Sachin Gimhan


---

## Generative AI Usage

The team may use tools such as ChatGPT and GitHub Copilot for learning, requirements review, drafting tests, documentation and code assistance. All output is reviewed, tested and validated by the team.

---

## Known Limitations and Disclaimer

This is an academic project in early development. No deployment, demo, license or test results exist yet, and none are claimed.

<div align="center">

**Smart Tuition Student Management System (STSMS)**
EER4189 – Software Design in Group · Group 11 · The Open University of Sri Lanka

[Back to top](#)

</div>