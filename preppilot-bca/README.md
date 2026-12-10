# PrepPilot AI – Interview Preparation Website

A full stack mini project made with **React + Node.js + Express + Sequelize + MySQL**.

**Main idea:** when the interview starts, the camera opens and the website checks the
user's **eye contact, head movement, blinking and smile** to give a **confidence score**
with honest feedback.

The user chooses a job role and gets 5 random interview questions. The user can
type the answer or speak it (mic), and the website can read the question aloud.
After submitting, every answer is checked using **keyword matching** and the user
gets marks out of 10, feedback, and a total score in %. All interviews are saved
in MySQL, so the user can see the history and the average score on the dashboard.

## Technologies Used

| Part      | Technology                                   |
|-----------|----------------------------------------------|
| Frontend  | React (Vite), React Router, Redux Toolkit, CSS |
| Backend   | Node.js, Express.js                          |
| Database  | MySQL (XAMPP) with Sequelize ORM             |
| Camera AI | Google MediaPipe Face Landmarker (face tracking in browser) |
| Others    | bcryptjs (password hashing), cors, Web Speech API |

## Features

1. Register and Login (password is stored in hashed form)
2. Choose job role – Web Developer, Java Developer, Data Analyst, HR Round
3. Mock interview with 5 random questions
4. **Camera confidence analysis** – live "eye contact / looking away" message during the
   interview and a confidence report (eye contact, face in camera, head steadiness,
   blink rate, smile) with honest feedback
5. Read question aloud (Text to Speech) and Speak answer (Speech to Text)
6. Automatic answer checking with score and feedback
7. Dashboard – total interviews, average answer score, average confidence
8. Interview history (view / delete)
9. Question bank – add and delete questions (CRUD)
10. Light / Dark mode

## Folder Structure

```
preppilot-bca
├── database.sql
├── server                  (backend)
│   ├── dbconfig.js         MySQL connection
│   ├── models/             User, Question, Interview, Answer + associations (index.js)
│   ├── queries/            database functions
│   ├── routes/             express routers (API)
│   ├── checkAnswer.js      keyword based answer checking
│   ├── checkConfidence.js  confidence score + feedback from camera data
│   ├── questions.js        default questions
│   └── server.js           main file
└── client                  (frontend)
    ├── public/models/      face_landmarker.task (MediaPipe face model)
    └── src
        ├── App.jsx         routes
        ├── faceAnalysis.js checks every camera frame (eye contact, blink, movement, smile)
        ├── api.js          server address
        ├── ThemeContext.jsx light/dark mode (useContext)
        ├── redux/          userSlice.js, store.js
        ├── components/     Navbar.jsx, Camera.jsx
        └── pages/          Home, Register, Login, Dashboard, Interview, Result, History, Questions
```

## Database Tables

- **Users** – id, name, email, password
- **Questions** – id, role, question, keywords
- **Interviews** – id, role, score, status, userId
- **Answers** – id, answer, score, feedback, interviewId, questionId
- **CameraReports** – id, faceVisible, eyeContact, steadiness, smile, blinkRate, confidence, feedback, interviewId

Relations: User **hasMany** Interviews, Interview **hasMany** Answers, Answer **belongsTo** Question,
Interview **hasOne** CameraReport.

## How to Run

**Step 1 – Database**
1. Open XAMPP and start **Apache** and **MySQL**.
2. Open phpMyAdmin (http://localhost/phpmyadmin) and create a database named `preppilot_db`
   (or run `database.sql`). Tables are created automatically.

**Step 2 – Backend**
```
cd server
npm install
node server.js
```
Output:
```
Connected to MySQL. Tables ready
Default questions added
Server running on http://localhost:3000
```

**Step 3 – Frontend** (open a new terminal)
```
cd client
npm install
npm run dev
```
Open http://localhost:5173 in **Google Chrome** (mic works best in Chrome).
Allow the **camera** permission when the interview starts.

## API List (test in Postman)

| Method | URL                                   | Work                      |
|--------|---------------------------------------|---------------------------|
| POST   | /api/register                         | Register user             |
| POST   | /api/login                            | Login user                |
| GET    | /api/users/:id/interviews             | Interview history of user |
| GET    | /api/roles                            | All job roles             |
| GET    | /api/questions?role=HR Round          | Get questions             |
| POST   | /api/questions                        | Add question              |
| PUT    | /api/questions/:id                    | Update question           |
| DELETE | /api/questions/:id                    | Delete question           |
| POST   | /api/interviews                       | Start interview           |
| POST   | /api/interviews/:id/submit            | Submit answers + camera data |
| GET    | /api/interviews/:id                   | Result of interview       |
| DELETE | /api/interviews/:id                   | Delete interview          |

Example body for register:
```json
{ "name": "Harish", "email": "harish@gmail.com", "password": "123456" }
```

## How the answer is checked

Every question has some keywords, for example *"What is React?"* →
`library, component, virtual dom, state, props, reusable`.

```
marks = (keywords found in answer / total keywords) × 10
```
If the answer is less than 15 words, maximum marks are 5. The final score is the
total marks of all questions converted into percentage.

## How confidence is checked (camera)

1. When the interview starts, `Camera.jsx` opens the webcam with `getUserMedia()`.
2. Every 100 ms the frame is given to **MediaPipe Face Landmarker**. It finds 478 points
   on the face and gives scores like `eyeBlinkLeft`, `eyeLookOutLeft`, `mouthSmileLeft` (0 to 1).
3. `faceAnalysis.js` uses these to count frames:
   - **Face visible** – was a face found?
   - **Eye contact** – head straight (nose in middle of face) and eyes not looking left/right/up/down
   - **Head steadiness** – nose did not move much since the last frame
   - **Blink** – both eyes closed (counted once per blink)
   - **Smile** – smile score more than 0.4
4. On submit, these counts are sent to the server. `checkConfidence.js` converts them into %:

```
confidence = 40% eye contact + 20% face visible + 20% steadiness + 20% calmness (blink rate)
```
5. The server writes honest feedback (e.g. *"Poor eye contact (38%). You were looking away
   most of the time."*) and saves it in the **CameraReports** table.

**Privacy:** the video never leaves the browser. Only the numbers are sent to the server.

**Limitations:** a computer cannot truly read confidence. We measure visible signs
(eye contact, movement, blinking) that interviewers notice. Bad light, glasses or a
camera placed far from the screen can reduce accuracy.

## Future Scope

- Use a real AI model (like ChatGPT / Claude API) to check answers
- Detect voice tone and speaking speed for confidence
- Upload resume and get questions from it
- Timer for each question
