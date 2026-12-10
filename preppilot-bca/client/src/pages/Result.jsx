import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import API from "../api";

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
          <p>{message}</p>
          <p className="muted">Date: {new Date(interview.createdAt).toLocaleString()}</p>
        </div>
      </div>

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
