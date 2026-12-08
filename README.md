# ITSC_3155_Sherpa

Create a Demo of educational roadmap generator app Sherpa

**Description:**\
A platform for UNCC CS students to create a roadmap of their progression through their courses,
test their skills, and network with other students, professors, and employers. Professors can login 
to create test questions to benchmark students. Employers can login to scout out students as well as 
create test questions.

**Instructions for installing dependencies:**

**Instructions for running the application locally:**\
1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env`.
3. Generate Prisma Client with `npm run db:generate`.
4. Apply migrations with `npx prisma migrate deploy`.
5. Add the sample major, career, skill, and course data with `npm run seed`.
6. Start the app with `npm start` and open `http://localhost:3000`.

In Windows PowerShell, use `npm.cmd` and `npx.cmd` if script execution blocks `npm` or `npx` (for example, `npm.cmd start`).

**Descriptions of the implemented features:**
- Role-specific home dashboards: students, teachers, and employers each land on a home screen with role-appropriate navigation and quick actions. Student roadmap progress is calculated from saved mastered courses. Contribution metrics and other unfinished tools are clearly marked as coming soon.
- Sign in page\

**Sign-up page**\
The sign-up page creates persistent accounts through the local server. Students enter a major, year classification, and career goal, then complete the six-question skill assessment; their account, profile, skills, and initial prerequisite-aware roadmap are saved together. Teachers provide their school and concentration, while employers provide their organization and role. All roles can edit these details and upload a professional headshot from Profile. Headshots accept JPEG, PNG, or WebP images up to 2 MB. Passwords are stored as salted scrypt hashes.

**Sign-in**\
Sign in with the email, password, and role used during sign-up. The server verifies the stored password hash and keeps the sign-in session in SQLite; student sign-in loads the existing roadmap and progress rather than generating a replacement. Sessions expire after seven days. The local demo binds only to `127.0.0.1`; production deployment requires HTTPS for secure session cookies.

**Roadmap experience**\
Students can navigate between Home, Roadmap, Skills, Network, and Profile; Home also links to Job Readiness. The roadmap ascends from Base Camp to a Career Summit through numbered, alternating checkpoints; each checkpoint links to course details and a skill-aligned mastery test. The course progress bar shows the student's best quiz score, and only a perfect score marks the course mastered. Roadmap progress is based on saved mastered courses. Long routes scroll independently of the student navigation and can be explored by holding and dragging the trail. Seeded courses and their roadmap paths are illustrative samples, not official degree requirements.

**Network chat**\
Students, teachers, and employers can open Network from their role navigation, search sample contacts, exchange demo messages with files or photos/videos, publish community posts with a subject, title, and body, like or unlike posts and comments, and add comments. Posts, likes, and comments are saved in SQLite; posts show the author's name, role, and profile details (student concentration and year, teacher school and concentration, or employer organization and role). Comments by the post creator are labeled Creator. Complete the required role-specific profile details before publishing. Contact search, direct message delivery, and attachment storage are not connected to a backend.

**Course Reviews**\
Students can browse and search the catalog matched to their Sherpa account email domain; teachers are matched by their school profile or email domain. The initial school catalog is UNC Charlotte's 2026-2027 undergraduate computing and related courses, sourced from the [official course descriptions](https://catalog.charlotte.edu/content.php?catoid=42&navoid=5390); it is seeded with `npm run seed`. Accounts from schools without a configured catalog see no courses rather than another school's catalog. Students and teachers can view course details, ratings, and reviews. Only students can submit reviews, after verifying access to a university email inbox and receiving admin approval for a PDF transcript or course-completion document for that course. Reviews are saved in SQLite; employers do not have access. Verification emails require SMTP settings in `.env`; `.edu` addresses are accepted by default, while exact non-`.edu` university domains can be added to `UNIVERSITY_EMAIL_DOMAINS`. Email verification proves access to the inbox, not current enrollment by itself. Configure `COURSE_REVIEW_ADMIN_EMAILS` with existing Sherpa account emails to authorize reviewers, and set a random 32-byte hex `COURSE_PROOF_ENCRYPTION_KEY`; uploaded proof is encrypted while pending and deleted after an approval or rejection. Keep the encryption key safe and stable or pending documents cannot be decrypted. Designated reviewers can open `/course-verifications.html` to download and approve or reject pending documents.

Application pages share a responsive shell capped at 430 by 874 pixels on desktop and fill the viewport on mobile. Longer content areas support mouse click-and-drag scrolling; touch scrolling remains native.

**Roadmap data foundation**\
The Prisma schema contains course/skill relationships, prerequisite links, student skill assessments, a persisted roadmap per student, and skill-tagged quiz questions and attempts. The seed command adds illustrative sample courses aligned with the majors and career fields offered on the sign-up page, plus a small sample question bank for their skills. These sample courses are not official catalog entries or degree requirements.

The student major choices reflect UNC Charlotte College of Computing and Informatics undergraduate programs: Artificial Intelligence, Computer Science (B.A. and B.S.), Data Science, and Sports Analytics. See the [CCI undergraduate studies page](https://cci.charlotte.edu/academics/undergraduate-studies/) for the current official list.

**Instructions for testing the feature:**\
[Vitest](https://vitest.dev/guide/#community) has been used for automated testing.\
Run the full suite with `npm test -- --run` after setting `DATABASE_URL` and applying migrations; the SQLite round-trip test needs a migrated database.\
Run the sign-up, sign-in, roadmap-ordering, and mastery-quiz tests with `npm test -- --run src/auth/signup.test.js src/auth/signin.test.js src/roadmap/generate.test.js src/roadmap/quiz.test.js`.\
Create an account on the sign-up page, then use that role, email, and password to test sign-in. Seeded course data does not create user accounts.

SQLite was used due to it's easy of use and the ability to host a database locally.

AI usage: Copilot was used to generate code and minimal implementation plan 

