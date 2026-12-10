import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import API from "../api";

export default function Dashboard() {
  const { user } = useSelector((state) => state.user);
  const [interviews, setInterviews] = useState([]);

  // load interviews of this user when page opens
  useEffect(() => {
    fetch(API + "/users/" + user.id + "/interviews")
      .then((res) => res.json())
      .then((data) => setInterviews(data));
  }, [user.id]);

  // useMemo: calculate again only when interviews list changes
  const completed = useMemo(
    () => interviews.filter((i) => i.status === "completed"),
    [interviews]
  );

  const average = useMemo(() => {
    if (completed.length === 0) return 0;
    const total = completed.reduce((sum, i) => sum + i.score, 0);
    return Math.round(total / completed.length);
  }, [completed]);

  // average confidence (only interviews where camera was used)
  const withCamera = completed.filter((i) => i.CameraReport);
  const confidence = withCamera.length > 0
    ? Math.round(withCamera.reduce((sum, i) => sum + i.CameraReport.confidence, 0) / withCamera.length)
    : 0;

  const best = completed.length > 0 ? Math.max(...completed.map((i) => i.score)) : 0;

  return (
    <div>
      <h2>Welcome, {user.name} 👋</h2>
      <p className="muted">Here is your interview practice summary.</p>

      <div className="grid-3">
        <div className="card stat">
          <p>Interviews Given</p>
          <h1>{completed.length}</h1>
        </div>
        <div className="card stat">
          <p>Average Answer Score</p>
          <h1>{average}%</h1>
        </div>
        <div className="card stat">
          <p>Average Confidence</p>
          <h1>{withCamera.length > 0 ? confidence + "%" : "-"}</h1>
        </div>
        <div className="card stat">
          <p>Best Score</p>
          <h1>{best}%</h1>
        </div>
      </div>

      <div className="card">
        <div className="row-between">
          <h3>Recent Interviews</h3>
          <Link to="/interview" className="btn">+ New Interview</Link>
        </div>
        {completed.length === 0 ? (
          <p className="muted">You have not given any interview yet. Start your first one!</p>
        ) : (
          <table>
            <thead>
              <tr><th>Role</th><th>Date</th><th>Score</th><th>Confidence</th><th></th></tr>
            </thead>
            <tbody>
              {completed.slice(0, 5).map((i) => (
                <tr key={i.id}>
                  <td>{i.role}</td>
                  <td>{new Date(i.createdAt).toLocaleDateString()}</td>
                  <td>{i.score}%</td>
                  <td>{i.CameraReport ? i.CameraReport.confidence + "%" : "-"}</td>
                  <td><Link to={"/result/" + i.id}>View</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
