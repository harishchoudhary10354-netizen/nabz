import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { Provider, useSelector } from "react-redux";
import store from "./redux/store";
import { ThemeProvider } from "./ThemeContext";
import Navbar from "./components/Navbar";
import Home from "./pages/Home";
import Register from "./pages/Register";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Interview from "./pages/Interview";
import Result from "./pages/Result";
import History from "./pages/History";
import Questions from "./pages/Questions";

// if user is not logged in, send him to login page
function PrivateRoute({ children }) {
  const { user } = useSelector((state) => state.user);
  return user ? children : <Navigate to="/login" />;
}

export default function App() {
  return (
    <Provider store={store}>
      <ThemeProvider>
        <Router>
          <Navbar />
          <main className="container">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/register" element={<Register />} />
              <Route path="/login" element={<Login />} />
              <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
              <Route path="/interview" element={<PrivateRoute><Interview /></PrivateRoute>} />
              <Route path="/result/:id" element={<PrivateRoute><Result /></PrivateRoute>} />
              <Route path="/history" element={<PrivateRoute><History /></PrivateRoute>} />
              <Route path="/questions" element={<PrivateRoute><Questions /></PrivateRoute>} />
            </Routes>
          </main>
          <footer className="footer">
            PrepPilot AI · React + Node.js + Express + Sequelize + MySQL
          </footer>
        </Router>
      </ThemeProvider>
    </Provider>
  );
}
