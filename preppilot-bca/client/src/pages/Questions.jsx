import { useState, useEffect } from "react";
import API from "../api";

// Question bank: view, add and delete questions (CRUD)
export default function Questions() {
  const [questions, setQuestions] = useState([]);
  const [filter, setFilter] = useState("");
  // form fields
  const [role, setRole] = useState("");
  const [question, setQuestion] = useState("");
  const [keywords, setKeywords] = useState("");

  const loadQuestions = () => {
    fetch(API + "/questions")
      .then((res) => res.json())
      .then((data) => setQuestions(data));
  };

  useEffect(() => {
    loadQuestions();
  }, []);

  const addQuestion = async (e) => {
    e.preventDefault();
    const res = await fetch(API + "/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, question, keywords }),
    });
    if (res.ok) {
      alert("Question added");
      setQuestion("");
      setKeywords("");
      loadQuestions();
    }
  };

  const deleteQuestion = async (id) => {
    if (!window.confirm("Delete this question?")) return;
    await fetch(API + "/questions/" + id, { method: "DELETE" });
    loadQuestions();
  };

  // list of unique roles for the filter dropdown
  const roles = [...new Set(questions.map((q) => q.role))];
  const shown = filter ? questions.filter((q) => q.role === filter) : questions;

  return (
    <div>
      <div className="card">
        <h2>Add New Question</h2>
        <form onSubmit={addQuestion}>
          <label>Job Role</label>
          <input type="text" list="roles" placeholder="e.g. Web Developer" value={role} onChange={(e) => setRole(e.target.value)} required />
          <datalist id="roles">
            {roles.map((r) => <option key={r} value={r} />)}
          </datalist>

          <label>Question</label>
          <input type="text" value={question} onChange={(e) => setQuestion(e.target.value)} required />

          <label>Keywords (comma separated)</label>
          <input type="text" placeholder="e.g. class, object, inheritance" value={keywords} onChange={(e) => setKeywords(e.target.value)} required />

          <button type="submit" className="btn">Add Question</button>
        </form>
      </div>

      <div className="card">
        <div className="row-between">
          <h2>Question Bank ({shown.length})</h2>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: "200px" }}>
            <option value="">All Roles</option>
            {roles.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        <table>
          <thead>
            <tr><th>Role</th><th>Question</th><th>Keywords</th><th>Action</th></tr>
          </thead>
          <tbody>
            {shown.map((q) => (
              <tr key={q.id}>
                <td>{q.role}</td>
                <td>{q.question}</td>
                <td className="muted">{q.keywords}</td>
                <td><button className="link-btn" onClick={() => deleteQuestion(q.id)}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
