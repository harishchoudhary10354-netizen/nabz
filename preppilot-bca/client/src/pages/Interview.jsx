import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import API from "../api";
import Camera from "../components/Camera";
import { newStats } from "../faceAnalysis";

export default function Interview() {
  const { user } = useSelector((state) => state.user);
  const navigate = useNavigate();

  const [roles, setRoles] = useState([]);
  const [role, setRole] = useState("");
  const [interviewId, setInterviewId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [current, setCurrent] = useState(0);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null); // keeps the speech recognition object
  const cameraStats = useRef(null); // counters filled by the camera

  // load roles for the dropdown
  useEffect(() => {
    fetch(API + "/roles")
      .then((res) => res.json())
      .then((data) => {
        setRoles(data);
        setRole(data[0]);
      });
  }, []);

  const startInterview = async () => {
    const res = await fetch(API + "/interviews", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, role }),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error);
    setInterviewId(data.interview.id);
    setQuestions(data.questions);
    setAnswers(data.questions.map(() => "")); // empty answer for every question
    setCurrent(0);
    cameraStats.current = newStats();
    speak(data.questions[0].question);
  };

  // computer reads the question aloud (Text to Speech)
  const speak = (text) => {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  // change answer of current question
  const changeAnswer = (text) => {
    const copy = [...answers];
    copy[current] = text;
    setAnswers(copy);
  };

  // user speaks the answer (Speech to Text)
  const startListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice input is not supported in this browser. Please use Google Chrome or type your answer.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = true;
    const index = current;

    recognition.onresult = (e) => {
      const text = e.results[e.results.length - 1][0].transcript;
      setAnswers((prev) => {
        const copy = [...prev];
        copy[index] = (copy[index] + " " + text).trim();
        return copy;
      });
    };
    recognition.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      alert("Could not use the microphone. Check mic permission and internet, or type your answer.");
    };
    recognition.onend = () => setListening(false);

    recognition.start();
    recognitionRef.current = recognition;
    setListening(true);
  };

  const stopListening = () => {
    if (recognitionRef.current) recognitionRef.current.stop();
    setListening(false);
  };

  const goTo = (index) => {
    stopListening();
    setCurrent(index);
    speak(questions[index].question);
  };

  const submitInterview = async () => {
    stopListening();
    window.speechSynthesis.cancel();
    const empty = answers.filter((a) => a.trim() === "").length;
    if (empty > 0 && !window.confirm(empty + " question(s) are not answered. Submit anyway?")) {
      return;
    }
    // send camera counters also (if camera was working)
    let camera = null;
    const stats = cameraStats.current;
    if (stats.startTime) {
      camera = { ...stats, seconds: (Date.now() - stats.startTime) / 1000 };
    }
    const body = {
      answers: questions.map((q, i) => ({ questionId: q.id, answer: answers[i] })),
      camera,
    };
    const res = await fetch(API + "/interviews/" + interviewId + "/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      navigate("/result/" + interviewId);
    } else {
      alert("Something went wrong. Please try again.");
    }
  };

  // STEP 1: choose role
  if (!interviewId) {
    return (
      <div className="form-box">
        <h2>Start Mock Interview</h2>
        <p className="muted">You will get 5 random questions for the selected role.</p>
        <label>Select Job Role</label>
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          {roles.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <ul className="muted">
          <li>Your camera will open. Sit in front of it and look at the camera while answering.</li>
          <li>Click 🔊 to hear the question again.</li>
          <li>Click 🎤 to speak your answer (Chrome works best) or just type it.</li>
          <li>Try to use the important words of the topic in your answer.</li>
        </ul>
        <button className="btn full" onClick={startInterview}>Start Interview</button>
      </div>
    );
  }

  // STEP 2: answer the questions one by one (camera on the right side)
  return (
    <div className="interview-layout">
      <div className="card interview">
        <div className="row-between">
          <span className="badge">{role}</span>
          <span className="muted">Question {current + 1} of {questions.length}</span>
        </div>
        <div className="progress">
          <div style={{ width: ((current + 1) / questions.length) * 100 + "%" }}></div>
        </div>

        <h2>{questions[current].question}</h2>

        <textarea
          rows="8"
          placeholder="Type your answer here or click the mic and speak..."
          value={answers[current]}
          onChange={(e) => changeAnswer(e.target.value)}
        />

        <div className="row-between">
          <div>
            <button className="btn-light" onClick={() => speak(questions[current].question)}>🔊 Read Question</button>
            {listening ? (
              <button className="btn-danger" onClick={stopListening}>⏹ Stop</button>
            ) : (
              <button className="btn-light" onClick={startListening}>🎤 Speak Answer</button>
            )}
          </div>
          <div>
            <button className="btn-light" disabled={current === 0} onClick={() => goTo(current - 1)}>Previous</button>
            {current < questions.length - 1 ? (
              <button className="btn" onClick={() => goTo(current + 1)}>Next</button>
            ) : (
              <button className="btn" onClick={submitInterview}>Submit Interview</button>
            )}
          </div>
        </div>
        {listening && <p className="listening">● Listening... speak now</p>}
      </div>
      <div className="card">
        <h3>Camera</h3>
        <Camera stats={cameraStats} />
      </div>
    </div>
  );
}
