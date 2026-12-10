import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import API from "../api";

// one progress bar for camera report
function Bar({ label, value }) {
  return (
    <div className="bar-row">
      <span>{label}</span>
      <div className="bar">
        <div className={value >= 70 ? "pass" : value >= 50 ? "avg" : "fail"} style={{ width: value + "%" }}></div>
      </div>
      <b>{value}%</b>
    </div>
  );
}

export default function Result() {
  const { id } = useParams();
  const [interview, setInterview] = useState(null);

  useEffect(() => {
    fetch(API + "/interviews/" + id)
      .then((res) => res.json())
      .then((data) => setInterview(data));
  }, [id]);

  if (!interview) return <p>Loading result...</p>;
  if (interview.error) return <p className="error">{interview.error}</p>;

  const report = interview.CameraReport;

  // message according to score
  let message = "Keep practicing, you will improve!";
  if (interview.score >= 75) message = "Excellent! You are ready for the interview.";
  else if (interview.score >= 50) message = "Good job! A little more practice needed.";

  return (
    <div>
      <div className="card result-top">
        <div className={"score-circle " + (interview.score >= 50 ? "pass" : "fail")}>
          {interview.score}%
        </div>
        <div>
          <h2>{interview.role} Interview Result</h2>
          <p className="muted">Answer Score</p>
          <p>{message}</p>
          <p className="muted">Date: {new Date(interview.createdAt).toLocaleString()}</p>
        </div>
      </div>

      {/* camera confidence report */}
      {interview.CameraReport ? (
        <div className="card">
          <h2>Confidence Report (Camera)</h2>
          <div className="result-top">
            <div className={"score-circle " + (report.confidence >= 50 ? "pass" : "fail")}>
              {report.confidence}%
            </div>
            <div style={{ flex: 1 }}>
              <Bar label="Eye contact" value={report.eyeContact} />
              <Bar label="Face in camera" value={report.faceVisible} />
              <Bar label="Head steadiness" value={report.steadiness} />
              <p className="muted">
                Smiling time: {report.smile}% &nbsp;|&nbsp; Blink rate: {report.blinkRate} per minute (normal is 15-20)
              </p>
            </div>
          </div>
          <h3>Feedback</h3>
          <ul className="feedback-list">
            {report.feedback.split("\n").map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="card">
          <p className="muted">Camera was not used in this interview, so confidence was not checked.</p>
        </div>
      )}

      {interview.Answers.map((a, index) => (
        <div className="card" key={a.id}>
          <div className="row-between">
            <h3>Q{index + 1}. {a.Question.question}</h3>
            <span className="badge">{a.score}/10</span>
          </div>
          <p><b>Your answer:</b> {a.answer ? a.answer : <i className="muted">Not answered</i>}</p>
          <p className="feedback"><b>Feedback:</b> {a.feedback}</p>
        </div>
      ))}

      <div style={{ display: "flex", gap: "10px" }}>
        <Link to="/interview" className="btn">Practice Again</Link>
        <Link to="/history" className="btn-light">View History</Link>
        <button className="btn-light" onClick={() => window.print()}>Print Result</button>
      </div>
    </div>
  );
}
