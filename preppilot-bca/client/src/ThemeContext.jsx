import { createContext, useState } from "react";

// 1. create context
export const ThemeContext = createContext();

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState("light");
  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  };
  return (
    // 2. provide value
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      <div className={"app " + theme}>{children}</div>
    </ThemeContext.Provider>
  );
}
