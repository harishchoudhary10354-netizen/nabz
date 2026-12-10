import { Link } from "react-router-dom";
import { useSelector } from "react-redux";

export default function Home() {
  const { user } = useSelector((state) => state.user);

  return (
    <div>
      <section className="hero">
        <p className="tag">AI INTERVIEW PREPARATION</p>
        <h1>Practice interviews. Get instant feedback.</h1>
        <p>
          PrepPilot asks you real interview questions for your job role, listens to your
          answers (type or speak) and gives you a score with feedback on what to improve.
        </p>
        <Link to={user ? "/interview" : "/register"} className="btn">
          {user ? "Start Interview" : "Get Started"}
        </Link>
      </section>

      <div className="grid-3">
        <div className="card">
          <h3>1. Choose a role</h3>
          <p>Web Developer, Java Developer, Data Analyst or HR Round.</p>
        </div>
        <div className="card">
          <h3>2. Answer questions</h3>
          <p>Type your answer or use the mic to speak it. The question can be read aloud.</p>
        </div>
        <div className="card">
          <h3>3. Get your score</h3>
          <p>Every answer is checked for important keywords and you get marks and tips.</p>
        </div>
      </div>
    </div>
  );
}
