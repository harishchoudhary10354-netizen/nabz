import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import API from "../api";

export default function History() {
  const { user } = useSelector((state) => state.user);
  const [interviews, setInterviews] = useState([]);

  const loadInterviews = () => {
    fetch(API + "/users/" + user.id + "/interviews")
      .then((res) => res.json())
      .then((data) => setInterviews(data));
  };

  useEffect(() => {
    loadInterviews();
  }, []);

  const deleteInterview = async (id) => {
    if (!window.confirm("Delete this interview?")) return;
    await fetch(API + "/interviews/" + id, { method: "DELETE" });
    loadInterviews(); // refresh list
  };

  return (
    <div className="card">
      <h2>Interview History</h2>
      {interviews.length === 0 ? (
        <p className="muted">No interviews yet.</p>
      ) : (
        <table>
          <thead>
            <tr><th>#</th><th>Role</th><th>Date</th><th>Status</th><th>Score</th><th>Action</th></tr>
          </thead>
          <tbody>
            {interviews.map((i, index) => (
              <tr key={i.id}>
                <td>{index + 1}</td>
                <td>{i.role}</td>
                <td>{new Date(i.createdAt).toLocaleString()}</td>
                <td>{i.status}</td>
                <td>{i.status === "completed" ? i.score + "%" : "-"}</td>
                <td>
                  {i.status === "completed" && <Link to={"/result/" + i.id}>View</Link>}{" "}
                  <button className="link-btn" onClick={() => deleteInterview(i.id)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
