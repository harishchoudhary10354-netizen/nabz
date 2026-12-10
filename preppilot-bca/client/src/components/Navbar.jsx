import { useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { logout } from "../redux/userSlice";
import { ThemeContext } from "../ThemeContext";

export default function Navbar() {
  const { user } = useSelector((state) => state.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  // 3. consume context
  const { theme, toggleTheme } = useContext(ThemeContext);

  const handleLogout = () => {
    dispatch(logout());
    navigate("/login");
  };

  return (
    <nav className="navbar">
      <Link to="/" className="logo">
        PrepPilot <span>AI</span>
      </Link>

      <div className="nav-links">
        <Link to="/">Home</Link>
        {user ? (
          <>
            <Link to="/dashboard">Dashboard</Link>
            <Link to="/interview">Interview</Link>
            <Link to="/history">History</Link>
            <Link to="/questions">Questions</Link>
          </>
        ) : (
          <>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
          </>
        )}
      </div>

      <div className="nav-right">
        <button className="btn-small" onClick={toggleTheme}>
          {theme === "light" ? "Dark" : "Light"} Mode
        </button>
        {user && (
          <>
            <span>Hi, {user.name}</span>
            <button className="btn-small" onClick={handleLogout}>Logout</button>
          </>
        )}
      </div>
    </nav>
  );
}
